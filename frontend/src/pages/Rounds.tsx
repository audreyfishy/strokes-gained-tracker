import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import apiClient from '../lib/apiClient';
import toast from 'react-hot-toast';
import './Rounds.css';

interface Round {
  id: string;
  played_at: string;
  total_strokes: number;
  score_display: string;
  round_name?: string;
  course_name?: string;
  status: string;
  sg_total: number;
  sg_off_tee: number;
  sg_approach: number;
  sg_around_green: number;
  sg_putting: number;
  putts?: number;
  fairways_hit?: number;
  holes_played?: number;
  notes?: string;
  visibility: string;
  visibility_display: string;
}

interface Filters {
  q: string;
  start: string;
  end: string;
  course: string;
}

const defaultFilters: Filters = {
  q: '',
  start: '',
  end: '',
  course: '',
};

const areFiltersEqual = (a: Filters, b: Filters) =>
  a.q === b.q && a.start === b.start && a.end === b.end && a.course === b.course;

type DeleteModalState = {
  isOpen: boolean;
  mode: 'single' | 'bulk';
  roundIds: string[];
  roundNames: string[];
};

type VisibilityModalState = {
  isOpen: boolean;
  roundIds: string[];
  selectedVisibility: 'public' | 'unlisted' | 'private';
};

const VISIBILITY_OPTIONS = [
  { value: 'public', label: '公開', icon: 'bi-globe', description: '全員に公開' },
  { value: 'unlisted', label: '限定公開', icon: 'bi-link-45deg', description: 'グループメンバーのみ' },
  { value: 'private', label: '非公開', icon: 'bi-lock', description: '自分だけ' },
] as const;

