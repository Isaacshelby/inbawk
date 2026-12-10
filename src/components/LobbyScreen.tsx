import React, { useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Link2,
  LogOut,
  Play,
  Plus,
  BookOpen,
  UserPlus,
  X,
} from 'lucide-react';
import { ClientGameState, ClientMessage } from '../shared/types';
import { AVATAR_PALETTES, PlayerAvatar } from './PlayerAvatar';

const HERO_IMG_URL = '/src/assets/images/lobby_hero_spades_1796923861900.jpg';

interface LobbyScreenProps {
  connected: boolean;
  reconnecting: boolean;
  gameState: ClientGameState | null;
  initialRoomCode: string;
  errorMessage: string | null;
  onClearError: () => void;
  onOpenRules: () => void;
  sendMessage: (msg: ClientMessage) => void;
}

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  connected,
  reconnecting,
  gameState,
  initialRoomCode,
  errorMessage,
  onClearError,
  onOpenRules,
  sendMessage,
}) => {
  const [mode, setMode] = useState<'create' | 'join' | 'bots'>(
    initialRoomCode ? 'join' : 'create'
  );
  const [playerName, setPlayerName] = useState<string>(() => {
    return sessionStorage.getItem('royal_spades_name') || '';
  });
  const [avatarId, setAvatarId] = useState<number>(0);
  const [maxPlayers, setMaxPlayers] = useState<number>(4);
  const [roomCodeInput, setRoomCodeInput] = useState<string>(initialRoomCode);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onClearError();
    const trimmedName = playerName.trim() || 'Player';
    sessionStorage.setItem('royal_spades_name', trimmedName);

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
      const code = roomCodeInput.trim().toUpperCase();
      if (!code) return;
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
    try {
      await navigator.clipboard.writeText(value);
      setCopiedType(kind);
      window.setTimeout(() => setCopiedType(null), 2000);
    } catch {
      // Fallback ignored
    }
  };

  // Waiting Room View inside an active LOBBY
  if (gameState && gameState.phase === 'LOBBY') {
    const me = gameState.players.find((p) => p.id === gameState.myPlayerId);
    const isHost = Boolean(me?.isHost);
    const openSeats = Math.max(0, gameState.maxPlayers - gameState.players.length);
    const canStart = isHost && openSeats === 0;

    return (
      <div className="min-h-dvh bg-[#091510] text-stone-100 flex flex-col">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-6 px-6 py-4 border-b border-stone-800/80 bg-[#0B1A13]">
          <div className="font-display text-xl font-bold tracking-tight text-stone-100 whitespace-nowrap shrink-0">
            Royal Spades
          </div>

          <div className="flex items-center gap-3 text-xs text-stone-400 whitespace-nowrap">
            <span>Private Table</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-amber-300 font-semibold tracking-wider">
              {gameState.roomCode}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {gameState.players.length} / {gameState.maxPlayers} Seated
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenRules}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-stone-300 hover:text-white hover:bg-stone-800/80 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-4 h-4" />
              Rules
            </button>
            <button
              type="button"
              onClick={() => sendMessage({ type: 'room:leave' })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-stone-300 border border-stone-700 hover:border-stone-500 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4" />
              Leave Room
            </button>
          </div>
        </header>

        {/* Landscape Waiting Room Body */}
        <main className="flex-1 flex items-center justify-center p-4 md:p-8">
          <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left: Table Seats & Players */}
            <section className="lg:col-span-7 bg-[#0F2119] border border-stone-800 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-800/80">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-stone-100">
                      Waiting Room
                    </h1>
                    <p className="text-sm text-stone-400 mt-0.5">
                      {gameState.statusMessage}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy('code', gameState.roomCode)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-stone-900 border border-stone-700 hover:border-amber-400/60 text-xs font-mono font-semibold text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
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
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-stone-900 border border-stone-700 hover:border-stone-500 text-xs font-medium text-stone-200 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {copiedType === 'link' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Link2 className="w-3.5 h-3.5" />
                      )}
                      {copiedType === 'link' ? 'Copied Link' : 'Invite Link'}
                    </button>
                  </div>
                </div>

                {/* Seat Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-5">
                  {Array.from({ length: gameState.maxPlayers }).map((_, idx) => {
                    const occupant = gameState.players[idx];
                    if (!occupant) {
                      return (
                        <div
                          key={`open-${idx}`}
                          className="flex items-center justify-between px-4 py-3 rounded-lg border border-dashed border-stone-700/80 bg-stone-950/30"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full border border-stone-700/80 flex items-center justify-center text-xs font-mono text-stone-500">
                              {idx + 1}
                            </div>
                            <div>
                              <div className="text-sm font-medium text-stone-400">
                                Open Seat
                              </div>
                              <div className="text-xs text-stone-500">
                                Share code {gameState.roomCode}
                              </div>
                            </div>
                          </div>

                          {isHost && (
                            <button
                              type="button"
                              onClick={() => sendMessage({ type: 'room:add_bot' })}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-stone-800 hover:bg-stone-700 text-xs font-medium text-stone-200 transition-colors cursor-pointer whitespace-nowrap"
                              title="Fill this open seat with a computer player"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Add Bot
                            </button>
                          )}
                        </div>
                      );
                    }

                    const isMe = occupant.id === gameState.myPlayerId;
                    return (
                      <div
                        key={occupant.id}
                        className={`flex items-center justify-between px-4 py-3 rounded-lg border ${
                          isMe
                            ? 'bg-emerald-950/50 border-emerald-700/60'
                            : 'bg-stone-950/50 border-stone-800'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <PlayerAvatar
                            name={occupant.name}
                            avatarId={occupant.avatarId}
                            isBot={occupant.isBot}
                            size="md"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-stone-100 truncate">
                              {occupant.name}
                              {isMe ? ' (You)' : ''}
                            </div>
                            <div className="text-xs text-stone-400">
                              Seat {idx + 1}
                              {occupant.isHost ? ' · Host' : ''}
                              {occupant.isBot ? ' · Computer' : ''}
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
                            className="p-1.5 rounded-md text-stone-400 hover:text-rose-300 hover:bg-stone-800 transition-colors cursor-pointer"
                            aria-label={`Remove ${occupant.name}`}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {errorMessage && (
                <div className="mt-4 px-4 py-2.5 rounded-lg bg-rose-950/80 border border-rose-800 text-xs text-rose-200">
                  {errorMessage}
                </div>
              )}
            </section>

            {/* Right: Match Configuration & Start */}
            <aside className="lg:col-span-5 bg-[#0F2119] border border-stone-800 rounded-xl p-6 flex flex-col justify-between gap-6">
              <div className="space-y-5">
                <div>
                  <h2 className="font-display text-lg font-bold text-stone-100">
                    Table Configuration
                  </h2>
                  <p className="text-xs text-stone-400 mt-1">
                    52-card deck dealt equally. Leftover cards are set aside unused.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-300 mb-2">
                    Number of Players (3 to 8)
                  </label>
                  <div className="grid grid-cols-6 gap-1.5">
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
                          className={`py-2.5 rounded-lg text-sm font-mono font-semibold transition-colors ${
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

                {/* Deal Preview Math */}
                <div className="pt-4 border-t border-stone-800/80 grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <div className="text-xs text-stone-400">Cards per Player</div>
                    <div className="font-mono text-xl font-bold text-stone-100 tabular-nums mt-0.5">
                      {Math.floor(52 / gameState.maxPlayers)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-stone-400">Set Aside Unused</div>
                    <div className="font-mono text-xl font-bold text-stone-100 tabular-nums mt-0.5">
                      {52 % gameState.maxPlayers}
                    </div>
                  </div>
                </div>

                {isHost && openSeats > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      for (let i = 0; i < openSeats; i++) {
                        sendMessage({ type: 'room:add_bot' });
                      }
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-stone-700 bg-stone-900/70 hover:bg-stone-800 text-xs font-medium text-stone-200 transition-colors cursor-pointer"
                  >
                    <Bot className="w-4 h-4 text-amber-300" />
                    Fill {openSeats} Open {openSeats === 1 ? 'Seat' : 'Seats'} with Computer Players
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                {isHost ? (
                  <button
                    type="button"
                    disabled={!canStart}
                    onClick={() => sendMessage({ type: 'room:start_game' })}
                    className={`w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg font-semibold text-sm transition-colors whitespace-nowrap ${
                      canStart
                        ? 'bg-amber-500 hover:bg-amber-400 text-stone-950 cursor-pointer shadow-lg'
                        : 'bg-stone-800 text-stone-500 cursor-not-allowed'
                    }`}
                  >
                    <Play className="w-4 h-4 fill-current" />
                    {canStart
                      ? 'Deal Cards & Start Match'
                      : `Waiting for ${openSeats} more ${openSeats === 1 ? 'player' : 'players'}`}
                  </button>
                ) : (
                  <div className="text-center py-3 px-4 rounded-lg bg-stone-900/80 border border-stone-800 text-xs text-stone-300">
                    Waiting for host to deal cards and start the match...
                  </div>
                )}
              </div>
            </aside>
          </div>
        </main>
      </div>
    );
  }

  // Main Entry Menu (Create or Join Private Room)
  return (
    <div className="min-h-dvh bg-[#091510] text-stone-100 flex flex-col">
      <header className="flex items-center justify-between gap-6 px-6 py-4 border-b border-stone-800/80 bg-[#0B1A13]">
        <div className="font-display text-xl font-bold tracking-tight text-stone-100 whitespace-nowrap shrink-0">
          Royal Spades
        </div>
        <div className="hidden sm:flex items-center gap-4 text-xs text-stone-400 whitespace-nowrap">
          <span>3 to 8 Players</span>
          <span aria-hidden="true">·</span>
          <span>Ace of Spades Opening</span>
          <span aria-hidden="true">·</span>
          <span>Vanishing Tied Tricks</span>
        </div>
        <button
          type="button"
          onClick={onOpenRules}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium text-stone-200 border border-stone-700 hover:border-stone-500 hover:bg-stone-800/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <BookOpen className="w-4 h-4" />
          Game Rules
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 md:p-8">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left Hero Showcase */}
          <section className="lg:col-span-7 relative rounded-xl overflow-hidden border border-stone-800 bg-[#0F2119] min-h-[280px] lg:min-h-[460px] flex flex-col justify-end">
            <img
              src={HERO_IMG_URL}
              alt="Ace of Spades card fanned across emerald felt table"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#08120D] via-[#08120D]/65 to-transparent" />

            <div className="relative z-10 p-6 md:p-8 space-y-4">
              <div className="text-xs font-medium text-amber-300 tracking-wide">
                Online Multiplayer &amp; Bot Card Table
              </div>
              <h1 className="font-display text-3xl md:text-4xl font-bold text-white leading-tight [text-wrap:balance]">
                Empty Your Hand. Force the Pickup.
              </h1>
              <p className="text-sm text-stone-300 max-w-xl leading-relaxed">
                Play real-time matches for 3 to 8 players with friends or smart
                bots. Whoever holds the Ace of Spades opens the deal, void plays
                force the highest lead-suit player to pick up the table, and the
                first player with no cards left wins.
              </p>
              <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-300">
                <span>♠A Compulsory First Play</span>
                <span aria-hidden="true">·</span>
                <span>Void Hit Pickups</span>
                <span aria-hidden="true">·</span>
                <span>First to 0 Cards Wins</span>
              </div>
            </div>
          </section>

          {/* Right Form Panel */}
          <section className="lg:col-span-5 bg-[#0F2119] border border-stone-800 rounded-xl p-6 flex flex-col justify-between">
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Segmented Create / Join / Play with Bots Toggle */}
              <div className="grid grid-cols-3 gap-1 p-1 bg-stone-950/80 rounded-lg border border-stone-800">
                <button
                  type="button"
                  onClick={() => {
                    setMode('create');
                    onClearError();
                  }}
                  className={`py-2 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'create'
                      ? 'bg-amber-500 text-stone-950'
                      : 'text-stone-400 hover:text-stone-100'
                  }`}
                >
                  Create Room
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('join');
                    onClearError();
                  }}
                  className={`py-2 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'join'
                      ? 'bg-amber-500 text-stone-950'
                      : 'text-stone-400 hover:text-stone-100'
                  }`}
                >
                  Join by Code
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('bots');
                    onClearError();
                  }}
                  className={`py-2 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'bots'
                      ? 'bg-amber-500 text-stone-950'
                      : 'text-stone-400 hover:text-stone-100'
                  }`}
                >
                  Play with Bots
                </button>
              </div>

              {/* Player Name */}
              <div>
                <label
                  htmlFor="player-name-input"
                  className="block text-xs font-medium text-stone-300 mb-1.5"
                >
                  Your Display Name
                </label>
                <input
                  id="player-name-input"
                  type="text"
                  maxLength={18}
                  required
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-stone-950/90 border border-stone-700 focus:border-amber-400 focus:outline-none text-sm text-stone-100 placeholder:text-stone-500"
                />
              </div>

              {/* Avatar Crest Selector */}
              <div>
                <span className="block text-xs font-medium text-stone-300 mb-2">
                  Choose Table Crest
                </span>
                <div className="flex items-center justify-between gap-1.5">
                  {AVATAR_PALETTES.map((palette, idx) => (
                    <button
                      key={palette.label}
                      type="button"
                      onClick={() => setAvatarId(idx)}
                      aria-label={palette.label}
                      className={`rounded-full p-0.5 transition-transform cursor-pointer ${
                        avatarId === idx
                          ? 'ring-2 ring-amber-400 scale-110'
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
                  <span className="block text-xs font-medium text-stone-300 mb-2">
                    Table Size (3–8 Players)
                  </span>
                  <div className="grid grid-cols-6 gap-1.5">
                    {[3, 4, 5, 6, 7, 8].map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setMaxPlayers(count)}
                        className={`py-2.5 rounded-lg text-sm font-mono font-semibold transition-colors cursor-pointer ${
                          maxPlayers === count
                            ? 'bg-amber-500 text-stone-950'
                            : 'bg-stone-950/80 text-stone-300 border border-stone-700 hover:border-stone-500'
                        }`}
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-stone-400 mt-2 tabular-nums">
                    {mode === 'bots'
                      ? `You + ${maxPlayers - 1} bots · `
                      : ''}
                    {Math.floor(52 / maxPlayers)} cards per player ·{' '}
                    {52 % maxPlayers} cards set aside unused
                  </p>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="room-code-input"
                    className="block text-xs font-medium text-stone-300 mb-1.5"
                  >
                    Private Room Code
                  </label>
                  <input
                    id="room-code-input"
                    type="text"
                    maxLength={8}
                    required
                    value={roomCodeInput}
                    onChange={(e) =>
                      setRoomCodeInput(e.target.value.toUpperCase())
                    }
                    placeholder="e.g. K7M4P2"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-stone-950/90 border border-stone-700 focus:border-amber-400 focus:outline-none text-sm font-mono tracking-widest uppercase text-amber-300 placeholder:text-stone-500"
                  />
                </div>
              )}

              {errorMessage && (
                <div className="px-3.5 py-2.5 rounded-lg bg-rose-950/80 border border-rose-800 text-xs text-rose-200">
                  {errorMessage}
                </div>
              )}

              <button
                type="submit"
                disabled={!connected}
                className={`w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg font-semibold text-sm transition-colors whitespace-nowrap ${
                  connected
                    ? 'bg-amber-500 hover:bg-amber-400 text-stone-950 cursor-pointer shadow-lg'
                    : 'bg-stone-800 text-stone-400 cursor-wait'
                }`}
              >
                {mode === 'create' ? (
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
    </div>
  );
};
