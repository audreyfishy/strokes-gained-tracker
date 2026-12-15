import { useState, useEffect, useRef, useCallback, Fragment } from 'react';
import toast from 'react-hot-toast';
import './Training.css';
import { TrainingExercise, TrainingSession } from '../types/training';
import {
  fetchTrainingSessionByDate,
  fetchTrainingSessions,
  upsertTrainingSession,
} from '../api/training';

interface ExerciseSuggestion {
  exercise_name: string;
  exercise_reading?: string;
  count: number;
  recent_reps?: string;
  recent_weight?: string;
  recent_notes?: string;
}

// ローマ字からひらがなへの変換マップ
const romajiToHiragana: { [key: string]: string } = {
  'a': 'あ', 'i': 'い', 'u': 'う', 'e': 'え', 'o': 'お',
  'ka': 'か', 'ki': 'き', 'ku': 'く', 'ke': 'け', 'ko': 'こ',
  'sa': 'さ', 'shi': 'し', 'su': 'す', 'se': 'せ', 'so': 'そ',
  'ta': 'た', 'chi': 'ち', 'tsu': 'つ', 'te': 'て', 'to': 'と',
  'na': 'な', 'ni': 'に', 'nu': 'ぬ', 'ne': 'ね', 'no': 'の',
  'ha': 'は', 'hi': 'ひ', 'fu': 'ふ', 'he': 'へ', 'ho': 'ほ',
  'ma': 'ま', 'mi': 'み', 'mu': 'む', 'me': 'め', 'mo': 'も',
  'ya': 'や', 'yu': 'ゆ', 'yo': 'よ',
  'ra': 'ら', 'ri': 'り', 'ru': 'る', 're': 'れ', 'ro': 'ろ',
  'wa': 'わ', 'wo': 'を', 'n': 'ん',
  'ga': 'が', 'gi': 'ぎ', 'gu': 'ぐ', 'ge': 'げ', 'go': 'ご',
  'za': 'ざ', 'ji': 'じ', 'zu': 'ず', 'ze': 'ぜ', 'zo': 'ぞ',
  'da': 'だ', 'di': 'ぢ', 'du': 'づ', 'de': 'で', 'do': 'ど',
  'ba': 'ば', 'bi': 'び', 'bu': 'ぶ', 'be': 'べ', 'bo': 'ぼ',
  'pa': 'ぱ', 'pi': 'ぴ', 'pu': 'ぷ', 'pe': 'ぺ', 'po': 'ぽ',
  'kya': 'きゃ', 'kyu': 'きゅ', 'kyo': 'きょ',
  'sha': 'しゃ', 'shu': 'しゅ', 'sho': 'しょ',
  'cha': 'ちゃ', 'chu': 'ちゅ', 'cho': 'ちょ',
  'nya': 'にゃ', 'nyu': 'にゅ', 'nyo': 'にょ',
  'hya': 'ひゃ', 'hyu': 'ひゅ', 'hyo': 'ひょ',
  'mya': 'みゃ', 'myu': 'みゅ', 'myo': 'みょ',
  'rya': 'りゃ', 'ryu': 'りゅ', 'ryo': 'りょ',
  'gya': 'ぎゃ', 'gyu': 'ぎゅ', 'gyo': 'ぎょ',
  'ja': 'じゃ', 'ju': 'じゅ', 'jo': 'じょ',
  'bya': 'びゃ', 'byu': 'びゅ', 'byo': 'びょ',
  'pya': 'ぴゃ', 'pyu': 'ぴゅ', 'pyo': 'ぴょ',
};

// カタカナからひらがなへの変換
const katakanaToHiragana = (str: string): string => {
  return str.replace(/[\u30a1-\u30f6]/g, (match) => {
    const chr = match.charCodeAt(0) - 0x60;
    return String.fromCharCode(chr);
  });
};

