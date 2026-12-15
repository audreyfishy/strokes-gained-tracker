import { useState, useEffect, type FC } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import apiClient from '../lib/apiClient';
import { getDisplayNameFromEmail } from '../utils/emailMasking';
import 'bootstrap-icons/font/bootstrap-icons.css';
import './GroupMemberHistory.css';

interface SGHistoryEntry {
  round_id: string;
  played_at: string;
  course_name?: string;
  total_strokes?: number;
  sg_total?: number;
  sg_off_tee?: number;
  sg_approach?: number;
  sg_around_green?: number;
  sg_putting?: number;
}

interface TrainingHistoryEntry {
  id: string;
  entry_date: string;
  training_minutes?: number;
  training_type?: string;
  training_notes?: string;
  // 拡張フィールド
  practice_minutes?: number;
  practice_balls?: number;
  morning_completed?: boolean;
  evening_completed?: boolean;
}

interface MemberInfo {
  user_id: string;
  display_name?: string;
  email?: string;
}

interface ConditioningStatus {
  has_morning: boolean;
  has_evening: boolean;
  has_round: boolean;
}

const PERIOD_OPTIONS = [
  { value: 'weekly', label: '週間' },
  { value: 'monthly', label: '月間' },
  { value: 'yearly', label: '年間' },
  { value: 'all_time', label: '全期間' },
];

