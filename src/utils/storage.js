const KEYS = {
  SETTINGS: 'sonarguard_v2_settings',
  LOGS: 'sonarguard_v2_logs',
  CONTACTS: 'sonarguard_v2_contacts',
  CALIBRATION: 'sonarguard_v2_calibration',
  PCG_HISTORY: 'sonarguard_v2_pcg_history',
};

export const DEFAULT_SETTINGS = {
  theme: 'light', // 'light' | 'dark' (Apple White Mode default)
  carrierFreq: 17750, // Hz (FDM Channel A: 17.75 kHz ±400 Hz isolated from Channel B Chirp 18.6–20.8 kHz)
  micSpacingPreset: 'phone', // 'phone' (14.5cm) | 'laptop' (21.0cm) | 'custom'
  micSpacingCm: 14.5,
  devicePlacement: 'portrait', // 'portrait' | 'landscape'
  roomTempC: 20, // °C for c_sound = 331.3 + 0.606 * T
  fftSize: 16384, // 8192 or 16384
  noiseFloor: -76, // dBFS
  carrierGain: 0.18, // 0.05 - 0.45
  hapticsEnabled: true,
  shieldSilentMode: false,
  shieldTorchStrobe: true,
  fallCountdownSeconds: 15,
  sleepPauseThresholdSec: 20,
  deskBreakMinutes: 45,
  sensitivities: {
    fall: 72,
    sleep: 65,
    shield: 78,
    desk: 60,
  },
};

function safeRead(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function safeWrite(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSettings() {
  const saved = safeRead(KEYS.SETTINGS, null);
  if (!saved) return { ...DEFAULT_SETTINGS };
  const safeCarrier =
    typeof saved.carrierFreq === 'number' && saved.carrierFreq >= 17500 && saved.carrierFreq <= 19200
      ? saved.carrierFreq
      : DEFAULT_SETTINGS.carrierFreq;
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    carrierFreq: safeCarrier,
    sensitivities: {
      ...DEFAULT_SETTINGS.sensitivities,
      ...(saved.sensitivities || {}),
    },
  };
}

export function saveSettings(settings) {
  safeWrite(KEYS.SETTINGS, settings);
}

export function loadEventLogs() {
  return safeRead(KEYS.LOGS, []);
}

export function saveEventLogs(logs) {
  safeWrite(KEYS.LOGS, logs.slice(0, 150));
}

// ZERO FAKE DATA: Starts completely empty until the user adds their own real contact(s)
export function loadContacts() {
  const saved = safeRead(KEYS.CONTACTS, null);
  return Array.isArray(saved) ? saved : [];
}

export function saveContacts(contacts) {
  safeWrite(KEYS.CONTACTS, contacts);
}

export function loadCalibrationProfile() {
  return safeRead(KEYS.CALIBRATION, null);
}

export function saveCalibrationProfile(profile) {
  safeWrite(KEYS.CALIBRATION, profile);
}

export function loadPcgHistory() {
  const saved = safeRead(KEYS.PCG_HISTORY, null);
  return Array.isArray(saved) ? saved : [];
}

export function savePcgHistory(history) {
  safeWrite(KEYS.PCG_HISTORY, history.slice(0, 50));
}

export function sanitizePhoneForWhatsApp(phone) {
  if (!phone) return '';
  return String(phone).replace(/[^\d]/g, '');
}

export function buildEmergencyMessage({
  modeLabel,
  eventTitle,
  dopplerScore,
  impactScore,
  gForce,
  velocityCmS,
  contactName,
  location,
}) {
  const timeStr = new Date().toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const parts = [
    `[SonarGuard ACİL]${contactName ? ` Merhaba ${contactName},` : ''} ${timeStr} itibarıyla "${modeLabel}" modunda "${eventTitle}" tespit edildi.`,
    `Telemetri: Doppler %${Math.round(dopplerScore || 0)} | Darbe %${Math.round(
      impactScore || 0
    )}${Number.isFinite(velocityCmS) ? ` | Hız ${velocityCmS.toFixed(1)} cm/s` : ''}${
      Number.isFinite(gForce) ? ` | İvme ${gForce.toFixed(2)}g` : ''
    }.`,
  ];

  if (location && Number.isFinite(location.lat) && Number.isFinite(location.lng)) {
    const lat = location.lat.toFixed(6);
    const lng = location.lng.toFixed(6);
    const acc = Number.isFinite(location.accuracy) ? ` (±${Math.round(location.accuracy)}m)` : '';
    parts.push(`Canlı Konum${acc}:`);
    parts.push(`Google Maps: https://maps.google.com/?q=${lat},${lng}`);
    parts.push(`Apple Maps: https://maps.apple.com/?ll=${lat},${lng}`);
  } else {
    parts.push('Konum: Cihaz GPS bilgisi alınamadı veya izin verilmedi.');
  }

  return parts.join('\n');
}

export function buildWhatsAppUrl(phone, message) {
  const digits = sanitizePhoneForWhatsApp(phone);
  const encoded = encodeURIComponent(message);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildSmsUrl(phone, message) {
  const cleanPhone = (phone || '').replace(/[^\d+]/g, '');
  const encoded = encodeURIComponent(message);
  const isIOS =
    typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent || '');
  const sep = isIOS ? '&' : '?';
  return `sms:${cleanPhone}${sep}body=${encoded}`;
}
