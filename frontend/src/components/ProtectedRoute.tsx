import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requireAdmin?: boolean;
  allowUnauthorized?: boolean;
}

export function ProtectedRoute({ children, requireAdmin = false, allowUnauthorized = false }: ProtectedRouteProps) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' }}>
        <div>読み込み中...</div>
      </div>
    );
  }

  if (!user) {
    // 未ログインでも許可するルート（ゲスト共有ラウンドなど）
    if (allowUnauthorized) {
      return <>{children}</>;
    }
    // 未ログインユーザーはランディングページにリダイレクト
    return <Navigate to="/" replace />;
  }

  const mustCompleteSetup = (user.is_temporary_account ?? false) || (user.requires_password_change ?? false);

  if (mustCompleteSetup && location.pathname !== '/complete-account-setup') {
    return <Navigate to="/complete-account-setup" replace />;
  }

  // 管理者権限が必要なページで、管理者権限がない場合はホームにリダイレクト
  if (requireAdmin && !user.is_admin) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
