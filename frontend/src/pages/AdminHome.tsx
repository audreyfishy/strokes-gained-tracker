import { Link } from 'react-router-dom';
import styles from './AdminHome.module.css';

export default function AdminHome() {
  return (
    <div className={styles.container}>
      <section className={styles.hero}>
        <h1 className={styles.heroTitle}>管理者画面</h1>
        <p className={styles.heroSubtitle}>システム管理と運用のための機能</p>
      </section>

      <div className={styles.actions}>
        <Link to="/0879b553-2792-44e7-866f-b8ed1f0eab06/admin/users" className={styles.actionButton}>
          ユーザー管理
        </Link>
        <Link to="/0879b553-2792-44e7-866f-b8ed1f0eab06/admin/import" className={styles.actionButton}>
          データインポート
        </Link>
      </div>

      <div className={styles.infoCards}>
        <article className={styles.infoCard}>
          <h3>ユーザー管理</h3>
          <p>全ユーザーの一覧表示、個別のラウンド履歴やショットデータ、日誌の閲覧が可能です。</p>
        </article>
        <article className={styles.infoCard}>
          <h3>データインポート</h3>
          <p>エクセルファイルから複数のプレイヤーのショットデータを一括インポートし、アカウントを自動作成できます。</p>
        </article>
      </div>
    </div>
  );
}
