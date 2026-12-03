'use client';

import React from 'react';

/**
 * Custom geometric music-inspired TUNIFY app icon:
 * Sculpted dark-violet frame enclosing harmonic frequency bars forming an abstract "T".
 */
export function TunifyLogoMark({
  size = 36,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="tunifyBg" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7C3AED" />
          <stop offset="55%" stopColor="#A855F7" />
          <stop offset="100%" stopColor="#5B21B6" />
        </linearGradient>
        <linearGradient id="tunifyWave" x1="12" y1="12" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F7F4FF" />
          <stop offset="100%" stopColor="#D8B4FE" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="13" fill="url(#tunifyBg)" />
      <rect
        x="2.75"
        y="2.75"
        width="42.5"
        height="42.5"
        rx="12.25"
        stroke="#D8B4FE"
        strokeOpacity="0.35"
        strokeWidth="1.5"
      />
      {/* Top harmonic crossbar */}
      <rect x="11" y="13" width="26" height="4.2" rx="2.1" fill="url(#tunifyWave)" />
      {/* Center frequency stem */}
      <rect x="21.9" y="19.5" width="4.2" height="16.5" rx="2.1" fill="#F7F4FF" />
      {/* Left & Right harmonic resonance bars */}
      <rect x="14.2" y="21.5" width="3.6" height="9.5" rx="1.8" fill="#D8B4FE" fillOpacity="0.85" />
      <rect x="30.2" y="21.5" width="3.6" height="9.5" rx="1.8" fill="#D8B4FE" fillOpacity="0.85" />
    </svg>
  );
}

/**
 * Custom TUNIFY Wordmark with optional tagline.
 */
export function TunifyWordmark({
  size = 'md',
  showSlogan = false,
  className = '',
}: {
  size?: 'sm' | 'md' | 'lg' | 'responsive';
  showSlogan?: boolean;
  className?: string;
}) {
  const isResponsive = size === 'responsive';
  const iconSize = size === 'sm' ? 26 : size === 'lg' ? 42 : 34;
  const textClass =
    size === 'sm'
      ? 'text-[13px] min-[360px]:text-sm tracking-[0.16em] min-[360px]:tracking-[0.22em]'
      : size === 'lg'
        ? 'text-2xl tracking-[0.26em]'
        : isResponsive
          ? 'text-[13px] min-[360px]:text-sm sm:text-base tracking-[0.16em] min-[360px]:tracking-[0.22em] sm:tracking-[0.24em]'
          : 'text-base tracking-[0.24em]';
  const hasDisplayOverride = /\b(hidden|block|flex|inline-flex|grid)\b/.test(className);

  return (
    <div
      className={`${hasDisplayOverride ? '' : 'inline-flex '}items-center gap-1.5 min-[360px]:gap-2.5 select-none shrink-0 ${className}`.trim()}
    >
      <TunifyLogoMark
        size={iconSize}
        className={`shrink-0 shadow-[0_0_20px_-4px_rgba(168,85,247,0.55)] rounded-[10px] ${
          isResponsive ? 'w-[26px] h-[26px] sm:w-[34px] sm:h-[34px]' : ''
        }`}
      />
      <div className="flex flex-col leading-none">
        <span className={`font-bold text-[#F7F4FF] flex items-center ${textClass}`}>
          TUNIFY
          <span className="ml-0.5 inline-block w-1.5 h-1.5 rounded-full bg-[#A855F7]" />
        </span>
        {showSlogan && (
          <span className="text-[9px] font-semibold tracking-[0.28em] text-[#D8B4FE]/80 mt-1">
            FEEL THE FREQUENCY
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Custom Neon Violet Frequency Audio Visualizer.
 */
export function FrequencyVisualizer({
  playing = true,
  bars = 5,
  height = 16,
  className = '',
}: {
  playing?: boolean;
  bars?: number;
  height?: number;
  className?: string;
}) {
  const animations = [
    'animate-freq-1',
    'animate-freq-2',
    'animate-freq-3',
    'animate-freq-4',
    'animate-freq-5',
  ];

  return (
    <span
      className={`inline-flex items-end gap-[2.5px] ${className}`}
      style={{ height }}
      aria-hidden="true"
    >
      {Array.from({ length: bars }).map((_, idx) => (
        <span
          key={idx}
          className={`w-[2.5px] rounded-full transition-all duration-300 ${
            playing
              ? `bg-gradient-to-t from-[#7C3AED] via-[#A855F7] to-[#D8B4FE] ${
                  animations[idx % animations.length]
                }`
              : 'bg-[#A855F7]/35 h-[22%]'
          }`}
        />
      ))}
    </span>
  );
}

/**
 * Custom TUNIFY frequency wave loading state.
 */
export function TunifyLoader({
  label = 'Tuning frequency...',
  className = '',
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div className={`py-14 flex flex-col items-center justify-center gap-3.5 ${className}`}>
      <div className="w-12 h-12 rounded-2xl bg-[#171020] border border-[#7C3AED]/30 flex items-center justify-center shadow-[0_0_24px_-8px_rgba(168,85,247,0.45)]">
        <FrequencyVisualizer playing bars={5} height={20} />
      </div>
      <p className="text-xs font-medium tracking-wide text-[#A196B5]">{label}</p>
    </div>
  );
}
