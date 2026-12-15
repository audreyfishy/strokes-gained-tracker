import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import apiClient from '../lib/apiClient';
import { toast } from 'react-hot-toast';
import 'bootstrap-icons/font/bootstrap-icons.css';
import './GroupMembers.css';

interface Member {
  id: string;
  user_id: string;
  group_id: string;
  role: string;
  joined_at: string;
  display_name?: string;
  email?: string;
  exclude_from_rankings?: boolean;
}

interface GroupInfo {
  id: string;
  name: string;
  owner_id: string;
  invite_token?: string;
  active_invite_tokens?: string[];
}

const GroupMembers: React.FC = () => {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [group, setGroup] = useState<GroupInfo | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [inviteToken, setInviteToken] = useState('');
  const [showInviteModal, setShowInviteModal] = useState(false);

  // 編集モード
  const [editMode, setEditMode] = useState(false);
  const [selectedMembers, setSelectedMembers] = useState<Set<string>>(new Set());

  // 処理中フラグ
  const [isDeleting, setIsDeleting] = useState(false);

  // 一括操作用
  const [showBulkActionModal, setShowBulkActionModal] = useState(false);
  const [bulkAction, setBulkAction] = useState<'exclude' | 'include' | 'delete' | 'promote' | null>(null);

  // グループ情報とメンバー一覧を取得
  useEffect(() => {
    const fetchData = async () => {
      if (!groupId || !user) return;

      try {
        setLoading(true);

        // グループ情報を取得
        const groupResponse = await apiClient.get(`/groups/${groupId}`);
        setGroup(groupResponse.data);
        setInviteToken(groupResponse.data.invite_token || '');

        // メンバー一覧を取得（ユーザー情報付き）
        const membersResponse = await apiClient.get(`/groups/${groupId}/members`);
        const membersList: Member[] = membersResponse.data;
        setMembers(membersList);

        // 自分が管理者かチェック（閲覧は全員可能、編集は管理者のみ）
        const myMembership = membersList.find(m => m.user_id === user.id);
        if (myMembership && myMembership.role === 'admin') {
          setIsAdmin(true);
        } else {
          setIsAdmin(false);
        }
      } catch (err: any) {
        console.error('Failed to fetch data:', err);
        toast.error('データの取得に失敗しました');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [groupId, user]);

  const handleExcludeFromRankingsChange = async (memberIds: string[], exclude: boolean) => {
    try {
      for (const memberId of memberIds) {
        // memberId はメンバーシップID (m.id) だが、APIはuser_idを期待する
        const member = members.find(m => m.id === memberId);
        if (member) {
          await apiClient.patch(`/groups/${groupId}/members/${member.user_id}`, {
            exclude_from_rankings: exclude,
          });
        }
      }

      setMembers(members.map(m =>
        memberIds.includes(m.id) ? { ...m, exclude_from_rankings: exclude } : m
      ));

      toast.success(exclude ? 'ランキングから除外しました' : 'ランキングに含めるようにしました');
    } catch (err: any) {
      console.error('Failed to update exclude_from_rankings:', err);
      toast.error(err.response?.data?.detail || '設定の更新に失敗しました');
    }
  };

  const handlePromoteToAdmin = async (memberIds: string[]) => {
    try {
      for (const memberId of memberIds) {
        const member = members.find(m => m.id === memberId);
        if (member && member.user_id !== group?.owner_id) {
          await apiClient.patch(`/groups/${groupId}/members/${member.user_id}`, {
            role: 'admin',
          });
        }
      }

      setMembers(members.map(m =>
        memberIds.includes(m.id) ? { ...m, role: 'admin' } : m
      ));

      toast.success('管理者に昇格しました');
    } catch (err: any) {
      console.error('Failed to promote to admin:', err);
      toast.error(err.response?.data?.detail || '管理者昇格に失敗しました');
    }
  };

  const handleRemoveMembers = async (memberIds: string[]) => {
    try {
      for (const memberId of memberIds) {
        const member = members.find(m => m.id === memberId);
        if (member && member.user_id !== group?.owner_id && member.user_id !== user?.id) {
          await apiClient.delete(`/groups/${groupId}/members/${member.user_id}`);
        }
      }
      setMembers(members.filter(m => !memberIds.includes(m.id) || m.user_id === group?.owner_id || m.user_id === user?.id));
      toast.success('メンバーを削除しました');
    } catch (err: any) {
      console.error('Failed to remove member:', err);
      toast.error(err.response?.data?.detail || 'メンバーの削除に失敗しました');
    }
  };

  const handleRegenerateTokens = async () => {
    if (!groupId) return;
    if (!window.confirm('すべての招待コードを無効化し、新しい共有リンクを発行しますか？既存のリンクは使用できなくなります。')) {
      return;
    }

    try {
      const response = await apiClient.delete(`/groups/${groupId}/invite-tokens`);
      setGroup(response.data);
      toast.success('招待コードを再発行しました');
    } catch (err: any) {
      toast.error('招待コードの再発行に失敗しました');
      console.error(err);
    }
  };

  const handleRevokeToken = async (token: string) => {
    if (!groupId) return;
    if (!window.confirm('この招待コードを無効化しますか？')) {
      return;
    }

    try {
      const response = await apiClient.delete(`/groups/${groupId}/invite-tokens/${token}`);
      setGroup(response.data);
      toast.success('招待コードを無効化しました');
    } catch (err: any) {
      toast.error('招待コードの無効化に失敗しました');
      console.error(err);
    }
  };

  const copyInviteToken = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      toast.success('招待コードをコピーしました');
    } catch (err) {
      toast.error('コピーに失敗しました');
    }
  };

  const copyInviteLink = async (token: string) => {
    try {
      const inviteLink = `${window.location.origin}/groups/join/${token}`;
      await navigator.clipboard.writeText(inviteLink);
      toast.success('招待リンクをコピーしました');
    } catch (err) {
      toast.error('コピーに失敗しました');
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('ja-JP', {
      month: 'numeric',
      day: 'numeric',
    });
  };

  const toggleSelectMember = (memberId: string) => {
    const newSelected = new Set(selectedMembers);
    if (newSelected.has(memberId)) {
      newSelected.delete(memberId);
    } else {
      newSelected.add(memberId);
    }
    setSelectedMembers(newSelected);
  };

  const toggleSelectAll = () => {
    if (selectedMembers.size === members.length) {
      setSelectedMembers(new Set());
    } else {
      setSelectedMembers(new Set(members.map(m => m.id)));
    }
  };

  const handleBulkAction = async () => {
    if (!bulkAction || selectedMembers.size === 0) return;

    setIsDeleting(true);
    try {
      const memberIds = Array.from(selectedMembers);
      if (bulkAction === 'exclude') {
        await handleExcludeFromRankingsChange(memberIds, true);
      } else if (bulkAction === 'include') {
        await handleExcludeFromRankingsChange(memberIds, false);
      } else if (bulkAction === 'delete') {
        await handleRemoveMembers(memberIds);
      } else if (bulkAction === 'promote') {
        await handlePromoteToAdmin(memberIds);
      }
      setSelectedMembers(new Set());
      setShowBulkActionModal(false);
      setBulkAction(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const exitEditMode = () => {
    setEditMode(false);
    setSelectedMembers(new Set());
  };

  if (loading) {
    return (
      <div className="group-members">
        <div className="state-card state-card--loading">
          <span className="spinner" />
          <p>読み込み中...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="group-members">
      <section className="members-hero">
        <nav className="members-hero__nav">
          <button type="button" className="pill-button" onClick={() => navigate(`/groups/${groupId}`)}>
            <i className="bi bi-arrow-left" aria-hidden="true" />
            <span>戻る</span>
          </button>
        </nav>
        <div className="members-hero__text">
          <p className="eyebrow">Members</p>
          <h1>{group?.name}</h1>
          <p className="muted">{members.length}名のメンバー</p>
        </div>
        <div className="hero-actions">
          {isAdmin && !editMode && (
            <>
              <button type="button" className="pill-button" onClick={() => setEditMode(true)}>
                <i className="bi bi-pencil" aria-hidden="true" />
                <span>編集</span>
              </button>
              <button type="button" className="pill-button pill-button--primary" onClick={() => setShowInviteModal(true)}>
                <i className="bi bi-person-plus" aria-hidden="true" />
                <span>招待</span>
              </button>
            </>
          )}
          {editMode && (
            <button type="button" className="pill-button pill-button--primary" onClick={exitEditMode}>
              <i className="bi bi-check-lg" aria-hidden="true" />
              <span>完了</span>
            </button>
          )}
        </div>
      </section>

      {editMode && (
        <section className="edit-toolbar">
          <label className="select-all">
            <input
              type="checkbox"
              checked={selectedMembers.size === members.length && members.length > 0}
              onChange={toggleSelectAll}
            />
            <span>全選択 ({selectedMembers.size})</span>
          </label>
          {selectedMembers.size > 0 && (
            <div className="bulk-actions">
              <button
                type="button"
                className="bulk-btn bulk-btn--warning"
                onClick={() => { setBulkAction('exclude'); setShowBulkActionModal(true); }}
              >
                <i className="bi bi-eye-slash" /> 除外
              </button>
              <button
                type="button"
                className="bulk-btn bulk-btn--success"
                onClick={() => { setBulkAction('include'); setShowBulkActionModal(true); }}
              >
                <i className="bi bi-eye" /> 含める
              </button>
              <button
                type="button"
                className="bulk-btn bulk-btn--primary"
                onClick={() => { setBulkAction('promote'); setShowBulkActionModal(true); }}
              >
                <i className="bi bi-person-up" /> 管理者に
              </button>
              <button
                type="button"
                className="bulk-btn bulk-btn--danger"
                onClick={() => { setBulkAction('delete'); setShowBulkActionModal(true); }}
              >
                <i className="bi bi-trash" /> 削除
              </button>
            </div>
          )}
        </section>
      )}

      <section className="members-list-compact">
        {members.map((member) => {
          const isOwner = group?.owner_id === member.user_id;
          const isMe = user?.id === member.user_id;
          const isExcluded = member.exclude_from_rankings;
          const isSelected = selectedMembers.has(member.id);

          return (
            <div
              key={member.id}
              className={`member-item ${isSelected ? 'selected' : ''} ${isExcluded ? 'excluded' : ''}`}
            >
              {editMode && (
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => toggleSelectMember(member.id)}
                  onClick={(e) => e.stopPropagation()}
                  className="member-checkbox"
                />
              )}
              <div className="member-avatar-sm">
                <i className="bi bi-person-fill" />
              </div>
              <span className="member-name-text">
                {member.display_name || 'Unknown'}
              </span>
              <div className="member-badges">
                {isOwner && <span className="badge owner">オーナー</span>}
                {!isOwner && member.role === 'admin' && <span className="badge admin">管理者</span>}
                {isMe && <span className="badge me">あなた</span>}
                {isExcluded && <span className="badge excluded">除外</span>}
              </div>
              <span className="member-date">{formatDate(member.joined_at)}</span>
              <div className="member-actions">
                {/* 日誌ボタン (管理者のみ) */}
                {isAdmin && (
                  <button
                    type="button"
                    className="icon-button icon-button--ghost"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/groups/${groupId}/members/${member.user_id}/calendar`);
                    }}
                    title="日誌（カレンダー）を確認"
                  >
                    <i className="bi bi-calendar3" />
                  </button>
                )}

                {/* 詳細への遷移 (全員) - 統計ボタンの代わり */}
                {!editMode && (
                  <button
                    type="button"
                    className="icon-button icon-button--ghost"
                    onClick={() => navigate(`/groups/${groupId}/members/${member.user_id}`)}
                    title="詳細を確認"
                  >
                    <i className="bi bi-chevron-right" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {/* 一括操作確認モーダル */}
      {showBulkActionModal && (
        <div className="modal-overlay" onClick={() => setShowBulkActionModal(false)}>
          <div className="modal-compact" onClick={(e) => e.stopPropagation()}>
            <h3>
              {bulkAction === 'exclude' && 'ランキングから除外'}
              {bulkAction === 'include' && 'ランキングに含める'}
              {bulkAction === 'delete' && 'メンバーを削除'}
              {bulkAction === 'promote' && '管理者に昇格'}
            </h3>
            <p>{selectedMembers.size}名に対して実行しますか？</p>
            {bulkAction === 'delete' && <p className="warning">※オーナーと自分は除外されます</p>}
            <div className="modal-actions">
              <button type="button" className="cancel-btn" onClick={() => setShowBulkActionModal(false)}>
                キャンセル
              </button>
              <button
                type="button"
                className={`confirm-btn ${bulkAction === 'delete' ? 'danger' : ''}`}
                onClick={handleBulkAction}
                disabled={isDeleting}
              >
                {isDeleting ? '処理中...' : '実行'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 招待モーダル */}
      {showInviteModal && (
        <div className="modal-overlay" onClick={() => setShowInviteModal(false)}>
          <div className="modal-compact" onClick={(e) => e.stopPropagation()}>
            <h3>メンバーを招待</h3>
            <p>以下の招待リンクを共有してください</p>

            {(group?.active_invite_tokens || [inviteToken]).map((token, index) => (
              <div key={token} className="invite-section-container" style={{ marginBottom: '20px', paddingBottom: '15px', borderBottom: index < (group?.active_invite_tokens?.length || 1) - 1 ? '1px solid #eee' : 'none' }}>
                {/* 招待リンク */}
                <div className="invite-section">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <label className="invite-label" style={{ margin: 0 }}>招待リンク {index + 1}</label>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleRevokeToken(token)}
                        style={{ background: 'none', border: 'none', color: '#dc3545', cursor: 'pointer', fontSize: '0.85rem' }}
                      >
                        [無効化]
                      </button>
                    )}
                  </div>
                  <div className="invite-row">
                    <input
                      type="text"
                      value={`${window.location.origin}/groups/join/${token}`}
                      readOnly
                      className="invite-input"
                    />
                    <button type="button" className="copy-btn copy-btn--primary" onClick={() => copyInviteLink(token)}>
                      <i className="bi bi-link-45deg" />
                    </button>
                  </div>
                </div>

                {/* 招待コード（従来方式） */}
                <div className="invite-section invite-section--secondary">
                  <label className="invite-label">招待コード</label>
                  <div className="invite-row">
                    <input type="text" value={token} readOnly className="invite-input invite-input--small" />
                    <button type="button" className="copy-btn" onClick={() => copyInviteToken(token)}>
                      <i className="bi bi-clipboard" />
                    </button>
                  </div>
                </div>
              </div>
            ))}

            <div className="modal-actions" style={{ display: 'flex', justifyContent: 'space-between', marginTop: '15px' }}>
              {isAdmin && (
                <button type="button" className="danger-btn" onClick={handleRegenerateTokens}>
                  すべて無効化 (再発行)
                </button>
              )}
              <button type="button" className="cancel-btn" onClick={() => setShowInviteModal(false)}>
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default GroupMembers;