// ローマ字からひらがなへの変換（部分一致対応）
const convertRomajiToHiragana = (input: string): string => {
  let result = '';
  let remaining = input.toLowerCase();

  while (remaining.length > 0) {
    let matched = false;
    // 長い文字列から順にマッチング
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

// 検索用の正規化（ひらがな、カタカナ、ローマ字すべてに対応）
const normalizeForSearch = (text: string): string[] => {
  const hiragana = katakanaToHiragana(text.toLowerCase());
  const possibilities = [
    text.toLowerCase(),
    hiragana,
  ];

  // ローマ字の場合はひらがなにも変換
  if (/^[a-z]+$/i.test(text)) {
    possibilities.push(convertRomajiToHiragana(text.toLowerCase()));
  }

  return possibilities;
};

const STORAGE_KEY = 'sg_tracker_training_sessions';

const readSessionsFromStorage = (): TrainingSession[] => {
  if (typeof window === 'undefined') return [];
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored ? (JSON.parse(stored) as TrainingSession[]) : [];
  } catch (error) {
    console.error('Failed to load sessions:', error);
    return [];
  }
};

const writeSessionsToStorage = (sessions: TrainingSession[]) => {
  if (typeof window === 'undefined') return;
  try {
    console.log('[Training] Saving to localStorage:', sessions.length, 'sessions');
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  } catch (error) {
    console.error('Failed to save sessions:', error);
  }
};

const upsertSessionInStorage = (session: TrainingSession) => {
  console.log('[Training] upsertSessionInStorage called:', session.session_date, session.exercises.length, 'exercises');
  const sessions = readSessionsFromStorage();
  const identifier = session.id ?? session.session_date;
  const indexById = sessions.findIndex(
    (existing) => (existing.id ?? existing.session_date) === identifier
  );

  if (indexById >= 0) {
    sessions[indexById] = session;
  } else {
    const indexByDate = sessions.findIndex(
      (existing) => existing.session_date === session.session_date
    );
    if (indexByDate >= 0) {
      sessions[indexByDate] = session;
    } else {
      sessions.push(session);
    }
  }

  writeSessionsToStorage(sessions);
};

const mergeSessionsIntoStorage = (incoming: TrainingSession[]) => {
  if (!incoming.length) return;
  const map = new Map<string, TrainingSession>();
  readSessionsFromStorage().forEach((session) => {
    map.set(session.id ?? session.session_date, session);
  });
  incoming.forEach((session) => {
    map.set(session.id ?? session.session_date, session);
  });
  writeSessionsToStorage(Array.from(map.values()));
};

const findSessionInStorageByDate = (date: string): TrainingSession | undefined => {
  return readSessionsFromStorage().find((session) => session.session_date === date);
};

const generateSessionId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

const createEmptySession = (date: string): TrainingSession => ({
  id: generateSessionId(),
  session_date: date,
  exercises: [],
  created_at: new Date().toISOString(),
});

export default function Training() {
  const [currentSession, setCurrentSession] = useState<TrainingSession | null>(null);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [loading, setLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<boolean>(false); // サーバーからの取得失敗

  // Input state
  const [exerciseName, setExerciseName] = useState('');
  const [reps, setReps] = useState('');
  const [weight, setWeight] = useState('');
  const [notes, setNotes] = useState('');

  // Suggestions
  const [exerciseSuggestions, setExerciseSuggestions] = useState<ExerciseSuggestion[]>([]);
  const [notesSuggestions, setNotesSuggestions] = useState<string[]>([]);
  const [showExerciseSuggestions, setShowExerciseSuggestions] = useState(false);
  const [showNotesSuggestions, setShowNotesSuggestions] = useState(false);
  const [editingExerciseId, setEditingExerciseId] = useState<string | null>(null);
  const [isAddingExercise, setIsAddingExercise] = useState(false); // 連打防止用
  const [showSuccessFlash, setShowSuccessFlash] = useState(false); // 成功フラッシュ用

  const exerciseInputRef = useRef<HTMLInputElement>(null);
  const repsInputRef = useRef<HTMLInputElement>(null);
  const weightInputRef = useRef<HTMLInputElement>(null);
  const notesInputRef = useRef<HTMLInputElement>(null);
  const loadSuggestions = useCallback(() => {
    try {
      const allSessions = readSessionsFromStorage();

      const exerciseMap = new Map<string, ExerciseSuggestion>();
      const notesSet = new Set<string>();

      allSessions.forEach((session: TrainingSession) => {
        session.exercises?.forEach((ex: TrainingExercise) => {
          if (ex.exercise_name) {
            const existing = exerciseMap.get(ex.exercise_name.toLowerCase());
            if (existing) {
              existing.count++;
              existing.recent_reps = ex.reps;
              existing.recent_weight = ex.weight;
              existing.recent_notes = ex.notes;
              if (ex.exercise_reading) {
                existing.exercise_reading = ex.exercise_reading;
              }
            } else {
              exerciseMap.set(ex.exercise_name.toLowerCase(), {
                exercise_name: ex.exercise_name,
                exercise_reading: ex.exercise_reading,
                count: 1,
                recent_reps: ex.reps,
                recent_weight: ex.weight,
                recent_notes: ex.notes
              });
            }
          }

          if (ex.notes) {
            notesSet.add(ex.notes);
          }
        });
      });

      const sortedExercises = Array.from(exerciseMap.values()).sort((a, b) => b.count - a.count);

      setExerciseSuggestions(sortedExercises);
      setNotesSuggestions(Array.from(notesSet));
    } catch (error) {
      console.error('Failed to load suggestions:', error);
    }
  }, []);

  const calculateUnsyncedTrainingCount = useCallback(async () => {
    // クラウド保存方式になったので未同期カウントは常に0
    return 0;
  }, []);

  useEffect(() => {
    loadSuggestions();
  }, [loadSuggestions]);

  useEffect(() => {
    calculateUnsyncedTrainingCount();
  }, [calculateUnsyncedTrainingCount]);

  useEffect(() => {
    let cancelled = false;

    const fetchSession = async () => {
      setLoading(true);
      setSyncError(null);
      setFetchError(false);

      try {
        const remoteSession = await fetchTrainingSessionByDate(selectedDate);
        if (cancelled) return;

        console.log('[Training] Fetched remote session:', remoteSession);
        const cached = findSessionInStorageByDate(selectedDate);

        if (remoteSession) {
          // リモートにデータがある場合は使用（ただしローカルの方が新しい場合はマージ）
          const remoteExerciseCount = remoteSession.exercises?.length ?? 0;
          const cachedExerciseCount = cached?.exercises?.length ?? 0;

          console.log('[Training] Remote exercises:', remoteExerciseCount, 'Cached exercises:', cachedExerciseCount);

          // ローカルにより多くのデータがある場合は、ローカルを優先（未同期データがある可能性）
          if (cachedExerciseCount > remoteExerciseCount) {
            console.log('[Training] Using cached session (has more exercises)');
            setCurrentSession(cached!);
            // ローカルデータをサーバーに同期
            syncSession(cached!).catch((err) => console.error('[Training] Failed to sync local session:', err));
          } else {
            console.log('[Training] Using remote session with', remoteExerciseCount, 'exercises');
            setCurrentSession(remoteSession);
            upsertSessionInStorage(remoteSession);
          }
        } else {
          // リモートにデータがない場合はキャッシュを使用
          const fallback = cached ?? createEmptySession(selectedDate);
          console.log('[Training] No remote session, using cached with', fallback.exercises?.length ?? 0, 'exercises');
          setCurrentSession(fallback);
          // 空のセッションで上書きしない（キャッシュがある場合）
          if (!cached) {
            upsertSessionInStorage(fallback);
          }
        }

        // フォームの自動入力（前回の続きから入力できるようにする）
        const sessionToUse = remoteSession || cached || createEmptySession(selectedDate);
        if (sessionToUse.exercises && sessionToUse.exercises.length > 0) {
          const lastExercise = sessionToUse.exercises[sessionToUse.exercises.length - 1];
          setExerciseName(lastExercise.exercise_name);
          setReps(lastExercise.reps);
          setWeight(lastExercise.weight || '');
          setNotes(lastExercise.notes || '');
        } else {
          setExerciseName('');
          setReps('');
          setWeight('');
          setNotes('');
        }

        loadSuggestions();
      } catch (error) {
        if (cancelled) return;
        console.error('[Training] Failed to load session:', error);
        console.error('[Training] Error response:', (error as any)?.response?.status, (error as any)?.response?.data);

        const cached = findSessionInStorageByDate(selectedDate);
        const fallback = cached ?? createEmptySession(selectedDate);
        if (!cached) {
          upsertSessionInStorage(fallback);
        }
        setCurrentSession(fallback);

        // フォームの自動入力（エラー時もキャッシュから復元）
        if (fallback.exercises && fallback.exercises.length > 0) {
          const lastExercise = fallback.exercises[fallback.exercises.length - 1];
          setExerciseName(lastExercise.exercise_name);
          setReps(lastExercise.reps);
          setWeight(lastExercise.weight || '');
          setNotes(lastExercise.notes || '');
        } else {
          setExerciseName('');
          setReps('');
          setWeight('');
          setNotes('');
        }

        loadSuggestions();
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchSession();

    return () => {
      cancelled = true;
    };
  }, [selectedDate, loadSuggestions]);

  useEffect(() => {
    let cancelled = false;

    const syncRecentSessions = async () => {
      try {
        const remoteSessions = await fetchTrainingSessions({ limit: 180 });
        if (cancelled) return;
        if (remoteSessions.length) {
          mergeSessionsIntoStorage(remoteSessions);
          loadSuggestions();
        }
      } catch (error) {
        if (!cancelled) {
          console.warn('Failed to sync recent training sessions:', error);
        }
      }
    };

    syncRecentSessions();

    return () => {
      cancelled = true;
    };
  }, [loadSuggestions]);

  const syncSession = useCallback(
    async (session: TrainingSession) => {
      setIsSyncing(true);
      setSyncError(null);
      try {
        const saved = await upsertTrainingSession({
          id: session.id,
          session_date: session.session_date,
          exercises: session.exercises,
        });
        upsertSessionInStorage(saved);
        setCurrentSession(saved);
        loadSuggestions();
        return saved;
      } catch (error) {
        console.error('Failed to sync training session:', error);
        setSyncError('サーバー保存に失敗しました。ネットワークを確認してください。');
        toast.error('サーバー保存に失敗しました。ネットワークを確認してください。');
        throw error;
      } finally {
        setIsSyncing(false);
      }
    },
    [loadSuggestions]
  );

  const addExercise = async () => {
    if (!exerciseName.trim() || !reps.trim() || !currentSession || isAddingExercise) return;

    setIsAddingExercise(true);
    try {
      const existingSuggestion = exerciseSuggestions.find(
        (s) => s.exercise_name.toLowerCase() === exerciseName.trim().toLowerCase()
      );

      const reading = existingSuggestion?.exercise_reading || katakanaToHiragana(exerciseName.trim());

      await saveExercise(reading);
    } finally {
      setIsAddingExercise(false);
    }
  };

  const saveExercise = async (reading: string) => {
    if (!currentSession) return;

    let updatedSession: TrainingSession;

    if (editingExerciseId) {
      const updatedExercises = currentSession.exercises.map((ex) =>
        ex.id === editingExerciseId
          ? {
            ...ex,
            exercise_name: exerciseName.trim(),
            exercise_reading: reading || ex.exercise_reading,
            reps: reps.trim(),
            weight: weight.trim() || undefined,
            notes: notes.trim() || undefined,
          }
          : ex
      );

      updatedSession = {
        ...currentSession,
        exercises: updatedExercises,
      };

      setEditingExerciseId(null);
      toast.success(`${exerciseName.trim()} を更新しました`);
    } else {
      const newExercise: TrainingExercise = {
        id: generateSessionId(),
        exercise_name: exerciseName.trim(),
        exercise_reading: reading,
        reps: reps.trim(),
        weight: weight.trim() || undefined,
        notes: notes.trim() || undefined,
        recorded_at: new Date().toISOString(),
      };

      updatedSession = {
        ...currentSession,
        exercises: [...(currentSession.exercises || []), newExercise],
      };

      toast.success(`${exerciseName.trim()} を追加しました`);
    }

    // ローカルに即座に反映
    setCurrentSession(updatedSession);
    upsertSessionInStorage(updatedSession);
    loadSuggestions();

    setShowExerciseSuggestions(false);
    setShowNotesSuggestions(false);

    // 成功フラッシュアニメーション
    setShowSuccessFlash(true);
    setTimeout(() => setShowSuccessFlash(false), 600);

    if (repsInputRef.current) {
      repsInputRef.current.focus();
      repsInputRef.current.select();
    }

    // クラウドに非同期で同期（fire-and-forget）
    syncSession(updatedSession).catch(() => {
      // エラーは syncSession 内で通知済み
    });
  };


  const deleteExercise = async (e: React.MouseEvent, exerciseId: string) => {
    e.stopPropagation();
    if (!currentSession) return;

    const updatedExercises = currentSession.exercises.filter((ex) => ex.id !== exerciseId);
    const updatedSession = {
      ...currentSession,
      exercises: updatedExercises,
    };

    // ローカルに即座に反映
    setCurrentSession(updatedSession);
    upsertSessionInStorage(updatedSession);
    loadSuggestions();

    if (editingExerciseId === exerciseId) {
      setEditingExerciseId(null);
      setExerciseName('');
      setReps('');
      setWeight('');
      setNotes('');
    }

    toast.success('削除しました');

    // クラウドに非同期で同期（fire-and-forget）
    syncSession(updatedSession).catch(() => {
      // エラーは syncSession 内で通知済み
    });
  };

  const editExercise = (exercise: TrainingExercise) => {
    setEditingExerciseId(exercise.id);
    setExerciseName(exercise.exercise_name);
    setReps(exercise.reps);
    setWeight(exercise.weight || '');
    setNotes(exercise.notes || '');
    exerciseInputRef.current?.focus();
  };

  const handleExerciseSelect = (suggestion: ExerciseSuggestion) => {
    setExerciseName(suggestion.exercise_name);
    if (suggestion.recent_reps) {
      setReps(suggestion.recent_reps);
    }
    if (suggestion.recent_weight) {
      setWeight(suggestion.recent_weight);
    }
    if (suggestion.recent_notes) {
      setNotes(suggestion.recent_notes);
    }
    setShowExerciseSuggestions(false);
  };

  const handleNotesSelect = (note: string) => {
    setNotes(note);
    setShowNotesSuggestions(false);
    notesInputRef.current?.focus();
  };

  const filteredExerciseSuggestions = exerciseSuggestions.filter(suggestion => {
    if (!exerciseName) return false;

    const searchTerms = normalizeForSearch(exerciseName);
    const exerciseNameLower = suggestion.exercise_name.toLowerCase();

    // 種目名をひらがなに変換（カタカナの場合）
    const exerciseNameHiragana = katakanaToHiragana(suggestion.exercise_name);

    // 読み仮名（登録されている場合）
    const exerciseReading = suggestion.exercise_reading ? katakanaToHiragana(suggestion.exercise_reading.toLowerCase()) : '';

    // 各検索語でチェック
    for (const term of searchTerms) {
      // 1. 種目名での部分一致（そのまま）
      if (exerciseNameLower.includes(term)) {
        return true;
      }

      // 2. 種目名（ひらがな変換後）での部分一致
      if (exerciseNameHiragana.includes(term)) {
        return true;
      }

      // 3. 登録された読み仮名での部分一致
      if (exerciseReading && exerciseReading.includes(term)) {
        return true;
      }
    }

    return false;
  }).slice(0, 8); // より多くの候補を表示

  const filteredNotesSuggestions = notesSuggestions.filter(n =>
    n.toLowerCase().includes(notes.toLowerCase())
  ).slice(0, 5);

  const calculateInterval = (currentTime: string, previousTime: string): string => {
    const current = new Date(currentTime);
    const previous = new Date(previousTime);
    const diffMs = current.getTime() - previous.getTime();
    const diffSeconds = Math.floor(diffMs / 1000);

    const minutes = Math.floor(diffSeconds / 60);
    const seconds = diffSeconds % 60;

    if (minutes > 0) {
      return `${minutes}分${seconds}秒`;
    }
    return `${seconds}秒`;
  };

  const formatTime = (isoString: string): string => {
    const date = new Date(isoString);
    return date.toLocaleTimeString('ja-JP', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  };

  if (loading) {
    return (
      <div className="training-shell">
        <p>読み込み中...</p>
      </div>
    );
  }

  return (
    <div className="training-shell">
      <header className="training-header">
        <div>
          <h2>トレーニング</h2>
          <p>日付を選択してトレーニングを記録</p>
        </div>
        <div className="training-header-actions">
          <button
            className="sync-btn"
            onClick={async () => {
              if (!currentSession) return;
              try {
                await syncSession(currentSession);
                toast.success('同期が完了しました');
              } catch {
                // エラーは syncSession 内で通知済み
              }
            }}
            disabled={isSyncing || loading}
            title="クラウドと同期"
          >
            <i className={`bi bi-arrow-repeat ${isSyncing ? 'spinning' : ''}`} />
            {isSyncing ? '同期中...' : '同期済み'}
          </button>
          <div className="training-date-selector">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="date-input"
            />
          </div>
        </div>
      </header>

      {(isSyncing || syncError || fetchError) && (
        <div className="training-status-container">
          {isSyncing && (
            <div className="training-status-banner info">サーバーと同期中...</div>
          )}
          {fetchError && (
            <div className="training-status-banner warning">オフラインモード（ローカルデータを表示中）</div>
          )}
          {syncError && (
            <div className="training-status-banner error">{syncError}</div>
          )}
        </div>
      )}

      {/* Quick Input Form */}
      <section className="quick-input-section">
        <form
          className={`quick-input-form ${showSuccessFlash ? 'success-flash' : ''}`}
          onSubmit={(e) => { e.preventDefault(); void addExercise(); }}
        >
          <div className="quick-input-group">
            <div className="input-with-suggestions">
              <label htmlFor="exercise-name">種目</label>
              <input
                id="exercise-name"
                ref={exerciseInputRef}
                type="text"
                value={exerciseName}
                onChange={(e) => {
                  setExerciseName(e.target.value);
                  setShowExerciseSuggestions(true);
                }}
                onBlur={() => setTimeout(() => setShowExerciseSuggestions(false), 200)}
                placeholder="例: ベンチプレス"
                autoComplete="off"
              />
              {showExerciseSuggestions && exerciseName && filteredExerciseSuggestions.length > 0 && (
                <div className="suggestions-dropdown">
                  {filteredExerciseSuggestions.map((suggestion, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="suggestion-item"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleExerciseSelect(suggestion)}
                    >
                      <div className="suggestion-name">{suggestion.exercise_name}</div>
                      <div className="suggestion-meta">
                        {suggestion.recent_reps && <span>{suggestion.recent_reps}回</span>}
                        {suggestion.recent_weight && <span>{suggestion.recent_weight}kg</span>}
                        <span className="suggestion-count">({suggestion.count}回記録)</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="reps">回数</label>
              <input
                id="reps"
                ref={repsInputRef}
                type="number"
                inputMode="numeric"
                min="0"
                value={reps}
                onChange={(e) => setReps(e.target.value)}
                onFocus={(e) => e.target.select()}
                placeholder="10"
              />
            </div>

            <div className="form-group">
              <label htmlFor="weight">重量 (kg)</label>
              <input
                id="weight"
                ref={weightInputRef}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.5"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                onFocus={(e) => e.target.select()}
                placeholder="80"
              />
            </div>

            <div className="input-with-suggestions">
              <label htmlFor="notes">メモ</label>
              <input
                id="notes"
                ref={notesInputRef}
                type="text"
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                  setShowNotesSuggestions(true);
                }}
                onBlur={() => setTimeout(() => setShowNotesSuggestions(false), 200)}
                placeholder="フォーム良好"
                autoComplete="off"
              />
              {showNotesSuggestions && notes && filteredNotesSuggestions.length > 0 && (
                <div className="suggestions-dropdown">
                  {filteredNotesSuggestions.map((note, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="suggestion-item"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleNotesSelect(note)}
                    >
                      {note}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="form-actions-row">
              <button
                type="button"
                className="clear-btn"
                onClick={() => {
                  setExerciseName('');
                  setReps('');
                  setWeight('');
                  setNotes('');
                  setEditingExerciseId(null);
                  exerciseInputRef.current?.focus();
                }}
              >
                クリア
              </button>
              <button type="submit" className="add-btn" disabled={loading || isAddingExercise}>
                {isAddingExercise ? '追加中...' : editingExerciseId ? '更新' : '追加'}
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Today's Exercises */}
      {currentSession && currentSession.exercises.length > 0 && (() => {
        const exercises = currentSession.exercises;
        const uniqueExerciseNames = new Set(exercises.map(e => e.exercise_name));
        const exerciseCount = uniqueExerciseNames.size;
        const setCount = exercises.length;

        const annotatedExercises = exercises.map((ex, i) => {
          const setNum = exercises.slice(0, i + 1).filter(e => e.exercise_name === ex.exercise_name).length;
          return { ...ex, setNum };
        });

        return (
          <section className="todays-exercises">
            <h3>記録 ({exerciseCount}種目, {setCount}セット)</h3>
            <div className="exercise-timeline">
              {[...annotatedExercises].reverse().map((exercise, idx, reversedArray) => (
                <Fragment key={exercise.id}>
                  <div
                    className={`exercise-item ${editingExerciseId === exercise.id ? 'editing' : ''}`}
                    onClick={() => editExercise(exercise)}
                    title="クリックして編集"
                  >
                    <span className="exercise-name">
                      {exercise.exercise_name} <span style={{ fontSize: '0.85em', color: '#666', fontWeight: 'normal' }}>({exercise.setNum}セット目)</span>
                    </span>
                    <div className="exercise-details">
                      <span className="exercise-reps">{exercise.reps}回</span>
                      {exercise.weight && (
                        <span className="exercise-weight">{exercise.weight}kg</span>
                      )}
                      <span className="exercise-time">{formatTime(exercise.recorded_at)}</span>
                      {exercise.notes && (
                        <span className="exercise-notes">・{exercise.notes}</span>
                      )}
                    </div>
                    <button
                      className="delete-btn"
                      onClick={(e) => deleteExercise(e, exercise.id)}
                      title="削除"
                    >
                      ×
                    </button>
                  </div>
                  {idx < reversedArray.length - 1 && (
                    <div className="exercise-interval">
                      ↕ {calculateInterval(exercise.recorded_at, reversedArray[idx + 1].recorded_at)}
                    </div>
                  )}
                </Fragment>
              ))}
            </div>
          </section>
        );
      })()}

      {/* Empty State */}
      {currentSession && currentSession.exercises.length === 0 && (
        <div className="empty-state">
          <p>まだ今日のトレーニングが記録されていません。</p>
          <p>上のフォームから最初の種目を追加しましょう！</p>
        </div>
      )}
    </div>
  );
}