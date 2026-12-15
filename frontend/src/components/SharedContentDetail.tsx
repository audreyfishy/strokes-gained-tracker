import React, { useState, useEffect } from 'react';
import apiClient from '../lib/apiClient';
import { useModal } from './ModalContext';

interface Comment {
  id: string;
  user_id: string;
  username: string;
  text: string;
  created_at: string;
}

interface Like {
  id: string;
  user_id: string;
  username: string;
  created_at: string;
}

interface SharedContentDetailProps {
  groupId: string;
  contentId: string;
  onClose: () => void;
}

const SharedContentDetail: React.FC<SharedContentDetailProps> = ({ groupId, contentId, onClose }) => {
  const [comments, setComments] = useState<Comment[]>([]);
  const [likes, setLikes] = useState<Like[]>([]);
  const [newComment, setNewComment] = useState('');
  const [loading, setLoading] = useState(true);
  const [userLiked, setUserLiked] = useState(false);

  // Modal states
  const [modalMessage, setModalMessage] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const { showModal } = useModal();

  useEffect(() => {
    loadCommentsAndLikes();
  }, [groupId, contentId]);

  const loadCommentsAndLikes = async () => {
    setLoading(true);
    try {
      const [commentsRes, likesRes] = await Promise.all([
        apiClient.get(`/api/groups/${groupId}/content/${contentId}/comments`),
        apiClient.get(`/api/groups/${groupId}/content/${contentId}/likes`)
      ]);

      setComments(commentsRes.data);
      setLikes(likesRes.data);

      // 自分がいいねしているかチェック
      const currentUserId = localStorage.getItem('userId');
      setUserLiked(likesRes.data.some((like: Like) => like.user_id === currentUserId));
    } catch (err) {
      console.error('Failed to load comments and likes:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleAddComment = async () => {
    if (!newComment.trim()) return;

    try {
      await apiClient.post(`/api/groups/${groupId}/content/${contentId}/comments`, {
        text: newComment
      });

      setNewComment('');
      await loadCommentsAndLikes();
    } catch (err: any) {
      console.error('Failed to add comment:', err);
      setModalMessage(err.response?.data?.detail || 'コメントの投稿に失敗しました');
      setIsModalOpen(true);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    showModal({
      title: '確認',
      message: 'このコメントを削除しますか？',
      onConfirm: async () => {
        try {
          await apiClient.delete(`/api/groups/${groupId}/content/${contentId}/comments/${commentId}`);
          await loadCommentsAndLikes();
        } catch (err: any) {
          console.error('Failed to delete comment:', err);
          showModal({
            title: 'エラー',
            message: err.response?.data?.detail || 'コメントの削除に失敗しました',
            type: 'error'
          });
        }
      },
      confirmText: '削除',
      cancelText: 'キャンセル',
      type: 'warning'
    });
  };

  const handleToggleLike = async () => {
    try {
      if (userLiked) {
        await apiClient.delete(`/api/groups/${groupId}/content/${contentId}/like`);
      } else {
        await apiClient.post(`/api/groups/${groupId}/content/${contentId}/like`);
      }

      await loadCommentsAndLikes();
    } catch (err: any) {
      console.error('Failed to toggle like:', err);
      setModalMessage(err.response?.data?.detail || 'いいねの操作に失敗しました');
      setIsModalOpen(true);
    }
  };

  const formatDateTime = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffMins < 1) return 'たった今';
    if (diffMins < 60) return `${diffMins}分前`;
    if (diffHours < 24) return `${diffHours}時間前`;
    if (diffDays < 7) return `${diffDays}日前`;

    return date.toLocaleDateString('ja-JP');
  };

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
        {/* ヘッダー */}
        <div style={styles.header}>
          <h3 style={styles.title}>コメント・いいね</h3>
          <button onClick={onClose} style={styles.closeButton}>×</button>
        </div>

        {loading ? (
          <div style={styles.loading}>読み込み中...</div>
        ) : (
          <>
            {/* いいねセクション */}
            <div style={styles.likesSection}>
              <button
                onClick={handleToggleLike}
                style={{
                  ...styles.likeButton,
                  ...(userLiked ? styles.likeButtonActive : {})
                }}
              >
                👍 {userLiked ? 'いいね済み' : 'いいね'} ({likes.length})
              </button>

              {likes.length > 0 && (
                <div style={styles.likesList}>
                  {likes.slice(0, 5).map((like) => (
                    <span key={like.id} style={styles.likeName}>
                      {like.username}
                    </span>
                  ))}
                  {likes.length > 5 && (
                    <span style={styles.likeName}>他{likes.length - 5}人</span>
                  )}
                </div>
              )}
            </div>

            {/* コメント入力 */}
            <div style={styles.commentInput}>
              <textarea
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="コメントを入力..."
                style={styles.textarea}
                maxLength={500}
              />
              <button
                onClick={handleAddComment}
                disabled={!newComment.trim()}
                style={{
                  ...styles.submitButton,
                  opacity: newComment.trim() ? 1 : 0.5
                }}
              >
                投稿
              </button>
            </div>

            {/* コメント一覧 */}
            <div style={styles.commentsList}>
              {comments.length === 0 ? (
                <div style={styles.emptyMessage}>まだコメントがありません</div>
              ) : (
                comments.map((comment) => {
                  const currentUserId = localStorage.getItem('userId');
                  const isOwner = comment.user_id === currentUserId;

                  return (
                    <div key={comment.id} style={styles.commentCard}>
                      <div style={styles.commentHeader}>
                        <span style={styles.commentUsername}>{comment.username}</span>
                        <span style={styles.commentTime}>{formatDateTime(comment.created_at)}</span>
                      </div>
                      <div style={styles.commentText}>{comment.text}</div>
                      {isOwner && (
                        <button
                          onClick={() => handleDeleteComment(comment.id)}
                          style={styles.deleteButton}
                        >
                          削除
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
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
    backgroundColor: 'white',
    borderRadius: '12px',
    width: '90%',
    maxWidth: '600px',
    maxHeight: '80vh',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '16px 20px',
    borderBottom: '1px solid #e0e0e0',
  },
  title: {
    margin: 0,
    fontSize: '18px',
    fontWeight: '600',
  },
  closeButton: {
    background: 'none',
    border: 'none',
    fontSize: '28px',
    cursor: 'pointer',
    color: '#666',
    padding: '0 8px',
  },
  loading: {
    padding: '40px',
    textAlign: 'center',
    color: '#666',
  },
  likesSection: {
    padding: '16px 20px',
    borderBottom: '1px solid #f0f0f0',
  },
  likeButton: {
    padding: '10px 20px',
    backgroundColor: '#f0f0f0',
    border: '2px solid #e0e0e0',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '16px',
    fontWeight: '500',
    transition: 'all 0.2s',
  },
  likeButtonActive: {
    backgroundColor: '#e3f2fd',
    borderColor: '#2196F3',
    color: '#2196F3',
  },
  likesList: {
    marginTop: '12px',
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
  },
  likeName: {
    padding: '4px 12px',
    backgroundColor: '#f5f5f5',
    borderRadius: '12px',
    fontSize: '13px',
    color: '#666',
  },
  commentInput: {
    padding: '16px 20px',
    borderBottom: '1px solid #f0f0f0',
  },
  textarea: {
    width: '100%',
    minHeight: '80px',
    padding: '12px',
    border: '1px solid #e0e0e0',
    borderRadius: '8px',
    fontSize: '14px',
    resize: 'vertical',
    fontFamily: 'inherit',
    marginBottom: '8px',
  },
  submitButton: {
    padding: '10px 20px',
    backgroundColor: '#2196F3',
    color: 'white',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: '500',
  },
  commentsList: {
    flex: 1,
    overflowY: 'auto',
    padding: '16px 20px',
  },
  emptyMessage: {
    textAlign: 'center',
    padding: '40px',
    color: '#999',
  },
  commentCard: {
    padding: '12px',
    backgroundColor: '#f9f9f9',
    borderRadius: '8px',
    marginBottom: '12px',
  },
  commentHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    marginBottom: '8px',
  },
  commentUsername: {
    fontWeight: '600',
    fontSize: '14px',
    color: '#333',
  },
  commentTime: {
    fontSize: '12px',
    color: '#999',
  },
  commentText: {
    fontSize: '14px',
    color: '#333',
    lineHeight: '1.5',
    marginBottom: '8px',
  },
  deleteButton: {
    padding: '4px 12px',
    backgroundColor: '#ffebee',
    border: '1px solid #ffcdd2',
    borderRadius: '4px',
    cursor: 'pointer',
    fontSize: '12px',
    color: '#c62828',
  },
};

export default SharedContentDetail;
