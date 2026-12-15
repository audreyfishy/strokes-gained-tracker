import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import apiClient from '../lib/apiClient';
import LoadingSpinner from '../components/LoadingSpinner';
import CustomSelect from '../components/CustomSelect';
import ClubSelector, { AVAILABLE_CLUBS, Club } from '../components/ClubSelector';
import './NewRound.css';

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
  holes?: Hole[];
}

interface Hole {
  hole_number: number;
  par: number;
  yardages?: Record<string, number>;
  hdcp?: number;
}

interface Tee {
  id: string;
  name: string;
  color?: string;
  order: number;
  course_rating?: number;
  slope_rating?: number;
}

// 入力モード: 'search' = コース検索、'manual' = 手動入力
type InputMode = 'search' | 'manual';

// 公開範囲オプション
const VISIBILITY_OPTIONS = [
  { value: 'public', label: '公開', icon: 'bi-globe', description: '全員に公開（ユーザー検索等で閲覧可能）' },
  { value: 'unlisted', label: '限定公開', icon: 'bi-link-45deg', description: 'グループメンバーのみ閲覧可能' },
  { value: 'private', label: '非公開', icon: 'bi-lock', description: '自分だけが閲覧可能' },
] as const;

interface RoundFormData {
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
  total_strokes: number;
  to_par: number;
  course_par: number;
  notes: string;
  putts: number;
  fairways_hit: number;
  holes_played: number;
  visibility: 'public' | 'unlisted' | 'private';
  include_in_stats: boolean;
  is_competition: boolean;
  course_rating?: string;
  slope_rating?: string;
}

// 手動入力用のホールpar
interface ManualHolePars {
  [holeNumber: number]: number;
}

