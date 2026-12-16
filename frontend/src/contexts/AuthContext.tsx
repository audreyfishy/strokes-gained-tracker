import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import {
  User as FirebaseUser,
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateEmail,
  updatePassword,
  updateProfile,
  linkWithPopup,
  signOut
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import apiClient, { DEV_USER_ID } from '../lib/apiClient';
import { analytics } from '../utils/analytics';

interface User {
  id: string;
  email: string;
  display_name: string | null;
  photo_url: string | null;
  is_temporary_account?: boolean;
  is_admin?: boolean;
  requires_password_change?: boolean;
}

interface AuthContextType {
  user: User | null;
  firebaseUser: FirebaseUser | null;
  loading: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName?: string) => Promise<void>;
  sendVerificationEmail: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  updateUserEmail: (newEmail: string) => Promise<void>;
  updateUserPassword: (newPassword: string) => Promise<void>;
  linkGoogleAccount: () => Promise<void>;
  completeAccountSetup: () => Promise<void>;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const shouldBypassAuth = import.meta.env.VITE_E2E_BYPASS_AUTH === '1';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (shouldBypassAuth) {
      setFirebaseUser(null);
      setUser({
        id: DEV_USER_ID,
        email: 'playwright@example.com',
        display_name: 'Playwright User',
        photo_url: null,
        is_temporary_account: false,
        is_admin: true,
      });
      setLoading(false);
      return;
    }

    // If the Firebase client wasn't initialized (auth === null), avoid calling
    // onAuthStateChanged because it will throw. Treat as unauthenticated.
    if (!auth) {
      console.warn('Firebase client not initialized; running in offline/dev mode.');
      setFirebaseUser(null);
      setUser(null);
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setFirebaseUser(firebaseUser);

      if (firebaseUser) {
        try {
          // トークンが利用可能になるまで待つ
          await firebaseUser.getIdToken();

          // 少し待ってからAPIを呼び出す（トークンの伝搬を待つ）
          await new Promise(resolve => setTimeout(resolve, 500));

          // APIからユーザー情報を取得（タイムアウト付き）
          const response = await Promise.race([
            apiClient.get('/auth/me'),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Auth API timeout')), 8000)
            )
          ]);
          console.log('[AuthContext] User data from API:', response.data);
          setUser(response.data);
        } catch (error) {
          console.error('Failed to fetch user data:', error);
          // fallback: Firebaseユーザー情報のみを使用
          // 重要: is_temporary_accountはfalseにデフォルト設定（安全側に倒す）
          setUser({
            id: firebaseUser.uid,
            email: firebaseUser.email || '',
            display_name: firebaseUser.displayName,
            photo_url: firebaseUser.photoURL,
            is_temporary_account: false, // API呼び出し失敗時は通常アカウントとして扱う
            is_admin: false, // API呼び出し失敗時は管理者権限なしとして扱う
            requires_password_change: false,
          });
        }
      } else {
        setUser(null);
      }

      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const signInWithGoogle = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      // Google Analytics にログインイベントを送信
      analytics.userLogin('google');
      // Note: loading will be set to false by onAuthStateChanged
    } catch (error) {
      console.error('Sign in error:', error);
      setLoading(false);
      throw error;
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    try {
      await signInWithEmailAndPassword(auth, email, password);
      // Google Analytics にログインイベントを送信
      analytics.userLogin('email');
      // Note: loading will be set to false by onAuthStateChanged
    } catch (error) {
      console.error('Email sign in error:', error);
      setLoading(false);
      throw error;
    }
  };

  const signUpWithEmail = async (email: string, password: string, displayName?: string) => {
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);

      // もし表示名が指定されていれば、Firebaseプロフィールを更新
      if (displayName) {
        await updateProfile(userCredential.user, { displayName });
      }

      // サインアップ後、確認メールを自動送信
      await sendEmailVerification(userCredential.user);
      // Google Analytics にサインアップイベントを送信
      analytics.userSignup('email');
      // Note: loading will be set to false by onAuthStateChanged
    } catch (error) {
      console.error('Email sign up error:', error);
      setLoading(false);
      throw error;
    }
  };

  const sendVerificationEmail = async () => {
    if (!firebaseUser) {
      throw new Error('ユーザーがログインしていません');
    }
    try {
      await sendEmailVerification(firebaseUser);
    } catch (error) {
      console.error('Send verification email error:', error);
      throw error;
    }
  };

  const resetPassword = async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (error) {
      console.error('Password reset error:', error);
      throw error;
    }
  };

  const updateUserEmail = async (newEmail: string) => {
    if (!firebaseUser) {
      throw new Error('ユーザーがログインしていません');
    }
    try {
      await updateEmail(firebaseUser, newEmail);
      // メールアドレス変更後、確認メールを送信
      await sendEmailVerification(firebaseUser);
    } catch (error) {
      console.error('Update email error:', error);
      throw error;
    }
  };

  const updateUserPassword = async (newPassword: string) => {
    if (!firebaseUser) {
      throw new Error('ユーザーがログインしていません');
    }
    try {
      await updatePassword(firebaseUser, newPassword);
    } catch (error) {
      console.error('Update password error:', error);
      throw error;
    }
  };

  const linkGoogleAccount = async () => {
    if (!firebaseUser) {
      throw new Error('ユーザーがログインしていません');
    }
    try {
      await linkWithPopup(firebaseUser, googleProvider);
    } catch (error) {
      console.error('Link Google account error:', error);
      throw error;
    }
  };

  const completeAccountSetup = async () => {
    if (!user) {
      throw new Error('ユーザーがログインしていません');
    }
    try {
      // バックエンドのis_temporary_accountフラグをfalseに更新
      await apiClient.patch('/users/me', {
        is_temporary_account: false,
        requires_password_change: false,
      });
      // ユーザー情報を再取得
      const response = await apiClient.get('/auth/me');
      setUser(response.data);
    } catch (error) {
      console.error('Complete account setup error:', error);
      throw error;
    }
  };

  const refreshUser = async () => {
    if (!firebaseUser) {
      return;
    }
    try {
      // Firebase ユーザー情報をリロード（emailVerified などが更新される）
      await firebaseUser.reload();
      // 更新されたユーザー情報を取得
      const currentUser = auth.currentUser;
      if (currentUser) {
        setFirebaseUser(currentUser);
      }
    } catch (error) {
      console.error('Refresh user error:', error);
      throw error;
    }
  };

  const logout = async () => {
    try {
      await signOut(auth);
      setUser(null);
      setFirebaseUser(null);
    } catch (error) {
      console.error('Sign out error:', error);
      throw error;
    }
  };

  return (
    <AuthContext.Provider value={{
      user,
      firebaseUser,
      loading,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      sendVerificationEmail,
      resetPassword,
      updateUserEmail,
      updateUserPassword,
      linkGoogleAccount,
      completeAccountSetup,
      refreshUser,
      logout
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
