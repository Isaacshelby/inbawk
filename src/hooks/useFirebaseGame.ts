import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  buildStatusMessage,
  computeRankings,
  extractRoomCode,
  getLegalCardIds,
  sortHand,
} from '../shared/gameEngine';
import type {
  Card,
  ClientGameState,
  ClientMessage,
  PublicPlayer,
} from '../shared/types';
import {
  absorbPendingPickupsInFirestore,
  addBotInFirestore,
  completeBlindPickInFirestore,
  createRoomInFirestore,
  ensureUserProfile,
  finalizeResolvedTrickInFirestore,
  isBotPlayerId,
  joinRoomInFirestore,
  leaveRoomInFirestore,
  playBotTurnIfNeeded,
  playCardsInFirestore,
  removeBotInFirestore,
  replaceDisconnectedWithBotInFirestore,
  selectBlindPickIndexInFirestore,
  startNewDealInFirestore,
  updatePresenceInRoom,
  updateRoomSettingsInFirestore,
  updateUserSession,
  type FirestoreHandDoc,
  type FirestoreRoomDoc,
} from '../services/multiplayerService';

export interface FirebaseGameConnection {
  authReady: boolean;
  authLoading: boolean;
  user: User | null;
  profileName: string;
  profileAvatarId: number;
  connected: boolean;
  reconnecting: boolean;
  gameState: ClientGameState | null;
  errorMessage: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  clearError: () => void;
  sendMessage: (msg: ClientMessage) => void;
}

function getFriendlyErrorMessage(err: unknown): string {
  if (!err) return 'Something went wrong.';
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.startsWith('{') && raw.includes('"operationType"')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed.error?.includes('permission-denied') || parsed.error?.includes('Missing or insufficient permissions')) {
        return 'Action denied — make sure it is your turn and you are signed in.';
      }
      return parsed.error || 'Firestore request failed.';
    } catch {
      return 'Unable to reach the game database.';
    }
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'Sign-in popup was closed. Please try again.';
  }
  if (raw.includes('auth/popup-blocked')) {
    return 'Sign-in popup was blocked by your browser. Please allow popups and try again.';
  }
  return raw;
}

