import React from 'react';
import { t } from '../i18n';

/** Free ride: the trainer follows the road grade ('sim') or holds set watts ('erg'). */
export type FreeRideMode = 'sim' | 'erg';

/** Colour of a road grade: blue downhill, green flat, then amber, orange and red as it steepens. */
export function gradeColor(gradePercent: number): string {
  if (gradePercent <= -1) return '#38bdf8';
  if (gradePercent < 2) return '#00E5A3';
  if (gradePercent < 5) return '#fbbf24';
  if (gradePercent < 8) return '#fb923c';
  return '#f43f5e';
}

export function formatGrade(gradePercent: number): string {
  const sign = gradePercent > 0 ? '+' : '';
  return `${sign}${gradePercent.toFixed(1)}%`;
}

interface FreeRideControlProps {
  mode: FreeRideMode;
  gradePercent: number;
  targetPower: number;
  onModeChange: (mode: FreeRideMode) => void;
  onAdjustWatts: (delta: number) => void;
  /** 'hud' floats on the 3D road; 'panel' sits in the control bar. */
  variant: 'hud' | 'panel';
}

export const FreeRideControl: React.FC<FreeRideControlProps> = ({
  mode,
  gradePercent,
  targetPower,
  onModeChange,
  onAdjustWatts,
  variant,
}) => {
  const isHud = variant === 'hud';
  const box = isHud
    ? 'rounded-xl bg-black/55 backdrop-blur-sm border border-white/15 px-2 py-1.5'
    : 'rounded-xl bg-[#2F3037] border border-[#383941] p-1';
  const stepButton = isHud
    ? 'px-1.5 font-extrabold text-white/85 hover:text-amber-300'
    : 'px-2 py-1 rounded-lg hover:bg-white/10 text-xs font-bold text-slate-300 active:scale-95';
  const steps = isHud ? [10] : [10, 5];

  return (
    <div className={`flex items-center gap-2 font-mono text-sm ${box}`}>
      <div className="flex items-center gap-0.5 rounded-lg bg-black/30 p-0.5 font-sans">
        {(['sim', 'erg'] as const).map((m) => (
          <button
            key={m}
            onClick={() => onModeChange(m)}
            title={m === 'sim' ? t('The trainer follows the grade of the road') : t('The trainer holds the watts you set')}
            className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors ${
              mode === m ? 'bg-[#00E5A3] text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            {m === 'sim' ? t('Grade') : 'ERG'}
          </button>
        ))}
      </div>

      {mode === 'sim' ? (
        <div className="flex items-baseline gap-1.5 px-1" title={t('Grade of the road')}>
          <span className="font-black text-base leading-none" style={{ color: gradeColor(gradePercent) }}>
            {formatGrade(gradePercent)}
          </span>
        </div>
      ) : (
        <div className="flex items-center gap-1">
          {steps.map((d) => (
            <button key={`-${d}`} onClick={() => onAdjustWatts(-d)} className={stepButton}>
              -{d}W
            </button>
          ))}
          <span className="font-black text-amber-300 px-1">{targetPower}W</span>
          {[...steps].reverse().map((d) => (
            <button key={`+${d}`} onClick={() => onAdjustWatts(d)} className={stepButton}>
              +{d}W
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
