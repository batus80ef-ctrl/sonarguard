import React, { useEffect, useRef } from 'react';
import { Flame } from 'lucide-react';

/**
 * Live 60 FPS Doppler Waterfall Spectrogram (Heatmap)
 * Displays scrolling frequency history from f1 - 350 Hz to f1 + 350 Hz.
 * Left of center (-Δf) = Receding wings; Right of center (+Δf) = Approaching wings.
 */
function intensityToRgba(v, isDark) {
  const x = Math.max(0, Math.min(1, v));
  if (isDark) {
    // Deep space -> Apple Blue -> Cyan -> Amber -> Red
    if (x < 0.25) {
      const t = x / 0.25;
      return [Math.round(14 + t * 6), Math.round(16 + t * 48), Math.round(24 + t * 110)];
    }
    if (x < 0.55) {
      const t = (x - 0.25) / 0.3;
      return [Math.round(20 + t * 30), Math.round(64 + t * 120), Math.round(134 + t * 121)];
    }
    if (x < 0.82) {
      const t = (x - 0.55) / 0.27;
      return [Math.round(50 + t * 205), Math.round(184 - t * 35), Math.round(255 - t * 225)];
    }
    const t = (x - 0.82) / 0.18;
    return [255, Math.round(149 - t * 90), Math.round(30 + t * 18)];
  }

  // Light Mode Apple Health Heatmap: Crisp soft gray -> Sky Blue -> Apple Blue -> Orange -> Red
  if (x < 0.22) {
    const t = x / 0.22;
    return [Math.round(245 - t * 35), Math.round(246 - t * 18), Math.round(250 + t * 5)];
  }
  if (x < 0.52) {
    const t = (x - 0.22) / 0.3;
    return [Math.round(210 - t * 210), Math.round(228 - t * 106), 255];
  }
  if (x < 0.8) {
    const t = (x - 0.52) / 0.28;
    return [Math.round(t * 255), Math.round(122 + t * 27), Math.round(255 - t * 255)];
  }
  const t = (x - 0.8) / 0.2;
  return [255, Math.round(149 - t * 90), Math.round(t * 48)];
}

export default function WaterfallCanvas({
  metricsRef,
  isRunning,
  carrierFreq,
  signalQualityPct = 0,
  mtiCalibrated = false,
  theme = 'light',
}) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const bufferCanvasRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const isDark = theme === 'dark';

    // Offscreen 128 x 96 rolling heatmap buffer
    const bufW = 128;
    const bufH = 92;
    const buf = document.createElement('canvas');
    buf.width = bufW;
    buf.height = bufH;
    const bCtx = buf.getContext('2d', { willReadFrequently: false });
    bCtx.fillStyle = isDark ? '#0E1018' : '#F5F6FA';
    bCtx.fillRect(0, 0, bufW, bufH);
    bufferCanvasRef.current = buf;

    const rowImg = bCtx.createImageData(bufW, 1);

    const updateCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(120, Math.floor(rect.width));
      const h = Math.max(80, Math.floor(rect.height));
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };

    updateCanvasSize();
    const ro = new ResizeObserver(updateCanvasSize);
    ro.observe(container);

    const ctx = canvas.getContext('2d');
    let rafId = null;
    let frameSkip = 0;

    const render = () => {
      frameSkip++;
      // Scroll heatmap ~30 rows/sec for smooth legible time history (~3s vertical span)
      if (frameSkip % 2 === 0) {
        bCtx.drawImage(buf, 0, 0, bufW, bufH - 1, 0, 1, bufW, bufH - 1);

        const bins = metricsRef.current?.spectrum;
        const data = rowImg.data;
        for (let i = 0; i < bufW; i++) {
          const val = isRunning && bins ? bins[i] : 0.04;
          const [r, g, b] = intensityToRgba(val, isDark);
          const idx = i * 4;
          data[idx] = r;
          data[idx + 1] = g;
          data[idx + 2] = b;
          data[idx + 3] = 255;
        }
        bCtx.putImageData(rowImg, 0, 0);
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const plotH = h - 18;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(buf, 0, 0, bufW, bufH, 0, 0, w, plotH);

      // Center carrier dashed marker (f1)
      ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.35)' : 'rgba(0, 122, 255, 0.45)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w / 2, plotH);
      ctx.stroke();
      ctx.setLineDash([]);

      // Bottom frequency axis strip
      ctx.fillStyle = isDark ? '#141416' : '#F2F2F7';
      ctx.fillRect(0, plotH, w, 18);

      ctx.font = '600 9.5px "SF Mono", "JetBrains Mono", monospace';
      ctx.fillStyle = isDark ? '#8E8E93' : '#636366';
      ctx.textAlign = 'left';
      ctx.fillText('-350Hz (Uzak)', 6, h - 5);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#007AFF';
      ctx.fillText(`f₁ ${(carrierFreq / 1000).toFixed(2)}k`, w / 2, h - 5);

      ctx.textAlign = 'right';
      ctx.fillStyle = isDark ? '#8E8E93' : '#636366';
      ctx.fillText('(Yakın) +350Hz', w - 6, h - 5);

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [isRunning, carrierFreq, metricsRef, theme]);

  return (
    <div className="ios-card rounded-3xl p-3.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Flame className="w-3.5 h-3.5 text-[#FF9500]" />
          <h3 className="text-xs font-bold text-[#1C1C1E] dark:text-white">
            Canlı Doppler Şelale Spektrogramı
          </h3>
        </div>
        <span className="text-[10px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">
          {isRunning
            ? `${mtiCalibrated ? 'MTI Aktif • ' : ''}Kalite %${signalQualityPct}`
            : 'f₁ ± 350 Hz • Isı Haritası'}
        </span>
      </div>

      <div
        ref={containerRef}
        className="w-full h-[116px] rounded-2xl overflow-hidden border border-black/[0.06] dark:border-white/[0.08]"
      >
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>
    </div>
  );
}