export function useFirebaseGame(inviteRoomCode = ''): FirebaseGameConnection {
  const normalizedInvite = extractRoomCode(inviteRoomCode);

  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profileName, setProfileName] = useState<string>('');
  const [profileAvatarId, setProfileAvatarId] = useState<number>(0);

  const [activeRoomCode, setActiveRoomCode] = useState<string>('');
  const [roomDoc, setRoomDoc] = useState<FirestoreRoomDoc | null>(null);
  const [handCards, setHandCards] = useState<Card[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const botTimerRef = useRef<number | null>(null);
  const resolveTimerRef = useRef<number | null>(null);
  const absorbInFlightRef = useRef<Set<string>>(new Set());
  const blindPickInFlightRef = useRef<string>('');
  const lastJoinedInviteRef = useRef<boolean>(false);

  const clearError = useCallback(() => {
    setErrorMessage(null);
  }, []);

  // Track browser online/offline state
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Firebase Auth listener + automatic session restoration from Firestore
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setActiveRoomCode('');
        setRoomDoc(null);
        setHandCards([]);
        setAuthReady(true);
        return;
      }

      try {
        const profile = await ensureUserProfile(nextUser);
        setProfileName(profile.displayName);
        setProfileAvatarId(profile.avatarId);

        // Restore active room from Firestore on browser refresh, unless an invite link targets another room
        if (
          profile.activeRoomCode &&
          (!normalizedInvite || profile.activeRoomCode === normalizedInvite) &&
          !lastJoinedInviteRef.current
        ) {
          setActiveRoomCode(profile.activeRoomCode);
        } else if (normalizedInvite && profile.activeRoomCode !== normalizedInvite) {
          // Wait for user to click Join Table on the invited room
          setActiveRoomCode('');
        }
      } catch (err) {
        setErrorMessage(getFriendlyErrorMessage(err));
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, [normalizedInvite]);

  // Real-time room listener (onSnapshot)
  useEffect(() => {
    if (!authReady || !user || !activeRoomCode) {
      setRoomDoc(null);
      return;
    }

    const roomPath = `rooms/${activeRoomCode}`;
    const roomRef = doc(db, 'rooms', activeRoomCode);

    const unsubscribe = onSnapshot(
      roomRef,
      (snap) => {
        if (!snap.exists()) {
          setRoomDoc(null);
          setActiveRoomCode('');
          setHandCards([]);
          void updateUserSession(user.uid, { activeRoomCode: '' }).catch(() => {});
          return;
        }
        const data = snap.data() as FirestoreRoomDoc;
        setRoomDoc(data);
        setErrorMessage((prev) =>
          prev && prev.includes('Action denied') ? prev : null
        );
      },
      (err) => {
        setErrorMessage(getFriendlyErrorMessage(err));
        try {
          handleFirestoreError(err, OperationType.GET, roomPath);
        } catch {
          // Handled via errorMessage state without crashing table UI
        }
      }
    );

    return unsubscribe;
  }, [authReady, user, activeRoomCode]);

  // Real-time private hand listener for the signed-in player
  useEffect(() => {
    if (!authReady || !user || !activeRoomCode) {
      setHandCards([]);
      return;
    }

    const isSeated = roomDoc?.playerIds.includes(user.uid) ?? false;
    const gameStarted = roomDoc && roomDoc.phase !== 'LOBBY';
    if (!isSeated || !gameStarted) {
      setHandCards([]);
      return;
    }

    const handPath = `rooms/${activeRoomCode}/hands/${user.uid}`;
    const handRef = doc(db, 'rooms', activeRoomCode, 'hands', user.uid);
    const unsubscribe = onSnapshot(
      handRef,
      (snap) => {
        if (!snap.exists()) {
          setHandCards([]);
          return;
        }
        const data = snap.data() as FirestoreHandDoc;
        setHandCards(data.cards ?? []);
      },
      (err) => {
        setErrorMessage(getFriendlyErrorMessage(err));
        try {
          handleFirestoreError(err, OperationType.GET, handPath);
        } catch {
          // Handled via errorMessage
        }
      }
    );

    return unsubscribe;
  }, [authReady, user, activeRoomCode, roomDoc?.phase, roomDoc?.playerIds]);

  // Keep player's online presence accurate across reconnects and tab visibility changes
  useEffect(() => {
    if (!authReady || !user || !activeRoomCode) return;

    if (isOnline) {
      void updatePresenceInRoom({
        uid: user.uid,
        roomCode: activeRoomCode,
        connected: true,
      });
    }

    const handleVisibility = () => {
      void updatePresenceInRoom({
        uid: user.uid,
        roomCode: activeRoomCode,
        connected: document.visibilityState === 'visible' && navigator.onLine,
      });
    };

    const handlePageHide = () => {
      void updatePresenceInRoom({
        uid: user.uid,
        roomCode: activeRoomCode,
        connected: false,
      });
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [authReady, user, activeRoomCode, isOnline]);

  // Automatically absorb pending pickup / blind-picked cards into own hand (and host for bots)
  useEffect(() => {
    if (!authReady || !user || !roomDoc) return;
    const isHost = roomDoc.hostId === user.uid;
    const pendingEntries = Object.entries(roomDoc.pendingPickups ?? {});
    for (const [targetId, cards] of pendingEntries) {
      if (!cards || cards.length === 0) continue;
      const canAbsorb = targetId === user.uid || (isHost && isBotPlayerId(targetId));
      if (!canAbsorb) continue;

      const lockKey = `${roomDoc.roomCode}:${targetId}:${roomDoc.stateVersion}`;
      if (absorbInFlightRef.current.has(lockKey)) continue;
      absorbInFlightRef.current.add(lockKey);

      void absorbPendingPickupsInFirestore({
        roomCode: roomDoc.roomCode,
        targetId,
      }).finally(() => {
        window.setTimeout(() => absorbInFlightRef.current.delete(lockKey), 1200);
      });
    }
  }, [authReady, user, roomDoc]);

  // Automatically finalize TRICK_RESOLVED after the animation pause (host first, backup timer for guests)
  useEffect(() => {
    if (resolveTimerRef.current !== null) {
      window.clearTimeout(resolveTimerRef.current);
      resolveTimerRef.current = null;
    }
    if (!authReady || !user || !roomDoc || roomDoc.phase !== 'TRICK_RESOLVED') {
      return;
    }
    const isHost = roomDoc.hostId === user.uid;
    const targetMs = roomDoc.resolutionDueAt ?? Date.now() + 1900;
    const baseDelay = Math.max(150, targetMs - Date.now());
    const delay = isHost ? baseDelay : baseDelay + 900;

    resolveTimerRef.current = window.setTimeout(() => {
      resolveTimerRef.current = null;
      void finalizeResolvedTrickInFirestore({ roomCode: roomDoc.roomCode });
    }, delay);

    return () => {
      if (resolveTimerRef.current !== null) {
        window.clearTimeout(resolveTimerRef.current);
        resolveTimerRef.current = null;
      }
    };
  }, [authReady, user, roomDoc?.roomCode, roomDoc?.phase, roomDoc?.stateVersion, roomDoc?.resolutionDueAt, roomDoc?.hostId]);

  // Automatically execute bot turns on the host client
  useEffect(() => {
    if (botTimerRef.current !== null) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    if (!authReady || !user || !roomDoc) return;
    if (roomDoc.hostId !== user.uid) return;

    if (
      (roomDoc.phase === 'ACE_OF_SPADES_START' || roomDoc.phase === 'PLAYING') &&
      roomDoc.currentTurnPlayerId &&
      isBotPlayerId(roomDoc.currentTurnPlayerId)
    ) {
      botTimerRef.current = window.setTimeout(() => {
        botTimerRef.current = null;
        void playBotTurnIfNeeded({ room: roomDoc }).catch((err) => {
          console.warn('Bot move skipped:', err);
        });
      }, 850);
    }

    return () => {
      if (botTimerRef.current !== null) {
        window.clearTimeout(botTimerRef.current);
        botTimerRef.current = null;
      }
    };
  }, [authReady, user, roomDoc]);

  // Automatically handle privacy-preserving 2-player blind pick completion
  useEffect(() => {
    if (!authReady || !user || !roomDoc) return;
    if (roomDoc.phase !== 'BLIND_PICK' || !roomDoc.blindPick) {
      blindPickInFlightRef.current = '';
      return;
    }

    const bp = roomDoc.blindPick;
    const isHost = roomDoc.hostId === user.uid;
    const lockKey = `${roomDoc.roomCode}:${roomDoc.stateVersion}`;

    // If bot is the picker and hasn't chosen yet, host chooses a random index
    if (
      isHost &&
      isBotPlayerId(bp.pickerId) &&
      (bp.selectedIndex === null || bp.selectedIndex === undefined)
    ) {
      if (blindPickInFlightRef.current === lockKey) return;
      blindPickInFlightRef.current = lockKey;
      const timer = window.setTimeout(() => {
        const randIdx = Math.floor(Math.random() * Math.max(1, bp.targetCardCount));
        void completeBlindPickInFirestore({
          roomCode: roomDoc.roomCode,
          cardIndexOverride: randIdx,
        }).catch(() => {});
      }, 900);
      return () => window.clearTimeout(timer);
    }

    // If a human picker selected an index, the target player (or host for bot target) transfers that card
    if (
      bp.selectedIndex !== null &&
      bp.selectedIndex !== undefined &&
      (bp.targetId === user.uid || (isHost && isBotPlayerId(bp.targetId)))
    ) {
      if (blindPickInFlightRef.current === lockKey) return;
      blindPickInFlightRef.current = lockKey;
      void completeBlindPickInFirestore({
        roomCode: roomDoc.roomCode,
      }).catch(() => {});
    }
  }, [authReady, user, roomDoc]);

  // Compose ClientGameState preserving the exact UI shape used by GameTable & LobbyScreen
  const gameState = useMemo<ClientGameState | null>(() => {
    if (!user || !roomDoc) return null;

    const myPendingCards = roomDoc.pendingPickups?.[user.uid] ?? [];
    const seenIds = new Set(handCards.map((c) => c.id));
    const mergedHand =
      myPendingCards.length > 0
        ? sortHand(
            [...handCards, ...myPendingCards.filter((c) => !seenIds.has(c.id))],
            'suit'
          )
        : handCards;

    const me = roomDoc.players.find((p) => p.id === user.uid);
    const mySeatIndex = me?.seatIndex ?? 0;
    const isOpeningAce = roomDoc.phase === 'ACE_OF_SPADES_START';
    const isMyTurn =
      (roomDoc.phase === 'ACE_OF_SPADES_START' || roomDoc.phase === 'PLAYING') &&
      roomDoc.currentTurnPlayerId === user.uid;

    const legalCardIds = getLegalCardIds(
      mergedHand,
      isMyTurn,
      isOpeningAce,
      roomDoc.currentTrick
    );

    const publicPlayers: PublicPlayer[] = roomDoc.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatarId: p.avatarId,
      seatIndex: p.seatIndex,
      isHost: p.isHost,
      isBot: p.isBot,
      connected: p.isBot ? true : p.connected,
      cardCount: p.cardCount,
      pickupsCount: p.pickupsCount,
      finished: p.finished,
      finishPosition: p.finishPosition,
      hasAceOfSpadesHidden: p.hasAceOfSpadesHidden,
    }));

    const rankings =
      roomDoc.phase === 'GAME_OVER'
        ? computeRankings(
            roomDoc.players.map((p) => ({
              id: p.id,
              name: p.name,
              avatarId: p.avatarId,
              isBot: p.isBot,
              hand: Array.from({ length: p.cardCount }, () => ({
                id: 'placeholder',
                suit: 'spades' as const,
                rank: '2' as const,
              })),
              pickupsCount: p.pickupsCount,
              finishPosition: p.finishPosition,
            }))
          )
        : [];

    const statusMessage = buildStatusMessage({
      phase: roomDoc.phase,
      maxPlayers: roomDoc.maxPlayers,
      players: roomDoc.players.map((p) => ({
        id: p.id,
        name: p.name,
        avatarId: p.avatarId,
        isBot: p.isBot,
        seatIndex: p.seatIndex,
        handCount: p.cardCount,
        pickupsCount: p.pickupsCount,
        finishPosition: p.finishPosition,
      })),
      viewerId: user.uid,
      viewerHand: mergedHand,
      currentTurnSeatIndex: roomDoc.currentTurnSeatIndex,
      currentTrick: roomDoc.currentTrick,
      lastResolution: roomDoc.lastResolution,
      blindPick: roomDoc.blindPick,
      roundNumber: roomDoc.roundNumber,
    });

    return {
      roomCode: roomDoc.roomCode,
      phase: roomDoc.phase,
      maxPlayers: roomDoc.maxPlayers,
      players: publicPlayers,
      myPlayerId: user.uid,
      mySeatIndex,
      myHand: mergedHand,
      legalCardIds,
      currentTurnPlayerId: roomDoc.currentTurnPlayerId,
      currentTurnSeatIndex: roomDoc.currentTurnSeatIndex,
      startingPlayerId: roomDoc.startingPlayerId,
      leadSuit: roomDoc.currentTrick[0]?.card.suit ?? null,
      currentTrick: roomDoc.currentTrick,
      lastResolution: roomDoc.lastResolution,
      blindPick: roomDoc.blindPick,
      roundNumber: roomDoc.roundNumber,
      asideCardCount: roomDoc.asideCardCount,
      discardedCardCount: roomDoc.discardedCardCount,
      rankings,
      statusMessage,
    };
  }, [user, roomDoc, handCards]);

  const signInWithGoogle = useCallback(async () => {
    setAuthLoading(true);
    setErrorMessage(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setErrorMessage(getFriendlyErrorMessage(err));
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setErrorMessage(null);
    try {
      if (user && activeRoomCode) {
        await leaveRoomInFirestore({ uid: user.uid, roomCode: activeRoomCode });
      }
      await signOut(auth);
      setActiveRoomCode('');
      setRoomDoc(null);
      setHandCards([]);
    } catch (err) {
      setErrorMessage(getFriendlyErrorMessage(err));
    }
  }, [user, activeRoomCode]);

  const sendMessage = useCallback(
    (msg: ClientMessage) => {
      if (!user) {
        setErrorMessage('Please sign in with Google to play online.');
        return;
      }

      setErrorMessage(null);
      const run = async () => {
        switch (msg.type) {
          case 'room:create': {
            const code = await createRoomInFirestore({
              user,
              playerName: msg.playerName,
              avatarId: msg.avatarId,
              maxPlayers: msg.maxPlayers,
              startWithBots: false,
            });
            setProfileName(msg.playerName);
            setProfileAvatarId(msg.avatarId);
            setActiveRoomCode(code);
            break;
          }
          case 'room:create_bot_match': {
            const code = await createRoomInFirestore({
              user,
              playerName: msg.playerName,
              avatarId: msg.avatarId,
              maxPlayers: msg.maxPlayers,
              startWithBots: true,
            });
            setProfileName(msg.playerName);
            setProfileAvatarId(msg.avatarId);
            setActiveRoomCode(code);
            break;
          }
          case 'room:join': {
            lastJoinedInviteRef.current = true;
            const code = await joinRoomInFirestore({
              user,
              roomCode: msg.roomCode,
              playerName: msg.playerName,
              avatarId: msg.avatarId,
            });
            setProfileName(msg.playerName);
            setProfileAvatarId(msg.avatarId);
            setActiveRoomCode(code);
            break;
          }
          case 'room:update_settings': {
            if (!activeRoomCode) return;
            await updateRoomSettingsInFirestore({
              uid: user.uid,
              roomCode: activeRoomCode,
              maxPlayers: msg.maxPlayers,
            });
            break;
          }
          case 'room:add_bot': {
            if (!activeRoomCode) return;
            await addBotInFirestore({
              uid: user.uid,
              roomCode: activeRoomCode,
              count: msg.count ?? 1,
            });
            break;
          }
          case 'room:remove_bot': {
            if (!activeRoomCode) return;
            await removeBotInFirestore({
              uid: user.uid,
              roomCode: activeRoomCode,
              botId: msg.playerId,
            });
            break;
          }
          case 'room:replace_disconnected_with_bot': {
            if (!activeRoomCode) return;
            await replaceDisconnectedWithBotInFirestore({
              uid: user.uid,
              roomCode: activeRoomCode,
              targetPlayerId: msg.playerId,
            });
            break;
          }
          case 'room:start_game': {
            if (!activeRoomCode) return;
            await startNewDealInFirestore({
              uid: user.uid,
              roomCode: activeRoomCode,
              isPlayAgain: false,
            });
            break;
          }
          case 'game:play_card': {
            if (!activeRoomCode) return;
            await playCardsInFirestore({
              roomCode: activeRoomCode,
              actorId: user.uid,
              cardIds: [msg.cardId],
            });
            break;
          }
          case 'game:play_set': {
            if (!activeRoomCode) return;
            await playCardsInFirestore({
              roomCode: activeRoomCode,
              actorId: user.uid,
              cardIds: msg.cardIds,
            });
            break;
          }
          case 'game:pick_blind_card': {
            if (!activeRoomCode) return;
            await selectBlindPickIndexInFirestore({
              roomCode: activeRoomCode,
              pickerId: user.uid,
              cardIndex: msg.cardIndex,
            });
            break;
          }
          case 'game:play_again': {
            if (!activeRoomCode) return;
            await startNewDealInFirestore({
              uid: user.uid,
              roomCode: activeRoomCode,
              isPlayAgain: true,
            });
            break;
          }
          case 'room:leave': {
            const roomToLeave = activeRoomCode;
            setActiveRoomCode('');
            setRoomDoc(null);
            setHandCards([]);
            if (roomToLeave) {
              await leaveRoomInFirestore({
                uid: user.uid,
                roomCode: roomToLeave,
              });
            }
            break;
          }
          default:
            break;
        }
      };

      void run().catch((err) => {
        setErrorMessage(getFriendlyErrorMessage(err));
      });
    },
    [user, activeRoomCode]
  );

  return {
    authReady,
    authLoading,
    user,
    profileName,
    profileAvatarId,
    connected: authReady && isOnline,
    reconnecting: !authReady || !isOnline,
    gameState,
    errorMessage,
    signInWithGoogle,
    signOutUser,
    clearError,
    sendMessage,
  };
}
