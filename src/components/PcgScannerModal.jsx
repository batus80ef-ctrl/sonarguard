import React, { useEffect, useRef, useState } from 'react';
import { Heart, X, Play, RotateCcw, CheckCircle2, AlertCircle } from 'lucide-react';
import { PcgEngine } from '../engine/PcgEngine.js';

const SCAN_SECONDS = 20;

/**
 * 20-Second Acoustic Heart & Pulse Scanner Modal (PCG — 25–105 Hz Autocorrelation + SQI >= 65% Gate)
 */
export default function PcgScannerModal({ open, onClose, onSaveResult, theme = 'light' }) {
  const [phase, setPhase] = useState('ready'); // ready | scanning | done | error
  const [secondsLeft, setSecondsLeft] = useState(SCAN_SECONDS);
  const [liveBpm, setLiveBpm] = useState(null);
  const [liveRegularity, setLiveRegularity] = useState(null);
  const [liveSqi, setLiveSqi] = useState(0);
  const [beatFlash, setBeatFlash] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [finalResult, setFinalResult] = useState(null);

  const engineRef = useRef(null);
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!open) {
      engineRef.current?.stop();
      engineRef.current = null;
      setPhase('ready');
      setSecondsLeft(SCAN_SECONDS);
      setLiveBpm(null);
      setLiveRegularity(null);
      setLiveSqi(0);
      setFinalResult(null);
      setErrorMsg('');
    }
  }, [open]);

  // 60 FPS Phonocardiogram Waveform Loop
  useEffect(() => {
    if (!open || phase !== 'scanning') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const isDark = theme === 'dark';
    let rafId = null;
    let lastUi = 0;

    const render = (now) => {
      const frame = engineRef.current?.sampleFrame();
      if (frame && now - lastUi > 140) {
        lastUi = now;
        setLiveBpm(frame.bpm);
        setLiveRegularity(frame.regularityPct);
        setLiveSqi(frame.sqi);
        setBeatFlash(frame.beatDetected);
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      if (w > 0 && h > 0) {
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
        }
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, w, h);

        ctx.strokeStyle = isDark ? 'rgba(255, 59, 48, 0.1)' : 'rgba(255, 59, 48, 0.09)';
        ctx.lineWidth = 1;
        for (let x = 0; x < w; x += 18) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(0, h / 2);
        ctx.lineTo(w, h / 2);
        ctx.stroke();

        const trace = frame?.trace || new Float32Array(180);
        ctx.beginPath();
        for (let i = 0; i < trace.length; i++) {
          const x = (i / (trace.length - 1)) * w;
          const y = h / 2 - trace[i] * (h * 0.44);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = '#FF3B30';
        ctx.lineWidth = 2;
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.restore();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [open, phase, theme]);

  // 20-Second Countdown Timer
  useEffect(() => {
    if (phase !== 'scanning') return;
    const t = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(t);
          const summary = engineRef.current?.getSummary() || {
            bpm: null,
            regularityPct: null,
            sqi: 0,
          };
          engineRef.current?.stop();
          const record = {
            id: `pcg-${Date.now()}`,
            timestamp: new Date().toISOString(),
            timeLabel: new Date().toLocaleTimeString('tr-TR', {
              hour: '2-digit',
              minute: '2-digit',
            }),
            bpm: summary.bpm,
            regularityPct: summary.regularityPct,
            sqi: summary.sqi,
          };
          setFinalResult(record);
          setPhase('done');
          if (summary.bpm !== null && summary.sqi >= 65) {
            onSaveResult?.(record);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [phase, onSaveResult]);

  const handleStartScan = async () => {
    setErrorMsg('');
    setSecondsLeft(SCAN_SECONDS);
    setLiveBpm(null);
    setLiveRegularity(null);
    setLiveSqi(0);

    const engine = new PcgEngine();
    engineRef.current = engine;
    const res = await engine.start();
    if (!res.ok) {
      setErrorMsg('Mikrofon izni alınamadı. Göğüs üstü PCG ölçümü için mikrofon izni gereklidir.');
      setPhase('error');
      return;
    }
    setPhase('scanning');
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[85] bg-black/45 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#F2F2F7] dark:bg-[#1C1C1E] p-5 pb-8 safe-bottom shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div
              className={`p-2.5 rounded-2xl bg-[#FF3B30]/15 text-[#FF3B30] transition-transform ${
                beatFlash ? 'scale-125' : 'scale-100'
              }`}
            >
              <Heart className="w-5 h-5 fill-current" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#1C1C1E] dark:text-white">
                20 Sn Akustik Kalp & Nabız (PCG)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                25–105 Hz Otokorelasyon • SQI ≥ %65 Doğrulamalı
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              engineRef.current?.stop();
              onClose();
            }}
            className="p-2 rounded-full bg-black/[0.06] dark:bg-white/[0.1] text-slate-500 active:scale-[0.98]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {phase === 'ready' && (
          <div className="ios-card rounded-2xl p-4 space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <p className="font-bold text-[#1C1C1E] dark:text-white">Nasıl Ölçülür?</p>
            <p>
              Tarama sırasında ultrasonik verici kapatılır. Telefonun alt mikrofonunu{' '}
              <strong>20 saniye boyunca sol göğsünüze doğrudan bastırın</strong> ve nefesinizi
              sakin tutun.
            </p>
            <p className="text-[11px] text-slate-400">
              Otokorelasyon Sinyal Kalitesi Endeksi (SQI) %65 altındaysa sahte BPM gösterilmez.
            </p>
          </div>
        )}

        {phase === 'scanning' && (
          <div className="space-y-3">
            <div className="ios-card rounded-2xl p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#FF3B30]">
                  Fonokardiyogram • SQI %{liveSqi}
                </span>
                <span className="font-bold tabular-nums text-[#1C1C1E] dark:text-white">
                  {secondsLeft} sn kaldı
                </span>
              </div>
              <div className="w-full h-28 rounded-xl overflow-hidden bg-[#F9F9FB] dark:bg-[#121214] border border-black/[0.05] dark:border-white/[0.06]">
                <canvas ref={canvasRef} className="w-full h-full block" />
              </div>
              <div className="w-full h-1.5 rounded-full bg-black/[0.07] dark:bg-white/[0.1] overflow-hidden">
                <div
                  style={{ width: `${((SCAN_SECONDS - secondsLeft) / SCAN_SECONDS) * 100}%` }}
                  className="h-full bg-[#FF3B30] transition-all duration-500"
                />
              </div>
            </div>

            {liveSqi < 65 ? (
              <div className="ios-card rounded-2xl p-3 border-[#FF9500]/30 bg-[#FF9500]/[0.08] text-xs text-[#1C1C1E] dark:text-amber-100 font-medium text-center">
                Sinyal Zayıf (SQI %{liveSqi}) — Telefonun alt mikrofonunu sol göğsünüze doğrudan
                bastırın
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <div className="ios-card rounded-2xl p-3 text-center">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    Doğrulanmış Nabız
                  </div>
                  <div className="text-2xl font-extrabold tabular-nums text-[#FF3B30] mt-0.5">
                    {liveBpm !== null ? `${liveBpm} BPM` : '—'}
                  </div>
                  <div className="text-[10px] text-[#34C759] font-semibold tabular-nums">
                    SQI %{liveSqi}
                  </div>
                </div>
                <div className="ios-card rounded-2xl p-3 text-center">
                  <div className="text-[10px] font-semibold uppercase text-slate-500">
                    Ritim Düzenliliği
                  </div>
                  <div className="text-2xl font-extrabold tabular-nums text-[#34C759] mt-0.5">
                    {liveRegularity !== null ? `%${liveRegularity}` : '—'}
                  </div>
                  <div className="text-[10px] text-slate-400">Otokorelasyon</div>
                </div>
              </div>
            )}
          </div>
        )}

        {phase === 'done' && finalResult && (
          <div className="ios-card rounded-2xl p-4 text-center space-y-3">
            {finalResult.bpm !== null && finalResult.sqi >= 65 ? (
              <>
                <CheckCircle2 className="w-9 h-9 text-[#34C759] mx-auto" />
                <div className="text-sm font-bold text-[#1C1C1E] dark:text-white">
                  Akustik Nabız Ölçümü Onaylandı (SQI %{finalResult.sqi})
                </div>
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div className="rounded-2xl bg-[#F2F2F7] dark:bg-white/[0.06] p-3">
                    <div className="text-[10px] font-semibold text-slate-500 uppercase">Nabız</div>
                    <div className="text-2xl font-extrabold tabular-nums text-[#FF3B30]">
                      {finalResult.bpm} BPM
                    </div>
                  </div>
                  <div className="rounded-2xl bg-[#F2F2F7] dark:bg-white/[0.06] p-3">
                    <div className="text-[10px] font-semibold text-slate-500 uppercase">
                      Ritim Düzenliliği
                    </div>
                    <div className="text-2xl font-extrabold tabular-nums text-[#34C759]">
                      %{finalResult.regularityPct}
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  Sonuç Sağlık & Güvenlik Raporuna kaydedildi. (Tıbbi tanı yerine geçmez.)
                </p>
              </>
            ) : (
              <>
                <AlertCircle className="w-9 h-9 text-[#FF9500] mx-auto" />
                <div className="text-sm font-bold text-[#1C1C1E] dark:text-white">
                  Sinyal Zayıf (SQI %{finalResult.sqi})
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Telefonun alt mikrofonunu sol göğsünüze doğrudan bastırın ve sessiz ortamda tekrar
                  deneyin. SQI %65 altındayken sahte nabız üretilmez.
                </p>
              </>
            )}
          </div>
        )}

        {phase === 'error' && (
          <div className="ios-card rounded-2xl p-4 text-center space-y-2">
            <AlertCircle className="w-8 h-8 text-[#FF3B30] mx-auto" />
            <p className="text-xs text-slate-600 dark:text-slate-300">{errorMsg}</p>
          </div>
        )}

        {phase !== 'scanning' ? (
          <button
            type="button"
            onClick={handleStartScan}
            className="w-full py-3.5 rounded-2xl bg-[#FF3B30] text-white font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition"
          >
            {phase === 'done' || phase === 'error' ? (
              <>
                <RotateCcw className="w-4 h-4" />
                Tekrar Ölç (20 sn)
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                20 Saniyelik Taramayı Başlat
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              engineRef.current?.stop();
              setPhase('ready');
            }}
            className="w-full py-3 rounded-2xl bg-black/[0.06] dark:bg-white/[0.1] text-[#1C1C1E] dark:text-white font-bold text-xs active:scale-[0.98] transition"
          >
            Taramayı İptal Et
          </button>
        )}
      </div>
    </div>
  );
}
