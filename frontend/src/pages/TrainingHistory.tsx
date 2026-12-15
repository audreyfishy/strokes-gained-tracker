import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import './TrainingHistory.css';
import { TrainingSession, TrainingExercise } from '../types/training';
import { fetchTrainingSessions } from '../api/training';

// 期間プリセット型
type PeriodPresetOption = '1w' | '1m' | '3m' | '6m' | '1y' | 'all';
type PeriodPreset = PeriodPresetOption | 'custom';

const periodOptions: { label: string; value: PeriodPresetOption }[] = [
  { label: '1週間', value: '1w' },
  { label: '1ヶ月', value: '1m' },
  { label: '3ヶ月', value: '3m' },
  { label: '半年', value: '6m' },
  { label: '1年', value: '1y' },
  { label: '全期間', value: 'all' },
];

const formatDateInput = (date: Date) => date.toISOString().split('T')[0];

const subtractDays = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() - (days - 1));
  return date;
};

const getPresetRange = (preset: PeriodPresetOption) => {
  const today = new Date();
  switch (preset) {
    case '1w':
      return { start: formatDateInput(subtractDays(7)), end: formatDateInput(today) };
    case '1m':
      return { start: formatDateInput(subtractDays(30)), end: formatDateInput(today) };
    case '3m':
      return { start: formatDateInput(subtractDays(90)), end: formatDateInput(today) };
    case '6m':
      return { start: formatDateInput(subtractDays(180)), end: formatDateInput(today) };
    case '1y':
      return { start: formatDateInput(subtractDays(365)), end: formatDateInput(today) };
    case 'all':
    default:
      return { start: '', end: '' };
  }
};

// === 検索用正規化ユーティリティ ===
const romajiToHiragana: { [key: string]: string } = {
  a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お',
  ka: 'か', ki: 'き', ku: 'く', ke: 'け', ko: 'こ',
  sa: 'さ', shi: 'し', su: 'す', se: 'せ', so: 'そ',
  ta: 'た', chi: 'ち', tsu: 'つ', te: 'て', to: 'と',
  na: 'な', ni: 'に', nu: 'ぬ', ne: 'ね', no: 'の',
  ha: 'は', hi: 'ひ', fu: 'ふ', he: 'へ', ho: 'ほ',
  ma: 'ま', mi: 'み', mu: 'む', me: 'め', mo: 'も',
  ya: 'や', yu: 'ゆ', yo: 'よ',
  ra: 'ら', ri: 'り', ru: 'る', re: 'れ', ro: 'ろ',
  wa: 'わ', wo: 'を', n: 'ん',
  ga: 'が', gi: 'ぎ', gu: 'ぐ', ge: 'げ', go: 'ご',
  za: 'ざ', ji: 'じ', zu: 'ず', ze: 'ぜ', zo: 'ぞ',
  da: 'だ', di: 'ぢ', du: 'づ', de: 'で', do: 'ど',
  ba: 'ば', bi: 'び', bu: 'ぶ', be: 'べ', bo: 'ぼ',
  pa: 'ぱ', pi: 'ぴ', pu: 'ぷ', pe: 'ぺ', po: 'ぽ',
  kya: 'きゃ', kyu: 'きゅ', kyo: 'きょ',
  sha: 'しゃ', shu: 'しゅ', sho: 'しょ',
  cha: 'ちゃ', chu: 'ちゅ', cho: 'ちょ',
  nya: 'にゃ', nyu: 'にゅ', nyo: 'にょ',
  hya: 'ひゃ', hyu: 'ひゅ', hyo: 'ひょ',
  mya: 'みゃ', myu: 'みゅ', myo: 'みょ',
  rya: 'りゃ', ryu: 'りゅ', ryo: 'りょ',
  gya: 'ぎゃ', gyu: 'ぎゅ', gyo: 'ぎょ',
  ja: 'じゃ', ju: 'じゅ', jo: 'じょ',
  bya: 'びゃ', byu: 'びゅ', byo: 'びょ',
  pya: 'ぴゃ', pyu: 'ぴゅ', pyo: 'ぴょ',
};

const katakanaToHiragana = (str: string): string =>
  str.replace(/[\u30a1-\u30f6]/g, (match) => String.fromCharCode(match.charCodeAt(0) - 0x60));

