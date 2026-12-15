import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import apiClient from '../lib/apiClient';
import { toast } from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';
import 'bootstrap-icons/font/bootstrap-icons.css';
import './GroupMyPage.css'; // スタイルはGroupMyPageを流用
import './GroupMembers.css';

interface ConditioningStatus {
  date: string;
  has_morning: boolean;
  has_evening: boolean;
  has_round: boolean;
  journal_id?: string;
  round_id?: string;
}

const weekdayLabels = ['日', '月', '火', '水', '木', '金', '土'];

const MemberCalendar: React.FC = () => {
  const { groupId, userId } = useParams<{ groupId: string; userId: string }>();
  const navigate = useNavigate();
  useAuth();

  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [loading, setLoading] = useState(true);
  const [conditioningData, setConditioningData] = useState<ConditioningStatus[]>([]);
  const [memberName, setMemberName] = useState('メンバー');

  // 選択モーダル用
  const [showModal, setShowModal] = useState(false);
  const [selectedDateStatus, setSelectedDateStatus] = useState<ConditioningStatus | null>(null);

  // メンバー基本情報を取得 (名前表示用)
  useEffect(() => {
    const fetchMemberInfo = async () => {
      try {
        // メンバープロフィールAPIがあればそれを使う、なければメンバー一覧から探すなど
        // ここでは簡易的にメンバー一覧から取得する（あるいはAPIを作るまでもないか）
        // 一旦メンバー一覧APIを叩いてフィルタする
        const res = await apiClient.get(`/groups/${groupId}/members`);
        const member = res.data.find((m: any) => m.user_id === userId);
        if (member) {
          setMemberName(member.display_name || 'メンバー');
        }
      } catch (err) {
        console.error('Failed to fetch member info:', err);
      }
    };
    if (groupId && userId) {
      fetchMemberInfo();
    }
  }, [groupId, userId]);

  // カレンダーデータを取得
  useEffect(() => {
    const fetchData = async () => {
      if (!groupId || !userId) return;

      try {
        setLoading(true);
        const year = currentMonth.getFullYear();
        const month = currentMonth.getMonth() + 1;

        const response = await apiClient.get(`/groups/${groupId}/members/${userId}/calendar-data`, {
          params: { year, month }
        });

        setConditioningData(response.data);
      } catch (err: any) {
        console.error('Failed to fetch calendar data:', err);
        // ネットワークエラーやサーバーエラーの場合のみエラートーストを表示
        if (err.code === 'ERR_NETWORK' || !err.response) {
          toast.error('サーバーに接続できませんでした');
        } else if (err.response?.status >= 500) {
          toast.error('サーバーエラーが発生しました');
        }
        // 0件や404はエラーではないので表示しない
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [groupId, userId, currentMonth]);

  // カレンダー生成ロジック (GroupMyPageと同じ)
  const generateCalendarDays = () => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startDay = firstDay.getDay();

    const days: (Date | null)[] = [];
    for (let i = 0; i < startDay; i++) days.push(null);
    for (let day = 1; day <= lastDay.getDate(); day++) days.push(new Date(year, month, day));
    return days;
  };

  const calendarDays = useMemo(() => generateCalendarDays(), [currentMonth]);

  const changeMonth = (delta: number) => {
    setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + delta, 1));
  };

  const getConditioningStatus = (date: Date | null) => {
    if (!date) return null;
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const dateStr = `${year}-${month}-${day}`;
    return conditioningData.find(status => status.date === dateStr);
  };

  const handleDateClick = (status: ConditioningStatus) => {
    if (!status) return;

    if (status.journal_id && status.round_id) {
      // 両方ある場合はモーダル表示
      setSelectedDateStatus(status);
      setShowModal(true);
    } else if (status.journal_id) {
      navigate(`/journals/${status.journal_id}`); // 閲覧モード
    } else if (status.round_id) {
      navigate(`/rounds/${status.round_id}`);
    } else if (status.has_morning || status.has_evening) {
      // IDがない（エラー？）データだけある場合
      // 日誌データはあるがIDがないケースは通常ない。
      // しかし list_by_date_range ではID取得済み。
      // IDがない＝バグの可能性が高いが、一応ハンドリング
      console.warn("Journal exists but ID missing", status);
    }
  };

  const activeMonthLabel = `${currentMonth.getFullYear()}年${currentMonth.getMonth() + 1}月`;

  return (
    <div className="group-overview">
      <section className="members-hero" style={{ paddingBottom: '1rem' }}>
        <nav className="members-hero__nav">
          <button type="button" className="pill-button" onClick={() => navigate(`/groups/${groupId}/members`)}>
            <i className="bi bi-arrow-left" aria-hidden="true" />
            <span>メンバー一覧へ</span>
          </button>
        </nav>
        <div className="members-hero__text">
          <p className="eyebrow">Member Calendar</p>
          <div className="member-name-row">
            <button
              type="button"
              className="icon-button icon-button--ghost mobile-back-btn"
              onClick={() => navigate(`/groups/${groupId}/members`)}
            >
              <i className="bi bi-chevron-left" />
            </button>
            <h1>{memberName}</h1>
          </div>
          <p className="muted">日誌とラウンドの記録</p>
        </div>
      </section>

      <div className="overview-card overview-card--calendar" style={{ marginTop: '20px' }}>
        <header className="card-header card-header--stacked">
          <div>
            <h3>カレンダー</h3>
          </div>
          <div className="calendar-controls">
            <span className="calendar-controls__label">月選択</span>
            <div className="calendar-controls__actions">
              <button type="button" className="icon-button ghost" onClick={() => changeMonth(-1)}>
                <i className="bi bi-chevron-left" />
              </button>
              <span className="calendar-month">{activeMonthLabel}</span>
              <button type="button" className="icon-button ghost" onClick={() => changeMonth(1)}>
                <i className="bi bi-chevron-right" />
              </button>
            </div>
          </div>
        </header>

        {loading ? (
          <div className="state-card" style={{ padding: '2rem', textAlign: 'center' }}>
            <span className="spinner" /> 読み込み中...
          </div>
        ) : (
          <>
            <div className="calendar-grid calendar-grid--header">
              {weekdayLabels.map((day) => (
                <div key={day} className="calendar-cell calendar-cell--header">{day}</div>
              ))}
            </div>
            <div className="calendar-grid">
              {calendarDays.map((date, index) => {
                if (!date) return <div key={`empty-${index}`} className="calendar-cell calendar-cell--empty" />;

                const status = getConditioningStatus(date);
                const isToday = new Date().toDateString() === date.toDateString();
                const hasData = status && (status.has_morning || status.has_evening || status.has_round);
                const isClickable = !!hasData;

                return (
                  <div
                    key={date.toISOString()}
                    className={`calendar-cell calendar-day ${isToday ? 'calendar-day--today' : ''} ${hasData ? 'calendar-day--has-data' : ''} ${isClickable ? 'calendar-day--clickable' : ''}`}
                    onClick={() => status && handleDateClick(status)}
                    role={isClickable ? 'button' : undefined}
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
              <div className="legend-item"><span className="indicator indicator--morning" /><span>朝</span></div>
              <div className="legend-item"><span className="indicator indicator--evening" /><span>夜</span></div>
              <div className="legend-item"><span className="indicator indicator--round" /><span>ラウンド</span></div>
            </div>
          </>
        )}
      </div>

      {/* 選択モーダル */}
      {showModal && selectedDateStatus && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-compact" onClick={(e) => e.stopPropagation()}>
            <h3>{selectedDateStatus.date} の記録</h3>
            <p>確認したい記録を選択してください</p>
            <div className="modal-actions" style={{ flexDirection: 'column', gap: '10px' }}>
              {selectedDateStatus.journal_id && (
                <button className="primary-btn" style={{ width: '100%' }} onClick={() => navigate(`/journals/${selectedDateStatus.journal_id}`)}>
                  <i className="bi bi-journal-text" style={{ marginRight: '8px' }}></i> 日誌を見る
                </button>
              )}
              {selectedDateStatus.round_id && (
                <button className="primary-btn" style={{ width: '100%', backgroundColor: '#0ea5e9' }} onClick={() => navigate(`/rounds/${selectedDateStatus.round_id}`)}>
                  <i className="bi bi-flag" style={{ marginRight: '8px' }}></i> ラウンド詳細を見る
                </button>
              )}
              <button className="ghost-btn" onClick={() => setShowModal(false)}>キャンセル</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MemberCalendar;
