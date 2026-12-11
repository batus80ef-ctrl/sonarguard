import React from 'react';
import {
  FlaskConical,
  X,
  Activity,
  ShieldAlert,
  Wind,
  Droplets,
} from 'lucide-react';

/**
 * Explicit QA Event Test Drawer (Apple HIG Sheet)
 */
export default function SimulatorDrawer({ open, onClose, onSimulate }) {
  if (!open) return null;

  const actions = [
    {
      id: 'fall',
      label: 'Düşme Alarmını Test Et',
      desc: '15 sn geri sayım + gerçek GPS konum + gerçek ses kanıtı kaydı',
      icon: Activity,
      color: '#FF3B30',
    },
    {
      id: 'breach',
      label: 'Oda İhlalini Test Et',
      desc: 'Caydırıcı siren veya sessiz siyah ekran + gerçek ses kanıtı kaydı',
      icon: ShieldAlert,
      color: '#FF9500',
    },
    {
      id: 'apnea',
      label: 'Solunum Duraklamasını Test Et',
      desc: 'Uyku modunda sesli/titreşimli solunum duraklaması uyarısı',
      icon: Wind,
      color: '#5856D6',
    },
    {
      id: 'ergonomic_break',
      label: '45 dk Ergonomi Molasını Test Et',
      desc: 'Akıllı Masa su & ergonomi mola uyarısını tetikler',
      icon: Droplets,
      color: '#34C759',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-t-3xl bg-white dark:bg-[#1C1C1E] border-t border-black/[0.08] dark:border-white/[0.1] p-4 pb-7 safe-bottom shadow-2xl">
        <div className="flex items-center justify-between mb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-2xl bg-[#007AFF]/12 text-[#007AFF]">
              <FlaskConical className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#1C1C1E] dark:text-white">
                Alarm & Akış Test Paneli
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Gerçek GPS ve ses kaydı akışını güvenle test edin
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-slate-500 active:scale-[0.98]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          {actions.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSimulate(item.id);
                  onClose();
                }}
                className="w-full text-left p-3.5 rounded-2xl bg-[#F2F2F7] dark:bg-white/[0.06] flex items-center gap-3 active:scale-[0.98] transition"
              >
                <div
                  className="p-2 rounded-xl shrink-0"
                  style={{ backgroundColor: `${item.color}1A`, color: item.color }}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-[#1C1C1E] dark:text-white">
                    {item.label}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {item.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