// ローマ字からひらがなへの変換マップ
const romajiToHiragana: { [key: string]: string } = {
  'a': 'あ', 'i': 'い', 'u': 'う', 'e': 'え', 'o': 'お',
  'ka': 'か', 'ki': 'き', 'ku': 'く', 'ke': 'け', 'ko': 'こ',
  'sa': 'さ', 'shi': 'し', 'su': 'す', 'se': 'せ', 'so': 'そ', 'si': 'し',
  'ta': 'た', 'chi': 'ち', 'tsu': 'つ', 'te': 'て', 'to': 'と', 'ti': 'ち', 'tu': 'つ',
  'na': 'な', 'ni': 'に', 'nu': 'ぬ', 'ne': 'ね', 'no': 'の',
  'ha': 'は', 'hi': 'ひ', 'fu': 'ふ', 'he': 'へ', 'ho': 'ほ', 'hu': 'ふ',
  'ma': 'ま', 'mi': 'み', 'mu': 'む', 'me': 'め', 'mo': 'も',
  'ya': 'や', 'yu': 'ゆ', 'yo': 'よ',
  'ra': 'ら', 'ri': 'り', 'ru': 'る', 're': 'れ', 'ro': 'ろ',
  'wa': 'わ', 'wo': 'を', 'n': 'ん',
  'ga': 'が', 'gi': 'ぎ', 'gu': 'ぐ', 'ge': 'げ', 'go': 'ご',
  'za': 'ざ', 'ji': 'じ', 'zu': 'ず', 'ze': 'ぜ', 'zo': 'ぞ', 'zi': 'じ',
  'da': 'だ', 'di': 'ぢ', 'du': 'づ', 'de': 'で', 'do': 'ど',
  'ba': 'ば', 'bi': 'び', 'bu': 'ぶ', 'be': 'べ', 'bo': 'ぼ',
  'pa': 'ぱ', 'pi': 'ぴ', 'pu': 'ぷ', 'pe': 'ぺ', 'po': 'ぽ',
  'kya': 'きゃ', 'kyu': 'きゅ', 'kyo': 'きょ',
  'sha': 'しゃ', 'shu': 'しゅ', 'sho': 'しょ', 'sya': 'しゃ', 'syu': 'しゅ', 'syo': 'しょ',
  'cha': 'ちゃ', 'chu': 'ちゅ', 'cho': 'ちょ', 'tya': 'ちゃ', 'tyu': 'ちゅ', 'tyo': 'ちょ',
  'nya': 'にゃ', 'nyu': 'にゅ', 'nyo': 'にょ',
  'hya': 'ひゃ', 'hyu': 'ひゅ', 'hyo': 'ひょ',
  'mya': 'みゃ', 'myu': 'みゅ', 'myo': 'みょ',
  'rya': 'りゃ', 'ryu': 'りゅ', 'ryo': 'りょ',
  'gya': 'ぎゃ', 'gyu': 'ぎゅ', 'gyo': 'ぎょ',
  'ja': 'じゃ', 'ju': 'じゅ', 'jo': 'じょ', 'zya': 'じゃ', 'zyu': 'じゅ', 'zyo': 'じょ',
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

export default function NewRound() {
  const navigate = useNavigate();
  const location = useLocation();
  const [loading, setLoading] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [checkingDrafts, setCheckingDrafts] = useState(true);
  const [draftRounds, setDraftRounds] = useState<any[]>([]);
  const [showDraftModal, setShowDraftModal] = useState(false);

  // 入力モード: 'search' = コース検索、'manual' = 手動入力
  const [inputMode, setInputMode] = useState<InputMode>('search');

  // クラブ選択
  const [userClubs, setUserClubs] = useState<Club[]>([]);
  const [showClubSelector, setShowClubSelector] = useState(false);

  // 手動入力用の各ホールpar
  const [manualHolePars, setManualHolePars] = useState<ManualHolePars>(() => {
    const pars: ManualHolePars = {};
    for (let i = 1; i <= 18; i++) {
      pars[i] = 4; // デフォルトはpar 4
    }
    return pars;
  });

  // 手動入力用のコース名
  const [manualCourseName, setManualCourseName] = useState('');

  // マニュアルレーティング
  const [manualCourseRating, setManualCourseRating] = useState('');
  const [manualSlopeRating, setManualSlopeRating] = useState('');

  // Par変更・レーティングオプション表示フラグ
  const [showParOptions, setShowParOptions] = useState(false);

  // Course search
  const [courseQuery, setCourseQuery] = useState('');
  const [courses, setCourses] = useState<Course[]>([]);
  const [showCourseSuggestions, setShowCourseSuggestions] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [recentCourses, setRecentCourses] = useState<Course[]>([]);
  const [showRecentCourses, setShowRecentCourses] = useState(false);

  const courseInputRef = useRef<HTMLInputElement>(null);

  const [formData, setFormData] = useState<RoundFormData>({
    round_name: '',
    played_at: new Date().toISOString().split('T')[0],
    course_id: '',
    course_name: '',
    first_loop_id: '',
    first_loop_name: '',
    second_loop_id: '',
    second_loop_name: '',
    tee_id: '',
    tee_name: '',
    total_strokes: 0,  // Will be calculated after shot input
    to_par: 0,
    course_par: 72,
    notes: '',
    putts: 0,
    fairways_hit: 0,
    holes_played: 18,
    visibility: 'unlisted',
    include_in_stats: true,
    is_competition: false,
  });

  // 手動入力時のpar合計を計算
  const calculateManualCoursePar = (): number => {
    return Object.values(manualHolePars).reduce((sum, par) => sum + par, 0);
  };

  // コース検索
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

  useEffect(() => {
    const timer = setTimeout(() => {
      if (courseQuery) {
        searchCourses(courseQuery);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [courseQuery]);

  useEffect(() => {
    checkForDraftRounds();
    loadRecentCourses();
    loadUserClubs();
  }, []);

  // ユーザーのクラブ設定を取得
  const loadUserClubs = async () => {
    try {
      const response = await apiClient.get('/users/me/clubs');
      const clubsData = response.data.clubs || [];

      // Convert club names to Club objects
      const clubs: Club[] = clubsData.map((clubName: string) => {
        const availableClub = AVAILABLE_CLUBS.find(c => c.name === clubName);
        if (availableClub) {
          return availableClub;
        }
        return {
          id: clubName,
          name: clubName,
          category: 'Others'
        };
      });

      setUserClubs(clubs);
    } catch (error) {
      console.error('Failed to load user clubs:', error);
      setUserClubs([]);
    }
  };

  // クラブ保存ハンドラ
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



  // モーダル表示中は背景のスクロールを無効化
  useEffect(() => {
    if (showDraftModal) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }

    // クリーンアップ
    return () => {
      document.body.style.overflow = '';
    };
  }, [showDraftModal]);

  const checkForDraftRounds = async () => {
    try {
      setCheckingDrafts(true);
      // ステータスが'draft'のラウンドのみ取得（limit=10で十分）
      const response = await apiClient.get('/rounds?status=draft&limit=1');
      const rounds = response.data.items || response.data;

      // ドラフトラウンドをそのまま表示（ショットの有無チェックは省略）
      // ショット入力画面で空のラウンドを適切に処理できるため
      if (rounds.length > 0) {
        setDraftRounds(rounds);
        setShowDraftModal(true);
      }
    } catch (error) {
      console.error('Failed to check for draft rounds:', error);
    } finally {
      setCheckingDrafts(false);
    }
  };

  const handleEditDraft = (roundId: string) => {
    setShowDraftModal(false);
    navigate(`/rounds/${roundId}/shots`);
  };

  const handleCreateNew = () => {
    setShowDraftModal(false);
  };

  const loadRecentCourses = async () => {
    try {
      // 直近10ラウンドのゴルフ場を取得
      const response = await apiClient.get('/rounds?limit=10&include=completed');
      const rounds = response.data.items || response.data || [];

      // ゴルフ場IDを重複除去して取得（最新の順）- nullや空文字を除外
      const courseIds = [...new Set(
        rounds
          .map((r: any) => r.course_id)
          .filter((id: any) => id && typeof id === 'string' && id.length > 0)
      )];

      // 各ゴルフ場の詳細を取得
      const coursePromises = courseIds.slice(0, 10).map(async (courseId) => {
        try {
          const courseResponse = await apiClient.get(`/courses/${courseId}`);
          return courseResponse.data;
        } catch {
          // 404などのエラーは無視（存在しないコースIDの場合）
          return null;
        }
      });

      const courses = (await Promise.all(coursePromises)).filter(Boolean);
      setRecentCourses(courses);
    } catch (error) {
      console.error('Failed to load recent courses:', error);
      // エラー時は何も表示しない（オプション機能のため）
    }
  };

  const handleCourseSelect = (course: Course) => {
    setSelectedCourse(course);
    setCourseQuery(course.name);
    setShowCourseSuggestions(false);

    // デフォルトのループとティーを設定
    let defaultFirstLoop = '';
    let defaultSecondLoop = '';
    let defaultTeeId = '';

    const loops = course.loops ?? [];

    // 2つのループがある場合、自動的にINとOUTを割り当て
    if (loops.length === 2) {
      const inLoop = loops.find(l => l.name.toUpperCase().includes('IN'));
      const outLoop = loops.find(l => l.name.toUpperCase().includes('OUT'));

      if (inLoop && outLoop) {
        defaultFirstLoop = outLoop.id;
        defaultSecondLoop = inLoop.id;
      } else {
        // INとOUTが見つからない場合は順番に割り当て
        defaultFirstLoop = loops[0].id;
        defaultSecondLoop = loops[1].id;
      }

      // ティーが1つだけの場合は自動選択
      if (loops[0].tees && loops[0].tees.length === 1) {
        defaultTeeId = loops[0].tees[0].id;
      }
    } else if (loops.length === 1) {
      defaultFirstLoop = loops[0].id;
      if (loops[0].tees && loops[0].tees.length === 1) {
        defaultTeeId = loops[0].tees[0].id;
      }
    }

    const firstLoop = loops.find(l => l.id === defaultFirstLoop);
    const secondLoop = loops.find(l => l.id === defaultSecondLoop);
    const tee = defaultTeeId && loops[0]?.tees ? loops[0].tees.find(t => t.id === defaultTeeId) : null;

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

    updateManualPars(course, defaultFirstLoop, defaultSecondLoop);
  };

  const calculateHolesPlayed = (course: Course, firstLoopId: string, secondLoopId: string): number => {
    const loops = course.loops ?? [];
    const firstLoop = loops.find(l => l.id === firstLoopId);
    const secondLoop = loops.find(l => l.id === secondLoopId);

    let holes = 0;
    if (firstLoop) holes += firstLoop.holes_expected;
    if (secondLoop) holes += secondLoop.holes_expected;

    return holes;
  };

  const updateManualPars = (course: Course | null, firstLoopId: string, secondLoopId: string) => {
    if (!course) {
      console.log('updateManualPars: No course');
      return;
    }

    console.log('updateManualPars: Course:', course.name, 'Loops:', course.loops?.length);
    if (course.loops?.[0]?.holes) {
      console.log('updateManualPars: First loop holes count:', course.loops[0].holes.length);
      console.log('updateManualPars: First loop first hole par:', course.loops[0].holes[0].par);
    } else {
      console.log('updateManualPars: NO HOLES in loops!');
    }

    setManualHolePars(prev => {
      const newPars: ManualHolePars = { ...prev };
      const loops = course.loops ?? [];
      const firstLoop = loops.find(l => l.id === firstLoopId);
      const secondLoop = loops.find(l => l.id === secondLoopId);

      // Helper to set pars for a range
      const setParsForLoop = (loop: Loop | undefined, startHole: number) => {
        if (loop && loop.holes && loop.holes.length > 0) {
          // Sort holes by hole_number just in case
          const sortedHoles = [...loop.holes].sort((a, b) => a.hole_number - b.hole_number);
          sortedHoles.forEach((hole, index) => {
            if (index < 9) { // Max 9 holes per loop
              newPars[startHole + index] = hole.par;
            }
          });
        }
      };

      setParsForLoop(firstLoop, 1);
      setParsForLoop(secondLoop, 10);

      console.log('updateManualPars: New Pars:', newPars);
      return newPars;
    });
  };

  const handleLoopChange = (type: 'first' | 'second', loopId: string) => {
    setFormData(prev => {
      const selectedLoops = selectedCourse?.loops ?? [];
      const loop = selectedLoops.find(l => l.id === loopId);
      const updated = {
        ...prev,
        [type === 'first' ? 'first_loop_id' : 'second_loop_id']: loopId,
        [type === 'first' ? 'first_loop_name' : 'second_loop_name']: loop?.name || '',
      };

      // 2つのループしかない場合、前半を選択したら後半を自動選択
      if (type === 'first' && loopId && selectedLoops.length === 2) {
        const otherLoop = selectedLoops.find(l => l.id !== loopId);
        if (otherLoop) {
          updated.second_loop_id = otherLoop.id;
          updated.second_loop_name = otherLoop.name;
        }
      }

      // ホール数を自動計算
      const firstLoop = selectedLoops.find(l => l.id === updated.first_loop_id);
      const secondLoop = selectedLoops.find(l => l.id === updated.second_loop_id);

      let holesPlayed = 0;
      if (firstLoop) holesPlayed += firstLoop.holes_expected;
      if (secondLoop) holesPlayed += secondLoop.holes_expected;

      updated.holes_played = holesPlayed;

      updateManualPars(selectedCourse, updated.first_loop_id, updated.second_loop_id);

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

      updateManualPars(selectedCourse, updated.first_loop_id, updated.second_loop_id);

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
    } else if (type === 'number') {
      setFormData(prev => ({ ...prev, [name]: parseInt(value) || 0 }));
    } else {
      setFormData(prev => ({ ...prev, [name]: value }));
    }
  };

  // 手動入力のpar変更ハンドラ
  const handleManualParChange = (holeNumber: number, par: number) => {
    setManualHolePars(prev => ({
      ...prev,
      [holeNumber]: par
    }));
  };

  const handleTeeSelect = (tee: Tee) => {
    setFormData(prev => ({ ...prev, tee_id: tee.id, tee_name: tee.name }));
    if (tee.course_rating) {
      setManualCourseRating(tee.course_rating.toString());
    }
    if (tee.slope_rating) {
      setManualSlopeRating(tee.slope_rating.toString());
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // バリデーション
    if (inputMode === 'search') {
      // コース検索モードの場合
      if (!formData.course_id) {
        toast.error('ゴルフ場を選択してください');
        return;
      }

      if (!formData.first_loop_id) {
        toast.error('前半コースを選択してください');
        return;
      }

      if (!formData.tee_id && selectedTees.length > 0) {
        toast.error('ティー位置を選択してください');
        return;
      }
    } else {
      // 手動入力モードの場合
      if (!manualCourseName.trim()) {
        toast.error('コース名を入力してください');
        return;
      }
    }

    if (!formData.played_at) {
      toast.error('プレー日を入力してください');
      return;
    }

    try {
      setLoading(true);

      // 送信データを構築
      let submitData: any;

      // クラブ名のリストを取得
      const clubNames = userClubs.map(c => c.name);

      if (inputMode === 'manual') {
        // 手動入力モードの場合
        const coursePar = calculateManualCoursePar();
        const courseName = manualCourseName.trim();
        // ラウンド名が未入力の場合はコース名をデフォルトにする
        const roundName = formData.round_name.trim() || courseName;
        submitData = {
          ...formData,
          course_id: null,  // コースマスタに紐づけない
          course_name: courseName,
          course_par: coursePar,
          round_name: roundName,
          holes_played: 18,
          // 各ホールのpar情報を送信
          hole_pars: manualHolePars,
          // 使用クラブ
          selected_clubs: clubNames,
          // マニュアルレーティング
          course_rating: manualCourseRating ? parseFloat(manualCourseRating) : null,
          slope_rating: manualSlopeRating ? parseInt(manualSlopeRating) : null,
        };
      } else {
        // コース検索モードの場合
        // ラウンド名が未入力の場合はコース名をデフォルトにする
        const roundName = formData.round_name.trim() || formData.course_name || selectedCourse?.name || '';
        submitData = {
          ...formData,
          round_name: roundName,
          // 使用クラブ
          selected_clubs: clubNames,
          // マニュアルレーティング
          course_rating: manualCourseRating ? parseFloat(manualCourseRating) : null,
          slope_rating: manualSlopeRating ? parseInt(manualSlopeRating) : null,
          // カスタムパーが有効な場合は送信（UIはmanualHoleParsを使用）
          ...(showParOptions && { hole_pars: manualHolePars }),
        };
      }

      const response = await apiClient.post('/rounds', submitData);
      const createdRound = response.data;

      toast.success('ラウンドを作成しました');

      // トラッカーページに遷移
      navigate(`/rounds/${createdRound.id}/shots`);
    } catch (error: any) {
      console.error('Failed to create round:', error);
      const message = error.response?.data?.detail || 'ラウンドの作成に失敗しました';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = () => {
    navigate('/rounds');
  };

  if (loading || checkingDrafts) {
    return <LoadingSpinner size="large" message={checkingDrafts ? '下書きを確認中...' : 'ラウンドを作成中...'} />;
  }

  const selectedLoops = selectedCourse?.loops ?? [];
  const firstLoop = selectedLoops.find(l => l.id === formData.first_loop_id);
  const selectedTees = firstLoop?.tees || [];

  return (
    <div className="new-round-page">
      {/* 下書き確認モーダル */}
      {showDraftModal && draftRounds.length > 0 && (
        <div className="draft-modal-overlay" onClick={() => setShowDraftModal(false)}>
          <div className="draft-modal" onClick={(e) => e.stopPropagation()}>
            <div className="draft-modal__header">
              <h3>未完了のラウンドがあります</h3>
            </div>
            <div className="draft-modal__body">
              <p>ショット入力が完了していないラウンドがあります。</p>
              <p>既存の下書きを編集しますか？それとも新しいラウンドを作成しますか？</p>

              <div className="draft-list">
                {draftRounds.map(draft => (
                  <div key={draft.id} className="draft-item">
                    <div className="draft-info">
                      <div className="draft-course">{draft.course_name || '未設定'}</div>
                      <div className="draft-date">
                        {new Date(draft.played_at).toLocaleDateString('ja-JP', {
                          year: 'numeric',
                          month: '2-digit',
                          day: '2-digit'
                        })}
                      </div>
                    </div>
                    <button
                      className="btn-edit-draft"
                      onClick={() => handleEditDraft(draft.id)}
                    >
                      編集する
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <div className="draft-modal__footer">
              <button
                className="draft-modal__cancel"
                onClick={handleCreateNew}
              >
                新しいラウンドを作成
              </button>
            </div>
          </div>
        </div>
      )}

      <header className="page-header">
        <h2>新しいラウンドを作成</h2>
        <p>ゴルフ場とコースを選択してください。次の画面でショット入力ができます。</p>
      </header>

      <form onSubmit={handleSubmit} className="round-form">
        <section className="form-section">
          <h3>コース情報</h3>

          {/* 入力モード切り替え */}
          <div className="input-mode-toggle">
            <button
              type="button"
              className={`mode-btn ${inputMode === 'search' ? 'active' : ''}`}
              onClick={() => setInputMode('search')}
            >
              コースを検索
            </button>
            <button
              type="button"
              className={`mode-btn ${inputMode === 'manual' ? 'active' : ''}`}
              onClick={() => setInputMode('manual')}
            >
              手動入力
            </button>
          </div>

          {inputMode === 'search' ? (
            <>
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

                    {/* 最近使用したゴルフ場を表示するボタン */}
                    {recentCourses.length > 0 && (
                      <button
                        type="button"
                        className="toggle-recent-courses-btn"
                        onClick={() => setShowRecentCourses(!showRecentCourses)}
                      >
                        {showRecentCourses ? '最近のコースを隠す' : '最近のコースを表示'}
                        <span>{showRecentCourses ? '▲' : '▼'}</span>
                      </button>
                    )}

                    {((showCourseSuggestions && courses.length > 0) || (showRecentCourses && recentCourses.length > 0)) && (
                      <ul className="suggestions-list">
                        {/* 検索結果 */}
                        {showCourseSuggestions && courses.map(course => (
                          <li
                            key={`search-${course.id}`}
                            onClick={() => handleCourseSelect(course)}
                            className="suggestion-item"
                          >
                            <div className="course-name">{course.name}</div>
                            <div className="course-prefecture">{course.prefecture}</div>
                          </li>
                        ))}
                        {/* 直近のゴルフ場 */}
                        {showRecentCourses && recentCourses.length > 0 && (
                          <>
                            {showCourseSuggestions && courses.length > 0 && <li className="suggestion-separator">最近使用したゴルフ場</li>}
                            {recentCourses.map(course => (
                              <li
                                key={`recent-${course.id}`}
                                onClick={() => handleCourseSelect(course)}
                                className="suggestion-item recent"
                              >
                                <div className="course-name">{course.name}</div>
                                <div className="course-prefecture">{course.prefecture} (最近)</div>
                              </li>
                            ))}
                          </>
                        )}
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
                        setFormData(prev => ({
                          ...prev,
                          course_id: '',
                          first_loop_id: '',
                          second_loop_id: '',
                          tee_id: '',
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
              {selectedCourse && selectedLoops.length > 0 && (
                <div className="loops-tee-section">
                  <div className="loops-grid">
                    {/* 前半コース選択 */}
                    <div className="loop-selector">
                      <label htmlFor="first_loop">
                        前半コース <span className="required">*</span>
                      </label>
                      <CustomSelect
                        id="first_loop"
                        value={formData.first_loop_id}
                        onChange={(value) => handleLoopChange('first', value)}
                        options={[
                          { value: '', label: '選択してください' },
                          ...selectedLoops.map(loop => ({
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
                        value={formData.second_loop_id}
                        onChange={(value) => handleLoopChange('second', value)}
                        options={[
                          { value: '', label: 'ハーフラウンド' },
                          ...selectedLoops.map(loop => ({
                            value: loop.id,
                            label: `${loop.name} (${loop.holes_expected}H)`
                          }))
                        ]}
                        placeholder="ハーフラウンド"
                      />
                    </div>
                  </div>

                  <div className="holes-summary">
                    {formData.holes_played > 0 && (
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
                            onClick={() => handleTeeSelect(tee)}
                          >
                            {tee.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Par変更・レーティングオプション */}
                  <div className="par-options-toggle">
                    <button
                      type="button"
                      className="btn-toggle-par-options"
                      onClick={() => setShowParOptions(!showParOptions)}
                    >
                      <span>{showParOptions ? '▼' : '▶'}</span>
                      コースレート・Par設定
                    </button>
                  </div>

                  {showParOptions && (
                    <div className="par-options-section">
                      <p className="par-options-hint">コースレートやデフォルトParを変更できます</p>

                      {/* レーティング入力 */}
                      <div className="ratings-input-row">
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

                      {/* 前半 (1-9H) */}
                      <div className="pars-section">
                        <span className="pars-section-label">前半</span>
                        <div className="manual-pars-grid">
                          {Array.from({ length: 9 }, (_, i) => i + 1).map((holeNum) => (
                            <div key={holeNum} className="par-input-item">
                              <span className="hole-label">{holeNum}H</span>
                              <select
                                value={manualHolePars[holeNum as keyof ManualHolePars]}
                                onChange={(e) => handleManualParChange(holeNum, parseInt(e.target.value))}
                                className="par-select"
                              >
                                <option value={3}>3</option>
                                <option value={4}>4</option>
                                <option value={5}>5</option>
                              </select>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* 後半 (10-18H) */}
                      {formData.holes_played > 9 && (
                        <div className="pars-section">
                          <span className="pars-section-label">後半</span>
                          <div className="manual-pars-grid">
                            {Array.from({ length: 9 }, (_, i) => i + 10).map((holeNum) => (
                              <div key={holeNum} className="par-input-item">
                                <span className="hole-label">{holeNum}H</span>
                                <select
                                  value={manualHolePars[holeNum as keyof ManualHolePars]}
                                  onChange={(e) => handleManualParChange(holeNum, parseInt(e.target.value))}
                                  className="par-select"
                                >
                                  <option value={3}>3</option>
                                  <option value={4}>4</option>
                                  <option value={5}>5</option>
                                </select>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="manual-par-summary">
                        合計パー: {calculateManualCoursePar()}
                      </div>
                    </div>
                  )}

                </div>
              )}
            </>
          ) : (
            /* 手動入力モード */
            <div className="manual-input-section">
              <div className="form-field">
                <label htmlFor="manual_course_name">
                  コース名 <span className="required">*</span>
                </label>
                <input
                  type="text"
                  id="manual_course_name"
                  value={manualCourseName}
                  onChange={(e) => setManualCourseName(e.target.value)}
                  placeholder="例: ABCゴルフクラブ"
                  required={inputMode === 'manual'}
                />
              </div>

              <div className="form-field">
                {/* 手動モード用レーティング入力 */}
                <div className="ratings-input-row">
                  <div className="form-field">
                    <label htmlFor="manual_course_rating_m">
                      コースレート
                      <span className="optional_label"> (例: 70.5)</span>
                    </label>
                    <input
                      type="number"
                      id="manual_course_rating_m"
                      value={manualCourseRating}
                      onChange={(e) => setManualCourseRating(e.target.value)}
                      placeholder="72.0"
                      step="0.1"
                      className="rating-input"
                    />
                  </div>
                  <div className="form-field">
                    <label htmlFor="manual_slope_rating_m">
                      スロープレート
                      <span className="optional_label"> (55-155)</span>
                    </label>
                    <input
                      type="number"
                      id="manual_slope_rating_m"
                      value={manualSlopeRating}
                      onChange={(e) => setManualSlopeRating(e.target.value)}
                      placeholder="113"
                      min="55"
                      max="155"
                      className="rating-input"
                    />
                  </div>
                </div>

                <label>
                  各ホールのパー <span className="optional">(デフォルト: 4)</span>
                </label>

                {/* 前半 (1-9H) */}
                <div className="pars-section">
                  <span className="pars-section-label">前半</span>
                  <div className="manual-pars-grid">
                    {Array.from({ length: 9 }, (_, i) => i + 1).map((holeNum) => (
                      <div key={holeNum} className="par-input-item">
                        <span className="hole-label">{holeNum}H</span>
                        <select
                          value={manualHolePars[holeNum as keyof ManualHolePars]}
                          onChange={(e) => handleManualParChange(holeNum, parseInt(e.target.value))}
                          className="par-select"
                        >
                          <option value={3}>3</option>
                          <option value={4}>4</option>
                          <option value={5}>5</option>
                        </select>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 後半 (10-18H) */}
                <div className="pars-section">
                  <span className="pars-section-label">後半</span>
                  <div className="manual-pars-grid">
                    {Array.from({ length: 9 }, (_, i) => i + 10).map((holeNum) => (
                      <div key={holeNum} className="par-input-item">
                        <span className="hole-label">{holeNum}H</span>
                        <select
                          value={manualHolePars[holeNum as keyof ManualHolePars]}
                          onChange={(e) => handleManualParChange(holeNum, parseInt(e.target.value))}
                          className="par-select"
                        >
                          <option value={3}>3</option>
                          <option value={4}>4</option>
                          <option value={5}>5</option>
                        </select>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="manual-par-summary">
                  合計パー: {calculateManualCoursePar()}
                </div>
              </div>
            </div>
          )}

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

          <div className="form-field">
            <label htmlFor="round_name">
              ラウンド名 <span className="optional">(任意)</span>
            </label>
            <input
              type="text"
              id="round_name"
              name="round_name"
              value={formData.round_name}
              onChange={handleChange}
              placeholder={inputMode === 'manual' ? manualCourseName || 'コース名がデフォルトになります' : selectedCourse?.name || 'コース名がデフォルトになります'}
            />
            <small className="field-hint">空欄の場合はコース名が使用されます</small>
          </div>

          {/* クラブ選択 */}
          <div className="form-field">
            <label>
              使用クラブ <span className="optional">({userClubs.length}/14本)</span>
            </label>
            <button
              type="button"
              className="btn-toggle-clubs"
              onClick={() => setShowClubSelector(true)}
            >
              クラブを設定
            </button>

            {userClubs.length > 0 && (
              <div className="selected-clubs-preview">
                {userClubs.map(club => (
                  <span key={club.id} className="club-chip">{club.name}</span>
                ))}
              </div>
            )}
          </div>

          {/* 公開範囲 */}
          <div className="form-field">
            <label>公開範囲</label>
            <div className="visibility-options">
              {VISIBILITY_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  className={`visibility-option ${formData.visibility === option.value ? 'selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="visibility"
                    value={option.value}
                    checked={formData.visibility === option.value}
                    onChange={() => setFormData({ ...formData, visibility: option.value })}
                  />
                  <i className={`bi ${option.icon}`} aria-hidden="true"></i>
                  <div className="visibility-option__text">
                    <span className="visibility-option__label">{option.label}</span>
                    <span className="visibility-option__desc">{option.description}</span>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* 練習/試合 */}
          <div className="form-field">
            <label>ラウンド種別</label>
            <div className="round-type-toggle">
              <button
                type="button"
                className={`round-type-btn ${!formData.is_competition ? 'active' : ''}`}
                onClick={() => setFormData({ ...formData, is_competition: false })}
              >
                <i className="bi bi-flag" aria-hidden="true"></i>
                練習ラウンド
              </button>
              <button
                type="button"
                className={`round-type-btn ${formData.is_competition ? 'active' : ''}`}
                onClick={() => setFormData({ ...formData, is_competition: true })}
              >
                <i className="bi bi-trophy" aria-hidden="true"></i>
                試合ラウンド
              </button>
            </div>
          </div>
        </section>

        <div className="form-actions">
          <button type="button" onClick={handleCancel} className="btn-secondary">
            キャンセル
          </button>
          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? '作成中...' : 'ショット入力を開始'}
          </button>
        </div>
      </form>

      {/* クラブ選択モーダル */}
      <ClubSelector
        isOpen={showClubSelector}
        onClose={() => setShowClubSelector(false)}
        selectedClubs={userClubs}
        onSave={handleSaveClubs}
      />
    </div>
  );
}
