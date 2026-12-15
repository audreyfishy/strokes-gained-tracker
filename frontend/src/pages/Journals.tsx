import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import apiClient from '../lib/apiClient';
import './Journals.css';

interface Journal {
  id: string;
  entry_date: string;
  fatigue_level: string;
  fatigue_level_display: string;
  golf_condition?: string;
  golf_condition_display?: string;
  sleep_start?: string;
  wake_time?: string;
  body_notes?: string;
  did_practice: boolean;
  practice_minutes?: number;
  practice_content?: string;
  did_putting: boolean;
  putting_minutes?: number;
  putting_content?: string;
  did_round: boolean;
  round_holes?: number;
  did_morning_training: boolean;
  morning_training_type?: string;
  morning_training_type_display?: string;
  did_other_training: boolean;
  other_training_minutes?: number;
  other_training_details?: string;
  visibility: string;
  visibility_display: string;
  morning_completed: boolean;
  evening_completed: boolean;
}

interface Filters {
  start: string;
  end: string;
  visibility: string;
  q: string;
}

export default function Journals() {
  const navigate = useNavigate();
  const [journals, setJournals] = useState<Journal[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalResults, setTotalResults] = useState(0);
  const [filters, setFilters] = useState<Filters>({
    start: '',
    end: '',
    visibility: 'all',
    q: '',
  });

  useEffect(() => {
    // 画面ロード時にデフォルトフィルタ（直近15日）を設定
    const today = new Date();
    const fifteenDaysAgo = new Date();
    fifteenDaysAgo.setDate(today.getDate() - 15);

    const formatDate = (d: Date) => d.toISOString().split('T')[0];

    // 初期ロード時はフィルタを設定してからfetchJournalsを呼ぶ
    setFilters(prev => ({
      ...prev,
      start: formatDate(fifteenDaysAgo),
      end: formatDate(today),
    }));
  }, []); // 初回のみフィルタ設定

  useEffect(() => {
    // フィルタが更新されたらデータを取得（初期ロード時も含む）
    if (filters.start || filters.end || filters.visibility || filters.q) {
      fetchJournals();
    }
  }, [filters]);

  // 元のコードの構造を維持しつつ修正：
  /*
  useEffect(() => {
    fetchJournals();
  }, []);
  */

  // 修正案：
  /*
    useEffect(() => {
        // ... date calc ...
        const initialFilters = { ... };
        setFilters(initialFilters);
        fetchJournalsWithParams(initialFilters); 
    }, [])
  */

  // 実際の実装：
  // このuseEffectは、上記のuseEffect [filters] があるため不要になるか、
  // あるいは初期ロード時のフィルタ設定とデータ取得を一度に行うために残すか。
  // 今回の変更では、[filters] に依存するuseEffectが再有効化されるため、
  // この初期ロード専用のuseEffectは削除し、[filters] 依存のuseEffectが初期ロードも兼ねるようにする。
  /*
  useEffect(() => {
    const today = new Date();
    const fifteenDaysAgo = new Date();
    fifteenDaysAgo.setDate(today.getDate() - 15);

    const formatDate = (d: Date) => d.toISOString().split('T')[0];

    const initialFilters = {
      ...filters,
      start: formatDate(fifteenDaysAgo),
      end: formatDate(today)
    };

    setFilters(initialFilters);
    // 初期ロード実行
    fetchJournals(initialFilters);
  }, []);
  */

  const fetchJournals = async (currentFilters = filters) => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (currentFilters.start) params.append('start', currentFilters.start);
      if (currentFilters.end) params.append('end', currentFilters.end);
      if (currentFilters.visibility && currentFilters.visibility !== 'all') params.append('visibility', currentFilters.visibility);
      if (currentFilters.q) params.append('q', currentFilters.q);

      const response = await apiClient.get(`/journals?${params.toString()}`);
      setJournals(response.data.items || response.data);
      setTotalResults(response.data.total || (response.data.items?.length || response.data.length));
    } catch (error) {
      console.error('Failed to fetch journals:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchJournals();
  };

  const handleFilterReset = () => {
    const today = new Date();
    const fifteenDaysAgo = new Date();
    fifteenDaysAgo.setDate(today.getDate() - 15);
    const formatDate = (d: Date) => d.toISOString().split('T')[0];

    const resetFilters = {
      start: formatDate(fifteenDaysAgo),
      end: formatDate(today),
      visibility: 'all',
      q: '',
    };
    setFilters(resetFilters);
    fetchJournals(resetFilters);
  };

  const formatTime = (timeStr?: string) => {
    if (!timeStr) return '-';
    try {
      // Handle "HH:MM:SS" format stored in Firestore
      if (timeStr.match(/^\d{2}:\d{2}(:\d{2})?$/)) {
        return timeStr.substring(0, 5); // Return "HH:MM"
      }
      // Fallback for ISO date strings
      const time = new Date(timeStr);
      if (!isNaN(time.getTime())) {
        return time.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
      }
      return timeStr;
    } catch {
      return timeStr;
    }
  };

  if (loading) {
    return (
      <div className="journal-history-shell">
        <p>読み込み中...</p>
      </div>
    );
  }

  return (
    <div className="journal-history-shell">
      <header className="journal-history-header">
        <div>
          <h2>日誌一覧</h2>
          <p>コンディション・練習内容の記録</p>
        </div>
        <div className="journal-history-actions">
          <a className="primary-btn" href="/journals/new">
            <i className="bi bi-pencil-square"></i> 日誌を記録
          </a>
        </div>
      </header>

      <section className="journal-filter" aria-label="日誌検索フォーム">
        <form onSubmit={handleFilterSubmit} className="journal-filter-form">
          <div className="journal-filter-grid">
            <label className="journal-filter-field">
              <span>開始日</span>
              <input
                type="date"
                value={filters.start}
                onChange={(e) => setFilters({ ...filters, start: e.target.value })}
              />
            </label>
            <label className="journal-filter-field">
              <span>終了日</span>
              <input
                type="date"
                value={filters.end}
                onChange={(e) => setFilters({ ...filters, end: e.target.value })}
              />
            </label>
            <label className="journal-filter-field">
              <span>公開範囲</span>
              <select
                value={filters.visibility}
                onChange={(e) => setFilters({ ...filters, visibility: e.target.value })}
              >
                <option value="all">すべて</option>
                <option value="public">公開</option>
                <option value="unlisted">限定公開</option>
                <option value="private">非公開</option>
              </select>
            </label>
            <label className="journal-filter-field journal-filter-field--wide">
              <span>キーワード</span>
              <input
                type="search"
                placeholder="メモや練習内容を検索"
                value={filters.q}
                onChange={(e) => setFilters({ ...filters, q: e.target.value })}
              />
            </label>
          </div>
          <div className="journal-filter-actions">
            <button type="submit" className="primary-btn">絞り込む</button>
            <button type="button" onClick={handleFilterReset} className="ghost-btn">リセット</button>
          </div>
        </form>
      </section>

      <section className="journal-results" aria-live="polite">
        <header className="journal-results-meta">
          <p>該当 {totalResults} 件</p>
        </header>

        {journals.length > 0 ? (
          <div className="journal-table-container">
            <table className="journal-table">
              <thead>
                <tr>
                  <th>日付</th>
                  <th className="text-center">朝</th>
                  <th className="text-center">夜</th>
                  <th className="text-right">アクション</th>
                </tr>
              </thead>
              <tbody>
                {journals.map((entry) => (
                  <tr key={entry.id} className="journal-table-row">
                    <td className="journal-cell-date" onClick={() => navigate(`/journals/${entry.id}/edit`)}>
                      <span className="journal-date-text">
                        {new Date(entry.entry_date).toLocaleDateString('ja-JP', { month: '2-digit', day: '2-digit' })}
                      </span>
                      <span className="journal-weekday">
                        ({new Date(entry.entry_date).toLocaleDateString('ja-JP', { weekday: 'short' })})
                      </span>
                    </td>
                    <td className="text-center" onClick={() => navigate(`/journals/${entry.id}/edit`)}>
                      {entry.morning_completed ? (
                        <i className="bi bi-check-circle-fill text-success"></i>
                      ) : (
                        <i className="bi bi-dash text-muted"></i>
                      )}
                    </td>
                    <td className="text-center" onClick={() => navigate(`/journals/${entry.id}/edit`)}>
                      {entry.evening_completed ? (
                        <i className="bi bi-check-circle-fill text-success"></i>
                      ) : (
                        <i className="bi bi-dash text-muted"></i>
                      )}
                    </td>
                    <td className="journal-cell-actions text-right">
                      <div className="action-buttons">
                        <button
                          onClick={() => navigate(`/journals/${entry.id}/edit`)}
                          className="ghost-btn ghost-btn--sm"
                          title="詳細"
                        >
                          <i className="bi bi-eye"></i> <span>詳細</span>
                        </button>
                        <button
                          onClick={() => navigate(`/journals/${entry.id}/edit`)}
                          className="ghost-btn ghost-btn--sm"
                          title="編集"
                        >
                          <i className="bi bi-pencil"></i> <span>編集</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="journal-empty">
            該当する日誌がまだありません。右上のボタンから最初の記録を追加しましょう。
          </p>
        )}
      </section>
    </div>
  );
}
