import React, { useId } from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface FanoosSvgProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'classic' | 'octagonal' | 'crescent';
  cordHeight?: number;
}

export const FanoosSvg: React.FC<FanoosSvgProps> = ({
  className = '',
  size = 'sm',
  variant = 'classic',
  cordHeight = 10,
}) => {
  const uid = useId().replace(/:/g, '');
  const width = size === 'lg' ? 42 : size === 'md' ? 32 : 24;
  const lanternHeight = size === 'lg' ? 66 : size === 'md' ? 50 : 38;
  const totalHeight = cordHeight + lanternHeight;
  const brassId = `brass-${uid}`;
  const glowId = `glow-${uid}`;

  return (
    <svg
      width={width}
      height={totalHeight}
      viewBox={`0 0 60 ${60 + cordHeight * 1.4}`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={brassId} x1="14" y1="0" x2="46" y2="88" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F6E2A1" />
          <stop offset="50%" stopColor="#D4A642" />
          <stop offset="100%" stopColor="#9A6D1B" />
        </linearGradient>
        <radialGradient id={glowId} cx="50%" cy="52%" r="50%">
          <stop offset="0%" stopColor="#FFF9DB" stopOpacity="0.98" />
          <stop offset="55%" stopColor="#FBBF24" stopOpacity="0.86" />
          <stop offset="100%" stopColor="#B45309" stopOpacity="0.4" />
        </radialGradient>
      </defs>

      {/* Fine Hanging Chain */}
      <line
        x1="30"
        y1="0"
        x2="30"
        y2={cordHeight + 4}
        stroke="#D4AF37"
        strokeWidth="1.4"
        strokeDasharray="2.5 2"
        strokeOpacity="0.7"
      />
      <circle cx="30" cy={cordHeight + 4} r="2" fill="#F6E2A1" />

      <g transform={`translate(0, ${cordHeight + 3})`}>
        {/* Dome */}
        <circle cx="30" cy="4" r="2.6" stroke={`url(#${brassId})`} strokeWidth="1.6" />
        <path
          d="M21.5 14.5C21.5 10.2 25.2 7.5 30 7.5C34.8 7.5 38.5 10.2 38.5 14.5H21.5Z"
          fill={`url(#${brassId})`}
        />
        <rect x="18" y="14" width="24" height="2.8" rx="1.4" fill={`url(#${brassId})`} />

        {/* Glowing Glass Body */}
        {variant === 'octagonal' ? (
          <>
            <path
              d="M19.5 17L14 29.5L18 46H42L46 29.5L40.5 17H19.5Z"
              fill={`url(#${glowId})`}
              stroke={`url(#${brassId})`}
              strokeWidth="1.9"
            />
            <path d="M30 17V46M22.5 17L20.5 46M37.5 17L39.5 46" stroke="#785212" strokeWidth="1" strokeOpacity="0.55" />
          </>
        ) : (
          <>
            <path
              d="M19 17L15 32.5L19.5 46H40.5L45 32.5L41 17H19Z"
              fill={`url(#${glowId})`}
              stroke={`url(#${brassId})`}
              strokeWidth="1.9"
            />
            <path
              d="M23.5 46V28.5C23.5 24.8 26.4 22 30 22C33.6 22 36.5 24.8 36.5 28.5V46"
              stroke="#785212"
              strokeWidth="1.15"
              strokeOpacity="0.6"
            />
          </>
        )}

        {/* Warm Inner Candle Glow */}
        <ellipse cx="30" cy="32.5" rx="3.1" ry="5.6" fill="#FFFBEB" fillOpacity="0.9" />

        {/* Base & Finial */}
        <rect x="18" y="45.5" width="24" height="2.6" rx="1.3" fill={`url(#${brassId})`} />
        <path d="M21.5 48.1L25 53H35L38.5 48.1H21.5Z" fill={`url(#${brassId})`} />
        <circle cx="30" cy="55.2" r="1.8" fill="#F6E2A1" />
      </g>
    </svg>
  );
};

export const RamadanGarland: React.FC = () => {
  const shouldReduceMotion = useReducedMotion();

  const sway = (deg: number, duration: number, delay = 0) =>
    shouldReduceMotion
      ? undefined
      : {
          animate: { rotate: [-deg, deg, -deg] },
          transition: { duration, delay, repeat: Infinity, ease: 'easeInOut' as const },
        };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none relative w-full overflow-hidden select-none h-12 sm:h-14"
    >
      {/* Delicate Gold Filigree Arch & Subtle Twinkling Beads */}
      <svg
        viewBox="0 0 1200 42"
        preserveAspectRatio="none"
        className="absolute top-0 inset-x-0 w-full h-9 text-amber-500/45 dark:text-amber-300/35"
      >
        <path
          d="M0,2 Q300,28 600,6 Q900,28 1200,2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.15"
        />
        <circle cx="180" cy="14" r="2" fill="currentColor" fillOpacity="0.65" />
        <circle cx="420" cy="14" r="1.8" fill="currentColor" fillOpacity="0.55" />
        <circle cx="780" cy="14" r="1.8" fill="currentColor" fillOpacity="0.55" />
        <circle cx="1020" cy="14" r="2" fill="currentColor" fillOpacity="0.65" />
      </svg>

      <div className="max-w-[1440px] mx-auto px-5 sm:px-10 h-full flex items-start justify-between">
        {/* Right Dainty Lantern */}
        <motion.div
          {...sway(2.2, 4.8, 0.15)}
          style={{ transformOrigin: 'top center' }}
          className="drop-shadow-[0_3px_10px_rgba(245,158,11,0.3)]"
        >
          <FanoosSvg size="sm" variant="classic" cordHeight={5} />
        </motion.div>

        {/* Secondary Right Star/Lantern (Desktop) */}
        <motion.div
          {...sway(1.8, 5.4, 0.5)}
          style={{ transformOrigin: 'top center' }}
          className="hidden md:block opacity-85 drop-shadow-[0_3px_8px_rgba(245,158,11,0.22)]"
        >
          <FanoosSvg size="sm" variant="octagonal" cordHeight={10} />
        </motion.div>

        {/* Center Minimal Hilal Crescent & Star */}
        <motion.div
          {...sway(1.6, 5.8, 0.3)}
          style={{ transformOrigin: 'top center' }}
          className="flex flex-col items-center drop-shadow-[0_2px_10px_rgba(245,158,11,0.3)]"
        >
          <svg width="28" height="36" viewBox="0 0 32 40" fill="none">
            <line x1="16" y1="0" x2="16" y2="8" stroke="#D4AF37" strokeWidth="1.2" strokeDasharray="2 2" />
            <path
              d="M19.8 10C14.3 10 10.2 14.3 10.2 19.8C10.2 25.3 14.3 29.6 19.8 29.6C21.8 29.6 23.7 29 25.2 27.9C23.6 28.4 22 28.5 20.3 28.1C16 26.9 13.3 22.9 14 18.4C14.6 14.7 17.5 11.9 21 11.2C22.3 11 23.7 11.1 24.9 11.5C23.5 10.5 21.7 10 19.8 10Z"
              fill="#F5D06B"
              stroke="#B4831D"
              strokeWidth="0.9"
            />
            <path
              d="M22.4 17.2L23.2 19L25.2 19.3L23.7 20.6L24.1 22.6L22.4 21.6L20.7 22.6L21.1 20.6L19.6 19.3L21.6 19L22.4 17.2Z"
              fill="#FDE68A"
            />
          </svg>
        </motion.div>

        {/* Secondary Left Lantern (Desktop) */}
        <motion.div
          {...sway(1.8, 5.2, 0.75)}
          style={{ transformOrigin: 'top center' }}
          className="hidden md:block opacity-85 drop-shadow-[0_3px_8px_rgba(245,158,11,0.22)]"
        >
          <FanoosSvg size="sm" variant="octagonal" cordHeight={10} />
        </motion.div>

        {/* Left Dainty Lantern */}
        <motion.div
          {...sway(2.2, 4.9, 0.25)}
          style={{ transformOrigin: 'top center' }}
          className="drop-shadow-[0_3px_10px_rgba(245,158,11,0.3)]"
        >
          <FanoosSvg size="sm" variant="classic" cordHeight={5} />
        </motion.div>
      </div>
    </div>
  );
};
