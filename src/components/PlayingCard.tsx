import React from 'react';
import { Card, Suit } from '../shared/types';
import { ACE_OF_SPADES_ID, SUIT_SYMBOLS } from '../shared/gameEngine';

export const CARD_BACK_URL = '/src/assets/images/card_back_pattern_1796923860222.jpg';

interface PlayingCardProps {
  card: Card;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  customDimensions?: { width: number; height: number };
  playable?: boolean;
  dimmed?: boolean;
  selected?: boolean;
  highlightAce?: boolean;
  interactive?: boolean;
  onClick?: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLElement>) => void;
  className?: string;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md' | 'lg', string> = {
  xs: 'w-12 h-[68px] rounded-md',
  sm: 'w-14 h-[80px] rounded-lg',
  md: 'w-[72px] h-[102px] md:w-20 md:h-[114px] rounded-lg',
  lg: 'w-[86px] h-[124px] md:w-[96px] md:h-[138px] rounded-xl',
};

function isRedSuit(suit: Suit): boolean {
  return suit === 'hearts' || suit === 'diamonds';
}

export const PlayingCard: React.FC<PlayingCardProps> = ({
  card,
  size = 'md',
  customDimensions,
  playable = false,
  dimmed = false,
  selected = false,
  highlightAce = false,
  interactive = false,
  onClick,
  onKeyDown,
  className = '',
}) => {
  const red = isRedSuit(card.suit);
  const symbol = SUIT_SYMBOLS[card.suit];
  const isAceOfSpades = card.id === ACE_OF_SPADES_ID;
  const isCourt = card.rank === 'J' || card.rank === 'Q' || card.rank === 'K';

  // Solid opaque surfaces — non-playable cards use a solid muted parchment surface, never semi-transparent
  const surfaceClasses = dimmed
    ? 'bg-[#BFBBAE] border-[#8D897D]'
    : 'bg-[#FCFBF6] border-stone-300/95';

  const inkColor = dimmed
    ? red
      ? 'text-[#88323B]'
      : 'text-[#393B40]'
    : red
      ? 'text-[#C81E2B]'
      : 'text-[#111317]';

  const isCompactWidth = customDimensions ? customDimensions.width < 68 : size === 'xs' || size === 'sm';

  const cornerRankSize = customDimensions
    ? customDimensions.width < 66
      ? 'text-[13px]'
      : customDimensions.width < 82
        ? 'text-[15px]'
        : 'text-[18px]'
    : size === 'xs'
      ? 'text-xs'
      : size === 'sm'
        ? 'text-sm'
        : size === 'md'
          ? 'text-base'
          : 'text-lg';

  const cornerSuitSize = customDimensions
    ? customDimensions.width < 66
      ? 'text-[12px]'
      : customDimensions.width < 82
        ? 'text-[14px]'
        : 'text-[16px]'
    : size === 'xs'
      ? 'text-[11px]'
      : size === 'sm'
        ? 'text-xs'
        : 'text-sm';

  const centerSuitSize = customDimensions
    ? customDimensions.width < 60
      ? 'text-2xl'
      : customDimensions.width < 78
        ? 'text-3xl'
        : 'text-[40px]'
    : size === 'xs'
      ? 'text-xl'
      : size === 'sm'
        ? 'text-2xl'
        : size === 'md'
          ? 'text-3xl md:text-4xl'
          : 'text-4xl md:text-[44px]';

  const cornerOffsetTopLeft = customDimensions
    ? customDimensions.width < 68
      ? 'top-[4px] left-[5px]'
      : 'top-[6px] left-[7px]'
    : 'top-1 left-1.5';

  const useButton = Boolean(onClick || interactive);
  const InteractiveTag = useButton ? 'button' : 'div';

  return (
    <InteractiveTag
      type={useButton ? 'button' : undefined}
      onClick={playable || !dimmed ? onClick : undefined}
      onKeyDown={onKeyDown}
      disabled={useButton ? dimmed && !playable : undefined}
      aria-label={`${card.rank} of ${card.suit}${playable ? ' (playable — slide up or press Enter)' : ''}`}
      style={
        customDimensions
          ? {
              width: `${customDimensions.width}px`,
              height: `${customDimensions.height}px`,
            }
          : undefined
      }
      className={`relative select-none border text-left transition-shadow duration-150 ${
        customDimensions ? 'rounded-xl' : SIZE_CLASSES[size]
      } ${surfaceClasses} ${
        selected
          ? 'border-amber-400 ring-2 ring-amber-400 shadow-[0_14px_28px_rgba(0,0,0,0.55),0_0_20px_rgba(251,191,36,0.48)]'
          : highlightAce
            ? 'border-amber-400 ring-2 ring-amber-400 shadow-[0_8px_20px_rgba(0,0,0,0.45),0_0_18px_rgba(251,191,36,0.45)]'
            : playable
              ? 'border-stone-300 shadow-[0_4px_12px_rgba(0,0,0,0.38),0_1px_3px_rgba(0,0,0,0.25)] hover:border-amber-300 hover:shadow-[0_10px_20px_rgba(0,0,0,0.48)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 cursor-grab active:cursor-grabbing'
              : dimmed
                ? 'shadow-[0_3px_8px_rgba(0,0,0,0.28)] cursor-not-allowed'
                : 'shadow-[0_4px_12px_rgba(0,0,0,0.38),0_1px_3px_rgba(0,0,0,0.25)]'
      } ${className}`}
    >
      {/* Subtle inner cardstock border */}
      <div
        className={`absolute inset-[3px] rounded-[inherit] border pointer-events-none ${
          dimmed ? 'border-stone-500/30' : 'border-stone-300/65'
        }`}
      />

      {/* Top-Left Crisp Bold Corner Index */}
      <div
        className={`absolute ${cornerOffsetTopLeft} min-w-[16px] flex flex-col items-center leading-none font-extrabold ${inkColor}`}
      >
        <span className={`${cornerRankSize} tracking-tighter`}>{card.rank}</span>
        <span className={`${cornerSuitSize} leading-none mt-[1px]`}>{symbol}</span>
      </div>

      {/* Center Pip / Royal Emblem */}
      <div
        className={`w-full h-full flex flex-col items-center justify-center ${inkColor} pointer-events-none`}
      >
        {isAceOfSpades ? (
          <div className="flex flex-col items-center justify-center">
            <span className={`${centerSuitSize} leading-none`}>♠</span>
            {!isCompactWidth && (
              <span
                className={`text-[8px] font-display tracking-widest uppercase mt-0.5 ${
                  dimmed ? 'text-stone-700' : 'text-stone-700'
                }`}
              >
                Start
              </span>
            )}
          </div>
        ) : isCourt ? (
          <div
            className={`flex flex-col items-center justify-center border border-current/20 rounded px-1.5 py-0.5 ${
              dimmed ? 'bg-stone-900/[0.06]' : 'bg-stone-900/[0.03]'
            }`}
          >
            <span
              className={`font-display font-bold leading-none ${
                isCompactWidth ? 'text-base' : 'text-lg md:text-2xl'
              }`}
            >
              {card.rank}
            </span>
            <span
              className={`leading-none mt-0.5 ${
                isCompactWidth ? 'text-xs' : 'text-sm md:text-base'
              }`}
            >
              {symbol}
            </span>
          </div>
        ) : (
          <span className={`${centerSuitSize} leading-none`}>{symbol}</span>
        )}
      </div>

      {/* Bottom-Right Rotated Corner Index */}
      <div
        className={`absolute bottom-1 right-1.5 flex flex-col items-center leading-none font-extrabold rotate-180 ${inkColor}`}
      >
        <span className={`${cornerRankSize} tracking-tighter`}>{card.rank}</span>
        <span className={`${cornerSuitSize} leading-none mt-[1px]`}>{symbol}</span>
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
