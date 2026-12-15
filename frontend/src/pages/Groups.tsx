import { useEffect, useState, type FC } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import apiClient from '../lib/apiClient';
import { getMainGroupId, setMainGroupId, subscribeToMainGroupChange } from '../lib/groupSync';
import { useModal } from '../components/ModalContext';
import { useAuth } from '../contexts/AuthContext';
import 'bootstrap-icons/font/bootstrap-icons.css';
import './Groups.css';

interface Group {
  id: string;
  name: string;
  description?: string;
  owner_id: string;
  invite_token: string;
  created_at: string;
  updated_at: string;
  user_role: 'admin' | 'member';
}

const groupAnchorLinks = [
  { id: 'group-insights', label: 'インサイト', icon: 'bi-stars' },
  { id: 'group-grid', label: 'グループ一覧', icon: 'bi-grid' },
  { id: 'group-actions', label: '作成/参加', icon: 'bi-plus-circle' },
];

const Groups: FC = () => {
  const navigate = useNavigate();
  const { showModal } = useModal();
  const { user } = useAuth();

  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(getMainGroupId());

  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDescription, setNewGroupDescription] = useState('');
  const [createLoading, setCreateLoading] = useState(false);

  const [inviteToken, setInviteToken] = useState('');
  const [joinLoading, setJoinLoading] = useState(false);

  const fetchGroups = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.get('/groups');
      console.log('[Groups] Fetched groups:', response.data);
      console.log('[Groups] Current user:', user);
      setGroups(response.data);
    } catch (err: any) {
      console.error('Failed to fetch groups:', err);
      if (err.code === 'ERR_NETWORK' || !err.response) {
        setError('サーバーに接続できませんでした。バックエンドサーバーが起動しているか確認してください。');
      } else if (err.response?.status >= 500) {
        setError('サーバーエラーが発生しました。しばらく時間をおいて再度お試しください。');
      } else if (err.response?.status === 401 || err.response?.status === 403) {
        setError('認証エラーが発生しました。再ログインしてください。');
      } else {
        setError(err.response?.data?.detail || 'データの取得に失敗しました。');
      }
      setGroups([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGroups();

    const unsubscribe = subscribeToMainGroupChange((groupId) => {
      setActiveGroupId(groupId);
    });
    return unsubscribe;
  }, []);

  const handleSetMainGroup = (groupId: string, event: React.MouseEvent) => {
    event.stopPropagation();
    setMainGroupId(groupId);
    toast.success('メイングループに設定しました');
  };

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) {
      showModal({
        title: 'エラー',
        message: 'グループ名を入力してください',
        type: 'error',
      });
      return;
    }

    setCreateLoading(true);
    try {
      const response = await apiClient.post('/groups', {
        name: newGroupName,
        description: newGroupDescription || undefined,
      });
      navigate(`/groups/${response.data.id}`, { state: { initialGroup: response.data } });
    } catch (err: any) {
      console.error('Failed to create group:', err);
      showModal({
        title: 'エラー',
        message: err.response?.data?.detail || 'グループの作成に失敗しました',
        type: 'error',
      });
    } finally {
      setCreateLoading(false);
    }
  };

  const handleJoinGroup = async () => {
    if (!inviteToken.trim()) {
      showModal({
        title: 'エラー',
        message: '招待トークンを入力してください',
        type: 'error',
      });
      return;
    }

    let tokenToSend = inviteToken.trim();
    // URLが貼り付けられた場合の対応 (例: https://.../groups/join/TOKEN)
    if (tokenToSend.includes('/groups/join/')) {
      const parts = tokenToSend.split('/groups/join/');
      if (parts.length > 1) {
        tokenToSend = parts[1].split('?')[0]; // クエリパラメータを除去
      }
    }

    setJoinLoading(true);
    try {
      const response = await apiClient.post('/groups/join', {
        invite_token: tokenToSend,
      });
      // APIはGroupMembershipを返すのでgroup_idを使う
      navigate(`/groups/${response.data.group_id}`);
    } catch (err: any) {
      console.error('Failed to join group:', err);
      showModal({
        title: 'エラー',
        message: err.response?.data?.detail || 'グループへの参加に失敗しました',
        type: 'error',
      });
    } finally {
      setJoinLoading(false);
    }
  };

  const copyInviteLink = async (group: Group, event: React.MouseEvent) => {
    event.stopPropagation(); // カードのクリックイベントを止める
    try {
      const inviteLink = `${window.location.origin}/groups/join/${group.invite_token}`;
      await navigator.clipboard.writeText(inviteLink);
      toast.success('招待リンクをコピーしました');
    } catch (err) {
      toast.error('コピーに失敗しました');
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) {
      return '—';
    }
    return date.toLocaleDateString('ja-JP', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  };



  return (
    <div className="group-dashboard">
      <section className="group-header">
        <div>
          <p className="eyebrow">COMMUNITY</p>
          <h1>マイグループ</h1>
          <p className="muted">
            グループを作成してスコアや練習を共有し、チーム全体で成長を可視化しましょう。
          </p>

        </div>
        <div className="header-actions" id="group-actions">
          <button type="button" className="c-btn c-btn-secondary" style={{ flex: 1 }} onClick={() => setShowJoinModal(true)}>
            <i className="bi bi-link-45deg" aria-hidden="true" />
            <span>グループに参加</span>
          </button>
          <button type="button" className="c-btn c-btn-primary" style={{ flex: 1 }} onClick={() => setShowCreateModal(true)}>
            <i className="bi bi-plus-lg" aria-hidden="true" />
            <span>グループを作成</span>
          </button>
        </div>
      </section>

      <section className="group-content">
        {loading ? (
          <div className="state-card state-card--loading" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <p>読み込み中...</p>
          </div>
        ) : error ? (
          <div className="state-card state-card--error">
            <div className="empty-icon">
              <i className="bi bi-exclamation-triangle" aria-hidden="true" />
            </div>
            <h2>接続エラー</h2>
            <p>{error}</p>
            <div className="state-card__actions">
              <button type="button" className="c-btn c-btn-primary" style={{ flex: 1 }} onClick={fetchGroups}>
                <i className="bi bi-arrow-clockwise" aria-hidden="true" />
                <span>再試行</span>
              </button>
            </div>
          </div>
        ) : groups.length === 0 ? (
          <div className="state-card state-card--empty">
            <div className="empty-icon">
              <i className="bi bi-people" aria-hidden="true" />
            </div>
            <h2>まだグループに参加していません</h2>
            <p>
              グループを作成するか、招待トークンを使ってコミュニティに参加し、仲間と一緒に進捗を共有しましょう。
            </p>
            <div className="state-card__actions">
              <button type="button" className="c-btn c-btn-secondary" style={{ flex: 1 }} onClick={() => setShowJoinModal(true)}>
                <i className="bi bi-link-45deg" aria-hidden="true" />
                <span>招待コードで参加</span>
              </button>
              <button type="button" className="c-btn c-btn-primary" style={{ flex: 1 }} onClick={() => setShowCreateModal(true)}>
                <i className="bi bi-plus-lg" aria-hidden="true" />
                <span>グループを作成</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="group-insights" id="group-insights">
              <div className="insight-card">
                <p className="muted-label">参加中のグループ</p>
                <p className="insight-value">{groups.length}</p>
                <span className="insight-detail">コミュニティ</span>
              </div>
            </div>

            <div className="group-grid" id="group-grid">
              {groups.map((group) => (
                <div key={group.id} className="group-card-wrapper">
                  <div
                    role="button"
                    tabIndex={0}
                    className={`group-card ${activeGroupId === group.id ? 'group-card--active' : ''}`}
                    onClick={() => navigate(`/groups/${group.id}`, { state: { initialGroup: group } })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        navigate(`/groups/${group.id}`, { state: { initialGroup: group } });
                      }
                    }}
                  >
                    {activeGroupId === group.id && (
                      <div className="group-card__active-badge">
                        <i className="bi bi-star-fill"></i>
                        <span>メイン</span>
                      </div>
                    )}
                    <header className="group-card__header">
                      <div>
                        <p className="group-card__eyebrow">作成 {formatDate(group.created_at)}</p>
                        <h3>{group.name}</h3>
                      </div>
                      <span className="badge badge--ghost">
                        <i className="bi bi-people" aria-hidden="true" />
                      </span>
                    </header>
                    {group.description ? (
                      <p className="group-card__description">{group.description}</p>
                    ) : (
                      <p className="group-card__placeholder">説明が登録されていません</p>
                    )}
                    <footer className="group-card__footer">
                      <div className="group-card__actions">
                        <span className="text-button">
                          詳細を見る <i className="bi bi-arrow-right" />
                        </span>

                        {group.user_role === 'admin' && (
                          <button
                            type="button"
                            className="invite-link-btn invite-link-btn--inline"
                            onClick={(e) => copyInviteLink(group, e)}
                            title="招待リンクをコピー"
                            aria-label={`招待リンクをコピー: ${group.name}`}
                          >
                            <i className="bi bi-link-45deg" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          className={`set-main-btn ${activeGroupId === group.id ? 'active' : ''}`}
                          onClick={(e) => handleSetMainGroup(group.id, e)}
                          title={activeGroupId === group.id ? 'メイングループ' : 'メインに設定'}
                          disabled={activeGroupId === group.id}
                        >
                          <i className={`bi ${activeGroupId === group.id ? 'bi-star-fill' : 'bi-star'}`}></i>
                        </button>
                      </div>
                    </footer>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {showCreateModal && (
        <div className="modal-overlay" onClick={() => setShowCreateModal(false)}>
          <div
            className="modal-shell"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-group-title"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="modal-header">
              <div>
                <p className="eyebrow">NEW GROUP</p>
                <h2 id="create-group-title">新しいグループを作成</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setShowCreateModal(false)}
                aria-label="閉じる"
              >
                <i className="bi bi-x" />
              </button>
            </header>
            <div className="modal-body">
              <div className="form-group">
                <label className="form-label" htmlFor="group-name">
                  グループ名 *
                </label>
                <input
                  id="group-name"
                  type="text"
                  value={newGroupName}
                  onChange={(event) => setNewGroupName(event.target.value)}
                  placeholder="例: 週末リンクスメンバー"
                  className="form-input"
                  maxLength={50}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="group-description">
                  説明（任意）
                </label>
                <textarea
                  id="group-description"
                  value={newGroupDescription}
                  onChange={(event) => setNewGroupDescription(event.target.value)}
                  placeholder="グループの目的やルールを入力..."
                  className="form-textarea"
                  maxLength={200}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="c-btn c-btn-secondary" style={{ flex: 1 }}
                onClick={() => setShowCreateModal(false)}
                disabled={createLoading}
              >
                キャンセル
              </button>
              <button
                type="button"
                className="c-btn c-btn-primary" style={{ flex: 1 }}
                onClick={handleCreateGroup}
                disabled={createLoading || !newGroupName.trim()}
              >
                {createLoading ? '作成中...' : '作成'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showJoinModal && (
        <div className="modal-overlay" onClick={() => setShowJoinModal(false)}>
          <div
            className="modal-shell"
            role="dialog"
            aria-modal="true"
            aria-labelledby="join-group-title"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="modal-header">
              <div>
                <p className="eyebrow">JOIN GROUP</p>
                <h2 id="join-group-title">グループに参加</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setShowJoinModal(false)}
                aria-label="閉じる"
              >
                <i className="bi bi-x" />
              </button>
            </header>
            <div className="modal-body">
              <div className="form-group">
                <label className="form-label" htmlFor="invite-token">
                  招待コードまたはURL *
                </label>
                <input
                  id="invite-token"
                  type="text"
                  value={inviteToken}
                  onChange={(event) => setInviteToken(event.target.value)}
                  placeholder="招待リンク（URL）または招待コードを入力"
                  className="form-input"
                />
                <p className="form-help">
                  招待リンク（URL）をそのまま貼り付けるか、招待コードだけを入力してください。どちらでも参加できます。
                </p>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="c-btn c-btn-secondary" style={{ flex: 1 }}
                onClick={() => setShowJoinModal(false)}
                disabled={joinLoading}
              >
                キャンセル
              </button>
              <button
                type="button"
                className="c-btn c-btn-primary" style={{ flex: 1 }}
                onClick={handleJoinGroup}
                disabled={joinLoading || !inviteToken.trim()}
              >
                {joinLoading ? '参加中...' : '参加'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Groups;
