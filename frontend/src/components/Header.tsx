import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { getVersionLabel, isOlderVersion, performHardReload, saveCurrentVersion } from '../version';
import versionData from '../version.json';
import apiClient from '../lib/apiClient';
import { getMainGroupId, subscribeToMainGroupChange } from '../lib/groupSync';
import { maskEmail } from '../utils/emailMasking';
import 'bootstrap-icons/font/bootstrap-icons.css';
import styles from './Header.module.css';

interface Group {
  id: string;
  name: string;
}

// ヘッダーを非表示にするパス
const HIDE_HEADER_PATHS = ['/login', '/signup', '/reset-password', '/complete-account-setup'];

export function Header() {
  const { user, logout, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [showVersionModal, setShowVersionModal] = useState(false);
  const [hasUpdate, setHasUpdate] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [myGroups, setMyGroups] = useState<Group[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(getMainGroupId());

  // バージョンチェック
  useEffect(() => {
    if (isOlderVersion()) {
      setHasUpdate(true);
    } else {
      saveCurrentVersion();
    }
  }, []);

  // ユーザーのグループを取得
  useEffect(() => {
    if (user) {
      apiClient.get('/groups')
        .then((response) => {
          setMyGroups(response.data || []);
        })
        .catch((err) => {
          console.error('Failed to fetch groups:', err);
          setMyGroups([]);
        });
    }
  }, [user]);

  // グループ同期イベントの購読
  useEffect(() => {
    const unsubscribe = subscribeToMainGroupChange((groupId) => {
      setActiveGroupId(groupId);
    });
    return unsubscribe;
  }, []);

  const activeGroup = myGroups.find(g => g.id === activeGroupId) || myGroups[0] || null;

  // 認証関連ページではヘッダーを非表示
  if (HIDE_HEADER_PATHS.includes(location.pathname)) {
    return null;
  }

  const handleNavigation = (path: string) => {
    navigate(path);
    setMenuOpen(false);
  };

  const handleLogout = () => {
    logout();
    setMenuOpen(false);
  };

  const handleVersionBadgeClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setShowVersionModal(true);
  };

  const handleConfirmUpdate = async () => {
    try {
      setIsUpdating(true);
      await performHardReload();
    } catch {
      setIsUpdating(false);
    }
  };

  return (
    <>
      <header className={styles.siteHeader}>
        <div className={styles.headerContainer}>
          <div className={styles.brandArea}>
            <Link to="/" className={styles.brand} onClick={() => setMenuOpen(false)}>
              <div className={styles.brandMark}></div>
              <span className={styles.brandTitle}>SG Tracker</span>
            </Link>
            {user && (
              <button
                className={`${styles.versionBadge} ${hasUpdate ? styles.hasUpdate : ''}`}
                onClick={handleVersionBadgeClick}
                aria-label="バージョン情報"
              >
                {getVersionLabel()}
                {hasUpdate && <span className={styles.updateDot}></span>}
              </button>
            )}
          </div>

          {/* ログイン状態の確認中は何も表示しない（一瞬のちらつき防止） */}
          {loading ? null : user ? (
            /* Hamburger Button - Only for logged in users */
            <button
              className={`${styles.hamburger} ${menuOpen ? styles.active : ''}`}
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label="メニュー"
            >
              <span></span>
              <span></span>
              <span></span>
            </button>
          ) : (
            /* Auth Buttons - For non-logged in users */
            <div className={styles.authActions}>
              <Link to="/login" className={styles.loginLink}>
                ログイン
              </Link>
              <Link to="/signup" className={styles.signupButton}>
                新規登録
              </Link>
            </div>
          )}
        </div>

        {/* Mobile Menu */}
        <nav className={`${styles.mobileMenu} ${menuOpen ? styles.open : ''}`}>
          <div className={styles.mobileMenuContent}>
            {user && (
              <div className={styles.menuUserInfo}>
                <div className={styles.userAvatar}>
                  <i className="bi bi-person-fill"></i>
                </div>
                <div className={styles.userDetails}>
                  <span className={styles.userName}>{user.display_name || 'ユーザー'}</span>
                  <span className={styles.userEmail}>{maskEmail(user.email)}</span>
                </div>
              </div>
            )}

            <div className={styles.menuSection}>
              <h3 className={styles.menuSectionTitle}>ゴルフ</h3>
              <button onClick={() => handleNavigation('/rounds/new')} className={styles.menuItem}>
                <i className="bi bi-plus-circle"></i>
                <span>記録</span>
              </button>
              <button onClick={() => handleNavigation('/rounds')} className={styles.menuItem}>
                <i className="bi bi-clock-history"></i>
                <span>履歴</span>
              </button>
              <button onClick={() => handleNavigation('/stats')} className={styles.menuItem}>
                <i className="bi bi-graph-up"></i>
                <span>統計</span>
              </button>
            </div>

            {/* 日誌セクション - VITE_JOURNAL_GROUP_NAME のグループメンバー限定 */}
            {!!import.meta.env.VITE_JOURNAL_GROUP_NAME && myGroups.some(g => g.name === import.meta.env.VITE_JOURNAL_GROUP_NAME) && (
              <div className={styles.menuSection}>
                <h3 className={styles.menuSectionTitle}>日誌</h3>
                <button onClick={() => handleNavigation('/journals/new')} className={styles.menuItem}>
                  <i className="bi bi-pencil-square"></i>
                  <span>記入</span>
                </button>
                <button onClick={() => handleNavigation('/journals')} className={styles.menuItem}>
                  <i className="bi bi-journal-text"></i>
                  <span>履歴</span>
                </button>
              </div>
            )}

            <div className={styles.menuSection}>
              <h3 className={styles.menuSectionTitle}>トレーニング</h3>
              <button onClick={() => handleNavigation('/training')} className={styles.menuItem}>
                <i className="bi bi-plus-circle"></i>
                <span>記録</span>
              </button>
              <button onClick={() => handleNavigation('/training/history')} className={styles.menuItem}>
                <i className="bi bi-clock-history"></i>
                <span>履歴</span>
              </button>
              <button onClick={() => handleNavigation('/training/stats')} className={styles.menuItem}>
                <i className="bi bi-bar-chart"></i>
                <span>統計</span>
              </button>
            </div>

            {user && (
              <div className={styles.menuSection}>
                <h3 className={styles.menuSectionTitle}>グループ</h3>
                {activeGroup && (
                  <button onClick={() => handleNavigation(`/groups/${activeGroup.id}`)} className={styles.menuItem}>
                    <i className="bi bi-house-door"></i>
                    <span>{activeGroup.name}</span>
                  </button>
                )}
                <button onClick={() => handleNavigation('/groups')} className={styles.menuItem}>
                  <i className="bi bi-people"></i>
                  <span>グループ一覧</span>
                </button>
              </div>
            )}

            {user && (
              <div className={styles.menuSection}>
                <h3 className={styles.menuSectionTitle}>アカウント</h3>
                <button onClick={() => handleNavigation('/account/security')} className={styles.menuItem}>
                  <i className="bi bi-shield-lock"></i>
                  <span>アカウント設定</span>
                </button>
                <button onClick={handleLogout} className={`${styles.menuItem} ${styles.logout}`}>
                  <i className="bi bi-box-arrow-right"></i>
                  <span>ログアウト</span>
                </button>
              </div>
            )}

            <div className={styles.menuSection}>
              <button onClick={() => handleNavigation('/feedback')} className={styles.menuItem}>
                <i className="bi bi-chat-square-text"></i>
                <span>フィードバック</span>
              </button>
            </div>

            {/* 管理者専用メニュー */}
            {user?.is_admin && (
              <div className={styles.menuSection}>
                <h3 className={`${styles.menuSectionTitle} ${styles.adminSectionTitle}`}>管理者</h3>
                <button onClick={() => handleNavigation('/0879b553-2792-44e7-866f-b8ed1f0eab06/admin')} className={`${styles.menuItem} ${styles.adminMenuItem}`}>
                  <i className="bi bi-gear-wide-connected"></i>
                  <span>管理画面</span>
                </button>
                <button onClick={() => handleNavigation('/0879b553-2792-44e7-866f-b8ed1f0eab06/admin/import')} className={`${styles.menuItem} ${styles.adminMenuItem}`}>
                  <i className="bi bi-file-earmark-arrow-up"></i>
                  <span>Excelインポート</span>
                </button>
                <button onClick={() => handleNavigation('/0879b553-2792-44e7-866f-b8ed1f0eab06/admin/users')} className={`${styles.menuItem} ${styles.adminMenuItem}`}>
                  <i className="bi bi-person-lines-fill"></i>
                  <span>ユーザー管理</span>
                </button>
              </div>
            )}

            {!user && (
              <div className={styles.menuSection}>
                <button onClick={() => handleNavigation('/login')} className={styles.menuItem}>
                  <i className="bi bi-box-arrow-in-right"></i>
                  <span>ログイン</span>
                </button>
              </div>
            )}

            {/* バージョン情報 */}
            <div className={styles.menuFooter}>
              <span className={styles.versionInfo}>
                Version {versionData.version}
              </span>
              <span className={styles.versionDate}>
                更新: {new Date(versionData.lastUpdated).toLocaleDateString('ja-JP', {
                  year: 'numeric',
                  month: 'numeric',
                  day: 'numeric'
                })}
              </span>
            </div>
          </div>
        </nav>

        {/* Overlay */}
        {menuOpen && (
          <div className={styles.menuOverlay} onClick={() => setMenuOpen(false)}></div>
        )}
      </header>

      {/* 更新モーダル */}
      {showVersionModal && (
        <div className={styles.modalOverlay}>
          <div className={styles.modal}>
            <div className={styles.modalIcon}>
              <i className="bi bi-info-circle"></i>
            </div>
            <h2 className={styles.modalTitle}>SG Tracker Beta</h2>
            <div className={styles.modalVersion}>
              Version {versionData.version}
              <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.5rem', fontWeight: 'normal' }}>
                デプロイ日時: {new Date(versionData.lastUpdated).toLocaleString('ja-JP')}
              </div>
            </div>
            <div className={styles.modalDescription}>
              <p>
                新機能の追加や改善依頼は
                <Link
                  to="/feedback"
                  onClick={() => setShowVersionModal(false)}
                  style={{ color: '#0284c7', textDecoration: 'underline', margin: '0 4px' }}
                >
                  こちら
                </Link>
                より受け付けております。
              </p>
              {hasUpdate ? (
                <div className={styles.updateNotice}>
                  <i className="bi bi-exclamation-circle"></i>
                  <span>新しいバージョンが利用可能です</span>
                </div>
              ) : (
                <div className={styles.upToDateNotice}>
                  <i className="bi bi-check-circle"></i>
                  <span>最新バージョンです</span>
                </div>
              )}
              <p className={styles.updateHint}>
                画面が正しく表示されない場合や<br />
                動作がおかしい場合は更新してください。
              </p>
              <div className={styles.updateWarning}>
                <i className="bi bi-exclamation-triangle"></i>
                <span>
                  更新すると、ローカルに一時保存しているショットデータなど<br />
                  未保存のデータが消失する可能性があります。
                </span>
              </div>
            </div>
            <div className={styles.modalActions}>
              <button
                className={styles.modalCancelButton}
                onClick={() => {
                  setShowVersionModal(false);
                  setIsUpdating(false);
                }}
              >
                閉じる
              </button>
              <button
                className={styles.modalConfirmButton}
                onClick={handleConfirmUpdate}
                disabled={isUpdating}
              >
                {isUpdating ? (
                  <>
                    <i className="bi bi-arrow-repeat spin"></i>
                    更新中...
                  </>
                ) : (
                  <>
                    <i className="bi bi-arrow-clockwise"></i>
                    アプリ更新
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}