import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Power,
  Sun,
  Moon,
  EyeOff,
  FlaskConical,
  Waves,
  BatteryCharging,
  Battery,
  AlertTriangle,
  ShieldCheck,
  Gauge,
  Activity,
  Volume2,
  Droplets,
  Heart,
  ChevronRight,
  FileText,
  Sparkles,
  Lock,
  Compass,
  Download,
  SlidersHorizontal,
  Smartphone,
} from 'lucide-react';

import { sonarEngine } from './engine/SonarEngine.js';
import {
  checkForOtaUpdate,
  applyOtaUpdate,
  CURRENT_VERSION_NAME,
} from './utils/otaUpdater.js';
import { RADAR_MODES, getModeMeta } from './constants/modes.js';
import { triggerHaptic } from './utils/haptics.js';
import { torchStrobe } from './utils/torch.js';
import { useDeviceSensors } from './hooks/useDeviceSensors.js';
import {
  appendTelemetryPoint,
  clearAudioClips,
  clearTelemetrySeries,
  loadTelemetrySeries,
  saveAudioClip,
} from './utils/idb.js';
import {
  loadSettings,
  saveSettings,
  loadEventLogs,
  saveEventLogs,
  loadContacts,
  saveContacts,
  loadCalibrationProfile,
  saveCalibrationProfile,
  loadPcgHistory,
  savePcgHistory,
  buildEmergencyMessage,
} from './utils/storage.js';

import ActivityRings from './components/ActivityRings.jsx';
import AzimuthCompass from './components/AzimuthCompass.jsx';
import RadarCanvas from './components/RadarCanvas.jsx';
import WaterfallCanvas from './components/WaterfallCanvas.jsx';
import SpectrumCanvas from './components/SpectrumCanvas.jsx';
import BottomNav from './components/BottomNav.jsx';
import ModeSelectorView from './components/ModeSelectorView.jsx';
import EventLogView from './components/EventLogView.jsx';
import SettingsCalibrationView from './components/SettingsCalibrationView.jsx';
import EmergencyModal from './components/EmergencyModal.jsx';
import OledNightShield from './components/OledNightShield.jsx';
import SimulatorDrawer from './components/SimulatorDrawer.jsx';
import PermissionBanner from './components/PermissionBanner.jsx';
import PcgScannerModal from './components/PcgScannerModal.jsx';
import HealthReportSheet from './components/HealthReportSheet.jsx';
import BlackBoxReplayModal from './components/BlackBoxReplayModal.jsx';

