import React from 'react';
import { ParsedWorkout, WorkoutInterval } from '../types';
import { POWER_ZONES_CONFIG } from '../utils/zones';

const getZoneColor = (powerRatio: number): string => {
  if (powerRatio <= 0.55) return POWER_ZONES_CONFIG[0].color;
  if (powerRatio <= 0.75) return POWER_ZONES_CONFIG[1].color;
  if (powerRatio <= 0.9) return POWER_ZONES_CONFIG[2].color;
  if (powerRatio <= 1.05) return POWER_ZONES_CONFIG[3].color;
  if (powerRatio <= 1.2) return POWER_ZONES_CONFIG[4].color;
  if (powerRatio <= 1.5) return POWER_ZONES_CONFIG[5].color;
  return POWER_ZONES_CONFIG[6].color;
};

/** A small power profile of a structured workout, coloured by zone. */
export const MiniWorkoutSparkline: React.FC<{ workout: ParsedWorkout; className?: string }> = ({
  workout,
  className = 'w-full h-10',
}) => {
  const total = Math.max(1, workout.totalDurationSeconds);
  const maxP = Math.max(
    1.15,
    ...workout.intervals.map((i) => Math.max(i.powerLow, i.powerHigh, i.power))
  );
  const w = 220;
  const h = 40;
  const ftpY = h - (1.0 / maxP) * (h - 4);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={`${className} block`} preserveAspectRatio="none">
      <line
        x1="0"
        y1={ftpY}
        x2={w}
        y2={ftpY}
        stroke="#facc15"
        strokeDasharray="3 3"
        strokeWidth="0.8"
        opacity="0.4"
      />
      {workout.intervals.map((inv: WorkoutInterval) => {
        const x1 = (inv.startSecond / total) * w;
        const x2 = (inv.endSecond / total) * w;
        const y1 = h - Math.min(1, inv.powerLow / maxP) * (h - 4);
        const y2 = h - Math.min(1, inv.powerHigh / maxP) * (h - 4);
        const col = getZoneColor((inv.powerLow + inv.powerHigh) / 2);
        return (
          <polygon
            key={inv.id}
            points={`${x1},${h} ${x1},${y1} ${x2},${y2} ${x2},${h}`}
            fill={col}
            fillOpacity="0.85"
          />
        );
      })}
    </svg>
  );
};
