import { useState, useEffect, type FC } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import apiClient from '../lib/apiClient';
import SGRadarChart from '../components/SGRadarChart';
import SGTrendChart from '../components/SGTrendChart';
import { getDisplayNameFromEmail } from '../utils/emailMasking';
import 'bootstrap-icons/font/bootstrap-icons.css';
import './MemberProfile.css';

interface MemberInfo {
  user_id: string;
  display_name?: string;
  email?: string;
  role?: string;
  joined_at?: string;
}

interface GroupInfo {
  id: string;
  name: string;
}

interface StatsSummary {
  rounds_count: number;
  full_rounds_count: number;
  half_rounds_count: number;
  avg_score_18h: number | null;
  avg_score_9h: number | null;
  best_score_18h: number | null;
  best_score_9h: number | null;
  avg_to_par: number | null;
  avg_putts: number | null;
  avg_sg_total: number | null;
  avg_sg_off_tee: number | null;
  avg_sg_approach: number | null;
  avg_sg_around_green: number | null;
  avg_sg_putting: number | null;
}

interface HandicapInfo {
  handicap_index: number | null;
  handicap_index_display: string | null;
}

interface RoundEntry {
  id: string;
  played_at: string;
  course_name?: string;
  total_strokes?: number;
  to_par?: number;
  sg_total?: number;
  sg_off_tee?: number;
  sg_approach?: number;
  sg_around_green?: number;
  sg_putting?: number;
  holes_played?: number;
  status?: string;
}

const PERIOD_OPTIONS = [
  { value: 'recent_10', label: '直近10R' },
  { value: 'recent_20', label: '直近20R' },
  { value: 'all_time', label: '全期間' },
];

