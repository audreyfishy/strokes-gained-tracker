/**
 * Google Analytics ユーティリティ
 * 
 * React アプリ内でのページビューとイベントを追跡
 */

declare global {
  interface Window {
    gtag?: (
      command: 'config' | 'event' | 'js',
      targetId: string | Date,
      config?: Record<string, any>
    ) => void;
    dataLayer?: any[];
  }
}

/** GA4 の測定 ID。未設定なら Google Analytics は一切読み込まない */
const GA_MEASUREMENT_ID = import.meta.env.VITE_GA_MEASUREMENT_ID;

/**
 * Google Analytics を遅延読み込みする（VITE_GA_MEASUREMENT_ID 設定時のみ）
 */
export const initAnalytics = (): void => {
  if (!GA_MEASUREMENT_ID || typeof window === 'undefined') return;

  window.addEventListener('load', () => {
    setTimeout(() => {
      const script = document.createElement('script');
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
      document.head.appendChild(script);

      window.dataLayer = window.dataLayer || [];
      // gtag.js は配列ではなく arguments オブジェクトを要求する
      window.gtag = function () {
        // eslint-disable-next-line prefer-rest-params
        window.dataLayer!.push(arguments);
      };
      window.gtag('js', new Date());
      window.gtag('config', GA_MEASUREMENT_ID);
    }, 2000);
  });
};

/**
 * Google Analytics が有効かチェック
 */
export const isGAEnabled = (): boolean => {
  return typeof window !== 'undefined' && typeof window.gtag === 'function';
};

/**
 * ページビューを送信
 * @param path ページパス（例: /rounds, /stats）
 * @param title ページタイトル（オプション）
 */
export const trackPageView = (path: string, title?: string): void => {
  if (!GA_MEASUREMENT_ID || !isGAEnabled()) {
    console.debug('GA not loaded, skipping pageview:', path);
    return;
  }

  window.gtag!('config', GA_MEASUREMENT_ID, {
    page_path: path,
    page_title: title || document.title,
  });

  console.debug('GA pageview tracked:', path);
};

/**
 * カスタムイベントを送信
 * @param eventName イベント名
 * @param eventParams イベントパラメータ
 */
export const trackEvent = (
  eventName: string,
  eventParams?: Record<string, any>
): void => {
  if (!isGAEnabled()) {
    console.debug('GA not loaded, skipping event:', eventName);
    return;
  }

  window.gtag!('event', eventName, eventParams);
  console.debug('GA event tracked:', eventName, eventParams);
};

/**
 * よく使うイベントのヘルパー関数
 */
export const analytics = {
  // ラウンド関連
  roundCreated: () => trackEvent('round_created', { event_category: 'engagement' }),
  roundCompleted: (roundId: string) => trackEvent('round_completed', {
    event_category: 'engagement',
    round_id: roundId
  }),
  roundDeleted: () => trackEvent('round_deleted', { event_category: 'engagement' }),

  // ショット関連
  shotRecorded: (shotNumber: number) => trackEvent('shot_recorded', {
    event_category: 'engagement',
    shot_number: shotNumber
  }),

  // 統計関連
  statsViewed: (statsType: string) => trackEvent('stats_viewed', {
    event_category: 'engagement',
    stats_type: statsType
  }),

  // グループ関連
  groupCreated: () => trackEvent('group_created', { event_category: 'engagement' }),
  groupJoined: (groupId: string) => trackEvent('group_joined', {
    event_category: 'engagement',
    group_id: groupId
  }),

  // ユーザー関連
  userLogin: (method: string) => trackEvent('login', {
    method: method // 'google', 'email', etc.
  }),
  userSignup: (method: string) => trackEvent('sign_up', {
    method: method
  }),
};
