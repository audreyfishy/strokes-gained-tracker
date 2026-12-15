import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { getDisplayNameFromEmail } from '../utils/emailMasking';
import apiClient from '../lib/apiClient';
import './HomeOptimized.css';

export default function HomeOptimized() {
  const { user } = useAuth();
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const statsResponse = await apiClient.get('/rounds/stats/summary?limit=10');
        setStats(statsResponse.data);
      } catch (error) {
        console.error('Failed to fetch data:', error);
      } finally {
        setLoading(false);
      }
    };

    if (user) {
      fetchData();
    } else {
      setLoading(false);
    }
  }, [user]);

  return (
    <div className="home-optimized">
      {/* Hero Section */}
      <section className="home-hero">
        <div className="home-hero__content">
          <h1 className="home-title">SG Tracker</h1>
          <p className="home-subtitle">
            {user?.display_name || getDisplayNameFromEmail(user?.email) || 'ゴルファー'} さん
          </p>
        </div>

        {/* Stats Display (Compact) */}
        {!loading && stats && stats.rounds_count > 0 && (
          <div className="home-stats-compact">
            <div className="stat-item">
              <span className="stat-label">ラウンド</span>
              <span className="stat-value">{stats.rounds_count}</span>
            </div>
            <div className="stat-item">
              <span className="stat-label">平均スコア</span>
              <span className="stat-value">
                {stats.avg_score?.toFixed(0)}
                <span className="stat-sub">
                  ({stats.avg_to_par > 0 ? '+' : ''}{stats.avg_to_par?.toFixed(1)})
                </span>
              </span>
            </div>
            <div className="stat-item">
              <span className="stat-label">平均SG</span>
              <span className="stat-value stat-value--sg">
                {stats.avg_sg_total > 0 ? '+' : ''}{stats.avg_sg_total?.toFixed(2)}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Main Actions */}
      <section className="home-actions">
        <Link to="/rounds/new" className="action-btn action-btn--primary">
          <div className="action-btn__icon">📝</div>
          <div className="action-btn__content">
            <h2 className="action-btn__title">新しいラウンドを記録</h2>
            <p className="action-btn__desc">今日のプレーを記録</p>
          </div>
        </Link>

        <div className="action-grid">
          <Link to="/rounds" className="action-btn action-btn--secondary">
            <div className="action-btn__icon-small">📊</div>
            <span className="action-btn__label">ラウンド履歴</span>
          </Link>

          <Link to="/stats" className="action-btn action-btn--secondary">
            <div className="action-btn__icon-small">📈</div>
            <span className="action-btn__label">統計</span>
          </Link>
        </div>
      </section>

      {/* Quick Stats */}
      {!loading && stats && stats.rounds_count > 0 && (
        <section className="home-quick-stats">
          <h3 className="section-title">SGカテゴリ別</h3>
          <div className="sg-categories">
            <div className="sg-cat">
              <span className="sg-cat__label">Off Tee</span>
              <span className={`sg-cat__value ${stats.avg_sg_off_tee >= 0 ? 'positive' : 'negative'}`}>
                {stats.avg_sg_off_tee > 0 ? '+' : ''}{stats.avg_sg_off_tee?.toFixed(2)}
              </span>
            </div>
            <div className="sg-cat">
              <span className="sg-cat__label">Approach</span>
              <span className={`sg-cat__value ${stats.avg_sg_approach >= 0 ? 'positive' : 'negative'}`}>
                {stats.avg_sg_approach > 0 ? '+' : ''}{stats.avg_sg_approach?.toFixed(2)}
              </span>
            </div>
            <div className="sg-cat">
              <span className="sg-cat__label">Around</span>
              <span className={`sg-cat__value ${stats.avg_sg_around_green >= 0 ? 'positive' : 'negative'}`}>
                {stats.avg_sg_around_green > 0 ? '+' : ''}{stats.avg_sg_around_green?.toFixed(2)}
              </span>
            </div>
            <div className="sg-cat">
              <span className="sg-cat__label">Putting</span>
              <span className={`sg-cat__value ${stats.avg_sg_putting >= 0 ? 'positive' : 'negative'}`}>
                {stats.avg_sg_putting > 0 ? '+' : ''}{stats.avg_sg_putting?.toFixed(2)}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Empty State */}
      {!loading && (!stats || stats.rounds_count === 0) && (
        <section className="home-empty">
          <div className="empty-icon">⛳</div>
          <h3 className="empty-title">ラウンドを記録しましょう</h3>
          <p className="empty-message">
            まだラウンドが記録されていません。<br />
            「新しいラウンドを記録」から始めてください。
          </p>
        </section>
      )}
    </div>
  );
}
