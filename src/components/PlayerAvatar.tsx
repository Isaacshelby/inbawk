import React from 'react';
import { Bot } from 'lucide-react';

export const AVATAR_PALETTES = [
  { bg: 'bg-emerald-900', ring: 'ring-emerald-400/50', accent: '#34d399', label: 'Emerald Spade' },
  { bg: 'bg-amber-900', ring: 'ring-amber-400/50', accent: '#fbbf24', label: 'Gold Crown' },
  { bg: 'bg-rose-900', ring: 'ring-rose-400/50', accent: '#fb7185', label: 'Crimson Heart' },
  { bg: 'bg-sky-900', ring: 'ring-sky-400/50', accent: '#38bdf8', label: 'Sapphire Diamond' },
  { bg: 'bg-indigo-900', ring: 'ring-indigo-400/50', accent: '#818cf8', label: 'Royal Club' },
  { bg: 'bg-teal-900', ring: 'ring-teal-400/50', accent: '#2dd4bf', label: 'Teal Crest' },
  { bg: 'bg-orange-900', ring: 'ring-orange-400/50', accent: '#fb923c', label: 'Amber Laurel' },
  { bg: 'bg-slate-800', ring: 'ring-slate-400/50', accent: '#cbd5e1', label: 'Silver Shield' },
];

interface PlayerAvatarProps {
  name: string;
  avatarId: number;
  isBot?: boolean;
  size?: 'sm' | 'md' | 'lg';
  isTurn?: boolean;
}

export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  name,
  avatarId,
  isBot = false,
  size = 'md',
  isTurn = false,
}) => {
  const palette = AVATAR_PALETTES[Math.abs(avatarId) % AVATAR_PALETTES.length];
  const initial = (name.trim()[0] ?? 'P').toUpperCase();

  const sizeClass =
    size === 'sm'
      ? 'w-8 h-8 text-xs'
      : size === 'lg'
        ? 'w-12 h-12 text-base'
        : 'w-10 h-10 text-sm';

  const emblems = ['♠', '♛', '♥', '♦', '♣', '★', '❖', '✦'];
  const emblem = emblems[Math.abs(avatarId) % emblems.length];

  return (
    <div
      className={`relative shrink-0 rounded-full flex items-center justify-center font-semibold select-none transition-transform duration-200 ${sizeClass} ${palette.bg} ${
        isTurn
          ? 'ring-2 ring-amber-400 shadow-[0_0_16px_rgba(251,191,36,0.45)] scale-105'
          : `ring-1 ${palette.ring}`
      }`}
      aria-label={`${name} avatar`}
    >
      {isBot ? (
        <Bot className="w-4 h-4 text-stone-200" />
      ) : (
        <span className="font-display text-stone-100 leading-none">{initial}</span>
      )}
      <span
        className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-stone-950 border border-stone-700 flex items-center justify-center text-[9px] leading-none"
        style={{ color: palette.accent }}
        aria-hidden="true"
      >
        {isBot ? '⚙' : emblem}
      </span>
    </div>
  );
};
