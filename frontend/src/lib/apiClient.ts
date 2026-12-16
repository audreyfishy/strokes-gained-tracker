import axios from 'axios';
import { auth } from './firebase';

// Axiosの型を拡張してmetadataを追加
declare module 'axios' {
  interface InternalAxiosRequestConfig {
    metadata?: {
      startTime: number;
    };
  }
}

const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1',
  headers: {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-cache',
    'Pragma': 'no-cache',
  },
  withCredentials: true,
  timeout: 30000, // 30秒タイムアウト（全期間バッチ取得対応）
});

// コールドスタート検出の状態管理
interface ColdStartState {
  isServerWarm: boolean;
  isCheckingColdStart: boolean;
  listeners: Set<(isColdStart: boolean) => void>;
}

const coldStartState: ColdStartState = {
  isServerWarm: false,
  isCheckingColdStart: false,
  listeners: new Set(),
};

// コールドスタートリスナーを登録
export function onColdStartChange(listener: (isColdStart: boolean) => void): () => void {
  coldStartState.listeners.add(listener);
  // 現在の状態を通知
  if (coldStartState.isCheckingColdStart) {
    listener(true);
  }
  return () => coldStartState.listeners.delete(listener);
}

// リスナーに通知
function notifyColdStartChange(isColdStart: boolean) {
  coldStartState.listeners.forEach((listener) => listener(isColdStart));
}

// コールドスタート検出閾値（ミリ秒）
const COLD_START_THRESHOLD_MS = 2500;

// E2E bypass auth for dev environment
const shouldBypassAuth = import.meta.env.VITE_E2E_BYPASS_AUTH === '1';
const firestoreEnv = import.meta.env.VITE_FIRESTORE_ENV;

/** User the app acts as when VITE_E2E_BYPASS_AUTH=1. AuthContext must use the same id, or owner-only UI is hidden. */
export const DEV_USER_ID = import.meta.env.VITE_DEV_USER_UID || 'playwright-user';

// Request interceptor to add auth token and measure time
apiClient.interceptors.request.use(
  async (config) => {
    // リクエスト開始時刻を記録
    config.metadata = { startTime: Date.now() };

    // まだサーバーがウォームでなく、チェック中でない場合
    if (!coldStartState.isServerWarm && !coldStartState.isCheckingColdStart) {
      coldStartState.isCheckingColdStart = true;
      notifyColdStartChange(true);
    }

    // E2Eテスト時（dev環境のみ）X-Dev-Userヘッダーで認証をバイパス
    if (shouldBypassAuth && firestoreEnv === 'dev') {
      config.headers['X-Dev-User'] = DEV_USER_ID;
      return config;
    }

    const user = auth.currentUser;
    console.log('[apiClient] Current user:', user?.uid);
    if (user) {
      try {
        const token = await user.getIdToken();
        console.log('[apiClient] Got token:', token.substring(0, 20) + '...');
        config.headers.Authorization = `Bearer ${token}`;
      } catch (error) {
        console.error('[apiClient] Failed to get token:', error);
      }
    } else {
      console.log('[apiClient] No user logged in');
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor to handle token refresh and cold start detection
apiClient.interceptors.response.use(
  (response) => {
    // レスポンス時間を計測
    const startTime = response.config.metadata?.startTime;
    if (startTime) {
      const duration = Date.now() - startTime;
      console.log(`[apiClient] Request completed in ${duration}ms`);

      // コールドスタートチェック
      if (!coldStartState.isServerWarm) {
        if (duration >= COLD_START_THRESHOLD_MS) {
          console.log('[apiClient] Cold start detected');
        }
        // サーバーがウォームになった
        coldStartState.isServerWarm = true;
        coldStartState.isCheckingColdStart = false;
        notifyColdStartChange(false);
      }
    }
    return response;
  },
  async (error) => {
    // エラーでもコールドスタートチェックを完了
    if (coldStartState.isCheckingColdStart) {
      coldStartState.isServerWarm = true;
      coldStartState.isCheckingColdStart = false;
      notifyColdStartChange(false);
    }

    const originalRequest = error.config;

    // If 401 and haven't retried yet, try to refresh token
    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;

      try {
        const user = auth.currentUser;
        if (user) {
          // Force token refresh
          const token = await user.getIdToken(true);
          originalRequest.headers.Authorization = `Bearer ${token}`;
          return apiClient(originalRequest);
        }
      } catch (refreshError) {
        // Token refresh failed, redirect to login
        window.location.href = '/login';
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

// サーバー状態をリセット（ページ再読み込み時など）
export function resetServerWarmState() {
  coldStartState.isServerWarm = false;
  coldStartState.isCheckingColdStart = false;
}

export { apiClient };
export default apiClient;
