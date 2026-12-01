import { Capacitor, registerPlugin } from '@capacitor/core';

interface ApkUpdaterPlugin {
  installApk(options: { url: string }): Promise<{ message: string }>;
}

const ApkUpdater = registerPlugin<ApkUpdaterPlugin>('ApkUpdater');

export async function installLatestAndroidUpdate(): Promise<{ message: string }> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    throw new Error('Pembaruan langsung hanya tersedia pada aplikasi Android.');
  }

  const response = await fetch(
    'https://api.github.com/repos/ellycomp/Bank-Soal-Bahasa-Arab/releases/tags/apk-latest',
    { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' }
  );
  if (!response.ok) throw new Error('Tidak dapat memeriksa versi terbaru. Periksa koneksi internet.');
  const release = await response.json();
  const asset = Array.isArray(release.assets)
    ? release.assets.find((item: { name?: string }) => item.name === 'app-debug.apk')
    : null;
  if (!asset?.browser_download_url) {
    throw new Error('File APK terbaru belum tersedia pada server pembaruan.');
  }

  const result = await ApkUpdater.installApk({ url: asset.browser_download_url });
  return result;
}
