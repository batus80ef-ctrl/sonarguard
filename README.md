<div align="center">

# 📡 SonarGuard — Akustik Uzamsal Radar & Biyometrik Sonar

**Telefonun standart hoparlör ve mikrofonunu kullanarak %100 cihaz içi (on-device) ultrasonik FMCW/Doppler uzamsal radar, temassız I/Q solunum takibi, 4 aşamalı düşme algılama ve akustik kalp sesi (PCG) analizi yapan hibrit PWA + Android uygulaması.**

[![Android APK Build](https://github.com/batus80ef-ctrl/sonarguard/actions/workflows/build-apk.yml/badge.svg)](https://github.com/batus80ef-ctrl/sonarguard/actions/workflows/build-apk.yml)
[![Platform](https://img.shields.io/badge/Platform-Android%20APK%20%7C%20PWA-007AFF?style=flat-square&logo=android&logoColor=white)](https://github.com/batus80ef-ctrl/sonarguard/releases)
[![Capacitor](https://img.shields.io/badge/Capacitor-9.2-119EFF?style=flat-square&logo=capacitor&logoColor=white)](https://capacitorjs.com/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![DSP](https://img.shields.io/badge/DSP-AudioWorklet%20%7C%2048kHz%20I%2FQ-34C759?style=flat-square)](public/sonar-processor.js)
[![License](https://img.shields.io/badge/License-MIT-slate?style=flat-square)](#lisans)

<br/>

[![Android APK İndir](https://img.shields.io/badge/📲_Android_APK_İndir_(Releases)-34C759?style=for-the-badge)](https://github.com/batus80ef-ctrl/sonarguard/releases)
&nbsp;
[![Doğrudan Son Sürüm APK](https://img.shields.io/badge/⬇️_Son_Sürüm_SonarGuard--debug.apk-007AFF?style=for-the-badge)](https://github.com/batus80ef-ctrl/sonarguard/releases/download/ota-latest/SonarGuard-debug.apk)

</div>

---

## 📱 Arayüz Vitrini

Apple Health (iOS 18+) tasarım dilinde, varsayılan **Açık (Beyaz) Mod**, tek dokunuşluk **Koyu Mod** ve gece koruması için **OLED Gece Kalkanı** ile tasarlanmıştır.

| Mekansal Radar & Canlı Tanı HUD | Temassız I/Q Solunum (BPM) | 4 Akıllı Koruma Modu |
| :---: | :---: | :---: |
| <img src="docs/screenshots/radar-home.png" width="260" alt="SonarGuard Mekansal Radar ve Canlı Tanı HUD" /> | <img src="docs/screenshots/breathing-bpm.png" width="260" alt="SonarGuard Solunum BPM ve I/Q Faz Dalgası" /> | <img src="docs/screenshots/radar-modes.png" width="260" alt="SonarGuard 4 Çalışma Modu" /> |

---

## ✨ Temel Özellikler

### 🔬 Gerçek Fizik Tabanlı Ultrasonik DSP Motoru (`AudioWorklet` — Sıfır Jitter)
- **Ana İş Parçacığından Bağımsız Ses İşleme (`public/sonar-processor.js`):** Ham `48 kHz` mikrofon akışı (`echoCancellation: false`, `noiseSuppression: false`, `autoGainControl: false`) doğrudan gerçek zamanlı `AudioWorkletProcessor` üzerinde işlenir.
- **Frekans Bölmeli Çoğullama (FDM) & Kulak Dostu Bant:**
  - **Kanal A (CW Doppler & I/Q Solunum):** `17.5 – 19.2 kHz` aralığında otomatik donanım frekans kilidi (*Auto-Sweep*), asla rahatsız edici duyulabilir frekanslara inmez.
  - **Kanal B (FMCW Chirp Mesafe Ölçümü):** `17.5 – 20.0 kHz` bandında 15 ms Tukey pencereli lineer chirp + 2 saniyelik kalibrasyonla en yüksek SNR veren `2.0 kHz` alt bandın otomatik seçimi.
- **Near-Field Sidelobe Bastırma & Millimetrik Mesafe:** Frekans alanında **Hamming pencereleme** ile hoparlör-mikrofon doğrudan sızıntı (`t = 0`) yan kulakçıkları bastırılarak `15 cm` (`0.15 m – 4.00 m`) yakın mesafe körlüğü giderilir; **parabolik alt-örneklem interpolasyonu** ile milimetre düzeyinde mesafe çözünürlüğü sağlanır.
- **MTI + CA-CFAR + Fiziksel Hız Kapısı + 1D Kalman:** Sabit oda yankıları 2 saniyelik EMA arka plan çıkarma (MTI) ile temizlenir; **CA-CFAR** adaptif gürültü eşiği, tek karede `> 40 cm` multipath sıçramalarını reddeden 3 karelik doğrulama kapısı ve **1D Kalman Filtresi** ile kararlı mesafe/hız takibi yapılır.
- **ADC Clipping & IMU Sabitlik Koruması:** Mikrofon tepe genliği `> 0.95` olduğunda canlı **ADC Clipping Uyarısı** verilir ve Chirp çıkış kazancı otomatik kısılır. İvmeölçer (IMU) hareket halindeyken yanlış ölçüm kilitlenir.
- **Sıfır Hayalet Veri Kuralı:** Taşıyıcı `SNR < 12 dB` iken sahte hız/mesafe üretilmez; solunum ölçümü için `SNR ≥ 15 dB` ve spektral **SQI ≥ %60** şartı aranır.

### 🫁 Biyometrik Sağlık & Akustik Nabız Modülleri
- **Temassız I/Q Faz Solunum Monitörü:** $\pm\pi$ **Phase Unwrapping** + `0.15 – 0.60 Hz` (`9–36 BPM`) bant geçiren filtre ile göğüs mikro-hareket genliği (`mm`) ve canlı **Solunum Hızı (BPM)** hesaplanır.
- **İzole 20 Sn Akustik Kalp & Nabız Taraması (PCG):** Tarama açıldığında ultrasonik verici otomatik susturulur; `25 – 105 Hz` `BiquadFilterNode` ve otokorelasyon (`SQI ≥ %65` doğrulaması) ile göğüs üzerinden gerçek **Fonokardiyogram (PCG)** ve **Nabız (BPM)** ölçülür.

### 🛡️ 4 Çalışma Modu & Gerçek Acil Durum Zinciri
1. **Yaşam & Düşme Radarı:** 4 aşamalı yanlış alarm koruması (`400–4000 Hz` konuşma/müzik reddi, `20–110 Hz` kütle darbesi + Doppler + ivmeölçer füzyonu, **5 sn darbe sonrası hareketsizlik doğrulaması** ve **ardışık 2 alkış ile eller serbest iptal**).
2. **Uyku & Solunum Monitörü:** Gece boyu I/Q solunum düzenini ve hareket yoğunluğunu `IndexedDB`'ye kaydeder; uzun süreli solunum duraklamalarında uyarır.
3. **Görünmez Oda & Seyahat Kalkanı:** İhlal algılandığında caydırıcı siren, kamera flaşı (`torch`) çakar uyarısı veya **OLED Gece Kalkanı** altında gizli ses kaydı başlatır.
4. **Akıllı Masa & Odaklanma:** Gerçek Doppler varlık tespitiyle odaklanma/Pomodoro süresini sayar ve 45 dk hareketsizlikte ergonomi/su molası hatırlatır.
- **Kara Kutu & Gerçek İletişim:** Kritik alarmlarda gerçek mikrofon ses kanıtı (`MediaRecorder` → `IndexedDB`), 8 saniyelik **Kara Kutu Radar Tekrar Oynatıcı**, canlı GPS (`Google/Apple Maps` linki) ve tek dokunuşla **WhatsApp / SMS** acil durum paylaşımı.

### 🔄 Kalıcı OTA Güncelleme & Native WakeLock
- Sabit `sonar-release.keystore` imzası ve dinamik `versionCode` sayesinde yeni APK'lar mevcut uygulamayı silmeden doğrudan üzerine kurulur.
- `MainActivity.java` içinde `FLAG_KEEP_SCREEN_ON` (Native WakeLock) ve `bridge.setServerBasePath(...)` ile Capacitor `Filesystem` (`Directory.Data/ota-dist`) üzerine açılan OTA web paketleri yeniden başlatmalarda kalıcı olarak yüklenir.

---

## 🏗️ Mimari & Çalışma Mantığı

```mermaid
flowchart LR
    MIC["🎙️ 48 kHz Ham Mikrofon\n(AEC/NS/AGC Kapalı)"] --> AW["⚙️ AudioWorklet\n(public/sonar-processor.js)"]
    TX["🔊 FDM Verici\nCW 17.5–19.2 kHz +\n15ms Tukey Chirp"] -. "Oda Yansıması" .-> MIC

    AW -->|"I/Q Faz + ±π Unwrap"| IQ["🫁 IqDemodulator\n(0.15–0.60 Hz • SQI ≥ %60)"]
    AW -->|"4096-Örnek Ring Buffer"| CMF["📡 ChirpMatchedFilter\n(Hamming FFT • MTI • CA-CFAR • 1D Kalman)"]
    AW -->|"Peak > 0.95"| CLIP["🛡️ ADC Clipping\nOtomatik Kazanç Kısma"]
    AW -->|"20-110 vs 400-4000 Hz"| FALL["🚨 4 Aşamalı Düşme &\n2-Alkış İptal Motoru"]

    IQ --> HUD["📱 Apple Health UI + Canlı Tanı HUD\n(Polar Radar • Waterfall • Solunum • PCG)"]
    CMF --> HUD
    FALL --> HUD
```

### 📂 Proje Klasör Yapısı

```text
SonarGuard/
├── .github/workflows/
│   └── build-apk.yml               # Otomatik Android Debug APK + OTA Release CI/CD
├── android/
│   ├── app/
│   │   ├── build.gradle            # Sabit sonar-release.keystore & dinamik versionCode
│   │   ├── sonar-release.keystore  # Silmeden güncelleme için sabit imza anahtarı
│   │   └── src/main/
│   │       ├── AndroidManifest.xml # RECORD_AUDIO, GPS, VIBRATE, WAKE_LOCK izinleri
│   │       └── java/com/sonarguard/radar/MainActivity.java  # Native WakeLock + Kalıcı OTA
│   └── variables.gradle            # Capacitor 9 (compileSdk 36, targetSdk 35)
├── docs/screenshots/               # Uygulama arayüz ekran görüntüleri
├── public/
│   ├── sonar-processor.js          # Sıfır-jitter AudioWorkletProcessor (I/Q, Clipping, Ring)
│   ├── manifest.json               # PWA tam ekran kurulum manifesti
│   └── service-worker.js           # Çevrimdışı önbellek desteği
└── src/
    ├── App.jsx                     # Ana HUD, Modlar, Canlı Tanı şeridi & OTA banner
    ├── engine/
    │   ├── SonarEngine.js          # Çekirdek FDM ultrasonik radar orkestratörü
    │   ├── ChirpMatchedFilter.js   # Tukey Chirp, Hamming FFT, MTI, CA-CFAR & 1D Kalman
    │   ├── IqDemodulator.js        # Kompleks I/Q faz demodülasyonu & spektral SQI kapısı
    │   ├── RadarWorklet.js         # AudioWorklet yükleyici köprüsü
    │   ├── ArrayDsp.js             # Gerçek Stereo GCC-PHAT DoA & parabolik interpolasyon
    │   ├── KalmanTracker.js        # 2D hedef takip yöneticisi
    │   └── PcgEngine.js            # 25–105 Hz akustik kalp sesi (PCG) & otokorelasyon
    ├── components/                 # RadarCanvas, WaterfallCanvas, SpectrumCanvas, PCG, BlackBox...
    ├── hooks/useDeviceSensors.js   # İvmeölçer (IMU sabitlik), GPS & Pil sensörleri
    └── utils/                      # otaUpdater.js (Filesystem + fflate), idb.js, storage.js, torch.js
```

---

## 🚀 Kurulum & Derleme Adımları

### Gereksinimler
- **Node.js `>= 24`** (Capacitor 9 CLI uyumluluğu için)
- **Java 21 (Temurin)** & Android SDK (yalnızca yerelde APK derlemek için; bulut derleme için GitHub Actions yeterlidir)

### 1. Web / PWA Olarak Yerelde Çalıştırma

```bash
git clone https://github.com/batus80ef-ctrl/sonarguard.git
cd sonarguard
npm install
npm run dev
```

Üretim derlemesi ve önizleme:

```bash
npm run build
npm run preview -- --host
```

### 2. Android (Capacitor) Senkronizasyonu ve APK Derleme

```bash
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

Üretilen APK dosyası `android/app/build/outputs/apk/debug/app-debug.apk` konumunda oluşur.

### 3. Otomatik GitHub Actions CI/CD & OTA Yayını
`main` dalına yapılan her `push` işleminde [`.github/workflows/build-apk.yml`](.github/workflows/build-apk.yml) otomatik olarak:
1. Web uygulamasını `vite build` ile derler ve `npx cap sync android` çalıştırır.
2. Sabit `sonar-release.keystore` ile imzalı `SonarGuard-debug.apk` dosyasını üretir.
3. `dist/` klasörünü `ota-bundle.zip` ve `ota-update.json` ile birlikte **`ota-latest`** GitHub Release etiketi altında yayınlar.

---

## ⚠️ Önemli Not

> SonarGuard deneysel bir akustik sinyal işleme ve kişisel güvenlik/farkındalık aracıdır; tıbbi teşhis cihazı değildir. Ultrasonik performans cihazın hoparlör/mikrofon frekans tepkisine bağlı olarak değişiklik gösterebilir — en iyi sonuç için ilk kullanımda **"Kalibre Et"** butonunu çalıştırmanız önerilir.

## 📄 Lisans

Bu proje **MIT Lisansı** altında sunulmaktadır.
