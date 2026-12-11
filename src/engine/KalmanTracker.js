/**
 * KalmanTracker.js — 2D Polar Target Tracking Filter (Angle θ, Range r, Radial Velocity v)
 *
 * Smooths single-frame acoustic jumps, maintains persistent target IDs (H-01 Motion, H-02 Sound),
 * computes velocity/direction vector arrows and signal confidence percentage (Güven %).
 */

class SingleTargetKalman {
  constructor(id, kind) {
    this.id = id; // 'H-01' | 'H-02'
    this.kind = kind; // 'motion' | 'sound'
    this.active = false;
    this.lastSeenMs = 0;
    this.ageFrames = 0;

    // State: angle (deg -90..+90), range (m 0.3..5.0), velocity (cm/s)
    this.theta = 0;
    this.thetaDot = 0;
    this.range = 1.8;
    this.rangeDot = 0;
    this.velocity = 0;

    // Diagonal state error covariance
    this.pTheta = 120;
    this.pRange = 1.5;
    this.pVel = 400;

    // Latest metadata
    this.confidence = 0;
    this.dbfs = -75;
    this.uncertaintyDeg = 18;
  }

  predict(dtSec) {
    if (!this.active) return;
    const dt = Math.min(0.2, Math.max(0.008, dtSec));
    // Constant-velocity kinematic prediction with gentle damping
    this.theta = Math.max(-90, Math.min(90, this.theta + this.thetaDot * dt));
    this.thetaDot *= 0.92;
    this.range = Math.max(0.3, Math.min(5.0, this.range + this.rangeDot * dt));
    this.rangeDot *= 0.9;

    // Process noise Q
    this.pTheta += 28 * dt;
    this.pRange += 0.35 * dt;
    this.pVel += 95 * dt;
  }

  update({ angleDeg, rangeMeters, velocityCmS, dbfs, measurementConfidence, nowMs }) {
    const dtSec = this.lastSeenMs > 0 ? (nowMs - this.lastSeenMs) / 1000 : 0.033;

    if (!this.active || nowMs - this.lastSeenMs > 2400) {
      // Initialize fresh track
      this.active = true;
      this.theta = Number.isFinite(angleDeg) ? angleDeg : 0;
      this.thetaDot = 0;
      this.range = Number.isFinite(rangeMeters) ? rangeMeters : 1.8;
      this.rangeDot = 0;
      this.velocity = Number.isFinite(velocityCmS) ? velocityCmS : 0;
      this.pTheta = 65;
      this.pRange = 0.8;
      this.pVel = 220;
      this.ageFrames = 1;
      this.lastSeenMs = nowMs;
      this.dbfs = dbfs ?? -65;
      this.confidence = Math.min(95, Math.max(35, Math.round(measurementConfidence || 55)));
      this.uncertaintyDeg = 22;
      return;
    }

    this.predict(dtSec);

    // Measurement noise R (lower when measurementConfidence is high)
    const confNorm = Math.max(0.2, Math.min(1, (measurementConfidence || 50) / 100));
    const rTheta = 18 / confNorm;
    const rRange = 0.45 / confNorm;
    const rVel = 60 / confNorm;

    // Kalman Gains
    if (Number.isFinite(angleDeg)) {
      const innovTheta = angleDeg - this.theta;
      // Reject wild >75° single-frame outliers when track is mature
      const gatedInnov =
        this.ageFrames > 6 && Math.abs(innovTheta) > 65
          ? Math.sign(innovTheta) * 20
          : innovTheta;
      const kTheta = this.pTheta / (this.pTheta + rTheta);
      this.theta = Math.max(-90, Math.min(90, this.theta + kTheta * gatedInnov));
      this.thetaDot = this.thetaDot * 0.7 + (gatedInnov / Math.max(0.02, dtSec)) * 0.3;
      this.pTheta = (1 - kTheta) * this.pTheta;
    }

    if (Number.isFinite(rangeMeters)) {
      const innovR = rangeMeters - this.range;
      const kR = this.pRange / (this.pRange + rRange);
      this.range = Math.max(0.3, Math.min(5.0, this.range + kR * innovR));
      this.rangeDot = this.rangeDot * 0.75 + (innovR / Math.max(0.02, dtSec)) * 0.25;
      this.pRange = (1 - kR) * this.pRange;
    }

    if (Number.isFinite(velocityCmS)) {
      const innovV = velocityCmS - this.velocity;
      const kV = this.pVel / (this.pVel + rVel);
      this.velocity = this.velocity + kV * innovV;
      this.pVel = (1 - kV) * this.pVel;
    }

    this.ageFrames = Math.min(120, this.ageFrames + 1);
    this.lastSeenMs = nowMs;
    if (Number.isFinite(dbfs)) this.dbfs = dbfs;

    const maturityBonus = Math.min(20, this.ageFrames * 1.4);
    this.confidence = Math.round(
      Math.max(25, Math.min(98, (measurementConfidence || 60) * 0.78 + maturityBonus))
    );
    this.uncertaintyDeg = Math.round(Math.max(8, Math.min(28, 30 - this.confidence * 0.22)));
  }

  getSnapshot(nowMs) {
    if (!this.active) return null;
    const staleMs = nowMs - this.lastSeenMs;
    if (staleMs > 2800) {
      this.active = false;
      return null;
    }
    const fade = Math.max(0, 1 - staleMs / 2800);
    return {
      id: this.id,
      kind: this.kind,
      angleDeg: this.theta,
      angleRate: this.thetaDot,
      rangeMeters: this.range,
      velocityCmS: this.velocity,
      dbfs: this.dbfs,
      confidence: Math.round(this.confidence * (0.4 + 0.6 * fade)),
      uncertaintyDeg: this.uncertaintyDeg,
      fade,
    };
  }

  reset() {
    this.active = false;
    this.ageFrames = 0;
    this.lastSeenMs = 0;
  }
}

export class KalmanTargetManager {
  constructor() {
    this.motionTrack = new SingleTargetKalman('H-01', 'motion');
    this.soundTrack = new SingleTargetKalman('H-02', 'sound');
  }

  updateMotion(measurement) {
    this.motionTrack.update(measurement);
  }

  updateSound(measurement) {
    this.soundTrack.update(measurement);
  }

  getTracks(nowMs) {
    const list = [];
    const m = this.motionTrack.getSnapshot(nowMs);
    if (m) list.push(m);
    const s = this.soundTrack.getSnapshot(nowMs);
    if (s) list.push(s);
    return list;
  }

  reset() {
    this.motionTrack.reset();
    this.soundTrack.reset();
  }
}
