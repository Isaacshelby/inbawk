import React, { useEffect, useState } from 'react';
import { ArrowUp, Check, Delete, Space, X } from 'lucide-react';

interface LandscapeKeyboardProps {
  open: boolean;
  label: string;
  value: string;
  placeholder: string;
  maxLength: number;
  uppercaseOnly?: boolean;
  onChange: (nextValue: string) => void;
  onClose: () => void;
}

const NUMBER_ROW = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const ROW_1 = ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'];
const ROW_2 = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'];
const ROW_3 = ['z', 'x', 'c', 'v', 'b', 'n', 'm'];

export const LandscapeKeyboard: React.FC<LandscapeKeyboardProps> = ({
  open,
  label,
  value,
  placeholder,
  maxLength,
  uppercaseOnly = false,
  onChange,
  onClose,
}) => {
  const [shift, setShift] = useState<boolean>(uppercaseOnly || value.length === 0);

  useEffect(() => {
    if (open) {
      setShift(uppercaseOnly || value.length === 0);
    }
  }, [open, uppercaseOnly]);

  // Allow hardware keyboard typing while the landscape keyboard overlay is open
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        if (value.length > 0) {
          onChange(value.slice(0, -1));
        }
        return;
      }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (value.length >= maxLength) return;
        const ch = uppercaseOnly ? e.key.toUpperCase() : e.key;
        if (uppercaseOnly && !/^[A-Z0-9]$/.test(ch)) return;
        e.preventDefault();
        onChange(value + ch);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, value, maxLength, uppercaseOnly, onChange, onClose]);

  if (!open) return null;

  const insertChar = (raw: string) => {
    if (value.length >= maxLength) return;
    const ch = uppercaseOnly || shift ? raw.toUpperCase() : raw.toLowerCase();
    onChange(value + ch);
    if (!uppercaseOnly && shift && /[a-z]/i.test(raw)) {
      setShift(false);
    }
  };

  const handleBackspace = () => {
    if (value.length === 0) return;
    const next = value.slice(0, -1);
    onChange(next);
    if (!uppercaseOnly && next.length === 0) {
      setShift(true);
    }
  };

  const handleSpace = () => {
    if (uppercaseOnly || value.length >= maxLength) return;
    if (value.length === 0 || value.endsWith(' ')) return;
    onChange(value + ' ');
    setShift(true);
  };

  const keyBaseClass =
    'h-9 sm:h-10 rounded-lg bg-[#182B22] hover:bg-[#223B2F] active:bg-amber-500 active:text-stone-950 border border-stone-700/80 text-stone-100 font-semibold text-sm sm:text-base flex items-center justify-center transition-colors select-none cursor-pointer touch-manipulation';

  return (
    <div
      className="absolute inset-0 z-50 flex flex-col justify-end bg-black/70 backdrop-blur-xs p-2 sm:p-3"
      role="dialog"
      aria-modal="true"
      aria-label={`${label} landscape keyboard`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl mx-auto rounded-xl bg-[#0D1C15] border border-stone-700/90 shadow-2xl p-2 sm:p-3 space-y-1.5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Live Input Display Bar */}
        <div className="flex items-center gap-2 bg-stone-950/90 border border-stone-700 rounded-lg px-3 py-1.5">
          <div className="min-w-0 flex-1 flex items-center gap-2">
            <span className="text-[11px] font-semibold text-amber-300 whitespace-nowrap shrink-0">
              {label}:
            </span>
            <div className="min-w-0 flex-1 truncate text-sm sm:text-base font-medium text-stone-100">
              {value ? (
                <span className={uppercaseOnly ? 'font-mono tracking-widest text-amber-300' : ''}>
                  {value}
                </span>
              ) : (
                <span className="text-stone-500">{placeholder}</span>
              )}
              <span className="inline-block w-0.5 h-4 bg-amber-400 align-middle ml-0.5" />
            </div>
          </div>

          <span className="text-[10px] font-mono text-stone-400 tabular-nums shrink-0">
            {value.length}/{maxLength}
          </span>

          {value.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setShift(true);
              }}
              aria-label="Clear text"
              className="px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-[11px] font-medium text-stone-300 cursor-pointer whitespace-nowrap shrink-0"
            >
              Clear
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard"
            className="p-1 rounded text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Number Row */}
        <div className="grid grid-cols-10 gap-1 sm:gap-1.5">
          {NUMBER_ROW.map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => insertChar(num)}
              className={`${keyBaseClass} font-mono text-xs sm:text-sm h-8 sm:h-9`}
            >
              {num}
            </button>
          ))}
        </div>

        {/* Top QWERTY Row */}
        <div className="grid grid-cols-10 gap-1 sm:gap-1.5">
          {ROW_1.map((ch) => {
            const labelChar = uppercaseOnly || shift ? ch.toUpperCase() : ch;
            return (
              <button
                key={ch}
                type="button"
                onClick={() => insertChar(ch)}
                className={keyBaseClass}
              >
                {labelChar}
              </button>
            );
          })}
        </div>

        {/* Middle ASDF Row */}
        <div className="grid grid-cols-9 gap-1 sm:gap-1.5 px-4 sm:px-6">
          {ROW_2.map((ch) => {
            const labelChar = uppercaseOnly || shift ? ch.toUpperCase() : ch;
            return (
              <button
                key={ch}
                type="button"
                onClick={() => insertChar(ch)}
                className={keyBaseClass}
              >
                {labelChar}
              </button>
            );
          })}
        </div>

        {/* Bottom ZXCV Row with Shift and Backspace */}
        <div className="grid grid-cols-10 gap-1 sm:gap-1.5">
          <button
            type="button"
            disabled={uppercaseOnly}
            onClick={() => setShift((prev) => !prev)}
            aria-label="Toggle uppercase"
            className={`col-span-1 h-9 sm:h-10 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
              uppercaseOnly
                ? 'bg-stone-900/60 border-stone-800 text-stone-600 cursor-not-allowed'
                : shift
                  ? 'bg-amber-500 border-amber-400 text-stone-950'
                  : 'bg-[#13241C] border-stone-700/80 text-stone-200 hover:bg-[#1D3529]'
            }`}
          >
            <ArrowUp className="w-4 h-4" />
          </button>

          {ROW_3.map((ch) => {
            const labelChar = uppercaseOnly || shift ? ch.toUpperCase() : ch;
            return (
              <button
                key={ch}
                type="button"
                onClick={() => insertChar(ch)}
                className={keyBaseClass}
              >
                {labelChar}
              </button>
            );
          })}

          <button
            type="button"
            onClick={handleBackspace}
            aria-label="Backspace"
            className="col-span-2 h-9 sm:h-10 rounded-lg bg-[#241B1D] hover:bg-rose-900/70 active:bg-rose-600 border border-rose-900/70 text-rose-200 flex items-center justify-center gap-1 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Delete className="w-4 h-4" />
          </button>
        </div>

        {/* Space & Done Row */}
        <div className="grid grid-cols-10 gap-1 sm:gap-1.5">
          {!uppercaseOnly ? (
            <button
              type="button"
              onClick={handleSpace}
              className="col-span-7 h-9 sm:h-10 rounded-lg bg-[#182B22] hover:bg-[#223B2F] active:bg-amber-500 active:text-stone-950 border border-stone-700/80 text-stone-200 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Space className="w-4 h-4" />
              Space
            </button>
          ) : (
            <div className="col-span-7 flex items-center px-3 text-[11px] text-stone-400">
              Enter 6-character room code
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="col-span-3 h-9 sm:h-10 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Check className="w-4 h-4" />
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
