import React from 'react';
import { X } from 'lucide-react';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-modal-title"
    >
      <div className="w-full max-w-2xl bg-[#0F2018] border border-stone-700/80 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-800">
          <h2
            id="rules-modal-title"
            className="font-display text-xl font-bold text-stone-100"
          >
            Royal Spades — Official Table Rules
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-stone-400 hover:text-stone-100 hover:bg-stone-800 transition-colors cursor-pointer"
            aria-label="Close rules"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-5 grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm text-stone-300 leading-relaxed max-h-[75vh] overflow-y-auto">
          <div className="space-y-1.5">
            <h3 className="font-semibold text-amber-300">
              1. Equal Deal (3–8 Players)
            </h3>
            <p>
              A standard 52-card deck is shuffled and dealt equally to all players.
              Any leftover cards are set aside unused. Arrange your own cards by
              suit, rank, or drag to reorder.
            </p>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-semibold text-amber-300">
              2. Ace of Spades Start
            </h3>
            <p>
              Whoever holds the <strong>Ace of Spades (♠A)</strong> must play it as
              the opening card of the match. Play proceeds clockwise from that
              player.
            </p>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-semibold text-amber-300">
              3. Follow Suit & Void Pickups
            </h3>
            <p>
              Follow the lead suit if you hold it. If you are <strong>VOID</strong>{' '}
              in that suit, play any card! The round stops immediately and the
              player with the <strong>highest card of the lead suit</strong> must
              take all played cards into their hand and lead again.
            </p>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-semibold text-amber-300">
              4. Clean Rounds & Ranking
            </h3>
            <p>
              Card ranking:{' '}
              <span className="font-mono text-stone-100">
                A &gt; K &gt; Q &gt; J &gt; 10 &gt; 9 &gt; 8 &gt; 7 &gt; 6 &gt; 5 &gt; 4 &gt; 3 &gt; 2
              </span>
              . When everyone follows suit, all played cards clear out of the game
              and the highest-card player leads next.
            </p>
          </div>

          <div className="sm:col-span-2 pt-3 border-t border-stone-800 space-y-1.5">
            <h3 className="font-semibold text-amber-300">
              5. How to Win
            </h3>
            <p>
              Your goal is to empty your hand. The first player left with{' '}
              <strong>no cards remaining (0 cards)</strong> wins the match!
            </p>
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-stone-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            Back to Table
          </button>
        </div>
      </div>
    </div>
  );
};
