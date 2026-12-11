import React from 'react';
import { X, Printer, Heart, Wind, ShieldAlert, FileText } from 'lucide-react';

/**
 * Apple Health-Style Printable Health & Safety Summary Report (PDF via window.print())
 */
export default function HealthReportSheet({
  open,
  onClose,
  logs,
  pcgHistory,
  sleepSeries,
  calibrationProfile,
  sessionStats,
}) {
  if (!open) return null;

  const validBreathing = (sleepSeries || [])
    .map((p) => p.breathingRate)
    .filter((v) => typeof v === 'number' && v > 0);
  const avgBreathing =
    validBreathing.length > 0
      ? Math.round(validBreathing.reduce((a, b) => a + b, 0) / validBreathing.length)
      : null;

  const validPcg = (pcgHistory || []).filter((p) => typeof p.bpm === 'number');
  const avgBpm =
    validPcg.length > 0
      ? Math.round(validPcg.reduce((a, b) => a + b.bpm, 0) / validPcg.length)
      : null;

  const reportDate = new Date().toLocaleString('tr-TR', {
    dateStyle: 'long',
    timeStyle: 'short',
  });

  return (
    <div className="fixed inset-0 z-[90] bg-black/45 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 print:static print:bg-white print:p-0">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white text-[#1C1C1E] p-5 pb-8 shadow-2xl space-y-4 print:max-h-none print:shadow-none print:rounded-none print:p-6">
        {/* Top Action Bar (Hidden on print) */}
        <div className="flex items-center justify-between print:hidden">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#007AFF]" />
            <h3 className="text-sm font-bold">Sağlık & Güvenlik Raporu</h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-2 rounded-xl bg-[#007AFF] text-white text-xs font-bold flex items-center gap-1.5 active:scale-[0.98]"
            >
              <Printer className="w-3.5 h-3.5" />
              Yazdır / PDF Kaydet
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full bg-black/[0.06] text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Body */}
        <div className="space-y-4 border-t border-black/10 pt-3 print:border-t-0 print:pt-0">
          <div className="flex items-start justify-between border-b border-black/10 pb-3">
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-black">
                SonarGuard — Sağlık & Güvenlik Özeti
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Cihaz İçi Akustik Uzamsal Radar & Biyometrik Ölçüm Raporu
              </p>
            </div>
            <div className="text-right text-[11px] text-slate-500 tabular-nums">{reportDate}</div>
          </div>

          {/* Summary KPI Grid */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl bg-[#F2F2F7] p-3">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-slate-500">
                <Heart className="w-3 h-3 text-[#FF3B30]" />
                Ort. Nabız (PCG)
              </div>
              <div className="text-lg font-extrabold tabular-nums text-[#FF3B30] mt-1">
                {avgBpm !== null ? `${avgBpm} BPM` : '—'}
              </div>
              <div className="text-[10px] text-slate-500">{validPcg.length} ölçüm</div>
            </div>

            <div className="rounded-2xl bg-[#F2F2F7] p-3">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-slate-500">
                <Wind className="w-3 h-3 text-[#007AFF]" />
                Ort. Solunum
              </div>
              <div className="text-lg font-extrabold tabular-nums text-[#007AFF] mt-1">
                {avgBreathing !== null ? `${avgBreathing} /dk` : '—'}
              </div>
              <div className="text-[10px] text-slate-500">{validBreathing.length} örnek</div>
            </div>

            <div className="rounded-2xl bg-[#F2F2F7] p-3">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-slate-500">
                <ShieldAlert className="w-3 h-3 text-[#FF9500]" />
                Kayıtlı Olaylar
              </div>
              <div className="text-lg font-extrabold tabular-nums text-[#1C1C1E] mt-1">
                {logs.length}
              </div>
              <div className="text-[10px] text-slate-500">
                Koruma: {Math.floor((sessionStats?.protectionSeconds || 0) / 60)} dk
              </div>
            </div>
          </div>

          {/* PCG Measurements Table */}
          <div className="space-y-1.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Akustik Kalp & Nabız (PCG) Geçmişi
            </h4>
            {validPcg.length === 0 ? (
              <p className="text-xs text-slate-400">Henüz PCG ölçümü kaydedilmedi.</p>
            ) : (
              <div className="rounded-2xl border border-black/10 divide-y divide-black/[0.06] text-xs">
                {validPcg.slice(0, 8).map((p) => (
                  <div key={p.id} className="px-3 py-2 flex items-center justify-between tabular-nums">
                    <span className="text-slate-600">{p.timeLabel}</span>
                    <span className="font-bold text-[#FF3B30]">{p.bpm} BPM</span>
                    <span className="text-[#34C759] font-semibold">
                      Ritim Düzenliliği: %{p.regularityPct}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Event Logs Table */}
          <div className="space-y-1.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Güvenlik & Düşme Olay Günlüğü
            </h4>
            {logs.length === 0 ? (
              <p className="text-xs text-slate-400">Kayıtlı güvenlik olayı bulunmuyor.</p>
            ) : (
              <div className="rounded-2xl border border-black/10 divide-y divide-black/[0.06] text-xs">
                {logs.slice(0, 15).map((item) => (
                  <div key={item.id} className="px-3 py-2 space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold">{item.title}</span>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {item.timeFormatted}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {item.modeLabel} • Doppler %{Math.round(item.dopplerScore || 0)} • Darbe %
                      {Math.round(item.impactScore || 0)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Calibration & Disclaimer */}
          <div className="pt-2 border-t border-black/10 text-[10px] text-slate-500 flex items-center justify-between">
            <span>
              Kalibrasyon:{' '}
              {calibrationProfile
                ? `${(calibrationProfile.optimalFreq / 1000).toFixed(2)} kHz (Taban ${calibrationProfile.noiseFloor} dBFS)`
                : 'Varsayılan 19.20 kHz'}
            </span>
            <span>Tıbbi tanı cihazı değildir.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
