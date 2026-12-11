// SonarGuard OTA & In-Place APK Update Checker
// Checks GitHub Releases (tag: ota-latest) for newer versionCode built by GitHub Actions.

/* global __APP_VERSION_CODE__, __APP_VERSION_NAME__ */

export const CURRENT_VERSION_CODE =
  typeof __APP_VERSION_CODE__ !== 'undefined' ? Number(__APP_VERSION_CODE__) : 1;

export const CURRENT_VERSION_NAME =
  typeof __APP_VERSION_NAME__ !== 'undefined' ? String(__APP_VERSION_NAME__) : '1.0.1';

const OTA_MANIFEST_URL =
  'https://github.com/batus80ef-ctrl/sonarguard/releases/download/ota-latest/ota-update.json';

const GITHUB_RELEASE_API_URL =
  'https://api.github.com/repos/batus80ef-ctrl/sonarguard/releases/tags/ota-latest';

/**
 * Fetches latest release metadata and returns update info if remote versionCode > CURRENT_VERSION_CODE.
 * Never throws; returns null on offline/CORS/network error.
 */
export async function checkForOtaUpdate() {
  try {
    // Primary: direct ota-update.json (works in Capacitor WebView & native)
    let manifest = null;
    try {
      const res = await fetch(`${OTA_MANIFEST_URL}?t=${Date.now()}`, {
        cache: 'no-store',
        mode: 'cors',
      });
      if (res.ok) {
        manifest = await res.json();
      }
    } catch {
      // Fallback: GitHub REST API (CORS-friendly in browsers)
      const apiRes = await fetch(GITHUB_RELEASE_API_URL, {
        cache: 'no-store',
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (apiRes.ok) {
        const release = await apiRes.json();
        const apkAsset = release.assets?.find((a) => a.name?.endsWith('.apk'));
        const zipAsset = release.assets?.find((a) => a.name === 'ota-bundle.zip');
        const match = String(release.name || release.body || '').match(/1\.0\.(\d+)/);
        const parsedCode = match ? Number(match[1]) : 0;
        if (parsedCode > 0) {
          manifest = {
            versionCode: parsedCode,
            versionName: `1.0.${parsedCode}`,
            apkUrl: apkAsset?.browser_download_url || '',
            bundleUrl: zipAsset?.browser_download_url || '',
            publishedAt: release.published_at || '',
          };
        }
      }
    }

    if (!manifest || typeof manifest.versionCode !== 'number') return null;

    if (manifest.versionCode > CURRENT_VERSION_CODE) {
      return {
        versionCode: manifest.versionCode,
        versionName: manifest.versionName || `1.0.${manifest.versionCode}`,
        apkUrl:
          manifest.apkUrl ||
          'https://github.com/batus80ef-ctrl/sonarguard/releases/download/ota-latest/SonarGuard-debug.apk',
        bundleUrl:
          manifest.bundleUrl ||
          'https://github.com/batus80ef-ctrl/sonarguard/releases/download/ota-latest/ota-bundle.zip',
        publishedAt: manifest.publishedAt || '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Applies the update with one tap:
 * - On Android / Capacitor: opens the signed APK URL so Android updates in-place without uninstalling.
 * - On Web PWA: clears Service Worker caches and reloads the latest assets.
 */
export async function applyOtaUpdate(updateInfo) {
  const isNative =
    typeof window !== 'undefined' &&
    Boolean(window.Capacitor?.isNativePlatform?.() || /Android/i.test(navigator.userAgent));

  if (isNative && updateInfo?.apkUrl) {
    window.open(updateInfo.apkUrl, '_system');
    return 'apk';
  }

  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
    }
  } catch {
    // ignore cache clear error
  }
  window.location.reload();
  return 'web';
}
