import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import apiClient from '../lib/apiClient';
import 'bootstrap-icons/font/bootstrap-icons.css';
import './Handicap.css';

interface Differential {
  round_id: string;
  played_at: string;
  course_name?: string;
  adjusted_gross_score: number;
  course_rating: number;
  slope_rating: number;
  pcc: number;
  differential: number;
  used?: boolean;
}

interface HandicapResponse {
  user_id: string;
  display_name: string;
  handicap_index: number | null;
  handicap_index_display: string | null;
  rounds_eligible: number;
  rounds_used: number;
  differentials: Differential[];
  rules: string;
}

export default function MemberHandicap() {
  const { groupId, userId } = useParams<{ groupId: string; userId: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<HandicapResponse | null>(null);

  useEffect(() => {
    if (!userId) return;

    (async () => {
      try {
        setLoading(true);
        const params = groupId ? { group_id: groupId } : {};
        const res = await apiClient.get(`/rounds/stats/handicap/${userId}`, { params });
        setData(res.data);
      } catch (e) {
        console.error('Failed to fetch handicap:', e);
      } finally {
        setLoading(false);
      }
    })();
  }, [userId, groupId]);

  const handleBack = () => {
    if (groupId) {
      navigate(`/groups/${groupId}/rankings`);
    } else {
      navigate(-1);
    }
  };

  if (loading) {
    return (
      <div className="handicap-shell">
        <div className="handicap-header">
          <button type="button" className="pill-button" onClick={handleBack}>
            <i className="bi bi-arrow-left-short" aria-hidden="true" />
            <span>戻る</span>
          </button>
        </div>
        <p>読み込み中...</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="handicap-shell">
        <div className="handicap-header">
          <button type="button" className="pill-button" onClick={handleBack}>
            <i className="bi bi-arrow-left-short" aria-hidden="true" />
            <span>戻る</span>
          </button>
        </div>
        <p>ハンディキャップを計算できませんでした。</p>
      </div>
    );
  }

  const used = data.differentials.filter(d => d.used);
  const notUsed = data.differentials.filter(d => !d.used);

  return (
    <div className="handicap-shell">
      <header className="handicap-header">
        <button type="button" className="pill-button" onClick={handleBack} style={{ marginBottom: '0.75rem' }}>
          <i className="bi bi-arrow-left-short" aria-hidden="true" />
          <span>戻る</span>
        </button>
        <h1>{data.display_name}のハンディキャップ</h1>
        <p>WHS (R&A/USGA) 準拠</p>
      </header>

      <section className="handicap-summary">
        <article className="hc-card">
          <h3>ハンディキャップ指数</h3>
          <p className="hc-index">{data.handicap_index_display ?? '—'}</p>
          <p className="hc-meta">採用 {data.rounds_used} / 直近 {data.rounds_eligible} スコア</p>
        </article>
        <article className="hc-card">
          <h3>計算方法</h3>
          <p className="hc-rule">
            Score Differential = (113 / SR) × (スコア - CR)
            <br />
            直近20ラウンドのうち最良{data.rounds_used}個の平均
          </p>
        </article>
      </section>

      <section className="hc-list">
        <h2>採用スコア ({used.length}件)</h2>
        {used.length > 0 ? (
          <>
            <table className="hc-table hc-table--desktop" aria-label="採用スコア">
              <thead>
                <tr>
                  <th>日付</th>
                  <th>コース</th>
                  <th>スコア</th>
                  <th>CR</th>
                  <th>SR</th>
                  <th>Diff</th>
                </tr>
              </thead>
              <tbody>
                {used.map((d) => (
                  <tr key={d.round_id} className="row-used">
                    <td>{d.played_at.split('T')[0]}</td>
                    <td>{d.course_name || '-'}</td>
                    <td>{d.adjusted_gross_score}</td>
                    <td>{d.course_rating.toFixed(1)}</td>
                    <td>{d.slope_rating}</td>
                    <td className="diff">{d.differential >= 0 ? '+' : ''}{d.differential.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="hc-cards hc-cards--mobile">
              {used.map((d) => (
                <article key={d.round_id} className="hc-card-mobile hc-card-mobile--used">
                  <div className="hc-card-row">
                    <span className="hc-card-label">日付</span>
                    <span className="hc-card-value">{d.played_at.split('T')[0]}</span>
                  </div>
                  <div className="hc-card-row">
                    <span className="hc-card-label">コース</span>
                    <span className="hc-card-value">{d.course_name || '-'}</span>
                  </div>
                  <div className="hc-card-row">
                    <span className="hc-card-label">スコア</span>
                    <span className="hc-card-value">{d.adjusted_gross_score}</span>
                  </div>
                  <div className="hc-card-row">
                    <span className="hc-card-label">CR / SR</span>
                    <span className="hc-card-value">{d.course_rating.toFixed(1)} / {d.slope_rating}</span>
                  </div>
                  <div className="hc-card-row">
                    <span className="hc-card-label">Diff</span>
                    <span className="hc-card-value hc-card-diff">{d.differential >= 0 ? '+' : ''}{d.differential.toFixed(1)}</span>
                  </div>
                </article>
              ))}
            </div>
          </>
        ) : (
          <p className="hc-meta">採用されたラウンドはありません</p>
        )}

        {notUsed.length > 0 && (
          <>
            <h2 style={{ marginTop: '1.5rem' }}>未採用スコア ({notUsed.length}件)</h2>
            <table className="hc-table hc-table--desktop" aria-label="未採用スコア">
              <thead>
                <tr>
                  <th>日付</th>
                  <th>コース</th>
                  <th>スコア</th>
                  <th>CR</th>
                  <th>SR</th>
                  <th>Diff</th>
                </tr>
              </thead>
              <tbody>
                {notUsed.map((d) => (
                  <tr key={d.round_id}>
                    <td>{d.played_at.split('T')[0]}</td>
                    <td>{d.course_name || '-'}</td>
                    <td>{d.adjusted_gross_score}</td>
                    <td>{d.course_rating.toFixed(1)}</td>
                    <td>{d.slope_rating}</td>
                    <td className="diff">{d.differential >= 0 ? '+' : ''}{d.differential.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="hc-cards hc-cards--mobile">
              {notUsed.map((d) => (
                <article key={d.round_id} className="hc-card-mobile">
                  <div className="hc-card-row">
                    <span className="hc-card-label">日付</span>
                    <span className="hc-card-value">{d.played_at.split('T')[0]}</span>
                  </div>
                  <div className="hc-card-row">
                    <span className="hc-card-label">コース</span>
                    <span className="hc-card-value">{d.course_name || '-'}</span>
                  </div>
                  <div className="hc-card-row">
                    <span className="hc-card-label">スコア</span>
                    <span className="hc-card-value">{d.adjusted_gross_score}</span>
                  </div>
                  <div className="hc-card-row">
                    <span className="hc-card-label">CR / SR</span>
                    <span className="hc-card-value">{d.course_rating.toFixed(1)} / {d.slope_rating}</span>
                  </div>
                  <div className="hc-card-row">
                    <span className="hc-card-label">Diff</span>
                    <span className="hc-card-value hc-card-diff">{d.differential >= 0 ? '+' : ''}{d.differential.toFixed(1)}</span>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