const convertRomajiToHiragana = (input: string): string => {
  let result = '';
  let remaining = input.toLowerCase();

  while (remaining.length > 0) {
    let matched = false;
    for (let len = 3; len >= 1; len--) {
      const substr = remaining.substring(0, len);
      if (romajiToHiragana[substr]) {
        result += romajiToHiragana[substr];
        remaining = remaining.substring(len);
        matched = true;
        break;
      }
    }
    if (!matched) {
      result += remaining[0];
      remaining = remaining.substring(1);
    }
  }

  return result;
};

const normalizeForSearch = (text: string): string[] => {
  if (!text) return [];
  const lowered = text.toLowerCase();
  const hiragana = katakanaToHiragana(lowered);
  const variants = new Set<string>([lowered, hiragana]);

  if (/^[a-z]+$/i.test(text)) {
    variants.add(convertRomajiToHiragana(lowered));
  }

  return Array.from(variants).filter(Boolean);
};

const matchesExerciseSearch = (exercise: TrainingExercise, normalizedTerms: string[]) => {
  if (!normalizedTerms.length) return true;
  const candidateTexts = [exercise.exercise_name, exercise.exercise_reading, exercise.notes]
    .filter((text): text is string => Boolean(text));

  const candidateVariants = candidateTexts.flatMap((text) => normalizeForSearch(text));
  return candidateVariants.some((variant) =>
    normalizedTerms.some((term) => variant.includes(term))
  );
};

const STORAGE_KEY = 'sg_tracker_training_sessions';

