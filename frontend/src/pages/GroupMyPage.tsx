import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import apiClient from '../lib/apiClient';
import 'bootstrap-icons/font/bootstrap-icons.css';
import { toast } from 'react-hot-toast';
import './GroupMyPage.css';

// 型定義
interface GroupInfo {
  id: string;
  name: string;
  description?: string;
  owner_id: string;
  created_at: string;
}

interface GroupGoals {
  long_term?: string;
  mid_term?: string;
  short_term?: string;
}

interface ConditioningStatus {
  date: string;
  has_morning: boolean;
  has_evening: boolean;
  has_round: boolean;
}

const weekdayLabels = ['日', '月', '火', '水', '木', '金', '土'];

// セクション別リンク設定
const groupFeatures = (groupId?: string) => [
  { title: 'メンバー', icon: 'bi-people', path: groupId ? `/groups/${groupId}/members` : '/groups' },
  { title: 'ランキング', icon: 'bi-trophy', path: groupId ? `/groups/${groupId}/rankings` : '/groups' },
  { title: 'ラウンド', icon: 'bi-calendar-event', path: groupId ? `/groups/${groupId}/rounds-by-date` : '/groups' },
  { title: '進捗', icon: 'bi-clipboard-data', path: groupId ? `/groups/${groupId}/activity` : '/groups' },
  { title: '比較', icon: 'bi-bar-chart', path: groupId ? `/groups/${groupId}/comparison` : '/groups' },
];

const recordActions = [
  { title: '日誌', icon: 'bi-journal-plus', path: '/journals/new' },
  { title: 'ラウンド', icon: 'bi-plus-circle', path: '/rounds/new' },
  { title: 'トレーニング', icon: 'bi-heart-pulse', path: '/training' },
];

const reviewSections = [
  {
    label: '日誌',
    actions: [
      { title: '統計', icon: 'bi-graph-up-arrow', path: '', isUpcoming: true },
      { title: '履歴', icon: 'bi-journal-text', path: '/journals' },
    ],
  },
  {
    label: 'ラウンド',
    actions: [
      { title: '統計', icon: 'bi-bar-chart-line', path: '/stats' },
      { title: '履歴', icon: 'bi-calendar-event', path: '/rounds' },
    ],
  },
  {
    label: 'トレーニング',
    actions: [
      { title: '統計', icon: 'bi-activity', path: '/training/stats' },
      { title: '履歴', icon: 'bi-clock-history', path: '/training/history' },
    ],
  },
];

const sectionAnchors = [
  { id: 'overview-goals', label: '目標', icon: 'bi-bullseye' },
  { id: 'overview-conditioning', label: 'カレンダー', icon: 'bi-activity' },
  { id: 'overview-menu', label: 'メニュー', icon: 'bi-grid' },
];

const formatDateLabel = (value?: string) => {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' });
};



