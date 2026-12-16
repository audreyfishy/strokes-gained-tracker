import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { AUTH_EMAIL_SENDER } from '../lib/site';

export default function ResetPassword() {
  const { user, resetPassword, loading } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      navigate('/', { replace: true });
    }
  }, [user, loading, navigate]);

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      setError('');
      setSuccessMessage('');
      setIsSubmitting(true);
      await resetPassword(email);
      setSuccessMessage('パスワードリセット用のメールを送信しました。メールをご確認ください。');
      setEmail('');
    } catch (error: any) {
      console.error('Password reset failed:', error);
      if (error.code === 'auth/user-not-found') {
        setError('このメールアドレスは登録されていません');
      } else if (error.code === 'auth/invalid-email') {
        setError('無効なメールアドレスです');
      } else {
        setError('パスワードリセットに失敗しました');
      }
    } finally {
      setIsSubmitting(false);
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
        <h2>パスワードリセット</h2>
        <p>パスワードをリセットするメールアドレスを入力してください</p>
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

      <form onSubmit={handleResetPassword} style={{ display: 'grid', gap: '1rem' }}>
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

        <button
          type="submit"
          disabled={isSubmitting || loading}
          className="primary-btn"
          style={{ width: '100%', marginTop: '0.5rem' }}
        >
          {isSubmitting ? '送信中...' : 'リセットメールを送信'}
        </button>
      </form>

      <footer style={authHelpStyle}>
        <div style={{
          display: 'flex',
          justifyContent: 'center',
          gap: '1rem',
          fontSize: '0.9rem',
          marginTop: '1rem',
          flexWrap: 'wrap'
        }}>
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
            ログインに戻る
          </Link>
          <span style={{ color: 'rgba(11, 31, 51, 0.3)' }}>|</span>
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
        </div>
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
