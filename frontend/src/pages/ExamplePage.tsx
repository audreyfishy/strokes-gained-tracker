/**
 * 例: CSS Modulesを使用したコンポーネント
 */
import { FC } from 'react';
import styles from './ExamplePage.module.css';
import '../styles/common.css';

interface ExamplePageProps {
  title?: string;
}

const ExamplePage: FC<ExamplePageProps> = ({ title = 'サンプルページ' }) => {
  return (
    <div className={styles.container}>
      {/* ページ固有のヘッダー */}
      <header className={styles.header}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.subtitle}>CSS Modulesの使用例</p>
      </header>

      {/* 共通ボタンの使用 */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>共通ボタン</h2>
        <div className="c-flex c-gap-2">
          <button className="c-btn c-btn-primary">
            プライマリ
          </button>
          <button className="c-btn c-btn-green">
            保存
          </button>
          <button className="c-btn c-btn-red">
            削除
          </button>
          <button className="c-btn c-btn-ghost">
            キャンセル
          </button>
        </div>
      </section>

      {/* 共通カードの使用 */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>共通カード</h2>
        <div className="c-card">
          <div className="c-card-header">
            <h3 className="c-card-title">カードタイトル</h3>
            <p className="c-card-subtitle">サブタイトル</p>
          </div>
          <p>これは共通スタイルのカードです。</p>
        </div>
      </section>

      {/* ページ固有のカード */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>ページ固有のカード</h2>
        <div className={styles.customCard}>
          <h3 className={styles.customCardTitle}>特殊カード</h3>
          <p className={styles.customCardContent}>
            このカードはこのページだけの独自スタイルです。
            他のページと干渉しません。
          </p>
        </div>
      </section>

      {/* 組み合わせ例 */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>組み合わせ例</h2>
        <div className={styles.grid}>
          {[1, 2, 3, 4].map((item) => (
            <div key={item} className="c-card">
              <h3 className="c-card-title">アイテム {item}</h3>
              <p>共通カードとページ固有のグリッドレイアウトの組み合わせ</p>
              <button className="c-btn c-btn-primary c-btn-full c-mt-2">
                詳細を見る
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* フォーム例 */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>フォーム例</h2>
        <form className={styles.form}>
          <div className="c-mb-2">
            <label className="c-label">名前</label>
            <input type="text" className="c-input" placeholder="山田太郎" />
          </div>
          <div className="c-mb-2">
            <label className="c-label">メールアドレス</label>
            <input type="email" className="c-input" placeholder="example@example.com" />
          </div>
          <div className="c-mb-2">
            <label className="c-label">カテゴリ</label>
            <select className="c-select">
              <option>選択してください</option>
              <option>オプション1</option>
              <option>オプション2</option>
            </select>
          </div>
          <div className="c-flex c-gap-2">
            <button type="submit" className="c-btn c-btn-primary">
              送信
            </button>
            <button type="button" className="c-btn c-btn-secondary">
              クリア
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};

export default ExamplePage;
