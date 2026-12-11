import React, { useState } from 'react';
import {
  Wand2,
  SlidersHorizontal,
  UserPlus,
  Trash2,
  Star,
  Vibrate,
  CheckCircle2,
  Radio,
  Contact,
  Cpu,
  MapPin,
} from 'lucide-react';

export default function SettingsCalibrationView({
  settings,
  onUpdateSettings,
  calibrationProfile,
  calibrationProgress,
  isCalibrating,
  onStartCalibration,
  contacts,
  onUpdateContacts,
  sensors,
  hardwareResponse = [],
}) {
  const [newName, setNewName] = useState('');
  const [newRelation, setNewRelation] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [contactPickerMsg, setContactPickerMsg] = useState(null);

  const handleAddContact = (e) => {
    e.preventDefault();
    if (!newName.trim() || !newPhone.trim()) return;
    const item = {
      id: `contact-${Date.now()}`,
      name: newName.trim(),
      relation: newRelation.trim() || 'Acil Kişi',
      phone: newPhone.trim(),
      isPrimary: contacts.length === 0,
    };
    onUpdateContacts([...contacts, item]);
    setNewName('');
    setNewRelation('');
    setNewPhone('');
  };

  // Real Contact Picker API (navigator.contacts)
  const handlePickFromDeviceContacts = async () => {
    if (!sensors.contactPickerSupported) {
      setContactPickerMsg('Bu tarayıcıda Contact Picker API desteklenmiyor; aşağıdan manuel ekleyin.');
      return;
    }
    try {
      const picked = await navigator.contacts.select(['name', 'tel'], { multiple: false });
      if (picked && picked.length > 0) {
        const person = picked[0];
        const pickedName = person.name?.[0] || 'Rehber Kişisi';
        const pickedPhone = person.tel?.[0] || '';
        if (!pickedPhone) {
          setContactPickerMsg('Seçilen kişide telefon numarası bulunamadı.');
          return;
        }
        const item = {
          id: `contact-${Date.now()}`,
          name: pickedName,
          relation: 'Telefon Rehberi',
          phone: pickedPhone,
          isPrimary: contacts.length === 0,
        };
        onUpdateContacts([...contacts, item]);
        setContactPickerMsg(`${pickedName} rehberden eklendi.`);
      }
    } catch {
      setContactPickerMsg('Rehber seçimi iptal edildi veya izin verilmedi.');
    }
  };

  const handleSetPrimary = (id) => {
    onUpdateContacts(contacts.map((c) => ({ ...c, isPrimary: c.id === id })));
  };

  const handleDeleteContact = (id) => {
    const remaining = contacts.filter((c) => c.id !== id);
    if (remaining.length > 0 && !remaining.some((c) => c.isPrimary)) {
      remaining[0].isPrimary = true;
    }
    onUpdateContacts(remaining);
  };

  const samples = calibrationProgress?.samples?.length
    ? calibrationProgress.samples
    : hardwareResponse?.length
    ? hardwareResponse
    : calibrationProfile?.samples || [];

  return (
    <div className="space-y-4 pb-6">
      <div>
        <h2 className="text-lg font-bold tracking-tight text-[#1C1C1E] dark:text-white">
          Ayarlar & Kalibrasyon
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Gerçek donanım sensörleri, akustik kalibrasyon ve acil durum kişileri
        </p>
      </div>

      {/* Real Hardware Sensor Status Card (Zero Fake Data) */}
      <div className="ios-card rounded-3xl p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-[#1C1C1E] dark:text-white">
            <Cpu className="w-4 h-4 text-[#007AFF]" />
            Donanım Sensör Durumu
          </div>
          <button
            type="button"
            onClick={() => sensors.fetchCurrentLocation()}
            className="text-[11px] font-semibold text-[#007AFF] active:scale-[0.98]"
          >
            GPS Güncelle
          </button>
        </div>

        <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08] text-xs">
          {/* Battery */}
          <div className="py-2 flex items-center justify-between gap-2">
            <span className="text-slate-600 dark:text-slate-300">Pil Sensörü</span>
            {sensors.battery.supported ? (
              <span className="font-bold tabular-nums text-[#34C759]">
                %{sensors.battery.level} {sensors.battery.charging ? '(Şarjda)' : '(Pilde)'}
              </span>
            ) : (
              <span className="text-[11px] text-slate-400">
                Bu cihazda sensör desteklenmiyor
              </span>
            )}
          </div>

          {/* Accelerometer */}
          <div className="py-2 flex items-center justify-between gap-2">
            <span className="text-slate-600 dark:text-slate-300">3 Eksenli İvmeölçer</span>
            {sensors.motion.active && sensors.motion.gForce !== null ? (
              <span className="font-bold tabular-nums text-[#34C759]">
                Aktif ({sensors.motion.gForce.toFixed(2)} g)
              </span>
            ) : sensors.motion.permissionRequired ? (
              <button
                type="button"
                onClick={sensors.requestMotionPermission}
                className="px-2.5 py-1 rounded-lg bg-[#007AFF] text-white text-[11px] font-semibold active:scale-[0.98]"
              >
                iOS İzni Ver
              </button>
            ) : (
              <span className="text-[11px] text-slate-400">
                Mobil cihaz bekleniyor
              </span>
            )}
          </div>

          {/* GPS */}
          <div className="py-2 flex items-center justify-between gap-2">
            <span className="text-slate-600 dark:text-slate-300 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-[#007AFF]" />
              GPS Konum
            </span>
            {sensors.location.lat !== null ? (
              <span className="font-bold tabular-nums text-[#34C759]">
                {sensors.location.lat.toFixed(4)}, {sensors.location.lng.toFixed(4)} (±
                {Math.round(sensors.location.accuracy || 0)}m)
              </span>
            ) : sensors.location.loading ? (
              <span className="text-[11px] text-[#007AFF]">Konum alınıyor...</span>
            ) : (
              <span className="text-[11px] text-slate-400">
                {sensors.location.error || 'Alarm anında otomatik çekilir'}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 5-Second Real Acoustic Calibration Wizard */}
      <div className="ios-card rounded-3xl p-4 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2.5 rounded-2xl bg-[#007AFF]/12 text-[#007AFF]">
            <Wand2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#1C1C1E] dark:text-white">
              Akustik Kalibrasyon Sihirbazı
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Kulak dostu 17.5 – 19.2 kHz bandını tarar ve SNR ≥ 18 dB veren en yüksek frekansa kilitlenir.
            </p>
          </div>
        </div>

        {isCalibrating && calibrationProgress && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#007AFF] font-semibold">{calibrationProgress.message}</span>
              <span className="font-bold tabular-nums text-[#1C1C1E] dark:text-white">
                %{calibrationProgress.progress}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-black/[0.07] dark:bg-white/[0.1] overflow-hidden">
              <div
                style={{ width: `${calibrationProgress.progress}%` }}
                className="h-full bg-[#007AFF] transition-all duration-200"
              />
            </div>
          </div>
        )}

        {samples.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              <span>Donanım Akustik Tepki Grafiği (17.5 → 19.2 kHz)</span>
              <span className="text-[#007AFF]">
                Seçili: {(settings.carrierFreq / 1000).toFixed(2)} kHz
              </span>
            </div>
            <div className="h-24 rounded-2xl bg-[#F2F2F7] dark:bg-[#121214] p-2.5 flex items-end gap-1.5">
              {samples.map((s) => {
                const isBest = Math.abs(s.freq - settings.carrierFreq) < 120;
                const isStrong = s.snr >= 18;
                const hPct = Math.max(10, Math.min(100, (s.snr / 40) * 100));
                return (
                  <div
                    key={s.freq}
                    title={`${(s.freq / 1000).toFixed(1)} kHz — SNR: +${s.snr} dB`}
                    className="flex-1 flex flex-col items-center justify-end h-full gap-1"
                  >
                    <span className="text-[8.5px] font-mono tabular-nums text-slate-500">
                      +{s.snr}
                    </span>
                    <div
                      style={{ height: `${hPct}%` }}
                      className={`w-full rounded-t-md transition-all ${
                        isBest
                          ? 'bg-[#007AFF]'
                          : isStrong
                          ? 'bg-[#34C759]/80'
                          : 'bg-slate-400/50 dark:bg-slate-600'
                      }`}
                    />
                    <span className="text-[8.5px] font-mono tabular-nums text-slate-500">
                      {(s.freq / 1000).toFixed(1)}k
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {calibrationProfile && !isCalibrating && (
          <div className="flex items-center justify-between text-[11px] bg-[#34C759]/10 rounded-xl px-3 py-2 text-[#248A3D] dark:text-[#34C759] tabular-nums">
            <span className="flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Gürültü Tabanı: {settings.noiseFloor} dBFS
            </span>
            <span className="font-bold">SNR: +{calibrationProfile.bestSnr} dB</span>
          </div>
        )}

        <button
          type="button"
          disabled={isCalibrating}
          onClick={onStartCalibration}
          className="w-full py-3 rounded-2xl bg-[#007AFF] hover:bg-[#0066D6] disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-2 active:scale-[0.98] transition"
        >
          <Radio className={`w-4 h-4 ${isCalibrating ? 'animate-spin' : ''}`} />
          {isCalibrating ? 'Kalibrasyon Sürüyor (5 sn)...' : '5 Saniyelik Gerçek Kalibrasyonu Başlat'}
        </button>
      </div>

      {/* DSP Manual Parameters */}
      <div className="ios-card rounded-3xl p-4 space-y-3.5">
        <div className="flex items-center gap-2 text-sm font-bold text-[#1C1C1E] dark:text-white">
          <SlidersHorizontal className="w-4 h-4 text-[#007AFF]" />
          DSP & Sinyal Parametreleri
        </div>

        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-slate-600 dark:text-slate-300">Kulak Dostu CW Taşıyıcı (f_cw)</span>
            <span className="font-bold tabular-nums text-[#007AFF]">
              {(Math.min(19200, Math.max(17500, settings.carrierFreq)) / 1000).toFixed(2)} kHz
            </span>
          </div>
          <input
            type="range"
            min={17500}
            max={19200}
            step={50}
            value={Math.min(19200, Math.max(17500, settings.carrierFreq))}
            onChange={(e) =>
              onUpdateSettings({ ...settings, carrierFreq: Number(e.target.value) })
            }
            className="w-full"
          />
          <div className="flex justify-between text-[10px] tabular-nums text-slate-400 mt-1">
            <span>17.50 kHz</span>
            <span>17.75 kHz (FDM)</span>
            <span>19.20 kHz</span>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2.5 border-t border-black/[0.06] dark:border-white/[0.08]">
          <div>
            <div className="text-xs font-semibold text-[#1C1C1E] dark:text-white">
              FFT Çözünürlüğü
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              16384 nokta + Parabolik İnterpolasyon (&lt; 0.2 Hz)
            </div>
          </div>
          <div className="flex rounded-xl bg-black/[0.05] dark:bg-white/[0.08] p-0.5">
            {[8192, 16384].map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => onUpdateSettings({ ...settings, fftSize: size })}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold tabular-nums transition active:scale-[0.98] ${
                  settings.fftSize === size
                    ? 'bg-white dark:bg-[#2C2C2E] text-[#007AFF] shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {size}
              </button>
            ))}
          </div>
        </div>

        {/* Stereo DoA Microphone Spacing (d) */}
        <div className="pt-2.5 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#1C1C1E] dark:text-white">
              Mikrofon Aralığı (d) — Stereo DoA
            </span>
            <span className="font-bold tabular-nums text-[#007AFF]">
              {(settings.micSpacingCm ?? 14.5).toFixed(1)} cm
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { id: 'phone', label: 'Telefon (14.5 cm)', cm: 14.5 },
              { id: 'laptop', label: 'Laptop (21.0 cm)', cm: 21.0 },
              { id: 'custom', label: 'Özel (cm)', cm: settings.micSpacingCm ?? 14.5 },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    micSpacingPreset: p.id,
                    micSpacingCm: p.id === 'custom' ? settings.micSpacingCm ?? 14.5 : p.cm,
                  })
                }
                className={`py-2 px-2 rounded-xl text-[10px] font-bold border transition active:scale-[0.98] ${
                  (settings.micSpacingPreset || 'phone') === p.id
                    ? 'bg-[#007AFF]/12 border-[#007AFF]/40 text-[#007AFF]'
                    : 'bg-[#F2F2F7] dark:bg-white/[0.05] border-transparent text-slate-500 dark:text-slate-400'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {(settings.micSpacingPreset || 'phone') === 'custom' && (
            <input
              type="range"
              min={5}
              max={40}
              step={0.5}
              value={settings.micSpacingCm ?? 14.5}
              onChange={(e) =>
                onUpdateSettings({ ...settings, micSpacingCm: Number(e.target.value) })
              }
              className="w-full"
            />
          )}

          {/* Device Placement (Portrait / Landscape) for Stereo DoA Axis */}
          <div className="flex items-center justify-between pt-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Cihaz Yerleşimi (Stereo Eksen)
            </span>
            <div className="flex rounded-xl bg-black/[0.05] dark:bg-white/[0.08] p-0.5 text-[11px] font-bold">
              {[
                { id: 'portrait', label: 'Dikey' },
                { id: 'landscape', label: 'Yatay' },
              ].map((pos) => (
                <button
                  key={pos.id}
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, devicePlacement: pos.id })}
                  className={`px-2.5 py-1 rounded-lg transition active:scale-[0.98] ${
                    (settings.devicePlacement || 'portrait') === pos.id
                      ? 'bg-white dark:bg-[#2C2C2E] text-[#007AFF] shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {pos.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Room Temperature for Exact Speed of Sound (c = 331.3 + 0.606 * T) */}
        <div className="pt-2.5 border-t border-black/[0.06] dark:border-white/[0.08] space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#1C1C1E] dark:text-white">
              Oda Sıcaklığı (Ses Hızı Kalibrasyonu)
            </span>
            <span className="font-bold tabular-nums text-[#007AFF]">
              {settings.roomTempC ?? 20}°C • {(331.3 + 0.606 * (settings.roomTempC ?? 20)).toFixed(1)} m/s
            </span>
          </div>
          <input
            type="range"
            min={10}
            max={35}
            step={1}
            value={settings.roomTempC ?? 20}
            onChange={(e) =>
              onUpdateSettings({ ...settings, roomTempC: Number(e.target.value) })
            }
            className="w-full"
          />
          <div className="flex justify-between text-[10px] tabular-nums text-slate-400">
            <span>10°C (337.4 m/s)</span>
            <span>20°C (343.4 m/s)</span>
            <span>35°C (352.5 m/s)</span>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2.5 border-t border-black/[0.06] dark:border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Vibrate className="w-4 h-4 text-[#007AFF]" />
            <div>
              <div className="text-xs font-semibold text-[#1C1C1E] dark:text-white">
                Dokunsal Titreşim
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Uyarı ve aksiyon titreşimleri
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ ...settings, hapticsEnabled: !settings.hapticsEnabled })
            }
            className={`w-12 h-7 rounded-full transition-colors p-0.5 ${
              settings.hapticsEnabled ? 'bg-[#34C759]' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <div
              className={`w-6 h-6 rounded-full bg-white shadow transition-transform ${
                settings.hapticsEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Real Emergency Contacts Manager (Empty by default + Contact Picker API) */}
      <div className="ios-card rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-[#1C1C1E] dark:text-white">
            <UserPlus className="w-4 h-4 text-[#FF3B30]" />
            Acil Durum Kişileri
          </div>
          <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
            {contacts.length} kişi
          </span>
        </div>

        {/* Contact Picker API Button */}
        <button
          type="button"
          onClick={handlePickFromDeviceContacts}
          className="w-full py-2.5 px-3 rounded-2xl bg-[#007AFF]/10 text-[#007AFF] text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
        >
          <Contact className="w-4 h-4" />
          Telefon Rehberinden Gerçek Kişi Seç
        </button>

        {contactPickerMsg && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 px-1">{contactPickerMsg}</p>
        )}

        {contacts.length === 0 ? (
          <div className="rounded-2xl bg-[#F2F2F7] dark:bg-white/[0.04] p-4 text-center text-xs text-slate-500 dark:text-slate-400">
            Henüz acil durum kişisi eklenmedi. Sahte veri bulunmaz; lütfen kendi yakınınızı
            rehberden seçin veya aşağıdan ekleyin.
          </div>
        ) : (
          <div className="space-y-2">
            {contacts.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-[#F2F2F7] dark:bg-white/[0.05]"
              >
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-[#1C1C1E] dark:text-white">
                      {c.name}
                    </span>
                    {c.isPrimary && (
                      <span className="px-1.5 py-0.5 rounded-md bg-[#007AFF]/15 text-[#007AFF] text-[9px] font-bold">
                        BİRİNCİL
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {c.relation} • {c.phone}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {!c.isPrimary && (
                    <button
                      type="button"
                      onClick={() => handleSetPrimary(c.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-[#FF9500]"
                      title="Birincil yap"
                    >
                      <Star className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDeleteContact(c.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-[#FF3B30]"
                    title="Sil"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={handleAddContact}
          className="space-y-2 pt-2.5 border-t border-black/[0.06] dark:border-white/[0.08]"
        >
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="Ad Soyad"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-[#F2F2F7] dark:bg-white/[0.06] text-xs text-[#1C1C1E] dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
            />
            <input
              type="text"
              placeholder="Yakınlık (Örn. Eş)"
              value={newRelation}
              onChange={(e) => setNewRelation(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-[#F2F2F7] dark:bg-white/[0.06] text-xs text-[#1C1C1E] dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
            />
          </div>
          <div className="flex gap-2">
            <input
              type="tel"
              placeholder="+90 5XX XXX XX XX"
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              className="flex-1 px-3 py-2.5 rounded-xl bg-[#F2F2F7] dark:bg-white/[0.06] text-xs tabular-nums text-[#1C1C1E] dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#007AFF]"
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-[#007AFF] text-white text-xs font-bold active:scale-[0.98] transition"
            >
              Ekle
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
