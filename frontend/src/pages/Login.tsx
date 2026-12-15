import { useEffect, useState } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (options: any) => void;
          renderButton: (element: HTMLElement, options: any) => void;
        };
      };
    };
  }
}

export default function Login() {
  const { user, signInWithGoogle, signInWithEmail, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [googleButtonReady, setGoogleButtonReady] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      console.log('[Login] User object:', user);
      console.log('[Login] is_temporary_account:', user.is_temporary_account);
      console.log('[Login] requires_password_change:', user.requires_password_change);
      // 仮アカウントまたはパスワード変更が必要な場合は、アカウント設定ページにリダイレクト
      if (user.is_temporary_account || user.requires_password_change) {
        console.log('[Login] Redirecting to /complete-account-setup');
        navigate('/complete-account-setup', { replace: true });
      } else {
        // リダイレクト先がある場合はそこへ
        // 1. location.state.from (直接のリダイレクト)
        // 2. sessionStorage (招待リンク経由でサインアップ画面などを経由した場合)
        let from = (location.state as any)?.from;

        if (!from) {
          const pendingInvite = sessionStorage.getItem('pendingGroupInvite');
          if (pendingInvite) {
            from = `/groups/join/${pendingInvite}`;
            // 使用後は削除しない（GroupJoin側で処理完了後に削除するか、あるいは残しておいても害はないが、
            // GroupJoinで処理成功したら削除するのがベスト。ここでは削除しないでおく）
          }
        }

        from = from || '/';
        console.log('[Login] Redirecting to', from);
        navigate(from, { replace: true });
      }
    }
  }, [user, loading, navigate, location]);

  // Google Identity Services (GIS) の初期化ロジックを削除し、
  // 常にFirebaseのsignInWithPopupを使用するカスタムボタンを表示するように変更
  // これにより、GISボタンのコールバックからのポップアップブロック問題を回避
  useEffect(() => {
    // 以前のGIS初期化コードは削除
    setGoogleButtonReady(false);
  }, []);

  // const handleGoogleResponse = async (_response: any) => {
  //   try {
  //     setError('');
  //     await signInWithGoogle();
  //   } catch (err) {
  //     setError(err instanceof Error ? err.message : 'Googleサインインに失敗しました');
  //   }
  // };

  const handleGoogleSignIn = async () => {
    try {
      setError('');
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Googleサインインに失敗しました');
    }
  };

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setError('');
      await signInWithEmail(email, password);
    } catch (error: any) {
      console.error('Email login failed:', error);
      if (error.code === 'auth/invalid-credential' || error.code === 'auth/user-not-found') {
        setError('メールアドレスまたはパスワードが正しくありません');
      } else if (error.code === 'auth/invalid-email') {
        setError('無効なメールアドレスです');
      } else {
        setError('ログインに失敗しました');
      }
    }
  };

  useEffect(() => {
    document.body.classList.add('auth-page');
    return () => {
      document.body.classList.remove('auth-page');
    };
  }, []);

  return (
    <section className="auth-card" style={authCardStyle}>
      <header>
        <h2>ログイン</h2>
        <p>SG Tracker へようこそ</p>
      </header>

      {error && (
        <div style={{
          padding: '0.75rem',
          background: 'rgba(239, 68, 68, 0.1)',
          border: '1px solid rgba(239, 68, 68, 0.3)',
          borderRadius: '0.5rem',
          color: '#dc2626',
          fontSize: '0.9rem'
        }}>
          {error}
        </div>
      )}

      <form onSubmit={handleEmailSignIn} style={{ display: 'grid', gap: '1rem' }}>
        <div style={{ display: 'grid', gap: '0.5rem' }}>
          <label style={{ fontSize: '0.9rem', fontWeight: '500' }}>メールアドレス</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="test@example.com"
            required
            style={{
              padding: '0.75rem',
              border: '1px solid rgba(148, 163, 184, 0.3)',
              borderRadius: '0.5rem',
              fontSize: '1rem'
            }}
          />
        </div>

        <div style={{ display: 'grid', gap: '0.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <label style={{ fontSize: '0.9rem', fontWeight: '500' }}>パスワード</label>
            <Link
              to="/reset-password"
              style={{
                fontSize: '0.8rem',
                color: '#3b82f6',
                textDecoration: 'none',
                transition: 'color 0.2s'
              }}
              onMouseEnter={(e) => e.currentTarget.style.color = '#2563eb'}
              onMouseLeave={(e) => e.currentTarget.style.color = '#3b82f6'}
            >
              パスワードをお忘れですか?
            </Link>
          </div>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required
            style={{
              padding: '0.75rem',
              border: '1px solid rgba(148, 163, 184, 0.3)',
              borderRadius: '0.5rem',
              fontSize: '1rem'
            }}
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="primary-btn"
          style={{ width: '100%', marginTop: '0.5rem' }}
        >
          {loading ? 'ログイン中...' : 'メールでログイン'}
        </button>
      </form>

      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', margin: '0.5rem 0' }}>
        <div style={{ flex: 1, height: '1px', background: 'rgba(148, 163, 184, 0.3)' }} />
        <span style={{ fontSize: '0.85rem', color: 'rgba(11, 31, 51, 0.6)' }}>または</span>
        <div style={{ flex: 1, height: '1px', background: 'rgba(148, 163, 184, 0.3)' }} />
      </div>

      {/* Google Sign-In Button: GIS or Fallback */}
      <div id="google-signin-button" style={{ display: 'flex', justifyContent: 'center' }} />
      {!googleButtonReady && (
        <button
          onClick={handleGoogleSignIn}
          disabled={loading}
          type="button"
          style={{
            width: '100%',
            padding: '0.75rem 1rem',
            background: '#fff',
            border: '1px solid rgba(148, 163, 184, 0.4)',
            borderRadius: '0.5rem',
            fontSize: '0.95rem',
            fontWeight: '500',
            color: '#3c4043',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.75rem',
            transition: 'all 0.2s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = '#f8fafc';
            e.currentTarget.style.borderColor = '#94a3b8';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = '#fff';
            e.currentTarget.style.borderColor = 'rgba(148, 163, 184, 0.4)';
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
          </svg>
          {loading ? 'ログイン中...' : 'Googleでログイン'}
        </button>
      )}

      {/* 複数のGoogleアカウントがある場合の説明 */}
      {googleButtonReady && (
        <p style={{
          fontSize: '0.75rem',
          color: 'rgba(11, 31, 51, 0.6)',
          textAlign: 'center',
          marginTop: '0.25rem'
        }}>
          ※ 複数のアカウントがある場合は、Googleボタンをクリック後にアカウントを選択できます
        </p>
      )}

      <footer style={authHelpStyle}>
        <p style={{ fontSize: '0.9rem', textAlign: 'center', marginTop: '1rem' }}>
          アカウントがないですか？{' '}
          <Link
            to="/signup"
            style={{
              color: '#3b82f6',
              textDecoration: 'none',
              fontWeight: '500',
              transition: 'color 0.2s'
            }}
            onMouseEnter={(e) => e.currentTarget.style.color = '#2563eb'}
            onMouseLeave={(e) => e.currentTarget.style.color = '#3b82f6'}
          >
            サインアップ
          </Link>
        </p>
      </footer>
    </section>
  );
}

const authCardStyle: React.CSSProperties = {
  width: 'min(100%, 375px)',
  margin: '0 auto',
  background: 'rgba(255, 255, 255, 0.9)',
  borderRadius: '1.2rem',
  padding: 'clamp(1.35rem, 6vw, 2rem)',
  border: '1px solid rgba(148, 163, 184, 0.2)',
  display: 'grid',
  gap: 'clamp(1rem, 4vw, 1.2rem)',
};

const authHelpStyle: React.CSSProperties = {
  fontSize: '0.9rem',
  color: 'rgba(11, 31, 51, 0.7)',
};
