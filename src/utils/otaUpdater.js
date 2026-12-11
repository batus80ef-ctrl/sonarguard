// SonarGuard Persistent OTA & In-Place APK Update Engine
// Downloads ota-bundle.zip from GitHub Releases (tag: ota-latest), extracts into
// Capacitor Filesystem (Directory.Data/ota-dist) so MainActivity.java loads it
// permanently via bridge.setServerBasePath(...) across app restarts.

import { Filesystem, Directory } from '@capacitor/filesystem';
import { unzipSync } from 'fflate';

/* global __APP_VERSION_CODE__, __APP_VERSION_NAME__ */

const OTA_VERSION_STORAGE_KEY = 'sonarguard_ota_version_code';

function getStoredOtaVersion() {
  try {
    const v = Number(localStorage.getItem(OTA_VERSION_STORAGE_KEY));
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
}

const BUNDLED_VERSION_CODE =
  typeof __APP_VERSION_CODE__ !== 'undefined' ? Number(__APP_VERSION_CODE__) : 1;

export const CURRENT_VERSION_CODE = Math.max(BUNDLED_VERSION_CODE, getStoredOtaVersion());

export const CURRENT_VERSION_NAME =
  CURRENT_VERSION_CODE > BUNDLED_VERSION_CODE
    ? `1.0.${CURRENT_VERSION_CODE}`
    : typeof __APP_VERSION_NAME__ !== 'undefined'
    ? String(__APP_VERSION_NAME__)
    : '1.0.1';

const OTA_MANIFEST_URL =
  'https://github.com/batus80ef-ctrl/sonarguard/releases/download/ota-latest/ota-update.json';

const GITHUB_RELEASE_API_URL =
  'https://api.github.com/repos/batus80ef-ctrl/sonarguard/releases/tags/ota-latest';

function uint8ToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode.apply(null, sub);
  }
  return btoa(binary);
}

/**
 * Fetches latest release metadata and returns update info if remote versionCode > CURRENT_VERSION_CODE.
 */
export async function checkForOtaUpdate() {
  try {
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
 * Extracts ota-bundle.zip into Capacitor Directory.Data/ota-dist so MainActivity.java
 * loads it permanently via bridge.setServerBasePath(...). Falls back to APK or PWA reload.
 */
export async function applyOtaUpdate(updateInfo, onProgress) {
  const isCapacitorNative =
    typeof window !== 'undefined' && Boolean(window.Capacitor?.isNativePlatform?.());

  if (isCapacitorNative && updateInfo?.bundleUrl) {
    try {
      onProgress?.('OTA paketi indiriliyor...');
      const res = await fetch(`${updateInfo.bundleUrl}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const arrayBuf = await res.arrayBuffer();

      onProgress?.('Paket açılıyor...');
      const files = unzipSync(new Uint8Array(arrayBuf));
      const entries = Object.entries(files).filter(([name]) => !name.endsWith('/'));

      let hasIndexHtml = false;
      let written = 0;

      for (const [rawName, data] of entries) {
        const cleanName = rawName.replace(/^\.?\//, '').replace(/^dist\//, '');
        if (!cleanName || cleanName.includes('..')) continue;
        if (cleanName === 'index.html') hasIndexHtml = true;

        await Filesystem.writeFile({
          path: `ota-dist/${cleanName}`,
          data: uint8ToBase64(data),
          directory: Directory.Data,
          recursive: true,
        });
        written++;
        if (written % 3 === 0 || written === entries.length) {
          onProgress?.(`Kuruluyor (${written}/${entries.length})...`);
        }
      }

      if (!hasIndexHtml) {
        throw new Error('index.html bulunamadı');
      }

      try {
        localStorage.setItem(OTA_VERSION_STORAGE_KEY, String(updateInfo.versionCode));
      } catch {
        // Ignore storage error
      }

      onProgress?.('Güncelleme hazır — Yeniden başlatılıyor...');
      return { ok: true, mode: 'ota-persistent', filesWritten: written };
    } catch {
      // Fallback to signed in-place APK download
      if (updateInfo?.apkUrl) {
        window.open(updateInfo.apkUrl, '_system');
        return { ok: true, mode: 'apk-fallback' };
      }
      return { ok: false, mode: 'error' };
    }
  }

  // Android browser (non-Capacitor) -> open signed APK
  if (/Android/i.test(navigator.userAgent) && updateInfo?.apkUrl) {
    window.open(updateInfo.apkUrl, '_system');
    return { ok: true, mode: 'apk' };
  }

  // Web PWA -> clear Service Worker cache and reload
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
    // Ignore
  }
  window.location.reload();
  return { ok: true, mode: 'web' };
}
