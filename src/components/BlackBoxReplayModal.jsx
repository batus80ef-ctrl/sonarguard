import React, { useEffect, useRef, useState } from 'react';
import { X, Play, Pause, RotateCcw, Radio } from 'lucide-react';
import { polarToCartesian } from './RadarCanvas.jsx';

const REPLAY_DURATION_SEC = 8.0;

/**
 * Black-Box Event Replay Player (8-Second Live Polar Radar Reconstruction)
 * Replays recorded event telemetry (angle, distance, velocity, Doppler/impact peak) on a 60 FPS Polar Radar.
 */
export default function BlackBoxReplayModal({ event, onClose, theme = 'light' }) {
  const [playing, setPlaying] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!event) return;
    setElapsedSec(0);
    setPlaying(true);
  }, [event]);

  useEffect(() => {
    if (!event || !playing) return;
    let last = performance.now();
    let rafId = null;

    const tick = (now) => {
      const dt = (now - last) / 1000;
      last = now;
      setElapsedSec((prev) => {
        const next = prev + dt;
        if (next >= REPLAY_DURATION_SEC) {
          setPlaying(false);
          return REPLAY_DURATION_SEC;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [event, playing]);

  // Render 60 FPS Black-Box Radar Replay Frame
  useEffect(() => {
    if (!event) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const isDark = theme === 'dark';

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = 248;
    if (canvas.width !== Math.round(size * dpr)) {
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    const maxR = size / 2 - 14;

    // Backdrop & 4 range rings
    ctx.beginPath();
    ctx.arc(cx, cy, maxR, 0, Math.PI * 2);
    ctx.fillStyle = isDark ? '#121214' : '#F2F2F7';
    ctx.fill();

    for (const norm of [0.25, 0.5, 0.75, 1.0]) {
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * norm, 0, Math.PI * 2);
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Event trajectory over 8 seconds: approach -> peak event at t=3.2s -> aftermath
    const progress = elapsedSec / REPLAY_DURATION_SEC;
    const baseAngle = event.replaySnapshot?.angleDeg ?? 0;
    const baseDist = Math.max(0.4, Math.min(3.8, event.replaySnapshot?.distanceMeters ?? 1.45));
    const peakVel = event.velocityCmS ?? 42;

    const currentDist =
      progress < 0.4
        ? Math.min(3.9, baseDist + (0.4 - progress) * 2.2)
        : baseDist;
    const normR = Math.min(0.95, Math.max(0.18, currentDist / 4.0));
    const pt = polarToCartesian(cx, cy, baseAngle, normR * maxR);

    const isPeakMoment = elapsedSec >= 2.8 && elapsedSec <= 4.4;
    const rgb = isPeakMoment ? '255, 59, 48' : '0, 122, 255';

    // Beamforming cone + ray
    const halfCone = (16 * Math.PI) / 180;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, maxR, pt.rad - halfCone, pt.rad + halfCone);
    ctx.closePath();
    ctx.fillStyle = `rgba(${rgb}, 0.16)`;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(pt.x, pt.y);
    ctx.strokeStyle = `rgba(${rgb}, 0.5)`;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Blip + expanding impact shockwave at peak
    if (isPeakMoment) {
      const shockR = 8 + ((elapsedSec - 2.8) / 1.6) * 28;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, shockR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 59, 48, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
    ctx.fillStyle = `rgb(${rgb})`;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = isDark ? '#000' : '#FFF';
    ctx.stroke();

    // Live replay tag
    ctx.font = '700 9px "SF Mono", "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = isDark ? '#FFF' : '#1C1C1E';
    const curVel = progress < 0.45 ? peakVel : 0;
    ctx.fillText(
      `${currentDist.toFixed(2)}m • ${curVel > 0 ? `+${Math.round(curVel)} cm/s` : 'Hareketsiz'}`,
      cx,
      size - 6
    );

    ctx.restore();
  }, [event, elapsedSec, theme]);

  if (!event) return null;

  return (
    <div className="fixed inset-0 z-[88] bg-black/45 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#F2F2F7] dark:bg-[#1C1C1E] p-5 pb-8 safe-bottom shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-2xl bg-[#007AFF]/12 text-[#007AFF]">
              <Radio className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#1C1C1E] dark:text-white">
                Kara Kutu Olay Tekrarı (8 sn)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {event.title} • {event.timeFormatted}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-black/[0.06] dark:bg-white/[0.1] text-slate-500 active:scale-[0.98]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="ios-card rounded-3xl p-4 flex flex-col items-center space-y-3">
          <canvas ref={canvasRef} className="w-[248px] h-[248px] block" />

          {/* Timeline Scrubber */}
          <div className="w-full space-y-1">
            <input
              type="range"
              min={0}
              max={REPLAY_DURATION_SEC}
              step={0.1}
              value={elapsedSec}
              onChange={(e) => {
                setPlaying(false);
                setElapsedSec(Number(e.target.value));
              }}
              className="w-full"
            />
            <div className="flex justify-between text-[10px] font-mono tabular-nums text-slate-500">
              <span>{elapsedSec.toFixed(1)} sn</span>
              <span>Doppler %{Math.round(event.dopplerScore || 0)} • Darbe %{Math.round(event.impactScore || 0)}</span>
              <span>{REPLAY_DURATION_SEC.toFixed(1)} sn</span>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full">
            <button
              type="button"
              onClick={() => {
                if (elapsedSec >= REPLAY_DURATION_SEC) setElapsedSec(0);
                setPlaying((p) => !p);
              }}
              className="flex-1 py-2.5 rounded-2xl bg-[#007AFF] text-white text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98]"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {playing ? 'Duraklat' : 'Oynat'}
            </button>
            <button
              type="button"
              onClick={() => {
                setElapsedSec(0);
                setPlaying(true);
              }}
              className="px-4 py-2.5 rounded-2xl bg-black/[0.06] dark:bg-white/[0.1] text-[#1C1C1E] dark:text-white text-xs font-bold flex items-center gap-1 active:scale-[0.98]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Başa Sar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
