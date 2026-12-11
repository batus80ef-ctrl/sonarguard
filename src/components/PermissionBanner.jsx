import React from 'react';
import { MicOff, RefreshCw } from 'lucide-react';

export default function PermissionBanner({ errorCode, onRetryMic }) {
  if (!errorCode) return null;

  const isUnsupported = errorCode === 'UNSUPPORTED';

  return (
    <div className="ios-card rounded-2xl p-3.5 border-[#FF9500]/30 bg-[#FF9500]/[0.08] space-y-2.5">
      <div className="flex items-start gap-2.5">
        <div className="p-2 rounded-xl bg-[#FF9500]/15 text-[#FF9500] shrink-0">
          <MicOff className="w-4 h-4" />
        </div>
        <div className="text-xs leading-relaxed">
          <p className="font-bold text-[#1C1C1E] dark:text-white">
            {isUnsupported
              ? 'Tarayıcı Mikrofon API Desteklemiyor'
              : 'Gerçek Sensör Verisi İçin Mikrofon İzni Gerekli'}
          </p>
          <p className="text-slate-600 dark:text-slate-300 mt-0.5">
            SonarGuard V2 sahte veri üretmez. Gerçek ultrasonik Doppler analizi ve ses kanıtı
            kaydı için adres çubuğundan mikrofon iznini etkinleştirip tekrar deneyin.
          </p>
        </div>
      </div>

      {!isUnsupported && (
        <button
          type="button"
          onClick={onRetryMic}
          className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#007AFF] text-white text-xs font-semibold active:scale-[0.98] transition"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Mikrofon İznini Tekrar Dene
        </button>
      )}
    </div>
  );
}
