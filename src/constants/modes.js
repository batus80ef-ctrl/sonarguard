import { HeartPulse, MoonStar, ShieldAlert, Laptop } from 'lucide-react';

export const RADAR_MODES = [
  {
    id: 'fall',
    name: 'Yaşam & Düşme Radarı',
    shortName: 'Düşme',
    subtitle: 'Ultrasonik darbe + 3 eksenli ivmeölçer (g-kuvveti) füzyonu ve 15 sn acil geri sayım',
    bandLabel: '±50-300Hz + 20-250Hz + g-Kuvveti',
    icon: HeartPulse,
    colorHex: '#FF3B30',
  },
  {
    id: 'sleep',
    name: 'Uyku & Solunum Monitörü',
    shortName: 'Uyku',
    subtitle: 'Her 5 saniyede bir gerçek Doppler/hareket yoğunluğu kaydı ve solunum duraklama uyarısı',
    bandLabel: '±5-40Hz Mikro-Hareket Bandı',
    icon: MoonStar,
    colorHex: '#5856D6',
  },
  {
    id: 'shield',
    name: 'Görünmez Oda & Seyahat Kalkanı',
    shortName: 'Kalkan',
    subtitle: 'İhlal anında gerçek ses kanıtı kaydı + caydırıcı siren veya sessiz siyah ekran',
    bandLabel: '±50-300Hz Hızlı İhlal + Ses Kanıtı',
    icon: ShieldAlert,
    colorHex: '#FF9500',
  },
  {
    id: 'desk',
    name: 'Akıllı Masa & Odaklanma',
    shortName: 'Masa',
    subtitle: 'Gerçek varlık algılama ile otomatik Pomodoro ve 45 dk ergonomi/su molası',
    bandLabel: '±5-40Hz Varlık & Zaman Serisi',
    icon: Laptop,
    colorHex: '#34C759',
  },
];

export function getModeMeta(modeId) {
  return RADAR_MODES.find((m) => m.id === modeId) || RADAR_MODES[0];
}
