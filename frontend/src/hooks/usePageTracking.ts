import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { trackPageView } from '../utils/analytics';

/**
 * React Router のページ遷移を自動的に Google Analytics に送信するフック
 * 
 * App.tsx で一度呼び出すだけで、全てのページ遷移が追跡される
 */
export const usePageTracking = () => {
  const location = useLocation();

  useEffect(() => {
    // ページ遷移時に GA にページビューを送信
    trackPageView(location.pathname + location.search);
  }, [location]);
};
