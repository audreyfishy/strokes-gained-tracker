import { useCallback, useEffect, useState } from 'react';
import apiClient from '../lib/apiClient';
import { useModal } from '../components/ModalContext';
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
  adjusted_from_total?: boolean;
}

interface MissingRoundInfo {
  round_id: string;
  played_at?: string | null;
  course_name?: string | null;
  missing_fields: string[];
}

interface HandicapResponse {
  handicap_index: number | null;
  handicap_index_display: string | null;
  rounds_eligible: number;
  rounds_used: number;
  differentials: Differential[];
  missing_rounds?: MissingRoundInfo[];
  rules: string;
}

export default function Handicap() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<HandicapResponse | null>(null);
  const [editValues, setEditValues] = useState<Record<string, {
    course_rating?: number | '';
    slope_rating?: number | '';
    adjusted_gross_score?: number | '';
  }>>({});
  const [savingIds, setSavingIds] = useState<Set<string>>(new Set());
  const [showHelp, setShowHelp] = useState(false);
  const [editingRoundId, setEditingRoundId] = useState<string | null>(null);
  const { showModal } = useModal();

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiClient.get('/rounds/stats/handicap');
      console.log('=== Handicap data fetched ===');
      console.log('Response:', res.data);
      console.log('Missing rounds:', res.data.missing_rounds);
      setData(res.data);
    } catch (e) {
      console.error('Failed to fetch handicap data:', e);
      // noop
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSave = useCallback(async (roundId: string) => {
    console.log('=== handleSave called ===');
    console.log('roundId:', roundId);
    console.log('editValues:', editValues);

    const payload = editValues[roundId] || {};
    console.log('payload for round:', payload);

    const body: any = {};

    // 数値に変換
    if (payload.course_rating !== undefined && payload.course_rating !== '') {
      body.course_rating = Number(payload.course_rating);
    }
    if (payload.slope_rating !== undefined && payload.slope_rating !== '') {
      body.slope_rating = Number(payload.slope_rating);
    }
    if (payload.adjusted_gross_score !== undefined && payload.adjusted_gross_score !== '') {
      body.adjusted_gross_score = Number(payload.adjusted_gross_score);
    }

    console.log('body to send:', body);

    // 値がない場合は何もしない
    if (Object.keys(body).length === 0) {
      showModal({
        type: 'warning',
        title: '入力エラー',
        message: '保存する値を入力してください',
      });
      return;
    }

    setSavingIds((prev) => new Set(prev).add(roundId));
    try {
      console.log('Sending PATCH request to:', `/rounds/handicap/${roundId}`);
      const response = await apiClient.patch(`/rounds/handicap/${roundId}`, body);
      console.log('Save response:', response.data);

      // 保存成功後、編集値をクリアしてデータを再取得
      setEditValues((prev) => {
        const next = { ...prev };
        delete next[roundId];
        return next;
      });
      setEditingRoundId(null);
      await fetchData();

      showModal({
        type: 'info',
        title: '保存完了',
        message: '保存しました',
      });
    } catch (error: any) {
      console.error('保存エラー:', error);
      console.error('Error response:', error.response);
      const message = error.response?.data?.detail || '保存に失敗しました';
      showModal({
        type: 'error',
        title: '保存エラー',
        message: message,
      });
    } finally {
      setSavingIds((prev) => {
        const next = new Set(prev);
        next.delete(roundId);
        return next;
      });
    }
  }, [editValues, fetchData, showModal]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  if (loading) {
    return <div className="handicap-shell"><p>読み込み中...</p></div>;
  }

  if (!data) {
    return <div className="handicap-shell"><p>ハンディキャップを計算できませんでした。</p></div>;
  }

  const used = data.differentials.filter(d => d.used);
  const notUsed = data.differentials.filter(d => !d.used);

  return (
    <div className="handicap-shell">
      <header className="handicap-header">
        <h1>ハンディキャップ</h1>
        <p>WHS (R&A/USGA) 準拠</p>
      </header>

      <section className="handicap-summary">
        <article className="hc-card">
          <h3>ハンディキャップ指数</h3>
          <p className="hc-index">{data.handicap_index_display ?? '—'}</p>
          <p className="hc-meta">採用 {data.rounds_used} / 直近 {data.rounds_eligible} スコア</p>
        </article>
        <article className="hc-card">
          <h3>ルール</h3>
          <p className="hc-rule">{data.rules}</p>
        </article>
      </section>

      <section className="hc-list">
        <h2>採用スコア</h2>
        {/* Desktop table */}
        <table className="hc-table hc-table--desktop" aria-label="採用スコア">
          <thead>
            <tr>
              <th>日付</th>
              <th>コース</th>
              <th>調整後グロス</th>
              <th>CR</th>
              <th>Slope</th>
              <th>PCC</th>
              <th>差分</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {used.map((d) => {
              const isEditing = editingRoundId === d.round_id;
              return (
                <tr key={d.round_id} className="row-used">
                  <td>{d.played_at.split('T')[0]}</td>
                  <td>{d.course_name || '-'}</td>
                  <td>
                    {isEditing ? (
                      <input
                        type="number"
                        inputMode="numeric"
                        value={editValues[d.round_id]?.adjusted_gross_score ?? d.adjusted_gross_score}
                        onChange={(e) => setEditValues((prev) => ({
                          ...prev,
                          [d.round_id]: { ...prev[d.round_id], adjusted_gross_score: e.target.value === '' ? '' : Number(e.target.value) },
                        }))}
                        placeholder="空欄で自動計算"
                      />
                    ) : d.adjusted_gross_score}
                  </td>
                  <td>
                    {isEditing ? (
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.1"
                        value={editValues[d.round_id]?.course_rating ?? d.course_rating}
                        onChange={(e) => setEditValues((prev) => ({
                          ...prev,
                          [d.round_id]: { ...prev[d.round_id], course_rating: e.target.value === '' ? '' : Number(e.target.value) },
                        }))}
                      />
                    ) : d.course_rating.toFixed(1)}
                  </td>
                  <td>
                    {isEditing ? (
                      <input
                        type="number"
                        inputMode="numeric"
                        value={editValues[d.round_id]?.slope_rating ?? d.slope_rating}
                        onChange={(e) => setEditValues((prev) => ({
                          ...prev,
                          [d.round_id]: { ...prev[d.round_id], slope_rating: e.target.value === '' ? '' : Number(e.target.value) },
                        }))}
                      />
                    ) : d.slope_rating}
                  </td>
                  <td>{d.pcc.toFixed(1)}</td>
                  <td className="diff">{d.differential.toFixed(1)}</td>
                  <td>
                    {isEditing ? (
                      <>
                        <button
                          type="button"
                          className="btn-sm btn-primary"
                          onClick={() => handleSave(d.round_id)}
                          disabled={savingIds.has(d.round_id)}
                        >
                          {savingIds.has(d.round_id) ? '保存中…' : '保存'}
                        </button>
                        <button
                          type="button"
                          className="btn-sm btn-secondary"
                          onClick={() => {
                            setEditingRoundId(null);
                            setEditValues((prev) => {
                              const next = { ...prev };
                              delete next[d.round_id];
                              return next;
                            });
                          }}
                          disabled={savingIds.has(d.round_id)}
                        >
                          キャンセル
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="btn-sm btn-secondary"
                        onClick={() => setEditingRoundId(d.round_id)}
                      >
                        編集
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {/* Mobile cards */}
        <div className="hc-cards--mobile">
          {used.map((d) => {
            const isEditing = editingRoundId === d.round_id;
            return (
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
                  <span className="hc-card-label">調整後グロス</span>
                  {isEditing ? (
                    <input
                      type="number"
                      inputMode="numeric"
                      className="hc-card-input"
                      value={editValues[d.round_id]?.adjusted_gross_score ?? d.adjusted_gross_score}
                      onChange={(e) => setEditValues((prev) => ({
                        ...prev,
                        [d.round_id]: { ...prev[d.round_id], adjusted_gross_score: e.target.value === '' ? '' : Number(e.target.value) },
                      }))}
                      placeholder="空欄で自動計算"
                    />
                  ) : (
                    <span className="hc-card-value">{d.adjusted_gross_score}</span>
                  )}
                </div>
                <div className="hc-card-row">
                  <span className="hc-card-label">CR</span>
                  {isEditing ? (
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.1"
                      className="hc-card-input"
                      value={editValues[d.round_id]?.course_rating ?? d.course_rating}
                      onChange={(e) => setEditValues((prev) => ({
                        ...prev,
                        [d.round_id]: { ...prev[d.round_id], course_rating: e.target.value === '' ? '' : Number(e.target.value) },
                      }))}
                    />
                  ) : (
                    <span className="hc-card-value">{d.course_rating.toFixed(1)}</span>
                  )}
                </div>
                <div className="hc-card-row">
                  <span className="hc-card-label">Slope</span>
                  {isEditing ? (
                    <input
                      type="number"
                      inputMode="numeric"
                      className="hc-card-input"
                      value={editValues[d.round_id]?.slope_rating ?? d.slope_rating}
                      onChange={(e) => setEditValues((prev) => ({
                        ...prev,
                        [d.round_id]: { ...prev[d.round_id], slope_rating: e.target.value === '' ? '' : Number(e.target.value) },
                      }))}
                    />
                  ) : (
                    <span className="hc-card-value">{d.slope_rating}</span>
                  )}
                </div>
                <div className="hc-card-row">
                  <span className="hc-card-label">PCC</span>
                  <span className="hc-card-value">{d.pcc.toFixed(1)}</span>
                </div>
                <div className="hc-card-row">
                  <span className="hc-card-label">差分</span>
                  <span className="hc-card-diff">{d.differential.toFixed(1)}</span>
                </div>
                <div className="hc-card-actions">
                  {isEditing ? (
                    <>
                      <button
                        type="button"
                        className="btn-primary btn-full-mobile"
                        onClick={() => handleSave(d.round_id)}
                        disabled={savingIds.has(d.round_id)}
                      >
                        {savingIds.has(d.round_id) ? '保存中…' : '保存'}
                      </button>
                      <button
                        type="button"
                        className="btn-secondary btn-full-mobile"
                        onClick={() => {
                          setEditingRoundId(null);
                          setEditValues((prev) => {
                            const next = { ...prev };
                            delete next[d.round_id];
                            return next;
                          });
                        }}
                        disabled={savingIds.has(d.round_id)}
                        style={{ marginTop: '0.5rem' }}
                      >
                        キャンセル
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn-secondary btn-full-mobile"
                      onClick={() => setEditingRoundId(d.round_id)}
                    >
                      編集
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {notUsed.length > 0 && (
          <>
            <h2>未採用スコア</h2>
            {/* Desktop table */}
            <table className="hc-table hc-table--desktop" aria-label="未採用スコア">
              <thead>
                <tr>
                  <th>日付</th>
                  <th>コース</th>
                  <th>調整後グロス</th>
                  <th>CR</th>
                  <th>Slope</th>
                  <th>PCC</th>
                  <th>差分</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {notUsed.map((d) => {
                  const isEditing = editingRoundId === d.round_id;
                  return (
                    <tr key={d.round_id}>
                      <td>{d.played_at.split('T')[0]}</td>
                      <td>{d.course_name || '-'}</td>
                      <td>
                        {isEditing ? (
                          <input
                            type="number"
                            inputMode="numeric"
                            value={editValues[d.round_id]?.adjusted_gross_score ?? d.adjusted_gross_score}
                            onChange={(e) => setEditValues((prev) => ({
                              ...prev,
                              [d.round_id]: { ...prev[d.round_id], adjusted_gross_score: e.target.value === '' ? '' : Number(e.target.value) },
                            }))}
                            placeholder="空欄で自動計算"
                          />
                        ) : d.adjusted_gross_score}
                      </td>
                      <td>
                        {isEditing ? (
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.1"
                            value={editValues[d.round_id]?.course_rating ?? d.course_rating}
                            onChange={(e) => setEditValues((prev) => ({
                              ...prev,
                              [d.round_id]: { ...prev[d.round_id], course_rating: e.target.value === '' ? '' : Number(e.target.value) },
                            }))}
                          />
                        ) : d.course_rating.toFixed(1)}
                      </td>
                      <td>
                        {isEditing ? (
                          <input
                            type="number"
                            inputMode="numeric"
                            value={editValues[d.round_id]?.slope_rating ?? d.slope_rating}
                            onChange={(e) => setEditValues((prev) => ({
                              ...prev,
                              [d.round_id]: { ...prev[d.round_id], slope_rating: e.target.value === '' ? '' : Number(e.target.value) },
                            }))}
                          />
                        ) : d.slope_rating}
                      </td>
                      <td>{d.pcc.toFixed(1)}</td>
                      <td className="diff">{d.differential.toFixed(1)}</td>
                      <td>
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              className="btn-sm btn-primary"
                              onClick={() => handleSave(d.round_id)}
                              disabled={savingIds.has(d.round_id)}
                            >
                              {savingIds.has(d.round_id) ? '保存中…' : '保存'}
                            </button>
                            <button
                              type="button"
                              className="btn-sm btn-secondary"
                              onClick={() => {
                                setEditingRoundId(null);
                                setEditValues((prev) => {
                                  const next = { ...prev };
                                  delete next[d.round_id];
                                  return next;
                                });
                              }}
                              disabled={savingIds.has(d.round_id)}
                            >
                              キャンセル
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="btn-sm btn-secondary"
                            onClick={() => setEditingRoundId(d.round_id)}
                          >
                            編集
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {/* Mobile cards */}
            <div className="hc-cards--mobile">
              {notUsed.map((d) => {
                const isEditing = editingRoundId === d.round_id;
                return (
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
                      <span className="hc-card-label">調整後グロス</span>
                      {isEditing ? (
                        <input
                          className="hc-card-input"
                          type="number"
                          inputMode="numeric"
                          value={editValues[d.round_id]?.adjusted_gross_score ?? d.adjusted_gross_score}
                          onChange={(e) => setEditValues((prev) => ({
                            ...prev,
                            [d.round_id]: { ...prev[d.round_id], adjusted_gross_score: e.target.value === '' ? '' : Number(e.target.value) },
                          }))}
                          placeholder="空欄で自動計算"
                        />
                      ) : (
                        <span className="hc-card-value">{d.adjusted_gross_score}</span>
                      )}
                    </div>
                    <div className="hc-card-row">
                      <span className="hc-card-label">CR</span>
                      {isEditing ? (
                        <input
                          className="hc-card-input"
                          type="number"
                          inputMode="decimal"
                          step="0.1"
                          value={editValues[d.round_id]?.course_rating ?? d.course_rating}
                          onChange={(e) => setEditValues((prev) => ({
                            ...prev,
                            [d.round_id]: { ...prev[d.round_id], course_rating: e.target.value === '' ? '' : Number(e.target.value) },
                          }))}
                        />
                      ) : (
                        <span className="hc-card-value">{d.course_rating.toFixed(1)}</span>
                      )}
                    </div>
                    <div className="hc-card-row">
                      <span className="hc-card-label">Slope</span>
                      {isEditing ? (
                        <input
                          className="hc-card-input"
                          type="number"
                          inputMode="numeric"
                          value={editValues[d.round_id]?.slope_rating ?? d.slope_rating}
                          onChange={(e) => setEditValues((prev) => ({
                            ...prev,
                            [d.round_id]: { ...prev[d.round_id], slope_rating: e.target.value === '' ? '' : Number(e.target.value) },
                          }))}
                        />
                      ) : (
                        <span className="hc-card-value">{d.slope_rating}</span>
                      )}
                    </div>
                    <div className="hc-card-row">
                      <span className="hc-card-label">PCC</span>
                      <span className="hc-card-value">{d.pcc.toFixed(1)}</span>
                    </div>
                    <div className="hc-card-row">
                      <span className="hc-card-label">差分</span>
                      <span className="hc-card-diff">{d.differential.toFixed(1)}</span>
                    </div>
                    <div className="hc-card-actions">
                      {isEditing ? (
                        <>
                          <button
                            className="btn btn-primary btn-full-mobile"
                            onClick={() => handleSave(d.round_id)}
                            disabled={savingIds.has(d.round_id)}
                          >
                            {savingIds.has(d.round_id) ? '保存中...' : '保存'}
                          </button>
                          <button
                            className="btn btn-secondary btn-full-mobile"
                            onClick={() => {
                              setEditingRoundId(null);
                              setEditValues((prev) => {
                                const newValues = { ...prev };
                                delete newValues[d.round_id];
                                return newValues;
                              });
                            }}
                            disabled={savingIds.has(d.round_id)}
                          >
                            キャンセル
                          </button>
                        </>
                      ) : (
                        <button
                          className="btn btn-secondary btn-full-mobile"
                          onClick={() => setEditingRoundId(d.round_id)}
                        >
                          編集
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}

        {data.missing_rounds && data.missing_rounds.length > 0 && (
          <section className="hc-list" style={{ marginTop: '1.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
              <h2 style={{ margin: 0 }}>計算に必要な情報が不足しているラウンド</h2>
              <button
                type="button"
                className="help-btn"
                onClick={() => setShowHelp(!showHelp)}
                aria-label="ヘルプを表示"
                title="ヘルプを表示"
              >
                ?
              </button>
            </div>
            {showHelp && (
              <div className="hc-info-box">
                <h4>📖 ハンディキャップ計算に必要な情報</h4>
                <ul>
                  <li><strong>CR (Course Rating)</strong> <span className="required-badge">必須</span>: コースの難易度を示す数値。スクラッチゴルファー（ハンディキャップ0）の想定スコア。通常はパーと同じかそれに近い値（例: 72.5）</li>
                  <li><strong>SR (Slope Rating)</strong> <span className="required-badge">必須</span>: 一般ゴルファーにとっての相対的な難易度。113が標準で、難しいコースほど大きい数値（範囲: 55-155）</li>
                  <li><strong>調整後グロス (Adjusted Gross Score)</strong> <span className="optional-badge">任意</span>: 各ホールの最大スコア（Net Double Bogey）を適用した合計スコア。空欄の場合は自動計算されます。</li>
                </ul>
                <p className="hc-info-note">※ CRとSRはゴルフ場のスコアカードやウェブサイトで確認できます。</p>
              </div>
            )}
            {/* Desktop table */}
            <table className="hc-table hc-table--desktop" aria-label="不足している情報">
              <thead>
                <tr>
                  <th>日付</th>
                  <th>コース</th>
                  <th>不足</th>
                  <th>CR <span className="required-badge">必須</span></th>
                  <th>SR <span className="required-badge">必須</span></th>
                  <th>調整後グロス <span className="optional-badge">任意</span></th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {data.missing_rounds.map((r) => (
                  <tr key={r.round_id}>
                    <td>{r.played_at?.split('T')[0] ?? '-'}</td>
                    <td>{r.course_name || '-'}</td>
                    <td>{r.missing_fields.join(', ')}</td>
                    <td>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.1"
                        value={editValues[r.round_id]?.course_rating ?? ''}
                        onChange={(e) => setEditValues((prev) => ({
                          ...prev,
                          [r.round_id]: { ...prev[r.round_id], course_rating: e.target.value === '' ? '' : Number(e.target.value) },
                        }))}
                        placeholder="例: 71.2"
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={editValues[r.round_id]?.slope_rating ?? ''}
                        onChange={(e) => setEditValues((prev) => ({
                          ...prev,
                          [r.round_id]: { ...prev[r.round_id], slope_rating: e.target.value === '' ? '' : Number(e.target.value) },
                        }))}
                        placeholder="例: 128"
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={editValues[r.round_id]?.adjusted_gross_score ?? ''}
                        onChange={(e) => setEditValues((prev) => ({
                          ...prev,
                          [r.round_id]: { ...prev[r.round_id], adjusted_gross_score: e.target.value === '' ? '' : Number(e.target.value) },
                        }))}
                        placeholder="例: 85"
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => handleSave(r.round_id)}
                        disabled={savingIds.has(r.round_id)}
                      >
                        {savingIds.has(r.round_id) ? '保存中…' : '保存'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* Mobile cards */}
            <div className="hc-cards--mobile">
              {data.missing_rounds.map((r) => (
                <article key={r.round_id} className="hc-card-mobile hc-card-mobile--missing">
                  <div className="hc-card-row">
                    <span className="hc-card-label">日付</span>
                    <span className="hc-card-value">{r.played_at?.split('T')[0] ?? '-'}</span>
                  </div>
                  <div className="hc-card-row">
                    <span className="hc-card-label">コース</span>
                    <span className="hc-card-value">{r.course_name || '-'}</span>
                  </div>
                  <div className="hc-card-row">
                    <span className="hc-card-label">不足</span>
                    <span className="hc-card-value">{r.missing_fields.join(', ')}</span>
                  </div>
                  <div className="hc-card-input-group">
                    <label>
                      <span className="hc-input-label">CR <span className="required-badge">必須</span></span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.1"
                        value={editValues[r.round_id]?.course_rating ?? ''}
                        onChange={(e) => setEditValues((prev) => ({
                          ...prev,
                          [r.round_id]: { ...prev[r.round_id], course_rating: e.target.value === '' ? '' : Number(e.target.value) },
                        }))}
                        placeholder="例: 71.2"
                        required
                      />
                    </label>
                    <label>
                      <span className="hc-input-label">SR <span className="required-badge">必須</span></span>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={editValues[r.round_id]?.slope_rating ?? ''}
                        onChange={(e) => setEditValues((prev) => ({
                          ...prev,
                          [r.round_id]: { ...prev[r.round_id], slope_rating: e.target.value === '' ? '' : Number(e.target.value) },
                        }))}
                        placeholder="例: 128"
                        required
                      />
                    </label>
                    <label>
                      <span className="hc-input-label">調整後グロス <span className="optional-badge">任意</span></span>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={editValues[r.round_id]?.adjusted_gross_score ?? ''}
                        onChange={(e) => setEditValues((prev) => ({
                          ...prev,
                          [r.round_id]: { ...prev[r.round_id], adjusted_gross_score: e.target.value === '' ? '' : Number(e.target.value) },
                        }))}
                        placeholder="空欄で自動計算"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    className="btn-primary btn-full-mobile"
                    onClick={() => handleSave(r.round_id)}
                    disabled={savingIds.has(r.round_id)}
                  >
                    {savingIds.has(r.round_id) ? '保存中…' : '保存'}
                  </button>
                </article>
              ))}
            </div>
          </section>
        )}
      </section>
    </div>
  );
}


