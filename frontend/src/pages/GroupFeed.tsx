import { useEffect, useState, type FC } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import apiClient from '../lib/apiClient';
import GroupRankings from './GroupRankings';
import GroupComparison from './GroupComparison';
import SharedContentDetail from '../components/SharedContentDetail';
import 'bootstrap-icons/font/bootstrap-icons.css';
import './GroupFeed.css';

// 型定義
interface GroupInfo {
  id: string;
  name: string;
  owner_id: string;
  invite_token: string;
  created_at: string;
}

interface Member {
  id: string;
  user_id: string;
  group_id: string;
  role: string;
  joined_at: string;
  display_name?: string;
  email?: string;
}

interface SharedContent {
  id: string;
  content_id: string;
  content_type: string;
  title: string;
  description: string;
  shared_at: string;
  comment_count: number;
  like_count: number;
  metadata?: {
    course_name?: string;
    total_strokes?: number;
    to_par?: number;
    [key: string]: any;
  };
}

type TabKey = 'members' | 'contents' | 'rankings' | 'comparison';

const tabs: { value: TabKey; label: string; description: string; icon: string }[] = [
  { value: 'members', label: 'メンバー', description: 'グループメンバー一覧', icon: 'bi-people' },
  { value: 'contents', label: '共有コンテンツ', description: '共有されたラウンドやノート', icon: 'bi-share' },
  { value: 'rankings', label: 'ランキング', description: 'スコアや指標で比較', icon: 'bi-trophy' },
  { value: 'comparison', label: '比較', description: 'SGや活動量を並べて確認', icon: 'bi-bar-chart' },
];

