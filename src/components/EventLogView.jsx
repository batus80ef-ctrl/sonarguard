import React, { useEffect, useState } from 'react';
import {
  ScrollText,
  Trash2,
  AlertOctagon,
  AlertTriangle,
  Info,
  Volume2,
  Download,
  Share2,
  MessageCircle,
  Send,
  MapPin,
  FileText,
  Play,
} from 'lucide-react';
import { getAudioClip } from '../utils/idb.js';
import { buildSmsUrl, buildWhatsAppUrl } from '../utils/storage.js';

function AudioEvidencePlayer({ eventId }) {
  const [audioUrl, setAudioUrl] = useState(null);
  const [mimeType, setMimeType] = useState('audio/webm');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let url = null;
    let active = true;
    getAudioClip(eventId).then((clip) => {
      if (!active) return;
      if (clip && clip.blob) {
        url = URL.createObjectURL(clip.blob);
        setAudioUrl(url);
        setMimeType(clip.mimeType || 'audio/webm');
      }
      setLoading(false);
    });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [eventId]);

  if (loading) {
    return (
      <div className="text-[11px] text-slate-400 py-1">Ses kanıtı yükleniyor...</div>
    );
  }
  if (!audioUrl) return null;

  const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';

  return (
    <div className="rounded-2xl bg-[#F2F2F7] dark:bg-white/[0.05] p-2.5 space-y-2">
      <div className="flex items-center justify-between text-[11px]">
        <span className="flex items-center gap-1.5 font-semibold text-[#007AFF]">
          <Volume2 className="w-3.5 h-3.5" />
          Gerçek Ses Kanıtı (IndexedDB)
        </span>
        <a
          href={audioUrl}
          download={`sonarguard-kanit-${eventId}.${ext}`}
          className="inline-flex items-center gap-1 font-semibold text-[#007AFF] hover:underline"
        >
          <Download className="w-3 h-3" />
          İndir
        </a>
      </div>
      <audio controls src={audioUrl} className="w-full h-9" />
    </div>
  );
}

export default function EventLogView({
  logs,
  onClearLogs,
  primaryContact,
  onOpenReport,
  onReplayEvent,
}) {
  const [filter, setFilter] = useState('all');

  const filtered = logs.filter((item) => {
    if (filter === 'all') return true;
    return item.severity === filter;
  });

  const handleNativeShare = async (item) => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `SonarGuard — ${item.title}`,
          text: item.messagePreview,
        });
      } catch {
        // User cancelled
      }
    } else {
      navigator.clipboard?.writeText(item.messagePreview).catch(() => {});
    }
  };

  return (
    <div className="space-y-3.5 pb-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[#1C1C1E] dark:text-white">
            Olay Günlüğü
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Gerçek sensör kayıtları, GPS konum linki ve ses kanıtları
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenReport}
            className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#007AFF]/12 text-[#007AFF] text-xs font-semibold active:scale-[0.98] transition"
          >
            <FileText className="w-3.5 h-3.5" />
            PDF Rapor
          </button>
          {logs.length > 0 && (
            <button
              type="button"
              onClick={onClearLogs}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#FF3B30]/10 text-[#FF3B30] text-xs font-semibold active:scale-[0.98] transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Temizle
            </button>
          )}
        </div>
      </div>

      {/* iOS Segmented Filter */}
      <div className="grid grid-cols-3 p-1 rounded-2xl bg-black/[0.05] dark:bg-white/[0.08] text-xs font-semibold">
        {[
          { id: 'all', label: `Tümü (${logs.length})` },
          {
            id: 'critical',
            label: `Kritik (${logs.filter((l) => l.severity === 'critical').length})`,
          },
          {
            id: 'warning',
            label: `Uyarı (${logs.filter((l) => l.severity === 'warning').length})`,
          },
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`py-1.5 rounded-xl transition tabular-nums active:scale-[0.98] ${
              filter === f.id
                ? 'bg-white dark:bg-[#2C2C2E] text-[#1C1C1E] dark:text-white shadow-sm'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="ios-card rounded-3xl p-8 text-center space-y-2">
          <ScrollText className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-bold text-[#1C1C1E] dark:text-white">Henüz kayıtlı olay yok</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            SonarGuard sahte kayıt oluşturmaz. Gerçek bir ihlal, düşme veya solunum duraklaması
            tespit edildiğinde ses kanıtı ve telemetri burada listelenir.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const SeverityIcon =
              item.severity === 'critical'
                ? AlertOctagon
                : item.severity === 'warning'
                ? AlertTriangle
                : Info;
            const colorHex =
              item.severity === 'critical'
                ? '#FF3B30'
                : item.severity === 'warning'
                ? '#FF9500'
                : '#007AFF';

            const waUrl = buildWhatsAppUrl(primaryContact?.phone, item.messagePreview);
            const smsUrl = buildSmsUrl(primaryContact?.phone, item.messagePreview);

            return (
              <div key={item.id} className="ios-card rounded-3xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5">
                    <div
                      className="p-2 rounded-2xl shrink-0"
                      style={{ backgroundColor: `${colorHex}18`, color: colorHex }}
                    >
                      <SeverityIcon className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-[#1C1C1E] dark:text-white">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {item.modeLabel} • {item.timeFormatted}
                      </div>
                    </div>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <div className="text-xs font-bold text-[#007AFF]">
                      %{Math.round(item.dopplerScore || 0)}
                    </div>
                    <div className="text-[10px] text-slate-400">Doppler</div>
                  </div>
                </div>

                {/* Telemetry Strip */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300 bg-[#F2F2F7] dark:bg-white/[0.05] rounded-xl px-3 py-1.5 tabular-nums">
                  <span>Darbe: %{Math.round(item.impactScore || 0)}</span>
                  {Number.isFinite(item.velocityCmS) && (
                    <span>Hız: {item.velocityCmS.toFixed(1)} cm/s</span>
                  )}
                  {Number.isFinite(item.gForce) && <span>İvme: {item.gForce.toFixed(2)} g</span>}
                  {item.location?.lat && (
                    <a
                      href={`https://maps.google.com/?q=${item.location.lat},${item.location.lng}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#007AFF] font-semibold"
                    >
                      <MapPin className="w-3 h-3" />
                      Harita
                    </a>
                  )}
                </div>

                {/* Real Audio Evidence Player from IndexedDB */}
                {item.hasAudioEvidence && <AudioEvidencePlayer eventId={item.id} />}

                {/* Black-Box Radar Replay Button */}
                <button
                  type="button"
                  onClick={() => onReplayEvent?.(item)}
                  className="w-full py-2 rounded-xl bg-[#007AFF]/10 text-[#007AFF] text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Radarda Tekrar Oynat (8 sn Kara Kutu)
                </button>

                {/* Real Dispatch Actions: WhatsApp, SMS, Native Share */}
                <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-center gap-1 py-2 rounded-xl bg-[#34C759]/12 text-[#248A3D] dark:text-[#34C759] text-[11px] font-semibold active:scale-[0.98] transition"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                  <a
                    href={smsUrl}
                    className="flex items-center justify-center gap-1 py-2 rounded-xl bg-[#007AFF]/12 text-[#007AFF] text-[11px] font-semibold active:scale-[0.98] transition"
                  >
                    <Send className="w-3.5 h-3.5" />
                    SMS
                  </a>
                  <button
                    type="button"
                    onClick={() => handleNativeShare(item)}
                    className="flex items-center justify-center gap-1 py-2 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] text-[#1C1C1E] dark:text-white text-[11px] font-semibold active:scale-[0.98] transition"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Paylaş
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
