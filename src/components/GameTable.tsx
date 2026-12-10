import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpDown,
  BookOpen,
  Bot,
  Check,
  Copy,
  Layers,
  LogOut,
  RotateCw,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import { Card, ClientGameState, ClientMessage, PublicPlayer } from '../shared/types';
import {
  ACE_OF_SPADES_ID,
  SUIT_LABELS,
  SUIT_SYMBOLS,
  sortHand,
} from '../shared/gameEngine';
import { CardBack, PlayingCard } from './PlayingCard';
import { PlayerAvatar } from './PlayerAvatar';

const FELT_BG_URL = '/src/assets/images/game_card_table_felt_1796923860467.jpg';

interface SeatPosition {
  x: number;
  y: number;
  flyDx: number;
  flyDy: number;
}

function getSeatPositions(totalPlayers: number): SeatPosition[] {
  const presets: Record<number, Array<{ x: number; y: number }>> = {
    3: [
      { x: 50, y: 88 },
      { x: 22, y: 24 },
      { x: 78, y: 24 },
    ],
    4: [
      { x: 50, y: 88 },
      { x: 10, y: 50 },
      { x: 50, y: 14 },
      { x: 90, y: 50 },
    ],
    5: [
      { x: 50, y: 88 },
      { x: 13, y: 65 },
      { x: 25, y: 18 },
      { x: 75, y: 18 },
      { x: 87, y: 65 },
    ],
    6: [
      { x: 50, y: 88 },
      { x: 12, y: 65 },
      { x: 19, y: 22 },
      { x: 50, y: 13 },
      { x: 81, y: 22 },
      { x: 88, y: 65 },
    ],
    7: [
      { x: 50, y: 88 },
      { x: 11, y: 67 },
      { x: 14, y: 31 },
      { x: 35, y: 13 },
      { x: 65, y: 13 },
      { x: 86, y: 31 },
      { x: 89, y: 67 },
    ],
    8: [
      { x: 50, y: 88 },
      { x: 11, y: 68 },
      { x: 10, y: 40 },
      { x: 26, y: 14 },
      { x: 50, y: 11 },
      { x: 74, y: 14 },
      { x: 90, y: 40 },
      { x: 89, y: 68 },
    ],
  };

  const coords = presets[totalPlayers] ?? presets[4];
  return coords.map((pt) => ({
    x: pt.x,
    y: pt.y,
    flyDx: (pt.x - 50) * 3.6,
    flyDy: (pt.y - 48) * 2.6,
  }));
}

interface GameTableProps {
  gameState: ClientGameState;
  muted: boolean;
  errorMessage: string | null;
  onToggleMute: () => void;
  onOpenRules: () => void;
  sendMessage: (msg: ClientMessage) => void;
}