const GroupFeed: FC = () => {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();

  const [group, setGroup] = useState<GroupInfo | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [sharedContents, setSharedContents] = useState<SharedContent[]>([]);
  const [activeTab, setActiveTab] = useState<TabKey>('members');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedContentId, setSelectedContentId] = useState<string | null>(null);

  useEffect(() => {
    const fetchGroupInfo = async () => {
      if (!groupId) return;

      try {
        const response = await apiClient.get(`/groups/${groupId}`);
        setGroup(response.data);
      } catch (err: any) {
        console.error('Failed to fetch group info:', err);
        setError('グループ情報の取得に失敗しました');
      }
    };

    fetchGroupInfo();
  }, [groupId]);

  // メンバー一覧を取得
  useEffect(() => {
    const fetchMembers = async () => {
      if (!groupId) return;

      try {
        setLoading(true);
        setError(null);
        const response = await apiClient.get(`/groups/${groupId}/members`);
        setMembers(response.data);
      } catch (err: any) {
        console.error('Failed to fetch members:', err);
        setError('メンバー情報の取得に失敗しました');
      } finally {
        setLoading(false);
      }
    };

    if (activeTab === 'members') {
      fetchMembers();
    }
  }, [groupId, activeTab]);

  const fetchSharedContents = async () => {
    if (!groupId) return;

    try {
      setLoading(true);
      setError(null);
      const response = await apiClient.get(`/groups/${groupId}/shared-content`, {
        params: { limit: 20 },
      });
      setSharedContents(response.data);
    } catch (err: any) {
      console.error('Failed to fetch shared contents:', err);
      setError('共有コンテンツの取得に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'contents') {
      fetchSharedContents();
    }
  }, [groupId, activeTab]);

  const getContentTypeIcon = (type: string) => {
    switch (type) {
      case 'round':
        return <i className="bi bi-flag" aria-hidden="true" />;
      case 'journal':
        return <i className="bi bi-journal" aria-hidden="true" />;
      case 'sg_stats':
        return <i className="bi bi-graph-up" aria-hidden="true" />;
      case 'training':
        return <i className="bi bi-stopwatch" aria-hidden="true" />;
      default:
        return <i className="bi bi-file-text" aria-hidden="true" />;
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

    return date.toLocaleDateString('ja-JP', {
      month: 'long',
      day: 'numeric',
    });
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('ja-JP', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  };

  const renderMembers = () => {
    if (members.length === 0) {
      return (
        <div className="state-card state-card--subtle">
          まだメンバーがいません
        </div>
      );
    }

    return (
      <div className="members-list-panel">
        <div className="members-count">
          <span className="members-count__number">{members.length}</span>
          <span className="members-count__label">名のメンバー</span>
        </div>
        <div className="members-list">
          {members.map((member) => {
            const isOwner = group?.owner_id === member.user_id;
            return (
              <button
                key={member.id}
                type="button"
                className="member-card"
                onClick={() => navigate(`/groups/${groupId}/members/${member.user_id}`)}
              >
                <div className="member-card__avatar">
                  <i className="bi bi-person-fill" aria-hidden="true" />
                </div>
                <div className="member-card__info">
                  <div className="member-card__name">
                    {member.display_name || 'Unknown User'}
                    {isOwner && <span className="badge badge--owner">オーナー</span>}
                    {member.role === 'admin' && !isOwner && <span className="badge badge--admin">管理者</span>}
                  </div>
                  <div className="member-card__meta">
                    <span>{formatDate(member.joined_at)} 参加</span>
                  </div>
                </div>
                <i className="bi bi-chevron-right member-card__arrow" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const renderSharedContents = () => {
    if (sharedContents.length === 0) {
      return (
        <div className="state-card state-card--subtle">
          まだ共有コンテンツがありません
        </div>
      );
    }

    return (
      <div className="content-list">
        {sharedContents.map((content) => (
          <button
            key={content.id}
            type="button"
            className="content-card"
            onClick={() => setSelectedContentId(content.id)}
          >
            <div className="content-card__header">
              <span className="content-icon">{getContentTypeIcon(content.content_type)}</span>
              <div className="content-info">
                <h3>{content.title}</h3>
                <p>{content.description}</p>
              </div>
            </div>
            <div className="content-card__footer">
              <span className="content-time">{formatDateTime(content.shared_at)}</span>
              <div className="content-actions">
                <span><i className="bi bi-chat" aria-hidden="true" /> {content.comment_count}</span>
                <span><i className="bi bi-heart" aria-hidden="true" /> {content.like_count}</span>
              </div>
            </div>
            {content.content_type === 'round' && content.metadata && (
              <div className="round-meta">
                {content.metadata.course_name && <span>{content.metadata.course_name}</span>}
                {typeof content.metadata.total_strokes === 'number' && (
                  <span>{content.metadata.total_strokes}打</span>
                )}
                {typeof content.metadata.to_par === 'number' && (
                  <span>
                    {content.metadata.to_par > 0 ? '+' : ''}
                    {content.metadata.to_par}
                  </span>
                )}
              </div>
            )}
          </button>
        ))}
      </div>
    );
  };

  const renderPanel = () => {
    if (error) {
      return (
        <div className="state-card state-card--error">
          <p>{error}</p>
          <div className="state-card__actions">
            <button type="button" className="btn ghost" onClick={() => navigate('/groups')}>
              グループ一覧へ戻る
            </button>
          </div>
        </div>
      );
    }

    if (loading) {
      return (
        <div className="state-card state-card--loading">
          <span className="spinner" aria-hidden="true" />
          <p>読み込み中...</p>
        </div>
      );
    }

    if (activeTab === 'members') {
      return renderMembers();
    }

    if (activeTab === 'contents') {
      return renderSharedContents();
    }

    if (activeTab === 'rankings') {
      return (
        <div className="embed-panel">
          <GroupRankings variant="embedded" />
        </div>
      );
    }

    return (
      <div className="embed-panel">
        <GroupComparison variant="embedded" />
      </div>
    );
  };

  return (
    <div className="group-feed">
      <header className="feed-hero">
        <button type="button" className="pill-button" onClick={() => navigate('/groups')}>
          <i className="bi bi-arrow-left-short" aria-hidden="true" />
          <span>グループ一覧</span>
        </button>
        <div className="feed-hero__text">
          <p className="eyebrow">GROUP</p>
          <h1>{group?.name ?? 'グループ'}</h1>
          <p className="muted">
            {group
              ? 'メンバーやコンテンツを確認できます。'
              : 'グループ情報を読み込んでいます。'}
          </p>
        </div>
      </header>

      {/* グループ用クイックアクション */}
      <div className="group-quick-actions">
        <button
          type="button"
          className="group-action-btn"
          onClick={() => navigate(`/groups/${groupId}/members`)}
        >
          <i className="bi bi-people" aria-hidden="true" />
          <span>メンバー</span>
        </button>
        <button
          type="button"
          className="group-action-btn"
          onClick={() => navigate(`/groups/${groupId}/rounds`)}
        >
          <i className="bi bi-flag" aria-hidden="true" />
          <span>ラウンド</span>
        </button>
        <button
          type="button"
          className="group-action-btn"
          onClick={() => navigate(`/groups/${groupId}/my`)}
        >
          <i className="bi bi-person-badge" aria-hidden="true" />
          <span>マイページ</span>
        </button>
        <button
          type="button"
          className="group-action-btn"
          onClick={() => navigate(`/groups/${groupId}/settings`)}
        >
          <i className="bi bi-gear" aria-hidden="true" />
          <span>設定</span>
        </button>
      </div>

      <div className="feed-tabs" role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.value}
            className={`feed-tab ${activeTab === tab.value ? 'is-active' : ''}`}
            onClick={() => setActiveTab(tab.value)}
          >
            <div className="feed-tab__label">
              <i className={`bi ${tab.icon}`} aria-hidden="true" />
              <span>{tab.label}</span>
            </div>
            <p className="feed-tab__desc">{tab.description}</p>
          </button>
        ))}
      </div>

      <section className="feed-panel">{renderPanel()}</section>

      {selectedContentId && groupId && (
        <SharedContentDetail
          groupId={groupId}
          contentId={selectedContentId}
          onClose={() => {
            setSelectedContentId(null);
            if (activeTab === 'contents') {
              fetchSharedContents();
            }
          }}
        />
      )}
    </div>
  );
};

export default GroupFeed;
