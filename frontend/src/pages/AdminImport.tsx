import { ChangeEvent, useState } from 'react';
import { toast } from 'react-hot-toast';
import apiClient from '../lib/apiClient';
import { maskEmail } from '../utils/emailMasking';
import './AdminImport.css';

interface AccountInfo {
  user_id: string;
  display_name: string;
  email: string;
  status: string;
  initial_password?: string | null;
}

interface ImportResult {
  success: boolean;
  message: string;
  created_users: number;
  created_rounds: number;
  created_shots: number;
  import_id: string;
  processed_files: number;
  errors: string[];
  accounts: AccountInfo[];
}

export default function AdminImport() {
  const [files, setFiles] = useState<File[]>([]);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []);
    if (!selectedFiles.length) {
      setFiles([]);
      return;
    }
    const invalidFile = selectedFiles.find((file) => !file.name.endsWith('.xlsx'));
    if (invalidFile) {
      toast.error('すべてのファイルは .xlsx 形式である必要があります');
      return;
    }
    setFiles(selectedFiles);
  };

  const handleImport = async () => {
    if (files.length === 0) {
      toast.error('ファイルを選択してください');
      return;
    }

    setImporting(true);
    const formData = new FormData();
    files.forEach((selectedFile) => {
      formData.append('files', selectedFile);
    });

    try {
      const response = await apiClient.post('/0879b553-2792-44e7-866f-b8ed1f0eab06/admin/import-excel', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      setResult(response.data);

      if (response.data.success) {
        toast.success(response.data.message);
      } else {
        toast.error('インポート中にエラーが発生しました');
      }
    } catch (error: any) {
      toast.error(error.response?.data?.detail || 'インポートに失敗しました');
      console.error('Import error:', error);
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadXLSX = async () => {
    if (!result || !result.import_id) {
      toast.error('インポートIDが見つかりません');
      return;
    }

    try {
      const response = await apiClient.get('/0879b553-2792-44e7-866f-b8ed1f0eab06/admin/download-users-xlsx', {
        params: {
          import_id: result.import_id,
        },
        responseType: 'blob',
      });

      const blob = new Blob([response.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `accounts_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      toast.success('XLSXファイルをダウンロードしました');
    } catch (error) {
      toast.error('XLSXダウンロードに失敗しました');
      console.error('Download error:', error);
    }
  };

  return (
    <div className="admin-import-shell">
      <header className="admin-import-header">
        <h2>エクセルデータインポート</h2>
        <p>
          エクセルファイルから一打一打のデータをインポートし、プレイヤーアカウントを自動作成します。
        </p>
      </header>

      <section className="import-card">
        <h3>1. エクセルファイルを選択</h3>
        <div className="file-upload-area">
          <input
            type="file"
            accept=".xlsx"
            multiple
            onChange={handleFileChange}
            id="excel-file"
            className="file-input"
          />
          <label htmlFor="excel-file" className="file-label">
            {files.length > 0 ? (
              <>
                <span className="file-icon">📄</span>
                <span className="file-name">{files.length} ファイルを選択しています</span>
              </>
            ) : (
              <>
                <span className="file-icon">📁</span>
                <span className="file-placeholder">エクセルファイルを選択</span>
              </>
            )}
          </label>
        </div>

        {files.length > 0 && (
          <div className="file-info">
            <p>
              <strong>選択されたファイル一覧:</strong>
            </p>
            <ul className="file-list">
              {files.map((fileItem) => (
                <li key={`${fileItem.name}-${fileItem.size}`}>
                  {fileItem.name} ({(fileItem.size / 1024).toFixed(2)} KB)
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="import-card">
        <h3>2. インポート実行</h3>
        <p className="import-description">
          インポートを実行すると、以下の処理が行われます：
        </p>
        <ul className="import-steps">
          <li>シート名からプレイヤー名を抽出</li>
          <li>各プレイヤーのアカウントを自動作成（初期パスワード付き）</li>
          <li>ショットデータをラウンドとして登録</li>
          <li>初期パスワード一覧をXLSXでダウンロード可能（新規・既存アカウントを含む）</li>
        </ul>

        <button
          onClick={handleImport}
          disabled={files.length === 0 || importing}
          className="btn-import"
        >
          {importing ? 'インポート中...' : 'インポート開始'}
        </button>
      </section>

      {result && (
        <section className="import-card result-card">
          <h3>インポート結果</h3>
          <div className={`result-summary ${result.success ? 'success' : 'error'}`}>
            <p className="result-message">{result.message}</p>
            <p className="result-files">処理したファイル数: {result.processed_files}</p>
            <div className="result-stats">
              <div className="stat-item">
                <span className="stat-label">作成されたユーザー</span>
                <span className="stat-value">{result.created_users}人</span>
              </div>
              <div className="stat-item">
                <span className="stat-label">作成されたラウンド</span>
                <span className="stat-value">{result.created_rounds}件</span>
              </div>
              <div className="stat-item">
                <span className="stat-label">登録されたショット</span>
                <span className="stat-value">{result.created_shots}打</span>
              </div>
            </div>
          </div>

          {result.accounts.length > 0 && (
            <div className="account-section">
              <h4>インポートされたアカウント</h4>
              <p className="account-note">
                {result.accounts.length}アカウント（新規{result.created_users}人、既存{Math.max(0, result.accounts.length - result.created_users)}人）を処理しました。
                この一覧はXLSXにも含まれます。
              </p>
              <div className="account-table">
                <div className="account-row account-head">
                  <span>表示名</span>
                  <span>メールアドレス</span>
                  <span>ステータス</span>
                  <span>初期パスワード</span>
                </div>
                {result.accounts.map((account) => (
                  <div key={`${account.user_id}-${account.display_name}`} className="account-row">
                    <span title={account.user_id}>{account.display_name}</span>
                    <span>{maskEmail(account.email)}</span>
                    <span>
                      <span
                        className={`status-pill ${account.status === '新規' ? 'new' : 'existing'}`}
                      >
                        {account.status}
                      </span>
                    </span>
                    <span>{account.initial_password || '—'}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {result.errors.length > 0 && (
            <div className="result-errors">
              <h4>エラー詳細</h4>
              <ul>
                {result.errors.map((error, index) => (
                  <li key={index}>{error}</li>
                ))}
              </ul>
            </div>
          )}

          {result.success && result.import_id && (
            <div className="download-section">
              <p>
                <strong>初期パスワード・アカウント一覧をダウンロード：</strong>
              </p>
              <p className="download-note">
                {result.accounts.length > 0
                  ? `${result.accounts.length}アカウントの一覧をXLSXでダウンロードできます。新規ユーザー${result.created_users}人の初期パスワードは「初期パスワード」列に表示されます。`
                  : 'インポートされたアカウントはありません。'}
              </p>
              <button onClick={handleDownloadXLSX} className="btn-download">
                初期パスワードXLSXをダウンロード
              </button>
            </div>
          )}
        </section>
      )}

      <section className="import-card info-card">
        <h3>注意事項</h3>
        <ul className="info-list">
          <li>
            <strong>初期パスワード：</strong>
            各ユーザーには自動生成された初期パスワードが設定されます。
          </li>
          <li>
            <strong>パスワード変更：</strong>
            初回ログイン時に必ずパスワードを変更するよう促されます。
          </li>
          <li>
            <strong>セキュリティ：</strong>
            初期パスワードXLSXは安全に保管し、配布後は削除してください。
          </li>
          <li>
            <strong>データ形式：</strong>
            エクセルファイルは指定されたフォーマットに従っている必要があります。
          </li>
        </ul>
      </section>
    </div>
  );
}
