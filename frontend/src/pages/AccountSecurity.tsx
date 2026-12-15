import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';
import apiClient from '../lib/apiClient';
import './AccountSecurity.css';

interface ActionState {
  email: boolean;
  password: boolean;
  displayName: boolean;
}

export default function AccountSecurity() {
  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [emailForm, setEmailForm] = useState({
    currentPassword: '',
    newEmail: user?.email ?? '',
  });
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [displayNameForm, setDisplayNameForm] = useState({
    newDisplayName: user?.display_name ?? '',
  });
  const [loading, setLoading] = useState<ActionState>({ email: false, password: false, displayName: false });
  const [lastVerificationLink, setLastVerificationLink] = useState<string | null>(null);

  const handleEmailChange = async (event: FormEvent) => {
    event.preventDefault();

    if (!emailForm.newEmail.trim()) {
      toast.error('新しいメールアドレスを入力してください');
      return;
    }

    if (emailForm.newEmail.trim().toLowerCase() === (user?.email || '').toLowerCase()) {
      toast.error('現在と異なるメールアドレスを入力してください');
      return;
    }

    setLoading((prev) => ({ ...prev, email: true }));
    setLastVerificationLink(null);
    try {
      const response = await apiClient.post('/account-security/change-email', {
        current_password: emailForm.currentPassword,
        new_email: emailForm.newEmail.trim(),
      });

      const { verification_link: verificationLink } = response.data;
      if (verificationLink) {
        setLastVerificationLink(verificationLink);
      }

      toast.success('メールアドレスを更新しました。再ログインしてください。');
      await logout();
      navigate('/login', {
        replace: true,
        state: { message: 'メールアドレスを更新しました。新しい情報で再ログインしてください。' },
      });
    } catch (error: any) {
      console.error('Email change failed:', error);
      const message = error.response?.data?.detail ?? 'メールアドレスの更新に失敗しました';
      toast.error(message);
    } finally {
      setLoading((prev) => ({ ...prev, email: false }));
    }
  };

  const handlePasswordChange = async (event: FormEvent) => {
    event.preventDefault();

    if (passwordForm.newPassword.length < 8) {
      toast.error('新しいパスワードは8文字以上で設定してください');
      return;
    }

    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      toast.error('パスワードが一致しません');
      return;
    }

    if (passwordForm.newPassword === passwordForm.currentPassword) {
      toast.error('新しいパスワードは現在のものと異なる必要があります');
      return;
    }

    setLoading((prev) => ({ ...prev, password: true }));
    try {
      await apiClient.post('/account-security/change-password', {
        current_password: passwordForm.currentPassword,
        new_password: passwordForm.newPassword,
      });

      toast.success('パスワードを更新しました。再ログインしてください。');
      await logout();
      navigate('/login', {
        replace: true,
        state: { message: 'パスワードを更新しました。新しいパスワードで再ログインしてください。' },
      });
    } catch (error: any) {
      console.error('Password change failed:', error);
      const message = error.response?.data?.detail ?? 'パスワードの更新に失敗しました';
      toast.error(message);
    } finally {
      setLoading((prev) => ({ ...prev, password: false }));
    }
  };

  const handleDisplayNameChange = async (event: FormEvent) => {
    event.preventDefault();

    const newName = displayNameForm.newDisplayName.trim();
    if (!newName) {
      toast.error('表示名を入力してください');
      return;
    }

    if (newName === user?.display_name) {
      toast.error('現在と異なる表示名を入力してください');
      return;
    }

    if (newName.length > 50) {
      toast.error('表示名は50文字以内で入力してください');
      return;
    }

    setLoading((prev) => ({ ...prev, displayName: true }));
    try {
      await apiClient.post('/account-security/change-display-name', {
        new_display_name: newName,
      });

      toast.success('表示名を更新しました');
      // ユーザー情報を再取得して画面に反映
      if (refreshUser) {
        await refreshUser();
      }
    } catch (error: any) {
      console.error('Display name change failed:', error);
      const message = error.response?.data?.detail ?? '表示名の更新に失敗しました';
      toast.error(message);
    } finally {
      setLoading((prev) => ({ ...prev, displayName: false }));
    }
  };

  return (
    <div className="account-security-shell">
      <header className="account-security-header">
        <div className="account-intro">
          <p className="overline">Security</p>
          <h1>アカウントセキュリティ</h1>
          <p className="lead">
            現在のパスワードで再認証してから、メールアドレスやパスワードを安全に更新できます。
          </p>
        </div>
        <div className="account-summary">
          <span>ログイン中のメールアドレス</span>
          <strong>{user?.email ?? '未取得'}</strong>
        </div>
        <div className="account-summary">
          <span>現在の表示名</span>
          <strong>{user?.display_name || 'なし'}</strong>
        </div>
      </header>

      <section className="security-card">
        <div>
          <h2>表示名の更新</h2>
          <p>ラウンド記録やグループで表示される名前を変更できます。</p>
        </div>
        <form onSubmit={handleDisplayNameChange} className="security-form">
          <label>
            <span>新しい表示名</span>
            <input
              type="text"
              value={displayNameForm.newDisplayName}
              onChange={(e) => setDisplayNameForm({ newDisplayName: e.target.value })}
              placeholder="例: 山田太郎"
              maxLength={50}
              required
            />
          </label>
          <button type="submit" className="primary-btn" disabled={loading.displayName}>
            {loading.displayName ? '更新中…' : '表示名を更新'}
          </button>
        </form>
      </section>

      <section className="security-card">
        <div>
          <h2>メールアドレスの更新</h2>
          <p>再認証後にメールアドレスを更新し、確認リンクを送信します。</p>
        </div>
        <form onSubmit={handleEmailChange} className="security-form">
          <label>
            <span>現在のパスワード</span>
            <input
              type="password"
              value={emailForm.currentPassword}
              onChange={(e) => setEmailForm({ ...emailForm, currentPassword: e.target.value })}
              placeholder="••••••••"
              required
            />
          </label>
          <label>
            <span>新しいメールアドレス</span>
            <input
              type="email"
              value={emailForm.newEmail}
              onChange={(e) => setEmailForm({ ...emailForm, newEmail: e.target.value })}
              placeholder="example@domain.com"
              required
            />
          </label>

          <button type="submit" className="primary-btn" disabled={loading.email}>
            {loading.email ? '更新中…' : 'メールアドレスを更新'}
          </button>

          {lastVerificationLink && (
            <div className="verification-hint">
              <p>確認メールが届かない場合は、下記リンクから認証を行えます。</p>
              <a href={lastVerificationLink} target="_blank" rel="noreferrer">確認リンクを開く</a>
            </div>
          )}
        </form>
      </section>

      <section className="security-card">
        <div>
          <h2>パスワードの更新</h2>
          <p>8文字以上で英数字を組み合わせたパスワードを設定してください。</p>
        </div>
        <form onSubmit={handlePasswordChange} className="security-form">
          <label>
            <span>現在のパスワード</span>
            <input
              type="password"
              value={passwordForm.currentPassword}
              onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })}
              placeholder="••••••••"
              required
            />
          </label>
          <label>
            <span>新しいパスワード</span>
            <input
              type="password"
              value={passwordForm.newPassword}
              onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
              placeholder="8文字以上"
              required
              minLength={8}
            />
          </label>
          <label>
            <span>新しいパスワード（確認）</span>
            <input
              type="password"
              value={passwordForm.confirmPassword}
              onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
              placeholder="もう一度入力"
              required
              minLength={8}
            />
          </label>
          <button type="submit" className="primary-btn" disabled={loading.password}>
            {loading.password ? '更新中…' : 'パスワードを更新'}
          </button>
        </form>
      </section>

      <section className="security-card tips">
        <h2>安全にご利用いただくために</h2>
        <ul>
          <li>複数サービスで同じパスワードを使い回さないでください。</li>
          <li>パスワードは8文字以上で、記号や数字を組み合わせましょう。</li>
          <li>共有端末では作業後に必ずログアウトしてください。</li>
          <li>不審なメールやリンクからのアクセスには注意してください。</li>
        </ul>
      </section>
    </div>
  );
}
