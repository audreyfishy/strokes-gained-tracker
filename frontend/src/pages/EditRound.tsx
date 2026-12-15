import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import apiClient from '../lib/apiClient';
import { useAuth } from '../contexts/AuthContext';
import LoadingSpinner from '../components/LoadingSpinner';
import CustomSelect from '../components/CustomSelect';
import ClubSelector, { AVAILABLE_CLUBS } from '../components/ClubSelector';
import { useModal } from '../components/ModalContext';
import './NewRound.css';
import './HomeOptimized.css';

interface Course {
  id: string;
  name: string;
  short_name?: string;
  prefecture?: string;
  address?: string;
  memo?: string;
  holes_count?: number;
  par_total?: number;
  loops?: Loop[];
}

interface Loop {
  id: string;
  name: string;
  short_name: string;
  order: number;
  holes_expected: number;
  tees: Tee[];
}

interface Tee {
  id: string;
  name: string;
  color?: string;
  order: number;
}

interface Club {
  id: string;
  name: string;
  category: string;
}

interface Round {
  id: string;
  user_id: string;
  round_name: string;
  played_at: string;
  course_id: string;
  course_name: string;
  first_loop_id: string;
  first_loop_name: string;
  second_loop_id: string;
  second_loop_name: string;
  tee_id: string;
  tee_name: string;
  notes: string;
  visibility: 'public' | 'unlisted' | 'private';
  include_in_stats: boolean;
  is_competition: boolean;
  holes_played: number;
  course_rating?: string;
  slope_rating?: string;
}

interface RoundUpdateData {
  round_name?: string;
  played_at?: string;
  course_id?: string;
  course_name?: string;
  first_loop_id?: string;
  first_loop_name?: string;
  second_loop_id?: string;
  second_loop_name?: string;
  tee_id?: string;
  tee_name?: string;
  notes?: string;
  visibility?: 'public' | 'unlisted' | 'private';
  include_in_stats?: boolean;
  is_competition?: boolean;
  holes_played?: number;
  course_rating?: string;
  slope_rating?: string;
}

interface RoundHoleSetting {
  hole_number: number;
  par: number;
  yardage?: number | null;
}

