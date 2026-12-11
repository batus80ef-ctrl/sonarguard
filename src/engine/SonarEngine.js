/**
 * SonarEngine — State-Isolated Ear-Friendly Ultrasonic DSP Engine (17.5–19.2 kHz)
 *
 *  - Ear-Friendly Band: Auto-Sweep strictly in 17.5 kHz – 19.2 kHz (NEVER below 17.4 kHz)
 *  - FDM: CW & I/Q Breathing at f_cw (default 17.75 kHz) + 18.50–20.40 kHz 16 ms FMCW Chirp every 200 ms
 *  - Strict SNR Hard-Gate: SNR < 12 dB => zero ghost velocity/distance; Breathing requires SNR >= 15 dB
 *  - Built-in Hands-Free 2-Clap / Strong Sound Pulse Cancel (uses existing mic stream — ZERO mic lock!)
 *  - Honest True Stereo (RMS(L-R) + GCC-PHAT) vs Mono 360° Concentric Mode
 */

import { StereoDoaEstimator, parabolicSubBinOffset } from './ArrayDsp.js';
import { KalmanTargetManager } from './KalmanTracker.js';
import { IqDemodulator } from './IqDemodulator.js';
import { ChirpMatchedFilter } from './ChirpMatchedFilter.js';
import { createRadarWorkletNode } from './RadarWorklet.js';

const CFAR_DOPPLER_DB = 10.5;
const CFAR_REQUIRED_FRAMES = 3;
// Ear-friendly ultrasonic sweep strictly >= 17.5 kHz (never audible < 17.4 kHz!)
const EAR_FRIENDLY_SWEEP_FREQS = [17500, 17750, 18000, 18300, 18700, 19100];

export function speedOfSoundFromTemp(tempC = 20) {
  return 331.3 + 0.606 * tempC;
}

export class SonarEngine {
  constructor() {
    this.audioCtx = null;
    this.oscCw = null;
    this.gainCw = null;
    this.workletNode = null;
    this.usingWorklet = false;
    this.analyser = null;
    this.analyserL = null;
    this.analyserR = null;
    this.splitter = null;
    this.micStream = null;
    this.micSource = null;

    // Siren nodes
    this.sirenOsc = null;
    this.sirenLfo = null;
    this.sirenLfoGain = null;
    this.sirenGain = null;
    this.isSirenActive = false;

    // Configuration (Strictly >= 17.5 kHz)
    this.carrierFreq = 17750;
    this.fftSize = 16384;
    this.noiseFloor = -76;
    this.carrierGain = 0.18;
    this.micSpacingCm = 14.5;
    this.devicePlacement = 'portrait';
    this.roomTempC = 20;
    this.speedOfSound = speedOfSoundFromTemp(20);

    // Runtime state
    this.isRunning = false;
    this.hasRealMic = false;
    this.sampleRate = 48000;
    this.reportedChannelCount = 1;
    this.audioChannelMode = 'mono';
    this.stereoCheckCount = 0;
    this.stereoDiffHits = 0;
    this.freqData = null;
    this.timeL = new Float32Array(1024);
    this.timeR = new Float32Array(1024);
    this.chirpTimeBuf = new Float32Array(4096);

    // Auto-Sweep & Hardware Response (17.5 – 20.0 kHz realistic Android band)
    this.isSweeping = false;
    this.hardwareResponse = [];
    this.currentCarrierSnrDb = 0;
    this.adcClipping = false;
    this.adcClippingUntilMs = 0;
    this.peakAmp = 0;
    this.lastGainStepDownMs = 0;

    // Worklet telemetry
    this.latestWorklet = null;
    this.latestIqResult = {
      breathingRpm: null,
      amplitudeMm: 0,
      warmupRemainingSec: 15,
      waveform: new Float32Array(120),
      sqi: 0,
      locked: false,
    };

    // Core DSP modules
    this.doaEstimator = new StereoDoaEstimator(1024);
    this.kalman = new KalmanTargetManager();
    this.iqDemod = new IqDemodulator();
    this.chirpFilter = new ChirpMatchedFilter();

    // OS-CFAR Gate
    this.cfarConsecutiveFrames = 0;
    this.cfarActive = false;
    this.sidebandScratch = [];

    // MTI & CIR
    this.lockState = 'idle';
    this.lockedSnrDb = 0;
    this.mtiStartMs = 0;
    this.mtiCalibrated = false;
    this.mtiStaticProfile = new Float32Array(128);
    this.mtiSamples = 0;

    // Chirp Loop
    this.chirpTimerId = null;
    this.latestChirpRange = { calibrating: true, distanceMeters: null, confidence: 0, timestampMs: 0 };

    // Dynamic EMA Band Floors
    this.emaInitialized = false;
    this.emaAmbientDbfs = -78;
    this.emaMassBandDb = -78;
    this.emaVoiceBandDb = -78;
    this.emaRapidDopplerDb = -88;

    // 4-Stage Fall Verification
    this.lastMassThudMs = 0;
    this.lastRapidDopplerMs = 0;
    this.impactState = 'idle';
    this.impactStartMs = 0;
    this.impactMotionFrames = 0;
    this.impactTotalFrames = 0;
    this.impactPeakDoppler = 0;
    this.impactPeakMass = 0;
    this.impactGForce = null;
    this.lastFilteredNoteUntilMs = 0;
    this.lastFilteredLabel = '';

    // Built-in Hands-Free 2-Clap / Strong Sound Pulse Detector (uses active mic stream)
    this.clapStateHigh = false;
    this.clapTimesMs = [];

    this.lastMovementTime = Date.now();
    this.deskPresent = true;
    this.spectrumBins = new Float32Array(128);
    this.isRecordingClip = false;
  }

  _clampEarFriendlyCw(freq) {
    const maxSafe = Math.min(19200, Math.floor(this.sampleRate * 0.42));
    return Math.min(maxSafe, Math.max(17500, freq));
  }

