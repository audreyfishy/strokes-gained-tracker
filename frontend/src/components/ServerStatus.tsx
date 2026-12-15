import { useState, useEffect } from 'react';
import { onColdStartChange } from '../lib/apiClient';
import './ServerStatus.css';

/**
 * サーバーのコールドスタート状態を表示するコンポーネント
 * Cloud Runがスリープから起動中の場合に表示される
 */
export function ServerStatus() {
  const [isWaking, setIsWaking] = useState(false);

  useEffect(() => {
    const unsubscribe = onColdStartChange((isColdStart) => {
      setIsWaking(isColdStart);
    });
    return unsubscribe;
  }, []);

  if (!isWaking) {
    return null;
  }

  return (
    <div className="server-status-overlay">
      <div className="server-status-content">
        <div className="server-status-spinner"></div>
        <div className="server-status-text">
          <span className="server-status-title">読み込み中...</span>
          <span className="server-status-subtitle">しばらくお待ちください</span>
        </div>
      </div>
    </div>
  );
}

export default ServerStatus;