export default function Rounds() {
  const navigate = useNavigate();
  const location = useLocation();
  const [rounds, setRounds] = useState<Round[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [totalResults, setTotalResults] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [filters, setFilters] = useState<Filters>({ ...defaultFilters });
  const [appliedFilters, setAppliedFilters] = useState<Filters>({ ...defaultFilters });
  const [selectedRounds, setSelectedRounds] = useState<Set<string>>(new Set());
  const [expandedRounds, setExpandedRounds] = useState<Set<string>>(new Set());
  const [deleteModal, setDeleteModal] = useState<DeleteModalState | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [visibilityModal, setVisibilityModal] = useState<VisibilityModalState | null>(null);
  const [isUpdatingVisibility, setIsUpdatingVisibility] = useState(false);
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const isSearchFieldOpen = searchExpanded || Boolean(filters.q);
  const hasSearchApplied = Boolean(appliedFilters.q);
  const hasAdvancedFiltersApplied = Boolean(
    appliedFilters.start ||
    appliedFilters.end ||
    (appliedFilters.course && appliedFilters.course !== '' && appliedFilters.course !== 'all')
  );
  const hasAdvancedInput = Boolean(
    filters.start ||
    filters.end ||
    (filters.course && filters.course !== '' && filters.course !== 'all')
  );
  const filterFormDirty = !areFiltersEqual(filters, appliedFilters);
  const showResetButton = !filterFormDirty && hasAdvancedFiltersApplied;
  const hasAnyActiveFilters = hasSearchApplied || hasAdvancedFiltersApplied;
  const noResults = !loading && totalResults === 0;
  const emptyResultMessage = hasAnyActiveFilters
    ? '検索・絞り込み条件に一致するラウンドが見つかりませんでした。'
    : 'まだラウンドが登録されていません。';
  const noSearchResults = noResults && hasSearchApplied;
  const noFilterResults = noResults && hasAdvancedFiltersApplied;
  const selectedCount = selectedRounds.size;

  useEffect(() => {
    fetchRounds();
  }, []);

  // Re-fetch rounds when returning to this page (e.g., after completing a round)
  useEffect(() => {
    fetchRounds(appliedFilters);
  }, [location.key]);

  const fetchRounds = async (activeFilters: Filters = filters) => {
    try {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      if (activeFilters.q) params.append('q', activeFilters.q);
      if (activeFilters.start) params.append('start', activeFilters.start);
      if (activeFilters.end) params.append('end', activeFilters.end);
      if (activeFilters.course && activeFilters.course !== 'all') params.append('course', activeFilters.course);

      const queryString = params.toString();
      const endpoint = queryString ? `/rounds?${queryString}` : '/rounds';
      const response = await apiClient.get(endpoint);
      const items = response.data.items || response.data;
      setRounds(items);
      setTotalResults(response.data.total || (response.data.items?.length || response.data.length));
      setHasMore(response.data.has_more || false);
      setAppliedFilters({ ...activeFilters });
      setSelectedRounds(new Set());
      setExpandedRounds(new Set());
    } catch (err: any) {
      console.error('Failed to fetch rounds:', err);
      if (err.code === 'ERR_NETWORK' || !err.response) {
        setError('サーバーに接続できませんでした。バックエンドサーバーが起動しているか確認してください。');
      } else if (err.response?.status >= 500) {
        setError('サーバーエラーが発生しました。しばらく時間をおいて再度お試しください。');
      } else {
        setError(err.response?.data?.detail || 'データの取得に失敗しました。');
      }
      setRounds([]);
      setTotalResults(0);
    } finally {
      setLoading(false);
    }
  };

  const handleSearchToggle = () => {
    setSearchExpanded((prev) => {
      const next = !prev;
      if (!prev && !filters.q) {
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
        });
      }
      return next;
    });
  };

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchRounds(filters);
  };

  const handleFilterReset = () => {
    setFilters({ ...defaultFilters });
    setSearchExpanded(false);
    setFiltersOpen(false);
    fetchRounds(defaultFilters);
  };

  const toggleRound = (roundId: string) => {
    const newExpanded = new Set(expandedRounds);
    if (newExpanded.has(roundId)) {
      newExpanded.delete(roundId);
    } else {
      newExpanded.add(roundId);
    }
    setExpandedRounds(newExpanded);
  };

  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedRounds(new Set(rounds.map(r => r.id)));
    } else {
      setSelectedRounds(new Set());
    }
  };

  const toggleSelectRound = (roundId: string) => {
    const newSelected = new Set(selectedRounds);
    if (newSelected.has(roundId)) {
      newSelected.delete(roundId);
    } else {
      newSelected.add(roundId);
    }
    setSelectedRounds(newSelected);
  };

  const openSingleDeleteModal = (roundId: string, roundName: string) => {
    setDeleteModal({
      isOpen: true,
      mode: 'single',
      roundIds: [roundId],
      roundNames: [roundName],
    });
  };

  const handleBulkDeleteClick = () => {
    if (selectedRounds.size === 0) return;
    const ids = Array.from(selectedRounds);
    const names = rounds
      .filter((round) => selectedRounds.has(round.id))
      .map((round) => round.round_name || round.course_name || '未設定コース');

    setDeleteModal({
      isOpen: true,
      mode: 'bulk',
      roundIds: ids,
      roundNames: names,
    });
  };

  const closeDeleteModal = (force = false) => {
    if (isDeleting && !force) return;
    setDeleteModal(null);
  };

  const confirmDeleteRounds = async () => {
    if (!deleteModal) return;

    const { roundIds, mode } = deleteModal;
    setIsDeleting(true);

    const succeededIds: string[] = [];
    let alreadyMissingCount = 0;
    const failedMessages: string[] = [];

    try {
      for (const roundId of roundIds) {
        try {
          await apiClient.delete(`/rounds/${roundId}`);
          succeededIds.push(roundId);
        } catch (error: any) {
          if (error.response?.status === 404) {
            alreadyMissingCount += 1;
            succeededIds.push(roundId);
            continue;
          }
          failedMessages.push(error.response?.data?.detail || 'ラウンドの削除に失敗しました');
        }
      }

      if (succeededIds.length > 0) {
        const successMessage = mode === 'bulk'
          ? `${succeededIds.length}件のラウンドを削除しました`
          : `「${deleteModal.roundNames[0]}」を削除しました`;
        toast.success(successMessage);
        const succeededSet = new Set(succeededIds);
        setRounds((prev) => prev.filter((r) => !succeededSet.has(r.id)));
        setSelectedRounds((prev) => {
          const updated = new Set(prev);
          succeededIds.forEach((id) => updated.delete(id));
          return updated;
        });
        setExpandedRounds((prev) => {
          const updated = new Set(prev);
          succeededIds.forEach((id) => updated.delete(id));
          return updated;
        });
        setTotalResults((prev) => Math.max(prev - succeededIds.length, 0));
      }

      if (alreadyMissingCount > 0) {
        toast('既に削除済みのラウンドが含まれていました');
      }

      if (failedMessages.length > 0) {
        toast.error(`${failedMessages.length}件のラウンドの削除に失敗しました`);
        console.error('Failed to delete some rounds:', failedMessages);
        await fetchRounds(appliedFilters);
      }
    } finally {
      setIsDeleting(false);
      closeDeleteModal(true);
    }
  };

  // 公開範囲変更モーダル
  const handleBulkVisibilityClick = () => {
    if (selectedRounds.size === 0) return;
    const ids = Array.from(selectedRounds);
    setVisibilityModal({
      isOpen: true,
      roundIds: ids,
      selectedVisibility: 'public',
    });
  };

  const closeVisibilityModal = () => {
    if (isUpdatingVisibility) return;
    setVisibilityModal(null);
  };

  const confirmUpdateVisibility = async () => {
    if (!visibilityModal) return;

    const { roundIds, selectedVisibility } = visibilityModal;
    setIsUpdatingVisibility(true);

    try {
      const response = await apiClient.patch('/rounds/bulk/visibility', {
        round_ids: roundIds,
        visibility: selectedVisibility,
      });

      const { updated_count } = response.data;

      if (updated_count > 0) {
        toast.success(`${updated_count}件のラウンドの公開範囲を変更しました`);

        // ローカルの状態を更新
        const visibilityLabel = VISIBILITY_OPTIONS.find(o => o.value === selectedVisibility)?.label || '';
        setRounds((prev) => prev.map((r) => {
          if (roundIds.includes(r.id)) {
            return { ...r, visibility: selectedVisibility, visibility_display: visibilityLabel };
          }
          return r;
        }));
        setSelectedRounds(new Set());
      }
    } catch (error: any) {
      toast.error(error.response?.data?.detail || '公開範囲の変更に失敗しました');
    } finally {
      setIsUpdatingVisibility(false);
      setVisibilityModal(null);
    }
  };

  if (loading) {
    return (
      <div className="history-shell">
        <p>読み込み中...</p>
      </div>
    );
  }

  return (
    <div className="history-shell">
      <header className="history-hero">
        <div className="history-hero__content">
          <div>
            <h2>スコア履歴</h2>
            <p>直近のラウンドを表示します。条件を絞り込んで過去のデータもさっと確認しましょう。</p>
          </div>
        </div>
      </header>

      <section className="history-filter" aria-label="スコア履歴フィルタ">
        <form onSubmit={handleFilterSubmit} className="history-filter__form">
          <div className="history-filter__row">
            <div className={`history-search ${isSearchFieldOpen ? 'expanded' : ''}`}>
              <button
                type="button"
                className="history-search__toggle"
                aria-label="キーワード検索を展開"
                aria-expanded={isSearchFieldOpen}
                aria-controls="history-search-input"
                onClick={handleSearchToggle}
              >
                <i className="bi bi-search" aria-hidden="true"></i>
                <span className="sr-only">検索</span>
              </button>
              <input
                ref={searchInputRef}
                id="history-search-input"
                type="search"
                className="history-search__input"
                value={filters.q}
                onChange={(e) => setFilters({ ...filters, q: e.target.value })}
                placeholder="コース名 / ラウンド名 / メモ"
                autoComplete="off"
                aria-label="キーワード検索"
              />
            </div>
            <button
              type="button"
              className={`history-filter__toggle ${filtersOpen ? 'active' : ''}`}
              aria-label="期間フィルタを切り替え"
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen(prev => !prev)}
            >
              <i className="bi bi-funnel" aria-hidden="true"></i>
            </button>
          </div>

          {filtersOpen && (
            <>
              <div className="history-filter__grid history-filter__advanced">
                <label className="history-filter__field">
                  <span>期間開始</span>
                  <input
                    type="date"
                    value={filters.start}
                    onChange={(e) => setFilters({ ...filters, start: e.target.value })}
                  />
                </label>
                <label className="history-filter__field">
                  <span>期間終了</span>
                  <input
                    type="date"
                    value={filters.end}
                    onChange={(e) => setFilters({ ...filters, end: e.target.value })}
                  />
                </label>
              </div>
              <div className="history-filter__actions">
                {showResetButton ? (
                  <button type="button" onClick={handleFilterReset} className="ghost-btn">
                    リセット
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="primary-btn"
                    disabled={!filterFormDirty && !hasAdvancedInput}
                  >
                    絞り込む
                  </button>
                )}
              </div>
            </>
          )}
        </form>
        {(noSearchResults || noFilterResults) && (
          <p className="history-filter__empty" role="status">
            {noSearchResults && '検索キーワードに一致する結果がありません。'}
            {noSearchResults && noFilterResults && <br />}
            {noFilterResults && '絞り込み条件を調整してください。'}
          </p>
        )}
      </section>

      {error && (
        <section className="history-error" role="alert">
          <div className="history-error__content">
            <i className="bi bi-exclamation-triangle" aria-hidden="true"></i>
            <p>{error}</p>
            <button type="button" className="primary-btn" onClick={() => fetchRounds(appliedFilters)}>
              <i className="bi bi-arrow-clockwise" aria-hidden="true"></i>
              再試行
            </button>
          </div>
        </section>
      )}

      <section className="history-results" aria-live="polite">
        <header className="history-results__meta">
          <p>該当 {totalResults} 件（表示 {rounds.length} 件）</p>
          {hasMore && (
            <p className="history-results__hint">
              さらに過去のラウンドを見るには検索条件を追加してください。
            </p>
          )}
        </header>

        {rounds.length > 0 ? (
          <div className="history-bulk-form">
            <div className="history-bulk-toolbar" aria-label="一括操作">
              <label className="history-select-all">
                <input
                  type="checkbox"
                  checked={selectedRounds.size === rounds.length && rounds.length > 0}
                  onChange={(e) => toggleSelectAll(e.target.checked)}
                />
                <span>全て選択</span>
              </label>
              <div className="history-bulk-toolbar__actions">
                <span className="history-bulk-toolbar__count">選択中 {selectedCount} 件</span>
                <button
                  type="button"
                  className="history-bulk-visibility"
                  onClick={handleBulkVisibilityClick}
                  disabled={selectedCount === 0}
                >
                  <i className="bi bi-eye" aria-hidden="true"></i>
                  <span>公開範囲</span>
                </button>
                <button
                  type="button"
                  className="history-bulk-delete"
                  onClick={handleBulkDeleteClick}
                  disabled={selectedCount === 0}
                >
                  <i className="bi bi-trash" aria-hidden="true"></i>
                  <span>削除</span>
                </button>
              </div>
            </div>
            <ul className="history-list">
              {rounds.map((round) => (
                <li key={round.id}>
                  <details
                    className={`history-item ${expandedRounds.has(round.id) ? 'open' : ''}`}
                    open={expandedRounds.has(round.id)}
                  >
                    <summary onClick={(e) => {
                      e.preventDefault();
                      toggleRound(round.id);
                    }}>
                      <label className="history-select" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedRounds.has(round.id)}
                          onChange={() => toggleSelectRound(round.id)}
                        />
                        <span className="sr-only">{new Date(round.played_at).toLocaleDateString('ja-JP')} を選択</span>
                      </label>
                      <div className="history-summary">
                        <div className="history-summary__row history-summary__row--top">
                          <span className="history-date">
                            {new Date(round.played_at).toLocaleDateString('ja-JP', { year: 'numeric', month: '2-digit', day: '2-digit' }).replace(/\//g, '/')}
                          </span>
                          <span className="history-score">
                            {round.total_strokes}
                            {round.score_display && (
                              <span className="history-score__delta">{round.score_display}</span>
                            )}
                          </span>
                          {round.status === 'draft' && (
                            <span className="history-status history-status--draft">下書き</span>
                          )}
                          {round.status === 'completed' && (
                            <span className="history-status history-status--completed">完了</span>
                          )}
                        </div>
                        <div className="history-summary__row history-summary__row--bottom">
                          <span
                            className="history-course"
                            title={round.round_name || round.course_name || '未設定コース'}
                          >
                            {round.round_name || round.course_name || '未設定コース'}
                          </span>
                          <span className={`history-visibility history-visibility--${round.visibility}`}>
                            <i className={`bi ${round.visibility === 'public' ? 'bi-globe' : round.visibility === 'unlisted' ? 'bi-link-45deg' : 'bi-lock'}`} aria-hidden="true"></i>
                            {round.visibility_display}
                          </span>
                        </div>
                      </div>
                    </summary>
                    <div className="history-item__body">
                      <dl>
                        <div>
                          <dt>SG合計</dt>
                          <dd>{typeof round.sg_total === 'number' ? round.sg_total.toFixed(2) : '-'}</dd>
                        </div>
                        <div>
                          <dt>SG内訳</dt>
                          <dd>
                            OTT {typeof round.sg_off_tee === 'number' ? round.sg_off_tee.toFixed(2) : '-'} /
                            APP {typeof round.sg_approach === 'number' ? round.sg_approach.toFixed(2) : '-'} /
                            ARG {typeof round.sg_around_green === 'number' ? round.sg_around_green.toFixed(2) : '-'} /
                            PUT {typeof round.sg_putting === 'number' ? round.sg_putting.toFixed(2) : '-'}
                          </dd>
                        </div>
                        <div>
                          <dt>パット数</dt>
                          <dd>{round.putts ?? '-'}</dd>
                        </div>
                        <div>
                          <dt>フェアウェイ</dt>
                          <dd>{round.fairways_hit ?? '-'} / {round.holes_played ?? '-'}</dd>
                        </div>
                        {round.notes && (
                          <div>
                            <dt>メモ</dt>
                            <dd>{round.notes}</dd>
                          </div>
                        )}
                      </dl>
                      <div className="history-item__actions">
                        <button
                          className="history-item__detail"
                          onClick={() => navigate(`/rounds/${round.id}`)}
                        >
                          スコア詳細
                        </button>
                        <button
                          className="history-item__edit"
                          onClick={() => navigate(`/rounds/${round.id}/edit`)}
                        >
                          ラウンド設定
                        </button>
                        <button
                          className="history-item__edit"
                          onClick={() => navigate(`/rounds/${round.id}/shots`)}
                        >
                          ショット入力
                        </button>
                        <button
                          className="history-item__delete"
                          onClick={() => openSingleDeleteModal(round.id, round.round_name || round.course_name || '未設定コース')}
                        >
                          削除
                        </button>
                      </div>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="history-empty">{emptyResultMessage}</p>
        )}
      </section>

      {/* 削除確認モーダル */}
      {deleteModal?.isOpen && (
        <div className="delete-modal-overlay" onClick={() => closeDeleteModal()}>
          <div className="delete-modal" onClick={(e) => e.stopPropagation()}>
            <div className="delete-modal__header">
              <h3>{deleteModal.mode === 'bulk' ? '選択したラウンドを削除' : 'ラウンドの削除'}</h3>
            </div>
            <div className="delete-modal__body">
              {deleteModal.mode === 'bulk' ? (
                <>
                  <p>{deleteModal.roundIds.length}件のラウンドを削除しますか？</p>
                  <ul className="delete-modal__list">
                    {deleteModal.roundNames.slice(0, 3).map((name, index) => (
                      <li key={`${name}-${index}`}>{name}</li>
                    ))}
                  </ul>
                  {deleteModal.roundNames.length > 3 && (
                    <p className="delete-modal__more">他 {deleteModal.roundNames.length - 3} 件</p>
                  )}
                </>
              ) : (
                <p>「{deleteModal.roundNames[0]}」を削除しますか？</p>
              )}
              <p className="delete-modal__warning">この操作は取り消せません。</p>
            </div>
            <div className="delete-modal__footer">
              <button
                className="delete-modal__cancel"
                onClick={() => closeDeleteModal()}
                disabled={isDeleting}
              >
                キャンセル
              </button>
              <button
                className="delete-modal__confirm"
                onClick={confirmDeleteRounds}
                disabled={isDeleting}
              >
                {isDeleting ? '削除中...' : '削除する'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 公開範囲変更モーダル */}
      {visibilityModal?.isOpen && (
        <div className="visibility-modal-overlay" onClick={closeVisibilityModal}>
          <div className="visibility-modal" onClick={(e) => e.stopPropagation()}>
            <div className="visibility-modal__header">
              <h3>公開範囲を変更</h3>
              <p className="visibility-modal__count">{visibilityModal.roundIds.length}件のラウンドを変更</p>
            </div>
            <div className="visibility-modal__body">
              <div className="visibility-options">
                {VISIBILITY_OPTIONS.map((option) => (
                  <label
                    key={option.value}
                    className={`visibility-option ${visibilityModal.selectedVisibility === option.value ? 'selected' : ''}`}
                  >
                    <input
                      type="radio"
                      name="visibility"
                      value={option.value}
                      checked={visibilityModal.selectedVisibility === option.value}
                      onChange={() => setVisibilityModal({ ...visibilityModal, selectedVisibility: option.value })}
                    />
                    <div className="visibility-option__content">
                      <i className={`bi ${option.icon}`} aria-hidden="true"></i>
                      <div>
                        <span className="visibility-option__label">{option.label}</span>
                        <span className="visibility-option__desc">{option.description}</span>
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            </div>
            <div className="visibility-modal__footer">
              <button
                className="visibility-modal__cancel"
                onClick={closeVisibilityModal}
                disabled={isUpdatingVisibility}
              >
                キャンセル
              </button>
              <button
                className="visibility-modal__confirm"
                onClick={confirmUpdateVisibility}
                disabled={isUpdatingVisibility}
              >
                {isUpdatingVisibility ? '変更中...' : '変更する'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