  configure({ carrierFreq, fftSize, noiseFloor, carrierGain, micSpacingCm, roomTempC, devicePlacement }) {
    if (typeof carrierFreq === 'number') {
      this.carrierFreq = this._clampEarFriendlyCw(carrierFreq);
      if (this.audioCtx && this.oscCw) {
        this.oscCw.frequency.setTargetAtTime(this.carrierFreq, this.audioCtx.currentTime, 0.04);
      }
      if (this.workletNode) {
        this.workletNode.port.postMessage({ carrierFreq: this.carrierFreq });
      }
    }
    if (typeof fftSize === 'number' && (fftSize === 8192 || fftSize === 16384)) {
      this.fftSize = fftSize;
      if (this.analyser) {
        this.analyser.fftSize = fftSize;
        this.freqData = new Float32Array(this.analyser.frequencyBinCount);
      }
    }
    if (typeof noiseFloor === 'number') this.noiseFloor = noiseFloor;
    if (typeof micSpacingCm === 'number') {
      this.micSpacingCm = Math.max(5, Math.min(45, micSpacingCm));
    }
    if (devicePlacement === 'portrait' || devicePlacement === 'landscape') {
      this.devicePlacement = devicePlacement;
    }
    if (typeof roomTempC === 'number') {
      this.roomTempC = Math.max(0, Math.min(45, roomTempC));
      this.speedOfSound = speedOfSoundFromTemp(this.roomTempC);
    }
    if (typeof carrierGain === 'number') {
      this.carrierGain = Math.min(0.4, Math.max(0.03, carrierGain));
      if (this.audioCtx && this.gainCw) {
        this.gainCw.gain.setTargetAtTime(this.carrierGain, this.audioCtx.currentTime, 0.05);
      }
    }
  }

  resetClapDetector() {
    this.clapStateHigh = false;
    this.clapTimesMs = [];
  }

  getAudioContextState() {
    return this.audioCtx ? this.audioCtx.state : 'closed';
  }

  async recoverAudioContext() {
    if (this.isRunning && this.audioCtx && this.audioCtx.state === 'suspended') {
      try {
        await this.audioCtx.resume();
        return this.audioCtx.state === 'running';
      } catch {
        return false;
      }
    }
    return this.audioCtx?.state === 'running';
  }

  _measureTrueCarrierSnr(freq) {
    if (!this.analyser || !this.freqData) return 0;
    this.analyser.getFloatFrequencyData(this.freqData);
    const binHz = this.sampleRate / this.fftSize;
    const maxBin = this.freqData.length - 1;
    const cBin = Math.min(maxBin - 1, Math.max(1, Math.round(freq / binHz)));
    const pCarrier = Math.max(
      this.freqData[cBin - 1] ?? -120,
      this.freqData[cBin] ?? -120,
      this.freqData[cBin + 1] ?? -120
    );

    const noiseBins = [];
    const minB = Math.max(1, Math.floor((freq - 500) / binHz));
    const maxB = Math.min(maxBin, Math.ceil((freq + 500) / binHz));
    for (let b = minB; b <= maxB; b++) {
      const off = Math.abs(b * binHz - freq);
      if (off < 120) continue;
      const v = this.freqData[b];
      if (Number.isFinite(v)) noiseBins.push(v);
    }
    if (noiseBins.length < 10) return 0;
    noiseBins.sort((a, b) => a - b);
    const pNoise = noiseBins[Math.floor(noiseBins.length * 0.5)];
    return Math.max(0, pCarrier - pNoise);
  }

