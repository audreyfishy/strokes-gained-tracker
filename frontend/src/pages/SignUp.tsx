import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { AUTH_EMAIL_SENDER } from '../lib/site';

export default function SignUp() {
  const { user, signInWithGoogle, signUpWithEmail, loading } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    if (!loading && user) {
      // 招待リンク経由の場合はそこへリダイレクト
      const pendingInvite = sessionStorage.getItem('pendingGroupInvite');
      if (pendingInvite) {
        navigate(`/groups/join/${pendingInvite}`, { replace: true });
      } else {
        navigate('/', { replace: true });
      }
    }
  }, [user, loading, navigate]);

  const handleGoogleSignUp = async () => {
    try {
      setError('');
      await signInWithGoogle();
    } catch (error) {
      console.error('Sign up failed:', error);
      setError('Googleサインアップに失敗しました');
    }
  };

  const handleEmailSignUp = async (e: React.FormEvent) => {
    e.preventDefault();

    // 名前の検証
    if (name.trim().length === 0) {
      setError('名前を入力してください');
      return;
    }

    // パスワードの検証
    if (password.length < 6) {
      setError('パスワードは6文字以上である必要があります');
      return;
    }

    if (password !== confirmPassword) {
      setError('パスワードが一致しません');
      return;
    }

    try {
      setError('');
      setSuccessMessage('');
      await signUpWithEmail(email, password, name);
      setSuccessMessage('アカウントが作成されました!確認メールを送信しましたので、メールをご確認ください。');
    } catch (error: any) {
      console.error('Email sign up failed:', error);
      if (error.code === 'auth/email-already-in-use') {
        setError('このメールアドレスは既に使用されています');
      } else if (error.code === 'auth/invalid-email') {
        setError('無効なメールアドレスです');
      } else if (error.code === 'auth/weak-password') {
        setError('パスワードが弱すぎます。6文字以上で設定してください');
      } else {
        setError('サインアップに失敗しました');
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
        <h2>サインアップ</h2>
        <p>SG Tracker へようこそ</p>
      </header>

      {successMessage && (
        <div style={{
          padding: '0.75rem',
          background: 'rgba(16, 185, 129, 0.1)',
          border: '1px solid rgba(16, 185, 129, 0.3)',
          borderRadius: '0.5rem',
          color: '#059669',
          fontSize: '0.9rem'
        }}>
          <p style={{ marginBottom: '0.5rem' }}>{successMessage}</p>
          <div style={{
            fontSize: '0.8rem',
            color: '#047857',
            background: 'rgba(16, 185, 129, 0.1)',
            padding: '0.5rem',
            borderRadius: '0.25rem',
            marginTop: '0.5rem'
          }}>
            <p style={{ marginBottom: '0.25rem' }}>
              📧 送信元: <strong>{AUTH_EMAIL_SENDER}</strong>
            </p>
            <p style={{ margin: 0 }}>
              ⚠️ メールが届かない場合は<strong>迷惑メールフォルダ</strong>もご確認ください
            </p>
          </div>
        </div>
      )}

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

      <form onSubmit={handleEmailSignUp} style={{ display: 'grid', gap: '1rem' }}>
        <div style={{ display: 'grid', gap: '0.5rem' }}>
          <label style={{ fontSize: '0.9rem', fontWeight: '500' }}>名前</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="山田 太郎"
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
          <label style={{ fontSize: '0.9rem', fontWeight: '500' }}>パスワード</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required
            minLength={6}
            style={{
              padding: '0.75rem',
              border: '1px solid rgba(148, 163, 184, 0.3)',
              borderRadius: '0.5rem',
              fontSize: '1rem'
            }}
          />
          <span style={{ fontSize: '0.75rem', color: 'rgba(11, 31, 51, 0.6)' }}>
            6文字以上で設定してください
          </span>
        </div>

        <div style={{ display: 'grid', gap: '0.5rem' }}>
          <label style={{ fontSize: '0.9rem', fontWeight: '500' }}>パスワード(確認)</label>
          <input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="••••••••"
            required
            minLength={6}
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
          {loading ? 'サインアップ中...' : 'メールでサインアップ'}
        </button>
      </form>

      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', margin: '0.5rem 0' }}>
        <div style={{ flex: 1, height: '1px', background: 'rgba(148, 163, 184, 0.3)' }} />
        <span style={{ fontSize: '0.85rem', color: 'rgba(11, 31, 51, 0.6)' }}>または</span>
        <div style={{ flex: 1, height: '1px', background: 'rgba(148, 163, 184, 0.3)' }} />
      </div>

      <button
        onClick={handleGoogleSignUp}
        disabled={loading}
        className="ghost-btn"
        style={{ width: '100%' }}
      >
        {loading ? 'サインアップ中...' : 'Googleでサインアップ'}
      </button>

      <footer style={authHelpStyle}>
        <p style={{ fontSize: '0.9rem', textAlign: 'center', marginTop: '1rem' }}>
          既にアカウントをお持ちですか？{' '}
          <Link
            to="/login"
            style={{
              color: '#3b82f6',
              textDecoration: 'none',
              fontWeight: '500',
              transition: 'color 0.2s'
            }}
            onMouseEnter={(e) => e.currentTarget.style.color = '#2563eb'}
            onMouseLeave={(e) => e.currentTarget.style.color = '#3b82f6'}
          >
            ログイン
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
