import React from 'react';
import { RotateCcw, Home, Trophy } from 'lucide-react';
import { ClientGameState } from '../shared/types';
import { PlayerAvatar } from './PlayerAvatar';

interface GameOverModalProps {
  gameState: ClientGameState;
  onPlayAgain: () => void;
  onMainMenu: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  gameState,
  onPlayAgain,
  onMainMenu,
}) => {
  if (gameState.phase !== 'GAME_OVER') return null;

  const rankings = gameState.rankings;
  const winner = rankings[0];
  const lastPlayer = rankings[rankings.length - 1];

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gameover-title"
    >
      <div className="w-full max-w-xl max-h-full flex flex-col bg-[#0F2119] border border-amber-500/40 rounded-xl shadow-2xl overflow-hidden">
        <div className="px-5 py-3 sm:py-4 border-b border-stone-800 text-center space-y-1.5 bg-[#0B1812] shrink-0">
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/30">
            <Trophy className="w-5 h-5" />
          </div>
          <h2
            id="gameover-title"
            className="font-display text-xl sm:text-2xl font-bold text-stone-100"
          >
            {winner ? `${winner.name} Finished 1st!` : 'Match Complete'}
          </h2>
          <p className="text-xs text-stone-400 tabular-nums">
            {gameState.roundNumber} Rounds · {gameState.discardedCardCount} Cleared
            {lastPlayer && lastPlayer.cardsRemaining > 0
              ? ` · ${lastPlayer.name} left holding ${lastPlayer.cardsRemaining} ${
                  lastPlayer.cardsRemaining === 1 ? 'card' : 'cards'
                }`
              : ''}
          </p>
        </div>

        {/* Final Ranking Table */}
        <div className="flex-1 min-h-0 px-5 py-3 overflow-y-auto divide-y divide-stone-800/80">
          {rankings.map((entry) => {
            const isMe = entry.playerId === gameState.myPlayerId;
            const isFirst = entry.rank === 1;
            const isLastRemaining = entry.finishPosition === null;
            return (
              <div
                key={entry.playerId}
                className={`py-2.5 flex items-center justify-between gap-4 ${
                  isMe ? 'text-amber-200' : 'text-stone-200'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-7 text-center font-mono text-sm font-bold tabular-nums ${
                      isFirst
                        ? 'text-amber-300'
                        : isLastRemaining
                          ? 'text-rose-300'
                          : 'text-stone-400'
                    }`}
                  >
                    #{entry.rank}
                  </span>
                  <PlayerAvatar
                    name={entry.name}
                    avatarId={entry.avatarId}
                    isBot={entry.isBot}
                    size="sm"
                    isTurn={isFirst}
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">
                      {entry.name}
                      {isMe ? ' (You)' : ''}
                    </div>
                    <div className="text-[11px] text-stone-400">
                      {isFirst
                        ? '1st Place · Emptied Hand'
                        : !isLastRemaining
                          ? `Finished #${entry.finishPosition}`
                          : `Last Remaining · ${entry.pickupsCount} picked up`}
                      {entry.isBot ? ' · Computer' : ''}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  {isLastRemaining ? (
                    <>
                      <span className="font-mono text-base font-bold tabular-nums text-rose-300">
                        {entry.cardsRemaining}
                      </span>
                      <span className="text-xs text-stone-400 ml-1.5">
                        {entry.cardsRemaining === 1 ? 'card left' : 'cards left'}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs font-semibold text-emerald-300">
                      0 cards
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="shrink-0 px-5 py-3 border-t border-stone-800 bg-[#0B1812] flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={onMainMenu}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-stone-700 hover:border-stone-500 text-sm font-medium text-stone-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Home className="w-4 h-4" />
            Main Menu
          </button>
          <button
            type="button"
            onClick={onPlayAgain}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            Play Again
          </button>
        </div>
      </div>
    </div>
  );
};
