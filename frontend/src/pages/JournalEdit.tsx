import React, { useState, useEffect } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import apiClient from '../lib/apiClient';
import toast from 'react-hot-toast';
import StarRating from '../components/StarRating';
import CustomSelect from '../components/CustomSelect';
import './JournalEdit.css';

interface JournalFormData {
  entry_date: string;
  // 朝入力：睡眠・体調
  sleep_start: string;
  wake_time: string;
  resting_heart_rate: number | null;
  body_temperature: number | null;
  morning_weight: number | null;
  morning_fatigue: number;
  fatigue_level: number; // deprecated, kept for compatibility
  // 夜入力
  evening_fatigue: number | null;
  body_notes: string;
  // 入力完了フラグ
  morning_completed: boolean;
  evening_completed: boolean;
  // 練習
  did_practice: boolean;
  practice_minutes: number | null;
  practice_balls: number | null;
  practice_content: string;
  practice_intensity: number | null;
  // パット
  did_putting: boolean;
  putting_minutes: number | null;
  putting_content: string;
  putting_intensity: number | null;
  // ラウンド
  did_round: boolean;
  round_holes: number | null;
  round_category: string;
  round_intensity: number | null;
  match_self_rating: number | null;
  // 朝練
  did_morning_training: boolean;
  morning_training_type: string;
  // その他トレーニング
  did_other_training: boolean;
  other_training_minutes: number | null;
  other_training_goals: string[];
  other_training_intensity: number | null;
  other_training_details: string;
  // ゴルフコンディション
  golf_condition: number | null;
  // 公開設定
  visibility: string;
}

const getTodayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const initialFormData: JournalFormData = {
  entry_date: getTodayStr(),
  // 朝入力
  sleep_start: '',
  wake_time: '',
  resting_heart_rate: null,
  body_temperature: null,
  morning_weight: null,
  morning_fatigue: 3,
  fatigue_level: 3, // deprecated
  // 夜入力
  evening_fatigue: null,
  body_notes: '',
  // 入力完了フラグ
  morning_completed: false,
  evening_completed: false,
  // 練習
  did_practice: false,
  practice_minutes: null,
  practice_balls: null,
  practice_content: '',
  practice_intensity: null,
  did_putting: false,
  putting_minutes: null,
  putting_content: '',
  putting_intensity: null,
  did_round: false,
  round_holes: null,
  round_category: '',
  round_intensity: null,
  match_self_rating: null,
  did_morning_training: false,
  morning_training_type: '',
  did_other_training: false,
  other_training_minutes: null,
  other_training_goals: [],
  other_training_intensity: null,
  other_training_details: '',
  golf_condition: null,
  visibility: 'private',
};

const fatigueOptions = [
  { value: 1, label: '1 - とても元気' },
  { value: 2, label: '2 - 元気' },
  { value: 3, label: '3 - 普通' },
  { value: 4, label: '4 - 疲れている' },
  { value: 5, label: '5 - とても疲れている' },
];

const intensityOptions = [
  { value: 1, label: '1 - とても低い' },
  { value: 2, label: '2 - 低い' },
  { value: 3, label: '3 - 普通' },
  { value: 4, label: '4 - 高い' },
  { value: 5, label: '5 - とても高い' },
];

const golfConditionOptions = [
  { value: 1, label: '★☆☆☆☆ - 絶不調' },
  { value: 2, label: '★★☆☆☆ - 不調' },
  { value: 3, label: '★★★☆☆ - 普通' },
  { value: 4, label: '★★★★☆ - 好調' },
  { value: 5, label: '★★★★★ - 絶好調' },
];

const roundCategoryOptions = [
  { value: 'club_practice', label: '部活動' },
  { value: 'tournament_practice', label: '大会練習' },
  { value: 'tournament', label: '大会' },
  { value: 'private', label: 'プライベート' },
];

const morningTrainingOptions = [
  { value: 'tpi', label: 'TPIトレーニング' },
  { value: 'run', label: '4km走' },
  { value: 'other', label: 'その他' },
];

const trainingGoalOptions = [
  { value: 'hypertrophy', label: '筋肥大' },
  { value: 'max_strength', label: '最大筋力の向上' },
  { value: 'aerobic', label: '有酸素持久力の向上' },
  { value: 'endurance', label: '筋持久力の向上' },
  { value: 'speed', label: '瞬発力・スピードの向上' },
  { value: 'mobility', label: '柔軟性・可動性の向上' },
];

