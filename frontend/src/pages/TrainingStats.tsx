import { useState, useEffect } from 'react';
import './TrainingStats.css';
import { TrainingSession } from '../types/training';
import { fetchTrainingSessions } from '../api/training';

interface ExerciseStats {
  name: string;
  totalSets: number;
  totalReps: number;
  avgWeight?: number;
  maxWeight?: number;
  lastPerformed: string;
}

const STORAGE_KEY = 'sg_tracker_training_sessions';

export default function TrainingStats() {
  const [stats, setStats] = useState<ExerciseStats[]>([]);
  const [period, setPeriod] = useState('all'); // all, 7, 30, 90, 365
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    calculateStats();
  }, [period]);

  const calculateStats = async () => {
    try {
      setLoading(true);

      // サーバーからデータを取得
      let allSessions: TrainingSession[] = [];
      try {
        allSessions = await fetchTrainingSessions({ limit: 365 });
        // ローカルストレージにもマージ
        if (allSessions.length > 0) {
          const stored = localStorage.getItem(STORAGE_KEY);
          const localSessions: TrainingSession[] = stored ? JSON.parse(stored) : [];
          const sessionMap = new Map<string, TrainingSession>();
          localSessions.forEach(s => sessionMap.set(s.id ?? s.session_date, s));
          allSessions.forEach(s => sessionMap.set(s.id ?? s.session_date, s));
          localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(sessionMap.values())));
        }
      } catch (error) {
        console.warn('Failed to fetch from server, using localStorage:', error);
        const stored = localStorage.getItem(STORAGE_KEY);
        allSessions = stored ? JSON.parse(stored) : [];
      }

      // Filter by period
      let filteredSessions = allSessions;

      if (period !== 'all') {
        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - parseInt(period));
        const cutoffStr = cutoffDate.toISOString().split('T')[0];
        filteredSessions = allSessions.filter(s => s.session_date >= cutoffStr);
      }

      // Calculate stats per exercise
      const exerciseMap = new Map<string, ExerciseStats>();

      filteredSessions.forEach(session => {
        session.exercises.forEach(ex => {
          const existing = exerciseMap.get(ex.exercise_name);
          const reps = parseInt(ex.reps) || 0;
          const weight = ex.weight ? parseFloat(ex.weight) : undefined;

          if (existing) {
            existing.totalSets++;
            existing.totalReps += reps;
            if (weight) {
              if (!existing.avgWeight) existing.avgWeight = 0;
              if (!existing.maxWeight) existing.maxWeight = 0;
              existing.avgWeight = (existing.avgWeight * (existing.totalSets - 1) + weight) / existing.totalSets;
              existing.maxWeight = Math.max(existing.maxWeight, weight);
            }
            if (session.session_date > existing.lastPerformed) {
              existing.lastPerformed = session.session_date;
            }
          } else {
            exerciseMap.set(ex.exercise_name, {
              name: ex.exercise_name,
              totalSets: 1,
              totalReps: reps,
              avgWeight: weight,
              maxWeight: weight,
              lastPerformed: session.session_date
            });
          }
        });
      });

      const statsArray = Array.from(exerciseMap.values())
        .sort((a, b) => b.totalSets - a.totalSets);

      setStats(statsArray);
    } catch (error) {
      console.error('Failed to calculate stats:', error);
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('ja-JP', {
      month: 'short',
      day: 'numeric'
    });
  };

  if (loading) {
    return (
      <div className="training-stats-shell">
        <p>読み込み中...</p>
      </div>
    );
  }

  return (
    <div className="training-stats-shell">
      <header className="stats-header">
        <div>
          <h2>トレーニング統計</h2>
          <p>種目別の実績を確認できます</p>
        </div>
        <div className="period-selector">
          <label>期間</label>
          <select value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="all">全期間</option>
            <option value="7">過去7日</option>
            <option value="30">過去30日</option>
            <option value="90">過去90日</option>
            <option value="365">過去1年</option>
          </select>
        </div>
      </header>

      <section className="stats-grid">
        {stats.length === 0 ? (
          <div className="empty-state">
            <p>該当期間のデータがありません</p>
          </div>
        ) : (
          stats.map((stat) => (
            <div key={stat.name} className="stat-card">
              <h3>{stat.name}</h3>
              <div className="stat-metrics">
                <div className="stat-item">
                  <span className="stat-label">セット数</span>
                  <span className="stat-value">{stat.totalSets}</span>
                </div>
                <div className="stat-item">
                  <span className="stat-label">総回数</span>
                  <span className="stat-value">{stat.totalReps}</span>
                </div>
                {stat.avgWeight && (
                  <div className="stat-item">
                    <span className="stat-label">平均重量</span>
                    <span className="stat-value">{stat.avgWeight.toFixed(1)}kg</span>
                  </div>
                )}
                {stat.maxWeight && (
                  <div className="stat-item">
                    <span className="stat-label">最大重量</span>
                    <span className="stat-value highlight">{stat.maxWeight}kg</span>
                  </div>
                )}
              </div>
              <div className="stat-footer">
                最終実施: {formatDate(stat.lastPerformed)}
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}

