import { useState, useEffect, type FC } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import apiClient from '../lib/apiClient';
import { getDisplayNameFromEmail } from '../utils/emailMasking';
import 'bootstrap-icons/font/bootstrap-icons.css';
import './GroupRounds.css';

interface GroupRoundEntry {
  id: string;
  user_id: string;
  user_name: string;
  played_at: string;
  course_name?: string;
  total_strokes?: number;
  to_par?: number;
  sg_total?: number;
  sg_off_tee?: number;
  sg_approach?: number;
  sg_around_green?: number;
  sg_putting?: number;
  status: string;
  holes_played?: number;
}

interface GroupMember {
  user_id: string;
  display_name?: string;
  email?: string;
}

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

const GroupRounds: FC = () => {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();

  const [rounds, setRounds] = useState<GroupRoundEntry[]>([]);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // フィルター
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMember, setSelectedMember] = useState<string>('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    const fetchMembers = async () => {
      if (!groupId) return;
      try {
        const response = await apiClient.get(`/groups/${groupId}/members`);
        setMembers(response.data);
      } catch (err) {
        console.error('Failed to fetch members:', err);
      }
    };
    fetchMembers();
  }, [groupId]);

  useEffect(() => {
    const fetchRounds = async () => {
      if (!groupId) return;

      setLoading(true);
      setError(null);

      try {
        const params: Record<string, string> = {};
        if (searchQuery) params.q = searchQuery;
        if (selectedMember) params.user_id_filter = selectedMember;
        if (startDate) params.start_date = startDate;
        if (endDate) params.end_date = endDate;

        const response = await apiClient.get(`/groups/${groupId}/rounds`, { params });
        setRounds(response.data);
      } catch (err: any) {
        console.error('Failed to fetch rounds:', err);
        setError(err.response?.data?.detail || 'ラウンドの取得に失敗しました');
      } finally {
        setLoading(false);
      }
    };

    fetchRounds();
  }, [groupId, searchQuery, selectedMember, startDate, endDate]);

  const handleBack = () => {
    if (groupId) {
      navigate(`/groups/${groupId}`);
    } else {
      navigate('/groups');
    }
  };

  const handleRoundClick = (round: GroupRoundEntry) => {
    navigate(`/rounds/${round.id}`);
  };

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedMember('');
    setStartDate('');
    setEndDate('');
  };

  const hasActiveFilters = searchQuery || selectedMember || startDate || endDate;

  return (
    <div className="group-rounds">
      <header className="rounds-hero">
        <div className="rounds-hero__nav">
          <button type="button" className="pill-button" onClick={handleBack}>
            <i className="bi bi-arrow-left-short" aria-hidden="true" />
            <span>グループトップへ戻る</span>
          </button>
        </div>
        <div className="rounds-hero__text">
          <p className="eyebrow">GROUP ROUNDS</p>
          <h1>ラウンド履歴</h1>
          <p className="muted">グループメンバーのラウンド記録を検索・閲覧できます。</p>
        </div>
      </header>

      <section className="rounds-filters">
        <div className="filter-row">
          <div className="search-box">
            <i className="bi bi-search" aria-hidden="true" />
            <input
              type="text"
              placeholder="メンバー名やコース名で検索..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <select
            className="filter-select"
            value={selectedMember}
            onChange={(e) => setSelectedMember(e.target.value)}
          >
            <option value="">全員</option>
            {members.map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {m.display_name || getDisplayNameFromEmail(m.email) || m.user_id}
              </option>
            ))}
          </select>
        </div>
        <div className="filter-row filter-row--dates">
          <div className="date-filter">
            <label htmlFor="startDate">開始日</label>
            <input
              id="startDate"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div className="date-filter">
            <label htmlFor="endDate">終了日</label>
            <input
              id="endDate"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
          {hasActiveFilters && (
            <button type="button" className="clear-filters-btn" onClick={clearFilters}>
              <i className="bi bi-x-circle" aria-hidden="true" />
              フィルタをクリア
            </button>
          )}
        </div>
      </section>

      <section className="rounds-content">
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

        {!loading && !error && rounds.length === 0 && (
          <div className="state-card state-card--empty">
            <i className="bi bi-flag" aria-hidden="true" />
            <p>ラウンドが見つかりませんでした</p>
          </div>
        )}

        {!loading && !error && rounds.length > 0 && (
          <div className="rounds-list">
            <div className="rounds-list__header">
              <span>プレイヤー</span>
              <span>日付</span>
              <span>コース</span>
              <span className="numeric">スコア</span>
              <span className="numeric">SG Total</span>
            </div>
            {rounds.map((round) => (
              <div
                key={round.id}
                className={`round-row ${round.status !== 'completed' ? 'round-row--draft' : ''}`}
                onClick={() => handleRoundClick(round)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && handleRoundClick(round)}
              >
                <div className="round-player">
                  <div className="player-avatar">
                    <i className="bi bi-person-fill" />
                  </div>
                  <span className="player-name">{round.user_name}</span>
                </div>
                <div className="round-date">{formatDate(round.played_at)}</div>
                <div className="round-course">{round.course_name || '—'}</div>
                <div className="round-score numeric">
                  {round.total_strokes ?? '—'}
                  {round.to_par !== undefined && round.to_par !== null && (
                    <span className={`to-par ${round.to_par > 0 ? 'over' : round.to_par < 0 ? 'under' : 'even'}`}>
                      {round.to_par > 0 ? `+${round.to_par}` : round.to_par === 0 ? 'E' : round.to_par}
                    </span>
                  )}
                </div>
                <div className={`round-sg numeric ${(round.sg_total ?? 0) >= 0 ? 'positive' : 'negative'}`}>
                  {formatSG(round.sg_total)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default GroupRounds;
