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
      className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-modal-title"
    >
      <div className="w-full max-w-2xl max-h-full flex flex-col bg-[#0F2018] border border-stone-700/80 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-stone-800 shrink-0">
          <h2
            id="rules-modal-title"
            className="font-display text-xl font-bold text-stone-100"
          >
            Inbawk — Official Table Rules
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

        <div className="flex-1 min-h-0 px-5 py-4 grid grid-cols-2 gap-4 text-xs sm:text-sm text-stone-300 leading-relaxed overflow-y-auto">
          <div className="space-y-1">
            <h3 className="font-semibold text-amber-300">
              1. Equal Deal (3–8 Players)
            </h3>
            <p>
              A standard 52-card deck is shuffled and dealt equally to all players.
              Leftover cards are set aside unused. Slide a card upward to play it.
            </p>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-semibold text-amber-300">
              2. Ace of Spades Start (Safe Round 1)
            </h3>
            <p>
              Whoever holds the <strong>Ace of Spades (♠A)</strong> opens Round 1.
              In this first round only, players who have no Spades play 1 card
              (sets cannot be played in Round 1) without forcing a pickup—all
              cards clear and the ♠A player leads Round 2.
            </p>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-semibold text-amber-300">
              3. Follow Suit & Void Pickups
            </h3>
            <p>
              Follow the lead suit if you hold it. From Round 2 onward, if you are{' '}
              <strong>VOID</strong> in that suit, play any card—or give a{' '}
              <strong>set of 3+ consecutive cards of the same suit</strong>{' '}
              (like ♠A-K-Q-J, not three-of-a-kind like three 5s), and choose how
              many cards from the set to give. The highest lead-suit player takes
              all played cards and leads again.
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

          <div className="col-span-2 pt-3 border-t border-stone-800 space-y-1">
            <h3 className="font-semibold text-amber-300">
              5. Finishing Order &amp; Final 2-Player Rule
            </h3>
            <p>
              Players finish as soon as they empty their hands, and the match
              continues until only <strong>1 player</strong> remains holding cards.
              When 2 players remain, if the player with 1 card plays the higher
              card in a cleared round, they must pick 1 hidden card from the other
              player without seeing it.
            </p>
          </div>
        </div>

        <div className="shrink-0 px-5 py-3 border-t border-stone-800 flex justify-end">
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
