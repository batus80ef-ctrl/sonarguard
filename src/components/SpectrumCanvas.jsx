import React, { useEffect, useRef, useState } from 'react';
import { Wind } from 'lucide-react';

/**
 * Canlı Ultrasonik Solunum & Doppler Dalga Formu + FFT Spektrumu
 * Draws smooth Apple Health-style breathing phase/amplitude curve from real ±5–40 Hz Doppler sidebands.
 */
export default function SpectrumCanvas({
  metricsRef,
  isRunning,
  carrierFreq,
  breathingRpm,
  breathingAmplitudeMm = 0,
  breathingWarmupSec = 15,
  signalQualityPct = 0,
  theme = 'light',
}) {
  const [viewMode, setViewMode] = useState('breathing'); // 'breathing' | 'fft'
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let rafId = null;

    const isDark = theme === 'dark';

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      if (w <= 0 || h <= 0) {
        rafId = requestAnimationFrame(render);
        return;
      }
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const metrics = metricsRef.current;
      const rapidHigh = (metrics?.rapidDopplerScore || 0) > 50;

      if (viewMode === 'breathing') {
        // Subtle Apple Health horizontal guide lines
        ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.05)';
        ctx.lineWidth = 1;
        for (let i = 1; i <= 3; i++) {
          const y = (h / 4) * i;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }

        const wave = metrics?.waveform || new Float32Array(120);
        const baseline = h * 0.84;
        const strokeColor = !isRunning
          ? isDark
            ? '#48484A'
            : '#C7C7CC'
          : rapidHigh
          ? '#FF9500'
          : '#007AFF';

        // Smooth quadratic Bezier curve
        ctx.beginPath();
        for (let i = 0; i < wave.length; i++) {
          const x = (i / (wave.length - 1)) * w;
          const v = isRunning ? wave[i] : 0;
          const y = baseline - v * (h * 0.68);
          if (i === 0) {
            ctx.moveTo(x, y);
          } else {
            const prevX = ((i - 1) / (wave.length - 1)) * w;
            const prevV = isRunning ? wave[i - 1] : 0;
            const prevY = baseline - prevV * (h * 0.68);
            const midX = (prevX + x) / 2;
            const midY = (prevY + y) / 2;
            ctx.quadraticCurveTo(prevX, prevY, midX, midY);
          }
        }
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();

        // Soft Apple Blue / Green area fill
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(
          0,
          rapidHigh
            ? 'rgba(255, 149, 0, 0.22)'
            : isRunning
            ? 'rgba(0, 122, 255, 0.2)'
            : 'rgba(142, 142, 147, 0.05)'
        );
        grad.addColorStop(1, 'rgba(0, 122, 255, 0.0)');
        ctx.fillStyle = grad;
        ctx.fill();
      } else {
        // Real-time FFT Doppler Spectrum around f0 ±350 Hz
        const bins = metrics?.spectrum || new Float32Array(128);
        const padBottom = 18;
        const plotH = h - padBottom;
        const centerX = w / 2;
        const hzToX = (offsetHz) => centerX + (offsetHz / 350) * (w / 2);

        // Rapid Breach / Fall Band (±90 to ±350 Hz)
        ctx.fillStyle = 'rgba(255, 149, 0, 0.08)';
        ctx.fillRect(hzToX(-350), 0, hzToX(-90) - hzToX(-350), plotH);
        ctx.fillRect(hzToX(90), 0, hzToX(350) - hzToX(90), plotH);

        // Micro-Motion / Breathing Band (±5 to ±40 Hz)
        ctx.fillStyle = 'rgba(0, 122, 255, 0.1)';
        ctx.fillRect(hzToX(-40), 0, hzToX(-5) - hzToX(-40), plotH);
        ctx.fillRect(hzToX(5), 0, hzToX(40) - hzToX(5), plotH);

        ctx.strokeStyle = 'rgba(0, 122, 255, 0.35)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(centerX, 0);
        ctx.lineTo(centerX, plotH);
        ctx.stroke();
        ctx.setLineDash([]);

        const strokeColor = !isRunning
          ? isDark
            ? '#48484A'
            : '#C7C7CC'
          : rapidHigh
          ? '#FF3B30'
          : '#007AFF';

        ctx.beginPath();
        for (let i = 0; i < bins.length; i++) {
          const x = (i / (bins.length - 1)) * w;
          const val = isRunning ? bins[i] : 0;
          const y = plotH - Math.max(0.01, Math.min(0.98, val)) * (plotH - 6);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.lineTo(w, plotH);
        ctx.lineTo(0, plotH);
        ctx.closePath();
        const fillGrad = ctx.createLinearGradient(0, 0, 0, plotH);
        fillGrad.addColorStop(0, rapidHigh ? 'rgba(255, 59, 48, 0.3)' : 'rgba(0, 122, 255, 0.25)');
        fillGrad.addColorStop(1, 'rgba(0, 122, 255, 0.01)');
        ctx.fillStyle = fillGrad;
        ctx.fill();

        ctx.fillStyle = isDark ? '#8E8E93' : '#636366';
        ctx.font = '10px "SF Mono", "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText('-350Hz', 4, h - 4);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#007AFF';
        ctx.fillText(`f₀ ${(carrierFreq / 1000).toFixed(2)}k`, centerX, h - 4);
        ctx.textAlign = 'right';
        ctx.fillStyle = isDark ? '#8E8E93' : '#636366';
        ctx.fillText('+350Hz', w - 4, h - 4);
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isRunning, carrierFreq, metricsRef, theme, viewMode]);

  return (
    <div className="ios-card rounded-3xl p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Wind className="w-3.5 h-3.5 text-[#007AFF] shrink-0" />
            <h3 className="text-xs font-bold text-[#1C1C1E] dark:text-white truncate">
              {viewMode === 'breathing'
                ? 'Ultrasonik Solunum & Doppler Dalgası'
                : 'Gerçek Zamanlı FFT Spektrumu'}
            </h3>
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
            {viewMode === 'breathing'
              ? !isRunning
                ? '0.12–0.50 Hz Kompleks Baseband I/Q Faz Demodülasyonu'
                : breathingRpm !== null
                ? `Solunum: ${breathingRpm} nefes/dk • Genlik: ${breathingAmplitudeMm.toFixed(1)} mm • Güven %${signalQualityPct}`
                : `I/Q İzleniyor (${breathingWarmupSec} sn) • Genlik: ${breathingAmplitudeMm.toFixed(1)} mm`
              : '±5–40Hz Solunum (Mavi) • ±90–350Hz Hızlı Kayma (Turuncu)'}
          </p>
        </div>

        <div className="flex p-0.5 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] text-[10px] font-semibold shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('breathing')}
            className={`px-2.5 py-1 rounded-lg transition active:scale-[0.98] ${
              viewMode === 'breathing'
                ? 'bg-white dark:bg-[#2C2C2E] text-[#007AFF] shadow-sm'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Solunum
          </button>
          <button
            type="button"
            onClick={() => setViewMode('fft')}
            className={`px-2.5 py-1 rounded-lg transition active:scale-[0.98] ${
              viewMode === 'fft'
                ? 'bg-white dark:bg-[#2C2C2E] text-[#007AFF] shadow-sm'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            FFT
          </button>
        </div>
      </div>

      <div className="w-full h-[112px] rounded-2xl overflow-hidden bg-[#F9F9FB] dark:bg-[#121214] border border-black/[0.05] dark:border-white/[0.06]">
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>
    </div>
  );
}
