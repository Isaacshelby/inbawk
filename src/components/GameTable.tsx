import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  BookOpen,
  Bot,
  Check,
  Copy,
  LogOut,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import {
  Card,
  ClientGameState,
  ClientMessage,
  PublicPlayer,
  TrickPlay,
} from '../shared/types';
import {
  ACE_OF_SPADES_ID,
  SUIT_LABELS,
  SUIT_SYMBOLS,
  getVoidSets,
  sortHand,
} from '../shared/gameEngine';
import { CardBack, PlayingCard } from './PlayingCard';
import { PlayerAvatar } from './PlayerAvatar';

const FELT_BG_URL = '/src/assets/images/game_card_table_felt_1796923860467.jpg';

type ZoneDirection =
  | 'top'
  | 'top-right'
  | 'right'
  | 'bottom-right'
  | 'bottom'
  | 'bottom-left'
  | 'left'
  | 'top-left';

interface SeatPlacement {
  x: number;
  y: number;
  zoneDir: ZoneDirection;
}

const DIRECTION_VECTORS: Record<ZoneDirection, { dx: number; dy: number }> = {
  top: { dx: 0, dy: -1 },
  'top-right': { dx: 1, dy: -1 },
  right: { dx: 1, dy: 0 },
  'bottom-right': { dx: 1, dy: 1 },
  bottom: { dx: 0, dy: 1 },
  'bottom-left': { dx: -1, dy: 1 },
  left: { dx: -1, dy: 0 },
  'top-left': { dx: -1, dy: -1 },
};

function getSeatPlacements(totalPlayers: number): SeatPlacement[] {
  const presets: Record<number, SeatPlacement[]> = {
    2: [
      { x: 50, y: 98, zoneDir: 'top' },
      { x: 50, y: 7, zoneDir: 'bottom' },
    ],
    3: [
      { x: 50, y: 98, zoneDir: 'top' },
      { x: 14, y: 12, zoneDir: 'bottom-right' },
      { x: 86, y: 12, zoneDir: 'bottom-left' },
    ],
    4: [
      { x: 50, y: 98, zoneDir: 'top' },
      { x: 5, y: 49, zoneDir: 'right' },
      { x: 50, y: 7, zoneDir: 'bottom' },
      { x: 95, y: 49, zoneDir: 'left' },
    ],
    5: [
      { x: 50, y: 98, zoneDir: 'top' },
      { x: 12, y: 84, zoneDir: 'top-right' },
      { x: 14, y: 11, zoneDir: 'bottom-right' },
      { x: 86, y: 11, zoneDir: 'bottom-left' },
      { x: 88, y: 84, zoneDir: 'top-left' },
    ],
    6: [
      { x: 50, y: 98, zoneDir: 'top' },
      { x: 12, y: 84, zoneDir: 'top-right' },
      { x: 14, y: 11, zoneDir: 'bottom-right' },
      { x: 50, y: 7, zoneDir: 'bottom' },
      { x: 86, y: 11, zoneDir: 'bottom-left' },
      { x: 88, y: 84, zoneDir: 'top-left' },
    ],
    7: [
      { x: 50, y: 98, zoneDir: 'top' },
      { x: 14, y: 87, zoneDir: 'top-right' },
      { x: 5, y: 48, zoneDir: 'right' },
      { x: 15, y: 10, zoneDir: 'bottom-right' },
      { x: 85, y: 10, zoneDir: 'bottom-left' },
      { x: 95, y: 48, zoneDir: 'left' },
      { x: 86, y: 87, zoneDir: 'top-left' },
    ],
    8: [
      { x: 50, y: 98, zoneDir: 'top' },
      { x: 14, y: 88, zoneDir: 'top-right' },
      { x: 5, y: 48, zoneDir: 'right' },
      { x: 15, y: 10, zoneDir: 'bottom-right' },
      { x: 50, y: 7, zoneDir: 'bottom' },
      { x: 85, y: 10, zoneDir: 'bottom-left' },
      { x: 95, y: 48, zoneDir: 'left' },
      { x: 86, y: 88, zoneDir: 'top-left' },
    ],
  };

  return presets[totalPlayers] ?? presets[4];
}

function getClusterRestOffset(
  zoneDir: ZoneDirection,
  totalPlayers: number,
  cardDims: { width: number; height: number },
  arenaSize: { width: number; height: number }
): { dx: number; dy: number; rot: number } {
  const W = Math.max(320, arenaSize.width);
  const H = Math.max(180, arenaSize.height);
  const isCompact = H < 290;

  const maxSafeRx = Math.max(
    cardDims.width * 0.9,
    W / 2 - (isCompact ? 148 : 210) - cardDims.width / 2
  );
  const maxSafeRy = Math.max(
    cardDims.height * 0.36,
    H * 0.49 - (isCompact ? 44 : 74) - cardDims.height / 2
  );

  const rX = Math.round(
    Math.min(maxSafeRx, cardDims.width * (totalPlayers >= 7 ? 2.1 : 1.85))
  );
  const rY = Math.round(
    Math.min(maxSafeRy, cardDims.height * (totalPlayers >= 7 ? 0.95 : 0.88))
  );
  const diagX = Math.round(rX * 0.84);
  const diagY = Math.round(rY * 0.84);

  switch (zoneDir) {
    case 'top': // Bottom player (You) -> positioned forward on your side
      return { dx: 0, dy: rY, rot: -2 };
    case 'top-right': // Bottom-left player -> forward toward bottom-left
      return { dx: -diagX, dy: diagY, rot: -6 };
    case 'right': // Left-bottom player -> forward toward left
      return { dx: -rX, dy: 0, rot: -4 };
    case 'bottom-right': // Left-top player -> forward toward top-left
      return { dx: -diagX, dy: -diagY, rot: -3 };
    case 'bottom': // Top player -> forward toward top
      return { dx: 0, dy: -rY, rot: 2 };
    case 'bottom-left': // Top-right player -> forward toward top-right
      return { dx: diagX, dy: -diagY, rot: 4 };
    case 'left': // Right-top player -> forward toward right
      return { dx: rX, dy: 0, rot: 5 };
    case 'top-left': // Right-bottom player -> forward toward bottom-right
      return { dx: diagX, dy: diagY, rot: 4 };
  }
}

