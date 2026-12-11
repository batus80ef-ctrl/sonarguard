import React from 'react';
import { Radar, Sliders, ScrollText, Settings2 } from 'lucide-react';

const TABS = [
  { id: 'radar', label: 'Canlı Radar', icon: Radar },
  { id: 'modes', label: 'Modlar', icon: Sliders },
  { id: 'logs', label: 'Günlük', icon: ScrollText },
  { id: 'settings', label: 'Ayarlar', icon: Settings2 },
];

export default function BottomNav({ activeTab, onChange, unreadLogsCount }) {
  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 safe-bottom ios-glass-bar border-t">
      <div className="max-w-md mx-auto grid grid-cols-4 px-2 pt-1.5 pb-1">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChange(tab.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-2xl transition active:scale-[0.98] ${
                isActive
                  ? 'text-[#007AFF]'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <div className="relative">
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2.3 : 1.8} />
                {tab.id === 'logs' && unreadLogsCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#FF3B30] text-[10px] font-bold text-white tabular-nums flex items-center justify-center">
                    {unreadLogsCount > 9 ? '9+' : unreadLogsCount}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-semibold tracking-tight">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
