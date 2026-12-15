import React, { useState, useEffect } from 'react';
import { apiClient } from '../lib/apiClient';
import { toast } from 'react-hot-toast';

interface Group {
  id: string;
  name: string;
  owner_id: string;
  invite_token: string;
  created_at: string;
}

interface ShareToGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  roundId: string;
  roundName: string;
  onShareSuccess?: () => void;
}

const ShareToGroupModal: React.FC<ShareToGroupModalProps> = ({
  isOpen,
  onClose,
  roundId,
  roundName,
  onShareSuccess
}) => {
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');

  // グループ一覧を取得
  useEffect(() => {
    if (isOpen) {
      loadGroups();
    }
  }, [isOpen]);

  const loadGroups = async () => {
    try {
      setLoading(true);
      const response = await apiClient.get('/api/groups');
      setGroups(response.data);
    } catch (error: any) {
      console.error('Failed to load groups:', error);
      toast.error('グループの取得に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  const handleShare = async () => {
    if (!selectedGroupId) {
      toast.error('グループを選択してください');
      return;
    }

    try {
      setSharing(true);
      await apiClient.post(`/api/groups/${selectedGroupId}/share/round/${roundId}`);
      toast.success('ラウンドを共有しました！');
      onShareSuccess?.();
      onClose();
    } catch (error: any) {
      console.error('Failed to share round:', error);
      const message = error.response?.data?.detail || 'ラウンドの共有に失敗しました';
      toast.error(message);
    } finally {
      setSharing(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div style={styles.header}>
          <h2 style={styles.title}>グループに共有</h2>
          <button style={styles.closeButton} onClick={onClose}>
            ✕
          </button>
        </div>

        <div style={styles.content}>
          <p style={styles.description}>
            「{roundName || 'このラウンド'}」を共有するグループを選択してください
          </p>

          {loading ? (
            <div style={styles.loading}>読み込み中...</div>
          ) : groups.length === 0 ? (
            <div style={styles.empty}>
              <p>参加しているグループがありません</p>
              <p style={styles.emptyHint}>
                グループを作成するか、招待トークンで参加してください
              </p>
            </div>
          ) : (
            <div style={styles.groupList}>
              {groups.map((group) => (
                <div
                  key={group.id}
                  style={{
                    ...styles.groupItem,
                    ...(selectedGroupId === group.id ? styles.groupItemSelected : {})
                  }}
                  onClick={() => setSelectedGroupId(group.id)}
                >
                  <input
                    type="radio"
                    name="group"
                    checked={selectedGroupId === group.id}
                    onChange={() => setSelectedGroupId(group.id)}
                    style={styles.radio}
                  />
                  <div style={styles.groupInfo}>
                    <div style={styles.groupName}>🏌️ {group.name}</div>
                    <div style={styles.groupDate}>
                      作成日: {new Date(group.created_at).toLocaleDateString('ja-JP')}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={styles.footer}>
          <button
            style={styles.cancelButton}
            onClick={onClose}
            disabled={sharing}
          >
            キャンセル
          </button>
          <button
            style={{
              ...styles.shareButton,
              ...(sharing || !selectedGroupId ? styles.shareButtonDisabled : {})
            }}
            onClick={handleShare}
            disabled={sharing || !selectedGroupId || groups.length === 0}
          >
            {sharing ? '共有中...' : '共有する'}
          </button>
        </div>
      </div>
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  overlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  modal: {
    backgroundColor: '#fff',
    borderRadius: '12px',
    width: '90%',
    maxWidth: '500px',
    maxHeight: '80vh',
    display: 'flex',
    flexDirection: 'column',
    boxShadow: '0 4px 20px rgba(0, 0, 0, 0.3)',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '20px',
    borderBottom: '1px solid #e0e0e0',
  },
  title: {
    fontSize: '20px',
    fontWeight: 'bold',
    margin: 0,
    color: '#333',
  },
  closeButton: {
    background: 'none',
    border: 'none',
    fontSize: '24px',
    cursor: 'pointer',
    color: '#666',
    padding: '0',
    width: '32px',
    height: '32px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '4px',
    transition: 'background-color 0.2s',
  },
  content: {
    padding: '20px',
    flex: 1,
    overflowY: 'auto',
  },
  description: {
    fontSize: '14px',
    color: '#666',
    marginBottom: '20px',
    lineHeight: '1.5',
  },
  loading: {
    textAlign: 'center',
    padding: '40px',
    color: '#666',
  },
  empty: {
    textAlign: 'center',
    padding: '40px 20px',
    color: '#999',
  },
  emptyHint: {
    fontSize: '13px',
    marginTop: '8px',
  },
  groupList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  groupItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '12px',
    border: '2px solid #e0e0e0',
    borderRadius: '8px',
    cursor: 'pointer',
    transition: 'all 0.2s',
  },
  groupItemSelected: {
    borderColor: '#2563eb',
    backgroundColor: '#eff6ff',
  },
  radio: {
    cursor: 'pointer',
  },
  groupInfo: {
    flex: 1,
  },
  groupName: {
    fontSize: '16px',
    fontWeight: '600',
    color: '#333',
    marginBottom: '4px',
  },
  groupDate: {
    fontSize: '12px',
    color: '#999',
  },
  footer: {
    display: 'flex',
    gap: '12px',
    padding: '20px',
    borderTop: '1px solid #e0e0e0',
  },
  cancelButton: {
    flex: 1,
    padding: '12px',
    fontSize: '16px',
    fontWeight: '600',
    border: '1px solid #d1d5db',
    borderRadius: '8px',
    backgroundColor: '#fff',
    color: '#374151',
    cursor: 'pointer',
    transition: 'all 0.2s',
  },
  shareButton: {
    flex: 1,
    padding: '12px',
    fontSize: '16px',
    fontWeight: '600',
    border: 'none',
    borderRadius: '8px',
    backgroundColor: '#2563eb',
    color: '#fff',
    cursor: 'pointer',
    transition: 'all 0.2s',
  },
  shareButtonDisabled: {
    backgroundColor: '#d1d5db',
    cursor: 'not-allowed',
  },
};

export default ShareToGroupModal;