function getMultiCardOffset(
  idx: number,
  count: number,
  zoneDir: ZoneDirection,
  cardDims: { width: number; height: number }
): { dx: number; dy: number; rot: number } {
  if (count <= 1) {
    return { dx: 0, dy: 0, rot: 0 };
  }
  const dir = DIRECTION_VECTORS[zoneDir];
  const spread = Math.round(cardDims.width * 0.24);
  const centered = idx - (count - 1) / 2;
  return {
    dx: centered * (dir.dx === 0 ? spread : Math.round(spread * 0.7)) * -1,
    dy: centered * (dir.dy === 0 ? spread : Math.round(spread * 0.5)) * -1,
    rot: centered * 4,
  };
}

interface ActiveDragState {
  cardId: string;
  pointerId: number;
  startX: number;
  startY: number;
  startTime: number;
  dragY: number;
}

interface PendingLocalPlay {
  card: Card;
  startX: number;
  startY: number;
  startScale: number;
}

interface GameTableProps {
  gameState: ClientGameState;
  muted: boolean;
  isPortraitRotated: boolean;
  isFullscreen: boolean;
  errorMessage: string | null;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onOpenRules: () => void;
  sendMessage: (msg: ClientMessage) => void;
}

export const GameTable: React.FC<GameTableProps> = ({
  gameState,
  muted,
  isPortraitRotated,
  isFullscreen,
  errorMessage,
  onToggleMute,
  onToggleFullscreen,
  onOpenRules,
  sendMessage,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const handRailRef = useRef<HTMLDivElement | null>(null);
  const cardElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const launchTimerRef = useRef<number | null>(null);

  const [copiedCode, setCopiedCode] = useState(false);

  const [railWidth, setRailWidth] = useState<number>(960);
  const [stageHeight, setStageHeight] = useState<number>(720);
  const [arenaSize, setArenaSize] = useState<{ width: number; height: number }>({
    width: 900,
    height: 480,
  });
  const [resolutionExitActive, setResolutionExitActive] = useState(false);

  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [activeSetKey, setActiveSetKey] = useState<string | null>(null);
  const [setRange, setSetRange] = useState<{ start: number; end: number } | null>(null);
  const [dragState, setDragState] = useState<ActiveDragState | null>(null);
  const [pendingLocalPlays, setPendingLocalPlays] = useState<PendingLocalPlay[]>([]);

  // Observe hand rail width, arena dimensions, and stage height via ResizeObserver
  useEffect(() => {
    const railEl = handRailRef.current;
    const stageEl = stageRef.current;
    const arenaEl = arenaRef.current;
    if (!railEl && !stageEl && !arenaEl) return;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === railEl) {
          setRailWidth(entry.contentRect.width);
        } else if (entry.target === stageEl) {
          setStageHeight(entry.contentRect.height);
        } else if (entry.target === arenaEl) {
          setArenaSize({
            width: entry.contentRect.width,
            height: entry.contentRect.height,
          });
        }
      }
    });

    if (railEl) observer.observe(railEl);
    if (stageEl) observer.observe(stageEl);
    if (arenaEl) observer.observe(arenaEl);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (launchTimerRef.current !== null) {
        window.clearTimeout(launchTimerRef.current);
      }
    };
  }, []);

  const fullSortedHand: Card[] = useMemo(() => {
    return sortHand(gameState.myHand, 'suit');
  }, [gameState.myHand]);

  const pendingCardIds = useMemo(
    () => new Set(pendingLocalPlays.map((p) => p.card.id)),
    [pendingLocalPlays]
  );

  const arrangedHand: Card[] = useMemo(() => {
    if (pendingLocalPlays.length === 0) return fullSortedHand;
    return fullSortedHand.filter((c) => !pendingCardIds.has(c.id));
  }, [fullSortedHand, pendingLocalPlays.length, pendingCardIds]);

  const isMyTurn =
    (gameState.phase === 'ACE_OF_SPADES_START' || gameState.phase === 'PLAYING') &&
    gameState.currentTurnPlayerId === gameState.myPlayerId;

  const voidSets = useMemo(() => {
    if (!isMyTurn || gameState.phase === 'ACE_OF_SPADES_START') return [];
    return getVoidSets(arrangedHand, gameState.currentTrick, gameState.roundNumber);
  }, [
    isMyTurn,
    gameState.phase,
    arrangedHand,
    gameState.currentTrick,
    gameState.roundNumber,
  ]);

  const getRunKey = useCallback((cards: Card[]) => {
    if (cards.length === 0) return '';
    return `${cards[0].suit}-${cards[0].rank}-${cards[cards.length - 1].rank}`;
  }, []);

  const activeRun = useMemo(() => {
    if (!activeSetKey) return null;
    return voidSets.find((run) => getRunKey(run) === activeSetKey) ?? null;
  }, [activeSetKey, voidSets, getRunKey]);

  const effectiveSetRange = useMemo(() => {
    if (!activeRun || !setRange) return null;
    const maxIdx = activeRun.length - 1;
    const start = Math.max(0, Math.min(setRange.start, maxIdx));
    const end = Math.max(start, Math.min(setRange.end, maxIdx));
    if (end - start + 1 < 3) {
      return { start: 0, end: maxIdx };
    }
    return { start, end };
  }, [activeRun, setRange]);

  const selectedSetCards = useMemo(() => {
    if (!activeRun || !effectiveSetRange) return [];
    return activeRun.slice(effectiveSetRange.start, effectiveSetRange.end + 1);
  }, [activeRun, effectiveSetRange]);

  const selectedSetCardIds = useMemo(
    () => new Set(selectedSetCards.map((c) => c.id)),
    [selectedSetCards]
  );

  // Reset interactive selection/drag state when turn ends or hand changes
  useEffect(() => {
    if (!isMyTurn) {
      setSelectedCardId(null);
      setActiveSetKey(null);
      setSetRange(null);
      setDragState(null);
    }
  }, [isMyTurn]);

  useEffect(() => {
    if (activeSetKey && !voidSets.some((run) => getRunKey(run) === activeSetKey)) {
      setActiveSetKey(null);
      setSetRange(null);
    }
  }, [activeSetKey, voidSets, getRunKey]);

  useEffect(() => {
    if (selectedCardId && !gameState.myHand.some((c) => c.id === selectedCardId)) {
      setSelectedCardId(null);
    }
  }, [gameState.myHand, selectedCardId]);

  useEffect(() => {
    if (pendingLocalPlays.length === 0) return;
    const allSettled = pendingLocalPlays.every((pending) => {
      const inTrick = gameState.currentTrick.some(
        (p) => p.card.id === pending.card.id
      );
      const missingFromHand = !gameState.myHand.some(
        (c) => c.id === pending.card.id
      );
      return inTrick || missingFromHand;
    });
    if (
      allSettled ||
      gameState.phase === 'TRICK_RESOLVED' ||
      Boolean(errorMessage)
    ) {
      setPendingLocalPlays([]);
      if (launchTimerRef.current !== null) {
        window.clearTimeout(launchTimerRef.current);
        launchTimerRef.current = null;
      }
    }
  }, [
    pendingLocalPlays,
    gameState.currentTrick,
    gameState.myHand,
    gameState.phase,
    errorMessage,
  ]);

  const legalSet = useMemo(
    () => new Set(gameState.legalCardIds),
    [gameState.legalCardIds]
  );

  // Dynamic card sizing + controlled overlap calculation via ResizeObserver measurements
  const handLayout = useMemo(() => {
    const count = arrangedHand.length;
    const isWide = railWidth >= 1100;
    const isMedium = railWidth >= 860 && railWidth < 1100;

    let cardWidth =
      stageHeight >= 640 && isWide
        ? 102
        : stageHeight >= 500 && (isWide || isMedium)
          ? 90
          : railWidth >= 740
            ? 74
            : 62;

    const horizontalPad = railWidth >= 900 ? 44 : 24;
    const availableWidth = Math.max(240, railWidth - horizontalPad);

    if (count > 1) {
      const minReadableStep = railWidth >= 880 ? 38 : 31;
      const maxAllowedStep = Math.floor((availableWidth - cardWidth) / (count - 1));

      if (maxAllowedStep < minReadableStep) {
        const fittedWidth = Math.floor(
          availableWidth - (count - 1) * minReadableStep
        );
        cardWidth = Math.max(54, Math.min(cardWidth, fittedWidth));
      }

      const finalMaxStep = Math.floor((availableWidth - cardWidth) / (count - 1));
      const comfortableStep = Math.round(cardWidth * 0.64);
      const step = Math.max(26, Math.min(comfortableStep, finalMaxStep));
      const overlapMargin = Math.min(-10, step - cardWidth);
      const cardHeight = Math.round(cardWidth * 1.42);

      return { cardWidth, cardHeight, overlapMargin };
    }

    return {
      cardWidth,
      cardHeight: Math.round(cardWidth * 1.42),
      overlapMargin: 0,
    };
  }, [arrangedHand.length, railWidth, stageHeight]);

  const me = gameState.players.find((p) => p.id === gameState.myPlayerId);
  const isHost = Boolean(me?.isHost);
  const totalPlayers = gameState.players.length;
  const seatPlacements = useMemo(
    () => getSeatPlacements(totalPlayers),
    [totalPlayers]
  );

  const isTrickResolved = gameState.phase === 'TRICK_RESOLVED';
  const resolution = gameState.lastResolution;
  const isPickupResolution =
    isTrickResolved && resolution?.outcome === 'PICKUP';
  const isClearedResolution =
    isTrickResolved && resolution?.outcome === 'CLEARED';

  // Pause briefly on TRICK_RESOLVED so the final card lands smoothly in the player's zone
  // before the caught or cleared cards slide away
  useEffect(() => {
    if (!isTrickResolved) {
      setResolutionExitActive(false);
      return;
    }
    setResolutionExitActive(false);
    const timer = window.setTimeout(() => {
      setResolutionExitActive(true);
    }, 520);
    return () => window.clearTimeout(timer);
  }, [isTrickResolved, gameState.roundNumber]);

  const zoneCardDims = useMemo(() => {
    if (arenaSize.height < 230) {
      return { width: 46, height: 65 };
    }
    if (arenaSize.height < 320) {
      return { width: 58, height: 82 };
    }
    if (arenaSize.height < 460) {
      return { width: 74, height: 105 };
    }
    return { width: 88, height: 124 };
  }, [arenaSize.height]);

  const measureCardStartCoords = useCallback(
    (handIdx: number, cardEl?: HTMLElement | null) => {
      const count = Math.max(1, arrangedHand.length);
      const step =
        count > 1 ? handLayout.cardWidth + handLayout.overlapMargin : 0;
      let startX = (handIdx - (count - 1) / 2) * step;
      let startY = Math.round(
        arenaSize.height * 0.51 + 72 + handLayout.cardHeight * 0.5
      );

      const arenaEl = arenaRef.current;
      if (arenaEl && cardEl) {
        const arenaRect = arenaEl.getBoundingClientRect();
        const cardRect = cardEl.getBoundingClientRect();
        const cardCenterX = cardRect.left + cardRect.width / 2;
        const cardCenterY = cardRect.top + cardRect.height / 2;

        if (isPortraitRotated) {
          const arenaCenterVpX = arenaRect.right - arenaRect.width * 0.49;
          const arenaCenterVpY = arenaRect.top + arenaRect.height / 2;
          startX = cardCenterY - arenaCenterVpY;
          startY = arenaCenterVpX - cardCenterX;
        } else {
          const arenaCenterVpX = arenaRect.left + arenaRect.width / 2;
          const arenaCenterVpY = arenaRect.top + arenaRect.height * 0.49;
          startX = cardCenterX - arenaCenterVpX;
          startY = cardCenterY - arenaCenterVpY;
        }
      }

      return {
        startX,
        startY,
        startScale: handLayout.cardWidth / zoneCardDims.width,
      };
    },
    [
      arrangedHand.length,
      handLayout.cardWidth,
      handLayout.overlapMargin,
      handLayout.cardHeight,
      arenaSize.height,
      isPortraitRotated,
      zoneCardDims.width,
    ]
  );

  const launchCardPlay = useCallback(
    (card: Card, handIdx: number, cardEl?: HTMLElement | null) => {
      if (!isMyTurn || !legalSet.has(card.id) || pendingLocalPlays.length > 0) {
        return;
      }

      const coords = measureCardStartCoords(handIdx, cardEl);
      setDragState(null);
      setSelectedCardId(null);
      setActiveSetKey(null);
      setSetRange(null);
      setPendingLocalPlays([{ card, ...coords }]);
      sendMessage({ type: 'game:play_card', cardId: card.id });

      if (launchTimerRef.current !== null) {
        window.clearTimeout(launchTimerRef.current);
      }
      launchTimerRef.current = window.setTimeout(() => {
        launchTimerRef.current = null;
        setPendingLocalPlays([]);
      }, 1500);
    },
    [
      isMyTurn,
      legalSet,
      pendingLocalPlays.length,
      measureCardStartCoords,
      sendMessage,
    ]
  );

  const launchSetPlay = useCallback(
    (setCards: Card[]) => {
      if (!isMyTurn || setCards.length < 3 || pendingLocalPlays.length > 0) {
        return;
      }
      const pending: PendingLocalPlay[] = setCards.map((card) => {
        const handIdx = Math.max(
          0,
          arrangedHand.findIndex((c) => c.id === card.id)
        );
        const cardEl = cardElsRef.current.get(card.id) ?? null;
        return {
          card,
          ...measureCardStartCoords(handIdx, cardEl),
        };
      });

      setDragState(null);
      setSelectedCardId(null);
      setActiveSetKey(null);
      setSetRange(null);
      setPendingLocalPlays(pending);
      sendMessage({
        type: 'game:play_set',
        cardIds: setCards.map((c) => c.id),
      });

      if (launchTimerRef.current !== null) {
        window.clearTimeout(launchTimerRef.current);
      }
      launchTimerRef.current = window.setTimeout(() => {
        launchTimerRef.current = null;
        setPendingLocalPlays([]);
      }, 1500);
    },
    [
      isMyTurn,
      pendingLocalPlays.length,
      arrangedHand,
      measureCardStartCoords,
      sendMessage,
    ]
  );

  const arenaCenter = useMemo(
    () => ({
      x: Math.max(320, arenaSize.width) / 2,
      y: Math.max(180, arenaSize.height) * 0.49,
    }),
    [arenaSize.width, arenaSize.height]
  );

  interface PlayerZoneCoords {
    player: PublicPlayer;
    isLocal: boolean;
    seatX: number; // absolute px inside arena
    seatY: number; // absolute px inside arena
    relSeatX: number; // relative to arenaCenter
    relSeatY: number; // relative to arenaCenter
    clusterDx: number; // resting offset from arenaCenter
    clusterDy: number; // resting offset from arenaCenter
    clusterRot: number;
    zoneDir: ZoneDirection;
  }

  const playerZones = useMemo(() => {
    const W = Math.max(320, arenaSize.width);
    const H = Math.max(180, arenaSize.height);
    const isCompactArena = H < 290;
    const edgePadX = isCompactArena ? 10 : 20;
    const edgePadY = isCompactArena ? 8 : 14;
    const seatHalfW = isCompactArena ? 62 : 76;
    const seatHalfH = isCompactArena ? 20 : 25;

    const byPlayerId = new Map<string, PlayerZoneCoords>();
    const list: PlayerZoneCoords[] = [];

    for (const player of gameState.players) {
      const isLocal = player.id === gameState.myPlayerId;
      const rel = (player.seatIndex - gameState.mySeatIndex + totalPlayers) % totalPlayers;
      const placement = seatPlacements[rel] ?? seatPlacements[0];
      const cluster = getClusterRestOffset(
        isLocal ? 'top' : placement.zoneDir,
        totalPlayers,
        zoneCardDims,
        arenaSize
      );

      if (isLocal) {
        const seatX = W / 2;
        const seatY = H + 36;
        const coords: PlayerZoneCoords = {
          player,
          isLocal: true,
          seatX,
          seatY,
          relSeatX: seatX - arenaCenter.x,
          relSeatY: seatY - arenaCenter.y,
          clusterDx: cluster.dx,
          clusterDy: cluster.dy,
          clusterRot: cluster.rot,
          zoneDir: 'top',
        };
        byPlayerId.set(player.id, coords);
        list.push(coords);
        continue;
      }

      const rawSeatX = (placement.x / 100) * W;
      const rawSeatY = (placement.y / 100) * H;
      const seatX = Math.max(
        seatHalfW + edgePadX,
        Math.min(W - seatHalfW - edgePadX, rawSeatX)
      );
      const seatY = Math.max(
        seatHalfH + edgePadY,
        Math.min(H - seatHalfH - edgePadY, rawSeatY)
      );

      const coords: PlayerZoneCoords = {
        player,
        isLocal: false,
        seatX,
        seatY,
        relSeatX: seatX - arenaCenter.x,
        relSeatY: seatY - arenaCenter.y,
        clusterDx: cluster.dx,
        clusterDy: cluster.dy,
        clusterRot: cluster.rot,
        zoneDir: placement.zoneDir,
      };
      byPlayerId.set(player.id, coords);
      list.push(coords);
    }

    return { list, byPlayerId };
  }, [
    arenaSize.width,
    arenaSize.height,
    arenaCenter.x,
    arenaCenter.y,
    gameState.players,
    gameState.myPlayerId,
    gameState.mySeatIndex,
    totalPlayers,
    seatPlacements,
    zoneCardDims,
  ]);

  const displayedTrick: TrickPlay[] = useMemo(() => {
    if (pendingLocalPlays.length > 0 && !isTrickResolved) {
      const existingIds = new Set(gameState.currentTrick.map((p) => p.card.id));
      const extras = pendingLocalPlays
        .filter((p) => !existingIds.has(p.card.id))
        .map((p) => ({
          playerId: gameState.myPlayerId,
          seatIndex: gameState.mySeatIndex,
          card: p.card,
        }));
      if (extras.length > 0) {
        return [...gameState.currentTrick, ...extras];
      }
    }
    return gameState.currentTrick;
  }, [
    gameState.currentTrick,
    gameState.myPlayerId,
    gameState.mySeatIndex,
    pendingLocalPlays,
    isTrickResolved,
  ]);

  const perPlayerCounts = useMemo(() => {
    const counts = new Map<string, number>();
    const indexByCardId = new Map<string, { idx: number; count: number }>();
    for (const play of displayedTrick) {
      counts.set(play.playerId, (counts.get(play.playerId) ?? 0) + 1);
    }
    const seen = new Map<string, number>();
    for (const play of displayedTrick) {
      const idx = seen.get(play.playerId) ?? 0;
      seen.set(play.playerId, idx + 1);
      indexByCardId.set(play.card.id, {
        idx,
        count: counts.get(play.playerId) ?? 1,
      });
    }
    return indexByCardId;
  }, [displayedTrick]);

  const catcherCoords =
    isPickupResolution && resolution
      ? playerZones.byPlayerId.get(resolution.takerId) ?? null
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

  const activeLeadSuit = gameState.leadSuit;
  const isCompactHeight = stageHeight <= 470;

  return (
    <div
      ref={stageRef}
      className="flex-1 min-h-0 flex flex-col overflow-hidden select-none"
    >
      {/* Top HUD Bar */}
        <header className="stage-hud shrink-0 h-12 px-4 md:px-6 bg-[#0B1812] border-b border-stone-800/90 flex items-center justify-between gap-3 z-20">
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="font-display text-sm md:text-lg font-bold text-stone-100 whitespace-nowrap">
              Inbawk
            </span>
            <button
              type="button"
              onClick={handleCopyCode}
              title="Copy room code"
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-stone-900 border border-stone-700/80 hover:border-amber-400/60 text-[11px] font-mono text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedCode ? (
                <Check className="w-3 h-3 text-emerald-400" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              {gameState.roomCode}
            </button>
          </div>

          <div className="flex items-center gap-2.5 text-[11px] md:text-xs text-stone-300 tabular-nums whitespace-nowrap">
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
            <span className="hidden sm:inline text-stone-600" aria-hidden="true">
              ·
            </span>
            <span className="hidden sm:inline">
              Aside{' '}
              <strong className="font-mono text-stone-100">
                {gameState.asideCardCount}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-fullscreen-toggle="true"
              onClick={onToggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className="p-1.5 rounded-lg text-stone-300 hover:text-white hover:bg-stone-800 transition-colors cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
              className="p-1.5 rounded-lg text-stone-300 hover:text-white hover:bg-stone-800 transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenRules}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-stone-300 hover:text-white hover:bg-stone-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Rules</span>
            </button>
            <button
              type="button"
              onClick={() => sendMessage({ type: 'room:leave' })}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-stone-300 border border-stone-700 hover:border-stone-500 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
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
          <div
            ref={arenaRef}
            className="relative z-20 flex-1 min-h-0 w-full max-w-[1440px] mx-auto"
          >
            {/* Subtle Felt Playing Ring framing the open center table */}
            <div
              aria-hidden="true"
              style={{
                left: `${arenaCenter.x}px`,
                top: `${arenaCenter.y}px`,
              }}
              className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none w-[min(46%,400px)] h-[48%] rounded-full border border-amber-200/[0.08] bg-[#092418]/20 shadow-[inset_0_0_48px_rgba(0,0,0,0.28)]"
            />

            {playerZones.list
              .filter((z) => !z.isLocal)
              .map(({ player, seatX, seatY }) => {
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
                    style={{ left: `${seatX}px`, top: `${seatY}px` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 z-10"
                  >
                  <div
                    className={`stage-seat-card flex items-center gap-2.5 px-3 py-1.5 rounded-2xl border transition-all duration-200 backdrop-blur-xs ${
                      player.finished
                        ? 'bg-emerald-950/75 border-emerald-500/45'
                        : isPickupTaker
                          ? 'bg-rose-950/90 border-rose-400 shadow-[0_0_24px_rgba(251,113,133,0.42)] scale-105'
                          : isClearedLeader
                            ? 'bg-emerald-950/90 border-emerald-400 shadow-[0_0_24px_rgba(52,211,153,0.36)] scale-105'
                            : isTurn
                              ? 'bg-[#0C1913]/92 border-amber-400/90 shadow-[0_0_20px_rgba(251,191,36,0.32)]'
                              : 'bg-[#09140F]/82 border-stone-700/70'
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
                      <div className="flex items-center gap-1">
                        <span className="text-xs font-semibold text-stone-100 truncate max-w-[92px]">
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

                      {player.finished ? (
                        <div className="text-[11px] font-medium text-emerald-300 tabular-nums">
                          Finished #{player.finishPosition}
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-[11px] text-stone-300 tabular-nums whitespace-nowrap">
                          <span>
                            {player.cardCount}{' '}
                            {player.cardCount === 1 ? 'card' : 'cards'}
                          </span>
                          {player.pickupsCount > 0 && !isCompactHeight && (
                            <>
                              <span className="text-stone-600" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-rose-300">
                                +{player.pickupsCount}
                              </span>
                            </>
                          )}
                          {isTurn && (
                            <>
                              <span className="text-stone-600" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-semibold text-amber-300">
                                {gameState.phase === 'ACE_OF_SPADES_START'
                                  ? '♠A'
                                  : 'Turn'}
                              </span>
                            </>
                          )}
                          {isPickupTaker && (
                            <>
                              <span className="text-stone-600" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-semibold text-rose-300">
                                Takes
                              </span>
                            </>
                          )}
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
                          className="mt-0.5 text-[10px] font-medium text-amber-300 underline hover:text-amber-200 cursor-pointer"
                        >
                          Replace with Bot
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Center Directional Trick Cluster (Spades-style overlapping cluster) */}
            <div
              style={{
                left: `${arenaCenter.x}px`,
                top: `${arenaCenter.y}px`,
              }}
              className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none z-15"
            >
              <div
                className="relative flex items-center justify-center"
                style={{
                  width: `${zoneCardDims.width}px`,
                  height: `${zoneCardDims.height}px`,
                }}
              >
                {displayedTrick.map((play, playIdx) => {
                  const zone = playerZones.byPlayerId.get(play.playerId);
                  if (!zone) return null;

                  const multiInfo = perPlayerCounts.get(play.card.id) ?? {
                    idx: 0,
                    count: 1,
                  };
                  const multiOffset = getMultiCardOffset(
                    multiInfo.idx,
                    multiInfo.count,
                    zone.zoneDir,
                    zoneCardDims
                  );

                  const restX = zone.clusterDx + multiOffset.dx;
                  const restY = zone.clusterDy + multiOffset.dy;
                  const restRot = zone.clusterRot + multiOffset.rot;

                  const isHighestLead =
                    isTrickResolved && resolution?.takerId === play.playerId;
                  const isVoidTrigger =
                    isPickupResolution &&
                    resolution?.triggerPlayerId === play.playerId;

                  const slidingToCatcher =
                    resolutionExitActive && catcherCoords !== null;
                  const fadingCleared =
                    resolutionExitActive && isClearedResolution;

                  const pendingEntry = pendingLocalPlays.find(
                    (p) => p.card.id === play.card.id
                  );
                  const isLocalPending = Boolean(pendingEntry);

                  const initialX = pendingEntry
                    ? pendingEntry.startX
                    : zone.relSeatX;
                  const initialY = pendingEntry
                    ? pendingEntry.startY
                    : zone.relSeatY;
                  const initialScale = pendingEntry
                    ? pendingEntry.startScale
                    : 0.58;

                  return (
                    <motion.div
                      key={play.card.id}
                      style={{ zIndex: playIdx + 1 }}
                      initial={{
                        opacity: 1,
                        x: initialX,
                        y: initialY,
                        scale: initialScale,
                        rotate: isLocalPending ? 0 : restRot * 1.4,
                      }}
                      animate={
                        fadingCleared
                          ? {
                              opacity: 0,
                              scale: 0.45,
                              x: restX,
                              y: restY - 26,
                              rotate: restRot,
                            }
                          : slidingToCatcher && catcherCoords
                            ? {
                                opacity: [1, 1, 0],
                                x: catcherCoords.relSeatX,
                                y: catcherCoords.relSeatY,
                                scale: 0.44,
                                rotate: 0,
                              }
                            : {
                                opacity: 1,
                                x: restX,
                                y: restY,
                                scale:
                                  isHighestLead || isVoidTrigger ? 1.06 : 1,
                                rotate: restRot,
                              }
                      }
                      transition={
                        slidingToCatcher
                          ? {
                              duration: 0.52,
                              delay: playIdx * 0.025,
                              ease: [0.32, 0.08, 0.24, 1],
                              opacity: {
                                duration: 0.52,
                                delay: playIdx * 0.025,
                                times: [0, 0.78, 1],
                                ease: 'easeOut',
                              },
                            }
                          : fadingCleared
                            ? {
                                duration: 0.44,
                                ease: [0.22, 1, 0.36, 1],
                              }
                            : {
                                duration: 0.34,
                                ease: [0.22, 1, 0.36, 1],
                              }
                      }
                      className="absolute inset-0 flex items-center justify-center will-change-transform"
                    >
                      <PlayingCard
                        card={play.card}
                        customDimensions={zoneCardDims}
                        highlightAce={
                          isHighestLead ||
                          isVoidTrigger ||
                          (play.card.id === ACE_OF_SPADES_ID &&
                            gameState.roundNumber === 1)
                        }
                      />
                    </motion.div>
                  );
                })}
              </div>
            </div>

            {/* Blind Pick Modal (Centered only during 2-player blind pick when table is empty) */}
            {gameState.phase === 'BLIND_PICK' && gameState.blindPick && (
              <div
                className={`absolute left-1/2 top-[50%] -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center z-20 w-[min(88%,540px)] ${
                  gameState.blindPick.pickerId === gameState.myPlayerId
                    ? 'pointer-events-auto'
                    : 'pointer-events-none'
                }`}
              >
                <div className="flex flex-col items-center gap-2 bg-stone-950/90 border border-amber-400/50 rounded-xl px-4 py-3 shadow-2xl max-w-full">
                  <div className="text-[11px] md:text-xs font-semibold text-amber-300">
                    {gameState.blindPick.pickerId === gameState.myPlayerId
                      ? `Tap 1 hidden card from ${gameState.blindPick.targetName}'s hand`
                      : `${gameState.blindPick.pickerName} is drawing 1 hidden card`}
                  </div>
                  <div className="flex items-center justify-center gap-1.5 sm:gap-2 flex-wrap">
                    {Array.from({
                      length: gameState.blindPick.targetCardCount,
                    }).map((_, idx) => {
                      const canPick =
                        gameState.blindPick?.pickerId === gameState.myPlayerId;
                      return canPick ? (
                        <button
                          key={`blind-${idx}`}
                          type="button"
                          onClick={() =>
                            sendMessage({
                              type: 'game:pick_blind_card',
                              cardIndex: idx,
                            })
                          }
                          aria-label={`Choose hidden card ${idx + 1}`}
                          className="rounded-lg transition-transform duration-150 hover:-translate-y-2 hover:ring-2 hover:ring-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 cursor-pointer"
                        >
                          <CardBack size={isCompactHeight ? 'sm' : 'md'} />
                        </button>
                      ) : (
                        <div key={`blind-view-${idx}`}>
                          <CardBack size={isCompactHeight ? 'sm' : 'md'} />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Local Player Dock & Swipe-Up Overlapping Hand Rail */}
          <section
            aria-label="Your Hand"
            className="stage-dock relative z-10 shrink-0 bg-gradient-to-t from-[#050C08] via-[#07120D]/92 to-transparent pt-2 pb-2.5 md:pb-3.5 px-3 md:px-6"
          >
            <div className="max-w-[1400px] mx-auto flex flex-col items-center gap-1.5">
              {/* Streamlined Uncluttered Player & Table Info Strip */}
              <div className="stage-dock-bar w-full max-w-[1160px] flex items-center justify-between gap-4 px-2 py-0.5">
                <div className="flex items-center gap-2.5 min-w-0 shrink-0">
                  <PlayerAvatar
                    name={me?.name ?? 'You'}
                    avatarId={me?.avatarId ?? 0}
                    size="sm"
                    isTurn={isMyTurn}
                  />
                  <div className="flex items-center gap-2 min-w-0 text-xs md:text-sm whitespace-nowrap">
                    <span className="font-semibold text-stone-100 truncate max-w-[96px] md:max-w-[160px]">
                      {me?.name ?? 'You'}
                    </span>
                    <span className="text-stone-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-stone-300 tabular-nums">
                      {me?.finished
                        ? `Finished #${me.finishPosition}`
                        : `${arrangedHand.length} ${arrangedHand.length === 1 ? 'card' : 'cards'}`}
                    </span>
                    {!me?.finished && isMyTurn && (
                      <>
                        <span className="text-stone-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-semibold text-amber-300">
                          Your Turn
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-1 min-w-0 justify-end text-right text-xs md:text-[13px] whitespace-nowrap">
                  {errorMessage ? (
                    <span className="font-medium text-rose-300 truncate max-w-full">
                      {errorMessage}
                    </span>
                  ) : (
                    <>
                      {activeLeadSuit && gameState.phase === 'PLAYING' && (
                        <>
                          <span className="hidden sm:inline-flex items-center gap-1 text-stone-300 shrink-0">
                            <span className="text-stone-400">Lead</span>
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
                          </span>
                          <span
                            className="hidden sm:inline text-stone-600 shrink-0"
                            aria-hidden="true"
                          >
                            ·
                          </span>
                        </>
                      )}
                      <span
                        className={`font-medium truncate max-w-full ${
                          isPickupResolution
                            ? 'text-rose-300'
                            : isMyTurn
                              ? 'text-amber-300'
                              : 'text-stone-300'
                        }`}
                      >
                        {gameState.statusMessage}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Void Same-Suit Consecutive Run Set Selector (choose run & how many cards to give) */}
              {isMyTurn && voidSets.length > 0 && pendingLocalPlays.length === 0 && (
                <div className="flex items-center justify-center gap-2 flex-wrap px-2">
                  {activeRun && effectiveSetRange ? (
                    <div className="inline-flex items-center gap-1.5 flex-wrap justify-center px-2.5 py-1.5 rounded-xl bg-[#0B1C14]/95 border border-amber-400/70 shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
                      <div className="flex items-center gap-1">
                        {activeRun.map((card, cardIdx) => {
                          const inSlice =
                            cardIdx >= effectiveSetRange.start &&
                            cardIdx <= effectiveSetRange.end;
                          const sliceLen =
                            effectiveSetRange.end - effectiveSetRange.start + 1;
                          const isRedSuit =
                            card.suit === 'hearts' || card.suit === 'diamonds';
                          const canRemove =
                            inSlice &&
                            sliceLen > 3 &&
                            (cardIdx === effectiveSetRange.start ||
                              cardIdx === effectiveSetRange.end);
                          const canAdd =
                            !inSlice &&
                            (cardIdx === effectiveSetRange.start - 1 ||
                              cardIdx === effectiveSetRange.end + 1);
                          const clickable = canRemove || canAdd;

                          return (
                            <button
                              key={card.id}
                              type="button"
                              disabled={!clickable}
                              onClick={() => {
                                if (canRemove) {
                                  setSetRange(
                                    cardIdx === effectiveSetRange.start
                                      ? {
                                          start: effectiveSetRange.start + 1,
                                          end: effectiveSetRange.end,
                                        }
                                      : {
                                          start: effectiveSetRange.start,
                                          end: effectiveSetRange.end - 1,
                                        }
                                  );
                                } else if (canAdd) {
                                  setSetRange(
                                    cardIdx < effectiveSetRange.start
                                      ? {
                                          start: cardIdx,
                                          end: effectiveSetRange.end,
                                        }
                                      : {
                                          start: effectiveSetRange.start,
                                          end: cardIdx,
                                        }
                                  );
                                }
                              }}
                              title={
                                canRemove
                                  ? `Remove ${SUIT_SYMBOLS[card.suit]}${card.rank} from set`
                                  : canAdd
                                    ? `Add ${SUIT_SYMBOLS[card.suit]}${card.rank} to set`
                                    : inSlice
                                      ? 'Part of selected set'
                                      : 'Add adjacent card first'
                              }
                              className={`min-w-[34px] px-1.5 py-0.5 rounded-md font-mono text-xs font-bold border transition-all ${
                                inSlice
                                  ? `bg-stone-100 border-amber-400 shadow-sm ${
                                      isRedSuit ? 'text-rose-600' : 'text-stone-900'
                                    }`
                                  : 'bg-stone-900/70 border-stone-700 text-stone-400'
                              } ${
                                clickable
                                  ? 'cursor-pointer hover:border-amber-300'
                                  : inSlice
                                    ? 'cursor-default'
                                    : 'opacity-50 cursor-not-allowed'
                              }`}
                            >
                              {SUIT_SYMBOLS[card.suit]}
                              {card.rank}
                            </button>
                          );
                        })}
                      </div>

                      {activeRun.length > 3 && (
                        <>
                          <span className="text-stone-600 text-xs px-0.5" aria-hidden="true">
                            |
                          </span>
                          <div className="flex items-center gap-1">
                            <span className="text-[11px] text-stone-400 mr-0.5">
                              Count
                            </span>
                            {Array.from(
                              { length: activeRun.length - 2 },
                              (_, i) => i + 3
                            ).map((count) => {
                              const currentCount =
                                effectiveSetRange.end - effectiveSetRange.start + 1;
                              const active = count === currentCount;
                              return (
                                <button
                                  key={count}
                                  type="button"
                                  onClick={() => {
                                    let nextStart = effectiveSetRange.start;
                                    let nextEnd = nextStart + count - 1;
                                    if (nextEnd >= activeRun.length) {
                                      nextEnd = activeRun.length - 1;
                                      nextStart = Math.max(0, nextEnd - count + 1);
                                    }
                                    setSetRange({ start: nextStart, end: nextEnd });
                                  }}
                                  className={`w-6 h-6 rounded-md font-mono text-xs font-bold transition-colors cursor-pointer ${
                                    active
                                      ? 'bg-amber-400 text-stone-950'
                                      : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
                                  }`}
                                >
                                  {count}
                                </button>
                              );
                            })}
                          </div>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => launchSetPlay(selectedSetCards)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-xs shadow-[0_6px_18px_rgba(245,158,11,0.35)] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Give {selectedSetCards.length} Cards
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSetKey(null);
                          setSetRange(null);
                        }}
                        aria-label="Cancel set selection"
                        className="px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-medium transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    voidSets.map((runCards) => {
                      const suit = runCards[0].suit;
                      const symbol = SUIT_SYMBOLS[suit];
                      const isRedSuit = suit === 'hearts' || suit === 'diamonds';
                      const label = runCards.map((c) => c.rank).join('-');
                      const key = getRunKey(runCards);
                      return (
                        <button
                          key={`set-${key}`}
                          type="button"
                          onClick={() => {
                            setSelectedCardId(null);
                            setActiveSetKey(key);
                            setSetRange({ start: 0, end: runCards.length - 1 });
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-xs shadow-[0_6px_18px_rgba(245,158,11,0.35)] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <span className={isRedSuit ? 'text-rose-900' : 'text-stone-950'}>
                            {symbol}
                          </span>
                          <span>
                            Give Set: {label}
                          </span>
                          <span className="font-mono text-[11px] opacity-80">
                            ({runCards.length})
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}

              {/* ResizeObserver Overlapping Hand Rail with Pointer-Captured Swipe-Up Play */}
              <div
                ref={handRailRef}
                className="w-full flex items-end justify-center pt-4 md:pt-5 pb-1 overflow-visible"
              >
                <div className="flex items-end justify-center">
                  {arrangedHand.map((card, idx) => {
                    const isLegal = legalSet.has(card.id);
                    const shouldDim = isMyTurn && !isLegal;
                    const highlightAce =
                      gameState.phase === 'ACE_OF_SPADES_START' &&
                      isMyTurn &&
                      card.id === ACE_OF_SPADES_ID;

                    const isInSelectedSet = selectedSetCardIds.has(card.id);
                    const isSelected = selectedCardId === card.id || isInSelectedSet;
                    const isDragging = dragState?.cardId === card.id;

                    const baseLift = isSelected ? 16 : 0;
                    const activeDragY = isDragging ? dragState.dragY : 0;

                    let transformStr: string | undefined;
                    const transitionStr = isDragging
                      ? 'none'
                      : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)';

                    if (isDragging) {
                      transformStr = `translateY(${-(baseLift + activeDragY)}px) scale(1.05)`;
                    } else if (isSelected) {
                      transformStr = 'translateY(-16px) scale(1.05)';
                    }

                    const zIdx =
                      isDragging || selectedCardId === card.id
                        ? 100 + idx
                        : isInSelectedSet
                          ? 60 + idx
                          : idx + 1;

                    return (
                      <div
                        key={card.id}
                        ref={(el) => {
                          if (el) {
                            cardElsRef.current.set(card.id, el);
                          } else {
                            cardElsRef.current.delete(card.id);
                          }
                        }}
                        style={{
                          marginLeft:
                            idx === 0 ? '0px' : `${handLayout.overlapMargin}px`,
                          zIndex: zIdx,
                          ...(transformStr ? { transform: transformStr } : {}),
                          transition: transitionStr,
                          touchAction: 'none',
                        }}
                        className={
                          isMyTurn && isLegal && !isSelected && !isDragging
                            ? 'hover:-translate-y-2.5 hover:scale-[1.02]'
                            : ''
                        }
                        onPointerDown={(e) => {
                          if (!isMyTurn || !isLegal || pendingLocalPlays.length > 0) return;
                          e.preventDefault();
                          try {
                            e.currentTarget.setPointerCapture(e.pointerId);
                          } catch {
                            // ignore
                          }
                          setSelectedCardId(card.id);
                          setDragState({
                            cardId: card.id,
                            pointerId: e.pointerId,
                            startX: e.clientX,
                            startY: e.clientY,
                            startTime: performance.now(),
                            dragY: 0,
                          });
                        }}
                        onPointerMove={(e) => {
                          if (
                            !dragState ||
                            dragState.cardId !== card.id ||
                            dragState.pointerId !== e.pointerId
                          ) {
                            return;
                          }
                          const rawUp = isPortraitRotated
                            ? e.clientX - dragState.startX
                            : dragState.startY - e.clientY;
                          const clamped = Math.max(-14, Math.min(165, rawUp));
                          setDragState((prev) =>
                            prev && prev.cardId === card.id
                              ? { ...prev, dragY: clamped }
                              : prev
                          );
                        }}
                        onPointerUp={(e) => {
                          if (
                            !dragState ||
                            dragState.cardId !== card.id ||
                            dragState.pointerId !== e.pointerId
                          ) {
                            return;
                          }
                          try {
                            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                              e.currentTarget.releasePointerCapture(e.pointerId);
                            }
                          } catch {
                            // ignore
                          }

                          const rawUp = isPortraitRotated
                            ? e.clientX - dragState.startX
                            : dragState.startY - e.clientY;
                          const elapsed = Math.max(
                            1,
                            performance.now() - dragState.startTime
                          );
                          const velocity = rawUp / elapsed;

                          const passesDistance = rawUp >= 34;
                          const passesFlick = rawUp >= 18 && velocity >= 0.22;

                          if (passesDistance || passesFlick) {
                            launchCardPlay(card, idx, e.currentTarget);
                          } else {
                            // Snap smoothly back into selected raised position
                            setDragState(null);
                            setSelectedCardId(card.id);
                          }
                        }}
                        onPointerCancel={() => {
                          setDragState(null);
                        }}
                      >
                        <PlayingCard
                          card={card}
                          customDimensions={{
                            width: handLayout.cardWidth,
                            height: handLayout.cardHeight,
                          }}
                          interactive={isMyTurn && isLegal}
                          playable={isLegal}
                          dimmed={shouldDim}
                          selected={isSelected || isDragging}
                          highlightAce={highlightAce}
                          onKeyDown={(e) => {
                            if (
                              isMyTurn &&
                              isLegal &&
                              (e.key === 'Enter' || e.key === ' ')
                            ) {
                              e.preventDefault();
                              launchCardPlay(card, idx, e.currentTarget);
                            }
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