export default function App() {
  const [activeTab, setActiveTab] = useState('radar');
  const [activeMode, setActiveMode] = useState('fall');
  const [isRunning, setIsRunning] = useState(false);
  const [permissionError, setPermissionError] = useState(null);

  // Persisted settings & real user records
  const [settings, setSettings] = useState(() => loadSettings());
  const [logs, setLogs] = useState(() => loadEventLogs());
  const [contacts, setContacts] = useState(() => loadContacts());
  const [calibrationProfile, setCalibrationProfile] = useState(() => loadCalibrationProfile());
  const [pcgHistory, setPcgHistory] = useState(() => loadPcgHistory());

  // IndexedDB real 5-second time-series
  const [sleepSeries, setSleepSeries] = useState([]);
  const [deskSeries, setDeskSeries] = useState([]);

  // Overlays & modals
  const [oledShieldActive, setOledShieldActive] = useState(false);
  const [silentBreachLogged, setSilentBreachLogged] = useState(false);
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [pcgOpen, setPcgOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [replayEvent, setReplayEvent] = useState(null);
  const [emergencyState, setEmergencyState] = useState(null);
  const [toast, setToast] = useState(null);
  const [unreadLogs, setUnreadLogs] = useState(0);

  // Calibration state
  const [isCalibrating, setIsCalibrating] = useState(false);
  const [calibrationProgress, setCalibrationProgress] = useState(null);

  // V8 UI: Spatial Radar vs Breathing (BPM) quick focus + Wake Lock + OTA Update
  const [radarViewMode, setRadarViewMode] = useState('spatial');
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [otaUpdate, setOtaUpdate] = useState(null);
  const [otaStatus, setOtaStatus] = useState(null);

  // Real session stats for Apple Health Activity Rings
  const [sessionStats, setSessionStats] = useState({
    protectionSeconds: 0,
    calmnessPct: null,
    regularityPct: null,
  });
  const calmAccumRef = useRef({ sum: 0, count: 0, regSum: 0 });
  const radarWasRunningBeforePcgRef = useRef(false);
  const wakeLockRef = useRef(null);
  const lastWatchdogAlertRef = useRef(0);

  // Smart Desk state
  const [deskState, setDeskState] = useState({
    focusSeconds: 0,
    sedentarySeconds: 0,
    isPresent: false,
    ergonomicBreakDue: false,
  });

  const metricsRef = useRef({
    microScore: 0,
    rapidDopplerScore: 0,
    lowFreqImpactScore: 0,
    dopplerScore: 0,
    usingWorklet: false,
    isSweeping: false,
    signalLocked: false,
    hardwareResponse: [],
    chirpBandLabel: '17.50–19.50k',
    clapCount: 0,
    sampleRate: 48000,
    audioChannelMode: 'mono',
    mtiCalibrated: false,
    cirCalibrating: false,
    cfarActive: false,
    carrierFreq: 17750,
    lockState: 'idle',
    lockedSnrDb: null,
    ambientDbfs: null,
    emaAmbientDbfs: null,
    snrDb: null,
    signalQualityPct: 0,
    deltaFHz: 0,
    velocityCmS: 0,
    signedVelocityCmS: 0,
    motionDirection: 'stationary',
    distanceMeters: null,
    distanceConfidence: null,
    measuredAngleDeg: null,
    doaConfidence: 0,
    trackedTargets: [],
    breathingRpm: null,
    breathingAmplitudeMm: 0,
    breathingWarmupSec: 15,
    breathingSqi: 0,
    breathingStatusMessage: 'Sinyal Yetersiz — Göğüs Hizasında Sabitleyin',
    adcClipping: false,
    peakAmp: 0,
    chirpGain: 0.24,
    peakSnrDb: 0,
    stillnessSec: 0,
    deskPresent: false,
    spectrum: new Float32Array(128),
    waveform: new Float32Array(120),
    binResolutionHz: 2.93,
    impactState: 'idle',
    impactAnalysisRemainingSec: 0,
    acousticLabel: 'Radar Beklemede • Başlatmak için dokunun',
    acousticTone: 'idle',
  });

  const [liveMetrics, setLiveMetrics] = useState({
    microScore: 0,
    rapidDopplerScore: 0,
    lowFreqImpactScore: 0,
    dopplerScore: 0,
    usingWorklet: false,
    isSweeping: false,
    signalLocked: false,
    hardwareResponse: [],
    chirpBandLabel: '17.50–19.50k',
    clapCount: 0,
    sampleRate: 48000,
    audioChannelMode: 'mono',
    mtiCalibrated: false,
    cirCalibrating: false,
    cfarActive: false,
    carrierFreq: 17750,
    lockState: 'idle',
    lockedSnrDb: null,
    ambientDbfs: null,
    emaAmbientDbfs: null,
    snrDb: null,
    signalQualityPct: 0,
    deltaFHz: 0,
    velocityCmS: 0,
    signedVelocityCmS: 0,
    motionDirection: 'stationary',
    distanceMeters: null,
    distanceConfidence: null,
    measuredAngleDeg: null,
    doaConfidence: 0,
    trackedTargets: [],
    breathingRpm: null,
    breathingAmplitudeMm: 0,
    breathingWarmupSec: 15,
    breathingSqi: 0,
    breathingStatusMessage: 'Sinyal Yetersiz — Göğüs Hizasında Sabitleyin',
    adcClipping: false,
    peakAmp: 0,
    chirpGain: 0.24,
    peakSnrDb: 0,
    stillnessSec: 0,
    impactState: 'idle',
    impactAnalysisRemainingSec: 0,
    acousticLabel: 'Radar Beklemede • Başlatmak için dokunun',
    acousticTone: 'idle',
  });

  const lastTriggerRef = useRef(0);
  const activeModeMeta = useMemo(() => getModeMeta(activeMode), [activeMode]);
  const primaryContact = useMemo(
    () => contacts.find((c) => c.isPrimary) || contacts[0] || null,
    [contacts]
  );
  const latestPcg = pcgHistory[0] || null;

  // Apply Apple HIG Light/Dark class
  useEffect(() => {
    const root = document.documentElement;
    const isDark = settings.theme === 'dark';
    root.classList.toggle('dark', isDark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#000000' : '#F2F2F7');
    }
  }, [settings.theme]);

  useEffect(() => {
    loadTelemetrySeries('sleep', 60).then(setSleepSeries);
    loadTelemetrySeries('desk', 60).then(setDeskSeries);
    checkForOtaUpdate().then((update) => {
      if (update) setOtaUpdate(update);
    });
  }, []);

  // Screen Wake Lock + AudioContext recovery on visibility change
  useEffect(() => {
    const acquireWakeLock = async () => {
      if (!isRunning || !('wakeLock' in navigator)) return;
      try {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
        setWakeLockActive(true);
        wakeLockRef.current.addEventListener?.('release', () => setWakeLockActive(false));
      } catch {
        setWakeLockActive(false);
      }
    };

    if (isRunning) {
      acquireWakeLock();
    } else if (wakeLockRef.current) {
      wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
      setWakeLockActive(false);
    }

    const onVisChange = () => {
      if (document.visibilityState === 'visible' && isRunning) {
        sonarEngine.recoverAudioContext();
        acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [isRunning]);

  useEffect(() => {
    sonarEngine.configure({
      carrierFreq: settings.carrierFreq,
      fftSize: settings.fftSize,
      noiseFloor: settings.noiseFloor,
      carrierGain: settings.carrierGain,
      micSpacingCm: settings.micSpacingCm ?? 14.5,
      devicePlacement: settings.devicePlacement || 'portrait',
      roomTempC: settings.roomTempC ?? 20,
    });
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveEventLogs(logs);
  }, [logs]);

  useEffect(() => {
    saveContacts(contacts);
  }, [contacts]);

  useEffect(() => {
    savePcgHistory(pcgHistory);
  }, [pcgHistory]);

  const showToast = useCallback((message, tone = 'info') => {
    setToast({ message, tone, id: Date.now() });
  }, []);

  // 500 ms AudioContext Watchdog: alerts user immediately if OS suspends audio in background
  useEffect(() => {
    if (!isRunning) return;
    const watchdog = setInterval(async () => {
      const state = sonarEngine.getAudioContextState();
      if (state !== 'running') {
        const recovered = await sonarEngine.recoverAudioContext();
        if (!recovered && Date.now() - lastWatchdogAlertRef.current > 5000) {
          lastWatchdogAlertRef.current = Date.now();
          triggerHaptic('warning', settings.hapticsEnabled);
          sonarEngine.playBeep(680, 0.18, 0.25);
          showToast('Ses motoru arka planda askıya alındı — Radarı ön planda tutun.', 'warning');
        }
      }
    }, 500);
    return () => clearInterval(watchdog);
  }, [isRunning, settings.hapticsEnabled, showToast]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const captureAndStoreAudio = useCallback(async (eventId) => {
    const clip = await sonarEngine.recordEvidenceClip(5500);
    if (clip && clip.blob) {
      await saveAudioClip(eventId, clip.blob, clip.mimeType);
      setLogs((prev) =>
        prev.map((item) => (item.id === eventId ? { ...item, hasAudioEvidence: true } : item))
      );
    }
  }, []);

  const appendLog = useCallback(
    ({ modeId, title, severity, dopplerScore, impactScore, velocityCmS, gForce, location }) => {
      const meta = getModeMeta(modeId);
      const now = new Date();
      const id = `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const messagePreview = buildEmergencyMessage({
        modeLabel: meta.name,
        eventTitle: title,
        dopplerScore,
        impactScore,
        velocityCmS,
        gForce,
        contactName: primaryContact?.name,
        location,
      });

      const entry = {
        id,
        timestamp: now.toISOString(),
        timeFormatted: now.toLocaleTimeString('tr-TR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        mode: modeId,
        modeLabel: meta.name,
        title,
        severity,
        dopplerScore,
        impactScore,
        velocityCmS,
        gForce,
        location: location || null,
        hasAudioEvidence: false,
        replaySnapshot: {
          angleDeg: metricsRef.current.measuredAngleDeg ?? 0,
          distanceMeters: metricsRef.current.distanceMeters ?? 1.45,
          snrDb: metricsRef.current.snrDb ?? 0,
        },
        messagePreview,
      };

      setLogs((prev) => [entry, ...prev].slice(0, 150));
      setUnreadLogs((n) => n + 1);
      return entry;
    },
    [primaryContact]
  );

  // Real Hardware Sensors Hook: High-G enters Layer 3 5-second stillness check instead of immediate false alarm
  const sensors = useDeviceSensors({
    onHighGForce: (g) => {
      if (!isRunning || activeMode !== 'fall' || emergencyState) return;
      sonarEngine.registerHardwareImpact(g);
    },
  });

  const triggerFallEmergency = useCallback(
    async (dopplerScore, impactScore, gForce = null) => {
      if (emergencyState) return;
      triggerHaptic('critical', settings.hapticsEnabled);
      sonarEngine.playBeep(920, 0.2, 0.28);

      const initialEvent = appendLog({
        modeId: 'fall',
        title:
          gForce !== null
            ? `Doğrulanmış Düşme (${gForce.toFixed(2)} g + 5 sn Hareketsizlik)`
            : 'Doğrulanmış Düşme (Kütle Darbesi + 5 sn Hareketsizlik)',
        severity: 'critical',
        dopplerScore,
        impactScore,
        velocityCmS: metricsRef.current.velocityCmS,
        gForce,
        location: sensors.location.lat ? sensors.location : null,
      });

      captureAndStoreAudio(initialEvent.id);

      setEmergencyState({
        phase: 'countdown',
        eventId: initialEvent.id,
        secondsLeft: settings.fallCountdownSeconds || 15,
        dopplerScore,
        impactScore,
        gForce,
        velocityCmS: metricsRef.current.velocityCmS,
        location: sensors.location.lat ? sensors.location : null,
        messagePreview: initialEvent.messagePreview,
      });

      const freshLoc = await sensors.fetchCurrentLocation();
      if (freshLoc && freshLoc.lat !== null) {
        const updatedMsg = buildEmergencyMessage({
          modeLabel: 'Yaşam & Düşme Radarı',
          eventTitle: initialEvent.title,
          dopplerScore,
          impactScore,
          velocityCmS: metricsRef.current.velocityCmS,
          gForce,
          contactName: primaryContact?.name,
          location: freshLoc,
        });
        setEmergencyState((prev) =>
          prev && prev.eventId === initialEvent.id
            ? { ...prev, location: freshLoc, messagePreview: updatedMsg }
            : prev
        );
        setLogs((prev) =>
          prev.map((l) =>
            l.id === initialEvent.id ? { ...l, location: freshLoc, messagePreview: updatedMsg } : l
          )
        );
      }
    },
    [
      emergencyState,
      settings.hapticsEnabled,
      settings.fallCountdownSeconds,
      appendLog,
      captureAndStoreAudio,
      sensors,
      primaryContact,
    ]
  );

  const triggerShieldBreach = useCallback(
    async (dopplerScore, impactScore) => {
      const loc = sensors.location.lat ? sensors.location : null;
      const entry = appendLog({
        modeId: 'shield',
        title: settings.shieldSilentMode
          ? 'Gizli Oda İhlali (Sessiz Mod + Ses Kanıtı)'
          : 'Oda İhlali — Caydırıcı Siren & Flaş Aktif',
        severity: 'critical',
        dopplerScore,
        impactScore,
        velocityCmS: metricsRef.current.velocityCmS,
        gForce: sensors.gForceRef.current,
        location: loc,
      });

      captureAndStoreAudio(entry.id);

      if (settings.shieldSilentMode) {
        setSilentBreachLogged(true);
        setOledShieldActive(true);
        triggerHaptic('warning', settings.hapticsEnabled);
        showToast('Sessiz Kalkan: İhlal siyah ekranda ve ses kanıtıyla kaydedildi.', 'warning');
      } else {
        triggerHaptic('critical', settings.hapticsEnabled);
        sonarEngine.startSiren();
        if (settings.shieldTorchStrobe) {
          torchStrobe.startStrobe();
        }
        setEmergencyState({
          phase: 'siren',
          eventId: entry.id,
          dopplerScore,
          impactScore,
          location: loc,
          messagePreview: entry.messagePreview,
        });
      }
    },
    [
      sensors,
      appendLog,
      settings.shieldSilentMode,
      settings.shieldTorchStrobe,
      settings.hapticsEnabled,
      captureAndStoreAudio,
      showToast,
    ]
  );

  const handleToggleRadar = async () => {
    triggerHaptic('tap', settings.hapticsEnabled);

    if (isRunning) {
      sonarEngine.stop();
      torchStrobe.stopStrobe();
      setIsRunning(false);
      setLiveMetrics((prev) => ({
        ...prev,
        impactState: 'idle',
        acousticLabel: 'Radar Beklemede • Başlatmak için dokunun',
        acousticTone: 'idle',
      }));
      showToast('Akustik radar durduruldu.', 'info');
      return;
    }

    if (sensors.motion.permissionRequired) {
      await sensors.requestMotionPermission();
    }

    const res = await sonarEngine.start();
    if (res.ok) {
      setIsRunning(true);
      setPermissionError(null);
      calmAccumRef.current = { sum: 0, count: 0, regSum: 0 };
      setSessionStats({ protectionSeconds: 0, calmnessPct: 100, regularityPct: 100 });
      showToast(
        `4 aşamalı akıllı radar aktif (${(settings.carrierFreq / 1000).toFixed(2)} kHz).`,
        'info'
      );
    } else {
      setIsRunning(false);
      setPermissionError(res.error || 'PermissionDenied');
      showToast('Gerçek sensör verisi için mikrofon izni gerekli.', 'warning');
    }
  };

  // Open 20-second PCG Scanner (automatically disables ultrasonic carrier while scanning chest)
  const handleOpenPcgScanner = () => {
    triggerHaptic('tap', settings.hapticsEnabled);
    radarWasRunningBeforePcgRef.current = isRunning;
    if (isRunning) {
      sonarEngine.stop();
      setIsRunning(false);
    }
    setPcgOpen(true);
  };

  const handleClosePcgScanner = async () => {
    setPcgOpen(false);
    if (radarWasRunningBeforePcgRef.current) {
      radarWasRunningBeforePcgRef.current = false;
      const res = await sonarEngine.start();
      if (res.ok) setIsRunning(true);
    }
  };

  const handleCancelEmergency = useCallback(
    (source) => {
      triggerHaptic('tap', settings.hapticsEnabled);
      sonarEngine.stopSiren();
      sonarEngine.resetClapDetector();
      torchStrobe.stopStrobe();
      setEmergencyState(null);
      showToast(
        source === 'clap'
          ? 'Ardışık 2 alkış / güçlü sesle alarm iptal edildi. Güvendesiniz.'
          : 'Acil durum geri sayımı iptal edildi.',
        'info'
      );
    },
    [settings.hapticsEnabled, showToast]
  );

  // 60 FPS Real DSP Analysis Loop with 4-Stage Fall Verification
  useEffect(() => {
    if (!isRunning) return;
    let rafId = null;
    let lastUiSync = 0;

    const tick = (now) => {
      const frame = sonarEngine.analyzeFrame({
        fallSensitivity: settings.sensitivities?.fall ?? 72,
        countdownActive: emergencyState?.phase === 'countdown',
        imuSteady: sensors.imuSteadyRef.current,
      });
      metricsRef.current = frame;

      // Built-in 2-Clap / Strong Sound Pulse Hands-Free Cancel
      if (frame.doubleClapCancel && emergencyState?.phase === 'countdown') {
        handleCancelEmergency('clap');
      }

      const frameCalm = Math.max(0, 100 - frame.dopplerScore);
      const frameReg =
        frame.breathingRpm !== null && frame.breathingRpm > 0
          ? 92
          : Math.max(20, 100 - frame.rapidDopplerScore);
      calmAccumRef.current.sum += frameCalm;
      calmAccumRef.current.regSum += frameReg;
      calmAccumRef.current.count += 1;

      if (now - lastUiSync > 160) {
        lastUiSync = now;
        setLiveMetrics({
          microScore: frame.microScore,
          rapidDopplerScore: frame.rapidDopplerScore,
          lowFreqImpactScore: frame.lowFreqImpactScore,
          dopplerScore: frame.dopplerScore,
          usingWorklet: frame.usingWorklet,
          isSweeping: frame.isSweeping,
          signalLocked: frame.signalLocked,
          hardwareResponse: frame.hardwareResponse,
          chirpBandLabel: frame.chirpBandLabel,
          clapCount: frame.clapCount || 0,
          sampleRate: frame.sampleRate,
          audioChannelMode: frame.audioChannelMode,
          mtiCalibrated: frame.mtiCalibrated,
          cirCalibrating: frame.cirCalibrating,
          cfarActive: frame.cfarActive,
          carrierFreq: frame.carrierFreq,
          lockState: frame.lockState,
          lockedSnrDb: frame.lockedSnrDb,
          ambientDbfs: frame.ambientDbfs,
          emaAmbientDbfs: frame.emaAmbientDbfs,
          snrDb: frame.snrDb,
          signalQualityPct: frame.signalQualityPct,
          deltaFHz: frame.deltaFHz,
          velocityCmS: frame.velocityCmS,
          signedVelocityCmS: frame.signedVelocityCmS,
          motionDirection: frame.motionDirection,
          distanceMeters: frame.distanceMeters,
          distanceConfidence: frame.distanceConfidence,
          measuredAngleDeg: frame.measuredAngleDeg,
          doaConfidence: frame.doaConfidence,
          trackedTargets: frame.trackedTargets,
          breathingRpm: frame.breathingRpm,
          breathingAmplitudeMm: frame.breathingAmplitudeMm,
          breathingWarmupSec: frame.breathingWarmupSec,
          breathingSqi: frame.breathingSqi,
          breathingLocked: frame.breathingLocked,
          breathingStatusMessage:
            frame.breathingStatusMessage || 'Sinyal Yetersiz — Göğüs Hizasında Sabitleyin',
          adcClipping: Boolean(frame.adcClipping),
          peakAmp: frame.peakAmp || 0,
          chirpGain: frame.chirpGain ?? 0.24,
          peakSnrDb: frame.peakSnrDb ?? 0,
          stillnessSec: frame.stillnessSec,
          impactState: frame.impactState,
          impactAnalysisRemainingSec: frame.impactAnalysisRemainingSec,
          acousticLabel: frame.acousticLabel,
          acousticTone: frame.acousticTone,
        });
      }

      const cooldownPassed = Date.now() - lastTriggerRef.current > 6000;
      const shieldSensitivity = settings.sensitivities?.shield ?? 78;
      const shieldThreshold = Math.max(30, 108 - shieldSensitivity * 0.72);

      if (cooldownPassed && !emergencyState) {
        // FALL MODE: Only triggers after all 3 acoustic/stillness layers confirm!
        if (activeMode === 'fall' && frame.confirmedFallEvent) {
          lastTriggerRef.current = Date.now();
          triggerFallEmergency(
            frame.confirmedFallEvent.dopplerScore,
            frame.confirmedFallEvent.impactScore,
            frame.confirmedFallEvent.gForce
          );
        } else if (activeMode === 'shield' && frame.rapidDopplerScore > shieldThreshold) {
          lastTriggerRef.current = Date.now();
          triggerShieldBreach(frame.rapidDopplerScore, frame.lowFreqImpactScore);
        } else if (
          activeMode === 'sleep' &&
          frame.stillnessSec > (settings.sleepPauseThresholdSec || 20) &&
          frame.breathingRpm === 0
        ) {
          lastTriggerRef.current = Date.now();
          triggerHaptic('warning', settings.hapticsEnabled);
          sonarEngine.playBeep(660, 0.25, 0.2);
          appendLog({
            modeId: 'sleep',
            title: 'Uzun Süreli Solunum / Hareket Duraklaması',
            severity: 'warning',
            dopplerScore: frame.microScore,
            impactScore: 0,
            velocityCmS: frame.velocityCmS,
            gForce: null,
          });
          showToast('Uyku Monitörü: Solunum/hareket duraklaması tespit edildi!', 'warning');
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    isRunning,
    activeMode,
    settings,
    emergencyState,
    triggerFallEmergency,
    triggerShieldBreach,
    appendLog,
    showToast,
  ]);

  // 1-Second Ticker: Activity Rings, Countdown, Smart Desk
  useEffect(() => {
    const interval = setInterval(() => {
      if (isRunning) {
        const acc = calmAccumRef.current;
        setSessionStats((prev) => ({
          protectionSeconds: prev.protectionSeconds + 1,
          calmnessPct: acc.count > 0 ? acc.sum / acc.count : prev.calmnessPct,
          regularityPct: acc.count > 0 ? acc.regSum / acc.count : prev.regularityPct,
        }));
      }

      setEmergencyState((prev) => {
        if (!prev || prev.phase !== 'countdown') return prev;
        if (prev.secondsLeft <= 1) {
          sonarEngine.startSiren();
          triggerHaptic('critical', settings.hapticsEnabled);
          return { ...prev, phase: 'dispatched', secondsLeft: 0 };
        }
        sonarEngine.playBeep(780 + (15 - prev.secondsLeft) * 20, 0.1, 0.22);
        triggerHaptic('countdownTick', settings.hapticsEnabled);
        return { ...prev, secondsLeft: prev.secondsLeft - 1 };
      });

      if (isRunning && activeMode === 'desk') {
        const present = metricsRef.current.deskPresent;
        const micro = metricsRef.current.microScore;
        setDeskState((prev) => {
          const nextFocus = present ? prev.focusSeconds + 1 : prev.focusSeconds;
          const nextSedentary = present && micro < 48 ? prev.sedentarySeconds + 1 : 0;
          const breakLimitSec = (settings.deskBreakMinutes || 45) * 60;
          const hitBreak = !prev.ergonomicBreakDue && nextSedentary >= breakLimitSec;

          if (hitBreak) {
            triggerHaptic('warning', settings.hapticsEnabled);
            sonarEngine.playBeep(520, 0.25, 0.2);
            showToast('45 dakikadır hareketsizsiniz — Su & ergonomi molası zamanı!', 'warning');
          }

          return {
            focusSeconds: nextFocus,
            sedentarySeconds: nextSedentary,
            isPresent: present,
            ergonomicBreakDue: prev.ergonomicBreakDue || hitBreak,
          };
        });
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [isRunning, activeMode, settings.hapticsEnabled, settings.deskBreakMinutes, showToast]);

  // 5-Second Real IndexedDB Time-Series Recorder
  useEffect(() => {
    if (!isRunning || (activeMode !== 'sleep' && activeMode !== 'desk')) return;
    const t = setInterval(async () => {
      const m = metricsRef.current;
      const point = {
        mode: activeMode,
        timestamp: Date.now(),
        timeLabel: new Date().toLocaleTimeString('tr-TR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        motion: Math.round(m.microScore),
        breathingRate: m.breathingRpm,
        pauseDetected: m.breathingRpm === 0 && m.microScore < 4,
      };
      await appendTelemetryPoint(point);
      if (activeMode === 'sleep') {
        setSleepSeries((prev) => [...prev.slice(-59), point]);
      } else {
        setDeskSeries((prev) => [...prev.slice(-59), point]);
      }
    }, 5000);
    return () => clearInterval(t);
  }, [isRunning, activeMode]);

  const handleSimulate = async (type) => {
    triggerHaptic('tap', settings.hapticsEnabled);
    if (type === 'fall') {
      setActiveMode('fall');
      setActiveTab('radar');
      triggerFallEmergency(91, 95, sensors.gForceRef.current);
    } else if (type === 'breach') {
      setActiveMode('shield');
      setActiveTab('radar');
      triggerShieldBreach(93, 44);
    } else if (type === 'apnea') {
      setActiveMode('sleep');
      appendLog({
        modeId: 'sleep',
        title: 'Solunum Duraklaması Test Uyarısı',
        severity: 'warning',
        dopplerScore: 3,
        impactScore: 0,
      });
      triggerHaptic('warning', settings.hapticsEnabled);
      sonarEngine.playBeep(640, 0.25, 0.22);
      showToast('Uyku Monitörü: Solunum duraklaması uyarısı tetiklendi!', 'warning');
    } else if (type === 'ergonomic_break') {
      setActiveMode('desk');
      setActiveTab('modes');
      setDeskState((prev) => ({
        ...prev,
        sedentarySeconds: (settings.deskBreakMinutes || 45) * 60,
        ergonomicBreakDue: true,
      }));
      triggerHaptic('warning', settings.hapticsEnabled);
      sonarEngine.playBeep(540, 0.22, 0.2);
      showToast('45 dk hareketsizlik: Su & ergonomi molası bildirimi!', 'warning');
    }
  };

  const handleStartCalibration = async () => {
    if (isCalibrating) return;
    triggerHaptic('tap', settings.hapticsEnabled);
    setIsCalibrating(true);
    try {
      const profile = await sonarEngine.runCalibration((prog) => {
        setCalibrationProgress(prog);
      });
      if (profile?.error) {
        setPermissionError(profile.error);
        showToast('Gerçek kalibrasyon için mikrofon izni gerekli.', 'warning');
        return;
      }
      setCalibrationProfile(profile);
      saveCalibrationProfile(profile);
      setSettings((prev) => ({
        ...prev,
        carrierFreq: profile.optimalFreq,
        noiseFloor: profile.noiseFloor,
      }));
      setIsRunning(true);
      triggerHaptic('calibrationDone', settings.hapticsEnabled);
      showToast(
        `Kalibrasyon tamamlandı: ${(profile.optimalFreq / 1000).toFixed(2)} kHz (Taban: ${profile.noiseFloor} dBFS)`,
        'info'
      );
    } finally {
      setIsCalibrating(false);
    }
  };

  const handleSelectMode = (modeId) => {
    triggerHaptic('modeSwitch', settings.hapticsEnabled);
    setActiveMode(modeId);
    setSilentBreachLogged(false);
  };

  const handleTabChange = (tab) => {
    triggerHaptic('tap', settings.hapticsEnabled);
    setActiveTab(tab);
    if (tab === 'logs') setUnreadLogs(0);
  };

  const handleClearSeries = async (mode) => {
    await clearTelemetrySeries(mode);
    if (mode === 'sleep') setSleepSeries([]);
    else setDeskSeries([]);
  };

  const handleClearLogs = async () => {
    setLogs([]);
    setUnreadLogs(0);
    await clearAudioClips();
  };

  const showChargingAdvisory =
    sensors.battery.supported &&
    sensors.battery.charging === false &&
    (activeMode === 'sleep' || activeMode === 'shield');

  const alertLevel =
    emergencyState?.phase === 'countdown' ||
    emergencyState?.phase === 'dispatched' ||
    emergencyState?.phase === 'siren'
      ? 'critical'
      : liveMetrics.impactState === 'analyzing_impact' || liveMetrics.rapidDopplerScore > 45
      ? 'warning'
      : 'normal';

  const islandBg =
    liveMetrics.acousticTone === 'analyzing'
      ? 'bg-[#FF9500] text-white'
      : liveMetrics.acousticTone === 'warning'
      ? 'bg-[#FF9500]/15 text-[#C93400] dark:text-[#FF9500] border border-[#FF9500]/30'
      : liveMetrics.acousticTone === 'info'
      ? 'bg-[#007AFF]/12 text-[#007AFF] border border-[#007AFF]/25'
      : 'bg-[#1C1C1E] dark:bg-[#2C2C2E] text-white';

  return (
    <div className="min-h-screen bg-[#F2F2F7] dark:bg-[#000000] text-[#1C1C1E] dark:text-[#F2F2F7] flex flex-col transition-colors duration-200">
      {/* iOS 18+ Frosted Glass Top Navigation Bar */}
      <header className="sticky top-0 z-30 safe-top ios-glass-bar border-b">
        <div className="max-w-md mx-auto px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-[#007AFF] flex items-center justify-center shadow-sm shrink-0">
              <Waves className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="text-sm font-extrabold tracking-tight text-[#1C1C1E] dark:text-white truncate">
                  SonarGuard
                </h1>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase ${
                    isRunning
                      ? 'bg-[#34C759]/15 text-[#248A3D] dark:text-[#34C759]'
                      : 'bg-black/[0.06] dark:bg-white/[0.1] text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {isRunning ? 'CANLI' : 'HAZIR'}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>v{CURRENT_VERSION_NAME}</span>
                <span>•</span>
                {wakeLockActive && (
                  <>
                    <span className="text-[#34C759] font-semibold">Ekran Açık</span>
                    <span>•</span>
                  </>
                )}
                {sensors.battery.supported ? (
                  <span className="inline-flex items-center gap-0.5 font-semibold">
                    {sensors.battery.charging ? (
                      <BatteryCharging className="w-3 h-3 text-[#34C759]" />
                    ) : (
                      <Battery className="w-3 h-3" />
                    )}
                    %{sensors.battery.level}
                  </span>
                ) : (
                  <span>Pil sensörü yok</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center p-0.5 rounded-xl bg-black/[0.06] dark:bg-white/[0.1]">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap', settings.hapticsEnabled);
                  setSettings((prev) => ({ ...prev, theme: 'light' }));
                }}
                className={`p-1.5 rounded-lg transition active:scale-[0.98] ${
                  settings.theme === 'light'
                    ? 'bg-white text-[#FF9500] shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
                title="Açık (Beyaz) Mod"
              >
                <Sun className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap', settings.hapticsEnabled);
                  setSettings((prev) => ({ ...prev, theme: 'dark' }));
                }}
                className={`p-1.5 rounded-lg transition active:scale-[0.98] ${
                  settings.theme === 'dark'
                    ? 'bg-[#2C2C2E] text-[#007AFF] shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
                title="Koyu Mod"
              >
                <Moon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap', settings.hapticsEnabled);
                  setOledShieldActive(true);
                }}
                className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 active:scale-[0.98] transition"
                title="OLED Gece Kalkanı"
              >
                <EyeOff className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap', settings.hapticsEnabled);
                setReportOpen(true);
              }}
              className="p-2 rounded-xl bg-black/[0.06] dark:bg-white/[0.1] text-[#007AFF] active:scale-[0.98] transition"
              title="Sağlık & Güvenlik Raporu (PDF)"
            >
              <FileText className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap', settings.hapticsEnabled);
                setSimulatorOpen(true);
              }}
              className="p-2 rounded-xl bg-black/[0.06] dark:bg-white/[0.1] text-[#007AFF] active:scale-[0.98] transition"
              title="Alarm & Akış Test Paneli"
            >
              <FlaskConical className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Toast Notification Banner */}
      {toast && (
        <div className="fixed top-16 inset-x-0 z-50 px-4 pointer-events-none">
          <div className="max-w-md mx-auto ios-card rounded-2xl px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 shadow-lg">
            {toast.tone === 'warning' ? (
              <AlertTriangle className="w-4 h-4 text-[#FF9500] shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-[#34C759] shrink-0" />
            )}
            <span className="text-[#1C1C1E] dark:text-white">{toast.message}</span>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 w-full max-w-md mx-auto px-4 pt-3 pb-24 space-y-3.5">
        {/* OTA In-Place Update Banner */}
        {otaUpdate && (
          <div className="ios-card rounded-2xl px-3.5 py-2.5 border-[#007AFF]/30 bg-[#007AFF]/[0.08] flex items-center justify-between gap-2.5 text-xs">
            <div className="min-w-0">
              <div className="font-bold text-[#007AFF] truncate">
                Yeni Sürüm Hazır (v{otaUpdate.versionName})
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                {otaStatus || 'Kalıcı OTA — Uygulamayı silmeden tek dokunuşla güncelleyin'}
              </div>
            </div>
            <button
              type="button"
              disabled={Boolean(otaStatus)}
              onClick={async () => {
                triggerHaptic('tap', settings.hapticsEnabled);
                const res = await applyOtaUpdate(otaUpdate, (msg) => setOtaStatus(msg));
                if (res?.mode === 'ota-persistent') {
                  showToast('Kalıcı OTA kuruldu! Yeni sürüm için uygulamayı yeniden başlatın.', 'info');
                  setTimeout(() => window.location.reload(), 1200);
                } else {
                  setOtaStatus(null);
                }
              }}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#007AFF] text-white font-bold text-[11px] active:scale-[0.98] transition disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              {otaStatus ? 'Kuruluyor' : 'Güncelle'}
            </button>
          </div>
        )}

        {/* Dynamic Island-Style Live Acoustic Classifier Pill + Auto-Lock Badge */}
        <div className="flex flex-col items-center gap-1.5">
          <div
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[11px] font-semibold shadow-sm transition-all tabular-nums max-w-full ${islandBg}`}
          >
            <Sparkles
              className={`w-3.5 h-3.5 shrink-0 ${
                liveMetrics.acousticTone === 'analyzing' ? 'animate-spin' : ''
              }`}
            />
            <span className="truncate">{liveMetrics.acousticLabel}</span>
          </div>

          {isRunning && liveMetrics.adcClipping && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FF3B30] text-white text-[10px] font-bold tabular-nums animate-pulse">
              <AlertTriangle className="w-3 h-3" />
              ADC Clipping ({liveMetrics.peakAmp?.toFixed(2)}) — Chirp kazancı kısıldı
            </div>
          )}

          {isRunning && !sensors.motion.isSteady && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FF3B30]/12 text-[#FF3B30] text-[10px] font-bold">
              <Smartphone className="w-3 h-3" />
              Cihaz Hareket Halinde (IMU) — Ölçüm için sabit bırakın
            </div>
          )}

          {isRunning && liveMetrics.signalLocked && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#34C759]/12 text-[#248A3D] dark:text-[#34C759] text-[10px] font-bold tabular-nums">
              <Lock className="w-3 h-3" />
              Frekans Kilitlendi • {(liveMetrics.carrierFreq / 1000).toFixed(2)} kHz • SNR +
              {Math.round(liveMetrics.snrDb || 0)} dB
            </div>
          )}

          {isRunning && (
            <div
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                liveMetrics.audioChannelMode === 'stereo'
                  ? 'bg-[#007AFF]/12 text-[#007AFF]'
                  : 'bg-[#FF9500]/12 text-[#C93400] dark:text-[#FF9500]'
              }`}
            >
              {liveMetrics.audioChannelMode === 'stereo'
                ? `Stereo Dizi DoA Aktif (2 Kanal • d=${(settings.micSpacingCm ?? 14.5).toFixed(1)} cm)`
                : 'Tek Mikrofon (Mono) • Mesafe & Hız Aktif'}
            </div>
          )}
        </div>

        {/* Compact Live Diagnostic HUD Strip: Tepe SNR, Seçili Bant, Solunum SQI, IMU */}
        <div className="ios-card rounded-2xl px-2.5 py-2 grid grid-cols-4 gap-1.5 text-center tabular-nums">
          <div className="min-w-0">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
              Tepe SNR
            </div>
            <div className="text-[11px] font-extrabold text-[#1C1C1E] dark:text-white truncate">
              {isRunning ? `+${Math.round(liveMetrics.peakSnrDb ?? liveMetrics.snrDb ?? 0)} dB` : '—'}
            </div>
          </div>
          <div className="min-w-0 border-l border-black/[0.06] dark:border-white/[0.08] pl-1">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
              Seçili Bant
            </div>
            <div className="text-[11px] font-extrabold text-[#007AFF] truncate">
              {(liveMetrics.chirpBandLabel || '17.50–19.50k').replace('k', ' kHz')}
            </div>
          </div>
          <div className="min-w-0 border-l border-black/[0.06] dark:border-white/[0.08] pl-1">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
              Solunum SQI
            </div>
            <div
              className={`text-[11px] font-extrabold truncate ${
                (liveMetrics.breathingSqi ?? 0) >= 60
                  ? 'text-[#34C759]'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {isRunning ? `%${liveMetrics.breathingSqi ?? 0}` : '—'}
            </div>
          </div>
          <div className="min-w-0 border-l border-black/[0.06] dark:border-white/[0.08] pl-1">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
              IMU
            </div>
            <div
              className={`text-[11px] font-extrabold truncate ${
                sensors.motion.isSteady ? 'text-[#34C759]' : 'text-[#FF3B30]'
              }`}
            >
              {sensors.motion.isSteady ? 'Sabit' : 'Hareketli'}
            </div>
          </div>
        </div>

        {/* Smart iOS Charging Advisory Banner */}
        {showChargingAdvisory && (
          <div className="ios-card rounded-2xl px-3.5 py-2.5 border-[#FF9500]/30 bg-[#FF9500]/[0.08] flex items-center gap-2.5 text-xs">
            <BatteryCharging className="w-4 h-4 text-[#FF9500] shrink-0" />
            <span className="text-[#1C1C1E] dark:text-amber-100 font-medium leading-snug">
              Kesintisiz gece koruması için cihazı şarja takmanız önerilir (Pil: %
              {sensors.battery.level}).
            </span>
          </div>
        )}

        {activeTab === 'radar' && (
          <>
            <PermissionBanner errorCode={permissionError} onRetryMic={handleToggleRadar} />

            {/* Clean iOS Segmented Mode Switch: Mekansal Radar vs Solunum (BPM) */}
            <div className="p-1 rounded-2xl bg-black/[0.06] dark:bg-white/[0.1] grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap', settings.hapticsEnabled);
                  setRadarViewMode('spatial');
                }}
                className={`py-2 px-3 rounded-xl text-xs font-bold transition active:scale-[0.98] ${
                  radarViewMode === 'spatial'
                    ? 'bg-white dark:bg-[#2C2C2E] text-[#007AFF] shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Mekansal Radar
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap', settings.hapticsEnabled);
                  setRadarViewMode('breathing');
                }}
                className={`py-2 px-3 rounded-xl text-xs font-bold transition active:scale-[0.98] ${
                  radarViewMode === 'breathing'
                    ? 'bg-white dark:bg-[#2C2C2E] text-[#34C759] shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Solunum (BPM)
              </button>
            </div>

            {/* Primary Control Bar: Start/Stop + 2-Second Quick Frequency Sweep Calibration */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleToggleRadar}
                className={`col-span-2 py-3.5 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition active:scale-[0.98] ${
                  isRunning
                    ? 'bg-[#FF3B30]/12 text-[#FF3B30]'
                    : 'bg-[#007AFF] text-white shadow-md shadow-[#007AFF]/25'
                }`}
              >
                <Power className="w-4 h-4" />
                {isRunning ? 'Radarı Durdur' : 'Radarı Başlat'}
              </button>
              <button
                type="button"
                onClick={handleStartCalibration}
                disabled={isCalibrating}
                className="py-3.5 px-2 rounded-2xl ios-card font-bold text-xs text-[#007AFF] flex items-center justify-center gap-1.5 transition active:scale-[0.98] disabled:opacity-60"
                title="2 saniyelik otomatik frekans taraması"
              >
                <SlidersHorizontal className={`w-3.5 h-3.5 ${isCalibrating ? 'animate-spin' : ''}`} />
                {isCalibrating ? `${calibrationProgress?.progress ?? 0}%` : 'Kalibre Et'}
              </button>
            </div>

            {/* Dedicated Breathing (BPM) Focus View */}
            {radarViewMode === 'breathing' && (
              <>
                <div className="ios-card rounded-3xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Canlı Ultrasonik Solunum (I/Q Faz)
                      </div>
                      <div className="text-3xl font-black tabular-nums text-[#34C759] mt-0.5">
                        {!isRunning
                          ? 'Hazır'
                          : liveMetrics.breathingRpm !== null && (liveMetrics.breathingSqi ?? 0) >= 60
                          ? `${liveMetrics.breathingRpm} BPM`
                          : '—'}
                      </div>
                      {isRunning &&
                        (liveMetrics.breathingRpm === null || (liveMetrics.breathingSqi ?? 0) < 60) && (
                          <div className="text-[11px] font-semibold text-[#FF9500] mt-1">
                            Sinyal Yetersiz — Göğüs Hizasında Sabitleyin
                          </div>
                        )}
                    </div>
                    <div className="text-right text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      <div>0.15 – 0.60 Hz</div>
                      <div className="font-semibold text-[#1C1C1E] dark:text-white">
                        {liveMetrics.breathingLocked
                          ? `Genlik ${(liveMetrics.breathingAmplitudeMm ?? 0).toFixed(1)} mm`
                          : 'SNR ≥ 15 dB Gerekli'}
                      </div>
                      <div>SQI %{liveMetrics.breathingSqi ?? 0}</div>
                    </div>
                  </div>
                </div>

                <SpectrumCanvas
                  metricsRef={metricsRef}
                  isRunning={isRunning}
                  carrierFreq={liveMetrics.carrierFreq || settings.carrierFreq}
                  breathingRpm={liveMetrics.breathingRpm}
                  breathingAmplitudeMm={liveMetrics.breathingAmplitudeMm}
                  breathingWarmupSec={liveMetrics.breathingWarmupSec}
                  signalQualityPct={liveMetrics.signalQualityPct}
                  theme={settings.theme}
                />
              </>
            )}

            {/* Apple Health 3-Ring Activity Summary */}
            <ActivityRings
              calmnessPct={sessionStats.calmnessPct}
              regularityPct={sessionStats.regularityPct}
              protectionSeconds={sessionStats.protectionSeconds}
              isRunning={isRunning}
            />

            {/* 20 Sn Akustik Kalp & Nabız Taraması (PCG) Card */}
            <button
              type="button"
              onClick={handleOpenPcgScanner}
              className="w-full ios-card rounded-3xl p-3.5 flex items-center justify-between gap-3 text-left active:scale-[0.98] transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2.5 rounded-2xl bg-[#FF3B30]/12 text-[#FF3B30] shrink-0">
                  <Heart className="w-5 h-5 fill-current" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#1C1C1E] dark:text-white truncate">
                    20 Sn Akustik Kalp & Nabız Taraması (PCG)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    {latestPcg
                      ? `Son Ölçüm: ${latestPcg.bpm} BPM • Ritim %${latestPcg.regularityPct} (${latestPcg.timeLabel})`
                      : 'Göğüs üstü 25–105 Hz gerçek kalp sesi ölçümü'}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            {radarViewMode === 'spatial' && (
              <>
                {/* Quick 4-Mode Selector Pills */}
                <div className="grid grid-cols-4 gap-2">
                  {RADAR_MODES.map((m) => {
                    const Icon = m.icon;
                    const selected = activeMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleSelectMode(m.id)}
                        className={`ios-card flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-2xl transition active:scale-[0.98] ${
                          selected ? 'ring-2 ring-[#007AFF]' : ''
                        }`}
                      >
                        <Icon
                          className="w-4 h-4"
                          style={{ color: selected ? '#007AFF' : m.colorHex }}
                        />
                        <span
                          className={`text-[10px] font-bold leading-tight ${
                            selected ? 'text-[#007AFF]' : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {m.shortName}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Layer A: Azimuth Compass (Stereo Only) + Polar PPI / 360° Concentric Radar */}
                <div className="ios-card rounded-3xl p-4 space-y-3.5">
                  {liveMetrics.audioChannelMode === 'stereo' && (
                    <AzimuthCompass
                      trackedTargets={liveMetrics.trackedTargets}
                      measuredAngleDeg={liveMetrics.measuredAngleDeg}
                      audioChannelMode={liveMetrics.audioChannelMode}
                      gyroActive={false}
                      isRunning={isRunning}
                    />
                  )}

                  <RadarCanvas
                    metricsRef={metricsRef}
                    isRunning={isRunning}
                    alertLevel={alertLevel}
                    carrierFreq={liveMetrics.carrierFreq || settings.carrierFreq}
                    chirpBandLabel={liveMetrics.chirpBandLabel || '17.50–19.50k'}
                    modeLabel={activeModeMeta.name}
                    theme={settings.theme}
                  />
                </div>

                {/* Layer B: Live 60 FPS Doppler Waterfall Spectrogram (Heatmap) */}
                <WaterfallCanvas
                  metricsRef={metricsRef}
                  isRunning={isRunning}
                  carrierFreq={liveMetrics.carrierFreq || settings.carrierFreq}
                  signalQualityPct={liveMetrics.signalQualityPct}
                  mtiCalibrated={liveMetrics.mtiCalibrated}
                  theme={settings.theme}
                />
              </>
            )}

            {/* Layer C: 4 Strict SNR Hard-Gate Telemetry Cards (Zero Fake Data!) */}
            <div className="grid grid-cols-2 gap-2.5">
              {/* 1. Radyal Hız */}
              <div className="ios-card rounded-2xl p-3.5 space-y-1">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <span>Radyal Hız</span>
                  <Gauge className="w-3.5 h-3.5 text-[#007AFF]" />
                </div>
                <div className="text-lg font-extrabold tabular-nums text-[#1C1C1E] dark:text-white">
                  {!isRunning
                    ? '0.0 cm/s'
                    : !liveMetrics.signalLocked
                    ? '—'
                    : liveMetrics.cfarActive && liveMetrics.signedVelocityCmS !== null
                    ? `${liveMetrics.signedVelocityCmS >= 0 ? '+' : ''}${liveMetrics.signedVelocityCmS.toFixed(
                        1
                      )} cm/s`
                    : '0.0 cm/s'}
                </div>
                <div
                  className={`text-[11px] font-semibold truncate ${
                    liveMetrics.cfarActive && liveMetrics.motionDirection === 'approaching'
                      ? 'text-[#FF9500]'
                      : liveMetrics.cfarActive && liveMetrics.motionDirection === 'receding'
                      ? 'text-[#5856D6]'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {!isRunning
                    ? 'Sabit • CFAR Hazır'
                    : !liveMetrics.signalLocked
                    ? 'Sinyal Kilidi Bekleniyor'
                    : !liveMetrics.cfarActive
                    ? 'Sabit • CFAR Kilitli'
                    : liveMetrics.motionDirection === 'approaching'
                    ? 'Yaklaşıyor'
                    : liveMetrics.motionDirection === 'receding'
                    ? 'Uzaklaşıyor'
                    : 'Sabit • CFAR Kilitli'}
                </div>
              </div>

              {/* 2. Yankı Mesafesi (M-of-N 3/5, 0.30–4.00 m, SNR Hard-Gated) */}
              <div className="ios-card rounded-2xl p-3.5 space-y-1">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <span>Yankı Mesafesi</span>
                  <Compass className="w-3.5 h-3.5 text-[#FF9500]" />
                </div>
                <div className="text-lg font-extrabold tabular-nums text-[#1C1C1E] dark:text-white">
                  {!isRunning
                    ? 'Hedef Yok'
                    : !liveMetrics.signalLocked
                    ? '—'
                    : liveMetrics.cirCalibrating
                    ? 'Kalibre...'
                    : liveMetrics.distanceMeters !== null
                    ? `${liveMetrics.distanceMeters.toFixed(2)} m`
                    : 'Hedef Yok'}
                </div>
                <div className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400 truncate">
                  {!isRunning
                    ? '0.15–4.00 m Hazır'
                    : !liveMetrics.signalLocked
                    ? 'Yetersiz Taşıyıcı SNR'
                    : liveMetrics.cirCalibrating
                    ? 'Oda Yankı Kalibrasyonu'
                    : liveMetrics.distanceMeters !== null
                    ? `CA-CFAR • Güven %${liveMetrics.distanceConfidence}`
                    : '0.15–4.00 m Hazır'}
                </div>
              </div>

              {/* 3. Kanal & Sinyal Kilidi */}
              <div className="ios-card rounded-2xl p-3.5 space-y-1">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <span>Kanal & Kilidi</span>
                  <Volume2 className="w-3.5 h-3.5 text-[#5856D6]" />
                </div>
                <div className="text-lg font-extrabold tabular-nums text-[#1C1C1E] dark:text-white">
                  {isRunning ? `SNR +${Math.round(liveMetrics.snrDb || 0)} dB` : 'Hazır'}
                </div>
                <div className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400 truncate">
                  {isRunning
                    ? `Güven %${liveMetrics.signalQualityPct} • ${
                        liveMetrics.audioChannelMode === 'stereo' ? 'Stereo' : 'Mono'
                      }`
                    : 'Auto-Sweep 17.5–19.2 kHz'}
                </div>
              </div>

              {/* 4. I/Q Solunum Dalgası (SNR >= 15 dB Hard-Gated) */}
              <div className="ios-card rounded-2xl p-3.5 space-y-1">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <span>I/Q Solunum</span>
                  <Activity className="w-3.5 h-3.5 text-[#34C759]" />
                </div>
                <div className="text-lg font-extrabold tabular-nums text-[#1C1C1E] dark:text-white truncate">
                  {!isRunning
                    ? 'Hazır'
                    : liveMetrics.breathingRpm !== null && (liveMetrics.breathingSqi ?? 0) >= 60
                    ? `${liveMetrics.breathingRpm} nefes/dk`
                    : '—'}
                </div>
                <div className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400 truncate">
                  {!isRunning
                    ? 'SQI ≥ %60 Korumalı'
                    : liveMetrics.breathingRpm !== null && (liveMetrics.breathingSqi ?? 0) >= 60
                    ? `Genlik: ${(liveMetrics.breathingAmplitudeMm ?? 0).toFixed(1)} mm • SQI %${liveMetrics.breathingSqi}`
                    : 'Sinyal Yetersiz — Göğüs Hizasında Sabitleyin'}
                </div>
              </div>
            </div>

            {/* Real Ultrasonic Breathing & Doppler Waveform + FFT Card (shown below cards in spatial mode) */}
            {radarViewMode === 'spatial' && (
              <SpectrumCanvas
                metricsRef={metricsRef}
                isRunning={isRunning}
                carrierFreq={liveMetrics.carrierFreq || settings.carrierFreq}
                breathingRpm={liveMetrics.breathingRpm}
                breathingAmplitudeMm={liveMetrics.breathingAmplitudeMm}
                breathingWarmupSec={liveMetrics.breathingWarmupSec}
                signalQualityPct={liveMetrics.signalQualityPct}
                theme={settings.theme}
              />
            )}

            {activeMode === 'desk' && (
              <div className="ios-card rounded-2xl p-3.5 flex items-center justify-between">
                <div className="text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Akıllı Masa Pomodoro: </span>
                  <strong className="tabular-nums text-[#1C1C1E] dark:text-white">
                    {String(Math.floor(deskState.focusSeconds / 60)).padStart(2, '0')}:
                    {String(deskState.focusSeconds % 60).padStart(2, '0')}
                  </strong>
                </div>
                {deskState.ergonomicBreakDue ? (
                  <span className="flex items-center gap-1 text-[11px] font-bold text-[#FF9500]">
                    <Droplets className="w-3.5 h-3.5" /> Su Molası!
                  </span>
                ) : (
                  <span
                    className={`text-[11px] font-bold ${
                      deskState.isPresent ? 'text-[#34C759]' : 'text-[#FF9500]'
                    }`}
                  >
                    {deskState.isPresent ? 'Masada (Aktif)' : 'Uzakta (Duraklatıldı)'}
                  </span>
                )}
              </div>
            )}
          </>
        )}

        {activeTab === 'modes' && (
          <ModeSelectorView
            activeMode={activeMode}
            onSelectMode={handleSelectMode}
            settings={settings}
            onUpdateSettings={setSettings}
            sleepSeries={sleepSeries}
            deskSeries={deskSeries}
            onClearSeries={handleClearSeries}
            deskState={deskState}
            onResetDesk={() =>
              setDeskState({
                focusSeconds: 0,
                sedentarySeconds: 0,
                isPresent: false,
                ergonomicBreakDue: false,
              })
            }
            onDismissErgonomicBreak={() =>
              setDeskState((prev) => ({
                ...prev,
                sedentarySeconds: 0,
                ergonomicBreakDue: false,
              }))
            }
            liveMetrics={liveMetrics}
            motionSensor={sensors.motion}
            onEnableOledShield={() => setOledShieldActive(true)}
          />
        )}

        {activeTab === 'logs' && (
          <EventLogView
            logs={logs}
            onClearLogs={handleClearLogs}
            primaryContact={primaryContact}
            onOpenReport={() => setReportOpen(true)}
            onReplayEvent={(evt) => setReplayEvent(evt)}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsCalibrationView
            settings={settings}
            onUpdateSettings={setSettings}
            calibrationProfile={calibrationProfile}
            calibrationProgress={calibrationProgress}
            isCalibrating={isCalibrating}
            onStartCalibration={handleStartCalibration}
            contacts={contacts}
            onUpdateContacts={setContacts}
            sensors={sensors}
            hardwareResponse={liveMetrics.hardwareResponse}
          />
        )}
      </main>

      <BottomNav activeTab={activeTab} onChange={handleTabChange} unreadLogsCount={unreadLogs} />

      <SimulatorDrawer
        open={simulatorOpen}
        onClose={() => setSimulatorOpen(false)}
        onSimulate={handleSimulate}
      />

      {/* 20-Second Acoustic PCG Heart & Pulse Scanner Modal */}
      <PcgScannerModal
        open={pcgOpen}
        onClose={handleClosePcgScanner}
        theme={settings.theme}
        onSaveResult={(record) => {
          setPcgHistory((prev) => [record, ...prev].slice(0, 50));
          showToast(`PCG kaydedildi: ${record.bpm} BPM (Ritim %${record.regularityPct})`, 'info');
        }}
      />

      {/* Black-Box 8-Second Event Radar Replay Modal */}
      <BlackBoxReplayModal
        event={replayEvent}
        onClose={() => setReplayEvent(null)}
        theme={settings.theme}
      />

      {/* Apple Health-Style Printable PDF Summary Report */}
      <HealthReportSheet
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        logs={logs}
        pcgHistory={pcgHistory}
        sleepSeries={sleepSeries}
        calibrationProfile={calibrationProfile}
        sessionStats={sessionStats}
      />

      <EmergencyModal
        emergencyState={emergencyState}
        clapCount={liveMetrics.clapCount || 0}
        primaryContact={primaryContact}
        onCancelCountdown={handleCancelEmergency}
        onDisarmAlarm={() => {
          triggerHaptic('tap', settings.hapticsEnabled);
          sonarEngine.stopSiren();
          torchStrobe.stopStrobe();
          setEmergencyState(null);
          showToast('Siren ve flaş kapatıldı; radar izlemeye devam ediyor.', 'info');
        }}
      />

      <OledNightShield
        active={oledShieldActive}
        onExit={() => {
          triggerHaptic('tap', settings.hapticsEnabled);
          setOledShieldActive(false);
        }}
        modeLabel={activeModeMeta.name}
        isSilentBreachLogged={silentBreachLogged}
        carrierFreq={settings.carrierFreq}
      />
    </div>
  );
}
