import { useEffect, useRef, useState } from 'react';
import { useFirebaseGame } from './hooks/useFirebaseGame';
import { LobbyScreen } from './components/LobbyScreen';
import { GameTable } from './components/GameTable';
import { GameOverModal } from './components/GameOverModal';
import { RulesModal } from './components/RulesModal';
import { soundFX } from './utils/sound';

import { extractRoomCode } from './shared/gameEngine';

export default function App() {
  const [initialRoomCode] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('room') || params.get('code') || '';
    if (fromQuery) return extractRoomCode(fromQuery);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const fromHash = hashParams.get('room') || hashParams.get('code') || '';
    if (fromHash) return extractRoomCode(fromHash);
    const pathMatch = window.location.pathname.match(/\/room\/([a-zA-Z0-9]+)/i);
    return pathMatch?.[1] ? extractRoomCode(pathMatch[1]) : '';
  });

  const {
    authReady,
    authLoading,
    user,
    profileName,
    profileAvatarId,
    connected,
    reconnecting,
    gameState,
    errorMessage,
    signInWithGoogle,
    signOutUser,
    clearError,
    sendMessage,
  } = useFirebaseGame(initialRoomCode);

  const [rulesOpen, setRulesOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return Boolean(document.fullscreenElement);
  });
  const autoFullscreenDoneRef = useRef(false);

  const [isPortraitRotated, setIsPortraitRotated] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(orientation: portrait) and (max-width: 1023px)').matches;
  });

  const lockLandscapeOrientation = () => {
    const orientation = window.screen?.orientation as
      | (ScreenOrientation & { lock?: (orientation: string) => Promise<void> })
      | undefined;
    if (orientation?.lock) {
      orientation.lock('landscape').catch(() => {
        // Fallback handled automatically by CSS .forced-landscape-stage
      });
    }
  };

  const enterFullscreen = async () => {
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    try {
      if (!document.fullscreenElement) {
        if (docEl.requestFullscreen) {
          await docEl.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
        } else if (docEl.webkitRequestFullscreen) {
          await docEl.webkitRequestFullscreen();
        }
      }
    } catch {
      // Ignore if browser/iframe blocks Fullscreen API
    }
    lockLandscapeOrientation();
  };

  const handleToggleFullscreen = async () => {
    autoFullscreenDoneRef.current = true;
    const doc = document as Document & {
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    try {
      if (document.fullscreenElement) {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      } else {
        await enterFullscreen();
      }
    } catch {
      // ignore
    }
  };

  // Lock entire app (home screen + gameplay) to landscape & enter fullscreen on first interaction
  useEffect(() => {
    lockLandscapeOrientation();

    const mq = window.matchMedia('(orientation: portrait) and (max-width: 1023px)');
    const updatePortrait = () => setIsPortraitRotated(mq.matches);
    updatePortrait();
    mq.addEventListener('change', updatePortrait);

    const updateFullscreen = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (active) {
        lockLandscapeOrientation();
      }
    };
    document.addEventListener('fullscreenchange', updateFullscreen);
    document.addEventListener('webkitfullscreenchange', updateFullscreen);

    const handleFirstInteraction = (e: MouseEvent) => {
      if (autoFullscreenDoneRef.current) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-fullscreen-toggle="true"]')) {
        autoFullscreenDoneRef.current = true;
        return;
      }
      autoFullscreenDoneRef.current = true;
      void enterFullscreen();
    };
    window.addEventListener('click', handleFirstInteraction, { capture: true, once: true });

    return () => {
      mq.removeEventListener('change', updatePortrait);
      document.removeEventListener('fullscreenchange', updateFullscreen);
      document.removeEventListener('webkitfullscreenchange', updateFullscreen);
      window.removeEventListener('click', handleFirstInteraction, { capture: true });
      const orientation = window.screen?.orientation as
        | (ScreenOrientation & { unlock?: () => void })
        | undefined;
      if (orientation?.unlock) {
        try {
          orientation.unlock();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Track previous state for audio cues
  const prevTrickLenRef = useRef<number>(0);
  const prevPhaseRef = useRef<string | null>(null);

  useEffect(() => {
    if (!gameState) {
      prevTrickLenRef.current = 0;
      prevPhaseRef.current = null;
      return;
    }

    const prevLen = prevTrickLenRef.current;
    const prevPhase = prevPhaseRef.current;

    if (gameState.currentTrick.length > prevLen) {
      if (prevPhase === 'ACE_OF_SPADES_START' && gameState.phase === 'PLAYING') {
        soundFX.playAceStart();
      } else {
        soundFX.playCardSnap();
      }
    }

    if (prevPhase !== 'TRICK_RESOLVED' && gameState.phase === 'TRICK_RESOLVED') {
      if (gameState.lastResolution?.outcome === 'PICKUP') {
        soundFX.playVanish();
      } else if (gameState.lastResolution?.outcome === 'CLEARED') {
        soundFX.playTrickWon();
      }
    }

    if (prevPhase !== 'GAME_OVER' && gameState.phase === 'GAME_OVER') {
      soundFX.playGameOver();
    }

    prevTrickLenRef.current = gameState.currentTrick.length;
    prevPhaseRef.current = gameState.phase;
  }, [gameState]);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundFX.setMuted(next);
  };

  const inActiveGame = gameState && gameState.phase !== 'LOBBY';

  return (
    <div className="fixed inset-0 w-screen h-dvh overflow-hidden bg-[#08130E] text-stone-100">
      <div className="forced-landscape-stage relative flex flex-col overflow-hidden">
        {inActiveGame ? (
          <GameTable
            gameState={gameState}
            muted={muted}
            isPortraitRotated={isPortraitRotated}
            isFullscreen={isFullscreen}
            errorMessage={errorMessage}
            onToggleMute={handleToggleMute}
            onToggleFullscreen={handleToggleFullscreen}
            onOpenRules={() => setRulesOpen(true)}
            sendMessage={sendMessage}
          />
        ) : (
          <LobbyScreen
            authReady={authReady}
            authLoading={authLoading}
            isAuthenticated={Boolean(user)}
            userEmail={user?.email ?? null}
            profileName={profileName}
            profileAvatarId={profileAvatarId}
            connected={connected}
            reconnecting={reconnecting}
            gameState={gameState}
            initialRoomCode={initialRoomCode}
            isPortraitRotated={isPortraitRotated}
            isFullscreen={isFullscreen}
            errorMessage={errorMessage}
            onSignIn={signInWithGoogle}
            onSignOut={signOutUser}
            onClearError={clearError}
            onToggleFullscreen={handleToggleFullscreen}
            onOpenRules={() => setRulesOpen(true)}
            sendMessage={sendMessage}
          />
        )}

        {gameState && gameState.phase === 'GAME_OVER' && (
          <GameOverModal
            gameState={gameState}
            onPlayAgain={() => sendMessage({ type: 'game:play_again' })}
            onMainMenu={() => sendMessage({ type: 'room:leave' })}
          />
        )}

        <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      </div>
    </div>
  );
}
