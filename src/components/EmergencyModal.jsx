import React from 'react';
import {
  ShieldAlert,
  VolumeX,
  CheckCircle,
  AlertTriangle,
  MessageCircle,
  Send,
  Share2,
  MapPin,
  Mic,
} from 'lucide-react';
import { buildSmsUrl, buildWhatsAppUrl } from '../utils/storage.js';

/**
 * Full-Screen Urgent Modal — State-Isolated DSP:
 *  - Hands-Free 2-Clap / Strong Sound Pulse Cancel (uses existing SonarEngine mic stream — ZERO mic conflict!)
 *  - Real GPS Maps Link + One-Tap WhatsApp, SMS & System Share
 */
export default function EmergencyModal({
  emergencyState,
  clapCount = 0,
  onCancelCountdown,
  onDisarmAlarm,
  primaryContact,
}) {
  if (!emergencyState) return null;

  const isCountdown = emergencyState.phase === 'countdown';
  const isDispatched = emergencyState.phase === 'dispatched';
  const isSiren = emergencyState.phase === 'siren';

  const msg = emergencyState.messagePreview || '';
  const waUrl = buildWhatsAppUrl(primaryContact?.phone, msg);
  const smsUrl = buildSmsUrl(primaryContact?.phone, msg);
  const loc = emergencyState.location;

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'SonarGuard ACİL DURUM', text: msg });
      } catch {
        // Cancelled
      }
    }
  };

  return (
    <div className="fixed inset-0 z-[80] bg-white/95 dark:bg-black/95 backdrop-blur-2xl flex flex-col items-center justify-between p-6 safe-top safe-bottom">
      <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#FF3B30]/15 text-[#FF3B30] text-xs font-bold animate-pulse">
        <AlertTriangle className="w-4 h-4" />
        {isCountdown && 'DÜŞME + 5 SN HAREKETSİZLİK DOĞRULANDI'}
        {isDispatched && 'ACİL DURUM ALARMI AKTİF'}
        {isSiren && 'ODA KALKANI — İZİNSİZ GİRİŞ ALARMI'}
      </div>

      <div className="w-full max-w-sm flex flex-col items-center text-center space-y-4">
        {isCountdown && (
          <>
            <div className="relative w-40 h-40 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border-4 border-[#FF3B30]/25 animate-ping" />
              <div className="relative w-36 h-36 rounded-full bg-[#FF3B30]/10 border-4 border-[#FF3B30] flex flex-col items-center justify-center">
                <span className="text-5xl font-extrabold tabular-nums text-[#FF3B30]">
                  {emergencyState.secondsLeft}
                </span>
                <span className="text-[10px] font-bold uppercase tracking-widest text-[#FF3B30]/80 mt-1">
                  SANİYE
                </span>
              </div>
            </div>

            <div>
              <h2 className="text-2xl font-extrabold text-[#1C1C1E] dark:text-white">
                İyi misiniz?
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                Darbe sonrası 5 saniye hareketsizlik doğrulandı. İptal etmezseniz siren çalacak ve
                canlı GPS konumunuzla acil iletişim ekranı açılacaktır.
              </p>
            </div>

            {/* Built-in Hands-Free 2-Clap / Strong Sound Pulse Cancel */}
            <div className="w-full rounded-2xl bg-[#007AFF]/10 border border-[#007AFF]/25 px-3.5 py-2.5 text-xs flex flex-col items-center gap-1.5">
              <div className="flex items-center gap-1.5 font-bold text-[#007AFF]">
                <Mic className="w-3.5 h-3.5 animate-pulse" />
                Eller Serbest İptal: 2 Kez Alkışlayın veya Ses Verin
              </div>
              <div className="flex items-center gap-2">
                {[0, 1].map((idx) => (
                  <span
                    key={idx}
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums transition ${
                      clapCount > idx
                        ? 'bg-[#34C759] text-white'
                        : 'bg-black/[0.06] dark:bg-white/[0.1] text-slate-500'
                    }`}
                  >
                    {idx + 1}. Darbe
                  </span>
                ))}
              </div>
            </div>

            {loc?.lat && (
              <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#34C759] tabular-nums">
                <MapPin className="w-3.5 h-3.5" />
                GPS Kilitlendi: {loc.lat.toFixed(5)}, {loc.lng.toFixed(5)} (±
                {Math.round(loc.accuracy || 0)}m)
              </div>
            )}
          </>
        )}

        {(isDispatched || isSiren) && (
          <>
            <div className="w-20 h-20 rounded-full bg-[#FF3B30]/15 border-2 border-[#FF3B30] flex items-center justify-center animate-pulse">
              <ShieldAlert className="w-10 h-10 text-[#FF3B30]" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-[#1C1C1E] dark:text-white">
                {isSiren ? 'Oda İhlali Tespit Edildi!' : 'Acil Durum Bildirimi Hazır'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Siren devrede • Gerçek ses kanıtı IndexedDB&apos;ye kaydedildi
              </p>
            </div>

            {msg && (
              <div className="w-full text-left ios-card rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Birincil Kişi:</span>
                  <span className="font-bold text-[#1C1C1E] dark:text-white">
                    {primaryContact
                      ? `${primaryContact.name} (${primaryContact.phone})`
                      : 'Kişi tanımlanmadı'}
                  </span>
                </div>
                <pre className="text-[11px] font-mono whitespace-pre-wrap text-slate-700 dark:text-slate-200 bg-[#F2F2F7] dark:bg-black/60 p-2.5 rounded-xl leading-relaxed">
                  {msg}
                </pre>

                <div className="grid grid-cols-3 gap-2 pt-1">
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-center gap-1 py-2.5 rounded-xl bg-[#34C759] text-white text-xs font-bold active:scale-[0.98] transition"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                  <a
                    href={smsUrl}
                    className="flex items-center justify-center gap-1 py-2.5 rounded-xl bg-[#007AFF] text-white text-xs font-bold active:scale-[0.98] transition"
                  >
                    <Send className="w-3.5 h-3.5" />
                    SMS
                  </a>
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="flex items-center justify-center gap-1 py-2.5 rounded-xl bg-[#1C1C1E] dark:bg-white text-white dark:text-black text-xs font-bold active:scale-[0.98] transition"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Paylaş
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <div className="w-full max-w-sm">
        {isCountdown ? (
          <button
            type="button"
            onClick={() => onCancelCountdown('manual')}
            className="w-full py-4 rounded-2xl bg-[#34C759] text-white font-extrabold text-base flex items-center justify-center gap-2 shadow-lg active:scale-[0.98] transition"
          >
            <CheckCircle className="w-5 h-5" />
            İYİYİM — ALARMI İPTAL ET
          </button>
        ) : (
          <button
            type="button"
            onClick={onDisarmAlarm}
            className="w-full py-4 rounded-2xl bg-[#1C1C1E] dark:bg-white text-white dark:text-black font-extrabold text-base flex items-center justify-center gap-2 active:scale-[0.98] transition"
          >
            <VolumeX className="w-5 h-5" />
            SİRENİ VE FLAŞI KAPAT
          </button>
        )}
      </div>
    </div>
  );
}
