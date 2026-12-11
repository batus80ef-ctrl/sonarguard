import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Real Device Hardware Telemetry Hook (V5):
 *  - Battery Status API (navigator.getBattery)
 *  - 3-Axis Accelerometer (DeviceMotionEvent with iOS 13+ requestPermission)
 *  - Gyroscope / Compass Heading (DeviceOrientationEvent for Mono DoA Sweep Fallback)
 *  - GPS Geolocation (navigator.geolocation)
 *  - Contact Picker API feature detection
 */
export function useDeviceSensors({ onHighGForce }) {
  // 1. Real Battery Status
  const [battery, setBattery] = useState({
    supported: false,
    level: null,
    charging: null,
  });

  useEffect(() => {
    let batteryObj = null;
    let mounted = true;

    const updateBattery = (b) => {
      if (!mounted) return;
      setBattery({
        supported: true,
        level: Math.round(b.level * 100),
        charging: Boolean(b.charging),
      });
    };

    if (typeof navigator !== 'undefined' && typeof navigator.getBattery === 'function') {
      navigator
        .getBattery()
        .then((b) => {
          batteryObj = b;
          updateBattery(b);
          b.addEventListener('levelchange', () => updateBattery(b));
          b.addEventListener('chargingchange', () => updateBattery(b));
        })
        .catch(() => {
          if (mounted) setBattery({ supported: false, level: null, charging: null });
        });
    }

    return () => {
      mounted = false;
      if (batteryObj) {
        batteryObj.removeEventListener('levelchange', updateBattery);
        batteryObj.removeEventListener('chargingchange', updateBattery);
      }
    };
  }, []);

  // 2. Real 3-Axis Accelerometer (DeviceMotionEvent)
  const [motion, setMotion] = useState({
    supported: typeof window !== 'undefined' && 'DeviceMotionEvent' in window,
    active: false,
    permissionRequired:
      typeof window !== 'undefined' &&
      typeof DeviceMotionEvent !== 'undefined' &&
      typeof DeviceMotionEvent.requestPermission === 'function',
    permissionDenied: false,
    gForce: null,
    peakG: null,
    isSteady: true,
  });

  const gForceRef = useRef(null);
  const imuUnsteadyUntilRef = useRef(0);
  const imuSteadyRef = useRef(true);
  const onHighGForceRef = useRef(onHighGForce);
  useEffect(() => {
    onHighGForceRef.current = onHighGForce;
  }, [onHighGForce]);

  const attachMotionListener = useCallback(() => {
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) return;

    const handler = (event) => {
      const acc = event.accelerationIncludingGravity || event.acceleration;
      if (!acc || (acc.x === null && acc.y === null && acc.z === null)) return;
      const ax = acc.x || 0;
      const ay = acc.y || 0;
      const az = acc.z || 0;
      const g = Math.sqrt(ax * ax + ay * ay + az * az) / 9.80665;
      gForceRef.current = g;

      // IMU Stability Check: Flag device unsteady if shaken/moved in hand (|g - 1.0| > 0.22g)
      const nowMs = performance.now();
      if (Math.abs(g - 1.0) > 0.22) {
        imuUnsteadyUntilRef.current = nowMs + 1200;
      }
      const isSteady = nowMs >= imuUnsteadyUntilRef.current;
      imuSteadyRef.current = isSteady;

      setMotion((prev) => ({
        ...prev,
        active: true,
        gForce: g,
        peakG: prev.peakG === null ? g : Math.max(prev.peakG, g),
        isSteady,
      }));

      if (g >= 2.4 && typeof onHighGForceRef.current === 'function') {
        onHighGForceRef.current(g);
      }
    };

    window.addEventListener('devicemotion', handler);
    return () => window.removeEventListener('devicemotion', handler);
  }, []);

  useEffect(() => {
    if (!motion.supported || motion.permissionRequired) return;
    return attachMotionListener();
  }, [motion.supported, motion.permissionRequired, attachMotionListener]);

  // 3. Real Gyroscope / Compass Heading (DeviceOrientationEvent for Mono DoA Sweep)
  const [orientation, setOrientation] = useState({
    supported: typeof window !== 'undefined' && 'DeviceOrientationEvent' in window,
    active: false,
    relativeDeg: null, // -90..+90 relative to start heading
    alpha: null,
  });
  const gyroDegRef = useRef(null);
  const initialAlphaRef = useRef(null);

  const attachOrientationListener = useCallback(() => {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return;

    const handler = (event) => {
      if (typeof event.alpha !== 'number') return;
      if (initialAlphaRef.current === null) {
        initialAlphaRef.current = event.alpha;
      }
      // Compute shortest signed angular delta (-180..+180)
      let delta = initialAlphaRef.current - event.alpha;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      const clamped = Math.max(-90, Math.min(90, delta));
      gyroDegRef.current = clamped;

      setOrientation({
        supported: true,
        active: true,
        relativeDeg: Math.round(clamped),
        alpha: Math.round(event.alpha),
      });
    };

    window.addEventListener('deviceorientation', handler);
    return () => window.removeEventListener('deviceorientation', handler);
  }, []);

  useEffect(() => {
    const needsPerm =
      typeof DeviceOrientationEvent !== 'undefined' &&
      typeof DeviceOrientationEvent.requestPermission === 'function';
    if (!orientation.supported || needsPerm) return;
    return attachOrientationListener();
  }, [orientation.supported, attachOrientationListener]);

  const requestMotionPermission = useCallback(async () => {
    let granted = true;
    if (
      typeof DeviceMotionEvent !== 'undefined' &&
      typeof DeviceMotionEvent.requestPermission === 'function'
    ) {
      try {
        const res = await DeviceMotionEvent.requestPermission();
        if (res === 'granted') {
          setMotion((prev) => ({ ...prev, permissionRequired: false, permissionDenied: false }));
          attachMotionListener();
        } else {
          setMotion((prev) => ({ ...prev, permissionDenied: true }));
          granted = false;
        }
      } catch {
        setMotion((prev) => ({ ...prev, permissionDenied: true }));
        granted = false;
      }
    }
    if (
      typeof DeviceOrientationEvent !== 'undefined' &&
      typeof DeviceOrientationEvent.requestPermission === 'function'
    ) {
      try {
        const oRes = await DeviceOrientationEvent.requestPermission();
        if (oRes === 'granted') attachOrientationListener();
      } catch {
        // Optional orientation permission
      }
    }
    return granted;
  }, [attachMotionListener, attachOrientationListener]);

  // 4. Real GPS Location
  const [location, setLocation] = useState({
    supported: typeof navigator !== 'undefined' && 'geolocation' in navigator,
    lat: null,
    lng: null,
    accuracy: null,
    updatedAt: null,
    error: null,
    loading: false,
  });

  const fetchCurrentLocation = useCallback(() => {
    return new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
        setLocation((prev) => ({ ...prev, supported: false, error: 'Desteklenmiyor' }));
        resolve(null);
        return;
      }
      setLocation((prev) => ({ ...prev, loading: true, error: null }));
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const next = {
            supported: true,
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            updatedAt: Date.now(),
            error: null,
            loading: false,
          };
          setLocation(next);
          resolve(next);
        },
        (err) => {
          setLocation((prev) => ({
            ...prev,
            loading: false,
            error: err?.message || 'Konum izni alınamadı',
          }));
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 }
      );
    });
  }, []);

  const contactPickerSupported =
    typeof navigator !== 'undefined' &&
    'contacts' in navigator &&
    typeof window !== 'undefined' &&
    'ContactsManager' in window;

  return {
    battery,
    motion,
    gForceRef,
    imuSteadyRef,
    orientation,
    gyroDegRef,
    requestMotionPermission,
    location,
    fetchCurrentLocation,
    contactPickerSupported,
  };
}
