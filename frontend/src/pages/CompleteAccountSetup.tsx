import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import apiClient from '../lib/apiClient';
import toast from 'react-hot-toast';
import SGTanImage from '../SGTan.png';
import { useModal } from '../components/ModalContext';

// ブランドロゴコンポーネント
const BrandLogo = () => (
  <div style={{
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.6rem',
    marginBottom: '0.5rem'
  }}>
    <img
      src={SGTanImage}
      alt="SG Tracker"
      style={{ width: '36px', height: '36px', borderRadius: '8px' }}
    />
    <span style={{ fontSize: '1.4rem', fontWeight: '700', color: '#0b1f33' }}>SG Tracker</span>
  </div>
);

export default function CompleteAccountSetup() {
  const { user, linkGoogleAccount, completeAccountSetup, logout } = useAuth();
  const navigate = useNavigate();
  const { showModal } = useModal();
  const [setupMethod, setSetupMethod] = useState<'email' | 'google' | null>(null);
  const [newEmail, setNewEmail] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isTemporaryAccount = user?.is_temporary_account ?? false;
  const requiresPasswordChange = user?.requires_password_change ?? false;

  // sgtracker.local ドメインのユーザーかどうか（メール再送信ができないユーザー）
  const isLocalDomainUser = user?.email?.endsWith('@sgtracker.local') ?? false;

  useEffect(() => {
    // 仮アカウントでない場合はホームにリダイレクト
    if (user && !isTemporaryAccount && !requiresPasswordChange) {
      navigate('/', { replace: true });
    }
  }, [user, navigate, isTemporaryAccount, requiresPasswordChange]);

  useEffect(() => {
    document.body.classList.add('auth-page');
    return () => {
      document.body.classList.remove('auth-page');
    };
  }, []);

  const handleEmailSetup = async (e: React.FormEvent) => {
    e.preventDefault();

    if (newPassword.length < 6) {
      setError('パスワードは6文字以上である必要があります');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('パスワードが一致しません');
      return;
    }

    try {
      setError('');
      setIsSubmitting(true);

      // バックエンドAPIでメールアドレス、パスワード、is_temporary_accountを一括更新
      await apiClient.post('/temporary-account/complete-setup', {
        new_email: newEmail,
        new_password: newPassword,
        new_display_name: newDisplayName.trim() || undefined
      });

      // 成功モーダルを表示してからログアウト
      showModal({
        title: 'アカウント設定が完了しました',
        message: `次回からは以下の情報でログインしてください。\n\n📧 メールアドレス:\n${newEmail}\n\n🔑 パスワード:\n設定したパスワード\n\n「ログイン画面へ」ボタンを押すとログアウトします。`,
        type: 'info',
        confirmText: 'ログイン画面へ',
        onConfirm: async () => {
          await logout();
          navigate('/login', { replace: true });
        }
      });
    } catch (error: any) {
      console.error('Email setup failed:', error);
      const errorMessage = error.response?.data?.detail || 'アカウント設定に失敗しました';
      setError(errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleLink = async () => {
    try {
      setError('');
      setIsSubmitting(true);

      // Googleアカウントと連携
      await linkGoogleAccount();

      // 仮アカウントフラグをfalseに更新
      await completeAccountSetup();

      toast.success('Googleアカウントとの連携が完了しました!');
      navigate('/', { replace: true });
    } catch (error: any) {
      console.error('Google link failed:', error);
      if (error.code === 'auth/credential-already-in-use') {
        setError('このGoogleアカウントは既に使用されています');
      } else if (error.code === 'auth/provider-already-linked') {
        setError('既にGoogleアカウントと連携されています');
      } else {
        setError('Googleアカウントとの連携に失敗しました');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!setupMethod) {
    // sgtracker.local ドメインのユーザー向けの説明
    let infoTitle: string;
    let infoBody: string;
    let headerTitle: string;
    let headerSubtitle: string;

    if (isLocalDomainUser) {
      headerTitle = 'アカウント情報の更新が必要です';
      headerSubtitle = '実際のメールアドレスとパスワードを設定してください';
      infoTitle = '現在のメールアドレス（@sgtracker.local）は仮のアドレスです。';
      infoBody = '実際に使用できるメールアドレスと新しいパスワードを設定してください。設定完了後は新しいメールアドレスでログインできます。';
    } else if (isTemporaryAccount) {
      headerTitle = 'アカウント設定';
      headerSubtitle = '本登録を行ってください';
      infoTitle = '現在、仮アカウントでログインしています。';
      infoBody = 'メールアドレスとパスワードを設定するか、Googleアカウントと連携して本登録を完了してください。';
    } else {
      headerTitle = 'パスワード再設定が必要です';
      headerSubtitle = '本人確認のためサインイン情報を更新してください';
      infoTitle = 'セキュリティ対応のため、再設定が必要です。';
      infoBody = '新しいメールアドレスとパスワードを設定するまで、他の画面を利用できません。CSVで共有された仮ログイン情報をベースに更新してください。';
    }

    // sgtracker.local ユーザーはGoogle連携不可（仮メールアドレスなので）
    const showGoogleOption = isTemporaryAccount && !isLocalDomainUser;

    return (
      <section className="auth-card" style={authCardStyle}>
        <BrandLogo />
        <header>
          <h2>{headerTitle}</h2>
          <p>{headerSubtitle}</p>
        </header>

        <div style={{ padding: '0.75rem', background: 'rgba(59, 130, 246, 0.1)', borderRadius: '0.5rem', color: 'rgb(37, 99, 235)', fontSize: '0.9rem', marginBottom: '0.5rem' }}>
          {infoTitle}<br />
          {infoBody}
        </div>

        <div style={{ display: 'grid', gap: '1rem' }}>
          <button
            onClick={() => setSetupMethod('email')}
            className="primary-btn"
            style={{ width: '100%', boxSizing: 'border-box' }}
          >
            メールアドレスとパスワードで設定
          </button>

          {showGoogleOption && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', margin: '0.5rem 0px' }}>
                <div style={{ flex: '1 1 0%', height: '1px', background: 'rgba(148, 163, 184, 0.3)' }} />
                <span style={{ fontSize: '0.85rem', color: 'rgba(11, 31, 51, 0.6)' }}>または</span>
                <div style={{ flex: '1 1 0%', height: '1px', background: 'rgba(148, 163, 184, 0.3)' }} />
              </div>

              <button
                onClick={() => setSetupMethod('google')}
                className="ghost-btn"
                style={{ width: '100%', boxSizing: 'border-box' }}
              >
                Googleアカウントと連携
              </button>
            </>
          )}
        </div>

        <footer style={{ fontSize: '0.9rem', color: 'rgba(11, 31, 51, 0.7)' }}>
          <p style={{ fontSize: '0.9rem', textAlign: 'center', marginTop: '1rem' }}>現在のメールアドレス: <strong>{user?.email}</strong></p>
        </footer>
      </section>
    );
  }

  if (setupMethod === 'google' && isTemporaryAccount) {
    return (
      <section className="auth-card" style={authCardStyle}>
        <BrandLogo />
        <header>
          <h2>Googleアカウントと連携</h2>
          <p>Googleアカウントでログインできるようになります</p>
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

        <div style={{
          padding: '1rem',
          background: 'rgba(59, 130, 246, 0.05)',
          border: '1px solid rgba(59, 130, 246, 0.2)',
          borderRadius: '0.5rem',
          fontSize: '0.9rem',
          color: 'rgba(11, 31, 51, 0.8)'
        }}>
          <p style={{ marginBottom: '0.5rem' }}>✓ Googleアカウントでログインできるようになります</p>
          <p style={{ marginBottom: '0.5rem' }}>✓ 仮アカウントのメールアドレスは削除されます</p>
          <p>✓ 今後はGoogleアカウントでのみログイン可能です</p>
        </div>

        <button
          onClick={handleGoogleLink}
          disabled={isSubmitting}
          className="primary-btn"
          style={{ width: '100%', marginTop: '1rem', boxSizing: 'border-box' }}
        >
          {isSubmitting ? '連携中...' : 'Googleアカウントと連携する'}
        </button>

        <button
          onClick={() => setSetupMethod(null)}
          className="ghost-btn"
          style={{ width: '100%', marginTop: '0.5rem', boxSizing: 'border-box' }}
          disabled={isSubmitting}
        >
          戻る
        </button>
      </section>
    );
  }

  return (
    <section className="auth-card" style={authCardStyle}>
      <BrandLogo />
      <header>
        <h2>メールアドレスとパスワード設定</h2>
        <p>
          {requiresPasswordChange
            ? '配布された仮ログイン情報から通常のメールアドレスとパスワードに更新してください'
            : '新しいメールアドレスとパスワードを設定してください'}
        </p>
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

      <form onSubmit={handleEmailSetup} style={{ display: 'grid', gap: '1rem' }}>
        <div style={{ display: 'grid', gap: '0.5rem' }}>
          <label style={{ fontSize: '0.9rem', fontWeight: '500' }}>表示名（任意）</label>
          <input
            type="text"
            value={newDisplayName}
            onChange={(e) => setNewDisplayName(e.target.value)}
            placeholder="例: 山田太郎"
            maxLength={50}
            style={{
              width: '100%',
              padding: '0.75rem',
              border: '1px solid rgba(148, 163, 184, 0.3)',
              borderRadius: '0.5rem',
              fontSize: '1rem',
              boxSizing: 'border-box',
              maxWidth: '100%',
              wordWrap: 'break-word',
              overflowWrap: 'break-word'
            }}
          />
          <span style={{ fontSize: '0.75rem', color: 'rgba(11, 31, 51, 0.6)' }}>
            ラウンド記録やグループで表示される名前です。未入力の場合はメールアドレスの一部が使用されます。
          </span>
        </div>

        <div style={{ display: 'grid', gap: '0.5rem' }}>
          <label style={{ fontSize: '0.9rem', fontWeight: '500' }}>新しいメールアドレス</label>
          <input
            type="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            placeholder="your-email@example.com"
            required
            style={{
              width: '100%',
              padding: '0.75rem',
              border: '1px solid rgba(148, 163, 184, 0.3)',
              borderRadius: '0.5rem',
              fontSize: '1rem',
              boxSizing: 'border-box',
              maxWidth: '100%',
              wordWrap: 'break-word',
              overflowWrap: 'break-word'
            }}
          />
          <span style={{ fontSize: '0.75rem', color: 'rgba(11, 31, 51, 0.6)' }}>
            現在: {user?.email}
          </span>
        </div>

        <div style={{ display: 'grid', gap: '0.5rem' }}>
          <label style={{ fontSize: '0.9rem', fontWeight: '500' }}>新しいパスワード</label>
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="••••••••"
            required
            minLength={6}
            style={{
              width: '100%',
              padding: '0.75rem',
              border: '1px solid rgba(148, 163, 184, 0.3)',
              borderRadius: '0.5rem',
              fontSize: '1rem',
              boxSizing: 'border-box',
              maxWidth: '100%',
              wordWrap: 'break-word',
              overflowWrap: 'break-word'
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
              width: '100%',
              padding: '0.75rem',
              border: '1px solid rgba(148, 163, 184, 0.3)',
              borderRadius: '0.5rem',
              fontSize: '1rem',
              boxSizing: 'border-box',
              maxWidth: '100%',
              wordWrap: 'break-word',
              overflowWrap: 'break-word'
            }}
          />
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="primary-btn"
          style={{ width: '100%', marginTop: '0.5rem', boxSizing: 'border-box' }}
        >
          {isSubmitting ? '設定中...' : 'アカウントを設定する'}
        </button>

        <button
          type="button"
          onClick={() => setSetupMethod(null)}
          className="ghost-btn"
          style={{ width: '100%', boxSizing: 'border-box' }}
          disabled={isSubmitting}
        >
          戻る
        </button>
      </form>
    </section>
  );
}

const authCardStyle: React.CSSProperties = {
  width: '100%',
  maxWidth: '100%',
  margin: '0 auto',
  background: 'rgba(255, 255, 255, 0.95)',
  borderRadius: '1rem',
  padding: '1.25rem',
  border: '1px solid rgba(148, 163, 184, 0.2)',
  display: 'grid',
  gap: '1rem',
  boxSizing: 'border-box',
  boxShadow: '0 26px 52px rgba(15, 60, 141, 0.1)',
};
