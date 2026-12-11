import React from 'react';
import {
  Volume2,
  EyeOff,
  Play,
  Pause,
  RotateCcw,
  Droplets,
  Activity,
  CheckCircle2,
  Trash2,
  Flashlight,
} from 'lucide-react';
import { RADAR_MODES } from '../constants/modes.js';

function formatTimer(totalSec) {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function RealTimeSeriesChart({ points, emptyText, accentColor }) {
  if (!points || points.length === 0) {
    return (
      <div className="h-24 rounded-2xl bg-[#F2F2F7] dark:bg-[#121214] border border-black/[0.05] dark:border-white/[0.06] flex flex-col items-center justify-center text-center px-4">
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          {emptyText}
        </span>
      </div>
    );
  }

  const slice = points.slice(-30);
  return (
    <div className="space-y-1.5">
      <div className="h-24 rounded-2xl bg-[#F2F2F7] dark:bg-[#121214] border border-black/[0.05] dark:border-white/[0.06] p-2.5 flex items-end gap-1 overflow-hidden">
        {slice.map((pt, idx) => {
          const heightPct = Math.max(8, Math.min(100, pt.motion || 0));
          const barColor = pt.pauseDetected
            ? '#FF3B30'
            : pt.motion > 48
            ? '#FF9500'
            : accentColor;
          return (
            <div
              key={`${pt.timestamp || idx}-${idx}`}
              title={`${pt.timeLabel} — Hareket: %${Math.round(pt.motion || 0)}${
                pt.breathingRate !== null && pt.breathingRate !== undefined
                  ? `, Solunum: ${pt.breathingRate} nefes/dk`
                  : ''
              }`}
              className="flex-1 flex flex-col items-center justify-end h-full"
            >
              <div
                style={{ height: `${heightPct}%`, backgroundColor: barColor }}
                className="w-full rounded-t-md transition-all"
              />
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 tabular-nums px-0.5">
        <span>{slice[0]?.timeLabel || '--:--'}</span>
        <span>{slice.length} gerçek ölçüm (5 sn aralık • IndexedDB)</span>
        <span>{slice[slice.length - 1]?.timeLabel || '--:--'}</span>
      </div>
    </div>
  );
}

export default function ModeSelectorView({
  activeMode,
  onSelectMode,
  settings,
  onUpdateSettings,
  sleepSeries,
  deskSeries,
  onClearSeries,
  deskState,
  onResetDesk,
  onDismissErgonomicBreak,
  liveMetrics,
  motionSensor,
  onEnableOledShield,
}) {
  const handleSensitivityChange = (modeId, val) => {
    onUpdateSettings({
      ...settings,
      sensitivities: {
        ...settings.sensitivities,
        [modeId]: Number(val),
      },
    });
  };

  return (
    <div className="space-y-3.5 pb-4">
      <div className="px-0.5">
        <h2 className="text-lg font-bold tracking-tight text-[#1C1C1E] dark:text-white">
          Çalışma Modları
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Her modun hassasiyeti bağımsızdır; tüm grafikler %100 gerçek ölçümlerden oluşur.
        </p>
      </div>

      <div className="space-y-3">
        {RADAR_MODES.map((mode) => {
          const Icon = mode.icon;
          const isSelected = activeMode === mode.id;
          const sensitivity = settings.sensitivities?.[mode.id] ?? 70;

          return (
            <div
              key={mode.id}
              onClick={() => onSelectMode(mode.id)}
              className={`ios-card rounded-3xl p-4 transition cursor-pointer active:scale-[0.99] ${
                isSelected ? 'ring-2 ring-[#007AFF]' : ''
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className="p-2.5 rounded-2xl shrink-0"
                  style={{
                    backgroundColor: `${mode.colorHex}18`,
                    color: mode.colorHex,
                  }}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#1C1C1E] dark:text-white truncate">
                      {mode.name}
                    </h3>
                    {isSelected && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#007AFF]/12 text-[#007AFF] text-[10px] font-bold shrink-0">
                        <CheckCircle2 className="w-3 h-3" /> Aktif
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {mode.subtitle}
                  </p>
                  <span className="inline-block mt-1.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 bg-[#F2F2F7] dark:bg-white/[0.06] px-2 py-0.5 rounded-lg">
                    {mode.bandLabel}
                  </span>
                </div>
              </div>

              {/* Independent Per-Mode Sensitivity Slider */}
              <div
                className="mt-3.5 pt-3 border-t border-black/[0.06] dark:border-white/[0.08]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between text-[11px] mb-1.5">
                  <span className="text-slate-500 dark:text-slate-400 font-medium">
                    Mod Hassasiyeti
                  </span>
                  <span className="font-bold tabular-nums text-[#007AFF]">%{sensitivity}</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={100}
                  value={sensitivity}
                  onChange={(e) => handleSensitivityChange(mode.id, e.target.value)}
                  className="w-full"
                />
              </div>

              {/* Fall Mode: Real Accelerometer Fusion Readout */}
              {mode.id === 'fall' && isSelected && (
                <div
                  className="mt-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.08]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between rounded-2xl bg-[#F2F2F7] dark:bg-white/[0.05] px-3 py-2.5 text-xs">
                    <span className="text-slate-600 dark:text-slate-300 font-medium">
                      İvmeölçer Füzyonu (3 Eksen)
                    </span>
                    {motionSensor.active && motionSensor.gForce !== null ? (
                      <span className="font-bold tabular-nums text-[#34C759]">
                        {motionSensor.gForce.toFixed(2)} g (Pik: {(motionSensor.peakG || 0).toFixed(2)} g)
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Mobil sensör bekleniyor
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Room Shield Mode Controls */}
              {mode.id === 'shield' && isSelected && (
                <div
                  className="mt-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    İhlal Tepki Davranışı (Her iki seçenekte gerçek ses kanıtı kaydedilir)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, shieldSilentMode: false })}
                      className={`flex items-center justify-center gap-1.5 py-2.5 px-2.5 rounded-2xl border text-xs font-semibold transition active:scale-[0.98] ${
                        !settings.shieldSilentMode
                          ? 'bg-[#FF3B30]/12 border-[#FF3B30]/40 text-[#FF3B30]'
                          : 'bg-[#F2F2F7] dark:bg-white/[0.05] border-transparent text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      Caydırıcı Siren
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, shieldSilentMode: true })}
                      className={`flex items-center justify-center gap-1.5 py-2.5 px-2.5 rounded-2xl border text-xs font-semibold transition active:scale-[0.98] ${
                        settings.shieldSilentMode
                          ? 'bg-[#007AFF]/12 border-[#007AFF]/40 text-[#007AFF]'
                          : 'bg-[#F2F2F7] dark:bg-white/[0.05] border-transparent text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      Sessiz Siyah Ekran
                    </button>
                  </div>
                  {/* Camera Flashlight Strobe Toggle */}
                  {!settings.shieldSilentMode && (
                    <div className="flex items-center justify-between rounded-2xl bg-[#F2F2F7] dark:bg-white/[0.05] px-3 py-2">
                      <div className="flex items-center gap-2 text-xs">
                        <Flashlight className="w-3.5 h-3.5 text-[#FF9500]" />
                        <span className="font-medium text-[#1C1C1E] dark:text-white">
                          Kamera Flaşı Çakar (Strobe)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            ...settings,
                            shieldTorchStrobe: !settings.shieldTorchStrobe,
                          })
                        }
                        className={`w-10 h-6 rounded-full transition-colors p-0.5 ${
                          settings.shieldTorchStrobe ? 'bg-[#34C759]' : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                            settings.shieldTorchStrobe ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  )}
                  {settings.shieldSilentMode && (
                    <button
                      type="button"
                      onClick={onEnableOledShield}
                      className="w-full py-2.5 rounded-2xl bg-[#1C1C1E] text-white text-xs font-semibold active:scale-[0.98] transition"
                    >
                      OLED Gece Kalkanını Şimdi Etkinleştir
                    </button>
                  )}
                </div>
              )}

              {/* Sleep Mode: Real 5-Second IndexedDB Time-Series Chart */}
              {mode.id === 'sleep' && isSelected && (
                <div
                  className="mt-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-[#1C1C1E] dark:text-white font-semibold">
                      <Activity className="w-3.5 h-3.5 text-[#5856D6]" />
                      Gerçek Solunum & Hareket Zaman Çizelgesi
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-bold tabular-nums text-[#5856D6]">
                        {liveMetrics.breathingRpm !== null
                          ? `${liveMetrics.breathingRpm} nefes/dk`
                          : '—'}
                      </span>
                      {sleepSeries.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onClearSeries('sleep')}
                          className="p-1 text-slate-400 hover:text-[#FF3B30]"
                          title="Uyku grafiğini temizle"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <RealTimeSeriesChart
                    points={sleepSeries}
                    accentColor="#5856D6"
                    emptyText="Henüz gerçek ölçüm yok. Radarı başlattığınızda her 5 saniyede bir gerçek Doppler/hareket verisi IndexedDB'ye kaydedilir."
                  />
                </div>
              )}

              {/* Smart Desk Mode: Real Presence + Real IndexedDB Time-Series */}
              {mode.id === 'desk' && isSelected && (
                <div
                  className="mt-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between bg-[#F2F2F7] dark:bg-white/[0.05] rounded-2xl p-3">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Otomatik Pomodoro / Odaklanma
                      </div>
                      <div className="text-2xl font-bold tabular-nums text-[#1C1C1E] dark:text-white mt-0.5">
                        {formatTimer(deskState.focusSeconds)}
                      </div>
                      <div className="text-[11px] font-medium mt-0.5 flex items-center gap-1.5">
                        {deskState.isPresent ? (
                          <span className="text-[#34C759] flex items-center gap-1">
                            <Play className="w-3 h-3 fill-current" /> Masa başında — Sayılıyor
                          </span>
                        ) : (
                          <span className="text-[#FF9500] flex items-center gap-1">
                            <Pause className="w-3 h-3" /> Masadan ayrıldı — Duraklatıldı
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onResetDesk}
                      className="p-2.5 rounded-2xl bg-white dark:bg-[#2C2C2E] text-slate-600 dark:text-slate-300 shadow-sm active:scale-[0.98] transition"
                      title="Sayacı Sıfırla"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  </div>

                  {deskState.ergonomicBreakDue ? (
                    <div className="p-3 rounded-2xl bg-[#FF9500]/12 border border-[#FF9500]/30 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs text-[#1C1C1E] dark:text-amber-100">
                        <Droplets className="w-4 h-4 text-[#FF9500] shrink-0" />
                        <span>
                          <strong>45 dk hareketsizlik!</strong> Kısa bir su & ergonomi molası verin.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={onDismissErgonomicBreak}
                        className="px-3 py-1.5 rounded-xl bg-[#FF9500] text-white text-[11px] font-bold shrink-0 active:scale-[0.98]"
                      >
                        Tamam
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-1">
                      <span>Hareketsiz oturma süresi:</span>
                      <span className="font-bold tabular-nums text-[#34C759]">
                        {Math.floor(deskState.sedentarySeconds / 60)} / {settings.deskBreakMinutes} dk
                      </span>
                    </div>
                  )}

                  <RealTimeSeriesChart
                    points={deskSeries}
                    accentColor="#34C759"
                    emptyText="Masa başı aktivite grafiği, radar çalışırken her 5 saniyede bir gerçek hareket verisiyle dolar."
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
