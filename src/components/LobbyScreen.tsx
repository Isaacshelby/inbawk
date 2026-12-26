import React, { useEffect, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Keyboard,
  Link2,
  LogOut,
  Maximize2,
  Minimize2,
  Play,
  Plus,
  BookOpen,
  UserPlus,
  X,
} from 'lucide-react';
import { ClientGameState, ClientMessage } from '../shared/types';
import { extractRoomCode } from '../shared/gameEngine';
import { AVATAR_PALETTES, PlayerAvatar } from './PlayerAvatar';
import { LandscapeKeyboard } from './LandscapeKeyboard';

const HERO_IMG_URL = '/src/assets/images/lobby_hero_spades_1796923861900.jpg';

interface LobbyScreenProps {
  authReady: boolean;
  authLoading: boolean;
  isAuthenticated: boolean;
  userEmail: string | null;
  profileName: string;
  profileAvatarId: number;
  connected: boolean;
  reconnecting: boolean;
  gameState: ClientGameState | null;
  initialRoomCode: string;
  isPortraitRotated: boolean;
  isFullscreen: boolean;
  errorMessage: string | null;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onClearError: () => void;
  onToggleFullscreen: () => void;
  onOpenRules: () => void;
  sendMessage: (msg: ClientMessage) => void;
}

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  authReady,
  authLoading,
  isAuthenticated,
  userEmail,
  profileName,
  profileAvatarId,
  connected,
  reconnecting,
  gameState,
  initialRoomCode,
  isPortraitRotated,
  isFullscreen,
  errorMessage,
  onSignIn,
  onSignOut,
  onClearError,
  onToggleFullscreen,
  onOpenRules,
  sendMessage,
}) => {
  const [mode, setMode] = useState<'create' | 'join' | 'bots'>(
    initialRoomCode ? 'join' : 'create'
  );
  const [playerName, setPlayerName] = useState<string>(() => {
    return profileName || '';
  });
  const [avatarId, setAvatarId] = useState<number>(profileAvatarId || 0);
  const [maxPlayers, setMaxPlayers] = useState<number>(4);
  const [roomCodeInput, setRoomCodeInput] = useState<string>(initialRoomCode);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [activeKeyboardField, setActiveKeyboardField] = useState<'name' | 'code' | null>(
    null
  );

  useEffect(() => {
    if (!isPortraitRotated) {
      setActiveKeyboardField(null);
    }
  }, [isPortraitRotated]);

  useEffect(() => {
    if (initialRoomCode) {
      setMode('join');
      setRoomCodeInput(extractRoomCode(initialRoomCode));
    }
  }, [initialRoomCode]);

  useEffect(() => {
    if (profileName) {
      setPlayerName((prev) => prev || profileName);
    }
  }, [profileName]);

  useEffect(() => {
    if (isAuthenticated && profileAvatarId >= 0) {
      setAvatarId(profileAvatarId);
    }
  }, [isAuthenticated, profileAvatarId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onClearError();
    setLocalError(null);
    if (!isAuthenticated) {
      void onSignIn();
      return;
    }
    const trimmedName = playerName.trim() || profileName || 'Player';

    if (mode === 'create') {
      sendMessage({
        type: 'room:create',
        playerName: trimmedName,
        avatarId,
        maxPlayers,
      });
    } else if (mode === 'bots') {
      sendMessage({
        type: 'room:create_bot_match',
        playerName: trimmedName,
        avatarId,
        maxPlayers,
      });
    } else {
      const code = extractRoomCode(roomCodeInput);
      if (!code) {
        setLocalError('Please enter or paste an invite room code.');
        return;
      }
      setRoomCodeInput(code);
      sendMessage({
        type: 'room:join',
        roomCode: code,
        playerName: trimmedName,
        avatarId,
      });
    }
  };

  const handleCopy = async (kind: 'code' | 'link', code: string) => {
    const value =
      kind === 'code'
        ? code
        : `${window.location.origin}${window.location.pathname}?room=${code}`;

    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = value;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        copied = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedType(kind);
      window.setTimeout(() => setCopiedType(null), 2000);
    }
  };

  // Waiting Room View inside an active LOBBY
  if (gameState && gameState.phase === 'LOBBY') {
    const me = gameState.players.find((p) => p.id === gameState.myPlayerId);
    const isHost = Boolean(me?.isHost);
    const openSeats = Math.max(0, gameState.maxPlayers - gameState.players.length);
    const canStart = isHost && openSeats === 0;

    return (
      <div className="flex-1 min-h-0 bg-[#091510] text-stone-100 flex flex-col overflow-hidden">
        <header className="stage-hud shrink-0 h-12 px-4 md:px-6 border-b border-stone-800/80 bg-[#0B1A13] flex items-center justify-between gap-4">
          <div className="font-display text-base md:text-xl font-bold tracking-tight text-stone-100 whitespace-nowrap shrink-0">
            Inbawk
          </div>

          <div className="flex items-center gap-2.5 text-[11px] md:text-xs text-stone-400 whitespace-nowrap">
            <span className="hidden sm:inline">Private Table</span>
            <span className="hidden sm:inline" aria-hidden="true">·</span>
            <span className="font-mono text-amber-300 font-semibold tracking-wider">
              {gameState.roomCode}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {gameState.players.length} / {gameState.maxPlayers} Seated
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-fullscreen-toggle="true"
              onClick={onToggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className="p-1.5 rounded-lg text-stone-300 hover:text-white hover:bg-stone-800/80 transition-colors cursor-pointer shrink-0"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onOpenRules}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-stone-300 hover:text-white hover:bg-stone-800/80 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Rules
            </button>
            <button
              type="button"
              onClick={() => sendMessage({ type: 'room:leave' })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-stone-300 border border-stone-700 hover:border-stone-500 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Leave
            </button>
          </div>
        </header>

        <main className="lobby-main flex-1 min-h-0 flex items-center justify-center p-3 sm:p-5 lg:p-8 overflow-hidden">
          <div className="w-full max-w-5xl h-full max-h-[540px] grid grid-cols-12 gap-3 sm:gap-5 items-stretch min-h-0">
            {/* Left: Table Seats & Players */}
            <section className="lobby-panel col-span-7 bg-[#0F2119] border border-stone-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between min-h-0 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-stone-800/80 shrink-0">
                <div className="min-w-0">
                  <h1 className="font-display text-lg sm:text-2xl font-bold text-stone-100 leading-tight">
                    Waiting Room
                  </h1>
                  <p className="text-[11px] sm:text-xs text-stone-400 truncate">
                    {gameState.statusMessage}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy('code', gameState.roomCode)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 hover:border-amber-400/60 text-xs font-mono font-semibold text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copiedType === 'code' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {gameState.roomCode}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy('link', gameState.roomCode)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 hover:border-stone-500 text-xs font-medium text-stone-200 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copiedType === 'link' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Link2 className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden sm:inline">
                      {copiedType === 'link' ? 'Copied' : 'Invite'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Seat Grid */}
              <div className="flex-1 min-h-0 overflow-y-auto py-2.5">
                <div className="grid grid-cols-2 gap-2">
                  {Array.from({ length: gameState.maxPlayers }).map((_, idx) => {
                    const occupant = gameState.players[idx];
                    if (!occupant) {
                      return (
                        <div
                          key={`open-${idx}`}
                          className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-dashed border-stone-700/80 bg-stone-950/30"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-7 h-7 sm:w-8 sm:h-8 shrink-0 rounded-full border border-stone-700/80 flex items-center justify-center text-[11px] font-mono text-stone-500">
                              {idx + 1}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-stone-400 truncate">
                                Open Seat
                              </div>
                              <div className="text-[10px] text-stone-500 truncate">
                                Code {gameState.roomCode}
                              </div>
                            </div>
                          </div>

                          {isHost && (
                            <button
                              type="button"
                              onClick={() => sendMessage({ type: 'room:add_bot' })}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-[11px] font-medium text-stone-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <Plus className="w-3 h-3" />
                              Bot
                            </button>
                          )}
                        </div>
                      );
                    }

                    const isMe = occupant.id === gameState.myPlayerId;
                    return (
                      <div
                        key={occupant.id}
                        className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border ${
                          isMe
                            ? 'bg-emerald-950/50 border-emerald-700/60'
                            : 'bg-stone-950/50 border-stone-800'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <PlayerAvatar
                            name={occupant.name}
                            avatarId={occupant.avatarId}
                            isBot={occupant.isBot}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-stone-100 truncate">
                              {occupant.name}
                              {isMe ? ' (You)' : ''}
                            </div>
                            <div className="text-[10px] text-stone-400 truncate">
                              Seat {idx + 1}
                              {occupant.isHost ? ' · Host' : ''}
                              {occupant.isBot ? ' · Bot' : ''}
                              {!occupant.isBot && !occupant.connected ? ' · Reconnecting' : ''}
                            </div>
                          </div>
                        </div>

                        {isHost && occupant.isBot && (
                          <button
                            type="button"
                            onClick={() =>
                              sendMessage({
                                type: 'room:remove_bot',
                                playerId: occupant.id,
                              })
                            }
                            className="p-1 rounded text-stone-400 hover:text-rose-300 hover:bg-stone-800 transition-colors cursor-pointer shrink-0"
                            aria-label={`Remove ${occupant.name}`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {errorMessage && (
                <div className="mt-2 px-3 py-1.5 rounded-lg bg-rose-950/80 border border-rose-800 text-xs text-rose-200 shrink-0">
                  {errorMessage}
                </div>
              )}
            </section>

            {/* Right: Match Configuration & Start */}
            <aside className="lobby-panel col-span-5 bg-[#0F2119] border border-stone-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3 min-h-0 overflow-y-auto">
              <div className="space-y-3">
                <div>
                  <h2 className="font-display text-base sm:text-lg font-bold text-stone-100">
                    Table Configuration
                  </h2>
                  <p className="text-[11px] text-stone-400 mt-0.5">
                    52-card deck dealt equally. Leftover cards set aside.
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-stone-300 mb-1.5">
                    Number of Players (3 to 8)
                  </label>
                  <div className="grid grid-cols-6 gap-1">
                    {[3, 4, 5, 6, 7, 8].map((count) => {
                      const active = gameState.maxPlayers === count;
                      return (
                        <button
                          key={count}
                          type="button"
                          disabled={!isHost}
                          onClick={() =>
                            sendMessage({
                              type: 'room:update_settings',
                              maxPlayers: count,
                            })
                          }
                          className={`py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-mono font-semibold transition-colors ${
                            active
                              ? 'bg-amber-500 text-stone-950'
                              : isHost
                                ? 'bg-stone-900 text-stone-300 border border-stone-700 hover:border-stone-500 cursor-pointer'
                                : 'bg-stone-900/60 text-stone-500 border border-stone-800 cursor-not-allowed'
                          }`}
                        >
                          {count}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-stone-800/80 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <div className="text-[11px] text-stone-400">Cards / Player</div>
                    <div className="font-mono text-base sm:text-xl font-bold text-stone-100 tabular-nums">
                      {Math.floor(52 / gameState.maxPlayers)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-stone-400">Unused Aside</div>
                    <div className="font-mono text-base sm:text-xl font-bold text-stone-100 tabular-nums">
                      {52 % gameState.maxPlayers}
                    </div>
                  </div>
                </div>

                {isHost && openSeats > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      sendMessage({ type: 'room:add_bot', count: openSeats });
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-stone-700 bg-stone-900/70 hover:bg-stone-800 text-xs font-medium text-stone-200 transition-colors cursor-pointer"
                  >
                    <Bot className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    Fill {openSeats} Open {openSeats === 1 ? 'Seat' : 'Seats'} with Bots
                  </button>
                )}
              </div>

              <div className="shrink-0 pt-1">
                {isHost ? (
                  <button
                    type="button"
                    disabled={!canStart}
                    onClick={() => sendMessage({ type: 'room:start_game' })}
                    className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-3 rounded-lg font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap ${
                      canStart
                        ? 'bg-amber-500 hover:bg-amber-400 text-stone-950 cursor-pointer shadow-lg'
                        : 'bg-stone-800 text-stone-500 cursor-not-allowed'
                    }`}
                  >
                    <Play className="w-4 h-4 fill-current shrink-0" />
                    {canStart
                      ? 'Deal Cards & Start'
                      : `Waiting (${gameState.players.length}/${gameState.maxPlayers})`}
                  </button>
                ) : (
                  <div className="text-center py-2.5 px-3 rounded-lg bg-stone-900/80 border border-stone-800 text-xs text-stone-300">
                    Waiting for host to start the deal...
                  </div>
                )}
              </div>
            </aside>
          </div>
        </main>
      </div>
    );
  }

  // Main Home Screen (Forced Landscape across any display size)
  return (
    <div className="flex-1 min-h-0 bg-[#091510] text-stone-100 flex flex-col overflow-hidden">
      <header className="stage-hud shrink-0 h-12 px-4 md:px-6 border-b border-stone-800/80 bg-[#0B1A13] flex items-center justify-between gap-4">
        <div className="font-display text-base md:text-xl font-bold tracking-tight text-stone-100 whitespace-nowrap shrink-0">
          Inbawk
        </div>
        <div className="hidden sm:flex items-center gap-3 text-[11px] md:text-xs text-stone-400 whitespace-nowrap">
          <span>3 to 8 Players</span>
          <span aria-hidden="true">·</span>
          <span>Ace of Spades Start</span>
          <span aria-hidden="true">·</span>
          <span>Void Hit Pickups</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {isAuthenticated && (
            <button
              type="button"
              onClick={() => void onSignOut()}
              title={userEmail ? `Signed in as ${userEmail} — Click to sign out` : 'Sign out'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-emerald-200 border border-emerald-700/70 bg-emerald-950/50 hover:bg-emerald-900/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline truncate max-w-[110px]">
                {playerName || profileName || 'Account'}
              </span>
            </button>
          )}
          <button
            type="button"
            data-fullscreen-toggle="true"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-stone-200 border border-stone-700 hover:border-stone-500 hover:bg-stone-800/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">
              {isFullscreen ? 'Exit Full' : 'Fullscreen'}
            </span>
          </button>
          <button
            type="button"
            onClick={onOpenRules}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-stone-200 border border-stone-700 hover:border-stone-500 hover:bg-stone-800/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5" />
            Game Rules
          </button>
        </div>
      </header>

      <main className="lobby-main flex-1 min-h-0 flex items-center justify-center p-3 sm:p-5 lg:p-8 overflow-hidden">
        <div className="w-full max-w-5xl h-full max-h-[540px] grid grid-cols-12 gap-3 sm:gap-5 lg:gap-6 items-stretch min-h-0">
          {/* Left Hero Showcase */}
          <section className="col-span-6 lg:col-span-7 relative rounded-xl overflow-hidden border border-stone-800 bg-[#0F2119] min-h-0 flex flex-col justify-end">
            <img
              src={HERO_IMG_URL}
              alt="Ace of Spades card fanned across emerald felt table"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#08120D] via-[#08120D]/65 to-transparent" />

            <div className="lobby-hero-copy relative z-10 p-4 sm:p-6 lg:p-8 space-y-2 lg:space-y-3.5">
              <div className="text-[11px] sm:text-xs font-medium text-amber-300 tracking-wide">
                Online Multiplayer &amp; Bot Card Table
              </div>
              <h1 className="font-display text-xl sm:text-2xl lg:text-4xl font-bold text-white leading-tight [text-wrap:balance]">
                Empty Your Hand. Force the Pickup.
              </h1>
              <p className="lobby-hero-desc text-xs sm:text-sm text-stone-300 max-w-xl leading-relaxed">
                Play real-time matches for 3 to 8 players with friends or smart
                bots. Whoever holds the Ace of Spades opens the deal, void plays
                force the highest lead-suit player to pick up the table, and the
                first player with no cards left wins.
              </p>
              <div className="lobby-hero-tags pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] sm:text-xs text-stone-300">
                <span>♠A Start</span>
                <span aria-hidden="true">·</span>
                <span>Void Hit Pickups</span>
                <span aria-hidden="true">·</span>
                <span>0 Cards Wins</span>
              </div>
            </div>
          </section>

          {/* Right Form Panel */}
          <section className="lobby-panel col-span-6 lg:col-span-5 bg-[#0F2119] border border-stone-800 rounded-xl p-4 sm:p-5 lg:p-6 flex flex-col justify-between min-h-0 overflow-y-auto">
            <form onSubmit={handleSubmit} className="flex flex-col justify-between gap-2.5 sm:gap-3.5 lg:gap-4 h-full">
              <div className="space-y-2.5 sm:space-y-3.5 lg:space-y-4">
                {/* Segmented Create / Join / Play with Bots Toggle */}
                <div className="grid grid-cols-3 gap-1 p-1 bg-stone-950/80 rounded-lg border border-stone-800">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('create');
                      onClearError();
                    }}
                    className={`py-1.5 px-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      mode === 'create'
                        ? 'bg-amber-500 text-stone-950'
                        : 'text-stone-400 hover:text-stone-100'
                    }`}
                  >
                    Create
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('join');
                      onClearError();
                    }}
                    className={`py-1.5 px-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      mode === 'join'
                        ? 'bg-amber-500 text-stone-950'
                        : 'text-stone-400 hover:text-stone-100'
                    }`}
                  >
                    Join Code
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('bots');
                      onClearError();
                    }}
                    className={`py-1.5 px-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      mode === 'bots'
                        ? 'bg-amber-500 text-stone-950'
                        : 'text-stone-400 hover:text-stone-100'
                    }`}
                  >
                    vs Bots
                  </button>
                </div>

                {/* Player Name */}
                <div>
                  <label
                    htmlFor="player-name-input"
                    className="block text-[11px] sm:text-xs font-medium text-stone-300 mb-1"
                  >
                    Display Name
                  </label>
                  <div className="relative">
                    <input
                      id="player-name-input"
                      type="text"
                      maxLength={18}
                      readOnly={isPortraitRotated}
                      inputMode={isPortraitRotated ? 'none' : 'text'}
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      onClick={() => {
                        if (isPortraitRotated) {
                          setActiveKeyboardField('name');
                        }
                      }}
                      onFocus={(e) => {
                        if (isPortraitRotated) {
                          e.currentTarget.blur();
                          setActiveKeyboardField('name');
                        }
                      }}
                      placeholder="Enter your name"
                      className={`w-full px-3 py-1.5 sm:py-2 rounded-lg bg-stone-950/90 border border-stone-700 focus:border-amber-400 focus:outline-none text-xs sm:text-sm text-stone-100 placeholder:text-stone-500 ${
                        isPortraitRotated ? 'pr-8 cursor-pointer' : ''
                      }`}
                    />
                    {isPortraitRotated && (
                      <Keyboard
                        className="w-3.5 h-3.5 text-amber-300/80 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                </div>

                {/* Avatar Crest Selector */}
                <div>
                  <span className="block text-[11px] sm:text-xs font-medium text-stone-300 mb-1.5">
                    Table Crest
                  </span>
                  <div className="flex items-center justify-between gap-1">
                    {AVATAR_PALETTES.map((palette, idx) => (
                      <button
                        key={palette.label}
                        type="button"
                        onClick={() => setAvatarId(idx)}
                        aria-label={palette.label}
                        className={`rounded-full p-0.5 transition-transform cursor-pointer ${
                          avatarId === idx
                            ? 'ring-2 ring-amber-400 scale-105'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                      >
                        <PlayerAvatar
                          name={playerName || 'P'}
                          avatarId={idx}
                          size="sm"
                        />
                      </button>
                    ))}
                  </div>
                </div>

                {mode === 'create' || mode === 'bots' ? (
                  <div>
                    <span className="block text-[11px] sm:text-xs font-medium text-stone-300 mb-1">
                      Table Size (3–8 Players)
                    </span>
                    <div className="grid grid-cols-6 gap-1">
                      {[3, 4, 5, 6, 7, 8].map((count) => (
                        <button
                          key={count}
                          type="button"
                          onClick={() => setMaxPlayers(count)}
                          className={`py-1.5 sm:py-2 rounded-lg text-xs sm:text-sm font-mono font-semibold transition-colors cursor-pointer ${
                            maxPlayers === count
                              ? 'bg-amber-500 text-stone-950'
                              : 'bg-stone-950/80 text-stone-300 border border-stone-700 hover:border-stone-500'
                          }`}
                        >
                          {count}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-stone-400 mt-1 tabular-nums">
                      {mode === 'bots' ? `You + ${maxPlayers - 1} bots · ` : ''}
                      {Math.floor(52 / maxPlayers)} cards/player ·{' '}
                      {52 % maxPlayers} aside
                    </p>
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="room-code-input"
                      className="block text-[11px] sm:text-xs font-medium text-stone-300 mb-1"
                    >
                      Private Room Code
                    </label>
                    <div className="relative">
                      <input
                        id="room-code-input"
                        type="text"
                        readOnly={isPortraitRotated}
                        inputMode={isPortraitRotated ? 'none' : 'text'}
                        value={roomCodeInput}
                        onChange={(e) => {
                          setLocalError(null);
                          setRoomCodeInput(extractRoomCode(e.target.value));
                        }}
                        onClick={() => {
                          if (isPortraitRotated) {
                            setActiveKeyboardField('code');
                          }
                        }}
                        onFocus={(e) => {
                          if (isPortraitRotated) {
                            e.currentTarget.blur();
                            setActiveKeyboardField('code');
                          }
                        }}
                        placeholder="e.g. 482913 or paste invite link"
                        className={`w-full px-3 py-2 rounded-lg bg-stone-950/90 border border-stone-700 focus:border-amber-400 focus:outline-none text-xs sm:text-sm font-mono tracking-widest uppercase text-amber-300 placeholder:text-stone-500 placeholder:tracking-normal placeholder:normal-case ${
                          isPortraitRotated ? 'pr-8 cursor-pointer' : ''
                        }`}
                      />
                      {isPortraitRotated && (
                        <Keyboard
                          className="w-3.5 h-3.5 text-amber-300/80 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  </div>
                )}

                {(localError || errorMessage) && (
                  <div className="px-3 py-1.5 rounded-lg bg-rose-950/80 border border-rose-800 text-[11px] text-rose-200">
                    {localError || errorMessage}
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={!authReady || authLoading || (isAuthenticated && !connected)}
                className={`w-full shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-3 rounded-lg font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap ${
                  authReady && !authLoading && (!isAuthenticated || connected)
                    ? 'bg-amber-500 hover:bg-amber-400 text-stone-950 cursor-pointer shadow-lg'
                    : 'bg-stone-800 text-stone-400 cursor-wait'
                }`}
              >
                {!authReady ? (
                  'Connecting...'
                ) : !isAuthenticated ? (
                  authLoading ? 'Signing in...' : 'Sign in with Google to Play'
                ) : mode === 'create' ? (
                  <>
                    <Plus className="w-4 h-4" />
                    {connected
                      ? 'Create Private Table'
                      : reconnecting
                        ? 'Reconnecting...'
                        : 'Connecting...'}
                  </>
                ) : mode === 'bots' ? (
                  <>
                    <Bot className="w-4 h-4" />
                    {connected
                      ? `Play vs ${maxPlayers - 1} Bots`
                      : reconnecting
                        ? 'Reconnecting...'
                        : 'Connecting...'}
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" />
                    {connected ? 'Join Table' : 'Connecting...'}
                  </>
                )}
              </button>
            </form>
          </section>
        </div>
      </main>

      <LandscapeKeyboard
        open={activeKeyboardField !== null}
        label={activeKeyboardField === 'code' ? 'Room Code' : 'Display Name'}
        value={activeKeyboardField === 'code' ? roomCodeInput : playerName}
        placeholder={
          activeKeyboardField === 'code' ? 'e.g. 482913' : 'Enter your name'
        }
        maxLength={activeKeyboardField === 'code' ? 8 : 18}
        uppercaseOnly={activeKeyboardField === 'code'}
        onChange={(nextVal) => {
          if (activeKeyboardField === 'code') {
            setRoomCodeInput(nextVal.toUpperCase());
          } else {
            setPlayerName(nextVal);
          }
        }}
        onClose={() => setActiveKeyboardField(null)}
      />
    </div>
  );
};
