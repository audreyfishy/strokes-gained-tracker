import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { maskEmail } from '../utils/emailMasking';
import toast from 'react-hot-toast';
import { AUTH_EMAIL_SENDER } from '../lib/site';

export function EmailVerificationBanner() {
  const { user, firebaseUser, sendVerificationEmail, refreshUser } = useAuth();
  const [isSending, setIsSending] = useState(false);

  const mustCompleteAccountSetup =
    (user?.is_temporary_account ?? false) || (user?.requires_password_change ?? false);

  // 定期的にメール認証状態をチェック（10秒ごと）
  useEffect(() => {
    if (!firebaseUser || firebaseUser.emailVerified) {
      return;
    }

    const interval = setInterval(async () => {
      try {
        await refreshUser();
      } catch (error) {
        console.error('Failed to refresh user:', error);
      }
    }, 10000); // 10秒ごとにチェック

    return () => clearInterval(interval);
  }, [firebaseUser, refreshUser]);

  // メール認証が完了している、またはGoogleログインの場合は表示しない
  if (
    mustCompleteAccountSetup ||
    !firebaseUser ||
    firebaseUser.emailVerified ||
    firebaseUser.providerData[0]?.providerId === 'google.com'
  ) {
    return null;
  }

  const handleResendEmail = async () => {
    try {
      setIsSending(true);
      await sendVerificationEmail();
      toast.success('確認メールを再送信しました');
    } catch (error: any) {
      console.error('Failed to resend verification email:', error);
      if (error.code === 'auth/too-many-requests') {
        toast.error('送信回数が多すぎます。しばらく待ってから再度お試しください');
      } else {
        toast.error('メールの再送信に失敗しました');
      }
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div style={{
      background: 'linear-gradient(135deg, rgba(251, 191, 36, 0.1), rgba(245, 158, 11, 0.1))',
      border: '1px solid rgba(245, 158, 11, 0.3)',
      borderRadius: '0.75rem',
      padding: '1rem 1.25rem',
      margin: '1rem 0',
    }}>
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '1rem',
        flexWrap: 'wrap'
      }}>
        <div style={{ flex: '1 1 300px' }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            marginBottom: '0.25rem'
          }}>
            <span style={{ fontSize: '1.25rem' }}>📧</span>
            <strong style={{ color: '#d97706', fontSize: '0.95rem' }}>
              メールアドレスの確認が必要です
            </strong>
          </div>
          <p style={{
            color: 'rgba(11, 31, 51, 0.8)',
            fontSize: '0.875rem',
            margin: '0.25rem 0 0 2rem'
          }}>
            {maskEmail(firebaseUser.email)} に確認メールを送信しました。メールをご確認ください。
          </p>
        </div>
        <button
          onClick={handleResendEmail}
          disabled={isSending}
          style={{
            padding: '0.5rem 1rem',
            background: '#f59e0b',
            color: 'white',
            border: 'none',
            borderRadius: '0.5rem',
            fontSize: '0.875rem',
            fontWeight: '500',
            cursor: isSending ? 'not-allowed' : 'pointer',
            opacity: isSending ? 0.6 : 1,
            transition: 'all 0.2s',
            whiteSpace: 'nowrap'
          }}
          onMouseEnter={(e) => {
            if (!isSending) e.currentTarget.style.background = '#d97706';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = '#f59e0b';
          }}
        >
          {isSending ? '送信中...' : 'メールを再送信'}
        </button>
      </div>
      {/* 迷惑メールフォルダ確認の案内 */}
      <div style={{
        marginTop: '0.75rem',
        padding: '0.5rem 0.75rem',
        background: 'rgba(245, 158, 11, 0.1)',
        borderRadius: '0.5rem',
        fontSize: '0.8rem',
        color: '#92400e'
      }}>
        <p style={{ margin: '0 0 0.25rem 0' }}>
          📬 送信元: <strong>{AUTH_EMAIL_SENDER}</strong>
        </p>
        <p style={{ margin: 0 }}>
          ⚠️ メールが届かない場合は<strong>迷惑メールフォルダ</strong>もご確認ください
        </p>
      </div>
    </div>
  );
}
