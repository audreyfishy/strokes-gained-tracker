import { type FC, useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import apiClient from '../lib/apiClient';
import './GroupComparison.css';

interface GroupComparisonProps {
  variant?: 'standalone' | 'embedded';
}

interface Member {
  user_id: string;
  username?: string;
  display_name?: string;
  email?: string;
  role: string;
}

interface SGComparisonEntry {
  user_id: string;
  username: string;
  round_count: number;
  average_sg_total?: number | null;
  average_sg_off_tee?: number | null;
  average_sg_approach?: number | null;
  average_sg_around_green?: number | null;
  average_sg_putting?: number | null;
  best_round_sg_total?: number | null;
  best_round_played_at?: string | null;
  last_round_played_at?: string | null;
}

interface RoundComparisonEntry {
  user_id: string;
  username: string;
  round_count: number;
  average_score?: number | null;
  average_sg_total?: number | null;
  sg_off_tee?: number | null;
  sg_approach?: number | null;
  sg_around_green?: number | null;
  sg_putting?: number | null;
  fairway_hit_rate?: number | null;
  gir_rate?: number | null;
  best_score?: number | null;
  average_putts?: number | null;
  last_round_played_at?: string | null;
}

interface ActivityComparisonEntry {
  user_id: string;
  username: string;
  round_count: number;
  practice_sessions: number;
  practice_hours: number;
  training_sessions: number;
  training_hours: number;
  total_balls: number;
  avg_weekly_practice: number;
  consecutive_active_days: number;
}

type ComparisonPeriod = 'last_month' | 'last_3_months' | 'last_6_months' | 'last_year' | 'all_time' | string;
type ComparisonType = 'sg_stats' | 'rounds' | 'activity';
type LieType = 'all' | 'tee' | 'fairway' | 'rough' | 'sand' | 'recovery' | 'green';

const periodOptions: { value: ComparisonPeriod; label: string }[] = [
  { value: 'last_month', label: '過去1ヶ月' },
  { value: 'last_3_months', label: '過去3ヶ月' },
  { value: 'last_6_months', label: '過去6ヶ月' },
  { value: 'last_year', label: '過去1年' },
  { value: '2026', label: '2026年' },
  { value: '2025', label: '2025年' },
  { value: '2024', label: '2024年' },
  { value: 'custom', label: '期間指定（詳細）' },
  { value: 'all_time', label: '全期間' },
];

const lieTypeOptions: { value: LieType; label: string }[] = [
  { value: 'all', label: '全体' },
  { value: 'tee', label: 'ティー' },
  { value: 'fairway', label: 'フェアウェイ' },
  { value: 'rough', label: 'ラフ' },
  { value: 'sand', label: 'バンカー' },
  { value: 'recovery', label: 'リカバリー' },
  { value: 'green', label: 'グリーン' },
];

const viewTabs: { value: ComparisonType; label: string; description: string }[] = [
  { value: 'sg_stats', label: 'SG 統計', description: 'ティーからパットまでの総合力' },
  { value: 'rounds', label: 'ラウンド', description: 'スコア・SG・精度の指標' },
  { value: 'activity', label: '活動量', description: '練習やトレーニングの量' },
];

const formatNumber = (value?: number | null, digits = 2): string => {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return value.toFixed(digits);
};

const formatPercent = (value?: number | null): string => {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return `${value.toFixed(1)}%`;
};

const formatDateLabel = (value?: string | null): string => {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return '—';
  }
  return parsed.toLocaleDateString('ja-JP', { month: 'short', day: 'numeric' });
};

const trendClass = (value?: number | null): string => {
  if (value === null || value === undefined) return '';
  if (value > 0) return 'stat-positive';
  if (value < 0) return 'stat-negative';
  return '';
};

const getMemberLabel = (member: Member): string => {
  return member.username || member.display_name || member.email || member.user_id;
};

