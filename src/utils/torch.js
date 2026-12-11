/**
 * Camera Flashlight (Torch) Strobe Controller for Room Shield Deterrent Mode
 * Gracefully degrades on desktop or devices without torch support.
 */

class TorchStrobeController {
  constructor() {
    this.stream = null;
    this.track = null;
    this.intervalId = null;
    this.isOn = false;
  }

  async startStrobe() {
    this.stopStrobe();
    if (!navigator.mediaDevices?.getUserMedia) return false;

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      this.track = this.stream.getVideoTracks()[0];
      if (!this.track) {
        this.stopStrobe();
        return false;
      }

      const caps = typeof this.track.getCapabilities === 'function' ? this.track.getCapabilities() : {};
      if (!caps.torch) {
        this.stopStrobe();
        return false;
      }

      this.isOn = true;
      await this.track.applyConstraints({ advanced: [{ torch: true }] }).catch(() => {});

      this.intervalId = setInterval(() => {
        if (!this.track) return;
        this.isOn = !this.isOn;
        this.track.applyConstraints({ advanced: [{ torch: this.isOn }] }).catch(() => {});
      }, 280);

      return true;
    } catch {
      this.stopStrobe();
      return false;
    }
  }

  stopStrobe() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    if (this.track) {
      try {
        this.track.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {});
        this.track.stop();
      } catch {
        // Ignore
      }
      this.track = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.isOn = false;
  }
}

export const torchStrobe = new TorchStrobeController();