export const GameTable: React.FC<GameTableProps> = ({
  gameState,
  muted,
  errorMessage,
  onToggleMute,
  onOpenRules,
  sendMessage,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [sortMode, setSortMode] = useState<'suit' | 'rank' | 'custom'>('suit');
  const [customOrderIds, setCustomOrderIds] = useState<string[]>([]);
  const [draggedCardId, setDraggedCardId] = useState<string | null>(null);

  // Keep customOrderIds synchronized when cards are dealt, played, or picked up
  useEffect(() => {
    const serverIds = new Set(gameState.myHand.map((c) => c.id));
    setCustomOrderIds((prev) => {
      const kept = prev.filter((id) => serverIds.has(id));
      const keptSet = new Set(kept);
      const newlyAdded = gameState.myHand
        .filter((c) => !keptSet.has(c.id))
        .map((c) => c.id);

      if (newlyAdded.length === 0 && kept.length === gameState.myHand.length) {
        return kept;
      }

      if (sortMode === 'custom' && kept.length > 0) {
        return [...kept, ...newlyAdded];
      }

      const mode = sortMode === 'rank' ? 'rank' : 'suit';
      return sortHand(gameState.myHand, mode).map((c) => c.id);
    });
  }, [gameState.myHand, sortMode]);

  const arrangedHand: Card[] = useMemo(() => {
    if (sortMode === 'suit') {
      return sortHand(gameState.myHand, 'suit');
    }
    if (sortMode === 'rank') {
      return sortHand(gameState.myHand, 'rank');
    }
    const byId = new Map(gameState.myHand.map((c) => [c.id, c]));
    const ordered: Card[] = [];
    for (const id of customOrderIds) {
      const card = byId.get(id);
      if (card) {
        ordered.push(card);
        byId.delete(id);
      }
    }
    for (const leftover of byId.values()) {
      ordered.push(leftover);
    }
    return ordered;
  }, [gameState.myHand, sortMode, customOrderIds]);

  const handleSortClick = (nextMode: 'suit' | 'rank') => {
    setSortMode(nextMode);
    setCustomOrderIds(sortHand(gameState.myHand, nextMode).map((c) => c.id));
  };

  const handleDropOnCard = (targetCardId: string) => {
    if (!draggedCardId || draggedCardId === targetCardId) {
      setDraggedCardId(null);
      return;
    }
    const currentIds = arrangedHand.map((c) => c.id);
    const fromIdx = currentIds.indexOf(draggedCardId);
    const toIdx = currentIds.indexOf(targetCardId);
    if (fromIdx === -1 || toIdx === -1) {
      setDraggedCardId(null);
      return;
    }
    const next = [...currentIds];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setSortMode('custom');
    setCustomOrderIds(next);
    setDraggedCardId(null);
  };

  const me = gameState.players.find((p) => p.id === gameState.myPlayerId);
  const isHost = Boolean(me?.isHost);
  const totalPlayers = gameState.players.length;
  const seatPositions = useMemo(
    () => getSeatPositions(totalPlayers),
    [totalPlayers]
  );

  const getRelativeIndex = (seatIndex: number): number => {
    return (seatIndex - gameState.mySeatIndex + totalPlayers) % totalPlayers;
  };

  const opponents: Array<{ player: PublicPlayer; pos: SeatPosition }> = useMemo(() => {
    return gameState.players
      .filter((p) => p.id !== gameState.myPlayerId)
      .map((player) => {
        const rel =
          (player.seatIndex - gameState.mySeatIndex + totalPlayers) % totalPlayers;
        return {
          player,
          pos: seatPositions[rel] ?? seatPositions[1],
        };
      });
  }, [gameState.players, gameState.myPlayerId, gameState.mySeatIndex, totalPlayers, seatPositions]);

  const legalSet = useMemo(
    () => new Set(gameState.legalCardIds),
    [gameState.legalCardIds]
  );

  const isMyTurn =
    (gameState.phase === 'ACE_OF_SPADES_START' || gameState.phase === 'PLAYING') &&
    gameState.currentTurnPlayerId === gameState.myPlayerId;

  const isTrickResolved = gameState.phase === 'TRICK_RESOLVED';
  const resolution = gameState.lastResolution;
  const isPickupResolution =
    isTrickResolved && resolution?.outcome === 'PICKUP';
  const isClearedResolution =
    isTrickResolved && resolution?.outcome === 'CLEARED';

  const pickupSeatPos =
    isPickupResolution && resolution
      ? seatPositions[getRelativeIndex(resolution.takerSeatIndex)]
      : null;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(gameState.roomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  const handCount = arrangedHand.length;
  const overlapClass =
    handCount >= 14
      ? '-ml-9 sm:-ml-7 md:-ml-6'
      : handCount >= 10
        ? '-ml-7 sm:-ml-5 md:-ml-4'
        : '-ml-4 sm:-ml-3 md:-ml-2';

  const activeLeadSuit = gameState.leadSuit;

  return (
    <div className="h-dvh w-screen overflow-hidden bg-[#08130E] text-stone-100 flex flex-col select-none">
      {/* Compact Portrait Hint Banner */}
      <div className="hidden max-sm:portrait:flex items-center justify-center gap-2 px-3 py-1.5 bg-amber-500/15 border-b border-amber-400/30 text-[11px] text-amber-200">
        <RotateCw className="w-3.5 h-3.5 shrink-0" />
        <span>Rotate your device to landscape for the full card table view</span>
      </div>

      {/* Top HUD Bar */}
      <header className="shrink-0 h-12 px-4 md:px-6 bg-[#0B1812] border-b border-stone-800/90 flex items-center justify-between gap-4 z-20">
        <div className="flex items-center gap-3 shrink-0">
          <span className="font-display text-base md:text-lg font-bold text-stone-100 whitespace-nowrap">
            Royal Spades
          </span>
          <button
            type="button"
            onClick={handleCopyCode}
            title="Copy room code"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-stone-900 border border-stone-700/80 hover:border-amber-400/60 text-xs font-mono text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedCode ? (
              <Check className="w-3 h-3 text-emerald-400" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            {gameState.roomCode}
          </button>
        </div>

        <div className="hidden sm:flex items-center gap-3 text-xs text-stone-300 tabular-nums whitespace-nowrap">
          <span>
            Round <strong className="font-mono text-stone-100">{gameState.roundNumber}</strong>
          </span>
          <span className="text-stone-600" aria-hidden="true">
            ·
          </span>
          <span>
            Cleared{' '}
            <strong className="font-mono text-emerald-300">
              {gameState.discardedCardCount}
            </strong>
          </span>
          <span className="text-stone-600" aria-hidden="true">
            ·
          </span>
          <span>
            Deck Aside{' '}
            <strong className="font-mono text-stone-100">
              {gameState.asideCardCount}
            </strong>
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
            className="p-2 rounded-lg text-stone-300 hover:text-white hover:bg-stone-800 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onOpenRules}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-stone-300 hover:text-white hover:bg-stone-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Rules</span>
          </button>
          <button
            type="button"
            onClick={() => sendMessage({ type: 'room:leave' })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-stone-300 border border-stone-700 hover:border-stone-500 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Leave</span>
          </button>
        </div>
      </header>

      {/* Main Landscape Table Arena */}
      <main className="relative flex-1 min-h-0 flex flex-col justify-between overflow-hidden">
        <div className="absolute inset-0 pointer-events-none">
          <img
            src={FELT_BG_URL}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-90"
          />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(12,48,32,0.18)_0%,rgba(6,16,12,0.72)_100%)]" />
        </div>

        {/* Opponents & Center Trick */}
        <div className="relative flex-1 min-h-0 w-full max-w-[1440px] mx-auto">
          {opponents.map(({ player, pos }) => {
            const isTurn =
              (gameState.phase === 'ACE_OF_SPADES_START' ||
                gameState.phase === 'PLAYING') &&
              gameState.currentTurnPlayerId === player.id;
            const isPickupTaker =
              isPickupResolution && resolution?.takerId === player.id;
            const isClearedLeader =
              isClearedResolution && resolution?.takerId === player.id;

            return (
              <div
                key={player.id}
                style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 z-10"
              >
                <div
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border transition-all duration-200 backdrop-blur-xs ${
                    isPickupTaker
                      ? 'bg-rose-950/90 border-rose-400 shadow-[0_0_24px_rgba(251,113,133,0.45)] scale-105'
                      : isClearedLeader
                        ? 'bg-emerald-950/90 border-emerald-400 shadow-[0_0_24px_rgba(52,211,153,0.4)] scale-105'
                        : isTurn
                          ? 'bg-stone-950/90 border-amber-400 shadow-[0_0_22px_rgba(251,191,36,0.35)]'
                          : 'bg-stone-950/80 border-stone-700/80'
                  }`}
                >
                  <PlayerAvatar
                    name={player.name}
                    avatarId={player.avatarId}
                    isBot={player.isBot}
                    size="sm"
                    isTurn={isTurn}
                  />

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs md:text-sm font-semibold text-stone-100 truncate max-w-[96px]">
                        {player.name}
                      </span>
                      {player.isBot && (
                        <Bot
                          className="w-3 h-3 text-stone-400 shrink-0"
                          aria-label="Computer player"
                        />
                      )}
                      {!player.connected && !player.isBot && (
                        <WifiOff
                          className="w-3 h-3 text-rose-400 shrink-0"
                          aria-label="Disconnected"
                        />
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-stone-300 tabular-nums mt-0.5">
                      <span className="font-semibold text-stone-100">
                        {player.cardCount}{' '}
                        {player.cardCount === 1 ? 'card' : 'cards'}
                      </span>
                      {player.pickupsCount > 0 && (
                        <>
                          <span className="text-stone-600" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-rose-300">
                            +{player.pickupsCount} picked
                          </span>
                        </>
                      )}
                    </div>

                    {isTurn && (
                      <div className="text-[10px] font-semibold tracking-wide text-amber-300 uppercase mt-0.5">
                        {gameState.phase === 'ACE_OF_SPADES_START'
                          ? 'Plays ♠A'
                          : 'Active Turn'}
                      </div>
                    )}

                    {isPickupTaker && (
                      <div className="text-[10px] font-semibold tracking-wide text-rose-300 uppercase mt-0.5">
                        Takes All Cards
                      </div>
                    )}

                    {!player.connected && !player.isBot && isHost && (
                      <button
                        type="button"
                        onClick={() =>
                          sendMessage({
                            type: 'room:replace_disconnected_with_bot',
                            playerId: player.id,
                          })
                        }
                        className="mt-1 text-[10px] font-medium text-amber-300 underline hover:text-amber-200 cursor-pointer"
                      >
                        Replace with Bot
                      </button>
                    )}
                  </div>

                  {player.cardCount > 0 && (
                    <div
                      className="hidden md:flex items-center -space-x-5 pl-1"
                      aria-hidden="true"
                    >
                      {Array.from({
                        length: Math.min(3, player.cardCount),
                      }).map((_, i) => (
                        <CardBack
                          key={i}
                          size="xs"
                          className={
                            i === 1 ? '-rotate-3' : i === 2 ? 'rotate-6' : '-rotate-6'
                          }
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {/* Center Trick Arena */}
          <div className="absolute left-1/2 top-[50%] -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center z-10 w-[min(90vw,580px)] pointer-events-none">
            <div
              className={`mb-3 px-4 py-1.5 rounded-lg border text-center shadow-lg transition-colors ${
                isPickupResolution
                  ? 'bg-rose-950/90 border-rose-500/60'
                  : 'bg-stone-950/85 border-stone-700/80'
              }`}
            >
              <div className="text-xs md:text-sm font-medium text-stone-100">
                {gameState.statusMessage}
              </div>
              {activeLeadSuit && gameState.phase === 'PLAYING' && (
                <div className="text-[11px] text-stone-300 mt-0.5 flex items-center justify-center gap-1.5">
                  <span>Lead Suit:</span>
                  <span
                    className={`font-semibold ${
                      activeLeadSuit === 'hearts' ||
                      activeLeadSuit === 'diamonds'
                        ? 'text-rose-400'
                        : 'text-stone-100'
                    }`}
                  >
                    {SUIT_SYMBOLS[activeLeadSuit]} {SUIT_LABELS[activeLeadSuit]}
                  </span>
                </div>
              )}
            </div>

            <div className="relative min-h-[130px] md:min-h-[150px] flex items-center justify-center">
              <AnimatePresence mode="popLayout">
                {gameState.currentTrick.length === 0 ? (
                  <motion.div
                    key="empty-center"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="w-24 h-32 rounded-xl border-2 border-dashed border-emerald-300/20 flex flex-col items-center justify-center text-center px-2"
                  >
                    <span className="text-2xl text-emerald-200/30">♠</span>
                    <span className="text-[11px] text-emerald-100/40 mt-1">
                      {gameState.phase === 'ACE_OF_SPADES_START'
                        ? 'Play ♠A'
                        : 'Trick Zone'}
                    </span>
                  </motion.div>
                ) : (
                  <div className="flex flex-wrap items-center justify-center gap-2 md:gap-3">
                    {gameState.currentTrick.map((play, idx) => {
                      const rel = getRelativeIndex(play.seatIndex);
                      const origin = seatPositions[rel] ?? {
                        flyDx: 0,
                        flyDy: 120,
                      };
                      const owner = gameState.players.find(
                        (p) => p.id === play.playerId
                      );
                      const isHighestLead =
                        isTrickResolved &&
                        resolution?.takerId === play.playerId;
                      const isVoidTrigger =
                        isPickupResolution &&
                        resolution?.triggerPlayerId === play.playerId;

                      return (
                        <motion.div
                          key={play.card.id}
                          initial={{
                            opacity: 0,
                            x: origin.flyDx * 0.45,
                            y: origin.flyDy * 0.45,
                            scale: 0.72,
                            rotate: idx % 2 === 0 ? -8 : 8,
                          }}
                          animate={
                            isClearedResolution
                              ? {
                                  opacity: 0,
                                  scale: 0.45,
                                  y: -24,
                                  filter: 'blur(6px)',
                                }
                              : pickupSeatPos
                                ? {
                                    opacity: 0.25,
                                    x: pickupSeatPos.flyDx * 0.55,
                                    y: pickupSeatPos.flyDy * 0.55,
                                    scale: 0.55,
                                  }
                                : {
                                    opacity: 1,
                                    x: 0,
                                    y: 0,
                                    scale: isHighestLead || isVoidTrigger ? 1.07 : 1,
                                    rotate:
                                      (idx - (gameState.currentTrick.length - 1) / 2) *
                                      3,
                                    filter: 'blur(0px)',
                                  }
                          }
                          transition={{
                            duration: isClearedResolution
                              ? 0.55
                              : pickupSeatPos
                                ? 0.6
                                : 0.24,
                            ease: [0.16, 1, 0.3, 1],
                          }}
                          className="flex flex-col items-center"
                        >
                          <PlayingCard
                            card={play.card}
                            size="md"
                            highlightAce={
                              isHighestLead ||
                              isVoidTrigger ||
                              (play.card.id === ACE_OF_SPADES_ID &&
                                gameState.roundNumber === 1)
                            }
                          />
                          <span className="mt-1 px-2 py-0.5 rounded bg-stone-950/85 text-[11px] font-medium text-stone-200 max-w-[84px] truncate">
                            {owner?.id === gameState.myPlayerId
                              ? 'You'
                              : owner?.name}
                          </span>
                        </motion.div>
                      );
                    })}
                  </div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* Bottom Local Player Dock & Arrangeable Hand */}
        <section
          aria-label="Your Hand"
          className="relative z-20 shrink-0 bg-gradient-to-t from-[#060E0A] via-[#08130E]/95 to-transparent pt-3 pb-3 px-4 md:px-6"
        >
          <div className="max-w-[1440px] mx-auto flex flex-col items-center gap-2.5">
            {/* Local Player Status + Hand Arrangement Controls */}
            <div className="w-full max-w-4xl flex flex-wrap items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-stone-950/85 border border-stone-800">
              <div className="flex items-center gap-2.5">
                <PlayerAvatar
                  name={me?.name ?? 'You'}
                  avatarId={me?.avatarId ?? 0}
                  size="sm"
                  isTurn={isMyTurn}
                />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-stone-100">
                      {me?.name ?? 'You'} (You)
                    </span>
                    {isMyTurn && (
                      <span className="px-2 py-0.5 rounded bg-amber-500 text-stone-950 text-[11px] font-bold uppercase tracking-wide">
                        Your Turn
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-stone-400 tabular-nums">
                    {arrangedHand.length}{' '}
                    {arrangedHand.length === 1 ? 'card' : 'cards'} left
                    {me && me.pickupsCount > 0 ? (
                      <span className="text-rose-300">
                        {' '}
                        · +{me.pickupsCount} picked up
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              {errorMessage && (
                <div className="text-xs font-medium text-rose-300">
                  {errorMessage}
                </div>
              )}

              {/* Hand Arrangement Controls */}
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-stone-400">
                  <ArrowUpDown className="w-3 h-3" />
                  Arrange:
                </span>
                <div className="flex items-center gap-1 p-0.5 bg-stone-900 rounded-lg border border-stone-700/80">
                  <button
                    type="button"
                    onClick={() => handleSortClick('suit')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      sortMode === 'suit'
                        ? 'bg-amber-500 text-stone-950 font-semibold'
                        : 'text-stone-300 hover:text-white'
                    }`}
                  >
                    Suit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSortClick('rank')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      sortMode === 'rank'
                        ? 'bg-amber-500 text-stone-950 font-semibold'
                        : 'text-stone-300 hover:text-white'
                    }`}
                  >
                    Rank
                  </button>
                </div>
                <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-stone-500 pl-1">
                  <Layers className="w-3 h-3" />
                  Drag cards to reorder
                </span>
              </div>
            </div>

            {/* Interactive Arrangeable Card Hand */}
            <div className="w-full flex items-end justify-center pt-3 pb-1 overflow-x-auto">
              <div className="flex items-end justify-center px-6">
                {arrangedHand.map((card, idx) => {
                  const isLegal = legalSet.has(card.id);
                  const shouldDim = isMyTurn && !isLegal;
                  const highlightAce =
                    gameState.phase === 'ACE_OF_SPADES_START' &&
                    isMyTurn &&
                    card.id === ACE_OF_SPADES_ID;

                  return (
                    <div
                      key={card.id}
                      draggable
                      onDragStart={() => setDraggedCardId(card.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleDropOnCard(card.id)}
                      onDragEnd={() => setDraggedCardId(null)}
                      className={`${idx === 0 ? '' : overlapClass} transition-transform`}
                      style={{ zIndex: idx + 1 }}
                    >
                      <PlayingCard
                        card={card}
                        size="lg"
                        playable={isLegal}
                        dimmed={shouldDim}
                        highlightAce={highlightAce}
                        onClick={() => {
                          if (!isMyTurn || !isLegal) return;
                          sendMessage({
                            type: 'game:play_card',
                            cardId: card.id,
                          });
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