const formatDate = (dateString: string): string => {
  if (!dateString) return '—';
  const date = new Date(dateString);
  return date.toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

const formatSG = (value?: number): string => {
  if (value === undefined || value === null) return '—';
  return value >= 0 ? `+${value.toFixed(2)}` : value.toFixed(2);
};

const formatMinutes = (minutes?: number): string => {
  if (!minutes) return '—';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}時間${m}分` : `${m}分`;
};

const GroupMemberHistory: FC = () => {
  const { groupId, userId } = useParams<{ groupId: string; userId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const historyType = searchParams.get('type') || 'sg';
  const initialPeriod = searchParams.get('period') || 'all_time';

  const [memberInfo, setMemberInfo] = useState<MemberInfo | null>(null);
  const [sgHistory, setSgHistory] = useState<SGHistoryEntry[]>([]);
  const [trainingHistory, setTrainingHistory] = useState<TrainingHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState(initialPeriod);
  const [searchQuery, setSearchQuery] = useState('');

  const view = searchParams.get('view') || 'list';
  const [activeDate, setActiveDate] = useState(new Date());
  const [monthlyData, setMonthlyData] = useState<Map<string, ConditioningStatus>>(new Map());

  // メンバー情報取得
  useEffect(() => {
    const fetchMemberInfo = async () => {
      if (!groupId) return;
      try {
        const response = await apiClient.get(`/groups/${groupId}/members`);
        const member = response.data.find((m: MemberInfo) => m.user_id === userId);
        if (member) {
          setMemberInfo(member);
        }
      } catch (err) {
        console.error('Failed to fetch member info:', err);
      }
    };
    fetchMemberInfo();
  }, [groupId, userId]);

  // 履歴取得
  useEffect(() => {
    const fetchHistory = async () => {
      if (!groupId || !userId) return;

      setLoading(true);
      setError(null);

      try {
        if (historyType === 'sg') {
          const response = await apiClient.get(
            `/groups/${groupId}/members/${userId}/sg-history`,
            { params: { period, limit: 50 } }
          );
          setSgHistory(response.data);
        } else {
          // training, practice, journal はすべて同じエンドポイントから取得
          const response = await apiClient.get(
            `/groups/${groupId}/members/${userId}/training-history`,
            { params: { period, limit: 100 } }
          );
          setTrainingHistory(response.data);
        }
      } catch (err: any) {
        console.error('Failed to fetch history:', err);
        setError(err.response?.data?.detail || '履歴の取得に失敗しました');
      } finally {
        setLoading(false);
      }
    };

    fetchHistory();
  }, [groupId, userId, historyType, period]);

  // カレンダーデータ取得
  useEffect(() => {
    if (view !== 'calendar' || !groupId || !userId) return;

    const fetchCalendarData = async () => {
      setLoading(true);
      setError(null);
      try {
        const year = activeDate.getFullYear();
        const month = activeDate.getMonth() + 1;
        const lastDay = new Date(year, month, 0).getDate();

        const start_date = `${year}-${String(month).padStart(2, '0')}-01`;
        const end_date = `${year}-${String(month).padStart(2, '0')}-${lastDay}`;

        const response = await apiClient.get(
          `/groups/${groupId}/members/${userId}/training-history`,
          { params: { start_date, end_date, limit: 100 } }
        );

        const statusMap = new Map<string, ConditioningStatus>();
        response.data.forEach((entry: TrainingHistoryEntry) => {
          if (!entry.entry_date) return;
          const dateKey = entry.entry_date.split('T')[0];
          statusMap.set(dateKey, {
            has_morning: entry.morning_completed || false,
            has_evening: entry.evening_completed || false,
            has_round: false // API仕様上、ここでのラウンド特定は不可
          });
        });
        setMonthlyData(statusMap);
      } catch (err: any) {
        console.error('Failed to fetch calendar data:', err);
        setError(err.response?.data?.detail || 'カレンダーデータの取得に失敗しました');
      } finally {
        setLoading(false);
      }
    };

    fetchCalendarData();
  }, [groupId, userId, view, activeDate]);

  const changeMonth = (delta: number) => {
    const newDate = new Date(activeDate);
    newDate.setMonth(newDate.getMonth() + delta);
    setActiveDate(newDate);
  };

  const getCalendarDays = () => {
    const year = activeDate.getFullYear();
    const month = activeDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const days: (Date | null)[] = [];

    for (let i = 0; i < firstDay.getDay(); i++) {
      days.push(null);
    }
    for (let i = 1; i <= lastDay.getDate(); i++) {
      days.push(new Date(year, month, i));
    }
    return days;
  };

  const statusMap = monthlyData;
  const calendarDays = getCalendarDays();
  const weekdayLabels = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  const activeMonthLabel = activeDate.toLocaleDateString('ja-JP', { year: 'numeric', month: 'long' });

  const handleBack = () => {
    if (groupId) {
      navigate(`/groups/${groupId}/rankings`);
    } else {
      navigate('/groups');
    }
  };

  const handleRoundClick = (roundId: string) => {
    // ラウンド詳細に遷移し、戻り先情報をクエリパラメータで渡す
    navigate(`/rounds/${roundId}?from=group-member-history&groupId=${groupId}&userId=${userId}&type=${historyType}&period=${period}`);
  };

  // フィルタ適用
  const filteredSgHistory = sgHistory.filter((entry) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (entry.course_name || '').toLowerCase().includes(q);
  });

  const memberName = memberInfo?.display_name || getDisplayNameFromEmail(memberInfo?.email) || 'メンバー';

  const getPageTitle = () => {
    switch (historyType) {
      case 'sg': return 'SG履歴';
      case 'training': return 'トレーニング履歴';
      case 'practice': return '練習履歴';
      case 'journal': return '日誌記録履歴';
      default: return '活動履歴';
    }
  };

  const getPageDescription = () => {
    switch (historyType) {
      case 'sg': return 'ラウンドをクリックして詳細を確認できます。';
      case 'training': return 'トレーニング記録の履歴です。';
      case 'practice': return '練習時間と球数の履歴です。';
      case 'journal': return '日々のコンディショニング入力状況です。';
      default: return '活動の記録です。';
    }
  };

  return (
    <div className="member-history">
      <header className="history-hero">
        <div className="history-hero__nav">
          <button type="button" className="pill-button" onClick={handleBack}>
            <i className="bi bi-arrow-left-short" aria-hidden="true" />
            <span>ランキングへ戻る</span>
          </button>
        </div>
        <div className="history-hero__text">
          <p className="eyebrow">{historyType === 'sg' ? 'SG HISTORY' : 'ACTIVITY HISTORY'}</p>
          <h1>{memberName}の{getPageTitle()}</h1>
          <p className="muted">{getPageDescription()}</p>
        </div>
      </header>



      {
        view !== 'calendar' && (
          <section className="history-controls">
            <div className="period-pills" role="group" aria-label="期間">
              {PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`period-pill ${period === opt.value ? 'is-active' : ''}`}
                  onClick={() => setPeriod(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {historyType === 'sg' && (
              <div className="search-box">
                <i className="bi bi-search" aria-hidden="true" />
                <input
                  type="text"
                  placeholder="コース名で検索..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            )}
          </section>
        )
      }

      <section className="history-content">
        {/* Calendar View */}
        {view === 'calendar' && !loading && !error && (
          <div className="calendar-wrapper">
            <div className="calendar-controls">
              <span className="calendar-controls__label">月選択</span>
              <div className="calendar-controls__actions">
                <button type="button" className="icon-button icon-button--ghost" onClick={() => changeMonth(-1)}>
                  <i className="bi bi-chevron-left" />
                </button>
                <span className="calendar-month">{activeMonthLabel}</span>
                <button type="button" className="icon-button icon-button--ghost" onClick={() => changeMonth(1)}>
                  <i className="bi bi-chevron-right" />
                </button>
              </div>
            </div>

            <div className="calendar-grid calendar-grid--header">
              {weekdayLabels.map((day) => (
                <div key={day} className="calendar-cell calendar-cell--header">
                  {day}
                </div>
              ))}
            </div>

            <div className="calendar-grid">
              {calendarDays.map((date, index) => {
                if (!date) return <div key={`empty-${index}`} className="calendar-cell calendar-cell--empty" />;

                const dateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
                const status = statusMap.get(dateStr);
                const isToday = new Date().toDateString() === date.toDateString();
                const hasData = status && (status.has_morning || status.has_evening);

                return (
                  <div
                    key={date.toISOString()}
                    className={`calendar-cell calendar-day ${isToday ? 'calendar-day--today' : ''} ${hasData ? 'calendar-day--has-data' : ''}`}
                  >
                    <span className="calendar-day-number">{date.getDate()}</span>
                    {status && (
                      <div className="calendar-indicators">
                        {status.has_morning && <span className="indicator indicator--morning" title="朝入力あり" />}
                        {status.has_evening && <span className="indicator indicator--evening" title="夜入力あり" />}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="condition-legend">
              <div className="legend-item">
                <span className="indicator indicator--morning" />
                <span>朝</span>
              </div>
              <div className="legend-item">
                <span className="indicator indicator--evening" />
                <span>夜</span>
              </div>
            </div>
          </div>
        )}

        {loading && (
          <div className="state-card state-card--loading">
            <span className="spinner" />
            <p>読み込み中...</p>
          </div>
        )}

        {!loading && error && (
          <div className="state-card state-card--error">
            <i className="bi bi-exclamation-triangle" aria-hidden="true" />
            <p>{error}</p>
          </div>
        )}

        {/* SG履歴 (リスト表示) */}
        {!loading && !error && view !== 'calendar' && historyType === 'sg' && (
          <>
            {filteredSgHistory.length === 0 ? (
              <div className="state-card state-card--empty">
                <i className="bi bi-inbox" aria-hidden="true" />
                <p>履歴がありません</p>
              </div>
            ) : (
              <div className="history-list">
                <div className="history-list__header">
                  <span>日付</span>
                  <span>コース</span>
                  <span className="numeric">スコア</span>
                  <span className="numeric">SG Total</span>
                  <span className="numeric">OTT</span>
                  <span className="numeric">APP</span>
                  <span className="numeric">ARG</span>
                  <span className="numeric">PUTT</span>
                </div>
                {filteredSgHistory.map((entry) => (
                  <div
                    key={entry.round_id}
                    className="history-row"
                    onClick={() => handleRoundClick(entry.round_id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && handleRoundClick(entry.round_id)}
                  >
                    <div className="history-date">{formatDate(entry.played_at)}</div>
                    <div className="history-course">{entry.course_name || '—'}</div>
                    <div className="history-score numeric">{entry.total_strokes ?? '—'}</div>
                    <div className={`history-sg numeric ${(entry.sg_total ?? 0) >= 0 ? 'positive' : 'negative'}`}>
                      {formatSG(entry.sg_total)}
                    </div>
                    <div className="history-sg-detail numeric">{formatSG(entry.sg_off_tee)}</div>
                    <div className="history-sg-detail numeric">{formatSG(entry.sg_approach)}</div>
                    <div className="history-sg-detail numeric">{formatSG(entry.sg_around_green)}</div>
                    <div className="history-sg-detail numeric">{formatSG(entry.sg_putting)}</div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* アクティビティ履歴（トレーニング、練習、日誌 - リスト表示） */}
        {!loading && !error && view !== 'calendar' && historyType !== 'sg' && (
          <>
            {trainingHistory.length === 0 ? (
              <div className="state-card state-card--empty">
                <i className="bi bi-inbox" aria-hidden="true" />
                <p>履歴がありません</p>
              </div>
            ) : (
              <div className="training-list">
                {trainingHistory.map((entry) => {
                  // タイプによって表示内容をフィルタリング
                  if (historyType === 'training' && (!entry.training_minutes || entry.training_minutes <= 0)) return null;
                  if (historyType === 'practice' && (!entry.practice_minutes && !entry.practice_balls)) return null;

                  return (
                    <div key={entry.id} className="training-item">
                      <div className="training-item__date">{formatDate(entry.entry_date)}</div>
                      <div className="training-item__details">
                        {historyType === 'training' && (
                          <>
                            <span className="training-time">{formatMinutes(entry.training_minutes)}</span>
                            {entry.training_type && (
                              <span className="training-type">{entry.training_type}</span>
                            )}
                          </>
                        )}
                        {historyType === 'practice' && (
                          <>
                            {entry.practice_minutes && entry.practice_minutes > 0 && (
                              <span className="training-time">{formatMinutes(entry.practice_minutes)}</span>
                            )}
                            {entry.practice_balls && entry.practice_balls > 0 && (
                              <span className="training-type">{entry.practice_balls}球</span>
                            )}
                          </>
                        )}
                        {historyType === 'journal' && (
                          <div className="journal-status">
                            {entry.morning_completed && <span className="category-chip category-chip--score">朝</span>}
                            {entry.evening_completed && <span className="category-chip category-chip--activity">夜</span>}
                            {!entry.morning_completed && !entry.evening_completed && <span className="muted">記録なし</span>}
                          </div>
                        )}
                      </div>

                      {/* メモ表示はトレーニングの場合のみ、または必要に応じて */}
                      {historyType === 'training' && entry.training_notes && (
                        <div className="training-item__notes">{entry.training_notes}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

      </section>
    </div >
  );
};

export default GroupMemberHistory;