const GroupComparison: FC<GroupComparisonProps> = ({ variant = 'standalone' }) => {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isStandalone = variant === 'standalone';

  const [members, setMembers] = useState<Member[]>([]);
  // 2人比較用のstate: 左（デフォルト自分）と右
  const [leftUserId, setLeftUserId] = useState<string | null>(null);
  const [rightUserId, setRightUserId] = useState<string | null>(null);
  const [period, setPeriod] = useState<ComparisonPeriod>('last_3_months');
  const [leftPeriod, setLeftPeriod] = useState<string>('last_3_months');
  const [rightPeriod, setRightPeriod] = useState<string>('last_3_months');
  const [advancedPeriodEnabled, setAdvancedPeriodEnabled] = useState(false);
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [leftCustomStartDate, setLeftCustomStartDate] = useState<string>('');
  const [leftCustomEndDate, setLeftCustomEndDate] = useState<string>('');
  const [rightCustomStartDate, setRightCustomStartDate] = useState<string>('');
  const [rightCustomEndDate, setRightCustomEndDate] = useState<string>('');
  const [view, setView] = useState<ComparisonType>('sg_stats');
  const [lieType, setLieType] = useState<LieType>('all');

  const [leftSgData, setLeftSgData] = useState<SGComparisonEntry | null>(null);
  const [rightSgData, setRightSgData] = useState<SGComparisonEntry | null>(null);
  const [leftRoundData, setLeftRoundData] = useState<RoundComparisonEntry | null>(null);
  const [rightRoundData, setRightRoundData] = useState<RoundComparisonEntry | null>(null);
  const [leftActivityData, setLeftActivityData] = useState<ActivityComparisonEntry | null>(null);
  const [rightActivityData, setRightActivityData] = useState<ActivityComparisonEntry | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);



  const loadMembers = useCallback(async () => {
    if (!groupId) return;
    try {
      const response = await apiClient.get(`/groups/${groupId}/members`);
      const normalizedMembers: Member[] = (response.data || []).map((member: Member) => ({
        ...member,
        username: member.username || member.display_name || member.email || member.user_id,
      }));
      const memberList = Array.from(
        new Map(normalizedMembers.map((member) => [member.user_id, member])).values()
      );
      setMembers(memberList);

      // 自分がメンバーにいれば左に設定、いなければ最初のメンバー
      const currentUserId = user?.id;
      const selfMember = memberList.find((m: Member) => m.user_id === currentUserId);
      if (selfMember) {
        setLeftUserId(selfMember.user_id);
        // 右は自分以外の最初のメンバー
        const otherMember = memberList.find((m: Member) => m.user_id !== currentUserId);
        if (otherMember) {
          setRightUserId(otherMember.user_id);
        }
      } else if (memberList.length > 0) {
        setLeftUserId(memberList[0].user_id);
        if (memberList.length > 1) {
          setRightUserId(memberList[1].user_id);
        }
      }
    } catch (err) {
      console.error('Failed to fetch members', err);
      setError('メンバーの取得に失敗しました');
    }
  }, [groupId, user?.id]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  useEffect(() => {
    if (!advancedPeriodEnabled) {
      setLeftPeriod(period);
      setRightPeriod(period);
      if (period === 'custom') {
        setLeftCustomStartDate(customStartDate);
        setLeftCustomEndDate(customEndDate);
        setRightCustomStartDate(customStartDate);
        setRightCustomEndDate(customEndDate);
      }
    }
  }, [advancedPeriodEnabled, period, customStartDate, customEndDate]);

  const toCustomPeriodParam = useCallback((startDate: string, endDate: string): string | null => {
    if (!startDate || !endDate) {
      return null;
    }
    if (startDate > endDate) {
      return null;
    }
    return `custom:${startDate}:${endDate}`;
  }, []);

  const resolvePeriodParam = useCallback((selected: string, startDate: string, endDate: string): string | null => {
    if (selected !== 'custom') {
      return selected;
    }
    return toCustomPeriodParam(startDate, endDate);
  }, [toCustomPeriodParam]);

  const fetchComparison = useCallback(async () => {
    if (!groupId) return;

    setLoading(true);
    setError(null);

    const getters = {
      sg_stats: (uid: string, p: string) => apiClient.get(`/groups/${groupId}/compare/sg-stats`, { params: { user_ids: uid, period: p, lie_type: lieType } }),
      rounds: (uid: string, p: string) => apiClient.get(`/groups/${groupId}/compare/rounds`, { params: { user_ids: uid, period: p } }),
      activity: (uid: string, p: string) => apiClient.get(`/groups/${groupId}/compare/activity`, { params: { user_ids: uid, period: p } })
    };

    const globalPeriodParam = resolvePeriodParam(period, customStartDate, customEndDate);
    const leftPeriodParam = advancedPeriodEnabled
      ? resolvePeriodParam(leftPeriod, leftCustomStartDate, leftCustomEndDate)
      : globalPeriodParam;
    const rightPeriodParam = advancedPeriodEnabled
      ? resolvePeriodParam(rightPeriod, rightCustomStartDate, rightCustomEndDate)
      : globalPeriodParam;

    if (!leftPeriodParam || !rightPeriodParam) {
      setError('期間指定が不正です。開始日と終了日を確認してください。');
      setLoading(false);
      return;
    }

    try {
      const fetchSide = async (uid: string | null, p: string) => {
        if (!uid) return null;
        const res = await getters[view](uid, p);
        return res.data?.[0] || null;
      };

      const canBatchRequest =
        !advancedPeriodEnabled
        && !!leftUserId
        && !!rightUserId
        && leftUserId !== rightUserId
        && leftPeriodParam === rightPeriodParam;

      if (canBatchRequest) {
        const combinedUserIds = `${leftUserId},${rightUserId}`;
        const batchedResponse = await getters[view](combinedUserIds, leftPeriodParam);
        const entries = Array.isArray(batchedResponse.data) ? batchedResponse.data : [];
        const byUserId = new Map(entries.map((entry: SGComparisonEntry | RoundComparisonEntry | ActivityComparisonEntry) => [entry.user_id, entry]));
        const leftRes = byUserId.get(leftUserId as string) || null;
        const rightRes = byUserId.get(rightUserId as string) || null;

        if (view === 'sg_stats') {
          setLeftSgData(leftRes as SGComparisonEntry | null);
          setRightSgData(rightRes as SGComparisonEntry | null);
        } else if (view === 'rounds') {
          setLeftRoundData(leftRes as RoundComparisonEntry | null);
          setRightRoundData(rightRes as RoundComparisonEntry | null);
        } else {
          setLeftActivityData(leftRes as ActivityComparisonEntry | null);
          setRightActivityData(rightRes as ActivityComparisonEntry | null);
        }
        return;
      }

      const [leftResult, rightResult] = await Promise.allSettled([
        fetchSide(leftUserId, leftPeriodParam),
        fetchSide(rightUserId, rightPeriodParam)
      ]);

      const leftRes = leftResult.status === 'fulfilled' ? leftResult.value : null;
      const rightRes = rightResult.status === 'fulfilled' ? rightResult.value : null;

      if (leftResult.status === 'rejected' && rightResult.status === 'rejected') {
        throw leftResult.reason;
      }

      if (view === 'sg_stats') {
        setLeftSgData(leftRes);
        setRightSgData(rightRes);
      } else if (view === 'rounds') {
        setLeftRoundData(leftRes);
        setRightRoundData(rightRes);
      } else {
        setLeftActivityData(leftRes);
        setRightActivityData(rightRes);
      }

      if (leftResult.status === 'rejected' || rightResult.status === 'rejected') {
        setError('一部の比較データ取得に失敗しました。期間または接続状態を確認してください。');
      }
    } catch (err) {
      console.error('Failed to fetch comparison data', err);
      const axiosErr = err as { code?: string; message?: string };
      if (axiosErr?.code === 'ERR_NETWORK') {
        setError('ネットワークエラーです。バックエンド（localhost:8000）の起動状態とCORS設定を確認してください。');
      } else {
        setError('比較データの取得に失敗しました');
      }
    } finally {
      setLoading(false);
    }
  }, [
    groupId,
    leftUserId,
    rightUserId,
    period,
    leftPeriod,
    rightPeriod,
    customStartDate,
    customEndDate,
    leftCustomStartDate,
    leftCustomEndDate,
    rightCustomStartDate,
    rightCustomEndDate,
    advancedPeriodEnabled,
    lieType,
    view,
    resolvePeriodParam,
  ]);

  useEffect(() => {
    fetchComparison();
  }, [fetchComparison]);

  // 左右のデータを取得
  const leftData = useMemo(() => {
    if (view === 'sg_stats') return leftSgData;
    if (view === 'rounds') return leftRoundData;
    return leftActivityData;
  }, [view, leftSgData, leftRoundData, leftActivityData]);

  const rightData = useMemo(() => {
    if (view === 'sg_stats') return rightSgData;
    if (view === 'rounds') return rightRoundData;
    return rightActivityData;
  }, [view, rightSgData, rightRoundData, rightActivityData]);

  // 2人比較用カード表示
  const renderComparisonCard = (entry: SGComparisonEntry | RoundComparisonEntry | ActivityComparisonEntry | null, side: 'left' | 'right') => {
    if (!entry) {
      return (
        <article className={`compare-card compare-card--${side} compare-card--empty`}>
          <div className="compare-card__placeholder">
            <i className="bi bi-person-plus" aria-hidden="true" />
            <p>メンバーを選択</p>
          </div>
        </article>
      );
    }

    if (view === 'sg_stats') {
      const sgEntry = entry as SGComparisonEntry;
      return (
        <article className={`compare-card compare-card--${side}`}>
          <div className="compare-card__header">
            <h3 className="compare-card__name">{sgEntry.username}</h3>
            <span className="compare-card__rounds">{sgEntry.round_count} R</span>
          </div>
          <div className="compare-card__main-stat">
            <span className="main-stat__label">SG Total</span>
            <span className={`main-stat__value ${trendClass(sgEntry.average_sg_total)}`}>
              {formatNumber(sgEntry.average_sg_total)}
            </span>
          </div>
          <div className="compare-card__breakdown">
            <div className="breakdown-item">
              <span className="breakdown-item__label">OTT</span>
              <span className={`breakdown-item__value ${trendClass(sgEntry.average_sg_off_tee)}`}>
                {formatNumber(sgEntry.average_sg_off_tee)}
              </span>
            </div>
            <div className="breakdown-item">
              <span className="breakdown-item__label">APP</span>
              <span className={`breakdown-item__value ${trendClass(sgEntry.average_sg_approach)}`}>
                {formatNumber(sgEntry.average_sg_approach)}
              </span>
            </div>
            <div className="breakdown-item">
              <span className="breakdown-item__label">ARG</span>
              <span className={`breakdown-item__value ${trendClass(sgEntry.average_sg_around_green)}`}>
                {formatNumber(sgEntry.average_sg_around_green)}
              </span>
            </div>
            <div className="breakdown-item">
              <span className="breakdown-item__label">Putt</span>
              <span className={`breakdown-item__value ${trendClass(sgEntry.average_sg_putting)}`}>
                {formatNumber(sgEntry.average_sg_putting)}
              </span>
            </div>
          </div>
          <div className="compare-card__footer">
            <div className="footer-stat">
              <span className="footer-stat__label">ベストSG</span>
              <span className="footer-stat__value">{formatNumber(sgEntry.best_round_sg_total)}</span>
            </div>
            <div className="footer-stat">
              <span className="footer-stat__label">最新</span>
              <span className="footer-stat__value">{formatDateLabel(sgEntry.last_round_played_at)}</span>
            </div>
          </div>
        </article>
      );
    }

    if (view === 'rounds') {
      const roundEntry = entry as RoundComparisonEntry;
      return (
        <article className={`compare-card compare-card--${side}`}>
          <div className="compare-card__header">
            <h3 className="compare-card__name">{roundEntry.username}</h3>
            <span className="compare-card__rounds">{roundEntry.round_count} R</span>
          </div>
          <div className="compare-card__main-stat">
            <span className="main-stat__label">平均スコア</span>
            <span className="main-stat__value">{formatNumber(roundEntry.average_score, 1)}</span>
          </div>
          <div className="compare-card__breakdown">
            <div className="breakdown-item">
              <span className="breakdown-item__label">ベスト</span>
              <span className="breakdown-item__value">{roundEntry.best_score ?? '—'}</span>
            </div>
            <div className="breakdown-item">
              <span className="breakdown-item__label">FW%</span>
              <span className="breakdown-item__value">{formatPercent(roundEntry.fairway_hit_rate)}</span>
            </div>
            <div className="breakdown-item">
              <span className="breakdown-item__label">GIR%</span>
              <span className="breakdown-item__value">{formatPercent(roundEntry.gir_rate)}</span>
            </div>
            <div className="breakdown-item">
              <span className="breakdown-item__label">パット</span>
              <span className="breakdown-item__value">{formatNumber(roundEntry.average_putts, 1)}</span>
            </div>
          </div>
          <div className="compare-card__footer">
            <div className="footer-stat">
              <span className="footer-stat__label">SG Total</span>
              <span className={`footer-stat__value ${trendClass(roundEntry.average_sg_total)}`}>
                {formatNumber(roundEntry.average_sg_total)}
              </span>
            </div>
            <div className="footer-stat">
              <span className="footer-stat__label">最新</span>
              <span className="footer-stat__value">{formatDateLabel(roundEntry.last_round_played_at)}</span>
            </div>
          </div>
        </article>
      );
    }

    // activity
    const actEntry = entry as ActivityComparisonEntry;
    return (
      <article className={`compare-card compare-card--${side}`}>
        <div className="compare-card__header">
          <h3 className="compare-card__name">{actEntry.username}</h3>
          <span className="compare-card__rounds">{actEntry.round_count} R</span>
        </div>
        <div className="compare-card__main-stat">
          <span className="main-stat__label">練習時間</span>
          <span className="main-stat__value">{formatNumber(actEntry.practice_hours, 1)}h</span>
        </div>
        <div className="compare-card__breakdown">
          <div className="breakdown-item">
            <span className="breakdown-item__label">練習</span>
            <span className="breakdown-item__value">{actEntry.practice_sessions}回</span>
          </div>
          <div className="breakdown-item">
            <span className="breakdown-item__label">トレ</span>
            <span className="breakdown-item__value">{actEntry.training_sessions}回</span>
          </div>
          <div className="breakdown-item">
            <span className="breakdown-item__label">週平均</span>
            <span className="breakdown-item__value">{formatNumber(actEntry.avg_weekly_practice, 1)}</span>
          </div>
          <div className="breakdown-item">
            <span className="breakdown-item__label">連続</span>
            <span className="breakdown-item__value">{actEntry.consecutive_active_days}日</span>
          </div>
        </div>
        <div className="compare-card__footer">
          <div className="footer-stat">
            <span className="footer-stat__label">打球数</span>
            <span className="footer-stat__value">{actEntry.total_balls.toLocaleString()}</span>
          </div>
        </div>
      </article>
    );
  };

  const renderStateCard = (title: string, message: string) => (
    <div className="state-card">
      <h4>{title}</h4>
      <p>{message}</p>
    </div>
  );

  const handleBack = () => {
    if (groupId) {
      navigate(`/groups/${groupId}`);
    } else {
      navigate('/groups');
    }
  };

  const containerClassName = ['group-comparison', isStandalone ? 'group-comparison--standalone' : 'group-comparison--embedded']
    .filter(Boolean)
    .join(' ');

  return (
    <div className={containerClassName}>
      {isStandalone && (
        <header className="comparison-header">
          <button type="button" className="pill-button" onClick={handleBack}>
            <i className="bi bi-arrow-left-short" aria-hidden="true" />
            <span>グループトップへ戻る</span>
          </button>
          <h1 className="comparison-header__title">メンバー比較</h1>
        </header>
      )}

      <section className="comparison-shell">
        {/* タブ切り替え */}
        <div className="view-tabs">
          {viewTabs.map((tab) => (
            <button
              key={tab.value}
              className={`view-tab ${view === tab.value ? 'is-active' : ''}`}
              onClick={() => setView(tab.value)}
              type="button"
            >
              <span className="view-tab__label">{tab.label}</span>
              <span className="view-tab__desc">{tab.description}</span>
            </button>
          ))}
        </div>

        {/* 全体フィルター（ライのみ） */}
        <div className="comparison-filters">
          <label className="control">
            <span>期間（共通）</span>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value as ComparisonPeriod)}
              disabled={advancedPeriodEnabled}
            >
              {periodOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="period-advanced-toggle"
            onClick={() => {
              const next = !advancedPeriodEnabled;
              setAdvancedPeriodEnabled(next);
              if (next) {
                setLeftPeriod(period);
                setRightPeriod(period);
                setLeftCustomStartDate(customStartDate);
                setLeftCustomEndDate(customEndDate);
                setRightCustomStartDate(customStartDate);
                setRightCustomEndDate(customEndDate);
              }
            }}
          >
            {advancedPeriodEnabled ? '別期間比較を閉じる' : '別期間比較'}
          </button>
          {view === 'sg_stats' && (
            <label className="control">
              <span>ライ</span>
              <select value={lieType} onChange={(e) => setLieType(e.target.value as LieType)}>
                {lieTypeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {!advancedPeriodEnabled && period === 'custom' && (
          <div className="period-detail-grid">
            <label className="control period-detail-field">
              <span>開始日</span>
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
              />
            </label>
            <label className="control period-detail-field">
              <span>終了日</span>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
              />
            </label>
          </div>
        )}

        {/* 2人比較エリア */}
        <div className="comparison-duo">
          {/* 左側（デフォルト自分） */}
          <div className="comparison-duo__side">
            <div className="side-controls">
              <label className="member-select">
                <select
                  value={leftUserId || ''}
                  onChange={(e) => setLeftUserId(e.target.value || null)}
                >
                  <option value="">メンバーを選択</option>
                  {members.map((member) => (
                    <option key={member.user_id} value={member.user_id}>
                      {getMemberLabel(member)}
                    </option>
                  ))}
                </select>
              </label>
              {advancedPeriodEnabled && (
                <>
                  <label className="control">
                    <span>比較対象1の期間</span>
                    <select value={leftPeriod} onChange={(e) => setLeftPeriod(e.target.value)}>
                      {periodOptions.map((option) => (
                        <option key={'left-period-' + option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {leftPeriod === 'custom' && (
                    <div className="period-detail-grid">
                      <label className="control period-detail-field">
                        <span>開始日</span>
                        <input
                          type="date"
                          value={leftCustomStartDate}
                          onChange={(e) => setLeftCustomStartDate(e.target.value)}
                        />
                      </label>
                      <label className="control period-detail-field">
                        <span>終了日</span>
                        <input
                          type="date"
                          value={leftCustomEndDate}
                          onChange={(e) => setLeftCustomEndDate(e.target.value)}
                        />
                      </label>
                    </div>
                  )}
                </>
              )}
            </div>
            {loading ? (
              <div className="compare-card compare-card--loading">
                <span className="spinner" />
              </div>
            ) : (
              renderComparisonCard(leftData, 'left')
            )}
          </div>

          {/* VS */}
          <div className="comparison-duo__vs">
            <span>VS</span>
          </div>

          {/* 右側 */}
          <div className="comparison-duo__side">
            <div className="side-controls">
              <label className="member-select">
                <select
                  value={rightUserId || ''}
                  onChange={(e) => setRightUserId(e.target.value || null)}
                >
                  <option value="">メンバーを選択</option>
                  {members.map((member) => (
                    <option key={member.user_id} value={member.user_id}>
                      {getMemberLabel(member)}
                    </option>
                  ))}
                </select>
              </label>
              {advancedPeriodEnabled && (
                <>
                  <label className="control">
                    <span>比較対象2の期間</span>
                    <select value={rightPeriod} onChange={(e) => setRightPeriod(e.target.value)}>
                      {periodOptions.map((option) => (
                        <option key={'right-period-' + option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {rightPeriod === 'custom' && (
                    <div className="period-detail-grid">
                      <label className="control period-detail-field">
                        <span>開始日</span>
                        <input
                          type="date"
                          value={rightCustomStartDate}
                          onChange={(e) => setRightCustomStartDate(e.target.value)}
                        />
                      </label>
                      <label className="control period-detail-field">
                        <span>終了日</span>
                        <input
                          type="date"
                          value={rightCustomEndDate}
                          onChange={(e) => setRightCustomEndDate(e.target.value)}
                        />
                      </label>
                    </div>
                  )}
                </>
              )}
            </div>
            {loading ? (
              <div className="compare-card compare-card--loading">
                <span className="spinner" />
              </div>
            ) : (
              renderComparisonCard(rightData, 'right')
            )}
          </div>
        </div>

        {/* エラー表示 */}
        {error && (
          <div className="comparison-error">
            {renderStateCard('データ取得に失敗しました', error)}
          </div>
        )}
      </section>
    </div>
  );
};

export default GroupComparison;

