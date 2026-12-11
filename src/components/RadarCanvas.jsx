import React, { useEffect, useRef } from 'react';

const RANGE_RINGS = [
  { meters: 0.5, norm: 0.22, label: '0.5m' },
  { meters: 1.5, norm: 0.48, label: '1.5m' },
  { meters: 3.0, norm: 0.76, label: '3.0m' },
  { meters: 4.0, norm: 1.0, label: '4.0m' },
];

/**
 * Single unified polar-to-Cartesian converter for cones, rays, blips, and vectors.
 * 0° = Straight Up (-Math.PI / 2), -90° = Left (-Math.PI), +90° = Right (0).
 */
export function polarToCartesian(cx, cy, angleDeg, radiusPx) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    rad,
    x: cx + Math.cos(rad) * radiusPx,
    y: cy + Math.sin(rad) * radiusPx,
  };
}

function metersToNormRadius(m) {
  if (m === null || m === undefined) return 0.5;
  const clamped = Math.max(0.3, Math.min(4.0, m));
  if (clamped <= 0.5) return 0.14 + ((clamped - 0.3) / 0.2) * 0.08;
  if (clamped <= 1.5) return 0.22 + ((clamped - 0.5) / 1.0) * 0.26;
  if (clamped <= 3.0) return 0.48 + ((clamped - 1.5) / 1.5) * 0.28;
  return 0.76 + ((clamped - 3.0) / 1.0) * 0.24;
}

function drawPillLabel(ctx, text, x, y, bgColor, textColor, borderColor) {
  ctx.font = '700 8.5px "SF Mono", "JetBrains Mono", monospace';
  const tw = ctx.measureText(text).width;
  const padX = 6;
  const boxW = tw + padX * 2;
  const boxH = 16;
  const rx = x - boxW / 2;
  const ry = y - boxH / 2;

  ctx.beginPath();
  const r = 6;
  ctx.moveTo(rx + r, ry);
  ctx.lineTo(rx + boxW - r, ry);
  ctx.quadraticCurveTo(rx + boxW, ry, rx + boxW, ry + r);
  ctx.lineTo(rx + boxW, ry + boxH - r);
  ctx.quadraticCurveTo(rx + boxW, ry + boxH, rx + boxW - r, ry + boxH);
  ctx.lineTo(rx + r, ry + boxH);
  ctx.quadraticCurveTo(rx, ry + boxH, rx, ry + boxH - r);
  ctx.lineTo(rx, ry + r);
  ctx.quadraticCurveTo(rx, ry, rx + r, ry);
  ctx.closePath();

  ctx.fillStyle = bgColor;
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
  ctx.textBaseline = 'alphabetic';
}

