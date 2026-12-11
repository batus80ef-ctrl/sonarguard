import React, { useEffect, useState } from 'react';
import { Moon, ShieldAlert } from 'lucide-react';

/**
 * Pure #000000 OLED Night Shield (Burn-In-Safe Drifting Clock + "RADAR AKTİF" Indicator)
 */
export default function OledNightShield({
  active,
  onExit,
  modeLabel,
  isSilentBreachLogged,
  carrierFreq,
}) {
  const [timeStr, setTimeStr] = useState('');
  const [drift, setDrift] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!active) return;
    const updateClock = () => {
      setTimeStr(
        new Date().toLocaleTimeString('tr-TR', {
          hour: '2-digit',
          minute: '2-digit',
        })
      );
      // Gentle burn-in protection drift (±28px)
      setDrift({
        x: Math.round((Math.random() - 0.5) * 56),
        y: Math.round((Math.random() - 0.5) * 56),
      });
    };
    updateClock();
    const timer = setInterval(updateClock, 15000);
    return () => clearInterval(timer);
  }, [active]);

  if (!active) return null;

  return (
    <div
      onDoubleClick={onExit}
      className="fixed inset-0 z-[90] bg-black flex flex-col items-center justify-between py-14 px-6 select-none cursor-pointer overflow-hidden"
    >
      <div className="flex items-center gap-2 text-neutral-700 text-xs font-mono tabular-nums">
        <span
          className={`w-2 h-2 rounded-full ${
            isSilentBreachLogged ? 'bg-red-800 animate-pulse' : 'bg-emerald-900 animate-pulse'
          }`}
        />
        <span>RADAR AKTİF • FDM {(carrierFreq / 1000).toFixed(2)} kHz</span>
      </div>

      {/* Burn-in-safe slowly drifting minimal clock */}
      <div
        style={{ transform: `translate(${drift.x}px, ${drift.y}px)` }}
        className="flex flex-col items-center gap-2.5 text-center transition-transform duration-[4000ms] ease-in-out"
      >
        <Moon className="w-5 h-5 text-neutral-800" />
        <div className="text-5xl font-light tracking-widest tabular-nums text-neutral-800">
          {timeStr}
        </div>
        <div className="text-[11px] font-semibold tracking-widest uppercase text-neutral-800">
          RADAR AKTİF • {modeLabel}
        </div>
        {isSilentBreachLogged && (
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-red-900 font-mono">
            <ShieldAlert className="w-3.5 h-3.5" />
            Gizli olay ve ses kanıtı kaydedildi
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onExit}
        className="px-5 py-2.5 rounded-full border border-neutral-900 text-neutral-700 text-xs font-medium active:scale-[0.98] transition"
      >
        Ekranı Uyandırmak İçin Dokun
      </button>
    </div>
  );
}