export default function JournalEdit() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const [formData, setFormData] = useState<JournalFormData>(() => {
    const dateParam = searchParams.get('date');
    const todayStr = getTodayStr();
    return {
      ...initialFormData,
      entry_date: dateParam || todayStr,
    };
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [currentJournalId, setCurrentJournalId] = useState<string | null>(id || null);
  const [activeSection, setActiveSection] = useState<'morning' | 'evening' | null>('morning');
  const isEditing = !!currentJournalId;

  useEffect(() => {
    const dateParam = searchParams.get('date');
    if (dateParam && !id) {
      setFormData(prev => ({ ...prev, entry_date: dateParam }));
    }
  }, [searchParams, id]);

  // 日付変更時に既存の日誌をチェックして読み込む（ページ遷移を伴う）
  useEffect(() => {
    // 初回レンダリング時（マウント時）はスキップするためのフラグ管理などは
    // formData.entry_dateの初期値依存になるが、
    // ここでは「ユーザーが日付を変更した」ことを検知したい。
    // そのため、formData.entry_dateが変わったときに、
    // 現在のIDの日付と異なればチェックを行う。

    // 既にIDがある場合、そのIDの日誌データをロードした直後は日付がセットされるので
    // ここが走るが、その時はロードしたデータの日付と同じはずなので何もしない

    // しかし、「日付を変更した」場合、このeffectが走る。

    const checkAndNavigate = async () => {
      const date = formData.entry_date;
      if (!date || date.length !== 10) return;

      // 現在表示中のデータの日付と同じなら何もしない（ロード直後など）
      // ただし、新規作成(id=null)で日付を変えた場合はチェックが必要
      if (id) {
        // IDがある場合、その日誌の日付と現在の日付入力が違うかチェックしたいが
        // formDataは既に変わってしまっている。
        // なので、このロジックは「ユーザー操作で日付が変わった」前提で動かす。
        // React Routerのナビゲーションを行うので、無限ループにはなりにくい。
      }

      // ロード中は何もしない
      if (loading) return;

      // 日付変更のたびにAPIを叩くのはコストがかかるが、
      // ユーザーの意図が「別の日付の日誌を見たい/作りたい」なので許容する。

      try {
        const response = await apiClient.get('/journals', {
          params: {
            start_date: date,
            end_date: date,
          },
        });

        if (Array.isArray(response.data) && response.data.length > 0) {
          const journal = response.data[0];
          // 既存の日誌が見つかった場合、その編集画面へ遷移
          if (journal.id && journal.id !== id) {
            console.log('[JournalEdit] Navigating to existing journal:', journal.id);
            navigate(`/journals/${journal.id}/edit`, { replace: true });
          } else if (journal.id && journal.id === id) {
            // 同じIDなら何もしない（ロード直後）
          }
        } else {
          // 既存の日誌が見つからない場合、
          // 新規作成画面へ遷移（日付パラメータ付き）
          // ただし既に新規作成画面で、かつ日付だけ変えた場合はURLを書き換える
          if (id) {
            console.log('[JournalEdit] Navigating to new journal for date:', date);
            navigate(`/journals/new?date=${date}`, { replace: true });
          } else {
            // 既に新規画面の場合は、URLパラメータだけ更新してフォームをリセットしたいが
            // navigateを使うとコンポーネントが再マウントされるか、useEffectが走って初期化されることを期待
            // 現在のURLが /journals/new?date=YYYY-MM-DD の場合、
            // dateだけ変わってもReact Routerは検知して再レンダリングしてくれるはず
            const currentParams = new URLSearchParams(searchParams);
            if (currentParams.get('date') !== date) {
              navigate(`/journals/new?date=${date}`, { replace: true });
            }
          }
        }
      } catch (error) {
        console.error('Failed to check journal existence:', error);
      }
    };

    // デバウンスを入れるとなお良しだが、日付選択は頻発しないので直で呼ぶ
    // ただし、初期ロード時の無限ループを防ぐため、
    // 「現在のURL上のIDまたはDateパラメータ」と「formData.entry_date」が一致している場合はスキップする制御が必要かもしれないが、
    // シンプルに実装してみる。

    // 注意: このEffectは単純にformData.entry_dateが変わるたびに走る。
    // 入力フォームで日付を変えた -> API確認 -> navigate -> 再マウント -> 初期ロード
    // というフローになる。

    checkAndNavigate();

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.entry_date]); // idやloadingを含めると複雑になるのであえて外すか、慎重に扱う

  // useEffect(() => {
  //   if (id) {
  //     setCurrentJournalId(id);
  //     fetchJournal();
  //   }
  // }, [id]); 
  // ↑ 下記に統合・修正

  useEffect(() => {
    // IDが指定されている場合はその日誌をロード
    if (id) {
      setCurrentJournalId(id);
      fetchJournal(id);
    } else {
      // IDがない（新規作成）場合
      setCurrentJournalId(null);
      // URLパラメータの日付を確認
      const dateParam = searchParams.get('date');
      if (dateParam) {
        // パラメータがあればその日付で初期化（既にデータロード済みでなければ）
        // ただし、formData.entry_dateが既にその日付ならリセットしないようにしないと入力中のデータが消える可能性があるが
        // 画面遷移してきた直後なのでリセットして良い
        setFormData(prev => ({ ...initialFormData, entry_date: dateParam }));
        // 念のためその日付のデータが存在しないか確認してもいいが、
        // それは日付変更ロジックの方でカバーされる（はず）だが、
        // 新規URLで直接叩かれた場合に重複作成を防ぐなら確認したほうが親切。
        // 今回は「日付変更時の挙動」がメインなので一旦セットのみ。
      } else {
        // パラメータもなければ今日の日付
        setFormData(initialFormData);
      }
    }
  }, [id, searchParams.get('date')]);

  const fetchJournal = async (targetId: string) => {
    try {
      setLoading(true);
      const response = await apiClient.get(`/journals/${targetId}`);
      loadJournalData(response.data);
    } catch (error) {
      console.error('Failed to fetch journal:', error);
      toast.error('日誌の読み込みに失敗しました');
      // エラーなら一覧へ戻る等の処理も検討
    } finally {
      setLoading(false);
    }
  };

  const loadJournalData = (data: any) => {
    setFormData({
      entry_date: data.entry_date,
      // 朝入力
      sleep_start: data.sleep_start || '',
      wake_time: data.wake_time || '',
      resting_heart_rate: data.resting_heart_rate ?? null,
      body_temperature: data.body_temperature ?? null,
      morning_weight: data.morning_weight ?? null,
      morning_fatigue: data.morning_fatigue ?? data.fatigue_level ?? 3,
      fatigue_level: data.fatigue_level || 3,
      // 夜入力
      evening_fatigue: data.evening_fatigue ?? null,
      body_notes: data.body_notes || '',
      // 入力完了フラグ
      morning_completed: data.morning_completed || false,
      evening_completed: data.evening_completed || false,
      // 練習
      did_practice: data.did_practice || false,
      practice_minutes: data.practice_minutes,
      practice_balls: data.practice_balls,
      practice_content: data.practice_content || '',
      practice_intensity: data.practice_intensity,
      did_putting: data.did_putting || false,
      putting_minutes: data.putting_minutes,
      putting_content: data.putting_content || '',
      putting_intensity: data.putting_intensity,
      did_round: data.did_round || false,
      round_holes: data.round_holes,
      round_category: data.round_category || '',
      round_intensity: data.round_intensity,
      match_self_rating: data.match_self_rating,
      did_morning_training: data.did_morning_training || false,
      morning_training_type: data.morning_training_type || '',
      did_other_training: data.did_other_training || false,
      other_training_minutes: data.other_training_minutes,
      other_training_goals: data.other_training_goals || [],
      other_training_intensity: data.other_training_intensity,
      other_training_details: data.other_training_details || '',
      golf_condition: data.golf_condition,
      visibility: data.visibility || 'public',
    });

    // 初期表示時のアコーディオン制御
    if (data.morning_completed && !data.evening_completed) {
      setActiveSection('evening');
    } else if (data.morning_completed && data.evening_completed) {
      setActiveSection(null); // 両方完了なら閉じる（あるいはeveningを開くか？要望は「閉じてくれると嬉しい」）
    } else {
      setActiveSection('morning');
    }
  };



  /* Validation Helpers */
  const validateMorningInput = (data: JournalFormData): string | null => {
    if (data.body_temperature !== null && data.body_temperature !== undefined) {
      if (data.body_temperature < 35.0 || data.body_temperature > 42.0) {
        return '体温は35.0℃〜42.0℃の間で入力してください';
      }
    }
    if (data.resting_heart_rate !== null && data.resting_heart_rate !== undefined) {
      if (data.resting_heart_rate < 30 || data.resting_heart_rate > 200) {
        return '安静時心拍は30〜200の間で入力してください';
      }
    }
    if (data.morning_weight !== null && data.morning_weight !== undefined) {
      if (data.morning_weight < 20.0 || data.morning_weight > 200.0) {
        return '体重は20kg〜200kgの間で入力してください';
      }
    }
    return null;
  };

  const validateEveningInput = (data: JournalFormData): string | null => {
    if (data.did_practice) {
      if (data.practice_minutes !== null && data.practice_minutes < 0) return '練習時間は0分以上で入力してください';
    }
    return null;
  };

  const saveJournal = async (dataToSave: JournalFormData, options: { redirect?: boolean, successMessage?: string } = {}) => {
    setSaving(true);
    try {
      const payload = {
        ...dataToSave,
        sleep_start: dataToSave.sleep_start || null,
        wake_time: dataToSave.wake_time || null,
        practice_minutes: dataToSave.did_practice ? dataToSave.practice_minutes : null,
        practice_balls: dataToSave.did_practice ? dataToSave.practice_balls : null,
        practice_intensity: dataToSave.did_practice ? dataToSave.practice_intensity : null,
        putting_minutes: dataToSave.did_putting ? dataToSave.putting_minutes : null,
        putting_intensity: dataToSave.did_putting ? dataToSave.putting_intensity : null,
        round_holes: dataToSave.did_round ? dataToSave.round_holes : null,
        // Convert empty strings to null for Enum fields to prevent backend validation errors
        round_category: dataToSave.did_round && dataToSave.round_category ? dataToSave.round_category : null,
        round_intensity: dataToSave.did_round ? dataToSave.round_intensity : null,
        match_self_rating: dataToSave.did_round ? dataToSave.match_self_rating : null,
        morning_training_type: dataToSave.did_morning_training && dataToSave.morning_training_type ? dataToSave.morning_training_type : null,
        other_training_minutes: dataToSave.did_other_training ? dataToSave.other_training_minutes : null,
        other_training_goals: dataToSave.did_other_training ? dataToSave.other_training_goals : [],
        other_training_intensity: dataToSave.did_other_training ? dataToSave.other_training_intensity : null,
      };

      console.log('[JournalEdit] Saving journal:', {
        currentJournalId,
        method: currentJournalId ? 'PATCH' : 'POST',
        payloadKeys: Object.keys(payload),
      });

      let response;
      if (currentJournalId) {
        console.log('[JournalEdit] Updating journal ID:', currentJournalId);
        response = await apiClient.patch(`/journals/${currentJournalId}`, payload);
      } else {
        console.log('[JournalEdit] Creating new journal');
        response = await apiClient.post('/journals', payload);
        // 新規作成時は返ってきたIDを保存
        if (response.data?.id) {
          console.log('[JournalEdit] Saved new journal ID:', response.data.id);
          setCurrentJournalId(response.data.id);
        }
      }

      toast.success(options.successMessage || (currentJournalId ? '日誌を更新しました' : '日誌を保存しました'));

      if (options.redirect) {
        navigate('/journals');
      }
      return true;
    } catch (error: any) {
      console.error('[JournalEdit] Failed to save journal:', {
        error,
        currentJournalId,
        response: error.response,
        message: error.message,
      });

      let message = '保存に失敗しました';
      if (error.response?.data?.detail) {
        const detail = error.response.data.detail;
        if (Array.isArray(detail)) {
          // FastAPI validation error array
          // Extract message and location if possible
          message = detail.map((err: any) => {
            const field = err.loc && err.loc.length > 0 ? err.loc[err.loc.length - 1] : '';
            return field ? `${field}: ${err.msg}` : err.msg;
          }).join('\n');
        } else if (typeof detail === 'string') {
          message = detail;
        }
      }

      toast.error(message);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveJournal(formData, { redirect: true });
  };

  const handleSectionComplete = async (section: 'morning' | 'evening') => {
    // Client-side validation
    let validationError = null;
    if (section === 'morning') {
      validationError = validateMorningInput(formData);
    } else {
      validationError = validateEveningInput(formData);
    }

    if (validationError) {
      toast.error(validationError);
      return;
    }

    // Create temp data with completed flag to send to API
    const newData = { ...formData };
    if (section === 'morning') {
      newData.morning_completed = true;
    } else {
      newData.evening_completed = true;
    }

    // Don't update local state yet. Wait for save success.
    const success = await saveJournal(newData, {
      redirect: false,
      successMessage: section === 'morning' ? '朝の入力を完了・保存しました' : '夜の入力を完了・保存しました'
    });

    // Update local state only on success
    // Update local state only on success
    if (success) {
      setFormData(newData);
      // Auto-collapse / Expand next
      if (section === 'morning') {
        setActiveSection('evening');
      } else {
        setActiveSection(null); // Close all
      }
    }
  };

  const handleUndoComplete = async (section: 'morning' | 'evening') => {
    const newData = { ...formData };
    if (section === 'morning') {
      newData.morning_completed = false;
    } else {
      newData.evening_completed = false;
    }

    const success = await saveJournal(newData, {
      redirect: false,
      successMessage: section === 'morning' ? '朝入力の完了を取り消しました' : '夜入力の完了を取り消しました'
    });

    if (success) {
      setFormData(newData);
      // Re-open the section
      setActiveSection(section);
    }
  };

  const handleChange = (field: keyof JournalFormData, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleGoalToggle = (goal: string) => {
    setFormData(prev => ({
      ...prev,
      other_training_goals: prev.other_training_goals.includes(goal)
        ? prev.other_training_goals.filter(g => g !== goal)
        : [...prev.other_training_goals, goal],
    }));
  };

  if (loading) {
    return (
      <div className="journal-edit-shell">
        <p>読み込み中...</p>
      </div>
    );
  }

  return (
    <div className="journal-edit-shell">
      <header className="journal-edit-header">
        <h2>{isEditing ? '日誌を編集' : '日誌を記録'}</h2>
        <p>日々のコンディションと練習内容を記録しましょう</p>
      </header>

      <form onSubmit={handleSubmit} className="journal-edit-form">
        {/* 基本情報 */}
        <section className="form-section">
          <h3 className="form-section__title">
            <i className="bi bi-calendar-date"></i> 記録日
          </h3>
          <div className="form-field">
            <input
              type="date"
              value={formData.entry_date}
              onChange={(e) => handleChange('entry_date', e.target.value)}
              required
            />
          </div>
        </section>

        {/* ========== 朝入力セクション ========== */}
        <section className={`form-section form-section--morning ${formData.morning_completed ? 'form-section--completed' : ''}`}>
          <h3
            className="form-section__title clickable-header"
            onClick={() => setActiveSection(activeSection === 'morning' ? null : 'morning')}
          >
            <span>
              <i className="bi bi-sunrise"></i> 朝入力
              {formData.morning_completed && <span className="completed-badge">✓ 完了</span>}
            </span>
            <i className={`bi bi-chevron-${activeSection === 'morning' ? 'up' : 'down'}`}></i>
          </h3>

          {activeSection === 'morning' && (
            <div className="section-content">
              <div className="form-grid form-grid--2">
                <div className="form-field">
                  <label>昨晩の就寝時間</label>
                  <input
                    type="time"
                    value={formData.sleep_start}
                    onChange={(e) => handleChange('sleep_start', e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label>今朝の起床時間</label>
                  <input
                    type="time"
                    value={formData.wake_time}
                    onChange={(e) => handleChange('wake_time', e.target.value)}
                  />
                </div>
              </div>

              <div className="form-grid form-grid--2">
                <div className="form-field">
                  <label>体温 (℃)</label>
                  <input
                    type="number"
                    min="35.0"
                    max="42.0"
                    step="0.1"
                    value={formData.body_temperature ?? ''}
                    onChange={(e) => handleChange('body_temperature', e.target.value ? parseFloat(e.target.value) : null)}
                    placeholder="36.5"
                  />
                </div>
                <div className="form-field">
                  <label>安静時心拍 (bpm)</label>
                  <input
                    type="number"
                    min="30"
                    max="200"
                    value={formData.resting_heart_rate ?? ''}
                    onChange={(e) => handleChange('resting_heart_rate', e.target.value ? parseInt(e.target.value) : null)}
                    placeholder="60"
                  />
                </div>
              </div>

              <div className="form-grid form-grid--2">
                <div className="form-field">
                  <label>体重 (kg)</label>
                  <input
                    type="number"
                    min="20"
                    max="200"
                    step="0.1"
                    value={formData.morning_weight ?? ''}
                    onChange={(e) => handleChange('morning_weight', e.target.value ? parseFloat(e.target.value) : null)}
                    placeholder="65.0"
                  />
                </div>
                <div className="form-field"></div>
              </div>

              <div className="form-field">
                <label>主観的疲労度（朝）</label>
                <CustomSelect
                  value={String(formData.morning_fatigue)}
                  onChange={(val) => {
                    const numVal = parseInt(val);
                    handleChange('morning_fatigue', numVal);
                    handleChange('fatigue_level', numVal);
                  }}
                  options={fatigueOptions.map(opt => ({ value: String(opt.value), label: opt.label }))}
                />
              </div>

              <div className="form-field">
                {!formData.morning_completed ? (
                  <button
                    type="button"
                    className="secondary-btn complete-btn"
                    onClick={() => handleSectionComplete('morning')}
                    disabled={saving}
                  >
                    <i className="bi bi-check-circle"></i> {saving ? '保存中...' : '朝入力を完了する'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => handleUndoComplete('morning')}
                    disabled={saving}
                    style={{ width: '100%' }}
                  >
                    <i className="bi bi-arrow-counterclockwise"></i> 完了を取り消す
                  </button>
                )}
              </div>
            </div>
          )}
        </section>

        {/* ========== 夜入力セクション ========== */}
        <section className={`form-section form-section--evening ${!formData.morning_completed ? 'form-section--pending' : ''} ${formData.evening_completed ? 'form-section--completed' : ''}`}>
          <h3
            className="form-section__title clickable-header"
            onClick={() => setActiveSection(activeSection === 'evening' ? null : 'evening')}
          >
            <span>
              <i className="bi bi-moon-stars"></i> 夜入力
              {!formData.morning_completed && <span className="pending-badge">朝入力待ち</span>}
              {formData.evening_completed && <span className="completed-badge">✓ 完了</span>}
            </span>
            <i className={`bi bi-chevron-${activeSection === 'evening' ? 'up' : 'down'}`}></i>
          </h3>

          {activeSection === 'evening' && (
            <div className="section-content">

              {/* 打撃練習 */}
              <div className="form-section">
                <h3 className="form-section__title">
                  <i className="bi bi-bullseye"></i> 打撃練習（アプローチ含む）
                </h3>
                <div className="form-field form-field--toggle">
                  <label>
                    <input
                      type="checkbox"
                      checked={formData.did_practice}
                      onChange={(e) => handleChange('did_practice', e.target.checked)}
                    />
                    打撃練習をしましたか？
                  </label>
                </div>
                {formData.did_practice && (
                  <>
                    <div className="form-grid form-grid--2">
                      <div className="form-field">
                        <label>練習時間（分）</label>
                        <input
                          type="number"
                          min="0"
                          value={formData.practice_minutes ?? ''}
                          onChange={(e) => handleChange('practice_minutes', e.target.value ? parseInt(e.target.value) : null)}
                          placeholder="90"
                        />
                      </div>
                      <div className="form-field">
                        <label>球数</label>
                        <input
                          type="number"
                          min="0"
                          value={formData.practice_balls ?? ''}
                          onChange={(e) => handleChange('practice_balls', e.target.value ? parseInt(e.target.value) : null)}
                          placeholder="100"
                        />
                      </div>
                    </div>
                    <div className="form-field">
                      <label>主な練習内容</label>
                      <textarea
                        value={formData.practice_content}
                        onChange={(e) => handleChange('practice_content', e.target.value)}
                        placeholder="例：アプローチ中心、ドライバーの安定性向上 など"
                        rows={2}
                      />
                    </div>
                    <div className="form-field">
                      <label>主観的強度（練習の質に関する自己評価）</label>
                      <CustomSelect
                        value={formData.practice_intensity ? String(formData.practice_intensity) : ''}
                        onChange={(val) => handleChange('practice_intensity', val ? parseInt(val) : null)}
                        options={intensityOptions.map(opt => ({ value: String(opt.value), label: opt.label }))}
                        placeholder="選択してください"
                      />
                    </div>
                  </>
                )}
              </div>

              {/* パッティング練習 */}
              <div className="form-section">
                <h3 className="form-section__title">
                  <i className="bi bi-flag"></i> パッティング練習
                </h3>
                <div className="form-field form-field--toggle">
                  <label>
                    <input
                      type="checkbox"
                      checked={formData.did_putting}
                      onChange={(e) => handleChange('did_putting', e.target.checked)}
                    />
                    パッティング練習をしましたか？
                  </label>
                </div>
                {formData.did_putting && (
                  <>
                    <div className="form-field">
                      <label>練習時間（分）</label>
                      <input
                        type="number"
                        min="0"
                        value={formData.putting_minutes ?? ''}
                        onChange={(e) => handleChange('putting_minutes', e.target.value ? parseInt(e.target.value) : null)}
                        placeholder="30"
                      />
                    </div>
                    <div className="form-field">
                      <label>練習内容</label>
                      <textarea
                        value={formData.putting_content}
                        onChange={(e) => handleChange('putting_content', e.target.value)}
                        placeholder="例：3m以内のパット中心、ロングパットの距離感 など"
                        rows={2}
                      />
                    </div>
                    <div className="form-field">
                      <label>主観的強度</label>
                      <CustomSelect
                        value={formData.putting_intensity ? String(formData.putting_intensity) : ''}
                        onChange={(val) => handleChange('putting_intensity', val ? parseInt(val) : null)}
                        options={intensityOptions.map(opt => ({ value: String(opt.value), label: opt.label }))}
                        placeholder="選択してください"
                      />
                    </div>
                  </>
                )}
              </div>

              {/* ラウンド */}
              <div className="form-section">
                <h3 className="form-section__title">
                  <i className="bi bi-geo-alt"></i> ラウンド
                </h3>
                <div className="form-field form-field--toggle">
                  <label>
                    <input
                      type="checkbox"
                      checked={formData.did_round}
                      onChange={(e) => handleChange('did_round', e.target.checked)}
                    />
                    ラウンドをしましたか？（ハーフを含む）
                  </label>
                </div>
                {formData.did_round && (
                  <>
                    <div className="form-grid form-grid--2">
                      <div className="form-field">
                        <label>ホール数</label>
                        <input
                          type="number"
                          min="1"
                          max="36"
                          value={formData.round_holes ?? ''}
                          onChange={(e) => handleChange('round_holes', e.target.value ? parseInt(e.target.value) : null)}
                          placeholder="18"
                        />
                      </div>
                      <div className="form-field">
                        <label>カテゴリー</label>
                        <CustomSelect
                          value={formData.round_category}
                          onChange={(val) => handleChange('round_category', val)}
                          options={roundCategoryOptions}
                          placeholder="選択してください"
                        />
                      </div>
                    </div>
                    <div className="form-grid form-grid--2">
                      <div className="form-field">
                        <label>主観的強度（ラウンドの質）</label>
                        <CustomSelect
                          value={formData.round_intensity ? String(formData.round_intensity) : ''}
                          onChange={(val) => handleChange('round_intensity', val ? parseInt(val) : null)}
                          options={intensityOptions.map(opt => ({ value: String(opt.value), label: opt.label }))}
                          placeholder="選択してください"
                        />
                      </div>
                      <div className="form-field">
                        <label>試合結果に対する自己評価</label>
                        <CustomSelect
                          value={formData.match_self_rating ? String(formData.match_self_rating) : ''}
                          onChange={(val) => handleChange('match_self_rating', val ? parseInt(val) : null)}
                          options={intensityOptions.map(opt => ({ value: String(opt.value), label: opt.label }))}
                          placeholder="選択してください"
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* 朝練 */}
              <div className="form-section">
                <h3 className="form-section__title">
                  <i className="bi bi-sunrise"></i> 朝練
                </h3>
                <div className="form-field form-field--toggle">
                  <label>
                    <input
                      type="checkbox"
                      checked={formData.did_morning_training}
                      onChange={(e) => handleChange('did_morning_training', e.target.checked)}
                    />
                    朝練に参加しましたか？
                  </label>
                </div>
                {formData.did_morning_training && (
                  <div className="form-field">
                    <label>朝練の内容</label>
                    <CustomSelect
                      value={formData.morning_training_type}
                      onChange={(val) => handleChange('morning_training_type', val)}
                      options={morningTrainingOptions}
                      placeholder="選択してください"
                    />
                  </div>
                )}
              </div>

              {/* その他トレーニング */}
              <div className="form-section">
                <h3 className="form-section__title">
                  <i className="bi bi-heart-pulse"></i> その他トレーニング
                </h3>
                <div className="form-field form-field--toggle">
                  <label>
                    <input
                      type="checkbox"
                      checked={formData.did_other_training}
                      onChange={(e) => handleChange('did_other_training', e.target.checked)}
                    />
                    朝練以外のトレーニングをしましたか？
                  </label>
                </div>
                {formData.did_other_training && (
                  <>
                    <div className="form-field">
                      <label>トレーニング時間（分）</label>
                      <input
                        type="number"
                        min="0"
                        value={formData.other_training_minutes ?? ''}
                        onChange={(e) => handleChange('other_training_minutes', e.target.value ? parseInt(e.target.value) : null)}
                        placeholder="45"
                      />
                    </div>
                    <div className="form-field">
                      <label>主なトレーニング目的（複数選択可）</label>
                      <div className="form-checkbox-group">
                        {trainingGoalOptions.map(opt => (
                          <label key={opt.value} className="form-checkbox-item">
                            <input
                              type="checkbox"
                              checked={formData.other_training_goals.includes(opt.value)}
                              onChange={() => handleGoalToggle(opt.value)}
                            />
                            {opt.label}
                          </label>
                        ))}
                      </div>
                    </div>
                    <div className="form-field">
                      <label>主観的強度</label>
                      <CustomSelect
                        value={formData.other_training_intensity ? String(formData.other_training_intensity) : ''}
                        onChange={(val) => handleChange('other_training_intensity', val ? parseInt(val) : null)}
                        options={intensityOptions.map(opt => ({ value: String(opt.value), label: opt.label }))}
                        placeholder="選択してください"
                      />
                    </div>
                    <div className="form-field">
                      <label>具体的なトレーニング種目（レップ数・セット数など）</label>
                      <textarea
                        value={formData.other_training_details}
                        onChange={(e) => handleChange('other_training_details', e.target.value)}
                        placeholder="例：スクワット100kg×10回×5セット、ベンチプレス60kg×8回×4セット など"
                        rows={3}
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="form-field">
                <label>主観的疲労度（夜）</label>
                <CustomSelect
                  value={formData.evening_fatigue ? String(formData.evening_fatigue) : ''}
                  onChange={(val) => handleChange('evening_fatigue', val ? parseInt(val) : null)}
                  options={fatigueOptions.map(opt => ({ value: String(opt.value), label: opt.label }))}
                  placeholder="選択してください"
                />
              </div>

              <div className="form-field">
                <label>身体的な気付き（自覚的コンディショニング）</label>
                <textarea
                  value={formData.body_notes}
                  onChange={(e) => handleChange('body_notes', e.target.value)}
                  placeholder="例：腰が少し張っている、足首が軽い など"
                  rows={3}
                />
              </div>

              {/* ゴルフコンディション (移動) */}
              <div className="form-field">
                <label className="bold-label"><i className="bi bi-star"></i> 今日のゴルフの調子</label>
                <StarRating
                  value={formData.golf_condition}
                  onChange={(val) => handleChange('golf_condition', val)}
                  labels={['絶不調', '不調', '普通', '好調', '絶好調']}
                  size="lg"
                />
              </div>

              <div className="form-field">
                {!formData.evening_completed ? (
                  <button
                    type="button"
                    className="secondary-btn complete-btn"
                    onClick={() => handleSectionComplete('evening')}
                    disabled={saving}
                  >
                    <i className="bi bi-check-circle"></i> {saving ? '保存中...' : '夜入力を完了する'}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => handleUndoComplete('evening')}
                    disabled={saving}
                    style={{ width: '100%' }}
                  >
                    <i className="bi bi-arrow-counterclockwise"></i> 完了を取り消す
                  </button>
                )}
              </div>
            </div>
          )}
        </section>



        {/* 送信ボタン */}
        <div className="form-actions">
          <button type="button" className="ghost-btn" onClick={() => navigate(-1)}>
            キャンセル
          </button>
          <button type="submit" className="primary-btn" disabled={saving}>
            {saving ? '保存中...' : (isEditing ? '更新する' : '保存する')}
          </button>
        </div>
      </form>
    </div >
  );
}
