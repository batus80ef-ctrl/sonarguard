export const HAPTIC_PATTERNS = {
  tap: [15],
  modeSwitch: [20, 30, 20],
  warning: [80, 60, 80],
  critical: [220, 80, 220, 80, 320],
  countdownTick: [45],
  calibrationDone: [30, 40, 80],
};

export function triggerHaptic(patternName, enabled = true) {
  if (!enabled) return;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  const pattern = HAPTIC_PATTERNS[patternName] || HAPTIC_PATTERNS.tap;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore vibration errors on restricted devices
  }
}
