import { useEffect, useState, useRef } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import apiClient from '../lib/apiClient';
import { toast } from 'react-hot-toast';
import './GroupJoin.css';

interface GroupInfo {
  id: string;
  name: string;
  owner_id: string;
}

const GroupJoin: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();

  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [groupInfo, setGroupInfo] = useState<GroupInfo | null>(null);
  const [alreadyMember, setAlreadyMember] = useState(false);
  const joinAttempted = useRef(false);

  // URLからトークンを取得（パスパラメータまたはクエリパラメータ）
  const inviteToken = token || searchParams.get('token') || '';

  useEffect(() => {
    // 認証状態の読み込み中は待機
    if (authLoading) return;

    // 未ログインの場合はログインページにリダイレクト
    if (!user) {
      // 招待トークンをsessionStorageに保存してログイン後にリダイレクト
      sessionStorage.setItem('pendingGroupInvite', inviteToken);
      navigate('/login', { state: { from: `/groups/join/${inviteToken}` } });
      return;
    }

    // すでに参加処理を開始していればスキップ
    if (joinAttempted.current) return;
    joinAttempted.current = true;

    // ログイン済みならsessionStorageはもう不要なので消す
    sessionStorage.removeItem('pendingGroupInvite');

    // トークンがない場合はエラー
    if (!inviteToken) {
      setError('招待リンクが無効です');
      setLoading(false);
      return;
    }

    // グループ情報を取得して参加処理
    checkAndJoinGroup();
  }, [user, authLoading, inviteToken]);

  const checkAndJoinGroup = async () => {
    try {
      setLoading(true);
      setError(null);

      // 招待トークンでグループに参加を試みる
      const response = await apiClient.post('/groups/join', {
        invite_token: inviteToken,
      });

      // 参加成功
      const joinedGroup = response.data;
      setGroupInfo({ id: joinedGroup.group_id, name: '', owner_id: '' });

      // グループ詳細を取得
      try {
        const groupResponse = await apiClient.get(`/groups/${joinedGroup.group_id}`);
        setGroupInfo(groupResponse.data);
      } catch {
        // グループ詳細の取得に失敗しても参加は成功しているのでOK
      }

      toast.success('グループに参加しました！');

      // 少し待ってからグループページにリダイレクト
      setTimeout(() => {
        navigate(`/groups/${joinedGroup.group_id}`);
      }, 1500);

    } catch (err: any) {
      console.error('Failed to join group:', err);

      // 既に参加している場合
      if (err.response?.status === 200 || err.response?.data?.group_id) {
        setAlreadyMember(true);
        const groupId = err.response?.data?.group_id;
        if (groupId) {
          try {
            const groupResponse = await apiClient.get(`/groups/${groupId}`);
            setGroupInfo(groupResponse.data);
          } catch {
            // ignore
          }
        }
      } else if (err.response?.status === 404) {
        setError('この招待リンクは無効です。リンクが正しいか確認してください。');
      } else {
        setError(err.response?.data?.detail || 'グループへの参加に失敗しました');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoToGroup = () => {
    if (groupInfo?.id) {
      navigate(`/groups/${groupInfo.id}`);
    } else {
      navigate('/groups');
    }
  };

  const handleGoToGroups = () => {
    navigate('/groups');
  };

  if (authLoading || loading) {
    return (
      <div className="group-join">
        <div className="join-card">
          <div className="join-loading">
            <span className="spinner" />
            <p>処理中...</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="group-join">
        <div className="join-card join-card--error">
          <div className="join-icon join-icon--error">
            <i className="bi bi-x-circle" />
          </div>
          <h2>参加できませんでした</h2>
          <p className="error-message">{error}</p>
          <div className="join-actions">
            <button type="button" className="btn primary" onClick={handleGoToGroups}>
              グループ一覧へ
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (alreadyMember) {
    return (
      <div className="group-join">
        <div className="join-card join-card--info">
          <div className="join-icon join-icon--info">
            <i className="bi bi-check-circle" />
          </div>
          <h2>既に参加しています</h2>
          <p>このグループには既に参加済みです。</p>
          {groupInfo?.name && <p className="group-name">{groupInfo.name}</p>}
          <div className="join-actions">
            <button type="button" className="btn primary" onClick={handleGoToGroup}>
              グループを開く
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="group-join">
      <div className="join-card join-card--success">
        <div className="join-icon join-icon--success">
          <i className="bi bi-check-circle" />
        </div>
        <h2>グループに参加しました！</h2>
        {groupInfo?.name && <p className="group-name">{groupInfo.name}</p>}
        <p>自動的にグループページに移動します...</p>
        <div className="join-actions">
          <button type="button" className="btn primary" onClick={handleGoToGroup}>
            今すぐ開く
          </button>
        </div>
      </div>
    </div>
  );
};

export default GroupJoin;
