import { useState, useEffect, type ChangeEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import apiClient from '../lib/apiClient';
// SGTrendChart removed — homepage simplified to avoid duplicated summary
import ClubSelector, { AVAILABLE_CLUBS } from '../components/ClubSelector';
import { EmailVerificationBanner } from '../components/EmailVerificationBanner';
import { getDisplayNameFromEmail } from '../utils/emailMasking';
import { toast } from 'react-hot-toast';
import { refreshHomeAppShellCaches } from '../lib/cacheBuster';
import { getMainGroupId, setMainGroupId, subscribeToMainGroupChange } from '../lib/groupSync';


interface Club {
  id: string;
  name: string;
  category: string;
}

interface Group {
  id: string;
  name: string;
  description?: string;
}

const ACTIVE_GROUP_STORAGE_KEY = 'sgTracker.activeGroupId';

export default function Home() {
  const { user } = useAuth();
  const navigate = useNavigate();
  // stats/recentRounds removed because summary card is removed from UI

  // Club management state
  const [userClubs, setUserClubs] = useState<Club[]>([]);
  const [showClubSelector, setShowClubSelector] = useState(false);

  // Group selection state
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(false);
  const [groupsError, setGroupsError] = useState<string | null>(null);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    const syncCaches = async () => {
      const result = await refreshHomeAppShellCaches();
      if (!isMounted) return;
      if (result === 'reload') {
        window.location.reload();
      }
    };
    syncCaches();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    // Only fetch ancillary user data (clubs/groups) — remove rounds/stats fetches
    if (user) {
      fetchUserClubs();
      fetchUserGroups();
    }
  }, [user]);

  const fetchUserClubs = async () => {
    try {
      const response = await apiClient.get('/users/me/clubs');
      const clubsData = response.data.clubs || [];

      // Convert club names to Club objects
      const clubs: Club[] = clubsData.map((clubName: string) => {
        // Find the club in AVAILABLE_CLUBS or create a generic one
        const availableClub = AVAILABLE_CLUBS.find(c => c.name === clubName);
        if (availableClub) {
          return availableClub;
        }
        // Fallback for custom clubs
        return {
          id: clubName,
          name: clubName,
          category: 'Others'
        };
      });

      setUserClubs(clubs);
    } catch (error) {
      console.warn('Failed to fetch user clubs:', error);
      // Set default clubs if fetch fails
      setUserClubs([]);
    }
  };

  const fetchUserGroups = async () => {
    setGroupsLoading(true);
    setGroupsError(null);
    try {
      const response = await apiClient.get('/groups');
      const groupList: Group[] = response.data || [];
      setGroups(groupList);
      setActiveGroupId((current) => {
        const stored = getMainGroupId();
        const preferredId = current || stored;
        if (preferredId && groupList.some((group) => group.id === preferredId)) {
          setMainGroupId(preferredId);
          return preferredId;
        }
        const fallback = groupList[0]?.id ?? null;
        setMainGroupId(fallback);
        return fallback;
      });
    } catch (error: any) {
      console.error('Failed to fetch groups:', error);
      if (error.code === 'ERR_NETWORK' || !error.response) {
        setGroupsError('サーバーに接続できませんでした。');
      } else if (error.response?.status >= 500) {
        setGroupsError('サーバーエラーが発生しました。');
      } else {
        setGroupsError('グループ情報の取得に失敗しました。');
      }
      setGroups([]);
    } finally {
      setGroupsLoading(false);
    }
  };

  useEffect(() => {
    const stored = getMainGroupId();
    if (stored) {
      setActiveGroupId(stored);
    }

    const unsubscribe = subscribeToMainGroupChange((groupId) => {
      setActiveGroupId(groupId);
    });
    return unsubscribe;
  }, []);

  const handleActiveGroupChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const nextGroupId = event.target.value || null;
    setActiveGroupId(nextGroupId);
    setMainGroupId(nextGroupId);
  };

  const handleNavigateToGroup = () => {
    if (activeGroupId) {
      navigate(`/groups/${activeGroupId}`);
    }
  };

  const activeGroup = groups.find((group) => group.id === activeGroupId) || null;

  const handleSaveClubs = async (clubs: Club[]) => {
    try {
      const clubNames = clubs.map(c => c.name);
      await apiClient.put('/users/me/clubs', { clubs: clubNames });
      setUserClubs(clubs);
      // Show success message or toast
      toast.success('クラブ設定を保存しました');
    } catch (error) {
      console.error('Failed to save clubs:', error);
      toast.error('クラブ設定の保存に失敗しました');
    }
  };

  const today = new Date().toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const isAdmin = user?.is_admin;

  return (
    <div className="home-shell">
      <EmailVerificationBanner />

      <section className="hero">
        <div className="hero-sections">
          <div className="hero-section">
            <h3 className="hero-section-title">ラウンド</h3>
            <div className="hero-actions">
              <Link to="/rounds/new" className="primary-btn">
                <i className="bi bi-flag-fill" aria-hidden="true"></i>
                <span>記録</span>
              </Link>
              <Link to="/rounds" className="primary-btn">
                <i className="bi bi-clock-history" aria-hidden="true"></i>
                <span>履歴</span>
              </Link>
              <Link to="/stats" className="primary-btn">
                <i className="bi bi-graph-up" aria-hidden="true"></i>
                <span>統計</span>
              </Link>
              <button
                className="primary-btn club-settings-btn"
                onClick={() => setShowClubSelector(true)}
              >
                <i className="bi bi-gear" aria-hidden="true"></i>
                <span>クラブ設定</span>
              </button>
            </div>
          </div>

          {/* 日誌セクション - VITE_JOURNAL_GROUP_NAME のグループメンバー限定 */}
          {!!import.meta.env.VITE_JOURNAL_GROUP_NAME && groups.some(g => g.name === import.meta.env.VITE_JOURNAL_GROUP_NAME) && (
            <div className="hero-section">
              <h3 className="hero-section-title">日誌</h3>
              <div className="hero-actions">
                <Link to="/journals/new" className="primary-btn">
                  <i className="bi bi-pencil-square" aria-hidden="true"></i>
                  <span>記入</span>
                </Link>
                <Link to="/journals" className="primary-btn">
                  <i className="bi bi-journal-text" aria-hidden="true"></i>
                  <span>履歴</span>
                </Link>
              </div>
            </div>
          )}

          <div className="hero-section">
            <h3 className="hero-section-title">トレーニング</h3>
            <div className="hero-actions">
              <Link to="/training" className="primary-btn">
                <i className="bi bi-activity" aria-hidden="true"></i>
                <span>記録</span>
              </Link>
              <Link to="/training/history" className="primary-btn">
                <i className="bi bi-journal-text" aria-hidden="true"></i>
                <span>履歴</span>
              </Link>
              <Link to="/training/stats" className="primary-btn">
                <i className="bi bi-bar-chart" aria-hidden="true"></i>
                <span>統計</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {isAdmin && (
        <section className="home-admin-callout" aria-label="管理者リンク">
          <div>
            <p className="home-admin-callout__eyebrow">管理者専用</p>
            <h3>運用管理とデータインポート</h3>
            <p className="home-admin-callout__description">
              ラウンドデータやユーザー管理は管理者画面だけで行えます。ここから迅速にアクセスしましょう。
            </p>
          </div>
          <Link
            to="/0879b553-2792-44e7-866f-b8ed1f0eab06/admin"
            className="primary-btn home-admin-callout__btn"
          >
            管理者トップへ
          </Link>
        </section>
      )}

      <section className="home-group-selector">
        <div className="home-group-selector__header">
          <div>
            <p className="home-group-selector__eyebrow">MAIN ORGANIZATION</p>
          </div>
          <button
            type="button"
            className="primary-btn home-group-selector__primary"
            onClick={handleNavigateToGroup}
            disabled={!activeGroupId}
          >
            <i className="bi bi-collection" aria-hidden="true"></i>
            <span>{activeGroup ? `${activeGroup.name} のトップへ` : '組織トップへ'}</span>
          </button>
        </div>
        {groupsLoading ? (
          <div className="home-group-selector__state">組織情報を読み込み中...</div>
        ) : groupsError ? (
          <div className="home-group-selector__state home-group-selector__error">
            <i className="bi bi-exclamation-triangle" aria-hidden="true"></i>
            <span>{groupsError}</span>
            <button type="button" className="ghost-btn" onClick={fetchUserGroups} style={{ marginTop: '0.5rem' }}>
              再試行
            </button>
          </div>
        ) : groups.length === 0 ? (
          <div className="home-group-selector__state">
            まだ参加中の組織がありません。<Link to="/groups">グループ一覧</Link>から組織を探しましょう。
          </div>
        ) : (
          <div className="home-group-selector__controls">
            <label className="home-group-selector__label" htmlFor="active-group-select">
              参加中の組織
            </label>
            <div className="home-group-selector__select-row">
              <select
                id="active-group-select"
                value={activeGroupId ?? ''}
                onChange={handleActiveGroupChange}
              >
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="ghost-btn home-group-selector__ghost"
                onClick={() => navigate('/groups')}
              >
                <i className="bi bi-people" aria-hidden="true"></i>
                <span>グループ一覧へ</span>
              </button>
            </div>
            {activeGroup?.description ? (
              <p className="home-group-selector__description">{activeGroup.description}</p>
            ) : (
              <p className="home-group-selector__description is-placeholder">
                この組織には説明が登録されていません。
              </p>
            )}
          </div>
        )}
      </section>

      {/* home-grid removed — duplicated summary section intentionally removed */}

      <section className="home-feedback">
        <Link to="/feedback" className="home-feedback-link">
          <i className="bi bi-chat-square-text"></i>
          <span>フィードバック（バグ報告・要望）</span>
          <i className="bi bi-chevron-right"></i>
        </Link>
      </section>



      <ClubSelector
        isOpen={showClubSelector}
        onClose={() => setShowClubSelector(false)}
        selectedClubs={userClubs}
        onSave={handleSaveClubs}
      />

      <style>{homeStyles}</style>
    </div>
  );
}