export default function RadarCanvas({
  metricsRef,
  isRunning,
  alertLevel,
  carrierFreq,
  chirpBandLabel = '17.8–19.6k',
  modeLabel,
  theme = 'light',
}) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const sizeRef = useRef(276);
  const angleRef = useRef(-Math.PI / 2);
  const waveRadiusRef = useRef(0);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const s = Math.max(200, Math.floor(Math.min(rect.width, rect.height)));
      sizeRef.current = s;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      canvas.width = Math.round(s * dpr);
      canvas.height = Math.round(s * dpr);
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);

    const ctx = canvas.getContext('2d');
    const isDark = theme === 'dark';
    let rafId = null;

    const getSweepPalette = (level, dir, locked) => {
      if (!locked) return { main: '#8E8E93', rgb: '142, 142, 147' };
      if (level === 'critical') return { main: '#FF3B30', rgb: '255, 59, 48' };
      if (level === 'warning' || dir === 'approaching') return { main: '#FF9500', rgb: '255, 149, 0' };
      if (dir === 'receding') return { main: '#5856D6', rgb: '88, 86, 214' };
      return { main: '#007AFF', rgb: '0, 122, 255' };
    };

    const render = () => {
      const size = sizeRef.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const maxR = size / 2 - 16;
      const m = metricsRef.current || {};
      const locked = Boolean(m.signalLocked);

      const dynamicLevel =
        alertLevel === 'critical' || (m.rapidDopplerScore || 0) > 68
          ? 'critical'
          : alertLevel === 'warning' || (m.rapidDopplerScore || 0) > 30
          ? 'warning'
          : 'normal';

      const palette = getSweepPalette(dynamicLevel, m.motionDirection, !isRunning || locked);

      // Circular Polar PPI Backdrop
      const bgGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, maxR);
      if (isDark) {
        bgGrad.addColorStop(0, `rgba(${palette.rgb}, 0.14)`);
        bgGrad.addColorStop(0.7, 'rgba(28, 28, 30, 0.94)');
        bgGrad.addColorStop(1, 'rgba(10, 10, 12, 0.98)');
      } else {
        bgGrad.addColorStop(0, `rgba(${palette.rgb}, 0.08)`);
        bgGrad.addColorStop(0.68, 'rgba(242, 242, 247, 0.88)');
        bgGrad.addColorStop(1, 'rgba(255, 255, 255, 0.98)');
      }
      ctx.beginPath();
      ctx.arc(cx, cy, maxR, 0, Math.PI * 2);
      ctx.fillStyle = bgGrad;
      ctx.fill();

      // 4 Metric Range Rings (0.5m, 1.5m, 3.0m, 4.0m) — labels placed neatly along SE 135° diagonal to never clash with 0° targets!
      ctx.font = '600 8.5px "SF Mono", "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      for (const ring of RANGE_RINGS) {
        const r = maxR * ring.norm;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle =
          ring.norm === 1
            ? `rgba(${palette.rgb}, ${isDark ? 0.4 : 0.32})`
            : `rgba(${palette.rgb}, ${isDark ? 0.16 : 0.14})`;
        ctx.lineWidth = ring.norm === 1 ? 1.5 : 1;
        ctx.stroke();

        // Place ring range labels cleanly at bottom-right diagonal (45° below east)
        const lx = cx + Math.cos(Math.PI / 4) * (r - 8);
        const ly = cy + Math.sin(Math.PI / 4) * (r - 8);
        ctx.fillStyle = isDark ? 'rgba(235, 235, 245, 0.42)' : 'rgba(60, 60, 67, 0.48)';
        ctx.fillText(ring.label, lx, ly);
      }

      // Crosshairs & Cardinal Labels
      ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(0, 0, 0, 0.055)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - maxR, cy);
      ctx.lineTo(cx + maxR, cy);
      ctx.moveTo(cx, cy - maxR);
      ctx.lineTo(cx, cy + maxR);
      ctx.stroke();

      ctx.font = '700 8px "SF Mono", "JetBrains Mono", monospace';
      ctx.fillStyle = isDark ? 'rgba(255,255,255,0.4)' : 'rgba(60,60,67,0.5)';
      ctx.textAlign = 'left';
      ctx.fillText('-90°', cx - maxR + 4, cy - 4);
      ctx.textAlign = 'right';
      ctx.fillText('+90°', cx + maxR - 4, cy - 4);

      if (isRunning) {
        waveRadiusRef.current = (waveRadiusRef.current + 1.0) % maxR;
        const waveAlpha = (1 - waveRadiusRef.current / maxR) * (isDark ? 0.36 : 0.26);
        ctx.beginPath();
        ctx.arc(cx, cy, waveRadiusRef.current, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${palette.rgb}, ${waveAlpha.toFixed(3)})`;
        ctx.lineWidth = 1.3;
        ctx.stroke();

        const sweepSpeed = dynamicLevel === 'critical' ? 0.048 : 0.024;
        angleRef.current = (angleRef.current + sweepSpeed) % (Math.PI * 2);

        const trailSegs = 18;
        const trailArc = 0.95;
        for (let i = 0; i < trailSegs; i++) {
          const a0 = angleRef.current - (i / trailSegs) * trailArc;
          const a1 = angleRef.current - ((i + 1) / trailSegs) * trailArc;
          const alpha = (1 - i / trailSegs) * (isDark ? 0.2 : 0.13);
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, maxR, a1, a0);
          ctx.closePath();
          ctx.fillStyle = `rgba(${palette.rgb}, ${alpha.toFixed(3)})`;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(
          cx + Math.cos(angleRef.current) * maxR,
          cy + Math.sin(angleRef.current) * maxR
        );
        ctx.strokeStyle = palette.main;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        // Render Targets ONLY when signalLocked (SNR >= 12 dB) or genuine Stereo Sound Source
        const isTrueStereo = m.audioChannelMode === 'stereo';

        if (!isTrueStereo) {
          // MONO 360° CONCENTRIC RANGE RING (strictly 0.30–4.00 m, SNR >= 12 dB)
          if (locked && m.distanceMeters !== null && m.distanceMeters >= 0.3 && m.distanceMeters <= 4.0) {
            const rPx = metersToNormRadius(m.distanceMeters) * maxR;
            const ringRgb =
              dynamicLevel === 'critical'
                ? '255, 59, 48'
                : m.motionDirection === 'approaching'
                ? '255, 149, 0'
                : '0, 122, 255';

            ctx.beginPath();
            ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${ringRgb}, 0.85)`;
            ctx.lineWidth = 2.8;
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(cx, cy, rPx + 5, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${ringRgb}, 0.24)`;
            ctx.lineWidth = 5;
            ctx.stroke();

            const tag = `${m.distanceMeters.toFixed(2)} m${
              m.cfarActive && m.signedVelocityCmS !== null
                ? ` • ${m.signedVelocityCmS >= 0 ? '+' : ''}${Math.round(m.signedVelocityCmS)} cm/s`
                : ''
            }`;
            drawPillLabel(
              ctx,
              tag,
              cx,
              Math.max(26, cy - rPx - 12),
              isDark ? 'rgba(28,28,30,0.92)' : 'rgba(255,255,255,0.94)',
              isDark ? '#FFFFFF' : '#1C1C1E',
              `rgba(${ringRgb}, 0.55)`
            );
          }
        } else {
          // TRUE STEREO: Unified polarToCartesian for cone, exact center ray, blip, & anti-overlap pill labels!
          const tracks = (m.trackedTargets || []).filter(
            (t) => t.rangeMeters >= 0.3 && t.rangeMeters <= 4.0 && (t.kind === 'sound' || locked)
          );
          const placedLabelBoxes = [];

          for (const t of tracks) {
            const distPx = metersToNormRadius(t.rangeMeters) * maxR;
            const pt = polarToCartesian(cx, cy, t.angleDeg, distPx);
            const halfConeRad = ((t.uncertaintyDeg || 14) * Math.PI) / 180;

            const isMotion = t.kind === 'motion';
            const rgb =
              dynamicLevel === 'critical' && isMotion
                ? '255, 59, 48'
                : isMotion
                ? '0, 122, 255'
                : '255, 149, 0';
            const alpha = Math.max(0.28, t.fade || 1);

            // 1. Acoustic Beamforming Cone (same rad as pt.rad!)
            const coneGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, maxR);
            coneGrad.addColorStop(0, `rgba(${rgb}, ${(0.22 * alpha).toFixed(3)})`);
            coneGrad.addColorStop(0.75, `rgba(${rgb}, ${(0.07 * alpha).toFixed(3)})`);
            coneGrad.addColorStop(1, `rgba(${rgb}, 0.01)`);
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.arc(cx, cy, maxR, pt.rad - halfConeRad, pt.rad + halfConeRad);
            ctx.closePath();
            ctx.fillStyle = coneGrad;
            ctx.fill();

            // 2. Exact Center-to-Target Directional Ray (millimeter-aligned with blip!)
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(pt.x, pt.y);
            ctx.strokeStyle = `rgba(${rgb}, ${(0.45 * alpha).toFixed(2)})`;
            ctx.lineWidth = 1.4;
            ctx.setLineDash([4, 3]);
            ctx.stroke();
            ctx.setLineDash([]);

            // 3. Uncertainty Ring
            const uncertR = 9 + (1 - (t.confidence || 0) / 100) * 12;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, uncertR, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${rgb}, ${(0.55 * alpha).toFixed(3)})`;
            ctx.lineWidth = 1.2;
            ctx.stroke();

            // 4. Target Core Blip
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, isMotion ? 5.2 : 4.8, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(2)})`;
            ctx.fill();
            ctx.lineWidth = 1.6;
            ctx.strokeStyle = isDark ? '#000000' : '#FFFFFF';
            ctx.stroke();

            // 5. Smart Anti-Overlap Pill Label
            const dirStr =
              Math.abs(Math.round(t.angleDeg)) <= 4
                ? '0°'
                : t.angleDeg < 0
                ? `Sol ${Math.abs(Math.round(t.angleDeg))}°`
                : `Sağ ${Math.round(t.angleDeg)}°`;
            const label = isMotion
              ? `${t.id} • ${dirStr} • ${t.rangeMeters.toFixed(2)}m`
              : `${t.id} • ${dirStr} • ${Math.round(t.dbfs)} dBFS`;

            let lx = Math.max(66, Math.min(size - 66, pt.x));
            let ly = pt.y < 42 ? pt.y + 20 : pt.y - 18;

            // Avoid collision with any previously placed pill label
            for (const box of placedLabelBoxes) {
              if (Math.abs(lx - box.x) < 96 && Math.abs(ly - box.y) < 20) {
                ly = box.y + 22;
              }
            }
            ly = Math.max(24, Math.min(size - 24, ly));
            placedLabelBoxes.push({ x: lx, y: ly });

            drawPillLabel(
              ctx,
              label,
              lx,
              ly,
              isDark ? 'rgba(28,28,30,0.92)' : 'rgba(255,255,255,0.94)',
              isDark ? '#FFFFFF' : '#1C1C1E',
              `rgba(${rgb}, 0.6)`
            );
          }
        }
      }

      // Center Transducer Hub
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? '#1C1C1E' : '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = isRunning ? palette.main : isDark ? '#48484A' : '#C7C7CC';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, 3.4, 0, Math.PI * 2);
      ctx.fillStyle = isRunning ? palette.main : '#8E8E93';
      ctx.fill();

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [isRunning, alertLevel, metricsRef, theme]);

  return (
    <div
      ref={containerRef}
      className="relative flex items-center justify-center w-full max-w-[276px] aspect-square mx-auto select-none"
    >
      <canvas ref={canvasRef} className="w-full h-full block" />

      <div className="pointer-events-none absolute -top-1 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/95 dark:bg-[#1C1C1E]/95 border border-black/[0.06] dark:border-white/10 shadow-sm text-[10px] font-bold tabular-nums text-[#007AFF] whitespace-nowrap">
        <span
          className={`w-1.5 h-1.5 rounded-full ${
            isRunning ? 'bg-[#34C759] animate-pulse' : 'bg-slate-400'
          }`}
        />
        FDM {(carrierFreq / 1000).toFixed(2)} kHz + Chirp {chirpBandLabel}
      </div>

      <div className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-white/95 dark:bg-[#1C1C1E]/95 border border-black/[0.06] dark:border-white/10 shadow-sm text-[10px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
        {modeLabel}
      </div>
    </div>
  );
}
