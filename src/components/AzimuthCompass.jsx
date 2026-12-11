import React from 'react';
import { Compass } from 'lucide-react';

function formatAzimuthLabel(deg) {
  if (deg === null || deg === undefined || !Number.isFinite(deg)) return '0° Merkez';
  const rounded = Math.round(deg);
  if (Math.abs(rounded) <= 4) return '0° Merkez';
  return rounded < 0 ? `Sol ${Math.abs(rounded)}°` : `Sağ ${rounded}°`;
}

/**
 * Aviation / Submarine Sonar-Style Live Azimuth & Direction Strip
 * Scale: -90° SOL | -45° | 0° MERKEZ | +45° | +90° SAĞ
 * Displays precision needles for both Ultrasonic Motion (H-01, Blue) & Acoustic Sound (H-02, Orange).
 */
export default function AzimuthCompass({
  trackedTargets = [],
  measuredAngleDeg = null,
  audioChannelMode = 'mono',
  gyroActive = false,
  isRunning = false,
}) {
  const motionTarget = trackedTargets.find((t) => t.kind === 'motion') || null;
  const soundTarget = trackedTargets.find((t) => t.kind === 'sound') || null;

  const primaryTrack = motionTarget || soundTarget;
  const activeDeg = primaryTrack
    ? primaryTrack.angleDeg
    : isRunning && typeof measuredAngleDeg === 'number'
    ? measuredAngleDeg
    : 0;

  const degToPct = (deg) => {
    const clamped = Math.max(-90, Math.min(90, deg || 0));
    return ((clamped + 90) / 180) * 100;
  };

  const ticks = [
    { deg: -90, label: '-90° SOL' },
    { deg: -45, label: '-45°' },
    { deg: 0, label: '0° MERKEZ' },
    { deg: 45, label: '+45°' },
    { deg: 90, label: '+90° SAĞ' },
  ];

  return (
    <div className="space-y-1.5">
      {/* Header row */}
      <div className="flex items-center justify-between text-[10px] px-0.5">
        <div className="flex items-center gap-1.5 font-bold text-[#1C1C1E] dark:text-white">
          <Compass className="w-3.5 h-3.5 text-[#007AFF]" />
          <span>Azimut Yön Pusulası</span>
        </div>
        <div className="flex items-center gap-2 tabular-nums font-bold">
          {primaryTrack ? (
            <span
              style={{
                color: primaryTrack.kind === 'motion' ? '#007AFF' : '#FF9500',
              }}
            >
              {primaryTrack.id} • {formatAzimuthLabel(primaryTrack.angleDeg)} • Güven %
              {primaryTrack.confidence}
            </span>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">
              {isRunning ? formatAzimuthLabel(activeDeg) : 'Beklemede'}
            </span>
          )}
        </div>
      </div>

      {/* Sliding Degree Ruler */}
      <div className="relative h-9 rounded-2xl bg-[#F2F2F7] dark:bg-[#121214] border border-black/[0.06] dark:border-white/[0.08] overflow-hidden px-3">
        {/* Fine degree ticks */}
        <div className="absolute inset-x-3 top-0 h-3 flex items-start justify-between">
          {Array.from({ length: 19 }, (_, idx) => {
            const major = idx % 3 === 0;
            return (
              <span
                key={idx}
                className={`w-[1px] ${
                  major
                    ? 'h-2.5 bg-slate-400 dark:bg-slate-500'
                    : 'h-1.5 bg-slate-300 dark:bg-slate-700'
                }`}
              />
            );
          })}
        </div>

        {/* Center reference line */}
        <div className="absolute left-1/2 top-0 bottom-0 w-[1px] bg-[#007AFF]/25 -translate-x-1/2" />

        {/* Acoustic Sound Source Needle (H-02 Orange) */}
        {isRunning && soundTarget && (
          <div
            style={{ left: `calc(12px + (100% - 24px) * ${degToPct(soundTarget.angleDeg) / 100})` }}
            className="absolute top-0 bottom-0 -translate-x-1/2 transition-all duration-150 flex flex-col items-center"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[#FF9500] border-2 border-white dark:border-black shadow-sm mt-0.5" />
            <span className="w-0.5 flex-1 bg-[#FF9500]/70" />
          </div>
        )}

        {/* Ultrasonic Motion Needle (H-01 Blue) */}
        {isRunning && (motionTarget || typeof measuredAngleDeg === 'number') && (
          <div
            style={{
              left: `calc(12px + (100% - 24px) * ${
                degToPct(motionTarget ? motionTarget.angleDeg : measuredAngleDeg) / 100
              })`,
            }}
            className="absolute top-0 bottom-0 -translate-x-1/2 transition-all duration-150 flex flex-col items-center"
          >
            <span className="w-3 h-3 rounded-full bg-[#007AFF] border-2 border-white dark:border-black shadow mt-0.5" />
            <span className="w-0.5 flex-1 bg-[#007AFF]" />
          </div>
        )}

        {/* Scale Labels */}
        <div className="absolute inset-x-2.5 bottom-1 flex items-center justify-between text-[8.5px] font-bold font-mono text-slate-500 dark:text-slate-400 pointer-events-none">
          {ticks.map((t) => (
            <span key={t.deg}>{t.label}</span>
          ))}
        </div>
      </div>

      {/* Dual-Layer Legend + Stereo/Mono Mode */}
      <div className="flex items-center justify-between text-[9.5px] text-slate-500 dark:text-slate-400 px-0.5">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#007AFF]" />
            H-01 Hareket
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#FF9500]" />
            H-02 Ses Kaynağı
          </span>
        </div>
        <span className="font-semibold">
          {audioChannelMode === 'stereo'
            ? 'Stereo GCC-PHAT DoA'
            : gyroActive
            ? 'Mono + Jiroskop'
            : 'Mono Merkez'}
        </span>
      </div>
    </div>
  );
}