export default function EditRound() {
  const navigate = useNavigate();
  const { roundId } = useParams<{ roundId: string }>();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [round, setRound] = useState<Round | null>(null);
  // モーダル：コース変更時の警告
  const [showCourseChangeModal, setShowCourseChangeModal] = useState(false);

  // Course search
  const [courseQuery, setCourseQuery] = useState('');
  const [courses, setCourses] = useState<Course[]>([]);
  const [showCourseSuggestions, setShowCourseSuggestions] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);

  const courseInputRef = useRef<HTMLInputElement>(null);
  const initialFormRef = useRef<RoundUpdateData | null>(null);

  // マニュアルレーティング
  const [manualCourseRating, setManualCourseRating] = useState('');
  const [manualSlopeRating, setManualSlopeRating] = useState('');

  // Club management state
  const [userClubs, setUserClubs] = useState<Club[]>([]);
  const [showClubSelector, setShowClubSelector] = useState(false);
  const [loadingClubs, setLoadingClubs] = useState(false);
  const { showModal } = useModal();

  const [formData, setFormData] = useState<RoundUpdateData>({
    round_name: '',
    played_at: '',
    course_id: '',
    course_name: '',
    first_loop_id: '',
    first_loop_name: '',
    second_loop_id: '',
    second_loop_name: '',
    tee_id: '',
    tee_name: '',
    notes: '',
    visibility: 'private',
    include_in_stats: true,
    is_competition: false,
    holes_played: 0,
  });
  const [holeData, setHoleData] = useState<RoundHoleSetting[]>([]);
  const [holesLoading, setHolesLoading] = useState(false);
  const initialHoleRef = useRef<RoundHoleSetting[]>([]);
  const [showHoleSettings, setShowHoleSettings] = useState(false);

  useEffect(() => {
    fetchRound();
    fetchUserClubs();
    fetchHoles();
  }, [roundId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (courseQuery && !selectedCourse) {
        searchCourses(courseQuery);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [courseQuery]);

  const fetchRound = async () => {
    try {
      setLoading(true);
      const response = await apiClient.get(`/rounds/${roundId}`);
      const roundData: Round = response.data;

      // 権限チェック：自分のラウンドでない場合はリダイレクト
      if (roundData.user_id !== user?.id) {
        toast.error('このラウンドを編集する権限がありません');
        navigate('/rounds');
        return;
      }

      setRound(roundData);
      setCourseQuery(roundData.course_name || '');

      // Fetch course details if we have a course_id
      if (roundData.course_id) {
        try {
          const courseResponse = await apiClient.get(`/courses/${roundData.course_id}`);
          const courseData = courseResponse.data;
          setSelectedCourse(courseData);

          // 既存のループIDが有効かチェック
          const firstLoopExists = courseData.loops.some((l: Loop) => l.id === roundData.first_loop_id);
          const secondLoopExists = roundData.second_loop_id ?
            courseData.loops.some((l: Loop) => l.id === roundData.second_loop_id) : true;

          if (!firstLoopExists || !secondLoopExists) {
            console.warn('Round has invalid loop IDs for this course');
          }

          // tee_id が設定されていないが tee_name がある場合、対応する tee_id を探す
          let teeId = roundData.tee_id;
          if (!teeId && roundData.tee_name && roundData.first_loop_id) {
            const firstLoop = courseData.loops.find((l: Loop) => l.id === roundData.first_loop_id);
            if (firstLoop && firstLoop.tees) {
              const matchingTee = firstLoop.tees.find((t: Tee) => t.name === roundData.tee_name);
              if (matchingTee) {
                teeId = matchingTee.id;
              }
            }
          }

          const newForm = {
            round_name: roundData.round_name || '',
            played_at: roundData.played_at ? roundData.played_at.split('T')[0] : '',
            course_id: roundData.course_id || '',
            course_name: roundData.course_name || '',
            first_loop_id: roundData.first_loop_id || '',
            first_loop_name: roundData.first_loop_name || '',
            second_loop_id: roundData.second_loop_id || '',
            second_loop_name: roundData.second_loop_name || '',
            tee_id: teeId || '',
            tee_name: roundData.tee_name || '',
            notes: roundData.notes || '',
            visibility: roundData.visibility || 'private',
            include_in_stats: roundData.include_in_stats ?? true,
            holes_played: roundData.holes_played || 0,
          };
          setFormData(newForm);
          initialFormRef.current = JSON.parse(JSON.stringify(newForm));
        } catch (error) {
          console.warn('Could not fetch course details:', error);
          const newForm = {
            round_name: roundData.round_name || '',
            played_at: roundData.played_at ? roundData.played_at.split('T')[0] : '',
            course_id: roundData.course_id || '',
            course_name: roundData.course_name || '',
            first_loop_id: roundData.first_loop_id || '',
            first_loop_name: roundData.first_loop_name || '',
            second_loop_id: roundData.second_loop_id || '',
            second_loop_name: roundData.second_loop_name || '',
            tee_id: roundData.tee_id || '',
            tee_name: roundData.tee_name || '',
            notes: roundData.notes || '',
            visibility: roundData.visibility || 'private',
            include_in_stats: roundData.include_in_stats ?? true,
            holes_played: roundData.holes_played || 0,
          };
          setFormData(newForm);
          initialFormRef.current = JSON.parse(JSON.stringify(newForm));
        }
      } else {
        const newForm = {
          round_name: roundData.round_name || '',
          played_at: roundData.played_at ? roundData.played_at.split('T')[0] : '',
          course_id: roundData.course_id || '',
          course_name: roundData.course_name || '',
          first_loop_id: roundData.first_loop_id || '',
          first_loop_name: roundData.first_loop_name || '',
          second_loop_id: roundData.second_loop_id || '',
          second_loop_name: roundData.second_loop_name || '',
          tee_id: roundData.tee_id || '',
          tee_name: roundData.tee_name || '',
          notes: roundData.notes || '',
          visibility: roundData.visibility || 'private',
          include_in_stats: roundData.include_in_stats ?? true,
          holes_played: roundData.holes_played || 0,
          course_rating: roundData.course_rating ? String(roundData.course_rating) : '',
          slope_rating: roundData.slope_rating ? String(roundData.slope_rating) : '',
        };
        setFormData(newForm);
        setManualCourseRating(newForm.course_rating);
        setManualSlopeRating(newForm.slope_rating);
        initialFormRef.current = JSON.parse(JSON.stringify(newForm));
      }
    } catch (error: any) {
      console.error('Failed to fetch round:', error);
      toast.error('ラウンドの取得に失敗しました');
      navigate('/rounds');
    } finally {
      setLoading(false);
    }
  };

  const fetchHoles = async () => {
    if (!roundId) return;
    try {
      setHolesLoading(true);
      const response = await apiClient.get(`/rounds/${roundId}/holes`);
      const normalized: RoundHoleSetting[] = (response.data || [])
        .map((hole: RoundHoleSetting) => ({
          hole_number: hole.hole_number,
          par: hole.par,
          yardage: hole.yardage ?? null,
        }))
        .sort((a: RoundHoleSetting, b: RoundHoleSetting) => a.hole_number - b.hole_number);
      setHoleData(normalized);
      initialHoleRef.current = JSON.parse(JSON.stringify(normalized));
    } catch (error) {
      console.error('Failed to fetch holes:', error);
      toast.error('ホール情報の取得に失敗しました');
    } finally {
      setHolesLoading(false);
    }
  };

  const handleHoleParChange = (holeNumber: number, newPar: number) => {
    const clampedPar = Math.max(3, Math.min(6, newPar));
    setHoleData(prev => prev.map(hole =>
      hole.hole_number === holeNumber ? { ...hole, par: clampedPar } : hole
    ));
  };

  const getHoleUpdates = () => {
    if (!initialHoleRef.current || initialHoleRef.current.length === 0) {
      return [] as { hole_number: number; par: number }[];
    }

    const updates: { hole_number: number; par: number }[] = [];
    holeData.forEach(hole => {
      const initial = initialHoleRef.current.find(init => init.hole_number === hole.hole_number);
      if (initial && initial.par !== hole.par) {
        updates.push({ hole_number: hole.hole_number, par: hole.par });
      }
    });
    return updates;
  };

  const hasHoleChanges = (): boolean => {
    return getHoleUpdates().length > 0;
  };

  const saveRoundAndHoles = async (courseChanged: boolean, data?: RoundUpdateData) => {
    if (!roundId) return;

    await apiClient.patch(`/rounds/${roundId}`, data || formData);
    initialFormRef.current = JSON.parse(JSON.stringify(data || formData));

    if (courseChanged) {
      initialHoleRef.current = [];
      setHoleData([]);
      setShowHoleSettings(false);
      await fetchHoles();
      return;
    }

    const holeUpdatesPayload = getHoleUpdates();
    if (holeUpdatesPayload.length > 0) {
      await apiClient.patch(`/rounds/${roundId}/holes`, holeUpdatesPayload);
      initialHoleRef.current = JSON.parse(JSON.stringify(holeData));
    }
  };

  const fetchUserClubs = async () => {
    try {
      setLoadingClubs(true);
      const response = await apiClient.get('/users/me/clubs');
      const clubsData = response.data.clubs || [];

      // Convert club names to Club objects
      const clubs: Club[] = clubsData.map((clubName: string) => {
        // Find the club in AVAILABLE_CLUBS or create a generic one
        const availableClub = AVAILABLE_CLUBS.find(c => c.name === clubName);
        if (availableClub) {
          return availableClub;
        }
        // Fallback for custom clubs
        return {
          id: clubName,
          name: clubName,
          category: 'Others'
        };
      });

      setUserClubs(clubs);
    } catch (error) {
      console.warn('Failed to fetch user clubs:', error);
      // Set default clubs if fetch fails
      setUserClubs([]);
    } finally {
      setLoadingClubs(false);
    }
  };

  const handleSaveClubs = async (clubs: Club[]) => {
    try {
      const clubNames = clubs.map(c => c.name);
      await apiClient.put('/users/me/clubs', { clubs: clubNames });
      setUserClubs(clubs);
      toast.success('クラブ設定を保存しました');
    } catch (error) {
      console.error('Failed to save clubs:', error);
      toast.error('クラブ設定の保存に失敗しました');
    }
  };

  const searchCourses = async (query: string) => {
    if (!query || query.length < 1) {
      setCourses([]);
      return;
    }

    try {
      setSearchLoading(true);

      // バックエンドAPIからコースデータを検索
      const response = await apiClient.get(`/courses?q=${encodeURIComponent(query)}&limit=10`);
      const allCourses: Course[] = response.data;

      setCourses(allCourses);
      setShowCourseSuggestions(true);
    } catch (error) {
      console.error('Failed to search courses:', error);
      toast.error('コース検索に失敗しました');
    } finally {
      setSearchLoading(false);
    }
  };

  const handleCourseSelect = (course: Course) => {
    setSelectedCourse(course);
    setCourseQuery(course.name);
    setShowCourseSuggestions(false);
    setHoleData([]);
    initialHoleRef.current = [];
    setShowHoleSettings(false);

    let defaultFirstLoop = '';
    let defaultSecondLoop = '';
    let defaultTeeId = '';

    if (course.loops && course.loops.length > 0) {
      if (course.loops.length === 2) {
        const inLoop = course.loops.find(l => l.name.toUpperCase().includes('IN'));
        const outLoop = course.loops.find(l => l.name.toUpperCase().includes('OUT'));

        if (inLoop && outLoop) {
          defaultFirstLoop = inLoop.id;
          defaultSecondLoop = outLoop.id;
        } else {
          defaultFirstLoop = course.loops[0].id;
          defaultSecondLoop = course.loops[1].id;
        }

        if (course.loops[0].tees && course.loops[0].tees.length === 1) {
          defaultTeeId = course.loops[0].tees[0].id;
        }
      } else if (course.loops.length === 1) {
        defaultFirstLoop = course.loops[0].id;
        if (course.loops[0].tees && course.loops[0].tees.length === 1) {
          defaultTeeId = course.loops[0].tees[0].id;
        }
      }
    }

    const firstLoop = course.loops?.find(l => l.id === defaultFirstLoop);
    const secondLoop = course.loops?.find(l => l.id === defaultSecondLoop);
    const tee = defaultTeeId && course.loops && course.loops[0]?.tees ? course.loops[0].tees.find(t => t.id === defaultTeeId) : null;

    setFormData(prev => ({
      ...prev,
      course_id: course.id,
      course_name: course.name,
      first_loop_id: defaultFirstLoop,
      first_loop_name: firstLoop?.name || '',
      second_loop_id: defaultSecondLoop,
      second_loop_name: secondLoop?.name || '',
      tee_id: defaultTeeId,
      tee_name: tee?.name || '',
      round_name: course.name,
      holes_played: calculateHolesPlayed(course, defaultFirstLoop, defaultSecondLoop),
    }));
  };

  const calculateHolesPlayed = (course: Course, firstLoopId: string, secondLoopId: string): number => {
    const firstLoop = course.loops?.find(l => l.id === firstLoopId);
    const secondLoop = course.loops?.find(l => l.id === secondLoopId);

    let holes = 0;
    if (firstLoop) holes += firstLoop.holes_expected;
    if (secondLoop) holes += secondLoop.holes_expected;

    return holes;
  };

  const handleLoopChange = (type: 'first' | 'second', loopId: string) => {
    setFormData(prev => {
      const loop = selectedCourse?.loops?.find(l => l.id === loopId);
      const updated = {
        ...prev,
        [type === 'first' ? 'first_loop_id' : 'second_loop_id']: loopId,
        [type === 'first' ? 'first_loop_name' : 'second_loop_name']: loop?.name || '',
      };

      if (type === 'first' && loopId && selectedCourse?.loops?.length === 2) {
        const otherLoop = selectedCourse.loops.find(l => l.id !== loopId);
        if (otherLoop) {
          updated.second_loop_id = otherLoop.id;
          updated.second_loop_name = otherLoop.name;
        }
      }

      const firstLoop = selectedCourse?.loops?.find(l => l.id === updated.first_loop_id);
      const secondLoop = selectedCourse?.loops?.find(l => l.id === updated.second_loop_id);

      let holesPlayed = 0;
      if (firstLoop) holesPlayed += firstLoop.holes_expected;
      if (secondLoop) holesPlayed += secondLoop.holes_expected;

      updated.holes_played = holesPlayed;

      return updated;
    });
  };

  const handleSwapLoops = () => {
    setFormData(prev => {
      const updated = {
        ...prev,
        first_loop_id: prev.second_loop_id,
        first_loop_name: prev.second_loop_name,
        second_loop_id: prev.first_loop_id,
        second_loop_name: prev.first_loop_name,
      };

      return updated;
    });
  };

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value, type } = e.target;

    if (type === 'checkbox') {
      const checked = (e.target as HTMLInputElement).checked;
      setFormData(prev => ({ ...prev, [name]: checked }));
    } else {
      setFormData(prev => ({ ...prev, [name]: value }));
    }
  };

  useEffect(() => {
    setFormData(prev => ({
      ...prev,
      course_rating: manualCourseRating,
      slope_rating: manualSlopeRating
    }));
  }, [manualCourseRating, manualSlopeRating]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.course_id) {
      toast.error('ゴルフ場を選択してください');
      return;
    }

    if (!formData.first_loop_id) {
      toast.error('前半コースを選択してください');
      return;
    }

    const selectedTees = selectedCourse?.loops?.find(l => l.id === formData.first_loop_id)?.tees || [];

    if (!formData.tee_id && selectedTees.length > 0) {
      toast.error('ティー位置を選択してください');
      return;
    }

    if (!formData.played_at) {
      toast.error('プレー日を入力してください');
      return;
    }

    try {
      setSubmitting(true);

      const courseChanged = round && (
        formData.course_id !== round.course_id ||
        formData.first_loop_id !== round.first_loop_id ||
        formData.second_loop_id !== round.second_loop_id ||
        formData.tee_id !== round.tee_id
      );

      if (courseChanged) {
        try {
          const shotsResponse = await apiClient.get(`/rounds/${roundId}/shots`);
          const hasShots = shotsResponse.data && shotsResponse.data.length > 0;
          if (hasShots) {
            setShowCourseChangeModal(true);
            setSubmitting(false);
            return;
          }
        } catch (error) {
          console.warn('Could not check shots:', error);
          // Continue if check fails
        }
      }

      // Prepare payload with manual ratings using values from state (ensure they are parsed)
      const payload: RoundUpdateData = {
        ...formData,
        course_rating: manualCourseRating ? manualCourseRating : undefined,
        slope_rating: manualSlopeRating ? manualSlopeRating : undefined,
      };

      // Note: formData types for ratings are string in frontend but might need conversion if API strict.
      // However, RoundUpdateData has string for ratings in my interface update. 
      // Wait, backend expects Decimal/int. 
      // But apiClient (axios) handles it? No, if I send string "72.0", backend Pydantic might auto-convert or fail.
      // In NewRound I used parseFloat. 
      // Let's use any cast or parse to be safe, but my RoundUpdateData interface has string?
      // I should update payload to match what backend needs. 
      // But saveRoundAndHoles takes RoundUpdateData which has string?
      // Let's cast to any to avoid TS error if I want to send numbers.
      const apiPayload = {
        ...payload,
        course_rating: manualCourseRating ? parseFloat(manualCourseRating) : null,
        slope_rating: manualSlopeRating ? parseInt(manualSlopeRating) : null,
      };

      await saveRoundAndHoles(Boolean(courseChanged), apiPayload as any);
      toast.success('ラウンドを更新しました');

      const hadHoleChanges = hasHoleChanges();
      if (courseChanged && hadHoleChanges) {
        toast('コース変更に伴いホール設定が初期化されました。再度調整してください。', { icon: 'ℹ️' });
      }

      navigate(`/rounds/${roundId}/shots`);
    } catch (error: any) {
      console.error('Failed to update round:', error);
      const message = error.response?.data?.detail || 'ラウンドの更新に失敗しました';
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmCourseChange = async () => {
    setShowCourseChangeModal(false);
    try {
      setSubmitting(true);
      const hadHoleChanges = hasHoleChanges();
      await saveRoundAndHoles(true);
      toast.success('ラウンドを更新しました');
      if (hadHoleChanges) {
        toast('コース変更に伴いホール設定が初期化されました。再度調整してください。', { icon: 'ℹ️' });
      }
      navigate(`/rounds/${roundId}/shots`);
    } catch (error: any) {
      console.error('Failed to update round:', error);
      const message = error.response?.data?.detail || 'ラウンドの更新に失敗しました';
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelCourseChange = () => {
    setShowCourseChangeModal(false);
  };

  const handleCancel = () => {
    navigate('/rounds');
  };

  const isFormDirty = (): boolean => {
    let formChanged = false;
    if (initialFormRef.current) {
      try {
        formChanged = JSON.stringify(initialFormRef.current) !== JSON.stringify(formData);
      } catch (err) {
        formChanged = false;
      }
    }
    return formChanged || hasHoleChanges();
  };

  const handleEditShots = () => {
    if (!roundId) return;
    if (isFormDirty()) {
      showModal({
        title: '確認',
        message: '未保存の変更があります。保存せずにショット編集画面へ移動しますか？',
        onConfirm: () => navigate(`/rounds/${roundId}/shots`),
        confirmText: '移動する',
        cancelText: 'キャンセル',
        type: 'warning'
      });
      return;
    }
    navigate(`/rounds/${roundId}/shots`);
  };

  if (loading) {
    return <LoadingSpinner size="large" message="ラウンドを読み込み中..." />;
  }

  if (!round) {
    return (
      <div className="new-round-page">
        <p>ラウンドが見つかりませんでした</p>
      </div>
    );
  }

  const firstLoop = selectedCourse?.loops?.find(l => l.id === formData.first_loop_id);
  const selectedTees = firstLoop?.tees || [];

  return (
    <div className="new-round-page round-editor-shell">
      <header className="page-header page-header--wide">
        <div className="page-header__text">
          <p className="eyebrow">ROUND SETUP</p>
          <h2>ラウンドを編集</h2>
          <p>ラウンド情報を編集できます。コース情報を変更する場合は、ショットデータの再入力が必要になる場合があります。</p>
          <div className="page-header__meta">
            <span className="meta-chip">
              <i className="bi bi-flag" aria-hidden="true" />
              {selectedCourse?.name || round.course_name || 'コース未選択'}
            </span>
            <span className="meta-chip">
              <i className="bi bi-calendar-event" aria-hidden="true" />
              {formData.played_at ? new Date(formData.played_at).toLocaleDateString('ja-JP') : 'プレー日未設定'}
            </span>
            <span className={`meta-chip ${formData.include_in_stats ? 'meta-chip--accent' : 'meta-chip--muted'}`}>
              <i className="bi bi-graph-up" aria-hidden="true" />
              {formData.include_in_stats ? '統計に含める' : '統計から除外'}
            </span>
          </div>
        </div>
        <div className="page-header__actions">
          <button type="button" className="btn-ghost" onClick={handleEditShots}>
            <i className="bi bi-bullseye" aria-hidden="true" />
            <span>ショット編集</span>
          </button>
        </div>
      </header>

      <form onSubmit={handleSubmit} className="round-form round-form-grid" id="edit-round-form">
        <div className="round-form-main">
          <section className="form-section form-card">
            <div className="form-section-header">
              <h3>コース情報</h3>
            </div>

            {/* ゴルフ場検索 / 選択済みコース表示 */}
            <div className="form-field">
              <label htmlFor="course_search">
                ゴルフ場 <span className="required">*</span>
              </label>

              {!selectedCourse ? (
                <div className="input-with-suggestions">
                  <input
                    ref={courseInputRef}
                    type="text"
                    id="course_search"
                    value={courseQuery}
                    onChange={(e) => setCourseQuery(e.target.value)}
                    onFocus={() => setShowCourseSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowCourseSuggestions(false), 200)}
                    placeholder="ゴルフ場名"
                    autoComplete="off"
                  />
                  {searchLoading && (
                    <div className="search-loading">
                      <div className="spinner"></div>
                    </div>
                  )}
                  {showCourseSuggestions && courses.length > 0 && (
                    <ul className="suggestions-list">
                      {courses.map(course => (
                        <li
                          key={course.id}
                          onClick={() => handleCourseSelect(course)}
                          className="suggestion-item"
                        >
                          <div className="course-name">{course.name}</div>
                          <div className="course-prefecture">{course.prefecture}</div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : (
                <div className="selected-course-display">
                  <div className="selected-course-info">
                    <div className="selected-course-name">{selectedCourse.name}</div>
                    {selectedCourse.prefecture && (
                      <div className="selected-course-prefecture">{selectedCourse.prefecture}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn-change-course"
                    onClick={() => {
                      setSelectedCourse(null);
                      setCourseQuery('');
                      setHoleData([]);
                      initialHoleRef.current = [];
                      setShowHoleSettings(false);
                      setFormData(prev => ({
                        ...prev,
                        course_id: '',
                        course_name: '',
                        first_loop_id: '',
                        first_loop_name: '',
                        second_loop_id: '',
                        second_loop_name: '',
                        tee_id: '',
                        tee_name: '',
                        holes_played: 0,
                      }));
                    }}
                  >
                    変更
                  </button>
                </div>
              )}
            </div>

            {/* ループとティー選択 */}
            {selectedCourse && selectedCourse.loops && selectedCourse.loops.length > 0 && (
              <div className="loops-tee-section">
                <div className="loops-grid">
                  {/* 前半コース選択 */}
                  <div className="loop-selector">
                    <label htmlFor="first_loop">
                      前半コース <span className="required">*</span>
                    </label>
                    <CustomSelect
                      id="first_loop"
                      value={formData.first_loop_id || ''}
                      onChange={(value) => handleLoopChange('first', value)}
                      options={[
                        { value: '', label: '選択してください' },
                        ...selectedCourse.loops.map(loop => ({
                          value: loop.id,
                          label: `${loop.name} (${loop.holes_expected}H)`
                        }))
                      ]}
                      placeholder="選択してください"
                      required
                    />
                  </div>

                  {/* 入れ替えボタン */}
                  {formData.first_loop_id && formData.second_loop_id && (
                    <div className="swap-container">
                      <button
                        type="button"
                        className="btn btn-outline-primary btn-swap-loops"
                        onClick={handleSwapLoops}
                        title="前半と後半を入れ替える"
                      >
                        ⇅
                      </button>
                    </div>
                  )}

                  {/* 後半コース選択 */}
                  <div className="loop-selector">
                    <label htmlFor="second_loop">
                      後半コース <span className="optional">(任意)</span>
                    </label>
                    <CustomSelect
                      id="second_loop"
                      value={formData.second_loop_id || ''}
                      onChange={(value) => handleLoopChange('second', value)}
                      options={[
                        { value: '', label: 'ハーフラウンド' },
                        ...(selectedCourse.loops?.map(loop => ({
                          value: loop.id,
                          label: `${loop.name} (${loop.holes_expected}H)`
                        })) || [])
                      ]}
                      placeholder="ハーフラウンド"
                    />
                  </div>
                </div>

                <div className="holes-summary">
                  {(formData.holes_played ?? 0) > 0 && (
                    <span className="holes-badge">
                      合計: {formData.holes_played}ホール
                    </span>
                  )}
                </div>

                {/* ティー選択 */}
                {selectedTees.length > 0 && (
                  <div className="tee-selector">
                    <label htmlFor="tee">
                      ティー位置 <span className="required">*</span>
                    </label>
                    <div className="tee-options">
                      {selectedTees.map(tee => (
                        <button
                          key={tee.id}
                          type="button"
                          className={`tee-button ${(formData.tee_id === tee.id || (!formData.tee_id && formData.tee_name === tee.name)) ? 'selected' : ''}`}
                          onClick={() => setFormData(prev => ({ ...prev, tee_id: tee.id, tee_name: tee.name }))}
                        >
                          {tee.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="form-section form-card">
            <div className="form-section-header">
              <h3>ホール設定</h3>
              <button
                type="button"
                className="hole-toggle-btn"
                onClick={() => setShowHoleSettings(prev => !prev)}
                disabled={holesLoading && !showHoleSettings}
              >
                {showHoleSettings ? '閉じる' : 'Parを編集'}
              </button>
            </div>
            <p className="form-description">
              通常は隠しておき、必要な時だけParを変更できるオプションです。コース設定を変えた場合は保存後に再度調整してください。
            </p>

            {showHoleSettings && (
              <div className="ratings-input-row" style={{ marginTop: '1rem', padding: '0 0.5rem' }}>
                <div className="form-field">
                  <label htmlFor="course_rating">
                    コースレート
                    <span className="optional_label"> (例: 70.5)</span>
                  </label>
                  <input
                    type="number"
                    id="course_rating"
                    value={manualCourseRating}
                    onChange={(e) => setManualCourseRating(e.target.value)}
                    placeholder="72.0"
                    step="0.1"
                    className="rating-input"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="slope_rating">
                    スロープレート
                    <span className="optional_label"> (55-155)</span>
                  </label>
                  <input
                    type="number"
                    id="slope_rating"
                    value={manualSlopeRating}
                    onChange={(e) => setManualSlopeRating(e.target.value)}
                    placeholder="113"
                    min="55"
                    max="155"
                    className="rating-input"
                  />
                </div>
              </div>
            )}

            {!showHoleSettings ? (
              <div className="hole-settings-state collapsed">
                <p>
                  現在のラウンドだけで有効なカスタムParを設定できます。デフォルトのコースデータには影響しません。
                </p>
              </div>
            ) : holesLoading ? (
              <div className="hole-settings-state">ホール情報を読み込み中...</div>
            ) : holeData.length === 0 ? (
              <div className="hole-settings-state">
                ホール情報がまだありません。コース設定を保存すると自動的に生成されます。
              </div>
            ) : (
              <div className="hole-settings-grid">
                {holeData.map((hole) => (
                  <div key={hole.hole_number} className="hole-card">
                    <div className="hole-card-header">
                      <span className="hole-number-label">{hole.hole_number}H</span>
                      {hole.yardage ? (
                        <span className="hole-yardage">{hole.yardage}y</span>
                      ) : (
                        <span className="hole-yardage muted">距離情報なし</span>
                      )}
                    </div>
                    <div className="hole-par-field">
                      <label htmlFor={`hole-par-${hole.hole_number}`}>Par</label>
                      <select
                        id={`hole-par-${hole.hole_number}`}
                        value={hole.par}
                        onChange={(event) => handleHoleParChange(hole.hole_number, Number(event.target.value))}
                      >
                        {[3, 4, 5, 6].map(parValue => (
                          <option key={parValue} value={parValue}>Par {parValue}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="form-section form-card">
            <div className="form-section-header">
              <h3>ラウンド情報</h3>
            </div>

            <div className="form-grid form-grid--two">
              <div className="form-field">
                <label htmlFor="round_name">ラウンド名</label>
                <input
                  type="text"
                  id="round_name"
                  name="round_name"
                  value={formData.round_name}
                  onChange={handleChange}
                  placeholder="例: 山田太郎のラウンド"
                />
              </div>

              <div className="form-field">
                <label htmlFor="played_at">
                  プレー日 <span className="required">*</span>
                </label>
                <input
                  type="date"
                  id="played_at"
                  name="played_at"
                  value={formData.played_at}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="notes">メモ</label>
              <textarea
                id="notes"
                name="notes"
                value={formData.notes}
                onChange={handleChange}
                rows={4}
                placeholder="天候、コンディション、反省点など"
              />
            </div>

            <div className="form-grid form-grid--two form-grid--align-start">
              <div className="form-field">
                <label htmlFor="visibility">公開範囲</label>
                <CustomSelect
                  id="visibility"
                  value={formData.visibility || 'private'}
                  onChange={(value) => setFormData(prev => ({ ...prev, visibility: value as 'public' | 'unlisted' | 'private' }))}
                  options={[
                    { value: 'private', label: '非公開（自分のみ）' },
                    { value: 'unlisted', label: '限定公開（リンクを知っている人のみ）' },
                    { value: 'public', label: '公開（誰でも閲覧可能）' }
                  ]}
                />
              </div>

              <div className="form-field form-field--checkbox">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    name="include_in_stats"
                    checked={formData.include_in_stats}
                    onChange={handleChange}
                  />
                  <span>統計に含める</span>
                </label>
                <p className="form-hint">チェックを外すと、このラウンドは統計計算から除外されます</p>
              </div>

              <div className="form-field">
                <label>ラウンド種別</label>
                <div className="round-type-toggle">
                  <button
                    type="button"
                    className={`round-type-btn ${!formData.is_competition ? 'active' : ''}`}
                    onClick={() => setFormData(prev => ({ ...prev, is_competition: false }))}
                  >
                    <i className="bi bi-flag" aria-hidden="true"></i>
                    練習ラウンド
                  </button>
                  <button
                    type="button"
                    className={`round-type-btn ${formData.is_competition ? 'active' : ''}`}
                    onClick={() => setFormData(prev => ({ ...prev, is_competition: true }))}
                  >
                    <i className="bi bi-trophy" aria-hidden="true"></i>
                    試合ラウンド
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>

        <div className="round-form-sidebar">
          <section className="form-section form-card">
            <div className="form-section-header">
              <h3>クラブ設定</h3>
            </div>
            <p className="form-description">
              このラウンドで使用するクラブを選択してください。デフォルト設定として保存されます。
            </p>

            <div className="form-field">
              <label>使用クラブ</label>
              <div className="club-selection-display">
                {loadingClubs ? (
                  <div className="loading-clubs">読み込み中...</div>
                ) : userClubs.length > 0 ? (
                  <div className="selected-clubs-list">
                    {userClubs.map(club => (
                      <span key={club.id} className="club-tag">
                        {club.name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <div className="no-clubs-selected">
                    クラブが選択されていません
                  </div>
                )}
                <button
                  type="button"
                  className="btn-outline-primary btn-select-clubs"
                  onClick={() => setShowClubSelector(true)}
                >
                  {userClubs.length > 0 ? '変更' : '選択'}
                </button>
              </div>
            </div>
          </section>

          <section className="form-section form-card action-card">
            <div className="form-section-header">
              <h3>操作</h3>
            </div>
            <p className="form-description">保存するとショット入力画面で最新情報が利用できます。</p>
            <div className="form-actions form-actions--column">
              <button type="button" onClick={handleCancel} className="btn-secondary">
                キャンセル
              </button>
              <button type="submit" className="btn-primary" disabled={submitting}>
                {submitting ? '更新中...' : '更新する'}
              </button>
            </div>
            <p className="action-hint">更新後はショット入力画面に移動します。</p>
          </section>
        </div>
      </form>
      {showCourseChangeModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h4>コース情報の変更について</h4>
            <p>
              コース情報を変更すると、既存のショットデータとの整合性が取れなくなる可能性があります。
              ショットデータを削除して再入力することをお勧めします。
            </p>
            <div className="modal-actions">
              <button type="button" className="btn-secondary" onClick={handleCancelCourseChange}>キャンセル</button>
              <button type="button" className="btn-primary" onClick={handleConfirmCourseChange}>コース情報を変更する</button>
            </div>
          </div>
        </div>
      )}

      <ClubSelector
        isOpen={showClubSelector}
        onClose={() => setShowClubSelector(false)}
        selectedClubs={userClubs}
        onSave={handleSaveClubs}
      />
    </div>
  );
}
