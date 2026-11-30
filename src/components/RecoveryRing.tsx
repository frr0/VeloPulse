import React from 'react';

import { t } from '../i18n';
interface RecoveryRingProps {
  score: number | null;
  size?: number;
  strokeWidth?: number;
  restingHR?: number;
  hrv?: number;
}

export const RecoveryRing: React.FC<RecoveryRingProps> = ({
  score,
  size = 200,
  strokeWidth = 14,
  restingHR,
  hrv,
}) => {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const hasScore = typeof score === 'number' && Number.isFinite(score);
  const clampedScore = hasScore ? Math.min(100, Math.max(0, score)) : 0;
  const strokeDashoffset = circumference - (clampedScore / 100) * circumference;

  let colorStart = '#00E5A3';
  let colorEnd = '#00B4D8';
  let statusText = 'PRIME / RECOVERED';
  let badgeBg = 'rgba(0, 229, 163, 0.15)';

  if (!hasScore) {
    colorStart = '#64748B';
    colorEnd = '#475569';
    statusText = 'NO DATA';
    badgeBg = 'rgba(100, 116, 139, 0.15)';
  } else if (clampedScore < 34) {
    colorStart = '#EF4444';
    colorEnd = '#F97316';
    statusText = 'RECOVERY NEEDED';
    badgeBg = 'rgba(239, 68, 68, 0.15)';
  } else if (clampedScore < 67) {
    colorStart = '#F59E0B';
    colorEnd = '#FBBF24';
    statusText = 'ADEQUATE';
    badgeBg = 'rgba(245, 158, 11, 0.15)';
  }

  return (
    <div className="relative flex flex-col items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute inset-0">
        <defs>
          <linearGradient id="webRingGradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={colorStart} />
            <stop offset="100%" stopColor={colorEnd} />
          </linearGradient>
        </defs>

        {/* Background track */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="rgba(255, 255, 255, 0.08)"
          strokeWidth={strokeWidth}
          fill="none"
        />

        {/* Progress Arc */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="url(#webRingGradient)"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          fill="none"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          className="transition-all duration-1000 ease-out"
        />
      </svg>

      {/* Center Metrics */}
      <div className="z-10 flex flex-col items-center justify-center text-center px-2">
        <span className="text-[10px] font-extrabold tracking-widest text-slate-400 uppercase">{t('Recovery')}</span>
        <span
          className={`font-black tracking-tight ${size < 170 ? 'text-3xl' : 'text-4xl sm:text-5xl'}`}
          style={{ color: colorStart }}
        >
          {hasScore ? `${clampedScore}%` : '--'}
        </span>
        <span
          className={`rounded-full font-bold mt-0.5 ${size < 170 ? 'px-1.5 py-0.5 text-[8px] tracking-wide' : 'px-2 py-0.5 text-[9px] tracking-wider'}`}
          style={{ backgroundColor: badgeBg, color: colorStart }}
        >
          {t(statusText)}
        </span>

        {(restingHR !== undefined || hrv !== undefined) && (
          <div className={`flex items-center gap-1.5 mt-1 text-slate-400 ${size < 170 ? 'text-[10px]' : 'text-xs'}`}>
            {restingHR !== undefined && (
              <span>{t('HR')} <strong className="text-white font-bold">{restingHR}</strong></span>
            )}
            {restingHR !== undefined && hrv !== undefined && <span>•</span>}
            {hrv !== undefined && (
              <span>{t('HRV')} <strong className="text-white font-bold">{hrv}{t('ms')}</strong></span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