const GroupMyPage: React.FC = () => {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  const [group, setGroup] = useState<GroupInfo | null>(
    location.state?.initialGroup || null
  );
  const [goals, setGoals] = useState<GroupGoals>({});
  const [conditioningData, setConditioningData] = useState<ConditioningStatus[]>([]);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingGoals, setEditingGoals] = useState(false);
  const [editedGoals, setEditedGoals] = useState<GroupGoals>({});
  const [missingYesterdayJournal, setMissingYesterdayJournal] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  // グループ名編集用のステート
  const [isEditingName, setIsEditingName] = useState(false);
  const [editedName, setEditedName] = useState("");
  const [isSavingName, setIsSavingName] = useState(false);

  const handleSaveName = async () => {
    if (!editedName.trim() || !groupId) return;
    try {
      setIsSavingName(true);
      const response = await apiClient.patch(`/groups/${groupId}`, { name: editedName.trim() });
      setGroup({ ...group!, name: response.data.name });
      setIsEditingName(false);
      toast.success('グループ名を更新しました');
    } catch (err: any) {
      console.error('Failed to update group name:', err);
      toast.error(err.response?.data?.detail || 'グループ名の更新に失敗しました');
    } finally {
      setIsSavingName(false);
    }
  };

  // グループ情報を取得
  useEffect(() => {
    const fetchGroupInfo = async () => {
      if (!groupId) return;

      try {
        const [groupRes, groupsRes] = await Promise.all([
          apiClient.get(`/groups/${groupId}`),
          apiClient.get('/groups')
        ]);
        setGroup(groupRes.data);

        const myGroupInfo = groupsRes.data.find((g: any) => g.id === groupId);
        setIsAdmin(myGroupInfo?.user_role === 'admin' || groupRes.data.owner_id === user?.id || (!!import.meta.env.VITE_ADMIN_EMAIL && user?.email === import.meta.env.VITE_ADMIN_EMAIL));
      } catch (err: any) {
        console.error('Failed to fetch group info:', err);
        setError('グループ情報の取得に失敗しました');
      }
    };

    fetchGroupInfo();
  }, [groupId, user]);

  // 個人目標を取得
  useEffect(() => {
    const fetchPersonalGoals = async () => {
      if (!groupId) return;

      try {
        const response = await apiClient.get(`/groups/${groupId}/my-goals`);
        setGoals(response.data || {});
      } catch (err: any) {
        console.error('Failed to fetch personal goals:', err);
        // 目標がない場合は空のオブジェクトを設定
        setGoals({});
      }
    };

    fetchPersonalGoals();
  }, [groupId]);

  // 昨日の日誌確認
  useEffect(() => {
    const checkYesterdayJournal = async () => {
      try {
        const today = new Date();
        const yesterday = new Date(today);
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayStr = yesterday.toISOString().split('T')[0];

        /*
          昨日の日誌データを確認
          - 日誌が存在しない、または
          - 日誌が存在するが、朝(morning_completed)も夜(evening_completed)もfalseの場合
          アラートを表示する
        */
        const response = await apiClient.get('/journals', {
          params: {
            start_date: yesterdayStr,
            end_date: yesterdayStr,
          }
        });

        const journals = response.data;
        if (journals.length === 0) {
          setMissingYesterdayJournal(yesterdayStr);
        } else {
          const journal = journals[0];
          // 朝も夜も未完了の場合
          if (!journal.morning_completed && !journal.evening_completed) {
            setMissingYesterdayJournal(yesterdayStr);
          } else {
            setMissingYesterdayJournal(null);
          }
        }
      } catch (err) {
        console.error('Failed to check yesterday journal:', err);
      }
    };

    checkYesterdayJournal();
  }, [groupId]);



  // コンディショニングデータを取得
  useEffect(() => {
    const fetchConditioningData = async () => {
      try {
        setLoading(true);
        const year = currentMonth.getFullYear();
        const month = currentMonth.getMonth() + 1;

        // JournalとRoundを並列取得
        const [journalRes, roundRes] = await Promise.all([
          apiClient.get('/journals', {
            params: {
              start_date: `${year}-${String(month).padStart(2, '0')}-01`,
              end_date: `${year}-${String(month).padStart(2, '0')}-${new Date(year, month, 0).getDate()}`,
              limit: 300
            }
          }),
          apiClient.get('/rounds', {
            params: {
              start_date: `${year}-${String(month).padStart(2, '0')}-01`,
              end_date: `${year}-${String(month).padStart(2, '0')}-${new Date(year, month, 0).getDate()}`,
              limit: 100,
              status: 'completed'
            }
          })
        ]);

        // 日誌データからコンディショニング記載状態を抽出
        const statusMap: { [key: string]: ConditioningStatus } = {};

        journalRes.data.forEach((journal: any) => {
          const date = journal.entry_date.split('T')[0];
          if (!statusMap[date]) {
            statusMap[date] = {
              date,
              has_morning: false,
              has_evening: false,
              has_round: false
            };
          }

          if (journal.morning_completed) {
            statusMap[date].has_morning = true;
          }
          if (journal.evening_completed) {
            statusMap[date].has_evening = true;
          }
        });

        // ラウンドデータをマージ
        const roundsData = roundRes.data.items || roundRes.data || [];
        roundsData.forEach((round: any) => {
          if (round.played_at) {
            const date = round.played_at.split('T')[0];
            if (!statusMap[date]) {
              statusMap[date] = {
                date,
                has_morning: false,
                has_evening: false,
                has_round: false
              };
            }
            statusMap[date].has_round = true;
          }
        });

        setConditioningData(Object.values(statusMap));
      } catch (err: any) {
        console.error('Failed to fetch conditioning data:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchConditioningData();
  }, [currentMonth]);



  // カレンダー表示用の日付配列を生成
  const generateCalendarDays = () => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();

    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startDay = firstDay.getDay(); // 0 = 日曜日

    const days: (Date | null)[] = [];

    // 前月の日付で埋める
    for (let i = 0; i < startDay; i++) {
      days.push(null);
    }

    // 当月の日付
    for (let day = 1; day <= lastDay.getDate(); day++) {
      days.push(new Date(year, month, day));
    }

    return days;
  };

  // 日付の状態を取得
  const getConditioningStatus = (date: Date | null) => {
    if (!date) return null;

    // ローカル時間でのYYYY-MM-DD文字列を生成（UTC変換によるズレを防止）
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const dateStr = `${year}-${month}-${day}`;

    return conditioningData.find(status => status.date === dateStr);
  };

  // 月を変更
  const changeMonth = (delta: number) => {
    setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + delta, 1));
  };

  const handleEditGoals = () => {
    setEditedGoals({ ...goals });
    setEditingGoals(true);
  };

  const handleSaveGoals = async () => {
    if (!groupId) return;

    try {
      await apiClient.patch(`/groups/${groupId}/my-goals`, editedGoals);
      setGoals(editedGoals);
      setEditingGoals(false);
      toast.success('個人目標を更新しました');
    } catch (err: any) {
      console.error('Failed to update goals:', err);
      toast.error('目標の更新に失敗しました');
    }
  };

  const handleCancelEdit = () => {
    setEditingGoals(false);
  };

  const calendarDays = useMemo(() => generateCalendarDays(), [currentMonth]);

  const summaryStats = useMemo(() => {
    const totalDays = conditioningData.length;
    const morningDays = conditioningData.filter((status) => status.has_morning).length;
    const eveningDays = conditioningData.filter((status) => status.has_evening).length;
    const doubleDays = conditioningData.filter((status) => status.has_morning && status.has_evening).length;

    return [
      { label: '記録済み日数', value: `${totalDays}日` },
      { label: '朝のコンディショニング', value: `${morningDays}日` },
      { label: '夜のコンディショニング', value: `${eveningDays}日` },
      { label: '朝夜どちらも', value: `${doubleDays}日` },
    ];
  }, [conditioningData]);



  const activeMonthLabel = `${currentMonth.getFullYear()}年${currentMonth.getMonth() + 1}月`;
  const heroDescription = group?.description || '';
  const groupLinks = groupFeatures(groupId).filter(link => link.title !== '進捗');

  const adminLinks = [
    { title: '進捗', icon: 'bi-clipboard-data', path: groupId ? `/groups/${groupId}/activity` : '/groups' },
    { title: 'スコア取り', icon: 'bi-pencil-square', path: groupId ? `/groups/${groupId}/score-taking` : '/groups' },
  ];

  return (
    <div className="group-overview">
      <section className="overview-hero">
        <div className="overview-hero__text">
          <div className="hero-header-row">
            <button
              type="button"
              className="icon-button back-circle-btn"
              onClick={() => navigate('/groups')}
              title="グループ一覧へ"
            >
              <i className="bi bi-arrow-left" aria-hidden="true" />
            </button>
            {isEditingName ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', flex: 1, paddingTop: '8px', paddingBottom: '8px' }}>
                <input
                  type="text"
                  value={editedName}
                  onChange={(e) => setEditedName(e.target.value)}
                  className="form-input"
                  style={{ fontSize: '1.25rem', fontWeight: 'bold', margin: 0, width: '100%', border: 'none', borderBottom: '2px solid var(--primary-color)', borderRadius: 0, padding: '4px' }}
                  autoFocus
                  disabled={isSavingName}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
                  <button
                    className="c-btn c-btn-primary"
                    onClick={handleSaveName}
                    disabled={isSavingName || !editedName.trim() || editedName === group?.name}
                    style={{ width: '100%', padding: '10px 0', fontSize: '1rem' }}
                  >
                    確定
                  </button>
                  <button
                    className="c-btn c-btn-secondary"
                    onClick={() => { setIsEditingName(false); setEditedName(group?.name || ''); }}
                    disabled={isSavingName}
                    style={{ width: '100%', padding: '10px 0', fontSize: '1rem' }}
                  >
                    キャンセル
                  </button>
                </div>
              </div>
            ) : (
              <h1 style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
                {group?.name || ' '}
                {isAdmin && (
                  <button
                    className="icon-button"
                    onClick={() => { setEditedName(group?.name || ''); setIsEditingName(true); }}
                    style={{ fontSize: '1rem', padding: '4px', opacity: 0.6 }}
                    title="グループ名を編集"
                  >
                    <i className="bi bi-pencil" />
                  </button>
                )}
              </h1>
            )}
          </div>

          <p className="muted" style={{ marginTop: '0.75rem' }}>
            {heroDescription || 'グループの管理と個人の振り返りをまとめて行えます。'}
          </p>

          <div className="hero-meta">
            <span>
              <i className="bi bi-calendar2-week" aria-hidden="true" />
              作成日 {formatDateLabel(group?.created_at)}
            </span>
            {isAdmin && (
              <span>
                <i className="bi bi-shield-lock" aria-hidden="true" />
                管理者
              </span>
            )}
          </div>


          {/* Navigation moved to bottom */}

          {/* ページ内セクションへのジャンプ */}
          <div className="section-jump">
            {sectionAnchors.map((item) => (
              <a key={item.id} className="section-jump__btn" href={`#${item.id}`}>
                <i className={`bi ${item.icon}`} aria-hidden="true" />
                <span>{item.label}</span>
              </a>
            ))}
          </div>

          <div className="summary-grid" style={{ marginTop: '1rem' }}>
            {summaryStats.map((item) => (
              <div key={item.label} className="summary-tile">
                <p className="muted-label">{item.label}</p>
                <p className="summary-value">{item.value}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="overview-grid">
        {missingYesterdayJournal && (
          <div className="overview-card alert-card" onClick={() => navigate(`/journals/new?date=${missingYesterdayJournal}`)}>
            <div className="alert-content">
              <i className="bi bi-exclamation-circle-fill" aria-hidden="true" />
              <div>
                <h3>昨日の日誌が未記入です</h3>
              </div>
            </div>
            <button className="create-btn">記録する</button>
          </div>
        )}

        <article id="overview-goals" className="overview-card overview-card--goals">
          <header className="card-header">
            <div>
              <p className="card-eyebrow">Personal Goals</p>
              <h3>個人目標</h3>
            </div>
            {!editingGoals ? (
              <button type="button" className="link-button" onClick={handleEditGoals}>
                <i className="bi bi-pencil" aria-hidden="true" />
                <span>編集</span>
              </button>
            ) : (
              <div className="goal-edit-actions">
                <button type="button" className="link-button" onClick={handleSaveGoals}>
                  <i className="bi bi-check" aria-hidden="true" />
                  <span>保存</span>
                </button>
                <button type="button" className="link-button" onClick={handleCancelEdit}>
                  <i className="bi bi-x" aria-hidden="true" />
                  <span>キャンセル</span>
                </button>
              </div>
            )}
          </header>
          <div className="goal-list">
            <div className="goal-item">
              <p className="goal-label">長期</p>
              {editingGoals ? (
                <textarea
                  className="goal-input"
                  value={editedGoals.long_term || ''}
                  onChange={(e) => setEditedGoals({ ...editedGoals, long_term: e.target.value })}
                  placeholder="長期目標を入力..."
                  rows={2}
                />
              ) : (
                <p className="goal-value">{goals.long_term || '未設定'}</p>
              )}
            </div>
            <div className="goal-item">
              <p className="goal-label">中期</p>
              {editingGoals ? (
                <textarea
                  className="goal-input"
                  value={editedGoals.mid_term || ''}
                  onChange={(e) => setEditedGoals({ ...editedGoals, mid_term: e.target.value })}
                  placeholder="中期目標を入力..."
                  rows={2}
                />
              ) : (
                <p className="goal-value">{goals.mid_term || '未設定'}</p>
              )}
            </div>
            <div className="goal-item">
              <p className="goal-label">短期</p>
              {editingGoals ? (
                <textarea
                  className="goal-input"
                  value={editedGoals.short_term || ''}
                  onChange={(e) => setEditedGoals({ ...editedGoals, short_term: e.target.value })}
                  placeholder="短期目標を入力..."
                  rows={2}
                />
              ) : (
                <p className="goal-value">{goals.short_term || '未設定'}</p>
              )}
            </div>
          </div>
        </article>

        <article id="overview-conditioning" className="overview-card overview-card--calendar">
          <header className="card-header card-header--stacked">
            <div className="calendar-controls" role="group" aria-label="月選択">
              <span className="calendar-controls__label"></span>
              <div className="calendar-controls__actions">
                <button type="button" className="icon-button ghost" onClick={() => changeMonth(-1)} aria-label="前の月">
                  <i className="bi bi-chevron-left" aria-hidden="true" />
                </button>
                <span className="calendar-month">{activeMonthLabel}</span>
                <button type="button" className="icon-button ghost" onClick={() => changeMonth(1)} aria-label="次の月">
                  <i className="bi bi-chevron-right" aria-hidden="true" />
                </button>
              </div>
            </div>
          </header>

          {loading ? (
            <div className="state-card">読み込み中...</div>
          ) : (
            <>
              <div className="calendar-grid calendar-grid--header">
                {weekdayLabels.map((day) => (
                  <div key={day} className="calendar-cell calendar-cell--header">
                    {day}
                  </div>
                ))}
              </div>
              <div className="calendar-grid" aria-live="polite">
                {calendarDays.map((date, index) => {
                  if (!date) {
                    return <div key={`empty-${index}`} className="calendar-cell calendar-cell--empty" />;
                  }

                  const status = getConditioningStatus(date);
                  const isToday = new Date().toDateString() === date.toDateString();
                  const dateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
                  // 何らかのデータがあるか
                  const hasData = status && (status.has_morning || status.has_evening || status.has_round);
                  const isClickable = hasData || date <= new Date();

                  const handleDateClick = () => {
                    if (isClickable) {
                      navigate(`/journals/new?date=${dateStr}`);
                    }
                  };

                  return (
                    <div
                      key={date.toISOString()}
                      className={`calendar-cell calendar-day ${isToday ? 'calendar-day--today' : ''} ${hasData ? 'calendar-day--has-data' : ''} ${isClickable ? 'calendar-day--clickable' : ''}`}
                      onClick={handleDateClick}
                      onKeyDown={isClickable ? (e) => e.key === 'Enter' && handleDateClick() : undefined}
                      role={isClickable ? 'button' : undefined}
                      tabIndex={isClickable ? 0 : undefined}
                      title={isClickable ? `${dateStr}の日誌を開く` : undefined}
                    >
                      <span className="calendar-day-number">{date.getDate()}</span>
                      {status && (
                        <div className="calendar-indicators">
                          {status.has_morning && <span className="indicator indicator--morning" title="朝" />}
                          {status.has_evening && <span className="indicator indicator--evening" title="夜" />}
                          {status.has_round && <span className="indicator indicator--round" title="ラウンド" />}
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
                <div className="legend-item">
                  <span className="indicator indicator--round" />
                  <span>ラウンド</span>
                </div>
              </div>
            </>
          )}
        </article>

        <article id="overview-menu" className="overview-card overview-card--navigation">
          {/* セクション1: グループ機能 */}
          <div className="hero-section">
            <p className="hero-section__label">グループ</p>
            <div className="hero-section__grid hero-section__grid--4">
              {groupLinks.map((link) => (
                <button
                  key={link.title}
                  type="button"
                  className="hero-nav-btn hero-nav-btn--blue"
                  onClick={() => navigate(link.path)}
                >
                  <i className={`bi ${link.icon}`} aria-hidden="true" />
                  <span>{link.title}</span>
                </button>
              ))}
            </div>
          </div>


          {/* セクション1.5: グループ管理者機能 (管理者のみ) */}
          {isAdmin && (
            <div className="hero-section">
              <p className="hero-section__label">グループ管理</p>
              <div className="hero-section__grid hero-section__grid--2">
                {adminLinks.map((link) => (
                  <button
                    key={link.title}
                    type="button"
                    className="hero-nav-btn hero-nav-btn--orange"
                    onClick={() => navigate(link.path)}
                  >
                    <i className={`bi ${link.icon}`} aria-hidden="true" />
                    <span>{link.title}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* セクション2: 記録する */}
          <div className="hero-section">
            <p className="hero-section__label">記録する</p>
            <div className="hero-section__grid hero-section__grid--3">
              {recordActions.map((link) => (
                <button
                  key={link.title}
                  type="button"
                  className="hero-nav-btn hero-nav-btn--green"
                  onClick={() => navigate(link.path)}
                >
                  <i className={`bi ${link.icon}`} aria-hidden="true" />
                  <span>{link.title}</span>
                </button>
              ))}
            </div>
          </div>

          {/* セクション3: 個人記録の振り返り */}
          <div className="hero-section">
            <p className="hero-section__label">個人記録の振り返り</p>
            <div className="review-sections-container">
              {reviewSections.map((section) => (
                <div key={section.label} className="review-section-group">
                  <p className="review-section-label">{section.label}</p>
                  <div className="hero-section__grid hero-section__grid--2">
                    {section.actions.map((action) => (
                      <button
                        key={action.title}
                        type="button"
                        className={`hero-nav-btn hero-nav-btn--purple ${action.isUpcoming ? 'is-upcoming' : ''}`}
                        onClick={action.isUpcoming ? undefined : () => navigate(action.path)}
                        disabled={action.isUpcoming}
                        style={action.isUpcoming ? { opacity: 0.7, cursor: 'not-allowed' } : {}}
                      >
                        <i className={`bi ${action.icon}`} aria-hidden="true" />
                        <span>
                          {action.title}
                          {action.isUpcoming && <small style={{ fontSize: '0.6em', marginLeft: '4px' }}>(近日公開)</small>}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </article>


      </section>

      {error && (
        <div className="alert-banner" role="alert">
          {error}
        </div>
      )}
    </div>
  );
};

export default GroupMyPage;
