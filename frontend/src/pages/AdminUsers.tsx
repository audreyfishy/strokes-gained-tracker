import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';
import apiClient from '../lib/apiClient';
import { maskEmail } from '../utils/emailMasking';
import './AdminUsers.css';

interface User {
  id: string;
  email: string;
  display_name: string;
  created_at?: any;
  last_login_at?: any;
  last_activity_at?: any;
}

export default function AdminUsers() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const response = await apiClient.get('/0879b553-2792-44e7-866f-b8ed1f0eab06/admin/users');
      setUsers(response.data.users);
    } catch (error: any) {
      console.error('ユーザー取得エラー:', error);
      toast.error('ユーザー一覧の取得に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  const filteredUsers = users.filter(user =>
    user.display_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    user.email.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const formatDate = (date: any) => {
    if (!date) return '-';
    try {
      const d = date.toDate ? date.toDate() : new Date(date);
      return d.toLocaleDateString('ja-JP');
    } catch {
      return '-';
    }
  };

  return (
    <div className="admin-users-container">
      <div className="admin-users-header">
        <h1>ユーザー管理</h1>
        <Link to="/0879b553-2792-44e7-866f-b8ed1f0eab06/admin/import" className="btn-secondary">
          インポートページへ
        </Link>
      </div>

      <div className="search-section">
        <input
          type="text"
          placeholder="ユーザー名またはメールアドレスで検索..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="search-input"
        />
      </div>

      {loading ? (
        <div className="loading">読み込み中...</div>
      ) : (
        <div className="users-grid">
          {filteredUsers.map((user) => (
            <Link
              key={user.id}
              to={`/0879b553-2792-44e7-866f-b8ed1f0eab06/admin/users/${user.id}`}
              className="user-card"
            >
              <div className="user-card-header">
                <h3>{user.display_name || '名前未設定'}</h3>
                <span className="user-email">{maskEmail(user.email)}</span>
              </div>
              <div className="user-card-footer">
                <span className="user-meta">登録日: {formatDate(user.created_at)}</span>
                {user.last_login_at && (
                  <span className="user-meta">最終ログイン: {formatDate(user.last_login_at)}</span>
                )}
                {!!import.meta.env.VITE_ADMIN_EMAIL && currentUser?.email === import.meta.env.VITE_ADMIN_EMAIL && user.last_activity_at && (
                  <span className="user-meta">最終アクティビティ: {formatDate(user.last_activity_at)}</span>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}

      {!loading && filteredUsers.length === 0 && (
        <div className="no-results">
          {searchQuery ? '検索結果が見つかりませんでした' : 'ユーザーが登録されていません'}
        </div>
      )}
    </div>
  );
}