export default function TrainingHistory() {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<TrainingSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('1w');
  const [filter, setFilter] = useState(() => {
    const range = getPresetRange('1w');
    return {
      start: range.start,
      end: range.end,
      exercise: '',
    };
  });

  useEffect(() => {
    loadSessions();
  }, []);

  const loadSessions = async () => {
    try {
      setLoading(true);

      // サーバーからデータを取得
      let allSessions: TrainingSession[] = [];
      try {
        allSessions = await fetchTrainingSessions({ limit: 365 });
        // ローカルストレージにもマージ
        if (allSessions.length > 0) {
          const stored = localStorage.getItem(STORAGE_KEY);
          const localSessions: TrainingSession[] = stored ? JSON.parse(stored) : [];
          const sessionMap = new Map<string, TrainingSession>();
          localSessions.forEach(s => sessionMap.set(s.id ?? s.session_date, s));
          allSessions.forEach(s => sessionMap.set(s.id ?? s.session_date, s));
          localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(sessionMap.values())));
        }
      } catch (error) {
        console.warn('Failed to fetch from server, using localStorage:', error);
        const stored = localStorage.getItem(STORAGE_KEY);
        allSessions = stored ? JSON.parse(stored) : [];
      }

      // Filter and sort
      let filteredSessions = allSessions.filter(s => s.exercises && s.exercises.length > 0);
      const exerciseQuery = filter.exercise.trim();
      const normalizedSearchTerms = exerciseQuery ? normalizeForSearch(exerciseQuery) : [];

      if (filter.start) {
        filteredSessions = filteredSessions.filter(s => s.session_date >= filter.start);
      }
      if (filter.end) {
        filteredSessions = filteredSessions.filter(s => s.session_date <= filter.end);
      }
      if (normalizedSearchTerms.length) {
        filteredSessions = filteredSessions.filter(s =>
          s.exercises.some(ex => matchesExerciseSearch(ex, normalizedSearchTerms))
        );
      }

      // Sort by date descending
      filteredSessions.sort((a, b) => b.session_date.localeCompare(a.session_date));

      setSessions(filteredSessions);
    } catch (error) {
      console.error('Failed to load sessions:', error);
    } finally {
      setLoading(false);
    }
  };

  const handlePeriodChange = (preset: PeriodPresetOption) => {
    setPeriodPreset(preset);
    const range = getPresetRange(preset);
    setFilter((prev) => ({
      ...prev,
      start: range.start,
      end: range.end,
    }));
  };

  const handleDateChange = (field: 'start' | 'end', value: string) => {
    setPeriodPreset('custom');
    setFilter((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleResetFilters = () => {
    const range = getPresetRange('1w');
    setPeriodPreset('1w');
    setFilter({
      start: range.start,
      end: range.end,
      exercise: '',
    });
  };

  useEffect(() => {
    loadSessions();
  }, [filter]);

  interface GroupedExercise {
    name: string;
    reading?: string;
    sets: TrainingExercise[];
  }

  const groupExercisesByName = (exercises: TrainingExercise[]): GroupedExercise[] => {
    const map = new Map<string, GroupedExercise>();
    exercises.forEach((ex) => {
      const existing = map.get(ex.exercise_name);
      if (existing) {
        existing.sets.push(ex);
      } else {
        map.set(ex.exercise_name, {
          name: ex.exercise_name,
          reading: ex.exercise_reading,
          sets: [ex],
        });
      }
    });
    return Array.from(map.values());
  };

  const getTotalExercises = (session: TrainingSession) => session.exercises.length;

  const getTotalSets = (session: TrainingSession) => session.exercises.length;

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('ja-JP', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'short'
    });
  };

  const formatTime = (isoString: string) => {
    const date = new Date(isoString);
    return date.toLocaleTimeString('ja-JP', {
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  if (loading) {
    return (
      <div className="training-history-shell">
        <p>読み込み中...</p>
      </div>
    );
  }

  return (
    <div className="training-history-shell">
      <header className="history-header">
        <div>
          <h2>トレーニング履歴</h2>
          <p>過去のトレーニングセッションを確認できます</p>
        </div>
        <button onClick={() => navigate('/training')} className="primary-btn">
          記録する
        </button>
      </header>

      {/* Period presets */}
      <section className="history-periods" aria-label="期間プリセット">
        {periodOptions.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`period-chip ${periodPreset === option.value ? 'is-active' : ''}`}
            onClick={() => handlePeriodChange(option.value)}
          >
            {option.label}
          </button>
        ))}
        {periodPreset === 'custom' && (
          <span className="period-chip period-chip--custom">カスタム期間</span>
        )}
      </section>

      {/* Filters */}
      <section className="history-filters">
        <div className="filter-group">
          <label>開始日</label>
          <input
            type="date"
            value={filter.start}
            onChange={(e) => handleDateChange('start', e.target.value)}
          />
        </div>
        <div className="filter-group">
          <label>終了日</label>
          <input
            type="date"
            value={filter.end}
            onChange={(e) => handleDateChange('end', e.target.value)}
          />
        </div>
        <div className="filter-group">
          <label>種目検索</label>
          <input
            type="text"
            value={filter.exercise}
            onChange={(e) => setFilter({ ...filter, exercise: e.target.value })}
            placeholder="例: ベンチプレス"
          />
        </div>
        <button
          onClick={handleResetFilters}
          className="ghost-btn"
        >
          リセット
        </button>
      </section>

      {/* Sessions List */}
      <section className="history-list">
        <p className="history-count">　該当: {sessions.length}セッション</p>

        {sessions.length === 0 ? (
          <div className="empty-state">
            <p>トレーニング記録がありません</p>
          </div>
        ) : (
          <div className="sessions-grid">
            {sessions.map((session) => (
              <div
                key={session.id}
                className="session-card"
                onClick={() => navigate(`/training?date=${session.session_date}`)}
              >
                <div className="session-header">
                  <h3>{formatDate(session.session_date)}</h3>
                  <div className="session-stats">
                    <span>{groupExercisesByName(session.exercises).length}種目 / {getTotalSets(session)}セット</span>
                  </div>
                </div>

                <div className="session-exercises">
                  {groupExercisesByName(session.exercises).map((group) => (
                    <div key={group.name} className="exercise-group">
                      <div className="exercise-group-header">
                        <span className="exercise-name">{group.name}</span>
                        <span className="exercise-group-badge">{group.sets.length}セット</span>
                      </div>
                      <div className="exercise-group-sets">
                        {group.sets.map((exercise) => (
                          <div key={exercise.id} className="exercise-set-row">
                            <span className="exercise-set-reps">{exercise.reps}回</span>
                            {exercise.weight && (
                              <span className="exercise-set-weight">{exercise.weight}kg</span>
                            )}
                            <span className="exercise-set-time">{formatTime(exercise.recorded_at)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

