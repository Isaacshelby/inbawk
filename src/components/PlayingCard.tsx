import React from 'react';
import { Card, Suit } from '../shared/types';
import { ACE_OF_SPADES_ID, SUIT_SYMBOLS } from '../shared/gameEngine';

export const CARD_BACK_URL = '/src/assets/images/card_back_pattern_1796923860222.jpg';

interface PlayingCardProps {
  card: Card;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  playable?: boolean;
  dimmed?: boolean;
  selected?: boolean;
  highlightAce?: boolean;
  onClick?: () => void;
  className?: string;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md' | 'lg', string> = {
  xs: 'w-12 h-[68px] rounded-md',
  sm: 'w-16 h-[92px] rounded-lg',
  md: 'w-20 h-[114px] rounded-lg',
  lg: 'w-[86px] h-[124px] md:w-[96px] md:h-[138px] rounded-xl',
};

function isRedSuit(suit: Suit): boolean {
  return suit === 'hearts' || suit === 'diamonds';
}

export const PlayingCard: React.FC<PlayingCardProps> = ({
  card,
  size = 'md',
  playable = false,
  dimmed = false,
  selected = false,
  highlightAce = false,
  onClick,
  className = '',
}) => {
  const red = isRedSuit(card.suit);
  const symbol = SUIT_SYMBOLS[card.suit];
  const isAceOfSpades = card.id === ACE_OF_SPADES_ID;
  const isCourt = card.rank === 'J' || card.rank === 'Q' || card.rank === 'K';

  const inkColor = red ? 'text-[#C81E2B]' : 'text-[#141416]';
  const rankTextSize =
    size === 'xs'
      ? 'text-[11px]'
      : size === 'sm'
        ? 'text-xs'
        : size === 'md'
          ? 'text-sm'
          : 'text-[15px] md:text-base';

  const centerSuitSize =
    size === 'xs'
      ? 'text-xl'
      : size === 'sm'
        ? 'text-2xl'
        : size === 'md'
          ? 'text-4xl'
          : 'text-4xl md:text-[44px]';

  const InteractiveTag = onClick ? 'button' : 'div';

  return (
    <InteractiveTag
      type={onClick ? 'button' : undefined}
      onClick={playable || !dimmed ? onClick : undefined}
      disabled={onClick ? dimmed && !playable : undefined}
      aria-label={`${card.rank} of ${card.suit}${playable ? ' (playable)' : ''}`}
      className={`relative select-none bg-[#FAF8F2] border text-left transition-all duration-150 ease-out shadow-[0_6px_16px_rgba(0,0,0,0.42)] ${SIZE_CLASSES[size]} ${
        highlightAce
          ? 'border-amber-400 ring-2 ring-amber-400 shadow-[0_0_22px_rgba(251,191,36,0.55)]'
          : playable
            ? 'border-amber-300/90 hover:-translate-y-3 hover:shadow-[0_14px_24px_rgba(0,0,0,0.55)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 cursor-pointer'
            : dimmed
              ? 'border-stone-400/50 opacity-45 saturate-50 cursor-not-allowed translate-y-1'
              : 'border-stone-300'
      } ${selected ? '-translate-y-4 ring-2 ring-amber-400' : ''} ${className}`}
    >
      {/* Subtle inner cardstock border */}
      <div className="absolute inset-[3px] rounded-[inherit] border border-stone-300/60 pointer-events-none" />

      {/* Top-Left Corner Index */}
      <div
        className={`absolute top-1 left-1.5 flex flex-col items-center leading-none font-bold ${inkColor}`}
      >
        <span className={`${rankTextSize} tracking-tighter`}>{card.rank}</span>
        <span className="text-[11px] leading-none mt-[1px]">{symbol}</span>
      </div>

      {/* Center Pip / Royal Emblem */}
      <div
        className={`w-full h-full flex flex-col items-center justify-center ${inkColor} pointer-events-none`}
      >
        {isAceOfSpades ? (
          <div className="flex flex-col items-center justify-center">
            <span className={`${centerSuitSize} leading-none drop-shadow-xs`}>
              ♠
            </span>
            {size !== 'xs' && (
              <span className="text-[8px] font-display tracking-widest uppercase text-stone-700 mt-0.5">
                Start
              </span>
            )}
          </div>
        ) : isCourt ? (
          <div className="flex flex-col items-center justify-center border border-current/20 rounded px-2 py-1 bg-stone-900/[0.03]">
            <span className="font-display font-bold text-lg md:text-2xl leading-none">
              {card.rank}
            </span>
            <span className="text-sm md:text-base leading-none mt-0.5">{symbol}</span>
          </div>
        ) : (
          <span className={`${centerSuitSize} leading-none`}>{symbol}</span>
        )}
      </div>

      {/* Bottom-Right Rotated Index */}
      <div
        className={`absolute bottom-1 right-1.5 flex flex-col items-center leading-none font-bold rotate-180 ${inkColor}`}
      >
        <span className={`${rankTextSize} tracking-tighter`}>{card.rank}</span>
        <span className="text-[11px] leading-none mt-[1px]">{symbol}</span>
      </div>
    </InteractiveTag>
  );
};

interface CardBackProps {
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

export const CardBack: React.FC<CardBackProps> = ({
  size = 'xs',
  className = '',
}) => {
  const dims =
    size === 'xs'
      ? 'w-7 h-10 rounded-[4px]'
      : size === 'sm'
        ? 'w-11 h-16 rounded-md'
        : 'w-16 h-[92px] rounded-lg';

  return (
    <div
      className={`relative overflow-hidden bg-[#121D38] border border-[#FAF8F2]/90 shadow-md ${dims} ${className}`}
    >
      <img
        src={CARD_BACK_URL}
        alt=""
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover scale-[1.28]"
      />
      <div className="absolute inset-[2px] border border-amber-300/40 rounded-[inherit] pointer-events-none" />
    </div>
  );
};
