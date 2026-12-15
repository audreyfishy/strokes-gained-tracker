/**
 * アプリケーションバージョン管理
 * CalVer形式: vYY.MM.DD-HHMM-MAJOR
 * 例: v25.12.06-0855-1
 * - YY.MM.DD: 日付（自動更新）
 * - HHMM: デプロイ時刻（自動更新）
 * - MAJOR: メジャーバージョン（手動更新）
 */

import versionData from './version.json';

// 現在のバージョン（version.jsonから取得）
export const APP_VERSION = versionData.version;

// バージョン情報をlocalStorageに保存するキー
const VERSION_KEY = 'sg-tracker-version';

/**
 * 保存されているバージョンを取得
 */
export function getSavedVersion(): string | null {
  try {
    return localStorage.getItem(VERSION_KEY);
  } catch {
    return null;
  }
}

/**
 * 現在のバージョンを保存
 */
export function saveCurrentVersion(): void {
  try {
    localStorage.setItem(VERSION_KEY, APP_VERSION);
  } catch {
    console.error('Failed to save version to localStorage');
  }
}

/**
 * バージョンが更新されているかチェック
 */
export function isVersionUpdated(): boolean {
  const savedVersion = getSavedVersion();
  if (!savedVersion) {
    // 初回アクセス
    saveCurrentVersion();
    return false;
  }
  return savedVersion !== APP_VERSION;
}

/**
 * バージョン文字列を比較用の数値に変換
 * 例: "v25.12.06-0855-1" → 2512060855001
 */
export function parseVersionNumber(version: string): number {
  // 新形式: vYY.MM.DD-HHMM-MAJOR
  const newMatch = version.match(/^v?(\d{2})\.(\d{1,2})\.(\d{1,2})-(\d{4})-(\d+)$/);
  if (newMatch) {
    const [, year, month, day, time, major] = newMatch;
    // 日付(YYMMDD) * 10000000 + 時刻(HHMM) * 1000 + メジャー
    return (parseInt(year) * 10000 + parseInt(month) * 100 + parseInt(day)) * 10000000
      + parseInt(time) * 1000 + parseInt(major);
  }

  // 旧形式1: vYY.MM.DD-MAJOR.MINOR
  const oldMatch1 = version.match(/^v?(\d{2})\.(\d{1,2})\.(\d{1,2})-(\d+)\.(\d+)$/);
  if (oldMatch1) {
    const [, year, month, day, major, minor] = oldMatch1;
    return (parseInt(year) * 10000 + parseInt(month) * 100 + parseInt(day)) * 10000000
      + parseInt(major) * 1000 + parseInt(minor);
  }

  // 旧形式2: YYYY.MM.DD-Beta
  const oldMatch2 = version.match(/^(\d{4})\.(\d{1,2})\.(\d{1,2})/);
  if (oldMatch2) {
    const [, year, month, day] = oldMatch2;
    return parseInt(year.slice(2)) * 100000000 + parseInt(month) * 1000000 + parseInt(day) * 10000;
  }

  return 0;
}

/**
 * 保存されているバージョンが古いかチェック
 */
export function isOlderVersion(): boolean {
  const savedVersion = getSavedVersion();
  if (!savedVersion) return false;

  const savedNum = parseVersionNumber(savedVersion);
  const currentNum = parseVersionNumber(APP_VERSION);

  return savedNum < currentNum;
}

/**
 * ハードリロードを実行（キャッシュ、Service Worker、localStorageをクリア）
 */
export async function performHardReload(): Promise<void> {
  try {
    // 1. Service Workerを登録解除
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map(reg => reg.unregister()));
      console.log('[Version] Service Workers unregistered');
    }

    // 2. 全てのキャッシュをクリア
    if ('caches' in window) {
      const cacheNames = await caches.keys();
      await Promise.all(cacheNames.map(name => caches.delete(name)));
      console.log('[Version] Caches cleared:', cacheNames);
    }

    // 3. localStorageをクリア（Firebase認証は保持）
    const keysToKeep = ['firebase:authUser'];
    const keysToRemove: string[] = [];

    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && !keysToKeep.some(k => key.includes(k))) {
        keysToRemove.push(key);
      }
    }

    keysToRemove.forEach(key => localStorage.removeItem(key));
    console.log('[Version] LocalStorage cleared (kept auth)');

    // 4. sessionStorageもクリア
    sessionStorage.clear();

    // 5. 新しいバージョンを保存
    saveCurrentVersion();

    // 6. キャッシュなしでハードリロード
    // location.reload(true) は非推奨なので、URLにタイムスタンプを追加
    const url = new URL(window.location.href);
    url.searchParams.set('_reload', Date.now().toString());
    window.location.href = url.toString();
  } catch (error) {
    console.error('Hard reload failed:', error);
    // フォールバック: 通常のリロード
    window.location.reload();
  }
}

/**
 * バージョン表示用の短縮形式
 * 例: "v25.12.06-0855-1" → "v1"
 */
export function getVersionLabel(): string {
  // vYY.MM.DD-HHMM-MAJOR 形式からMAJORを抽出
  const match = APP_VERSION.match(/-(\d+)$/);
  if (match) {
    return `v${match[1]}`;
  }
  return APP_VERSION;
}
