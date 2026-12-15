import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import apiClient from '../lib/apiClient';
import 'bootstrap-icons/font/bootstrap-icons.css';
import './GroupActivity.css';

interface MemberActivitySummary {
  user_id: string;
  display_name: string;
  last_round_date: string | null;
  last_journal_date: string | null;
}

interface MemberActivityResponse {
  members: MemberActivitySummary[];
}

const GroupActivity: React.FC = () => {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();
  useAuth();

  const [members, setMembers] = useState<MemberActivitySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const isFetching = useRef(false);

  const fetchMemberActivity = async (forceRefresh = false) => {
    if (!groupId) return;

    // Prevent duplicate fetches
    if (isFetching.current) return;

    // Prevent fetch if in cooldown and forcing refresh
    if (forceRefresh && cooldown > 0) return;

    try {
      isFetching.current = true;
      setLoading(true);

      if (forceRefresh) {
        // Force refresh: POST to recalculate
        const response = await apiClient.post<MemberActivityResponse>(
          `/groups/${groupId}/member-activity/refresh`
        );
        setMembers(response.data.members);
        // Start 60s cooldown
        setCooldown(60);
      } else {
        // Normal fetch: GET existing data
        const response = await apiClient.get<MemberActivityResponse>(
          `/groups/${groupId}/member-activity`
        );
        setMembers(response.data.members);
      }
    } catch (err: any) {
      console.error('Failed to fetch member activity:', err);
      setError('メンバー活動情報の取得に失敗しました');
    } finally {
      setLoading(false);
      isFetching.current = false;
    }
  };

  useEffect(() => {
    // Initial fetch
    fetchMemberActivity(false);
  }, [groupId]);

  // Cooldown timer
  useEffect(() => {
    if (cooldown > 0) {
      const timer = setInterval(() => {
        setCooldown((c) => c - 1);
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [cooldown]);

  const formatDate = (dateStr: string | null): string => {
    if (!dateStr) return '—';
    try {
      const date = new Date(dateStr);
      return `${date.getMonth() + 1}/${date.getDate()}`;
    } catch {
      return '—';
    }
  };

  if (error) {
    return (
      <div className="group-activity-shell">
        <div className="error-message">{error}</div>
        <button onClick={() => navigate(-1)} className="ghost-btn">
          戻る
        </button>
      </div>
    );
  }

  return (
    <div className="group-activity-shell">
      <header className="group-activity-header">
        <div>
          <h2>メンバー活動進捗</h2>
          <p>各メンバーの最新活動状況</p>
        </div>
        <div className="header-actions">
          <button
            onClick={() => fetchMemberActivity(true)}
            className="ghost-btn"
            disabled={loading || cooldown > 0}
            style={{ minWidth: '100px' }}
          >
            {loading ? (
              <i className="bi bi-arrow-clockwise spin" />
            ) : cooldown > 0 ? (
              <span>{cooldown}s</span>
            ) : (
              <>
                <i className="bi bi-arrow-clockwise" />
                更新
              </>
            )}
          </button>
          <button onClick={() => navigate(-1)} className="ghost-btn">
            <i className="bi bi-arrow-left" />
            戻る
          </button>
        </div>
      </header>

      <div className="activity-table-container">
        <table className="activity-table">
          <thead>
            <tr>
              <th>氏名</th>
              <th className="text-center">前回のラウンド</th>
              <th className="text-center">前回の日誌記録</th>
            </tr>
          </thead>
          <tbody>
            {members.length > 0 ? (
              members.map((member) => (
                <tr key={member.user_id} className="activity-table-row">
                  <td>{member.display_name}</td>
                  <td className="text-center">{formatDate(member.last_round_date)}</td>
                  <td className="text-center">{formatDate(member.last_journal_date)}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={3} className="empty-state">
                  メンバーがいません
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default GroupActivity;