  async start() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!this.audioCtx && AudioContextClass) {
      this.audioCtx = new AudioContextClass({ latencyHint: 'interactive' });
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return { ok: false, error: 'UNSUPPORTED' };
    }

    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: { ideal: 2 },
          sampleRate: 48000,
        },
        video: false,
      });

      const audioTrack = this.micStream.getAudioTracks()[0];
      const trackSettings = audioTrack?.getSettings ? audioTrack.getSettings() : {};
      this.reportedChannelCount = trackSettings.channelCount || 1;
      this.audioChannelMode = 'mono';
      this.stereoCheckCount = 0;
      this.stereoDiffHits = 0;
      this.sampleRate = this.audioCtx.sampleRate || trackSettings.sampleRate || 48000;
      this.carrierFreq = this._clampEarFriendlyCw(this.carrierFreq);

      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = this.fftSize;
      this.analyser.smoothingTimeConstant = 0.2;
      this.freqData = new Float32Array(this.analyser.frequencyBinCount);

      this.splitter = this.audioCtx.createChannelSplitter(2);
      this.analyserL = this.audioCtx.createAnalyser();
      this.analyserL.fftSize = 4096;
      this.analyserR = this.audioCtx.createAnalyser();
      this.analyserR.fftSize = 2048;

      this.micSource = this.audioCtx.createMediaStreamSource(this.micStream);
      this.micSource.connect(this.analyser);
      this.micSource.connect(this.splitter);
      this.splitter.connect(this.analyserL, 0);
      this.splitter.connect(this.analyserR, 1);

      this.iqDemod.reset(performance.now());
      this.chirpFilter.resetGain();
      this.adcClipping = false;
      this.peakAmp = 0;
      this.workletNode = await createRadarWorkletNode(this.audioCtx, this.carrierFreq);
      if (this.workletNode) {
        this.usingWorklet = true;
        this.micSource.connect(this.workletNode);
        this.workletNode.port.onmessage = (e) => {
          const pkt = e.data;
          if (!pkt) return;

          // Zero-jitter 4096-sample ring buffer snapshot from AudioWorklet thread
          if (pkt.type === 'chirpFrame' && pkt.buffer) {
            if (!this.isRunning || this.isSweeping) return;
            const res = this.chirpFilter.correlateAndRange(
              pkt.buffer,
              this.speedOfSound,
              this.currentCarrierSnrDb,
              performance.now()
            );
            this.latestChirpRange = {
              ...res,
              timestampMs: performance.now(),
            };
            return;
          }

          this.latestWorklet = pkt;
          const nowMs = performance.now();
          this.peakAmp = pkt.peakAmp || 0;

          // ADC Clipping Protection (peak > 0.95 -> flag warning + auto step-down Chirp gain)
          if (pkt.adcClipping || this.peakAmp > 0.95) {
            this.adcClipping = true;
            this.adcClippingUntilMs = nowMs + 2500;
            if (nowMs - this.lastGainStepDownMs > 600) {
              this.lastGainStepDownMs = nowMs;
              this.chirpFilter.stepDownGain();
            }
          } else if (nowMs > this.adcClippingUntilMs) {
            this.adcClipping = false;
          }

          this.stereoCheckCount++;
          if (pkt.hasTwoInputs && pkt.rmsL > 1e-4 && pkt.rmsDiff > pkt.rmsL * 0.0025) {
            this.stereoDiffHits++;
          }
          if (this.reportedChannelCount >= 2 && this.stereoDiffHits >= 4) {
            this.audioChannelMode = 'stereo';
          } else if (this.stereoCheckCount > 15 && this.stereoDiffHits < 2) {
            this.audioChannelMode = 'mono';
          }

          this.latestIqResult = this.iqDemod.processWorkletPhase(
            pkt.unwrappedPhase,
            pkt.carrierMag,
            this.carrierFreq,
            this.speedOfSound,
            this.currentCarrierSnrDb,
            nowMs,
            typeof pkt.rawPhase === 'number' ? pkt.rawPhase : null
          );
        };
      } else {
        this.usingWorklet = false;
      }

      const now = this.audioCtx.currentTime;
      this.oscCw = this.audioCtx.createOscillator();
      this.oscCw.type = 'sine';
      this.oscCw.frequency.setValueAtTime(this.carrierFreq, now);
      this.gainCw = this.audioCtx.createGain();
      this.gainCw.gain.setValueAtTime(0.0001, now);
      this.gainCw.gain.exponentialRampToValueAtTime(Math.max(0.02, this.carrierGain), now + 0.14);
      this.oscCw.connect(this.gainCw);
      this.gainCw.connect(this.audioCtx.destination);
      this.oscCw.start(now);

      this.doaEstimator = new StereoDoaEstimator(1024);
      this.kalman.reset();
      this.resetClapDetector();
      this.cfarConsecutiveFrames = 0;
      this.cfarActive = false;
      this.mtiStartMs = performance.now();
      this.mtiCalibrated = false;
      this.mtiStaticProfile.fill(0);
      this.mtiSamples = 0;

      this.hasRealMic = true;
      this.isRunning = true;
      this.emaInitialized = false;
      this.impactState = 'idle';
      this.lockState = 'sweeping';
      this.lastMovementTime = Date.now();

      this._runEarFriendlyAutoSweep();

      return {
        ok: true,
        error: null,
        sampleRate: this.sampleRate,
        channelCount: this.reportedChannelCount,
        usingWorklet: this.usingWorklet,
      };
    } catch (err) {
      this.hasRealMic = false;
      this.isRunning = false;
      return { ok: false, error: err?.name || 'PermissionDenied' };
    }
  }

  /**
   * Ear-Friendly Auto-Sweep strictly in 17.5 kHz – 19.2 kHz (NEVER below 17.4 kHz!).
   */
  async _runEarFriendlyAutoSweep() {
    this.isSweeping = true;
    const response = [];

    for (const freq of EAR_FRIENDLY_SWEEP_FREQS) {
      if (!this.isRunning) {
        this.isSweeping = false;
        return;
      }
      const safeF = this._clampEarFriendlyCw(freq);
      if (this.audioCtx && this.oscCw) {
        this.oscCw.frequency.setTargetAtTime(safeF, this.audioCtx.currentTime, 0.015);
      }
      await this._sleep(180);
      if (!this.isRunning) {
        this.isSweeping = false;
        return;
      }
      const snr = Math.round(this._measureTrueCarrierSnr(safeF));
      response.push({ freq: safeF, snr });
    }

    this.hardwareResponse = response;
    const strong = response.filter((r) => r.snr >= 18);
    const chosen =
      strong.length > 0
        ? strong[strong.length - 1]
        : response.reduce((best, r) => (r.snr > best.snr ? r : best), response[0]);

    if (this.isRunning && chosen) {
      this.configure({ carrierFreq: chosen.freq });
      this.lockedSnrDb = chosen.snr;
      this.lockState = chosen.snr >= 12 ? 'locked' : 'weak';
      this.mtiStartMs = performance.now();
      this.mtiCalibrated = false;
      this.mtiSamples = 0;
      this.iqDemod.reset(performance.now());

      // Select best 2.0 kHz Chirp sub-band in 17.5–20.0 kHz from sweep response
      const bestBand = this._selectBest2kSubBand(response);
      this.chirpFilter.prepare(this.audioCtx, bestBand.fStart, bestBand.fEnd);
      this._startFdmChirpLoop();
    }

    this.isSweeping = false;
  }

  /**
   * Selects the 2.0 kHz sub-band inside [17.5 kHz, 20.0 kHz] with highest average SNR.
   */
  _selectBest2kSubBand(response) {
    const candidates = [
      { fStart: 17500, fEnd: 19500 },
      { fStart: 17750, fEnd: 19750 },
      { fStart: 18000, fEnd: 20000 },
    ];
    if (!response || response.length === 0) return candidates[0];

    let best = candidates[0];
    let bestScore = -1;
    for (const band of candidates) {
      const inBand = response.filter((r) => r.freq >= band.fStart && r.freq <= band.fEnd);
      const score =
        inBand.length > 0
          ? inBand.reduce((acc, r) => acc + r.snr, 0) / inBand.length
          : 0;
      if (score > bestScore) {
        bestScore = score;
        best = band;
      }
    }
    return best;
  }

  _startFdmChirpLoop() {
    if (this.chirpTimerId) clearInterval(this.chirpTimerId);

    this.chirpTimerId = setInterval(() => {
      if (!this.isRunning || this.isSweeping || !this.audioCtx || this.audioCtx.state !== 'running') return;
      this.chirpFilter.emitChirp(this.audioCtx);

      setTimeout(() => {
        if (!this.isRunning || this.isSweeping) return;
        // Prefer zero-jitter AudioWorklet ring buffer snapshot
        if (this.usingWorklet && this.workletNode) {
          this.workletNode.port.postMessage({ requestSnapshot: true });
          return;
        }
        if (!this.analyserL) return;
        this.analyserL.getFloatTimeDomainData(this.chirpTimeBuf);
        const res = this.chirpFilter.correlateAndRange(
          this.chirpTimeBuf,
          this.speedOfSound,
          this.currentCarrierSnrDb,
          performance.now()
        );
        this.latestChirpRange = {
          ...res,
          timestampMs: performance.now(),
        };
      }, 36);
    }, 200);
  }

  stop() {
    this.isRunning = false;
    this.hasRealMic = false;
    this.isSweeping = false;
    this.impactState = 'idle';
    this.lockState = 'idle';
    this.lockedSnrDb = 0;
    this.currentCarrierSnrDb = 0;
    this.mtiCalibrated = false;
    this.cfarConsecutiveFrames = 0;
    this.cfarActive = false;
    this.latestWorklet = null;
    this.kalman.reset();
    this.resetClapDetector();
    this.stopSiren();

    if (this.chirpTimerId) {
      clearInterval(this.chirpTimerId);
      this.chirpTimerId = null;
    }

    if (this.oscCw) {
      try {
        if (this.gainCw && this.audioCtx) {
          this.gainCw.gain.setTargetAtTime(0.0001, this.audioCtx.currentTime, 0.02);
        }
        this.oscCw.stop(this.audioCtx ? this.audioCtx.currentTime + 0.05 : 0);
        this.oscCw.disconnect();
      } catch {
        // Ignore
      }
      this.oscCw = null;
      this.gainCw = null;
    }

    try {
      this.workletNode?.disconnect();
      this.micSource?.disconnect();
      this.splitter?.disconnect();
    } catch {
      // Ignore
    }
    this.workletNode = null;
    this.usingWorklet = false;
    this.micSource = null;
    this.splitter = null;
    this.analyser = null;
    this.analyserL = null;
    this.analyserR = null;

    if (this.micStream) {
      this.micStream.getTracks().forEach((track) => track.stop());
      this.micStream = null;
    }
  }

  registerHardwareImpact(gForce) {
    if (!this.isRunning || this.impactState === 'analyzing_impact') return;
    this.impactState = 'analyzing_impact';
    this.impactStartMs = performance.now();
    this.impactMotionFrames = 0;
    this.impactTotalFrames = 0;
    this.impactPeakDoppler = 72;
    this.impactPeakMass = Math.min(100, gForce * 28);
    this.impactGForce = gForce;
  }

  recordEvidenceClip(durationMs = 5500) {
    return new Promise((resolve) => {
      if (!this.micStream || typeof MediaRecorder === 'undefined' || this.isRecordingClip) {
        resolve(null);
        return;
      }
      const candidates = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];
      let mimeType = '';
      for (const c of candidates) {
        if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(c)) {
          mimeType = c;
          break;
        }
      }
      try {
        const recorder = mimeType
          ? new MediaRecorder(this.micStream, { mimeType })
          : new MediaRecorder(this.micStream);
        const chunks = [];
        this.isRecordingClip = true;
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };
        recorder.onstop = () => {
          this.isRecordingClip = false;
          if (chunks.length === 0) {
            resolve(null);
            return;
          }
          const finalMime = recorder.mimeType || mimeType || 'audio/webm';
          resolve({ blob: new Blob(chunks, { type: finalMime }), mimeType: finalMime });
        };
        recorder.onerror = () => {
          this.isRecordingClip = false;
          resolve(null);
        };
        recorder.start();
        setTimeout(() => {
          if (recorder.state !== 'inactive') {
            try {
              recorder.stop();
            } catch {
              this.isRecordingClip = false;
              resolve(null);
            }
          }
        }, durationMs);
      } catch {
        this.isRecordingClip = false;
        resolve(null);
      }
    });
  }

  analyzeFrame({ fallSensitivity = 72, countdownActive = false, imuSteady = true } = {}) {
    if (!this.isRunning || !this.hasRealMic || !this.analyser || !this.freqData) {
      return this._idleFrame();
    }

    const nowMs = performance.now();
    this.analyser.getFloatFrequencyData(this.freqData);

    const binHz = this.sampleRate / this.fftSize;
    const maxBin = this.freqData.length - 1;

    // 1. TRUE CARRIER SNR (dB) — Hard-Gate Foundation
    const snrDb = this._measureTrueCarrierSnr(this.carrierFreq);
    this.currentCarrierSnrDb = snrDb;
    const signalLocked = !this.isSweeping && snrDb >= 12 && imuSteady;

    let measuredAngleDeg = null;
    let doaConfidence = 0;

    if (this.analyserL && this.analyserR) {
      this.analyserL.getFloatTimeDomainData(this.timeL);
      this.analyserR.getFloatTimeDomainData(this.timeR);

      if (!this.usingWorklet) {
        this.latestIqResult = this.iqDemod.processBlock(
          this.timeL,
          this.carrierFreq,
          this.sampleRate,
          this.speedOfSound,
          snrDb,
          nowMs
        );
      }

      if (this.audioChannelMode === 'stereo') {
        const doa = this.doaEstimator.estimate(
          this.timeL,
          this.timeR,
          this.sampleRate,
          this.micSpacingCm
        );
        if (!doa.isTrulyStereo) {
          this.audioChannelMode = 'mono';
        } else {
          measuredAngleDeg =
            this.devicePlacement === 'landscape' ? doa.angleDeg : doa.angleDeg * 0.85;
          doaConfidence = doa.confidence;
        }
      }
    }

    const avgBandDb = (fMin, fMax) => {
      const bStart = Math.max(1, Math.floor(fMin / binHz));
      const bEnd = Math.min(maxBin, Math.ceil(fMax / binHz));
      if (bEnd <= bStart) return -100;
      let sum = 0;
      let count = 0;
      for (let b = bStart; b <= bEnd; b++) {
        const val = this.freqData[b];
        if (Number.isFinite(val)) {
          sum += val;
          count++;
        }
      }
      return count > 0 ? sum / count : -100;
    };

    const ambientDbfs = this.latestWorklet ? this.latestWorklet.rmsDb : avgBandDb(60, 8000);
    const massBandDb = avgBandDb(20, 110);
    const voiceBandDb = avgBandDb(400, 4000);
    const rapidDopplerDb =
      (avgBandDb(this.carrierFreq - 350, this.carrierFreq - 90) +
        avgBandDb(this.carrierFreq + 90, this.carrierFreq + 350)) /
      2;

    // 10s Dynamic EMA Band Floors
    if (!this.emaInitialized) {
      this.emaAmbientDbfs = ambientDbfs;
      this.emaMassBandDb = massBandDb;
      this.emaVoiceBandDb = voiceBandDb;
      this.emaRapidDopplerDb = rapidDopplerDb;
      this.emaInitialized = true;
    } else if (this.impactState === 'idle' && !countdownActive) {
      const a = 0.0025;
      this.emaAmbientDbfs = this.emaAmbientDbfs * (1 - a) + ambientDbfs * a;
      this.emaMassBandDb = this.emaMassBandDb * (1 - a) + massBandDb * a;
      this.emaVoiceBandDb = this.emaVoiceBandDb * (1 - a) + voiceBandDb * a;
      this.emaRapidDopplerDb = this.emaRapidDopplerDb * (1 - a) + rapidDopplerDb * a;
    }

    const massExcessDb = Math.max(0, massBandDb - this.emaMassBandDb);
    const voiceExcessDb = Math.max(0, voiceBandDb - this.emaVoiceBandDb);
    const rapidExcessDb = Math.max(0, rapidDopplerDb - this.emaRapidDopplerDb);

    // Built-in Hands-Free 2-Clap / Double Strong Sound Pulse Cancel (ZERO mic conflict!)
    let doubleClapCancel = false;
    if (countdownActive) {
      // Remove claps older than 1.6 seconds
      while (this.clapTimesMs.length > 0 && nowMs - this.clapTimesMs[0] > 1600) {
        this.clapTimesMs.shift();
      }
      // Rising edge detection for strong clap / shout (+14 dB above EMA voice band)
      if (!this.clapStateHigh && voiceExcessDb >= 14) {
        this.clapStateHigh = true;
        const prevClap = this.clapTimesMs[this.clapTimesMs.length - 1] || 0;
        if (nowMs - prevClap >= 180) {
          this.clapTimesMs.push(nowMs);
          if (this.clapTimesMs.length >= 2) {
            doubleClapCancel = true;
            this.resetClapDetector();
          }
        }
      } else if (this.clapStateHigh && voiceExcessDb < 8) {
        this.clapStateHigh = false;
      }
    } else if (this.clapTimesMs.length > 0) {
      this.resetClapDetector();
    }

    // MTI Static Clutter Cancellation over f_cw ± 350 Hz
    const spanHz = 350;
    const isLearningMti = !this.isSweeping && nowMs - this.mtiStartMs < 2000;
    for (let i = 0; i < 128; i++) {
      const freq = this.carrierFreq - spanHz + (i / 127) * (spanHz * 2);
      const bin = Math.min(maxBin, Math.max(0, Math.round(freq / binHz)));
      const db = Number.isFinite(this.freqData[bin]) ? this.freqData[bin] : -120;

      if (isLearningMti) {
        this.mtiStaticProfile[i] =
          this.mtiSamples === 0 ? db : this.mtiStaticProfile[i] * 0.9 + db * 0.1;
        this.spectrumBins[i] = Math.min(1, Math.max(0, (db - (this.emaAmbientDbfs - 14)) / 54));
      } else {
        this.mtiStaticProfile[i] = this.mtiStaticProfile[i] * 0.9985 + db * 0.0015;
        const distFromCenter = Math.abs(i - 64);
        const mtiExcess =
          distFromCenter <= 2
            ? db - (this.emaAmbientDbfs - 14)
            : Math.max(0, db - this.mtiStaticProfile[i]) * 2.2;
        this.spectrumBins[i] = Math.min(1, Math.max(0, mtiExcess / 48));
      }
    }
    if (isLearningMti) this.mtiSamples++;
    else if (!this.isSweeping) this.mtiCalibrated = true;

    const signalQualityPct = Math.round(Math.max(0, Math.min(99, snrDb * 3.6)));

    // 2. STRICT OS-CFAR GATE (SNR >= 12 dB)
    let cfarPassedFrame = false;
    let frameDeltaF = 0;

    if (signalLocked && this.mtiCalibrated) {
      const minB = Math.max(2, Math.floor((this.carrierFreq - 350) / binHz));
      const maxB = Math.min(maxBin - 2, Math.ceil((this.carrierFreq + 350) / binHz));
      const vals = this.sidebandScratch;
      vals.length = 0;
      let bestBin = -1;
      let bestDb = -Infinity;

      for (let b = minB; b <= maxB; b++) {
        const offsetHz = b * binHz - this.carrierFreq;
        if (Math.abs(offsetHz) < 10) continue;
        const db = this.freqData[b];
        if (!Number.isFinite(db)) continue;
        vals.push(db);
        if (db > bestDb) {
          bestDb = db;
          bestBin = b;
        }
      }

      if (vals.length >= 16 && bestBin >= 0) {
        vals.sort((a, b) => a - b);
        const cfarFloorDb = vals[Math.floor(vals.length * 0.6)];
        if (bestDb - cfarFloorDb >= CFAR_DOPPLER_DB) {
          cfarPassedFrame = true;
          const subBin = parabolicSubBinOffset(this.freqData, bestBin);
          frameDeltaF = (bestBin + subBin) * binHz - this.carrierFreq;
        }
      }
    }

    if (cfarPassedFrame) {
      this.cfarConsecutiveFrames = Math.min(30, this.cfarConsecutiveFrames + 1);
    } else {
      this.cfarConsecutiveFrames = 0;
    }

    this.cfarActive = signalLocked && this.cfarConsecutiveFrames >= CFAR_REQUIRED_FRAMES;

    let signedDeltaFHz = 0;
    let signedVelocityCmS = signalLocked ? 0 : null;
    let velocityCmS = signalLocked ? 0 : null;
    let motionDirection = 'stationary';

    if (this.cfarActive) {
      signedDeltaFHz = frameDeltaF;
      signedVelocityCmS = ((signedDeltaFHz * this.speedOfSound) / (2 * this.carrierFreq)) * 100;
      velocityCmS = Math.abs(signedVelocityCmS);
      if (signedVelocityCmS >= 3.5) motionDirection = 'approaching';
      else if (signedVelocityCmS <= -3.5) motionDirection = 'receding';
    }

    // 3. M-of-N (3/5) Differential CIR Distance (0.30–4.00 m, SNR >= 12 dB)
    const cir = this.latestChirpRange;
    const cirFresh =
      signalLocked &&
      cir &&
      !cir.calibrating &&
      cir.distanceMeters !== null &&
      nowMs - cir.timestampMs < 1100;
    const distanceMeters = cirFresh ? cir.distanceMeters : null;
    const distanceConfidence = cirFresh ? Math.min(signalQualityPct, cir.confidence || 0) : 0;

    // 4. Clean 1 Motion Vector (H-01) + 1 Stereo Sound Ray (H-02)
    if (signalLocked && (this.cfarActive || distanceMeters !== null)) {
      this.kalman.updateMotion({
        angleDeg: this.audioChannelMode === 'stereo' ? measuredAngleDeg ?? 0 : 0,
        rangeMeters: distanceMeters ?? 1.8,
        velocityCmS: signedVelocityCmS ?? 0,
        dbfs: ambientDbfs,
        measurementConfidence: Math.min(signalQualityPct, distanceConfidence || signalQualityPct),
        nowMs,
      });
    }

    const isSpeechOrNoise = voiceExcessDb > 10.5 && voiceExcessDb > massExcessDb * 0.85;
    if (this.audioChannelMode === 'stereo' && isSpeechOrNoise && voiceExcessDb > 12) {
      this.kalman.updateSound({
        angleDeg: measuredAngleDeg ?? 0,
        rangeMeters: Math.max(0.4, Math.min(3.8, 3.4 - voiceExcessDb * 0.08)),
        velocityCmS: 0,
        dbfs: voiceBandDb,
        measurementConfidence: Math.min(92, Math.max(40, Math.round(doaConfidence * 0.7 + voiceExcessDb))),
        nowMs,
      });
    }

    const trackedTargets = this.kalman.getTracks(nowMs);
    const iqResult = this.latestIqResult;

    if (this.cfarActive || (iqResult.locked && iqResult.amplitudeMm > 1.2)) {
      this.lastMovementTime = Date.now();
    }
    const stillnessSec = (Date.now() - this.lastMovementTime) / 1000;

    // 5. 4-Stage Fall Verification (5-Second Stillness Check)
    const dynamicThresholdDb = Math.max(14, Math.min(22, 18 + (72 - fallSensitivity) * 0.08));
    const rapidDopplerScore = this.cfarActive ? Math.min(100, rapidExcessDb * 4.2) : 0;
    const lowFreqImpactScore = Math.min(100, massExcessDb * 3.8);
    let confirmedFallEvent = null;
    let impactAnalysisRemainingSec = 0;

    if (this.impactState === 'idle') {
      if (!isSpeechOrNoise && signalLocked) {
        if (massExcessDb >= dynamicThresholdDb) this.lastMassThudMs = nowMs;
        if (rapidExcessDb >= Math.max(10.5, dynamicThresholdDb - 5)) this.lastRapidDopplerMs = nowMs;

        if (
          this.lastMassThudMs > 0 &&
          this.lastRapidDopplerMs > 0 &&
          Math.abs(this.lastMassThudMs - this.lastRapidDopplerMs) <= 300 &&
          nowMs - Math.max(this.lastMassThudMs, this.lastRapidDopplerMs) <= 300
        ) {
          this.impactState = 'analyzing_impact';
          this.impactStartMs = nowMs;
          this.impactMotionFrames = 0;
          this.impactTotalFrames = 0;
          this.impactPeakDoppler = rapidDopplerScore;
          this.impactPeakMass = lowFreqImpactScore;
          this.impactGForce = null;
          this.lastMassThudMs = 0;
          this.lastRapidDopplerMs = 0;
        }
      }
    } else if (this.impactState === 'analyzing_impact') {
      const elapsedMs = nowMs - this.impactStartMs;
      impactAnalysisRemainingSec = Math.max(0, (5000 - elapsedMs) / 1000);
      if (elapsedMs > 600) {
        this.impactTotalFrames++;
        if (this.cfarActive) this.impactMotionFrames++;
      }
      if (elapsedMs >= 5000) {
        const motionRatio =
          this.impactTotalFrames > 0 ? this.impactMotionFrames / this.impactTotalFrames : 0;
        if (motionRatio > 0.22) {
          this.lastFilteredNoteUntilMs = nowMs + 6000;
          this.lastFilteredLabel = 'Gürültü / Normal Hareket Filtrelendi';
        } else {
          confirmedFallEvent = {
            dopplerScore: this.impactPeakDoppler,
            impactScore: this.impactPeakMass,
            gForce: this.impactGForce,
            velocityCmS: velocityCmS ?? 0,
            distanceMeters,
            angleDeg: measuredAngleDeg ?? 0,
            snrDb,
          };
        }
        this.impactState = 'idle';
      }
    }

    // Dynamic Island Live Classifier
    let acousticLabel = `Sessiz Ortam • CFAR Kilitli (${ambientDbfs.toFixed(1)} dBFS)`;
    let acousticTone = 'calm';

    if (this.isSweeping) {
      acousticLabel = 'Kulak Dostu Frekans Kilidi Taranıyor (17.5–19.2 kHz)...';
      acousticTone = 'info';
    } else if (!imuSteady) {
      acousticLabel = 'Cihaz Hareket Halinde — Ölçüm için telefonu sabit bırakın';
      acousticTone = 'warning';
    } else if (!signalLocked) {
      acousticLabel = `Sinyal Kilidi Yok / Donanım Zayıf (SNR +${snrDb.toFixed(0)} dB < 12 dB)`;
      acousticTone = 'warning';
    } else if (isLearningMti || cir?.calibrating) {
      acousticLabel = 'Diferansiyel Oda Yankısı Kalibre Ediliyor (2 sn)...';
      acousticTone = 'info';
    } else if (this.impactState === 'analyzing_impact') {
      acousticLabel = `Darbe Analiz Ediliyor (${Math.ceil(impactAnalysisRemainingSec)} sn hareket kontrolü)...`;
      acousticTone = 'analyzing';
    } else if (nowMs < this.lastFilteredNoteUntilMs) {
      acousticLabel = this.lastFilteredLabel;
      acousticTone = 'info';
    } else if (isSpeechOrNoise) {
      acousticLabel = 'Konuşma / Müzik Algılandı (Filtrelendi)';
      acousticTone = 'info';
    } else if (this.cfarActive && motionDirection === 'approaching') {
      acousticLabel = `Yaklaşan Hedef • +${(velocityCmS ?? 0).toFixed(1)} cm/s${
        distanceMeters ? ` • ${distanceMeters.toFixed(2)} m` : ''
      }`;
      acousticTone = 'warning';
    } else if (this.cfarActive && motionDirection === 'receding') {
      acousticLabel = `Uzaklaşan Hedef • -${(velocityCmS ?? 0).toFixed(1)} cm/s${
        distanceMeters ? ` • ${distanceMeters.toFixed(2)} m` : ''
      }`;
      acousticTone = 'info';
    } else if (iqResult.breathingRpm !== null) {
      acousticLabel = `I/Q Solunum Kilidi • ${iqResult.breathingRpm} nefes/dk (${iqResult.amplitudeMm.toFixed(1)} mm)`;
      acousticTone = 'calm';
    }

    const dopplerScore = this.cfarActive
      ? Math.min(100, Math.max(rapidDopplerScore * 0.85, lowFreqImpactScore * 0.35))
      : 0;

    return {
      isRunning: true,
      hasRealMic: true,
      usingWorklet: this.usingWorklet,
      isSweeping: this.isSweeping,
      signalLocked,
      hardwareResponse: this.hardwareResponse,
      chirpBandLabel: `${(this.chirpFilter.fStart / 1000).toFixed(2)}–${(this.chirpFilter.fEnd / 1000).toFixed(2)}k`,
      sampleRate: this.sampleRate,
      speedOfSound: this.speedOfSound,
      audioChannelMode: this.audioChannelMode,
      reportedChannelCount: this.reportedChannelCount,
      mtiCalibrated: this.mtiCalibrated,
      cirCalibrating: Boolean(cir?.calibrating),
      cfarActive: this.cfarActive,
      carrierFreq: this.carrierFreq,
      lockState: this.lockState,
      lockedSnrDb: Math.round(snrDb),
      ambientDbfs,
      emaAmbientDbfs: this.emaAmbientDbfs,
      snrDb,
      signalQualityPct,
      deltaFHz: signedDeltaFHz,
      velocityCmS,
      signedVelocityCmS,
      motionDirection,
      distanceMeters,
      distanceConfidence,
      measuredAngleDeg,
      doaConfidence,
      trackedTargets,
      noiseFloor: this.noiseFloor,
      microScore: signalLocked ? Math.min(100, Math.round(iqResult.amplitudeMm * 22)) : 0,
      rapidDopplerScore,
      lowFreqImpactScore,
      dopplerScore,
      breathingRpm: iqResult.breathingRpm,
      breathingAmplitudeMm: iqResult.amplitudeMm,
      breathingWarmupSec: iqResult.warmupRemainingSec,
      breathingSqi: iqResult.sqi || 0,
      breathingLocked: iqResult.locked,
      breathingStatusMessage:
        iqResult.statusMessage || 'Sinyal Yetersiz — Göğüs Hizasında Sabitleyin',
      adcClipping: this.adcClipping,
      peakAmp: Number((this.peakAmp || 0).toFixed(3)),
      chirpGain: this.chirpFilter.chirpGain,
      peakSnrDb: Math.max(Math.round(snrDb), Math.round(cir?.peakSnrDb || 0)),
      stillnessSec,
      deskPresent:
        signalLocked &&
        this.deskPresent &&
        (this.cfarActive || iqResult.amplitudeMm >= 0.4 || stillnessSec < 15),
      spectrum: this.spectrumBins,
      waveform: iqResult.waveform,
      binResolutionHz: binHz,
      impactState: this.impactState,
      impactAnalysisRemainingSec,
      confirmedFallEvent,
      doubleClapCancel,
      clapCount: this.clapTimesMs.length,
      acousticLabel,
      acousticTone,
    };
  }

  _idleFrame() {
    this.spectrumBins.fill(0);
    return {
      isRunning: false,
      hasRealMic: false,
      usingWorklet: false,
      isSweeping: false,
      signalLocked: false,
      hardwareResponse: this.hardwareResponse,
      chirpBandLabel: '17.50–19.50k',
      sampleRate: this.sampleRate,
      speedOfSound: this.speedOfSound,
      audioChannelMode: 'mono',
      reportedChannelCount: 1,
      mtiCalibrated: false,
      cirCalibrating: false,
      cfarActive: false,
      carrierFreq: this.carrierFreq,
      lockState: 'idle',
      lockedSnrDb: 0,
      ambientDbfs: null,
      emaAmbientDbfs: null,
      snrDb: 0,
      signalQualityPct: 0,
      deltaFHz: 0,
      velocityCmS: null,
      signedVelocityCmS: null,
      motionDirection: 'stationary',
      distanceMeters: null,
      distanceConfidence: 0,
      measuredAngleDeg: null,
      doaConfidence: 0,
      trackedTargets: [],
      noiseFloor: this.noiseFloor,
      microScore: 0,
      rapidDopplerScore: 0,
      lowFreqImpactScore: 0,
      dopplerScore: 0,
      breathingRpm: null,
      breathingAmplitudeMm: 0,
      breathingWarmupSec: 12,
      breathingSqi: 0,
      breathingLocked: false,
      breathingStatusMessage: 'Sinyal Yetersiz — Göğüs Hizasında Sabitleyin',
      adcClipping: false,
      peakAmp: 0,
      chirpGain: this.chirpFilter.chirpGain,
      peakSnrDb: 0,
      stillnessSec: 0,
      deskPresent: false,
      spectrum: this.spectrumBins,
      waveform: this.iqDemod.waveform,
      binResolutionHz: this.sampleRate / this.fftSize,
      impactState: 'idle',
      impactAnalysisRemainingSec: 0,
      confirmedFallEvent: null,
      doubleClapCancel: false,
      clapCount: 0,
      acousticLabel: 'Radar Beklemede • Başlatmak için dokunun',
      acousticTone: 'idle',
    };
  }

  async runCalibration(onProgress) {
    if (!this.isRunning || !this.hasRealMic) {
      const startRes = await this.start();
      if (!startRes.ok) return { error: startRes.error || 'MIC_REQUIRED' };
    }

    this.isSweeping = true;
    if (this.audioCtx && this.gainCw) {
      this.gainCw.gain.setTargetAtTime(0.0001, this.audioCtx.currentTime, 0.02);
    }
    onProgress?.({
      stage: 'noise_floor',
      progress: 10,
      currentFreq: null,
      message: 'Oda arka plan gürültü tabanı (dBFS) ölçülüyor...',
      samples: [],
    });

    await this._sleep(600);
    let measuredNoiseFloor = -78;
    if (this.analyser && this.freqData) {
      this.analyser.getFloatFrequencyData(this.freqData);
      const binHz = this.sampleRate / this.fftSize;
      const startB = Math.floor(17500 / binHz);
      const endB = Math.min(this.freqData.length - 1, Math.ceil(19400 / binHz));
      let sum = 0;
      let cnt = 0;
      for (let b = startB; b <= endB; b++) {
        if (Number.isFinite(this.freqData[b])) {
          sum += this.freqData[b];
          cnt++;
        }
      }
      if (cnt > 0) measuredNoiseFloor = Math.round(sum / cnt);
    }

    if (this.audioCtx && this.gainCw) {
      this.gainCw.gain.setTargetAtTime(this.carrierGain, this.audioCtx.currentTime, 0.03);
    }

    const results = [];
    for (let i = 0; i < EAR_FRIENDLY_SWEEP_FREQS.length; i++) {
      const freq = this._clampEarFriendlyCw(EAR_FRIENDLY_SWEEP_FREQS[i]);
      if (this.audioCtx && this.oscCw) {
        this.oscCw.frequency.setTargetAtTime(freq, this.audioCtx.currentTime, 0.015);
      }
      const pct = Math.round(18 + ((i + 1) / EAR_FRIENDLY_SWEEP_FREQS.length) * 82);
      onProgress?.({
        stage: 'sweep',
        progress: pct,
        currentFreq: freq,
        message: `${(freq / 1000).toFixed(2)} kHz kulak dostu dönüş SNR ölçülüyor...`,
        samples: [...results],
      });
      await this._sleep(260);
      const snr = Math.round(this._measureTrueCarrierSnr(freq));
      results.push({ freq, snr });
    }

    this.hardwareResponse = results;
    const strong = results.filter((r) => r.snr >= 18);
    const chosen =
      strong.length > 0
        ? strong[strong.length - 1]
        : results.reduce((best, r) => (r.snr > best.snr ? r : best), results[0]);

    this.configure({ carrierFreq: chosen.freq, noiseFloor: measuredNoiseFloor });
    const bestBand = this._selectBest2kSubBand(results);
    this.chirpFilter.prepare(this.audioCtx, bestBand.fStart, bestBand.fEnd);
    this._startFdmChirpLoop();
    this.isSweeping = false;

    const profile = {
      optimalFreq: chosen.freq,
      bestSnr: chosen.snr,
      chirpBand: `${(bestBand.fStart / 1000).toFixed(2)}–${(bestBand.fEnd / 1000).toFixed(2)} kHz`,
      noiseFloor: measuredNoiseFloor,
      samples: results,
      calibratedAt: new Date().toISOString(),
    };

    onProgress?.({
      stage: 'done',
      progress: 100,
      currentFreq: chosen.freq,
      message: `Kilitlendi: ${(chosen.freq / 1000).toFixed(2)} kHz (SNR +${chosen.snr} dB)`,
      samples: results,
      profile,
    });
    return profile;
  }

  playBeep(freq = 880, durationSec = 0.14, volume = 0.25) {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!this.audioCtx && AudioContextClass) this.audioCtx = new AudioContextClass();
      if (!this.audioCtx) return;
      if (this.audioCtx.state === 'suspended') this.audioCtx.resume().catch(() => {});
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, this.audioCtx.currentTime);
      gain.gain.setValueAtTime(volume, this.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + durationSec);
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start();
      osc.stop(this.audioCtx.currentTime + durationSec + 0.02);
    } catch {
      // Ignore
    }
  }

  startSiren() {
    if (this.isSirenActive) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!this.audioCtx && AudioContextClass) this.audioCtx = new AudioContextClass();
      if (!this.audioCtx) return;
      if (this.audioCtx.state === 'suspended') this.audioCtx.resume().catch(() => {});

      const now = this.audioCtx.currentTime;
      this.sirenOsc = this.audioCtx.createOscillator();
      this.sirenOsc.type = 'sawtooth';
      this.sirenOsc.frequency.setValueAtTime(1150, now);

      this.sirenLfo = this.audioCtx.createOscillator();
      this.sirenLfo.type = 'sine';
      this.sirenLfo.frequency.setValueAtTime(2.6, now);

      this.sirenLfoGain = this.audioCtx.createGain();
      this.sirenLfoGain.gain.setValueAtTime(480, now);

      this.sirenGain = this.audioCtx.createGain();
      this.sirenGain.gain.setValueAtTime(0.35, now);

      this.sirenLfo.connect(this.sirenLfoGain);
      this.sirenLfoGain.connect(this.sirenOsc.frequency);
      this.sirenOsc.connect(this.sirenGain);
      this.sirenGain.connect(this.audioCtx.destination);

      this.sirenOsc.start(now);
      this.sirenLfo.start(now);
      this.isSirenActive = true;
    } catch {
      // Ignore
    }
  }

  stopSiren() {
    if (!this.isSirenActive) return;
    try {
      this.sirenOsc?.stop();
      this.sirenLfo?.stop();
      this.sirenOsc?.disconnect();
      this.sirenLfo?.disconnect();
      this.sirenGain?.disconnect();
    } catch {
      // Ignore
    }
    this.sirenOsc = null;
    this.sirenLfo = null;
    this.sirenLfoGain = null;
    this.sirenGain = null;
    this.isSirenActive = false;
  }

  _sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

export const sonarEngine = new SonarEngine();
