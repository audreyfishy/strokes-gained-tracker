import { useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { useAuth } from '../contexts/AuthContext';
import apiClient from '../lib/apiClient';
import './Landing.css';

export function Landing() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const checkRedirect = async () => {
      if (!loading && user) {
        try {
          // 所属グループを取得して、日誌対象グループ (VITE_JOURNAL_GROUP_NAME) が含まれているか確認
          const res = await apiClient.get('/groups');
          const groups = res.data;
          const sanoNichidaiGroup = groups.find((g: any) => !!import.meta.env.VITE_JOURNAL_GROUP_NAME && g.name === import.meta.env.VITE_JOURNAL_GROUP_NAME);

          if (sanoNichidaiGroup) {
            navigate(`/groups/${sanoNichidaiGroup.id}`, { replace: true });
          } else {
            navigate('/app', { replace: true });
          }
        } catch (error) {
          console.error('Failed to check redirect destination:', error);
          navigate('/app', { replace: true });
        }
      }
    };

    checkRedirect();
  }, [loading, user, navigate]);

  // Cold start prevention
  useEffect(() => {
    const apiBaseUrl = import.meta.env.VITE_API_BASE_URL;
    if (apiBaseUrl) {
      // Remove /api/v1 suffix if present
      const rootUrl = apiBaseUrl.replace(/\/api\/v1\/?$/, '');
      fetch(`${rootUrl}/health`, { mode: 'no-cors' }).catch(() => { });
    }
  }, []);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' }}>
        <div>読み込み中...</div>
      </div>
    );
  }

  // If authenticated, we render nothing while redirecting
  if (user) return null;

  // JSON-LD Structured Data
  const webAppSchema = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    "name": "SG Tracker",
    "alternateName": ["Strokes Gained Tracker", "SGトラッカー", "ストロークスゲインドトラッカー"],
    "description": "SG Tracker（SGトラッカー／ストロークスゲインドトラッカー）は競技ゴルファーのためのStrokes Gained分析ウェブアプリ。PGAツアーでも使われるデータ分析手法で、ゴルフの弱点を数値化し効率的なスコアアップを実現。",
    "url": "https://sg-tracker-prod.web.app/",
    "logo": "https://sg-tracker-prod.web.app/SGTan.png",
    "image": "https://sg-tracker-prod.web.app/SGTan.png",
    "applicationCategory": "SportsApplication",
    "operatingSystem": "Web",
    "offers": {
      "@type": "Offer",
      "price": "0",
      "priceCurrency": "JPY"
    },
    "featureList": [
      "Strokes Gained分析（5カテゴリ）",
      "散布図分析",
      "距離別SG分析",
      "ラウンド記録",
      "トレンド分析",
      "練習記録",
      "グループ機能"
    ],
    "author": {
      "@type": "Organization",
      "name": "SG Tracker",
      "logo": {
        "@type": "ImageObject",
        "url": "https://sg-tracker-prod.web.app/SGTan.png",
        "width": 512,
        "height": 512
      }
    }
  };

  const orgSchema = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "name": "SG Tracker",
    "url": "https://sg-tracker-prod.web.app/",
    "logo": "https://sg-tracker-prod.web.app/SGTan.png",
    "sameAs": [
      "https://sg-tracker-prod.web.app/"
    ],
    "contactPoint": {
      "@type": "ContactPoint",
      "contactType": "Customer Service",
      "availableLanguage": "Japanese"
    }
  };

  return (
    <div className="landing-container">
      <Helmet>
        <title>SG Tracker | 競技ゴルファーのためのSG分析ウェブアプリ</title>
        <meta name="description" content="SG Tracker（SGトラッカー／ストロークスゲインドトラッカー）は競技ゴルファーのためのStrokes Gained分析ウェブアプリ。PGAツアーでも使われるデータ分析手法で、ゴルフの弱点を数値化し効率的なスコアアップを実現。散布図・距離別SG分析・トレンド分析など多彩な機能で上達をサポート。" />
        <meta name="keywords" content="SG Tracker, SGトラッカー, Strokes Gained, ストロークスゲインド, ストロークスゲインドトラッカー, SG Tracker golf, ゴルフ, 競技ゴルフ, SG分析, スコア分析, ゴルフ上達, ゴルフアプリ, 散布図, 距離別SG" />
        <meta name="robots" content="index, follow" />
        <link rel="canonical" href="https://sg-tracker-prod.web.app/" />

        {/* Open Graph / Facebook */}
        <meta property="og:type" content="website" />
        <meta property="og:url" content="https://sg-tracker-prod.web.app/" />
        <meta property="og:title" content="SG Tracker | 競技ゴルファーのためのSG分析ウェブアプリ" />
        <meta property="og:description" content="SG Tracker（SGトラッカー／ストロークスゲインドトラッカー）は競技ゴルファーのためのStrokes Gained分析ウェブアプリ。ゴルフの弱点を数値化し効率的なスコアアップを実現。" />
        <meta property="og:image" content="https://sg-tracker-prod.web.app/SGTan.png" />

        {/* Twitter */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:url" content="https://sg-tracker-prod.web.app/" />
        <meta name="twitter:title" content="SG Tracker | 競技ゴルファーのためのSG分析ウェブアプリ" />
        <meta name="twitter:description" content="SG Tracker（SGトラッカー／ストロークスゲインドトラッカー）は競技ゴルファーのためのStrokes Gained分析ウェブアプリ。ゴルフの弱点を数値化し効率的なスコアアップを実現。" />
        <meta name="twitter:image" content="https://sg-tracker-prod.web.app/SGTan.png" />
      </Helmet>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(webAppSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(orgSchema) }} />

      {/* Header */}
      <header className="landing-header">
        <div className="landing-header-inner">
          <Link to="/" className="landing-logo">
            <div className="landing-logo-icon"><img src="/SGTan.png" alt="SG Tracker Logo" /></div>
            <div className="landing-logo-text-wrap">
              <div className="landing-logo-text">SG Tracker</div>
              <div className="landing-logo-subtitle">Strokes Gained Tracker</div>
            </div>
          </Link>
          <nav className="landing-nav">
            <Link to="/" className="landing-nav-link active" onClick={() => window.scrollTo(0, 0)}>ホーム</Link>
            <a href="#features" className="landing-nav-link">機能</a>
            <Link to="/login" className="landing-nav-link">ログイン</Link>
            <Link to="/signup" className="landing-nav-cta">無料登録</Link>
          </nav>
        </div>
      </header>

      {/* Hero Section */}
      <section className="landing-hero">
        <div className="landing-hero-content">
          <div className="landing-hero-badge">
            <span className="landing-hero-badge-icon">
              <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </span>
            <span>PGAツアーで使用される分析手法</span>
          </div>
          <h1 className="landing-hero-title">
            ゴルフの<span className="landing-hero-title-highlight">弱点</span>を<br />データで可視化
          </h1>
          <p className="landing-hero-subtitle">
            Strokes Gained分析で、あなたのゴルフの本当の改善ポイントを発見。
            感覚ではなくデータに基づいた効率的なスコアアップを実現します。
          </p>
          <div className="landing-hero-stats">
            <div className="landing-hero-stat">
              <div className="landing-hero-stat-value">5+</div>
              <div className="landing-hero-stat-label">カテゴリ分析</div>
            </div>
            <div className="landing-hero-stat">
              <div className="landing-hero-stat-value">100%</div>
              <div className="landing-hero-stat-label">データドリブン</div>
            </div>
            <div className="landing-hero-stat">
              <div className="landing-hero-stat-value">無料</div>
              <div className="landing-hero-stat-label">で利用可能</div>
            </div>
          </div>
          <div className="landing-hero-cta">
            <Link to="/signup" className="landing-hero-cta-primary">
              無料で始める
              <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M17 8l4 4m0 0l-4 4m4-4H3" />
              </svg>
            </Link>
            <a href="#features" className="landing-hero-cta-secondary">詳しく見る</a>
          </div>
        </div>
        <div className="landing-hero-visual">
          <div className="landing-hero-mockup">
            <div className="landing-hero-mockup-content">
              <div className="landing-hero-mockup-header">
                <div className="landing-hero-mockup-icon"><img src="/SGTan.png" alt="SG Tracker" /></div>
                <div>
                  <div className="landing-hero-mockup-title">あなたのSGデータ</div>
                  <div className="landing-hero-mockup-subtitle">直近10ラウンドの平均</div>
                </div>
              </div>
              <div className="landing-hero-mockup-stats">
                <div className="landing-hero-mockup-stat">
                  <div className="landing-hero-mockup-stat-label">SG: Putting</div>
                  <div className="landing-hero-mockup-stat-value positive">+0.85</div>
                </div>
                <div className="landing-hero-mockup-stat">
                  <div className="landing-hero-mockup-stat-label">SG: Approach</div>
                  <div className="landing-hero-mockup-stat-value negative">-1.23</div>
                </div>
                <div className="landing-hero-mockup-stat">
                  <div className="landing-hero-mockup-stat-label">SG: Tee</div>
                  <div className="landing-hero-mockup-stat-value positive">+0.42</div>
                </div>
                <div className="landing-hero-mockup-stat">
                  <div className="landing-hero-mockup-stat-label">SG: Recovery</div>
                  <div className="landing-hero-mockup-stat-value negative">-0.18</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="landing-section landing-features" id="features">
        <div className="landing-section-inner">
          <div className="landing-section-header">
            <span className="landing-section-label">機能紹介</span>
            <h2 className="landing-section-title">SG Trackerでできること</h2>
            <p className="landing-section-subtitle">
              プロも使う分析手法を、アマチュアでも簡単に活用できる多彩な機能
            </p>
          </div>
          <div className="landing-features-grid">
            <article className="landing-feature-card">
              <div className="landing-feature-icon blue">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75">
                  <path strokeLinecap="round" strokeLinejoin="round"
                    d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
                </svg>
              </div>
              <h3 className="landing-feature-title">5カテゴリSG分析</h3>
              <p className="landing-feature-description">Tee、Approach、Around、Recovery、Puttingの5カテゴリで詳細分析。</p>
            </article>
            <article className="landing-feature-card">
              <div className="landing-feature-icon green">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75">
                  <path strokeLinecap="round" strokeLinejoin="round"
                    d="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5M9 11.25v1.5M12 9v3.75m3-6v6" />
                </svg>
              </div>
              <h3 className="landing-feature-title">散布図分析</h3>
              <p className="landing-feature-description">ショットの分布を視覚的に把握。傾向やばらつきを直感的に理解。</p>
            </article>
            <article className="landing-feature-card">
              <div className="landing-feature-icon purple">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75">
                  <path strokeLinecap="round" strokeLinejoin="round"
                    d="M7.5 14.25v2.25m3-4.5v4.5m3-6.75v6.75m3-9v9M6 20.25h12A2.25 2.25 0 0020.25 18V6A2.25 2.25 0 0018 3.75H6A2.25 2.25 0 003.75 6v12A2.25 2.25 0 006 20.25z" />
                </svg>
              </div>
              <h3 className="landing-feature-title">距離別SG分析</h3>
              <p className="landing-feature-description">残り距離ごとのSG値を分析。苦手な距離帯を特定して重点練習。</p>
            </article>
            <article className="landing-feature-card">
              <div className="landing-feature-icon orange">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75">
                  <path strokeLinecap="round" strokeLinejoin="round"
                    d="M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941" />
                </svg>
              </div>
              <h3 className="landing-feature-title">トレンド分析</h3>
              <p className="landing-feature-description">過去のデータ推移をグラフで可視化。成長の軌跡を確認。</p>
            </article>
            <article className="landing-feature-card">
              <div className="landing-feature-icon cyan">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75">
                  <path strokeLinecap="round" strokeLinejoin="round"
                    d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25zM6.75 12h.008v.008H6.75V12zm0 3h.008v.008H6.75V15zm0 3h.008v.008H6.75V18z" />
                </svg>
              </div>
              <h3 className="landing-feature-title">簡単ショット記録</h3>
              <p className="landing-feature-description">ラウンド中に素早く記録。自動計算で手間なく分析開始。</p>
            </article>
            <article className="landing-feature-card">
              <div className="landing-feature-icon pink">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="landing-feature-title">練習記録</h3>
              <p className="landing-feature-description">レンジやショートゲーム練習も記録。練習効果を可視化。</p>
            </article>
            <article className="landing-feature-card">
              <div className="landing-feature-icon indigo">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75">
                  <path strokeLinecap="round" strokeLinejoin="round"
                    d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z" />
                </svg>
              </div>
              <h3 className="landing-feature-title">グループ機能</h3>
              <p className="landing-feature-description">仲間とグループを作成。ランキングや比較でモチベーションUP。</p>
            </article>
            <article className="landing-feature-card">
              <div className="landing-feature-icon teal">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.75">
                  <path strokeLinecap="round" strokeLinejoin="round"
                    d="M10.5 1.5H8.25A2.25 2.25 0 006 3.75v16.5a2.25 2.25 0 002.25 2.25h7.5A2.25 2.25 0 0018 20.25V3.75a2.25 2.25 0 00-2.25-2.25H13.5m-3 0V3h3V1.5m-3 0h3m-3 18.75h3" />
                </svg>
              </div>
              <h3 className="landing-feature-title">マルチデバイス対応</h3>
              <p className="landing-feature-description">スマホ、タブレット、PCどれでも快適に利用可能。</p>
            </article>
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section className="landing-section landing-how-it-works" id="how-it-works">
        <div className="landing-section-inner landing-how-it-works-inner">
          <div className="landing-section-header">
            <span className="landing-section-label">使い方</span>
            <h2 className="landing-section-title">3ステップで始める</h2>
            <p className="landing-section-subtitle">アカウント作成から分析まで、簡単に始められます</p>
          </div>
          <div className="landing-steps-container">
            <div className="landing-step-item">
              <div className="landing-step-number">1</div>
              <div className="landing-step-content">
                <h3>アカウント作成</h3>
                <p>メールアドレスまたはGoogleアカウントで無料登録。わずか30秒で始められます。</p>
              </div>
            </div>
            <div className="landing-step-item">
              <div className="landing-step-number">2</div>
              <div className="landing-step-content">
                <h3>ラウンドを記録</h3>
                <p>ラウンド中にショットを記録するだけ。距離やライ、結果を入力すると自動でSG値が計算されます。</p>
              </div>
            </div>
            <div className="landing-step-item">
              <div className="landing-step-number">3</div>
              <div className="landing-step-content">
                <h3>分析結果を確認</h3>
                <p>ダッシュボードでSG分析結果をチェック。散布図や距離別分析で改善ポイントが一目瞭然。</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Testimonials Section */}
      <section className="landing-section landing-testimonials" id="testimonials">
        <div className="landing-section-inner">
          <div className="landing-section-header">
            <span className="landing-section-label">利用者の声</span>
            <h2 className="landing-section-title">ユーザーからの評価</h2>
            <p className="landing-section-subtitle">SG Trackerを使って上達した方々の声をご紹介</p>
          </div>
          <div className="landing-testimonials-grid">
            <article className="landing-testimonial-card">
              <svg className="landing-testimonial-quote-icon" fill="currentColor" viewBox="0 0 24 24">
                <path d="M14.017 21v-7.391c0-5.704 3.731-9.57 8.983-10.609l.995 2.151c-2.432.917-3.995 3.638-3.995 5.849h4v10h-9.983zm-14.017 0v-7.391c0-5.704 3.748-9.57 9-10.609l.996 2.151c-2.433.917-3.996 3.638-3.996 5.849h3.983v10h-9.983z" />
              </svg>
              <p className="landing-testimonial-quote">
                漠然と「アプローチが苦手」と思っていましたが、分析したら実はパッティングでスコアを落としていることが判明。練習の優先順位が明確になりました。
              </p>
              <div className="landing-testimonial-author">
                <div className="landing-testimonial-avatar">T</div>
                <div>
                  <div className="landing-testimonial-name">田中さん</div>
                  <div className="landing-testimonial-role">アベレージ90台 → 80台達成</div>
                </div>
              </div>
            </article>
            <article className="landing-testimonial-card">
              <svg className="landing-testimonial-quote-icon" fill="currentColor" viewBox="0 0 24 24">
                <path d="M14.017 21v-7.391c0-5.704 3.731-9.57 8.983-10.609l.995 2.151c-2.432.917-3.995 3.638-3.995 5.849h4v10h-9.983zm-14.017 0v-7.391c0-5.704 3.748-9.57 9-10.609l.996 2.151c-2.433.917-3.996 3.638-3.996 5.849h3.983v10h-9.983z" />
              </svg>
              <p className="landing-testimonial-quote">
                距離別のSG分析で100-150ヤードの精度が悪いことがわかり、その距離を集中練習。3ヶ月でアプローチのSGが大幅改善しました。
              </p>
              <div className="landing-testimonial-author">
                <div className="landing-testimonial-avatar">S</div>
                <div>
                  <div className="landing-testimonial-name">佐藤さん</div>
                  <div className="landing-testimonial-role">ハンデ15 → 10達成</div>
                </div>
              </div>
            </article>
            <article className="landing-testimonial-card">
              <svg className="landing-testimonial-quote-icon" fill="currentColor" viewBox="0 0 24 24">
                <path d="M14.017 21v-7.391c0-5.704 3.731-9.57 8.983-10.609l.995 2.151c-2.432.917-3.995 3.638-3.995 5.849h4v10h-9.983zm-14.017 0v-7.391c0-5.704 3.748-9.57 9-10.609l.996 2.151c-2.433.917-3.996 3.638-3.996 5.849h3.983v10h-9.983z" />
              </svg>
              <p className="landing-testimonial-quote">
                グループ機能で仲間と競い合えるのが楽しい！ランキングを見るとモチベーションが上がります。データで語れるのも面白い。
              </p>
              <div className="landing-testimonial-author">
                <div className="landing-testimonial-avatar">M</div>
                <div>
                  <div className="landing-testimonial-name">山田さん</div>
                  <div className="landing-testimonial-role">週末ゴルファー</div>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="landing-cta">
        <div className="landing-cta-inner">
          <h2 className="landing-cta-title">今すぐ始めよう</h2>
          <p className="landing-cta-subtitle">データドリブンなゴルフ上達を、無料で体験してみませんか？</p>
          <div className="landing-cta-buttons">
            <Link to="/signup" className="landing-cta-btn-primary">無料アカウント作成</Link>
            <Link to="/login" className="landing-cta-btn-secondary">ログイン</Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <div className="landing-footer-brand">
            <div className="landing-footer-brand-icon"><img src="/logo-512.png" alt="SG Tracker Logo" /></div>
            <div className="landing-footer-brand-text">Strokes Gained Tracker</div>
          </div>
          <div className="landing-footer-links">
            <Link to="/" className="landing-footer-link">ホーム</Link>
            <a href="#features" className="landing-footer-link">機能</a>
            <Link to="/login" className="landing-footer-link">ログイン</Link>
            <Link to="/signup" className="landing-footer-link">サインアップ</Link>
            <a href="/privacy-policy.html" className="landing-footer-link">プライバシー ポリシー</a>
            <a href="/terms-of-service.html" className="landing-footer-link">利用規約</a>
          </div>
          <div className="landing-footer-copyright">© 2025 Strokes Gained Tracker. All rights reserved.</div>
        </div>
      </footer>
    </div>
  );
}

export default Landing;
