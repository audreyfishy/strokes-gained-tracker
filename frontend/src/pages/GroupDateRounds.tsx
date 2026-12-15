import { useState, useEffect, type FC } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import apiClient from '../lib/apiClient';
import 'bootstrap-icons/font/bootstrap-icons.css';
import './GroupDateRounds.css';

interface GroupRound {
  id: string;
  user_id: string;
  user_name: string;
  played_at: string;
  round_name?: string;
  course_name?: string;
  total_strokes?: number;
  to_par?: number;
  is_competition: boolean;
}

const GroupDateRounds: FC = () => {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();

  const [rounds, setRounds] = useState<GroupRound[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [groupName, setGroupName] = useState<string>('');

  // グループ情報を取得
  useEffect(() => {
    const fetchGroupInfo = async () => {
      if (!groupId) return;
      try {
        const response = await apiClient.get(`/groups/${groupId}`);
        setGroupName(response.data.name || 'グループ');
      } catch (err) {
        console.error('Failed to fetch group info:', err);
      }
    };
    fetchGroupInfo();
  }, [groupId]);

  // 日付が変更されたらラウンドを取得
  useEffect(() => {
    const fetchRounds = async () => {
      if (!groupId || !selectedDate) return;

      setLoading(true);
      setError(null);

      try {
        const response = await apiClient.get(`/groups/${groupId}/rounds`, {
          params: {
            start_date: selectedDate,
            end_date: selectedDate,
          },
          timeout: 30000,
        });
        setRounds(response.data);
      } catch (err: any) {
        console.error('Failed to fetch rounds:', err);
        setError(err.response?.data?.detail || 'ラウンドの取得に失敗しました');
      } finally {
        setLoading(false);
      }
    };

    fetchRounds();
  }, [groupId, selectedDate]);

  const handleBack = () => {
    if (groupId) {
      navigate(`/groups/${groupId}`);
    } else {
      navigate('/groups');
    }
  };

  const handleRoundClick = (round: GroupRound) => {
    navigate(`/rounds/${round.id}`);
  };

  const formatScore = (strokes?: number, toPar?: number): string => {
    if (strokes === undefined || strokes === null) return '—';
    let scoreStr = `${strokes}`;
    if (toPar !== undefined && toPar !== null) {
      if (toPar > 0) {
        scoreStr += ` (+${toPar})`;
      } else if (toPar < 0) {
        scoreStr += ` (${toPar})`;
      } else {
        scoreStr += ' (E)';
      }
    }
    return scoreStr;
  };

  return (
    <div className="group-date-rounds">
      <header className="date-rounds-hero">
        <nav className="date-rounds-hero__nav">
          <button type="button" className="pill-button" onClick={handleBack}>
            <i className="bi bi-arrow-left-short" aria-hidden="true" />
            <span>戻る</span>
          </button>
        </nav>
        <div className="date-rounds-hero__text">
          <p className="eyebrow">DAILY ROUNDS</p>
          <h1>{groupName}</h1>
          <p className="muted">日付を選択してメンバーのラウンドを確認</p>
        </div>
      </header>

      <section className="date-selector">
        <label htmlFor="roundDate">日付選択</label>
        <input
          id="roundDate"
          type="date"
          value={selectedDate}
          onChange={(e) => setSelectedDate(e.target.value)}
        />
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
            <p>この日のラウンドはありません</p>
          </div>
        )}

        {!loading && !error && rounds.length > 0 && (
          <div className="rounds-table">
            <div className="rounds-table__header">
              <span className="date-rounds-col-name">氏名</span>
              <span className="date-rounds-col-round">ラウンド名</span>
              <span className="date-rounds-col-course">コース</span>
              <span className="date-rounds-col-score">スコア</span>
              <span className="date-rounds-col-type">種別</span>
            </div>
            {rounds.map((round) => (
              <div
                key={round.id}
                className="rounds-table__row"
                onClick={() => handleRoundClick(round)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && handleRoundClick(round)}
              >
                <span className="date-rounds-col-name">
                  <div className="player-avatar-sm">
                    <i className="bi bi-person-fill" />
                  </div>
                  <span className="player-name">{round.user_name}</span>
                </span>
                <span className="date-rounds-col-round">{round.round_name || '—'}</span>
                <span className="date-rounds-col-course">{round.course_name || '—'}</span>
                <span className="date-rounds-col-score">
                  {formatScore(round.total_strokes, round.to_par)}
                </span>
                <span className="date-rounds-col-type">
                  <span className={`type-badge ${round.is_competition ? 'competition' : 'practice'}`}>
                    {round.is_competition ? '試合' : '練習'}
                  </span>
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default GroupDateRounds;
