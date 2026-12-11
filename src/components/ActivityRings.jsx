import React from 'react';

/**
 * Apple Health-Inspired 3-Ring Activity Summary
 * Displays 100% real session metrics:
 *  1. Ortam Sakinliği (#007AFF System Blue)
 *  2. Solunum / Varlık Düzeni (#34C759 System Green)
 *  3. Koruma Süresi (#5856D6 System Indigo)
 */
export default function ActivityRings({
  calmnessPct,
  regularityPct,
  protectionSeconds,
  isRunning,
}) {
  const rings = [
    {
      label: 'Ortam Sakinliği',
      valueText: isRunning || calmnessPct !== null ? `%${Math.round(calmnessPct ?? 0)}` : '—',
      pct: Math.min(100, Math.max(0, calmnessPct ?? 0)),
      color: '#007AFF',
      track: 'rgba(0, 122, 255, 0.14)',
      r: 46,
    },
    {
      label: 'Solunum / Varlık',
      valueText: isRunning || regularityPct !== null ? `%${Math.round(regularityPct ?? 0)}` : '—',
      pct: Math.min(100, Math.max(0, regularityPct ?? 0)),
      color: '#34C759',
      track: 'rgba(52, 199, 89, 0.16)',
      r: 35,
    },
    {
      label: 'Koruma Süresi',
      valueText:
        protectionSeconds > 0
          ? `${Math.floor(protectionSeconds / 60)} dk ${String(protectionSeconds % 60).padStart(
              2,
              '0'
            )} sn`
          : '0 dk',
      pct: Math.min(100, (protectionSeconds / 3600) * 100), // 60 min full ring
      color: '#5856D6',
      track: 'rgba(88, 86, 214, 0.16)',
      r: 24,
    },
  ];

  return (
    <div className="ios-card rounded-3xl p-4 flex items-center gap-4">
      {/* Concentric SVG Activity Rings */}
      <div className="relative w-[112px] h-[112px] shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 112 112" className="w-full h-full -rotate-90">
          {rings.map((ring) => {
            const c = 2 * Math.PI * ring.r;
            const offset = c * (1 - ring.pct / 100);
            return (
              <g key={ring.label}>
                <circle
                  cx="56"
                  cy="56"
                  r={ring.r}
                  fill="none"
                  stroke={ring.track}
                  strokeWidth="8.5"
                />
                <circle
                  cx="56"
                  cy="56"
                  r={ring.r}
                  fill="none"
                  stroke={ring.color}
                  strokeWidth="8.5"
                  strokeLinecap="round"
                  strokeDasharray={c}
                  strokeDashoffset={offset}
                  className="transition-all duration-500 ease-out"
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Ring Legend & Real Values */}
      <div className="flex-1 space-y-2.5 min-w-0">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Oturum Özeti
        </div>
        {rings.map((ring) => (
          <div key={ring.label} className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: ring.color }}
              />
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
                {ring.label}
              </span>
            </div>
            <span
              className="text-xs font-bold tabular-nums shrink-0"
              style={{ color: ring.color }}
            >
              {ring.valueText}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
