import React from 'react';

export interface MetricCardProps {
  label: string;
  value: string | number;
  unit?: string;
  subValue?: string | React.ReactNode;
  icon?: React.ReactNode;
  accentColor?: string;
  gaugePercent?: number; // 0 to 100
  gaugeColor?: string;
  footer?: React.ReactNode;
  highlight?: boolean;
  onClick?: () => void;
  variant?: 'hud' | 'compact';
  isSmall?: boolean; // Mobile / APK mode
}

export const MetricCard: React.FC<MetricCardProps> = ({
  label,
  value,
  unit = '',
  subValue,
  icon,
  accentColor = '#00E5A3',
  gaugePercent,
  gaugeColor,
  footer,
  highlight = false,
  onClick,
  variant,
  isSmall = false,
}) => {
  // Determine if this is a Ride Studio HUD card or a Dashboard metric card
  const isHud = variant === 'hud' || gaugePercent !== undefined || footer !== undefined;

  if (isHud) {
    const effectiveGaugeColor = gaugeColor || accentColor;

    if (isSmall) {
      // Mobile / APK Ride Studio card: fills its quadrant, in the frameless style of the Today metrics
      return (
        <div
          onClick={onClick}
          className={`relative overflow-hidden border-l-2 pl-3 pr-1 py-2 transition-all duration-200 flex flex-col justify-between aspect-[16/11] w-full ${
            onClick ? 'cursor-pointer hover:bg-white/[0.03] rounded-r-xl' : ''
          }`}
          style={{ borderLeftColor: highlight ? accentColor : `${accentColor}75` }}
        >
          {/* Top Header */}
          <div className="flex items-center justify-between gap-1 leading-none mb-1">
            <div className="flex items-center gap-1.5 min-w-0">
              {icon && <span style={{ color: accentColor }} className="shrink-0">{icon}</span>}
              <span className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.12em] text-[#989dab] truncate">
                {label}
              </span>
            </div>
            {subValue && (
              <div className="text-[11px] sm:text-xs font-semibold text-slate-300 truncate text-right">
                {subValue}
              </div>
            )}
          </div>

          {/* Main Number Readout */}
          <div className="flex items-baseline gap-1.5 my-auto py-1">
            <span
              className="text-4xl sm:text-5xl md:text-6xl font-extrabold font-mono tracking-tight text-white leading-none"
            >
              {value}
            </span>
            {unit && (
              <span className="text-sm sm:text-base font-bold uppercase text-[#989dab]">
                {unit}
              </span>
            )}
          </div>

          {/* Bottom section: Gauge & Footer */}
          <div className="space-y-1 mt-auto">
            {gaugePercent !== undefined && (
              <div className="w-full bg-white/[0.06] rounded-full h-1.5 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.min(100, Math.max(0, gaugePercent))}%`,
                    backgroundColor: effectiveGaugeColor,
                  }}
                />
              </div>
            )}

            {footer && (
              <div className="pt-1 border-t border-white/10 text-[11px] sm:text-xs leading-tight text-slate-400">
                {footer}
              </div>
            )}
          </div>
        </div>
      );
    }

    // Desktop Ride Studio card: same frameless style, landscape rectangle with a fixed aspect ratio
    return (
      <div
        onClick={onClick}
        className={`relative overflow-hidden border-l-2 pl-4 pr-2 py-2.5 sm:py-3.5 transition-all duration-200 flex flex-col justify-between aspect-[16/10] w-full ${
          onClick ? 'cursor-pointer hover:bg-white/[0.03] rounded-r-xl' : ''
        }`}
        style={{ borderLeftColor: highlight ? accentColor : `${accentColor}75` }}
      >
        {/* Top Header */}
        <div className="flex items-center justify-between gap-1.5 mb-1 min-w-0">
          <div className="flex items-center gap-1.5 shrink-0">
            {icon && <span style={{ color: accentColor }} className="scale-105 shrink-0">{icon}</span>}
            <span className="text-[11px] sm:text-sm font-bold uppercase tracking-[0.12em] text-[#989dab]">
              {label}
            </span>
          </div>
          {subValue && (
            <div className="text-[11px] sm:text-xs font-semibold text-slate-300 truncate text-right min-w-0 shrink">
              {subValue}
            </div>
          )}
        </div>

        {/* Main Big Readout */}
        <div className="flex items-baseline gap-1.5 my-auto py-1">
          <span
            className="text-4xl sm:text-5xl lg:text-6xl xl:text-7xl font-extrabold tracking-tight font-mono text-white leading-none"
          >
            {value}
          </span>
          {unit && (
            <span className="text-sm sm:text-base lg:text-lg font-bold uppercase text-[#989dab]">
              {unit}
            </span>
          )}
        </div>

        {/* Progress / Gauge Bar */}
        <div className="space-y-1 mt-auto">
          {gaugePercent !== undefined && (
            <div className="w-full bg-white/[0.06] rounded-full h-1.5 sm:h-2 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.min(100, Math.max(0, gaugePercent))}%`,
                  backgroundColor: effectiveGaugeColor,
                }}
              />
            </div>
          )}

          {footer && (
            <div className="pt-1 border-t border-white/10 text-[11px] sm:text-xs font-medium leading-tight text-slate-400">
              {footer}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Editorial card-free metric block (Dashboard / Fitness analytics view)
  return (
    <div
      onClick={onClick}
      className={`pl-4 pr-2 py-2.5 border-l-2 flex flex-col justify-between transition-all duration-200 ${
        onClick ? 'cursor-pointer hover:bg-white/[0.03] rounded-r-xl group' : ''
      }`}
      style={{ borderLeftColor: `${accentColor}75` }}
    >
      <div className="flex items-center gap-2 mb-2">
        {icon && (
          <span style={{ color: accentColor }} className="shrink-0 opacity-90">
            {icon}
          </span>
        )}
        <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#989dab] group-hover:text-white transition-colors">
          {label}
        </span>
      </div>

      <div>
        <div className="flex items-baseline gap-1.5">
          <span className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight font-mono leading-none">
            {value}
          </span>
          {unit && <span className="text-xs font-bold text-[#989dab]">{unit}</span>}
        </div>

        {subValue && (
          <div className="text-xs font-medium text-[#989dab] mt-1.5 flex items-center gap-1">
            {subValue}
          </div>
        )}
      </div>
    </div>
  );
};