const formatDate = (dateString: string): string => {
  if (!dateString) return '—';
  const date = new Date(dateString);
  return date.toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

const formatSG = (value?: number | null): string => {
  if (value === undefined || value === null) return '—';
  return value >= 0 ? `+${value.toFixed(2)}` : value.toFixed(2);
};

const formatPlain = (value?: number | null, digits = 1): string => {
  if (value === undefined || value === null) return '—';
  return value.toFixed(digits);
};

const MemberProfile: FC = () => {
  const { groupId, userId } = useParams<{ groupId: string; userId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [memberInfo, setMemberInfo] = useState<MemberInfo | null>(null);
  const [groupInfo, setGroupInfo] = useState<GroupInfo | null>(null);
  const [stats, setStats] = useState<StatsSummary | null>(null);
  const [rounds, setRounds] = useState<RoundEntry[]>([]);
  const [handicap, setHandicap] = useState<HandicapInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState('recent_10');
  const [activeTooltip, setActiveTooltip] = useState<string | null>(null);

  const isOwnProfile = user?.id === userId;

  // SGの説明
  const sgDescriptions: Record<string, { title: string; desc: string }> = {
    'SG Total': { title: 'Strokes Gained Total', desc: '全ショットの総合的な良し悪し。プラスなら平均より良い。' },
    'OTT': { title: 'Off The Tee', desc: 'ティーショットの良し悪し。ドライバーやフェアウェイウッドでのショットを評価。' },
    'APP': { title: 'Approach', desc: 'アプローチショットの良し悪し。100yd以上のグリーンを狙うショットを評価。' },
    'ARG': { title: 'Around the Green', desc: 'グリーン周りの良し悪し。50yd以内のアプローチやバンカーショットを評価。' },
    'PUTT': { title: 'Putting', desc: 'パッティングの良し悪し。グリーン上でのパット数を評価。' },
  };

  // グループ情報とメンバー情報を取得
  useEffect(() => {
    const fetchData = async () => {
      if (!groupId || !userId) return;

      try {
        setLoading(true);
        setError(null);

        // グループ情報
        const groupRes = await apiClient.get(`/groups/${groupId}`);
        setGroupInfo(groupRes.data);

        // メンバー一覧からメンバー情報を取得
        const membersRes = await apiClient.get(`/groups/${groupId}/members`);
        const member = membersRes.data.find((m: MemberInfo) => m.user_id === userId);
        if (member) {
          setMemberInfo(member);
        } else {
          setError('メンバーが見つかりませんでした');
        }
      } catch (err: any) {
        console.error('Failed to fetch data:', err);
        setError('データの取得に失敗しました');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [groupId, userId]);

  // 統計情報とラウンド履歴を取得
  useEffect(() => {
    const fetchStatsAndRounds = async () => {
      if (!groupId || !userId) return;

      try {
        // ハンディキャップ情報を取得
        try {
          const handicapRes = await apiClient.get(`/rounds/stats/handicap/${userId}`, { params: { group_id: groupId } });
          if (handicapRes.data) {
            setHandicap({
              handicap_index: handicapRes.data.handicap_index,
              handicap_index_display: handicapRes.data.handicap_index_display,
            });
          }
        } catch (err) {
          console.log('Failed to fetch handicap (non-critical):', err);
          // ハンディキャップが取得できなくても続行
        }

        // メンバーのSG履歴を取得
        const historyRes = await apiClient.get(
          `/groups/${groupId}/members/${userId}/sg-history`,
          { params: { period, limit: 50 } }
        );
        const historyData: RoundEntry[] = historyRes.data.map((entry: any) => ({
          id: entry.round_id,
          played_at: entry.played_at,
          course_name: entry.course_name,
          total_strokes: entry.total_strokes,
          sg_total: entry.sg_total,
          sg_off_tee: entry.sg_off_tee,
          sg_approach: entry.sg_approach,
          sg_around_green: entry.sg_around_green,
          sg_putting: entry.sg_putting,
          holes_played: entry.holes_played,
        }));
        setRounds(historyData);

        // 統計を計算
        // スコア統計は18ホール/9ホールで分離
        // SG統計はPGA方式: 全SGの合計 ÷ ラウンド数（9Hは0.5Rとしてカウント）
        if (historyData.length > 0) {
          // 18ホール以上のラウンド
          const fullRounds = historyData.filter(r => (r.holes_played ?? 18) >= 18);
          // 9ホールラウンド（18H未満）
          const halfRounds = historyData.filter(r => (r.holes_played ?? 18) < 18);

          // ラウンド数は単純な合計
          const totalRounds = fullRounds.length + halfRounds.length;

          const avgScore18H = fullRounds.length > 0
            ? fullRounds.reduce((sum, r) => sum + (r.total_strokes || 0), 0) / fullRounds.length
            : null;
          const avgScore9H = halfRounds.length > 0
            ? halfRounds.reduce((sum, r) => sum + (r.total_strokes || 0), 0) / halfRounds.length
            : null;

          // ベストスコア
          const bestScore18H = fullRounds.length > 0
            ? Math.min(...fullRounds.map(r => r.total_strokes || Infinity))
            : null;
          const bestScore9H = halfRounds.length > 0
            ? Math.min(...halfRounds.map(r => r.total_strokes || Infinity))
            : null;

          // SG平均計算（PGA方式: ラウンドあたりの平均）
          // 全SGの合計 ÷ ラウンド数（9Hは0.5Rとしてカウント）
          let totalSgTotal = 0;
          let totalSgOTT = 0;
          let totalSgAPP = 0;
          let totalSgARG = 0;
          let totalSgPUT = 0;
          let totalRoundUnits = 0; // ラウンド単位（18H=1.0, 9H=0.5）

          for (const r of historyData) {
            const holesPlayed = r.holes_played ?? 18;
            const roundUnit = holesPlayed >= 18 ? 1.0 : 0.5;

            totalSgTotal += r.sg_total || 0;
            totalSgOTT += r.sg_off_tee || 0;
            totalSgAPP += r.sg_approach || 0;
            totalSgARG += r.sg_around_green || 0;
            totalSgPUT += r.sg_putting || 0;
            totalRoundUnits += roundUnit;
          }

          // ラウンドあたりのSG平均（PGA方式）
          const avgSgTotal = totalRoundUnits > 0 ? totalSgTotal / totalRoundUnits : 0;
          const avgSgOTT = totalRoundUnits > 0 ? totalSgOTT / totalRoundUnits : 0;
          const avgSgAPP = totalRoundUnits > 0 ? totalSgAPP / totalRoundUnits : 0;
          const avgSgARG = totalRoundUnits > 0 ? totalSgARG / totalRoundUnits : 0;
          const avgSgPUT = totalRoundUnits > 0 ? totalSgPUT / totalRoundUnits : 0;

          setStats({
            rounds_count: totalRounds,
            full_rounds_count: fullRounds.length,
            half_rounds_count: halfRounds.length,
            avg_score_18h: avgScore18H,
            avg_score_9h: avgScore9H,
            best_score_18h: bestScore18H === Infinity ? null : bestScore18H,
            best_score_9h: bestScore9H === Infinity ? null : bestScore9H,
            avg_to_par: null,
            avg_putts: null,
            avg_sg_total: avgSgTotal,
            avg_sg_off_tee: avgSgOTT,
            avg_sg_approach: avgSgAPP,
            avg_sg_around_green: avgSgARG,
            avg_sg_putting: avgSgPUT,
          });
        } else {
          setStats(null);
        }
      } catch (err: any) {
        console.error('Failed to fetch stats:', err);
        // エラーが発生してもstatsとroundsをリセットして空の状態を表示
        setStats(null);
        setRounds([]);
      }
    };

    fetchStatsAndRounds();
  }, [groupId, userId, period]);

  const handleBack = () => {
    navigate(`/groups/${groupId}/members`);
  };

  const handleRoundClick = (roundId: string) => {
    // 戻り先情報をクエリパラメータで渡す
    const params = new URLSearchParams();
    params.set('from', 'member-profile');
    params.set('groupId', groupId || '');
    params.set('userId', userId || '');
    params.set('period', period);
    navigate(`/rounds/${roundId}?${params.toString()}`);
  };

  const memberName = memberInfo?.display_name || getDisplayNameFromEmail(memberInfo?.email) || 'メンバー';

  // トレンドチャート用データ
  const trendData = rounds
    .slice()
    .reverse()
    .map((r) => ({
      date: r.played_at,
      sgTotal: r.sg_total || 0,
      sgOffTee: r.sg_off_tee || 0,
      sgApproach: r.sg_approach || 0,
      sgAroundGreen: r.sg_around_green || 0,
      sgPutting: r.sg_putting || 0,
    }));

  if (loading) {
    return (
      <div className="member-profile">
        <div className="state-card state-card--loading">
          <span className="spinner" />
          <p>読み込み中...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="member-profile">
        <div className="state-card state-card--error">
          <i className="bi bi-exclamation-triangle" />
          <p>{error}</p>
          <button type="button" className="pill-button" onClick={handleBack}>
            戻る
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="member-profile">
      <header className="profile-hero profile-hero--compact">
        <div className="profile-hero__main">
          <button type="button" className="back-button" onClick={handleBack} aria-label="戻る">
            <i className="bi bi-chevron-left" aria-hidden="true" />
          </button>
          <div className="profile-hero__content">
            <div className="profile-hero__row">
              <span className="profile-avatar profile-avatar--sm">
                <i className="bi bi-person-fill" />
              </span>
              <div className="profile-hero__info">
                <h1>
                  {memberName}
                  {isOwnProfile && <span className="me-badge">あなた</span>}
                  <span className={`role-badge role-badge--${memberInfo?.role || 'member'}`}>
                    {memberInfo?.role === 'admin' ? '管理者' : 'メンバー'}
                  </span>
                </h1>
                <p className="muted">{groupInfo?.name}</p>
              </div>
            </div>
          </div>
        </div>
      </header>

      <section className="profile-controls">
        <div className="period-pills" role="group" aria-label="期間">
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`period-pill ${period === opt.value ? 'is-active' : ''}`}
              onClick={() => setPeriod(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </section>

      {stats && stats.rounds_count > 0 ? (
        <>
          {/* ページ内コンテンツ一覧 */}
          <nav className="profile-nav">
            <span className="nav-label">このページ:</span>
            <a href="#stats-section" className="nav-item">SG統計</a>
            <a href="#chart-section" className="nav-item">チャート</a>
            <a href="#rounds-section" className="nav-item">履歴</a>
          </nav>

          {/* 統計サマリー */}
          <section id="stats-section" className="profile-stats">
            <div className="stats-grid">
              {/* ラウンド数（18H換算） */}
              <div className="stat-tile stat-tile--rounds">
                <span className="stat-label">ラウンド数</span>
                <span className="stat-value">
                  {Number.isInteger(stats.rounds_count)
                    ? stats.rounds_count
                    : stats.rounds_count.toFixed(1)}
                </span>
              </div>
              {/* HDCP */}
              {handicap?.handicap_index_display && (
                <div
                  className="stat-tile stat-tile--hdcp"
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/groups/${groupId}/members/${userId}/handicap`)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && navigate(`/groups/${groupId}/members/${userId}/handicap`)}
                  title="ハンディキャップ詳細を表示"
                >
                  <span className="stat-label">HDCP</span>
                  <span className="stat-value" style={{ color: '#0ea5e9' }}>
                    {handicap.handicap_index_display}
                    <i className="bi bi-chevron-right" aria-hidden="true" style={{ marginLeft: '0.25rem', fontSize: '0.9rem' }} />
                  </span>
                </div>
              )}
              {/* 18Hスコア */}
              {stats.avg_score_18h !== null && (
                <div className="stat-tile stat-tile--primary">
                  <span className="stat-label">18H平均</span>
                  <span className="stat-value">{formatPlain(stats.avg_score_18h, 1)}</span>
                </div>
              )}
              {/* 18Hベストスコア */}
              {stats.best_score_18h !== null && (
                <div className="stat-tile stat-tile--best">
                  <span className="stat-label">18Hベスト</span>
                  <span className="stat-value">{stats.best_score_18h}</span>
                </div>
              )}
              {/* 9Hスコア */}
              {stats.avg_score_9h !== null && (
                <div className="stat-tile stat-tile--half">
                  <span className="stat-label">9H平均</span>
                  <span className="stat-value">{formatPlain(stats.avg_score_9h, 1)}</span>
                </div>
              )}
              {/* 9Hベストスコア */}
              {stats.best_score_9h !== null && (
                <div className="stat-tile stat-tile--best">
                  <span className="stat-label">9Hベスト</span>
                  <span className="stat-value">{stats.best_score_9h}</span>
                </div>
              )}
              <div className="stat-tile stat-tile--sg">
                <span className="stat-label">
                  SG Total
                  <button
                    type="button"
                    className="stat-help"
                    onClick={() => setActiveTooltip(activeTooltip === 'SG Total' ? null : 'SG Total')}
                  >
                    <i className="bi bi-question-circle" />
                  </button>
                </span>
                <span className={`stat-value ${(stats.avg_sg_total || 0) >= 0 ? 'positive' : 'negative'}`}>
                  {formatSG(stats.avg_sg_total)}
                </span>
                {activeTooltip === 'SG Total' && (
                  <div className="stat-tooltip">
                    <strong>{sgDescriptions['SG Total'].title}</strong>
                    <p>{sgDescriptions['SG Total'].desc}</p>
                  </div>
                )}
              </div>
              <div className="stat-tile">
                <span className="stat-label">
                  OTT
                  <button
                    type="button"
                    className="stat-help"
                    onClick={() => setActiveTooltip(activeTooltip === 'OTT' ? null : 'OTT')}
                  >
                    <i className="bi bi-question-circle" />
                  </button>
                </span>
                <span className={`stat-value ${(stats.avg_sg_off_tee || 0) >= 0 ? 'positive' : 'negative'}`}>
                  {formatSG(stats.avg_sg_off_tee)}
                </span>
                {activeTooltip === 'OTT' && (
                  <div className="stat-tooltip">
                    <strong>{sgDescriptions['OTT'].title}</strong>
                    <p>{sgDescriptions['OTT'].desc}</p>
                  </div>
                )}
              </div>
              <div className="stat-tile">
                <span className="stat-label">
                  APP
                  <button
                    type="button"
                    className="stat-help"
                    onClick={() => setActiveTooltip(activeTooltip === 'APP' ? null : 'APP')}
                  >
                    <i className="bi bi-question-circle" />
                  </button>
                </span>
                <span className={`stat-value ${(stats.avg_sg_approach || 0) >= 0 ? 'positive' : 'negative'}`}>
                  {formatSG(stats.avg_sg_approach)}
                </span>
                {activeTooltip === 'APP' && (
                  <div className="stat-tooltip">
                    <strong>{sgDescriptions['APP'].title}</strong>
                    <p>{sgDescriptions['APP'].desc}</p>
                  </div>
                )}
              </div>
              <div className="stat-tile">
                <span className="stat-label">
                  ARG
                  <button
                    type="button"
                    className="stat-help"
                    onClick={() => setActiveTooltip(activeTooltip === 'ARG' ? null : 'ARG')}
                  >
                    <i className="bi bi-question-circle" />
                  </button>
                </span>
                <span className={`stat-value ${(stats.avg_sg_around_green || 0) >= 0 ? 'positive' : 'negative'}`}>
                  {formatSG(stats.avg_sg_around_green)}
                </span>
                {activeTooltip === 'ARG' && (
                  <div className="stat-tooltip">
                    <strong>{sgDescriptions['ARG'].title}</strong>
                    <p>{sgDescriptions['ARG'].desc}</p>
                  </div>
                )}
              </div>
              <div className="stat-tile">
                <span className="stat-label">
                  PUTT
                  <button
                    type="button"
                    className="stat-help"
                    onClick={() => setActiveTooltip(activeTooltip === 'PUTT' ? null : 'PUTT')}
                  >
                    <i className="bi bi-question-circle" />
                  </button>
                </span>
                <span className={`stat-value ${(stats.avg_sg_putting || 0) >= 0 ? 'positive' : 'negative'}`}>
                  {formatSG(stats.avg_sg_putting)}
                </span>
                {activeTooltip === 'PUTT' && (
                  <div className="stat-tooltip">
                    <strong>{sgDescriptions['PUTT'].title}</strong>
                    <p>{sgDescriptions['PUTT'].desc}</p>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* チャートセクション */}
          <section id="chart-section" className="profile-charts">
            <div className="chart-card">
              <header className="chart-header">
                <p className="chart-eyebrow">SG BREAKDOWN</p>
                <h3>カテゴリ別SG</h3>
              </header>
              <div className="chart-body">
                <SGRadarChart
                  sgOffTee={stats.avg_sg_off_tee || 0}
                  sgApproach={stats.avg_sg_approach || 0}
                  sgAroundGreen={stats.avg_sg_around_green || 0}
                  sgPutting={stats.avg_sg_putting || 0}
                />
              </div>
            </div>
            <div className="chart-card chart-card--wide">
              <header className="chart-header">
                <p className="chart-eyebrow">SG TREND</p>
                <h3>SGトレンド</h3>
              </header>
              <div className="chart-body chart-body--trend">
                <SGTrendChart rounds={trendData} />
              </div>
            </div>
          </section>

          {/* ラウンド履歴 */}
          <section id="rounds-section" className="profile-rounds">
            <header className="section-header">
              <div>
                <h3>ラウンド履歴</h3>
              </div>
            </header>
            <div className="rounds-list">
              <div className="rounds-list__header">
                <span>日付</span>
                <span>コース</span>
                <span className="numeric">H</span>
                <span className="numeric">スコア</span>
                <span className="numeric">SG Total</span>
                <span className="numeric">OTT</span>
                <span className="numeric">APP</span>
                <span className="numeric">ARG</span>
                <span className="numeric">PUTT</span>
                <span className="action"></span>
              </div>
              {rounds.map((round) => {
                const isHalf = (round.holes_played ?? 18) < 18;
                const holesLabel = isHalf ? `${round.holes_played ?? 9}H` : '';
                return (
                  <div
                    key={round.id}
                    className={`round-row ${isHalf ? 'round-row--half' : ''}`}
                  >
                    {/* PC表示用 */}
                    <div className="round-date">{formatDate(round.played_at)}</div>
                    <div className="round-course">{round.course_name || '—'}</div>
                    <div className="round-holes numeric">{round.holes_played ?? 18}</div>
                    <div className="round-score numeric">{round.total_strokes ?? '—'}</div>
                    <div className={`round-sg numeric ${(round.sg_total ?? 0) >= 0 ? 'positive' : 'negative'}`}>
                      {formatSG(round.sg_total)}
                    </div>
                    <div className="round-sg-detail numeric">{formatSG(round.sg_off_tee)}</div>
                    <div className="round-sg-detail numeric">{formatSG(round.sg_approach)}</div>
                    <div className="round-sg-detail numeric">{formatSG(round.sg_around_green)}</div>
                    <div className="round-sg-detail numeric">{formatSG(round.sg_putting)}</div>
                    <div className="round-action">
                      <button
                        type="button"
                        className="icon-button icon-button--ghost"
                        onClick={() => handleRoundClick(round.id)}
                        title="詳細を見る"
                      >
                        <i className="bi bi-chevron-right" />
                      </button>
                    </div>

                    {/* スマホ表示用 - コンパクト2行 */}
                    <div className="round-mobile">
                      <div className="round-mobile__header">
                        <div className="round-mobile__row1">
                          <span className="round-mobile__date">{formatDate(round.played_at)}{holesLabel && ` (${holesLabel})`}</span>
                          <span className="round-mobile__score">{round.total_strokes ?? '—'}</span>
                        </div>
                        <button
                          type="button"
                          className="icon-button icon-button--ghost"
                          onClick={() => handleRoundClick(round.id)}
                        >
                          <i className="bi bi-chevron-right" />
                        </button>
                      </div>
                      <div className="round-mobile__row1-course">
                        <span className="round-mobile__course">{round.course_name || '—'}</span>
                      </div>
                      <div className="round-mobile__row2">
                        <span className={`round-mobile__sg ${(round.sg_total ?? 0) >= 0 ? 'positive' : 'negative'}`}>
                          SG {formatSG(round.sg_total)}
                        </span>
                        <span className="round-mobile__details">
                          T{formatSG(round.sg_off_tee)} A{formatSG(round.sg_approach)} G{formatSG(round.sg_around_green)} P{formatSG(round.sg_putting)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      ) : (
        <div className="state-card state-card--empty">
          <i className="bi bi-inbox" aria-hidden="true" />
          <p>ラウンドデータがありません</p>
        </div>
      )}
    </div>
  );
};

export default MemberProfile;
