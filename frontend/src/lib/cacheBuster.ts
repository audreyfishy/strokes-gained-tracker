const HOME_CACHE_BUSTER_KEY = 'sg-home-cache-buster-ran';
const CACHE_BUSTER_SESSION_TTL_MS = 5 * 60 * 1000; // run at most once per session every 5 minutes

const isBrowser = typeof window !== 'undefined';

const purgeAllCaches = async () => {
  if (!isBrowser || !('caches' in window)) {
    return;
  }
  const cacheNames = await caches.keys();
  await Promise.all(cacheNames.map((cacheName) => caches.delete(cacheName)));
};

export const refreshHomeAppShellCaches = async (): Promise<'reload' | 'cleared' | 'skipped'> => {
  if (!isBrowser) {
    return 'skipped';
  }

  let lastRun = 0;
  try {
    const raw = sessionStorage.getItem(HOME_CACHE_BUSTER_KEY);
    lastRun = raw ? Number(raw) : 0;
  } catch (error) {
    console.warn('Unable to read cache buster timestamp', error);
  }

  const lastRunNum = lastRun;
  if (Date.now() - lastRunNum < CACHE_BUSTER_SESSION_TTL_MS) {
    return 'skipped';
  }

  try {
    sessionStorage.setItem(HOME_CACHE_BUSTER_KEY, Date.now().toString());
  } catch (error) {
    console.warn('Unable to persist cache buster timestamp', error);
  }

  // サービスワーカーは無効化されたため、キャッシュのクリアのみ行う
  await purgeAllCaches();

  return 'cleared';
};