const homeStyles = `
.home-shell {
  display: grid;
  gap: 2.4rem;
  /* layout-shellのパディングを打ち消す */
  margin: 0 calc(-1 * clamp(1rem, 5vw, 1.4rem));
  margin-bottom: calc(-1 * clamp(2.2rem, 6vw, 3rem));
  /* 自分のパディングを適用 */
  padding: clamp(1rem, 3vw, 1.5rem);
  overflow-x: hidden;
  max-width: none;
  box-sizing: border-box;
}
.home-chart-section {
  background: white;
  border-radius: 1.3rem;
  padding: 1.8rem;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}
.home-chart-section h3 {
  margin: 0 0 1.5rem 0;
  font-size: 1.4rem;
  color: #0b1f33;
}
.home-chart-container {
  max-width: 900px;
  margin: 0 auto;
  overflow-x: auto;
}
.hero {
  display: grid;
  gap: 1.4rem;
}
.hero-text h2 {
  margin: 0;
  font-size: clamp(1.6rem, 2.6vw, 2.3rem);
}
.hero-text p {
  margin: 0.4rem 0 0;
  color: rgba(11, 31, 51, 0.7);
}
.hero-sections {
  display: grid;
  gap: 1.8rem;
}
.hero-section {
  display: grid;
  gap: 0.8rem;
}
.hero-section-title {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 600;
  color: rgba(11, 31, 51, 0.9);
}
.hero-section-helper {
  margin: 0;
  font-size: 0.85rem;
  color: rgba(11, 31, 51, 0.6);
}
.hero-actions {
  /* Use grid so we can control even/odd counts reliably across widths */
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  /* ensure rows have a reasonable minimum height and can stretch uniformly */
  grid-auto-rows: minmax(48px, auto);
  gap: 0.8rem;
}
.hero-actions > * {
  text-decoration: none;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1 1 auto;
  min-width: 0;
  max-width: 100%;
  padding: 0.68rem 1rem;
  font-size: 0.85rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  /* make buttons stretch to fill their grid cell so heights match */
  align-self: stretch;
  height: 100%;
  min-height: 48px;
}

/* Grid layout on wider screens: prefer 2 columns so even counts form -- / --
   For odd counts, make the first child span both columns so layout becomes
   - / -- (single top, two bottom) which is an acceptable arrangement. */
/* Ensure buttons fill their grid cell evenly */
.hero-actions > * {
  width: 100%;
  justify-content: center;
}

/* If the total number of children is odd, make the first child span both columns
   so the layout becomes:
     -
     --
   for odd counts, and
     --
     --
   for even counts. */
.hero-actions > :first-child:nth-last-child(odd) {
  grid-column: 1 / -1;
}

/* On very small screens reduce padding so two columns remain usable */
@media (max-width: 420px) {
  .hero-actions > * {
    padding: 0.5rem 0.6rem;
    font-size: 0.82rem;
  }
}
.hero-actions > * i,
.home-group-selector__primary i,
.home-group-selector__ghost i {
  font-size: 1rem;
  margin-right: 0.4rem;
}
.hero-actions > * span,
.home-group-selector__primary span,
.home-group-selector__ghost span {
  display: inline-flex;
  align-items: center;
}

/* Normalize primary button typography inside hero-actions so buttons look identical
   whether they are <a> or <button> elements. */
.hero-actions .primary-btn {
  font-size: 0.85rem;
  font-weight: 600;
  line-height: 1;
  padding: 0.68rem 1rem; /* ensure consistent padding */
  box-sizing: border-box;
}
.hero-actions .primary-btn span {
  font-size: inherit;
}
.home-group-selector {
  background: #ffffff;
  border-radius: 1.3rem;
  border: 1px solid rgba(15, 60, 141, 0.08);
  padding: 1.5rem;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
  display: grid;
  gap: 1rem;
}
.home-group-selector__header {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  justify-content: space-between;
  align-items: flex-start;
}
.home-group-selector__eyebrow {
  margin: 0;
  font-size: 0.75rem;
  letter-spacing: 0.25em;
  color: rgba(11, 31, 51, 0.5);
}
.home-group-selector__muted {
  margin: 0.3rem 0 0;
  color: rgba(11, 31, 51, 0.6);
  max-width: 520px;
}
.home-group-selector__primary {
  min-width: 190px;
  justify-content: center;
}
.home-group-selector__controls {
  display: grid;
  gap: 0.65rem;
}
.home-group-selector__label {
  font-size: 0.85rem;
  font-weight: 700;
  color: rgba(11, 31, 51, 0.65);
}
.home-group-selector__select-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.8rem;
  align-items: center;
}
.home-group-selector__select-row select {
  flex: 1 1 240px;
  min-width: 200px;
  border-radius: 0.9rem;
  border: 1px solid rgba(15, 60, 141, 0.15);
  padding: 0.65rem 1rem;
  font-size: 0.95rem;
  background: #f8fafc;
  color: #0b1f33;
}
.home-group-selector__ghost {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
}
.home-group-selector__description {
  margin: 0.2rem 0 0;
  font-size: 0.9rem;
  color: rgba(11, 31, 51, 0.7);
}
.home-group-selector__description.is-placeholder {
  font-style: italic;
  color: rgba(11, 31, 51, 0.5);
}
.home-group-selector__state {
  padding: 1rem;
  border-radius: 1rem;
  border: 1px dashed rgba(15, 60, 141, 0.2);
  background: rgba(226, 232, 240, 0.3);
  font-size: 0.9rem;
  color: rgba(11, 31, 51, 0.7);
}
.home-group-selector__state a {
  font-weight: 700;
  color: #1d4ed8;
}
@media (min-width: 375px) {
  .hero-actions > * {
    min-width: calc(50% - 0.4rem);
  }
}
@media (min-width: 640px) {
  .hero-actions > * {
    min-width: 200px;
    font-size: 0.95rem;
    padding: 0.68rem 1.6rem;
  }
}
.home-grid {
  display: grid;
  gap: 1.2rem;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
}
.home-card {
  background: linear-gradient(135deg, rgba(248, 251, 255, 0.95), rgba(232, 244, 255, 0.9));
  border-radius: 1.3rem;
  padding: 1.3rem;
  border: 1px solid rgba(61, 184, 255, 0.28);
  display: grid;
  gap: 0.75rem;
}
.home-card__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.home-card__actions > * {
  flex: 1 1 auto;
  min-width: 0;
  justify-content: center;
  font-size: 0.85rem;
  padding: 0.4rem 0.8rem;
}
@media (min-width: 375px) {
  .home-card__actions > * {
    flex: 1 1 150px;
    font-size: 0.9rem;
    padding: 0.5rem 1.2rem;
  }
}
.home-card--handicap {
  background: linear-gradient(135deg, rgba(236, 254, 255, 0.95), rgba(207, 250, 254, 0.88));
  border-color: rgba(14, 165, 233, 0.35);
}
.home-card h3 {
  margin: 0;
  font-size: 1.05rem;
  color: rgba(11, 31, 51, 0.8);
}
.home-card p {
  margin: 0;
  color: rgba(11, 31, 51, 0.72);
  line-height: 1.6;
  font-size: 0.95rem;
}
.home-card__number {
  font-size: 1.8rem;
  font-weight: 700;
  color: #1d3557;
  letter-spacing: 0.04em;
}
.home-card__meta {
  font-size: 0.9rem;
  color: rgba(11, 31, 51, 0.6);
  font-weight: 600;
}
.link-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-decoration: none;
  border-radius: 999px;
  padding: 0.4rem 1rem;
  font-weight: 600;
  font-size: 0.85rem;
  background: rgba(56, 189, 248, 0.15);
  color: #0b1f33;
  border: 1px solid rgba(56, 189, 248, 0.4);
  transition: all 0.2s ease;
  white-space: nowrap;
}
.link-btn:hover {
  background: rgba(56, 189, 248, 0.25);
  border-color: rgba(14, 165, 233, 0.6);
  transform: translateY(-1px);
}
@media (min-width: 375px) {
  .link-btn {
    padding: 0.5rem 1.2rem;
    font-size: 0.9rem;
  }
}
.home-support {
  background: #ffffff;
  border-radius: 1.3rem;
  border: 1px solid rgba(15, 60, 141, 0.08);
  padding: 1.5rem;
}
.home-support h3 {
  margin: 0 0 0.8rem;
  font-size: 1.1rem;
}
.home-support ul {
  margin: 0;
  padding-left: 1.1rem;
  color: rgba(11, 31, 51, 0.7);
  font-size: 0.95rem;
  display: grid;
  gap: 0.45rem;
}
.home-admin-callout {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 1.25rem;
  background: linear-gradient(135deg, rgba(15, 118, 135, 0.08), rgba(15, 118, 135, 0.18));
  border-radius: 1.2rem;
  padding: 1.5rem;
  border: 1px solid rgba(15, 118, 135, 0.3);
}
.home-admin-callout__eyebrow {
  margin: 0;
  font-size: 0.75rem;
  letter-spacing: 0.2em;
  color: rgba(15, 118, 135, 0.9);
}
.home-admin-callout__description {
  margin: 0.4rem 0 0;
  color: rgba(3, 30, 45, 0.7);
  max-width: 420px;
}
.home-admin-callout__btn {
  min-width: 190px;
  justify-content: center;
}
@media (max-width: 375px) {
  .home-shell {
    gap: 1.5rem;
  }
  .hero {
    gap: 1rem;
  }
  .hero-text h2 {
    font-size: 1.4rem;
  }
  .hero-sections {
    gap: 1.2rem;
  }
  .hero-actions {
    gap: 0.6rem;
  }
  .home-group-selector__header {
    flex-direction: column;
    align-items: stretch;
  }
  .home-group-selector__primary {
    width: 100%;
  }
  .home-grid {
    gap: 1rem;
    grid-template-columns: 1fr;
  }
  .home-card {
    padding: 1rem;
  }
  .home-chart-section,
  .home-support {
    padding: 1.2rem;
  }
}

.home-feedback {
  margin-top: 1rem;
  padding: 0 0.5rem;
}
.home-feedback-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1.2rem;
  background: white;
  border-radius: 1rem;
  text-decoration: none;
  color: #475569;
  font-size: 0.95rem;
  font-weight: 500;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
  transition: all 0.2s ease;
  border: 1px solid #e2e8f0;
}
.home-feedback-link:hover {
  background: #f8fafc;
  color: #0f3c8d;
  transform: translateY(-1px);
  box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);
}
.home-feedback-link i:first-child {
  font-size: 1.2rem;
  margin-right: 0.8rem;
  color: #64748b;
}
.home-feedback-link span {
  flex: 1;
}
.home-feedback-link i:last-child {
  font-size: 0.9rem;
  color: #94a3b8;
}

`;
