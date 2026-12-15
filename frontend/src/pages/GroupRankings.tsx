import { type FC, useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import apiClient from '../lib/apiClient';
import { useModal } from '../components/ModalContext';
import 'bootstrap-icons/font/bootstrap-icons.css';
import './GroupRankings.css';

type RankingCategoryType = 'sg' | 'score' | 'activity' | 'handicap';

interface RankingCategory {
  value: string;
  label: string;
  description: string;
  icon: string;
  type: RankingCategoryType;
}

interface RankingPeriodOption {
  value: string;
  label: string;
}

interface RankingPeriodOption {
  value: string;
  label: string;
}

const RANKING_CATEGORIES: RankingCategory[] = [
  { value: 'sg_total', label: 'SG Total', description: '総合的なショット価値', icon: 'bi-activity', type: 'sg' },
  { value: 'sg_off_tee', label: 'SG Off the Tee', description: 'ティーショットの優位性', icon: 'bi-compass', type: 'sg' },
  { value: 'sg_approach', label: 'SG Approach', description: 'アプローチ精度', icon: 'bi-bullseye', type: 'sg' },
  { value: 'sg_around_green', label: 'SG Around Green', description: 'グリーン周りの巧みさ', icon: 'bi-tree', type: 'sg' },
  { value: 'sg_putting', label: 'SG Putting', description: 'パッティングの安定感', icon: 'bi-circle', type: 'sg' },
  { value: 'handicap_index', label: 'ハンディキャップ', description: 'WHS (R&A/USGA)', icon: 'bi-person-badge', type: 'handicap' },
  { value: 'avg_score', label: '平均スコア', description: 'フルラウンドの平均', icon: 'bi-graph-up', type: 'score' },
  { value: 'best_score', label: 'ベストスコア', description: 'フルラウンドの自己ベスト', icon: 'bi-star', type: 'score' },
  { value: 'best_half_score', label: 'ハーフベスト', description: 'ハーフラウンドの自己ベスト', icon: 'bi-star-half', type: 'score' },
  { value: 'round_count', label: 'ラウンド数', description: '活動量と経験値', icon: 'bi-hash', type: 'activity' },
  { value: 'practice_time', label: '練習時間', description: '練習の積み重ね', icon: 'bi-clock-history', type: 'activity' },
  { value: 'training_time', label: 'トレーニング時間', description: 'フィジカルトレーニング', icon: 'bi-heart-pulse', type: 'activity' },
  { value: 'practice_balls', label: '練習球数', description: '打球量の指標', icon: 'bi-record-circle', type: 'activity' },
  { value: 'journal_count', label: '日誌記録数', description: '日々の記録回数', icon: 'bi-journal-text', type: 'activity' },
];
// 日付ベースの期間（すべてのカテゴリで使用可能）
const DATE_BASED_PERIODS: RankingPeriodOption[] = [
  { value: 'weekly', label: '週間（直近7日）' },
  { value: 'monthly', label: '月間（直近30日）' },
  { value: 'yearly', label: '年間（直近365日）' },
  { value: 'all_time', label: '全期間' },
];

// ラウンド数ベースの期間（SGやスコア系カテゴリでのみ使用可能）
const ROUND_BASED_PERIODS: RankingPeriodOption[] = [
  { value: 'last_1_round', label: '直近1R' },
  { value: 'last_5_rounds', label: '直近5R' },
  { value: 'last_10_rounds', label: '直近10R' },
  { value: 'last_20_rounds', label: '直近20R' },
];

// 日誌系のカテゴリ（ラウンド数での絞り込みは不適切）
const JOURNAL_BASED_CATEGORIES = ['practice_time', 'training_time', 'practice_balls', 'journal_count'];

const getMedalIcon = (rank: number): React.ReactNode => {
  if (rank === 1) return <i className="bi bi-trophy-fill medal medal--gold" aria-hidden="true" />;
  if (rank === 2) return <i className="bi bi-trophy-fill medal medal--silver" aria-hidden="true" />;
  if (rank === 3) return <i className="bi bi-trophy-fill medal medal--bronze" aria-hidden="true" />;
  return null;
};

const formatValue = (value: number, category: string): string => {
  if (category.startsWith('sg_')) {
    return value >= 0 ? `+${value.toFixed(2)}` : value.toFixed(2);
  }
  if (category === 'handicap_index') {
    return value >= 0 ? `+${value.toFixed(1)}` : value.toFixed(1);
  }
  if (category === 'avg_score' || category === 'best_score' || category === 'best_half_score') {
    return value.toFixed(1);
  }
  if (category === 'practice_time' || category === 'training_time') {
    const hours = Math.floor(value / 60);
    const minutes = value % 60;
    return hours > 0 ? `${hours}時間${minutes}分` : `${minutes}分`;
  }
  if (category === 'journal_count') {
    return `${value}日`;
  }
  if (category === 'practice_balls') {
    return `${value}球`;
  }
  if (category === 'round_count') {
    return `${value}R`;
  }
  return value.toString();
};

const formatTimestamp = (value?: string): string => {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleString('ja-JP', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

interface RankingEntry {
  rank: number;
  user_id: string;
  user_name: string;
  value: number;
  sample_count: number;
  metadata?: Record<string, unknown>;
}

interface Ranking {
  id?: string;
  group_id: string;
  category: string;
  period: string;
  rankings: RankingEntry[];
  calculated_at: string;
  min_sample_count: number;
}

interface GroupRankingsProps {
  variant?: 'standalone' | 'embedded';
}

const GroupRankings: FC<GroupRankingsProps> = ({ variant = 'standalone' }) => {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();
  const { showModal } = useModal();

  const [selectedCategory, setSelectedCategory] = useState<string>('sg_total');
  const [selectedPeriod, setSelectedPeriod] = useState<string>('last_10_rounds');
  const [ranking, setRanking] = useState<Ranking | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [isCategoryExpanded, setIsCategoryExpanded] = useState<boolean>(false);

  const currentCategory = useMemo(
    () => RANKING_CATEGORIES.find((category) => category.value === selectedCategory),
    [selectedCategory]
  );

  // 現在のカテゴリに応じて使用可能な期間を決定
  const availablePeriods = useMemo(() => {
    const isJournalBased = JOURNAL_BASED_CATEGORIES.includes(selectedCategory);
    return isJournalBased ? DATE_BASED_PERIODS : [...DATE_BASED_PERIODS, ...ROUND_BASED_PERIODS];
  }, [selectedCategory]);

  // カテゴリ変更時に期間をリセット（ラウンドベース期間が日誌系カテゴリで無効な場合）
  useEffect(() => {
    const isCurrentPeriodAvailable = availablePeriods.some(
      (p: RankingPeriodOption) => p.value === selectedPeriod
    );
    if (!isCurrentPeriodAvailable) {
      // 日誌系カテゴリに変更された場合、月間をデフォルトに
      setSelectedPeriod('monthly');
    }
  }, [selectedCategory, availablePeriods]);

  const periodLabel = useMemo(
    () => availablePeriods.find((option: RankingPeriodOption) => option.value === selectedPeriod)?.label ?? '—',
    [selectedPeriod, availablePeriods]
  );

  const heroMeta = useMemo(
    () => [
      { icon: 'bi-trophy', label: 'カテゴリ', value: currentCategory?.label ?? '—' },
      { icon: 'bi-clock-history', label: '期間', value: periodLabel },
      { icon: 'bi-arrow-repeat', label: '最終更新', value: formatTimestamp(ranking?.calculated_at) },
    ],
    [currentCategory?.label, periodLabel, ranking?.calculated_at]
  );

  const loadRanking = useCallback(async () => {
    if (!groupId) return;

    setLoading(true);
    setError(null);

    try {
      const response = await apiClient.get(
        `/groups/${groupId}/rankings/${selectedCategory}`,
        { params: { period: selectedPeriod } }
      );
      setRanking(response.data);
    } catch (err: any) {
      console.error('ランキング取得エラー:', err);
      if (err?.response?.status === 202) {
        showModal({
          title: 'ランキングを計算中',
          message: err.response?.data?.detail || 'ランキングを再計算中です。少し待ってから再読込してください。',
          type: 'info',
        });
      } else {
        setError(err.response?.data?.detail || 'ランキングの取得に失敗しました');
        setRanking(null);
      }
    } finally {
      setLoading(false);
    }
  }, [groupId, selectedCategory, selectedPeriod]);

  useEffect(() => {
    loadRanking();
  }, [loadRanking]);

  const handleRefresh = async () => {
    if (!groupId) return;

    // 確認モーダルを表示
    showModal({
      title: 'ランキングを更新しますか？',
      message: 'ランキングの再計算は重い処理のため、30秒〜1分程度かかる場合があります。他のメンバーが更新中の場合は実行できません。\n\n本当に更新しますか？',
      type: 'warning',
      confirmText: '更新する',
      cancelText: 'キャンセル',
      onConfirm: async () => {
        setRefreshing(true);
        try {
          // バックグラウンド実行でタイムアウトを避ける
          await apiClient.post(`/groups/${groupId}/rankings/refresh`, null, { params: { wait: false } });

          // 短いポーリングで新しいランキングを取得
          const poll = async (attempts = 3) => {
            for (let i = 0; i < attempts; i += 1) {
              await loadRanking();
              if (i < attempts - 1) {
                await new Promise((resolve) => setTimeout(resolve, 1200));
              }
            }
          };

          await poll();
          showModal({
            title: '更新を開始しました',
            message: 'ランキング再計算をバックグラウンドで実行しました。数秒後に更新結果が反映されます。',
            type: 'info',
          });
        } catch (err: any) {
          console.error('ランキング更新エラー:', err);

          // 429エラー（既に実行中）の場合
          if (err?.response?.status === 429) {
            showModal({
              title: '更新は既に実行中です',
              message: err.response?.data?.detail || 'ランキング更新は既に実行中です。処理が完了するまでお待ちください。',
              type: 'warning',
            });
          } else {
            showModal({
              title: '更新に失敗しました',
              message: err.response?.data?.detail || 'ランキングの再集計に失敗しました。',
              type: 'error',
            });
          }
        } finally {
          setRefreshing(false);
        }
      },
    });
  };

  const handleBack = () => {
    if (variant === 'embedded') return;
    if (groupId) {
      navigate(`/groups/${groupId}`);
    } else {
      navigate('/groups');
    }
  };

  // メンバー行クリック処理（ページ遷移）
  const handleMemberClick = (userId: string, _userName: string) => {
    if (!groupId) return;

    const categoryObj = currentCategory;
    if (!categoryObj) return;

    // SGカテゴリの場合はSG履歴ページへ遷移
    if (categoryObj.type === 'sg') {
      navigate(`/groups/${groupId}/members/${userId}/history?type=sg&period=${selectedPeriod}`);
    }
    // ハンディキャップカテゴリの場合はハンディキャップ詳細ページへ遷移
    else if (categoryObj.type === 'handicap') {
      navigate(`/groups/${groupId}/members/${userId}/handicap`);
    }
    // Activityカテゴリの場合は履歴ページへ遷移
    else if (categoryObj.type === 'activity') {
      let typeParam = 'training';
      if (categoryObj.value === 'training_time') {
        typeParam = 'training';
      } else if (categoryObj.value === 'practice_time' || categoryObj.value === 'practice_balls') {
        typeParam = 'practice';
      } else if (categoryObj.value === 'journal_count') {
        typeParam = 'journal';
      }
      navigate(`/groups/${groupId}/members/${userId}/history?type=${typeParam}&period=${selectedPeriod}`);
    }
    // スコア関連カテゴリの場合はメンバープロフィール（ラウンド履歴）へ遷移
    else if (categoryObj.type === 'score') {
      navigate(`/groups/${groupId}/members/${userId}`);
    }
  };

  const renderStateCard = (title: string, message: string, state: 'loading' | 'error' | 'empty') => (
    <div className={`state-card state-card--${state}`}>
      {state === 'loading' && <span className="spinner" aria-hidden="true" />}
      <h4>{title}</h4>
      <p>{message}</p>
    </div>
  );

  const renderRankingTable = () => {
    if (!ranking || ranking.rankings.length === 0) {
      return null;
    }

    // クリック可能なカテゴリかどうか（SG系、ハンディキャップ、Activity系、スコア系）
    const isClickable = currentCategory?.type === 'sg' || currentCategory?.type === 'handicap' || currentCategory?.type === 'activity' || currentCategory?.type === 'score';

    return (
      <div className="table-wrapper">
        <table className="ranking-table">
          <thead>
            <tr>
              <th scope="col">順位</th>
              <th scope="col">メンバー</th>
              <th scope="col" className="numeric">値</th>
              <th scope="col" className="numeric">サンプル数</th>
            </tr>
          </thead>
          <tbody>
            {ranking.rankings.map((entry) => (
              <tr
                key={entry.user_id}
                className={isClickable ? 'clickable-row' : ''}
                onClick={isClickable ? () => handleMemberClick(entry.user_id, entry.user_name) : undefined}
                role={isClickable ? 'button' : undefined}
                tabIndex={isClickable ? 0 : undefined}
                onKeyDown={isClickable ? (e) => e.key === 'Enter' && handleMemberClick(entry.user_id, entry.user_name) : undefined}
              >
                <td>
                  <span className="rank-chip">
                    {getMedalIcon(entry.rank)}
                    <span>{entry.rank}</span>
                  </span>
                </td>
                <td>
                  <span className="member-name">{entry.user_name}</span>
                  {isClickable && <i className="bi bi-chevron-right row-chevron" aria-hidden="true" />}
                </td>
                <td className="numeric">
                  <span className="metric-value">{formatValue(entry.value, selectedCategory)}</span>
                </td>
                <td className="numeric">
                  <span className="sample-value">{entry.sample_count}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const containerClassName = [
    'group-rankings',
    variant === 'embedded' ? 'group-rankings--embedded' : 'group-rankings--standalone',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={containerClassName}>
      {/* Full-screen loading overlay during refresh */}
      {refreshing && (
        <div className="refresh-overlay" role="alert" aria-busy="true">
          <div className="refresh-overlay__spinner" aria-hidden="true" />
          <div className="refresh-overlay__text">
            <h3>ランキングを再計算中...</h3>
            <p>全メンバーのデータを集計しています。しばらくお待ちください。</p>
          </div>
        </div>
      )}

      {variant === 'standalone' ? (
        <header className="rankings-hero">
          <div className="rankings-hero__nav">
            <button type="button" className="pill-button" onClick={handleBack}>
              <i className="bi bi-arrow-left-short" aria-hidden="true" />
              <span>グループトップへ戻る</span>
            </button>
          </div>
          <div className="rankings-hero__text">
            <p className="eyebrow">GROUP RANKINGS</p>
            <h1>グループランキング</h1>
            <p className="muted">指標を切り替えてメンバー同士の進捗と強みを確認できます。</p>
            <div className="hero-meta">
              {heroMeta.map((meta) => (
                <span key={meta.label}>
                  <i className={`bi ${meta.icon}`} aria-hidden="true" />
                  {meta.label}: {meta.value}
                </span>
              ))}
            </div>
          </div>
        </header>
      ) : (
        <header className="rankings-inline-header">
          <div>
            <p className="eyebrow">INLINE VIEW</p>
            <h3>{currentCategory?.label ?? 'ランキング'}</h3>
          </div>
          <span className="inline-meta">{periodLabel}</span>
        </header>
      )}

      <section className="rankings-shell">
        {!isCategoryExpanded ? (
          <div className="active-category-section">
            <div className="active-category-card" role="tabpanel">
              <div className="active-category-card__header">
                <div className="active-category-card__icon">
                  <i className={`bi ${currentCategory?.icon}`} aria-hidden="true" />
                </div>
                <div className="active-category-card__titles">
                  <p className="eyebrow">選択中のカテゴリ</p>
                  <h3>{currentCategory?.label}</h3>
                  <p className="active-category-card__desc">{currentCategory?.description}</p>
                </div>
                <div className="active-category-card__header-actions">
                  <span className={`category-chip category-chip--${currentCategory?.type}`}>
                    {currentCategory?.type === 'sg' && 'SG'}
                    {currentCategory?.type === 'score' && 'Score'}
                    {currentCategory?.type === 'activity' && 'Activity'}
                    {currentCategory?.type === 'handicap' && 'HDI'}
                  </span>
                  {variant === 'standalone' && (
                    <button
                      type="button"
                      className="pill-button ghost active-refresh-button"
                      onClick={handleRefresh}
                      disabled={refreshing || !groupId}
                    >
                      <i className="bi bi-arrow-clockwise" aria-hidden="true" />
                      <span>{refreshing ? '更新中...' : 'ランキングを更新'}</span>
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="category-change-button"
                onClick={() => setIsCategoryExpanded(true)}
              >
                <i className="bi bi-grid-3x3-gap" aria-hidden="true" />
                <span>カテゴリを変更</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="category-grid-expanded">
            <div className="category-grid-header">
              <h4>カテゴリを選択</h4>
              <button
                type="button"
                className="pill-button"
                onClick={() => setIsCategoryExpanded(false)}
              >
                <i className="bi bi-x-lg" aria-hidden="true" />
                <span>閉じる</span>
              </button>
            </div>
            <div className="category-grid" role="tablist">
              {RANKING_CATEGORIES.map((category) => {
                const isActive = selectedCategory === category.value;
                return (
                  <button
                    key={category.value}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`category-card ${isActive ? 'is-active' : ''}`}
                    onClick={() => {
                      setSelectedCategory(category.value);
                      setIsCategoryExpanded(false);
                    }}
                  >
                    <div className="category-card__icon">
                      <i className={`bi ${category.icon}`} aria-hidden="true" />
                    </div>
                    <div>
                      <p className="category-card__label">{category.label}</p>
                      <p className="category-card__desc">{category.description}</p>
                    </div>
                    <span className={`category-chip category-chip--${category.type}`}>
                      {category.type === 'sg' && 'SG'}
                      {category.type === 'score' && 'Score'}
                      {category.type === 'activity' && 'Activity'}
                      {category.type === 'handicap' && 'HDI'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="rankings-controls">
          <div className="period-pills" role="group" aria-label="期間">
            {availablePeriods.map((period: RankingPeriodOption) => (
              <button
                key={period.value}
                type="button"
                className={`period-pill ${selectedPeriod === period.value ? 'is-active' : ''}`}
                onClick={() => setSelectedPeriod(period.value)}
              >
                {period.label}
              </button>
            ))}
          </div>
          {/* 更新ボタンはカテゴリヘッダーに移動しました */}
        </div>

        <section className="ranking-panel">
          {loading && renderStateCard('集計中', 'ランキングを取得しています...', 'loading')}
          {!loading && error && renderStateCard('エラーが発生しました', error, 'error')}
          {!loading && !error && (!ranking || ranking.rankings.length === 0) && (
            renderStateCard('データがありません', '十分な記録が集まるとここに表示されます。', 'empty')
          )}

          {!loading && !error && ranking && ranking.rankings.length > 0 && (
            <>
              <header className="ranking-panel__header">
                <div>
                  <p className="panel-eyebrow">CURRENT CATEGORY</p>
                  <h4>{currentCategory?.label}</h4>
                </div>
                <p className="panel-meta">
                  最終更新 {formatTimestamp(ranking.calculated_at)}
                  {ranking.min_sample_count > 1 && (
                    <span className="panel-meta__badge">最小サンプル {ranking.min_sample_count}</span>
                  )}
                </p>
              </header>
              {renderRankingTable()}
            </>
          )}
        </section>
      </section>
    </div>
  );
};

export default GroupRankings;
