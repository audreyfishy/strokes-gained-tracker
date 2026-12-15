import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import apiClient from '../lib/apiClient';
import { useAuth } from '../contexts/AuthContext';
import { normalizeLie } from '../utils/golfUtils';
import './Shots.css';

interface Shot {
  id?: string;
  round_id?: string;
  hole_number: number;
  shot_number: number;
  club: string;
  distance_remaining: number;
  lie: string;
  penalty: string;
  sg_value: number;
  created_at?: string;
  updated_at?: string;
  ball_position?: {
    isToPin: boolean;      // true: ピンに対する角度, false: ターゲットに対するオフセット
    angle?: number;        // ピンに対する角度(度) - isPinがtrueの場合
    offset?: number;       // ターゲットに対するオフセット(yd) - isPinがfalseの場合。左が負、右が正
  };
  holed?: boolean;
}

interface SGReferenceData {
  [lie: string]: Array<[number, number]>; // [distance, expected_strokes][]
}

interface UserSGStats {
  [key: string]: { avg_sg: number; samples: number }; // key: "lie_distance"
}

interface RoundHole {
  hole_number: number;
  par: number;
  yardage: number;
  strokes: number;
  putts: number;
  fairway_hit: boolean | null;
  gir: boolean | null;
}

interface Round {
  id: string;
  round_name: string;
  played_at: string;
  total_strokes: number;
  to_par: number;
  course_id?: string;
  user_id: string;
  status: string;
  first_loop_name?: string;
  second_loop_name?: string;
  holes_played?: number;
}

type SyncState = 'synced' | 'unsynced' | 'syncing' | 'offline' | 'conflict';

interface PersonalReferencePoint {
  lie: string;
  distance: number;
  sg: number;
  count: number;
}

const SYNC_META_PREFIX = 'shots_sync_meta_';

const DEFAULT_CLUBS = ['DW', '3W', '5W', '3i', '4i', '5i', '6i', '7i', '8i', '9i', 'PW', 'AW', 'SW', 'PT'];

const LIES = [
  { value: 'Tee', label: 'TEE', sub: 'Tee Shot' },
  { value: 'Fairway', label: 'FAIRWAY', sub: 'Short Grass' },
  { value: 'Rough', label: 'ROUGH', sub: 'First Cut' },
  { value: 'Sand', label: 'BUNKER', sub: 'Sand' },
  { value: 'Recovery', label: 'RECOVERY', sub: 'Escape' },
  { value: 'Green', label: 'GREEN', sub: 'Putting' }
];

// TO PAR記号定義
// ☆: アルバトロス以上 (3アンダー以上)
// +3: トリプルボギー以上 (3オーバー以上)
const TO_PAR_SYMBOLS = {
  albatross: '☆',    // -3以上
  eagle: '◎',      // -2
  birdie: '○',     // -1
  par: '-',        // 0
  bogey: '△',      // +1
  double: '□'     // +2以上
};

const getToParSymbol = (toPar: number): string => {
  if (toPar <= -3) return TO_PAR_SYMBOLS.albatross;
  if (toPar === -2) return TO_PAR_SYMBOLS.eagle;
  if (toPar === -1) return TO_PAR_SYMBOLS.birdie;
  if (toPar === 0) return TO_PAR_SYMBOLS.par;
  if (toPar === 1) return TO_PAR_SYMBOLS.bogey;
  if (toPar === 2) return TO_PAR_SYMBOLS.double;
  if (toPar >= 3) return '+' + toPar; // トリプルボギー以降は数値表示
  return '+' + toPar; // N打オーバー（3打以上）の場合は +N
};

const normalizeTimestamp = (value?: string | number | null): number | undefined => {
  if (!value) return undefined;
  const date = typeof value === 'number' ? new Date(value) : new Date(value);
  const time = date.getTime();
  return Number.isNaN(time) ? undefined : time;
};

const getLatestShotTimestamp = (shotList: Shot[]): number | undefined => {
  let latest: number | undefined;
  shotList.forEach((shot) => {
    const timestamp = normalizeTimestamp(shot.updated_at || shot.created_at);
    if (timestamp && (!latest || timestamp > latest)) {
      latest = timestamp;
    }
  });
  return latest;
};

const formatTimestampLabel = (timestamp?: number | null): string => {
  if (!timestamp) return '不明';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '不明';
  return date.toLocaleString('ja-JP');
};

const Shots: React.FC = () => {
  const { roundId } = useParams<{ roundId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [round, setRound] = useState<Round | null>(null);
  const [holes, setHoles] = useState<RoundHole[]>([]);
  const [currentHole, setCurrentHole] = useState(1);
  const [shots, setShots] = useState<Shot[]>([]); // All shots (DB + local)
  const [localShots, setLocalShots] = useState<Shot[]>([]); // Unsaved local shots only
  const [sgReferenceData, setSgReferenceData] = useState<SGReferenceData | null>(null);
  const [userClubs, setUserClubs] = useState<string[]>([]);
  const [personalCurve, setPersonalCurve] = useState<SGReferenceData | null>(null);
  const [personalCounts, setPersonalCounts] = useState<{ [key: string]: Array<[number, number]> } | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncInProgress, setSyncInProgress] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

  // オンライン/オフライン状態の監視
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      }
    };
  }, []);

  useEffect(() => {
    if (!roundId || typeof window === 'undefined') return;

    try {
      const storedMeta = localStorage.getItem(`${SYNC_META_PREFIX}${roundId}`);
      if (storedMeta) {
        const parsed = JSON.parse(storedMeta);
        if (parsed?.lastSyncedAt) {
          setLastSyncedAt(parsed.lastSyncedAt);
        }
      }
    } catch (err) {
      console.warn('Failed to load sync metadata', err);
    }
  }, [roundId]);

  const persistLastSyncedAt = useCallback((timestamp?: number) => {
    if (!roundId || typeof window === 'undefined') return;
    const value = timestamp ?? Date.now();
    setLastSyncedAt(value);

    try {
      localStorage.setItem(`${SYNC_META_PREFIX}${roundId}`, JSON.stringify({ lastSyncedAt: value }));
    } catch (err) {
      console.warn('Failed to persist sync metadata', err);
    }
  }, [roundId]);

  // ユニークなホール番号（昇順）をメモ化
  const uniqueHoleNumbers = useMemo(() => {
    const nums = Array.from(new Set(holes.map(h => h.hole_number)));
    nums.sort((a, b) => a - b);
    console.log('uniqueHoleNumbers computed:', nums, 'from holes:', holes.length);
    return nums;
  }, [holes]);

  // Shot form state
  const [club, setClub] = useState('');
  const [distanceString, setDistanceString] = useState('');
  const [lie, setLie] = useState<string>('Tee');
  const [penaltyCount, setPenaltyCount] = useState(0); // Replace penalty string with counter
  const [ballPositionMode, setBallPositionMode] = useState<'pin' | 'target'>('pin'); // 入力モード: pin=ピンに対する角度, target=ターゲットに対するオフセット
  const [ballPositionAngle, setBallPositionAngle] = useState<number | undefined>(undefined); // ピンに対する角度(度) -180～180
  const [ballPositionOffset, setBallPositionOffset] = useState<number | undefined>(undefined); // ターゲットに対するオフセット(yd) -70～70
  const [isDragging, setIsDragging] = useState(false); // ドラッグ状態管理

  // ボールポジションモードを自動設定（ホールのパーと現在のショット数に基づく）
  useEffect(() => {
    const currentHoleData = holes.find(h => h.hole_number === currentHole);
    if (!currentHoleData?.par) return;

    const currentHoleShots = getCurrentHoleShots();
    const nextShotNumber = currentHoleShots.length + 1;

    // par Nのホールで、N-3打目まではレイアップ（target）モード、それ以降はto the pin（pin）モード
    const shouldUseTargetMode = nextShotNumber <= (currentHoleData.par - 3);

    setBallPositionMode(shouldUseTargetMode ? 'target' : 'pin');
  }, [currentHole, holes, shots, localShots]);

  // ホール切り替え時に既存ショットのボールポジションをparに基づいて修正
  useEffect(() => {
    const currentHoleData = holes.find(h => h.hole_number === currentHole);
    if (!currentHoleData?.par) return;

    const allShots = [...shots, ...localShots];
    const currentHoleShots = allShots.filter(s => s.hole_number === currentHole);

    if (currentHoleShots.length === 0) return;

    let hasChanges = false;
    const updatedShots = [...shots];
    const updatedLocalShots = [...localShots];

    currentHoleShots.forEach(shot => {
      // par Nのホールで、shot_number <= (N - 3) のショットはレイアップ（target）モード
      // shot_number > (N - 3) のショットはto the pin（pin）モード
      const shouldBeTargetMode = shot.shot_number <= (currentHoleData.par - 3);
      const currentIsTargetMode = shot.ball_position ? !shot.ball_position.isToPin : false;

      // モードが正しくない場合、修正
      if (shouldBeTargetMode !== currentIsTargetMode) {
        const correctedBallPosition = shouldBeTargetMode
          ? { isToPin: false } // レイアップモードのデフォルト：何も選択されていない
          : { isToPin: true }; // to the pinモードのデフォルト：何も選択されていない

        const updatedShot = { ...shot, ball_position: correctedBallPosition };

        if (shot.id) {
          // DB由来のショットの場合
          const shotIndex = updatedShots.findIndex(s => s.id === shot.id);
          if (shotIndex !== -1) {
            updatedShots[shotIndex] = updatedShot;
          }
        } else {
          // ローカルショットの場合
          const shotIndex = updatedLocalShots.findIndex(s =>
            s.hole_number === shot.hole_number && s.shot_number === shot.shot_number
          );
          if (shotIndex !== -1) {
            updatedLocalShots[shotIndex] = updatedShot;
          }
        }

        hasChanges = true;
        console.log(`ホール${currentHole}の${shot.shot_number}打目のボールポジションを修正: ${currentIsTargetMode ? 'target' : 'pin'} → ${shouldBeTargetMode ? 'target' : 'pin'}`);
      }
    });

    if (hasChanges) {
      setShots(updatedShots);
      setLocalShots(updatedLocalShots);
      // トーストメッセージを削除 - 自動修正なので通知不要
    }
  }, [currentHole, holes]); // shots, localShotsを含めないことでホール切り替え時のみ実行

  // ボールポジションモードが切り替わった時に値をリセットするuseEffectは削除
  // handleEditShotなどでモードと値を同時に設定する際に、このuseEffectが走って値を消してしまうため。
  // 代わりに、UI上の切り替えボタンで明示的にリセットを行うように変更。
  // useEffect(() => {
  //   if (ballPositionMode === 'target') {
  //     setBallPositionOffset(undefined);
  //   } else if (ballPositionMode === 'pin') {
  //     setBallPositionAngle(undefined);
  //   }
  // }, [ballPositionMode]);

  // SG benchmark info (my history vs PGA reference)
  const [sgInfo, setSgInfo] = useState<{
    lie: string;
    distance: number;
    pga_expected_strokes: number;
    my_avg_sg: number | null;
    my_samples: number;
  } | null>(null);

  // Calculate SG info locally instead of API call
  useEffect(() => {
    // Convert full-width numbers to half-width, and uppercase to lowercase
    const convertedDistanceString = distanceString
      .replace(/[０-９]/g, (match) => String.fromCharCode(match.charCodeAt(0) - 0xFEE0))
      .toLowerCase();

    const d = Math.round(parseInt(convertedDistanceString) || 0);
    if (d <= 0 || !sgReferenceData) {
      setSgInfo(null);
      return;
    }

    const pgaExpected = getExpectedStrokes(d, lie);

    // Calculate personal SG locally using personalShots
    const normLie = normalizeLie(lie);

    let myAvg: number | null = null;
    let myCount = 0;

    if (personalCurve && personalCounts) {
      // PGAリファレンスと同様のロジックで自分のカーブから補間値を取得
      const pData = personalCurve[normLie.toLowerCase()] || personalCurve['fairway'];
      const cData = personalCounts[normLie.toLowerCase()] || personalCounts['fairway'];

      if (pData && pData.length > 0) {
        // 期待打数(SG)の補間
        myAvg = interpolateRefData(pData, d);

        // サンプル数の "補間" (実際にはニアレストや、参考値として表示するためのもの)
        // ユーザーへの表示としては「付近のサンプル」としたいが、
        // カーブ化されているので「そのポイントの構成サンプル数」を補間する形にするか、
        // あるいは最も近いノードのサンプル数を出すのが自然。
        // ここでは補間ロジックを使ってしまうと「3.5回」のようになるので、
        // count に関しては「最も近い参照点のサンプル数」を採用する方が直感的かもしれない。
        // しかし interpolateRefData を再利用して rounded count を出すのがシンプル。
        if (cData && cData.length > 0) {
          const interpolatedCount = interpolateRefData(cData, d);
          myCount = Math.round(interpolatedCount);

          // データ数が少ない場合は平均値を表示しない (nullにする)
          if (myCount < 1) {
            myAvg = null;
          }
        }
      }
    }

    setSgInfo({
      lie,
      distance: d,
      pga_expected_strokes: pgaExpected,
      my_avg_sg: myAvg,
      my_samples: myCount,
    });
  }, [lie, distanceString, sgReferenceData, personalCurve, personalCounts]);

  // Edit mode state
  const [editingShot, setEditingShot] = useState<Shot | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [showSessionModal, setShowSessionModal] = useState(false);
  const [showConflictModal, setShowConflictModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [conflictData, setConflictData] = useState<{
    dbShots: Shot[];
    localShots: Shot[];
    dbTimestamp?: number;
    localTimestamp?: number;
  } | null>(null);
  const [shotToDelete, setShotToDelete] = useState<Shot | null>(null);
  const [shotsInitialized, setShotsInitialized] = useState(false);

  // 完了を解除するモーダルの状態
  const [showUncompleteModal, setShowUncompleteModal] = useState(false);

  // 登録確認モーダルの状態
  const [showCompleteModal, setShowCompleteModal] = useState(false);
  const [showGreenClubConfirmModal, setShowGreenClubConfirmModal] = useState(false);
  const [pendingGreenClubAction, setPendingGreenClubAction] = useState<'record' | 'update' | 'record-and-next' | null>(null);

  // 0yd 入力防止モーダルの状態
  const [showZeroYardModal, setShowZeroYardModal] = useState(false);

  // Persist all shots to localStorage whenever they change
  useEffect(() => {
    if (!roundId || !shotsInitialized || showConflictModal) {
      return; // Skip until initial data is loaded or while resolving conflicts
    }

    if (roundId) {
      // Check for conflicts between shots and localShots
      const hasConflict = localShots.some(localShot =>
        shots.some(dbShot =>
          dbShot.hole_number === localShot.hole_number &&
          dbShot.shot_number === localShot.shot_number
        )
      );

      if (hasConflict) {
        // Show conflict modal instead of auto-resolving
        setConflictData({
          dbShots: shots,
          localShots,
          dbTimestamp: getLatestShotTimestamp(shots),
          localTimestamp: getLatestShotTimestamp(localShots)
        });
        setShowConflictModal(true);
        return;
      }

      // No conflicts: merge shots and localShots
      const allShots = [...shots, ...localShots];

      // Remove round_id from shots before saving to localStorage (redundant since key contains roundId)
      const shotsForStorage = allShots.map(shot => {
        const { round_id, ...shotWithoutRoundId } = shot;
        return shotWithoutRoundId;
      });

      const dataToStore = {
        shots: shotsForStorage,
        timestamp: Date.now()
      };
      localStorage.setItem(`shots_${roundId}`, JSON.stringify(dataToStore));
      console.log(`Saved ${allShots.length} total shots to localStorage`);
    }
  }, [shots, localShots, roundId, showConflictModal, shotsInitialized]);

  // セッション切れ時のモーダル表示
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (localShots.length > 0) {
        e.preventDefault();
        e.returnValue = '';
        setShowSessionModal(true);
        return '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [localShots]);

  // 初回ロード用のref
  const hasLoadedRef = React.useRef(false);

  useEffect(() => {
    if (roundId && user && !hasLoadedRef.current) {
      hasLoadedRef.current = true;
      loadRound();
      loadHoles();
      loadShots();
      loadSGReferenceData(); // Load SG reference data (optional)
      loadUserClubs(); // Load user clubs
      loadPersonalShots(); // Load personal shots for offline SG calculation
      // User SG stats removed - not needed for basic local calculation
    }
  }, [roundId, user]);

  // ページがフォーカスされた時にホールデータを再読み込み（基本情報入力画面から戻ってきた時用）
  useEffect(() => {
    const handleFocus = () => {
      if (roundId && hasLoadedRef.current) {
        console.log('Page focused, reloading holes data...');
        loadHoles();
        loadUserClubs(); // Reload user clubs when page regains focus
        loadPersonalShots(); // Reload personal shots when page regains focus
      }
    };

    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [roundId]);

  // localStorageの変更を監視（別タブや直接編集時）
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      // 同じウィンドウ内での変更は自動的に反映されるため、storageイベントは他のタブからの変更のみ
      if (e.key === `shots_${roundId}` && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          const allShots = (parsed.shots || []).map((shot: Shot) => ({ ...shot, round_id: roundId }));

          // IDがあるショット（DB由来）とないショット（ローカル）に分類
          const dbShots = allShots.filter((s: Shot) => s.id);
          const localOnlyShots = allShots.filter((s: Shot) => !s.id);

          setShots(dbShots);
          setLocalShots(localOnlyShots);

          // トーストは削除（別タブからの更新は通知不要）
          console.log(`LocalStorage updated from external source: ${allShots.length} shots`);
        } catch (err) {
          console.error('Failed to parse storage update:', err);
        }
      }
    };

    // storageイベントは他のタブ/ウィンドウからの変更のみ検知
    window.addEventListener('storage', handleStorageChange);

    // 手動でlocalStorageを監視（同じタブ内での直接編集を検知）
    const checkInterval = setInterval(() => {
      if (!roundId) return;

      const stored = localStorage.getItem(`shots_${roundId}`);
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          const storedShots = (parsed.shots || []).map((shot: Shot) => ({ ...shot, round_id: roundId }));

          // 現在のショット数と比較
          const currentTotal = shots.length + localShots.length;

          if (storedShots.length !== currentTotal) {
            console.log(`Detected localStorage change: ${storedShots.length} vs current ${currentTotal}`);

            // IDがあるショット（DB由来）とないショット（ローカル）に分類
            const dbShots = storedShots.filter((s: Shot) => s.id);
            const localOnlyShots = storedShots.filter((s: Shot) => !s.id);

            setShots(dbShots);
            setLocalShots(localOnlyShots);

            // トーストは削除（自動同期なので通知不要）
            console.log(`ショットデータを再読込しました (${storedShots.length}件)`);
          }
        } catch (err) {
          console.error('Failed to check localStorage:', err);
        }
      }
    }, 2000); // 2秒ごとにチェック

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      clearInterval(checkInterval);
    };
  }, [roundId, shots.length, localShots.length]);

  // ホール配列（ユニーク）に応じて現在ホールを補正（ハーフラウンド対応）
  useEffect(() => {
    if (uniqueHoleNumbers.length > 0 && !uniqueHoleNumbers.includes(currentHole)) {
      setCurrentHole(uniqueHoleNumbers[0]);
    }
  }, [uniqueHoleNumbers, currentHole]);

  // ホール定義に存在しないホールのショットを排除（DB/ローカルとも）
  useEffect(() => {
    if (!holes || holes.length === 0) return;
    const allowed = new Set(uniqueHoleNumbers);

    // Filter DB shots (in-memory)
    setShots(prev => {
      const filtered = prev.filter(s => allowed.has(s.hole_number));
      if (filtered.length !== prev.length) {
        console.log(`Filtered ${prev.length - filtered.length} DB shots not in allowed holes.`);
      }
      return filtered;
    });

    // Filter local shots (useEffect will handle localStorage persistence)
    setLocalShots(prev => {
      const filtered = prev.filter(s => allowed.has(s.hole_number));
      if (filtered.length !== prev.length) {
        console.log(`Filtered ${prev.length - filtered.length} local shots not in allowed holes.`);
      }
      return filtered;
    });

    // Clamp current hole to first available if it was removed
    if (!allowed.has(currentHole) && uniqueHoleNumbers.length > 0) {
      setCurrentHole(uniqueHoleNumbers[0]);
    }
  }, [holes, uniqueHoleNumbers]); // currentHoleを依存配列から削除して無限ループを防ぐ

  // Load SG reference data from static file (no API call)
  const loadSGReferenceData = async () => {
    try {
      const response = await fetch('/sg_reference_data.json');
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const rawData = await response.json();

      // Convert array format to grouped format: {lie: [[distance, expected_strokes], ...]}
      const grouped: SGReferenceData = {};
      for (const entry of rawData) {
        const lie = entry.lie.toLowerCase();
        if (!grouped[lie]) {
          grouped[lie] = [];
        }
        grouped[lie].push([entry.distance, entry.expected_strokes]);
      }

      // Sort each lie's data by distance
      for (const lie in grouped) {
        grouped[lie].sort((a, b) => a[0] - b[0]);
      }

      setSgReferenceData(grouped);
      console.log('SG Reference Data loaded from static file:', Object.keys(grouped).length, 'lie types');
    } catch (err: any) {
      console.warn('SG reference data not available, using fallback calculation:', err.message);
      // Don't show error toast - it's optional
    }
  };

  // Load user clubs
  const loadUserClubs = async () => {
    try {
      const response = await apiClient.get('/users/me/clubs');
      const clubsData = response.data.clubs || [];
      setUserClubs(clubsData);
      // Cache clubs for offline usage
      localStorage.setItem('user_clubs_cache', JSON.stringify(clubsData));
      console.log('User clubs loaded and cached:', clubsData);
    } catch (err: any) {
      console.warn('Failed to load user clubs:', err);

      // Try to load from cache
      const cachedClubs = localStorage.getItem('user_clubs_cache');
      if (cachedClubs) {
        try {
          const parsedClubs = JSON.parse(cachedClubs);
          if (Array.isArray(parsedClubs) && parsedClubs.length > 0) {
            setUserClubs(parsedClubs);
            console.log('User clubs loaded from cache:', parsedClubs);
            return;
          }
        } catch (parseErr) {
          console.error('Failed to parse cached clubs:', parseErr);
        }
      }

      setUserClubs(DEFAULT_CLUBS); // Fallback to defaults
    }
  };

  // Load personal curve
  const loadPersonalShots = async () => {
    try {
      const response = await apiClient.get('/rounds/stats/personal-shots');
      const curveData: PersonalReferencePoint[] = response.data.curve || [];

      // グループ化して SGReferenceData 形式に変換
      const groupedCurve: SGReferenceData = {};
      const groupedCounts: { [key: string]: Array<[number, number]> } = {};

      for (const pt of curveData) {
        const l = pt.lie.toLowerCase();
        if (!groupedCurve[l]) groupedCurve[l] = [];
        if (!groupedCounts[l]) groupedCounts[l] = [];

        groupedCurve[l].push([pt.distance, pt.sg]);
        groupedCounts[l].push([pt.distance, pt.count]);
      }

      // ソート
      for (const l in groupedCurve) {
        groupedCurve[l].sort((a, b) => a[0] - b[0]);
        groupedCounts[l].sort((a, b) => a[0] - b[0]);
      }

      setPersonalCurve(groupedCurve);
      setPersonalCounts(groupedCounts);
      console.log('Personal SG Curve loaded');
    } catch (err) {
      console.warn('Failed to load personal SG curve:', err);
    }
  };

  // Calculate expected strokes from SG reference data
  const getExpectedStrokes = (distance: number, lie: string): number => {
    if (distance <= 0) return 0;

    // If no reference data, use simple fallback formula
    if (!sgReferenceData) {
      // Simple approximation based on PGA Tour averages
      if (lie.toLowerCase() === 'green') {
        // Putting: roughly 1.5 + (distance/100)
        return Math.min(3.0, 1.5 + (distance / 100));
      }
      // Other lies: base 2.5 + distance factor
      const distanceFactor = distance / 200; // Roughly 0.5 strokes per 100y
      return Math.min(5.0, 2.5 + distanceFactor);
    }

    const lieLower = lie.toLowerCase();
    const lieData = sgReferenceData[lieLower] || sgReferenceData['fairway'];

    if (!lieData || lieData.length === 0) {
      // Fallback if lie not found
      return 2.5 + (distance / 200);
    }

    return interpolateRefData(lieData, distance);
  };

  // Generic interpolation function
  const interpolateRefData = (data: Array<[number, number]>, distance: number): number => {
    if (data.length === 0) return 0;

    // 境界チェック
    if (distance <= data[0][0]) return data[0][1];
    if (distance >= data[data.length - 1][0]) return data[data.length - 1][1];

    // 二分探索
    let left = 0;
    let right = data.length - 1;

    while (left <= right) {
      const mid = Math.floor((left + right) / 2);
      if (data[mid][0] === distance) return data[mid][1];

      if (data[mid][0] < distance) {
        left = mid + 1;
      } else {
        right = mid - 1;
      }
    }

    // left-1 と left の間で補間
    // left は distance より大きい最初のインデックス、または範囲外
    // 上記のwhileループ終了後、left は「挿入すべき位置」を指すことが多いが、
    // ここでは単純に線形探索の方がバグが少ないため、要素数が少ない(数百)なら線形探索でも十分高速。
    // しかし一応修正：
    // whileループを抜けた時点で、data[right][0] < distance < data[left][0] (left = right + 1)

    const d1 = data[right][0];
    const s1 = data[right][1];
    const d2 = data[left][0];
    const s2 = data[left][1];

    const ratio = (distance - d1) / (d2 - d1);
    return s1 + (s2 - s1) * ratio;
  };

  // Calculate SG locally
  const calculateLocalSG = (
    startDistance: number,
    startLie: string,
    endDistance: number,
    endLie: string,
    holed: boolean,
    penaltyCount: number
  ): number => {
    // グリーン上の参照データはft単位、それ以外はyards単位
    // 入力データも同様の単位で記録されている前提で、変換なしでそのまま計算する
    const expectedStart = getExpectedStrokes(startDistance, startLie);
    const expectedEnd = holed || endDistance <= 0 ? 0 : getExpectedStrokes(endDistance, endLie);

    let sgValue = (expectedStart - expectedEnd) - 1.0;

    // ペナルティがある場合、通常のSG計算にペナルティ分を加算（減算）
    if (penaltyCount > 0) {
      sgValue -= penaltyCount;
    }



    // Debug logging
    console.log(`SG Calculation Debug:`, {
      startDistance,
      startLie,
      endDistance,
      endLie,
      expectedStart,
      expectedEnd,
      sgValue,
      holed
    });

    return sgValue;
  };

  // ライが変更された時にクラブを自動選択（編集モード中はスキップ）
  useEffect(() => {
    // 編集モード中はスキップ（編集対象のショットの値を保持）
    if (isEditMode) return;

    const currentHoleData = holes.find(h => h.hole_number === currentHole);
    const currentHoleShots = [...shots, ...localShots].filter(s => s.hole_number === currentHole);

    if (lie === 'Tee' && currentHoleShots.length === 0) {
      // ティーショット（最初のショット）でpar4またはpar5の場合、最も大きいクラブ（DW）を選択
      if (currentHoleData && (currentHoleData.par === 4 || currentHoleData.par === 5)) {
        setClub('DW');
      }
      // ティーショットの距離を自動設定
      if (currentHoleData?.yardage) {
        setDistanceString(currentHoleData.yardage.toString());
      }
    } else if (lie === 'Green') {
      // グリーンを選択した場合、PTを選択
      setClub('PT');
    }
  }, [lie, currentHole, holes, shots, localShots, isEditMode]);

  // ホールが変わった時にフォームをリセットして適切に選択
  // 編集モード中はスキップ（編集対象のショットの値を保持）
  useEffect(() => {
    // 編集モード中はスキップ
    if (isEditMode) return;

    const currentHoleData = holes.find(h => h.hole_number === currentHole);
    const currentHoleShots = [...shots, ...localShots].filter(s => s.hole_number === currentHole);
    const sortedShots = currentHoleShots.sort((a, b) => a.shot_number - b.shot_number);

    // ホールが変わった時、ショットがない場合（ティーショット）
    if (currentHoleShots.length === 0) {
      // 全てのホールでショットがない場合はTeeショットをデフォルトで選択
      setLie('Tee');
      setDistanceString(currentHoleData?.yardage?.toString() || '');
      setClub('');
      setPenaltyCount(0);
      setBallPositionAngle(undefined);
      setBallPositionOffset(undefined);

      // par4またはpar5の場合、最も大きいクラブ（DW）を自動選択
      if (currentHoleData && (currentHoleData.par === 4 || currentHoleData.par === 5)) {
        setClub('DW');
      }
    } else {
      // ショットが既にある場合は、次のショットのデフォルト値を設定
      const lastShot = sortedShots[sortedShots.length - 1];

      // ペナルティがあるショットの場合は、同じショット情報を補助（OBの可能性が高い）
      const hasPenalty = lastShot.penalty && lastShot.penalty.trim() !== '';

      if (hasPenalty) {
        // ペナルティショット後: 同じクラブ、距離、ライを補助、着弾地点情報はクリア
        setDistanceString(lastShot.distance_remaining?.toString() || '');
        setClub(lastShot.club);
        setLie(lastShot.lie);
        setPenaltyCount(0);
        setBallPositionAngle(undefined);
        setBallPositionOffset(undefined);
      } else {
        // 通常のショット後: フォームをリセット
        setDistanceString('');
        setClub('');
        setPenaltyCount(0);
        setBallPositionAngle(undefined);
        setBallPositionOffset(undefined);

        // 最後のショットに基づいて次のライを推測
        if (lastShot.holed) {
          // ホールアウト済みなら何もしない（このホールは完了）
          // ただし、ショットを追加したい場合もあるので、前のライを引き継ぐ
          setLie('Green');
          setClub('PT');
        } else if (normalizeLie(lastShot.lie) === 'tee') {
          // ティーショットの次はフェアウェイ（Par3ならグリーン）
          if (currentHoleData?.par === 3) {
            setLie('Green');
            setClub('PT');
          } else {
            setLie('Fairway');
          }
        } else if (currentHoleData && sortedShots.length === currentHoleData.par - 2) {
          // Par-2 (=GIR) 打数打った後はグリーンと仮定
          // 例: Par4(2打完了) -> 3打目はパット
          // 例: Par5(3打完了) -> 4打目はパット
          setLie('Green');
          setClub('PT');
        } else if (lastShot.distance_remaining && lastShot.distance_remaining <= 30) {
          // 30ヤード以内ならグリーン
          setLie('Green');
          setClub('PT');
        } else {
          // それ以外は前回と同じライ
          setLie(lastShot.lie);
          // 前回のライがGreenの場合は、クラブをPTに自動設定
          if (lastShot.lie === 'Green') {
            setClub('PT');
          }
        }
      }
    }
  }, [currentHole, holes, shots, localShots, isEditMode]);

  // holesデータが読み込まれたらログ出力
  useEffect(() => {
    if (holes.length > 0) {
      console.log(`Loaded ${holes.length} holes with yardage data:`, holes.map(h => ({ hole: h.hole_number, par: h.par, yardage: h.yardage })));
    }
  }, [holes]);

  const loadRound = async () => {
    try {
      setLoading(true);
      const response = await apiClient.get(`/rounds/${roundId}`);
      console.log('loadRound response:', response.data);
      console.log('Round loops:', {
        first_loop_name: response.data.first_loop_name,
        second_loop_name: response.data.second_loop_name,
        holes_played: response.data.holes_played
      });

      // 権限チェック：自分のラウンドでない場合はリダイレクト
      if (response.data.user_id !== user?.id) {
        toast.error('このラウンドを編集する権限がありません');
        navigate('/rounds');
        return;
      }

      setRound(response.data);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'ラウンドデータの読み込みに失敗しました');
    } finally {
      setLoading(false);
    }
  };

  const loadHoles = async () => {
    try {
      const response = await apiClient.get(`/rounds/${roundId}/holes`);
      console.log('loadHoles response:', response.data);
      console.log('Number of holes loaded:', response.data?.length);
      console.log('Hole numbers:', response.data?.map((h: RoundHole) => h.hole_number));
      setHoles(response.data || []);
    } catch (err: any) {
      console.error('Failed to load holes:', err);
    }
  };

  const loadShots = async () => {
    try {
      const response = await apiClient.get(`/rounds/${roundId}/shots`);
      const dbShots = response.data || [];

      // LocalStorageから読み込み（初期化時に既に読み込まれている可能性があるため、再度確認）
      const storedData = localStorage.getItem(`shots_${roundId}`);
      let localStorageShots: Shot[] = [];
      let localTimestamp: number | undefined;
      if (storedData) {
        try {
          const parsed = JSON.parse(storedData);
          localStorageShots = (parsed.shots || []).map((shot: Shot) => ({ ...shot, round_id: roundId }));
          localTimestamp = parsed.timestamp;
        } catch (err) {
          console.error('Failed to parse stored shots:', err);
        }
      }

      // LocalStorage内のショットをDB由来とローカル由来に分類
      // ID付きのショットはDB由来、IDなしのショットはローカル由来
      const storedDBShots = localStorageShots.filter(shot => shot.id);
      const storedLocalShots = localStorageShots.filter(shot => !shot.id);

      // DB由来のショット間で競合をチェック
      const hasConflict = dbShots.some((dbShot: Shot) =>
        storedDBShots.some(storedShot =>
          storedShot.id === dbShot.id &&
          (
            storedShot.club !== dbShot.club ||
            storedShot.distance_remaining !== dbShot.distance_remaining ||
            storedShot.lie !== dbShot.lie ||
            storedShot.penalty !== dbShot.penalty
          )
        )
      );

      if (hasConflict) {
        // 競合がある場合の詳細をconsoleに出力
        console.log('=== ショットデータの競合検出 ===');
        console.log(`DBから読み込まれたショット: ${dbShots.length}件`);
        console.log(`localStorage内のDB由来ショット: ${storedDBShots.length}件`);

        dbShots.forEach((dbShot: Shot) => {
          const storedShot = storedDBShots.find(s => s.id === dbShot.id);
          if (storedShot) {
            const conflicts = [];
            if (storedShot.club !== dbShot.club) {
              conflicts.push(`club: "${storedShot.club}" → "${dbShot.club}"`);
            }
            if (storedShot.distance_remaining !== dbShot.distance_remaining) {
              conflicts.push(`distance_remaining: ${storedShot.distance_remaining} → ${dbShot.distance_remaining}`);
            }
            if (storedShot.lie !== dbShot.lie) {
              conflicts.push(`lie: "${storedShot.lie}" → "${dbShot.lie}"`);
            }
            if (storedShot.penalty !== dbShot.penalty) {
              conflicts.push(`penalty: "${storedShot.penalty}" → "${dbShot.penalty}"`);
            }

            if (conflicts.length > 0) {
              console.log(`競合ショット ID: ${dbShot.id} (ホール${dbShot.hole_number} ${dbShot.shot_number}打目)`);
              console.log('  競合フィールド:', conflicts);
              console.log('  現在のlocalStorageデータ:', storedShot);
              console.log('  新しいDBデータ:', dbShot);
              console.log('---');
            }
          }
        });

        console.log('=== 競合検出完了 ===');

        // 競合がある場合はモーダル表示（stateは更新せず）
        const dbTimestamp = getLatestShotTimestamp(dbShots);
        const localTimestampValue = normalizeTimestamp(localTimestamp);
        setConflictData({
          dbShots,
          localShots: localStorageShots,
          dbTimestamp,
          localTimestamp: localTimestampValue
        });
        setShowConflictModal(true);
        return; // ここで終了し、ユーザーの選択を待つ
      } else {
        // 競合がない場合: DBショットをshotsに、ローカルショットをlocalShotsに設定
        setShots(dbShots);
        setLocalShots(storedLocalShots);

        if (storedLocalShots.length === 0) {
          persistLastSyncedAt();
        }

        // トーストは1つだけ表示するように修正
        if (storedLocalShots.length > 0) {
          toast.success(`クラウドからデータを読み込みました。${storedLocalShots.length}件のローカルショットを保持しています`);
        }
        // クラウドから読み込んだことのメッセージは、ローカルショットがある場合のみ表示（重複を避ける）
      }
    } catch (err: any) {
      console.error('Failed to load shots:', err);
      toast.error('ショットデータの読み込みに失敗しました');

      // オフラインやAPIエラー時はlocalStorageの内容で復元を試みる
      if (roundId) {
        const stored = localStorage.getItem(`shots_${roundId}`);
        if (stored) {
          try {
            const parsed = JSON.parse(stored);
            const storedShots = (parsed.shots || []).map((shot: Shot) => ({ ...shot, round_id: roundId }));
            const dbOnlyShots = storedShots.filter((s: Shot) => s.id);
            const localOnlyShots = storedShots.filter((s: Shot) => !s.id);

            setShots(dbOnlyShots);
            setLocalShots(localOnlyShots);

            if (storedShots.length > 0) {
              toast.success(`オフラインのためlocalStorageから${storedShots.length}件のショットを復元しました`);
            }
          } catch (storageErr) {
            console.error('Failed to parse stored shots after API failure:', storageErr);
          }
        }
      }
    } finally {
      setShotsInitialized(true);
    }
  };


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!club) {
      toast.error('クラブを選択してください');
      return;
    }

    const distance = Math.round(parseInt(distanceString) || 0);
    if (distance === 0) {
      setShowZeroYardModal(true);
      return;
    }

    const shouldConfirmGreenNonPutter = lie === 'Green' && club.toUpperCase() !== 'PT';
    if (shouldConfirmGreenNonPutter) {
      setPendingGreenClubAction(isEditMode ? 'update' : 'record');
      setShowGreenClubConfirmModal(true);
      return;
    }

    if (isEditMode) {
      await handleUpdateShot();
    } else {
      await handleRecordShot();
    }
  };

  const handleRecordShot = async () => {
    if (!roundId || !round) return;

    // 完了状態の場合は編集不可
    if (round.status === 'completed') {
      toast.error('完了したラウンドは編集できません。「完了を解除」ボタンをクリックしてください。');
      return;
    }

    const distance = Math.round(parseInt(distanceString) || 0);
    const holed = lie === 'Green' && distance === 0;

    // First, create the new shot object (without SG value yet)
    const allShots = [...shots, ...localShots];
    const holeShots = allShots.filter(s => s.hole_number === currentHole);
    const shotNumber = holeShots.length + 1;

    // ボール位置データの構築
    let ballPositionData: Shot['ball_position'] = undefined;
    if (ballPositionMode === 'pin' && ballPositionAngle !== undefined) {
      ballPositionData = { isToPin: true, angle: ballPositionAngle };
    } else if (ballPositionMode === 'target') {
      // レイアップ（targetモード）の場合、未入力(undefined)なら0として扱う
      const offsetVal = ballPositionOffset ?? 0;
      // レイアップの場合はoffsetのみ保存
      ballPositionData = { isToPin: false, offset: offsetVal };
    }

    const newShot: Shot = {
      hole_number: currentHole,
      shot_number: shotNumber,
      club,
      distance_remaining: distance,
      lie,
      penalty: penaltyCount > 0 ? `OB x${penaltyCount}` : '',
      ball_position: ballPositionData,
      holed,
      sg_value: 0, // Will be recalculated
    };

    // SG calculation:
    // Current shot assumes hole-out (distance 0) until next shot is recorded
    let sgValue = 0;

    if (holeShots.length === 0) {
      // First shot (tee shot) - use hole yardage as starting distance
      const holeInfo = getCurrentHoleInfo();
      const teeDistance = holeInfo?.yardage || 400; // Default to 400y if no hole info

      sgValue = calculateLocalSG(
        teeDistance,  // Start from tee (hole yardage)
        'Tee',
        0,  // End at hole (assume hole-out)
        'green',  // End lie is green (hole-out)
        true,  // Holed
        penaltyCount
      );

      newShot.sg_value = sgValue;
    }

    // Save to local state (NOT to database yet)
    const newLocalShots = [...localShots, newShot];
    setLocalShots(newLocalShots);

    // Recalculate SG for all shots in this hole
    const allShotsForRecalc = [...shots, ...newLocalShots];
    const holeShotsForRecalc = allShotsForRecalc.filter(s => s.hole_number === currentHole).sort((a, b) => a.shot_number - b.shot_number);

    const updatedShots = [...shots];
    const updatedLocalShots = [...newLocalShots];

    for (let i = 0; i < holeShotsForRecalc.length; i++) {
      const shot = holeShotsForRecalc[i];
      const nextShot = i + 1 < holeShotsForRecalc.length ? holeShotsForRecalc[i + 1] : null;

      let shotSG = 0;

      if (i === 0) {
        // First shot - use shot's distance_remaining as starting distance
        const startDist = shot.distance_remaining || 0;
        const endDist = nextShot ? (nextShot.distance_remaining || 0) : 0;
        const endLie = nextShot ? nextShot.lie : 'green';
        const shotPenaltyCount = shot.penalty ? parseInt(shot.penalty.match(/x(\d+)/)?.[1] || '0') : 0;

        shotSG = calculateLocalSG(startDist, 'Tee', endDist, endLie, !nextShot, shotPenaltyCount);
      } else {
        // Not first shot - use current shot's distance_remaining as starting distance
        const startDist = shot.distance_remaining || 0;
        const endDist = nextShot ? (nextShot.distance_remaining || 0) : 0;
        const endLie = nextShot ? nextShot.lie : 'green';
        const shotPenaltyCount = shot.penalty ? parseInt(shot.penalty.match(/x(\d+)/)?.[1] || '0') : 0;

        shotSG = calculateLocalSG(startDist, shot.lie, endDist, endLie, !nextShot, shotPenaltyCount);
      }

      // Update the shot's SG value
      if (shot.id) {
        // Update in shots array if it's from DB
        const shotIndex = updatedShots.findIndex(s => s.id === shot.id);
        if (shotIndex !== -1) {
          updatedShots[shotIndex] = { ...updatedShots[shotIndex], sg_value: shotSG };
        }
      } else {
        // Update in localShots array
        const shotIndex = updatedLocalShots.findIndex(s =>
          s.hole_number === shot.hole_number && s.shot_number === shot.shot_number
        );
        if (shotIndex !== -1) {
          updatedLocalShots[shotIndex] = { ...updatedLocalShots[shotIndex], sg_value: shotSG };
        }
      }
    }

    // Update state with recalculated shots
    setShots(updatedShots);
    setLocalShots(updatedLocalShots);

    toast.success('ショットを記録しました (ローカル)');

    // Reset form
    setClub('');
    setDistanceString('');
    setPenaltyCount(0);
    setBallPositionMode('pin');
    setBallPositionAngle(undefined);
    setBallPositionOffset(undefined);

    // Guess next lie
    if (holed) {
      setLie('Tee');
      // Move to next hole if current hole is complete
      const currentHoleIndex = uniqueHoleNumbers.indexOf(currentHole);
      if (currentHoleIndex !== -1 && currentHoleIndex < uniqueHoleNumbers.length - 1) {
        setCurrentHole(uniqueHoleNumbers[currentHoleIndex + 1]);
      }
    } else if (lie === 'Tee') {
      setLie('Fairway');
    } else if (distance <= 30) {
      setLie('Green');
      setClub('PT');
    }
  };

  const handleOKPutt = async () => {
    // OKパット: Green / 1yd / PT の自動記録

    if (!round) return;

    // 完了状態の場合は編集不可
    if (round.status === 'completed') {
      toast.error('完了したラウンドは編集できません。「完了を解除」ボタンをクリックしてください。');
      return;
    }

    if (isEditMode) {
      toast.error('編集モード中はOKパットを使用できません');
      return;
    }

    const currentHoleShots = getCurrentHoleShots();
    if (currentHoleShots.length === 0) {
      toast.error('最初のショットはOKパットを使用できません');
      return;
    }

    // Green / 1yd / PT のショットを自動作成
    const autoLie = 'Green';
    const autoDistance = 1;
    const autoClub = 'PT';
    const holed = true; // OKパットなのでホールアウト扱い

    const shotNumber = currentHoleShots.length + 1;

    // SG計算
    const sgValue = calculateLocalSG(autoDistance, autoLie, 0, 'green', true, 0);

    const newShot: Shot = {
      round_id: roundId,
      hole_number: currentHole,
      shot_number: shotNumber,
      club: autoClub,
      distance_remaining: autoDistance,
      lie: autoLie,
      penalty: '',
      ball_position: undefined, // OKパットなのでボール位置は不要
      holed: holed,
      sg_value: sgValue,
    };

    console.log('Auto-recorded OK Putt:', newShot);

    // ローカルに追加
    const newLocalShots = [...localShots, newShot];
    setLocalShots(newLocalShots);

    // このホールの全ショットのSG再計算
    const allShots = [...shots, ...newLocalShots];
    const holeShotsForRecalc = allShots.filter(s => s.hole_number === currentHole);
    holeShotsForRecalc.sort((a, b) => a.shot_number - b.shot_number);

    const updatedShots = [...shots];
    const updatedLocalShotsRecalc = [...newLocalShots];

    for (let i = 0; i < holeShotsForRecalc.length; i++) {
      const targetShot = holeShotsForRecalc[i];
      const nextShot = holeShotsForRecalc[i + 1] || null;

      let startDistance = targetShot.distance_remaining || 0;
      let startLie = targetShot.lie;
      let endDistance = 0;
      let endLie = 'green';

      if (nextShot) {
        endDistance = nextShot.distance_remaining || 0;
        endLie = nextShot.lie;
      }

      const targetPenaltyCount = targetShot.penalty ? parseInt(targetShot.penalty.match(/x(\d+)/)?.[1] || '0') : 0;
      const recalcSG = calculateLocalSG(
        startDistance,
        startLie,
        endDistance,
        endLie,
        !nextShot || targetShot.holed || false,
        targetPenaltyCount
      );

      if (targetShot.id) {
        const idx = updatedShots.findIndex(s => s.id === targetShot.id);
        if (idx !== -1) {
          updatedShots[idx] = { ...updatedShots[idx], sg_value: recalcSG };
        }
      } else {
        const idx = updatedLocalShotsRecalc.findIndex(
          s => s.hole_number === targetShot.hole_number && s.shot_number === targetShot.shot_number
        );
        if (idx !== -1) {
          updatedLocalShotsRecalc[idx] = { ...updatedLocalShotsRecalc[idx], sg_value: recalcSG };
        }
      }
    }

    setShots(updatedShots);
    setLocalShots(updatedLocalShotsRecalc);

    toast.success('OKパットを記録しました');

    // 最終ホールかどうか判定
    const isLastHole = currentHole === uniqueHoleNumbers[uniqueHoleNumbers.length - 1];

    if (isLastHole) {
      setShowCompleteModal(true);
    } else {
      // 次のホールへ移動
      setLie('Tee');
      const currentHoleIndex = uniqueHoleNumbers.indexOf(currentHole);
      if (currentHoleIndex !== -1 && currentHoleIndex < uniqueHoleNumbers.length - 1) {
        setCurrentHole(uniqueHoleNumbers[currentHoleIndex + 1]);
      }
    }
  };

  const handleHoleOut = async () => {
    // フォームに入力がある場合、ショットを記録してから次のホールへ
    if (!isEditMode && distanceString && club) {
      const distance = Math.round(parseInt(distanceString) || 0);
      if (distance === 0) {
        setShowZeroYardModal(true);
        return;
      }
      await handleRecordShot();
    }

    // 次のホールへ移動、最終ホールなら登録確認モーダル表示
    if (!round) return;

    // 完了状態の場合は編集不可
    if (round.status === 'completed') {
      toast.error('完了したラウンドは編集できません。「完了を解除」ボタンをクリックしてください。');
      return;
    }

    if (isEditMode) {
      toast.error('編集モード中は使用できません');
      return;
    }

    const shouldConfirmGreenNonPutter = lie === 'Green' && club && club.toUpperCase() !== 'PT';
    if (!isEditMode && distanceString && club && shouldConfirmGreenNonPutter) {
      setPendingGreenClubAction('record-and-next');
      setShowGreenClubConfirmModal(true);
      return;
    }

    // 現在のホールが最終ホールかどうかを判定
    const isLastHole = currentHole === uniqueHoleNumbers[uniqueHoleNumbers.length - 1];

    if (isLastHole) {
      // 最終ホールの場合、登録確認モーダルを表示
      setShowCompleteModal(true);
    } else {
      // 最終ホールでない場合、次のホールへ移動
      setLie('Tee');
      const currentHoleIndex = uniqueHoleNumbers.indexOf(currentHole);
      if (currentHoleIndex !== -1 && currentHoleIndex < uniqueHoleNumbers.length - 1) {
        setCurrentHole(uniqueHoleNumbers[currentHoleIndex + 1]);
      }
      toast.success('次のホールへ移動しました');
    }
  };

  const handleConfirmGreenClubShot = async () => {
    const action = pendingGreenClubAction;
    setShowGreenClubConfirmModal(false);
    setPendingGreenClubAction(null);

    if (!action) return;

    if (action === 'record') {
      await handleRecordShot();
      return;
    }

    if (action === 'update') {
      await handleUpdateShot();
      return;
    }

    if (action === 'record-and-next') {
      await handleRecordShot();

      // 現在のホールが最終ホールかどうかを判定
      const isLastHole = currentHole === uniqueHoleNumbers[uniqueHoleNumbers.length - 1];

      if (isLastHole) {
        setShowCompleteModal(true);
      } else {
        setLie('Tee');
        const currentHoleIndex = uniqueHoleNumbers.indexOf(currentHole);
        if (currentHoleIndex !== -1 && currentHoleIndex < uniqueHoleNumbers.length - 1) {
          setCurrentHole(uniqueHoleNumbers[currentHoleIndex + 1]);
        }
        toast.success('次のホールへ移動しました');
      }
    }
  };

  const handleUpdateShot = async () => {
    if (!editingShot || !round) return;

    // 完了状態の場合は編集不可
    if (round.status === 'completed') {
      toast.error('完了したラウンドは編集できません。「完了を解除」ボタンをクリックしてください。');
      return;
    }

    // Convert full-width numbers to half-width, and uppercase to lowercase
    let convertedDistanceString = distanceString
      .replace(/[０-９]/g, (match) => String.fromCharCode(match.charCodeAt(0) - 0xFEE0))
      .toLowerCase();

    // Validate that the final result contains only lowercase digits
    if (!/^[0-9]+$/.test(convertedDistanceString.trim())) {
      toast.error('距離は数字のみで入力してください');
      return;
    }

    const distance = Math.round(parseInt(convertedDistanceString) || 0);

    // Ensure distanceString is not empty or invalid after conversion
    if (convertedDistanceString.trim() === '' || isNaN(parseInt(convertedDistanceString))) {
      toast.error('有効な距離を入力してください');
      return;
    }
    const holed = lie === 'Green' && distance === 0;

    // If editing a local shot (no ID), update in localShots
    if (!editingShot.id) {
      // Recalculate SG for ALL shots in this hole after the update
      const allShots = [...shots, ...localShots];
      const holeShots = allShots.filter(s => s.hole_number === editingShot.hole_number);

      // ボール位置データの構築
      let ballPositionData: Shot['ball_position'] = undefined;
      if (ballPositionMode === 'pin' && ballPositionAngle !== undefined) {
        ballPositionData = { isToPin: true, angle: ballPositionAngle };
      } else if (ballPositionMode === 'target') {
        // レイアップ（targetモード）の場合、未入力(undefined)なら0として扱う
        const offsetVal = ballPositionOffset ?? 0;
        // レイアップの場合はoffsetのみ保存
        ballPositionData = { isToPin: false, offset: offsetVal };
      }      // Update the shot being edited first
      const updatedShot: Shot = {
        ...editingShot,
        club,
        distance_remaining: distance,
        lie,
        penalty: penaltyCount > 0 ? `OB x${penaltyCount}` : '',
        ball_position: ballPositionData,
        holed,
        sg_value: 0, // Will be recalculated below
      };

      // Create updated arrays
      const updatedShots = [...shots];
      const updatedLocalShots = [...localShots];

      // Update the shot being edited in the appropriate array
      if (editingShot.id) {
        const shotIndex = updatedShots.findIndex(s => s.id === editingShot.id);
        if (shotIndex !== -1) {
          updatedShots[shotIndex] = updatedShot;
        }
      } else {
        const shotIndex = updatedLocalShots.findIndex(s =>
          s.hole_number === editingShot.hole_number && s.shot_number === editingShot.shot_number
        );
        if (shotIndex !== -1) {
          updatedLocalShots[shotIndex] = updatedShot;
        }
      }

      // Recalculate ALL shots in this hole
      const updatedHoleShots = [...holeShots];
      const editingShotIndex = updatedHoleShots.findIndex(s =>
        s.hole_number === editingShot.hole_number && s.shot_number === editingShot.shot_number
      );
      if (editingShotIndex !== -1) {
        updatedHoleShots[editingShotIndex] = updatedShot;
      }

      // Recalculate SG for ALL shots in this hole (including the edited one)
      const allShotsInHole = [...shots, ...localShots].filter(s => s.hole_number === editingShot.hole_number);
      const holeShotsForRecalc = allShotsInHole.map(shot => {
        // If this is the shot we're editing, use the updated version
        if (shot.hole_number === updatedShot.hole_number && shot.shot_number === updatedShot.shot_number) {
          return updatedShot;
        }
        return shot;
      }).sort((a, b) => a.shot_number - b.shot_number);

      for (let i = 0; i < holeShotsForRecalc.length; i++) {
        const shot = holeShotsForRecalc[i];
        const nextShot = i + 1 < holeShotsForRecalc.length ? holeShotsForRecalc[i + 1] : null;

        let shotSG = 0;

        if (i === 0) {
          // First shot - use shot's distance_remaining as starting distance
          const startDist = shot.distance_remaining || 0;
          const endDist = nextShot ? (nextShot.distance_remaining || 0) : 0;
          const endLie = nextShot ? nextShot.lie : 'green';
          const shotPenaltyCount = shot.penalty ? parseInt(shot.penalty.match(/x(\d+)/)?.[1] || '0') : 0;

          shotSG = calculateLocalSG(startDist, 'Tee', endDist, endLie, !nextShot || shot.holed || false, shotPenaltyCount);
        } else {
          // Not first shot - use current shot's distance_remaining as starting distance
          const startDist = shot.distance_remaining || 0;
          const endDist = nextShot ? (nextShot.distance_remaining || 0) : 0;
          const endLie = nextShot ? nextShot.lie : 'green';
          const shotPenaltyCount = shot.penalty ? parseInt(shot.penalty.match(/x(\d+)/)?.[1] || '0') : 0;

          shotSG = calculateLocalSG(startDist, shot.lie, endDist, endLie, !nextShot || shot.holed || false, shotPenaltyCount);
        }

        // Update the shot's SG value
        if (shot.id) {
          // Update in shots array if it's from DB
          const shotIndex = updatedShots.findIndex(s => s.id === shot.id);
          if (shotIndex !== -1) {
            updatedShots[shotIndex] = { ...updatedShots[shotIndex], sg_value: shotSG };
          }
        } else {
          // Update in localShots array
          const shotIndex = updatedLocalShots.findIndex(s =>
            s.hole_number === shot.hole_number && s.shot_number === shot.shot_number
          );
          if (shotIndex !== -1) {
            updatedLocalShots[shotIndex] = { ...updatedLocalShots[shotIndex], sg_value: shotSG };
          }
        }
      }

      // Update state with recalculated shots
      setShots(updatedShots);
      setLocalShots(updatedLocalShots);
      toast.success('ローカルショットを更新しました');
      handleCancelEdit(updatedShots, updatedLocalShots);
      return;
    }

    // If editing a DB shot, treat it as local for now
    // (will be saved when user clicks "一時保存" or "登録")
    if (editingShot.id) {
      // Move from shots to localShots for editing
      const shotToMove = shots.find(s => s.id === editingShot.id);
      if (shotToMove) {
        // Remove from shots array
        const updatedShots = shots.filter(s => s.id !== editingShot.id);

        // ボール位置データの構築
        let ballPositionData: Shot['ball_position'] = undefined;
        if (ballPositionMode === 'pin' && ballPositionAngle !== undefined) {
          ballPositionData = { isToPin: true, angle: ballPositionAngle };
        } else if (ballPositionMode === 'target') {
          // レイアップ（targetモード）の場合、未入力(undefined)なら0として扱う
          const offsetVal = ballPositionOffset ?? 0;
          // レイアップの場合はoffsetのみ保存
          ballPositionData = { isToPin: false, offset: offsetVal };
        }

        // Add to localShots with updated data
        // Remove id to mark as local shot (will be synced later)
        const { id: _, ...shotWithoutId } = shotToMove;
        const updatedShot: Shot = {
          ...shotWithoutId,
          club,
          distance_remaining: distance,
          lie,
          penalty: penaltyCount > 0 ? `OB x${penaltyCount}` : '',
          ball_position: ballPositionData,
          holed,
          sg_value: 0, // Will be recalculated
        };

        const newLocalShots = [...localShots, updatedShot];

        // Recalculate SG for all shots in this hole
        const allShotsForRecalc = [...updatedShots, ...newLocalShots];
        const holeShotsForRecalc = allShotsForRecalc.filter(s => s.hole_number === editingShot.hole_number).sort((a, b) => a.shot_number - b.shot_number);

        const finalUpdatedShots = [...updatedShots];
        const finalUpdatedLocalShots = [...newLocalShots];

        for (let i = 0; i < holeShotsForRecalc.length; i++) {
          const shot = holeShotsForRecalc[i];
          const nextShot = i + 1 < holeShotsForRecalc.length ? holeShotsForRecalc[i + 1] : null;

          let shotSG = 0;

          if (i === 0) {
            // First shot - use shot's distance_remaining as starting distance
            const startDist = shot.distance_remaining || 0;
            const endDist = nextShot ? (nextShot.distance_remaining || 0) : 0;
            const endLie = nextShot ? nextShot.lie : 'green';
            const shotPenaltyCount = shot.penalty ? parseInt(shot.penalty.match(/x(\d+)/)?.[1] || '0') : 0;

            shotSG = calculateLocalSG(startDist, 'Tee', endDist, endLie, !nextShot, shotPenaltyCount);
          } else {
            // Not first shot - use current shot's distance_remaining as starting distance
            const startDist = shot.distance_remaining || 0;
            const endDist = nextShot ? (nextShot.distance_remaining || 0) : 0;
            const endLie = nextShot ? nextShot.lie : 'green';
            const shotPenaltyCount = shot.penalty ? parseInt(shot.penalty.match(/x(\d+)/)?.[1] || '0') : 0;

            shotSG = calculateLocalSG(startDist, shot.lie, endDist, endLie, !nextShot, shotPenaltyCount);
          }

          // Update the shot's SG value in localShots (since edited shots are moved to localShots)
          const shotIndex = finalUpdatedLocalShots.findIndex(s =>
            s.hole_number === shot.hole_number && s.shot_number === shot.shot_number
          );
          if (shotIndex !== -1) {
            finalUpdatedLocalShots[shotIndex] = { ...finalUpdatedLocalShots[shotIndex], sg_value: shotSG };
          } else if (shot.id) {
            // If shot still has id, it's a DB shot that wasn't edited
            const dbShotIndex = finalUpdatedShots.findIndex(s => s.id === shot.id);
            if (dbShotIndex !== -1) {
              finalUpdatedShots[dbShotIndex] = { ...finalUpdatedShots[dbShotIndex], sg_value: shotSG };
            }
          }
        }

        // Update state with recalculated shots
        setShots(finalUpdatedShots);
        setLocalShots(finalUpdatedLocalShots);
        toast.success('ショットをローカルで更新しました（一時保存または登録で保存されます）');
        handleCancelEdit(finalUpdatedShots, finalUpdatedLocalShots);
        return;
      }
    }
  };

  const handleEditShot = (shot: Shot) => {
    setEditingShot(shot);
    setIsEditMode(true);
    setClub(shot.club);
    setDistanceString(shot.distance_remaining?.toString() || '0');
    setLie(shot.lie);
    setPenaltyCount(shot.penalty ? parseInt(shot.penalty.match(/x(\d+)/)?.[1] || '0') : 0);

    // ボール位置情報の復元
    if (shot.ball_position) {
      if (shot.ball_position.isToPin) {
        setBallPositionMode('pin');
        setBallPositionAngle(shot.ball_position.angle);
        setBallPositionOffset(undefined);
      } else {
        setBallPositionMode('target');
        // offsetを使用
        setBallPositionOffset(shot.ball_position.offset);
        setBallPositionAngle(undefined);
      }
    } else {
      // ボール位置情報がない場合はリセット
      setBallPositionAngle(undefined);
      setBallPositionOffset(undefined);

      // モードは現在のホール設定に基づいて自動設定されるが、
      // ここで明示的に設定しないと前の状態が残る可能性があるため、
      // ショット番号に基づいて適切なモードを設定する
      const currentHoleData = holes.find(h => h.hole_number === shot.hole_number);
      if (currentHoleData?.par) {
        const shouldUseTargetMode = shot.shot_number <= (currentHoleData.par - 3);
        setBallPositionMode(shouldUseTargetMode ? 'target' : 'pin');
      }
    }
  };

  const handleDeleteShot = async (shot: Shot) => {
    if (!round) return;

    // 完了状態の場合は編集不可
    if (round.status === 'completed') {
      toast.error('完了したラウンドは編集できません。「完了を解除」ボタンをクリックしてください。');
      return;
    }

    // 削除対象のショットを特定してstateから削除
    let updatedShots = [...shots];
    let updatedLocalShots = [...localShots];

    if (!shot.id) {
      // Local shot - remove from localShots
      updatedLocalShots = localShots.filter(s =>
        !(s.hole_number === shot.hole_number && s.shot_number === shot.shot_number)
      );
    } else {
      // DB shot - remove from shots
      updatedShots = shots.filter(s => s.id !== shot.id);
    }

    // 削除後の全ショットを取得
    let allShotsAfterDelete = [...updatedShots, ...updatedLocalShots];

    // 同じホールの残りのショットのshot_numberを繰り上げる
    const deletedHole = shot.hole_number;
    const deletedShotNumber = shot.shot_number;

    allShotsAfterDelete = allShotsAfterDelete.map(s => {
      if (s.hole_number === deletedHole && s.shot_number > deletedShotNumber) {
        return { ...s, shot_number: s.shot_number - 1 };
      }
      return s;
    });

    // 削除されたホールの全ショットを取得（shot_number順にソート）
    let holeShots = allShotsAfterDelete
      .filter(s => s.hole_number === deletedHole)
      .sort((a, b) => a.shot_number - b.shot_number);

    // そのホールの全ショットのSGを再計算
    if (holeShots.length > 0) {
      holeShots = holeShots.map((currentShot, i) => {
        const nextShot = i + 1 < holeShots.length ? holeShots[i + 1] : null;
        const isLastShot = !nextShot; // 最終ショットかどうか

        let shotSG = 0;

        if (i === 0) {
          // First shot - use shot's distance_remaining as starting distance
          const startDist = currentShot.distance_remaining || 0;
          const endDist = nextShot ? (nextShot.distance_remaining || 0) : 0;
          const endLie = nextShot ? nextShot.lie : 'green';
          const shotPenaltyCount = currentShot.penalty ? parseInt(currentShot.penalty.match(/x(\d+)/)?.[1] || '0') : 0;

          shotSG = calculateLocalSG(startDist, 'Tee', endDist, endLie, isLastShot, shotPenaltyCount);
        } else {
          // Not first shot - use current shot's distance_remaining as starting distance
          const startDist = currentShot.distance_remaining || 0;
          const endDist = nextShot ? (nextShot.distance_remaining || 0) : 0;
          const endLie = nextShot ? nextShot.lie : 'green';
          const shotPenaltyCount = currentShot.penalty ? parseInt(currentShot.penalty.match(/x(\d+)/)?.[1] || '0') : 0;

          shotSG = calculateLocalSG(startDist, currentShot.lie, endDist, endLie, isLastShot, shotPenaltyCount);
        }

        // Return new object with updated SG value and holed flag
        return { ...currentShot, sg_value: shotSG, holed: isLastShot };
      });

      // 他のホールのショットを取得
      const otherHoleShots = allShotsAfterDelete.filter(s => s.hole_number !== deletedHole);

      // 全ショットを結合（SG再計算済みのholeShots + 他のホールのショット）
      allShotsAfterDelete = [...holeShots, ...otherHoleShots];

      // DB/ローカルに分類
      updatedShots = allShotsAfterDelete.filter(s => s.id);
      updatedLocalShots = allShotsAfterDelete.filter(s => !s.id);
    } else {
      // ホールにショットが残っていない場合
      updatedShots = allShotsAfterDelete.filter(s => s.id);
      updatedLocalShots = allShotsAfterDelete.filter(s => !s.id);
    }

    // DB由来のショットが変更された場合、バッチでサーバーに保存
    const dbShotsToUpdate = updatedShots.filter(s => s.hole_number === deletedHole);
    if (dbShotsToUpdate.length > 0) {
      try {
        // そのホールの全DB由来ショット（shot_number、SGが再計算済み）をバッチ保存
        await apiClient.post(`/rounds/${roundId}/shots/batch`, {
          shots: dbShotsToUpdate
        });
      } catch (err: any) {
        console.error('Failed to update shots on server:', err);
        toast.error('サーバーへの保存に失敗しましたが、ローカルには反映されています');
      }
    }

    // Stateを更新
    setShots(updatedShots);
    setLocalShots(updatedLocalShots);

    // localStorageを更新（shot_number繰り上げ済み、SG再計算済み）
    const dataToStore = {
      shots: allShotsAfterDelete.map((shot: Shot) => ({ ...shot, round_id: undefined })),
      timestamp: Date.now()
    };
    localStorage.setItem(`shots_${roundId}`, JSON.stringify(dataToStore));

    toast.success('ショットを削除しました');

    if (isEditMode && ((editingShot?.id && editingShot?.id === shot.id) ||
      (!editingShot?.id && editingShot?.hole_number === shot.hole_number && editingShot?.shot_number === shot.shot_number))) {
      handleCancelEdit(updatedShots, updatedLocalShots);
    }
  };

  const handleCancelEdit = (updatedShotsList?: Shot[], updatedLocalShotsList?: Shot[]) => {
    setIsEditMode(false);
    setEditingShot(null);
    setClub('');
    setDistanceString('');
    setPenaltyCount(0);
    setBallPositionMode('pin');
    setBallPositionAngle(undefined);
    setBallPositionOffset(undefined);

    // 現在のホールのショット数に応じてライを設定
    // 引数が渡された場合は更新後の値を使用（state更新前に呼ばれた場合用）
    const allShots = [...(updatedShotsList ?? shots), ...(updatedLocalShotsList ?? localShots)];
    const currentHoleShots = allShots
      .filter(s => s.hole_number === currentHole)
      .sort((a, b) => a.shot_number - b.shot_number);

    const currentHoleData = holes.find(h => h.hole_number === currentHole);

    if (currentHoleShots.length === 0) {
      setLie('Tee');
      // ティーショットの距離を自動設定
      if (currentHoleData?.yardage) {
        setDistanceString(currentHoleData.yardage.toString());
      }
      // par4またはpar5の場合、DWを自動選択
      if (currentHoleData && (currentHoleData.par === 4 || currentHoleData.par === 5)) {
        setClub('DW');
      }
    } else {
      const lastShot = currentHoleShots[currentHoleShots.length - 1];
      if (lastShot.holed) {
        // ホールアウト済み
        setLie('Green');
        setClub('PT');
      } else if (normalizeLie(lastShot.lie) === 'tee') {
        // ティーショットの次はフェアウェイ（Par3ならグリーン）
        if (currentHoleData?.par === 3) {
          setLie('Green');
          setClub('PT');
        } else {
          setLie('Fairway');
        }
      } else if (lastShot.distance_remaining && lastShot.distance_remaining <= 30) {
        setLie('Green');
        setClub('PT');
      } else {
        setLie(lastShot.lie);
      }
    }
  };

  const handlePrioritizeLocal = async () => {
    if (!conflictData) return;

    const { dbShots, localShots } = conflictData;

    // Merge local and DB shots, prioritizing local for conflicts
    const mergedShots = [...dbShots];
    localShots.forEach(localShot => {
      const existingIndex = mergedShots.findIndex(dbShot =>
        dbShot.hole_number === localShot.hole_number &&
        dbShot.shot_number === localShot.shot_number
      );
      if (existingIndex !== -1) {
        mergedShots[existingIndex] = localShot;
      } else {
        mergedShots.push(localShot);
      }
    });

    // 統合後のローカルショット（IDがないもの）を取得
    const unsavedShots = mergedShots.filter(s => !s.id);

    // モーダルを閉じる
    setShowConflictModal(false);
    setConflictData(null);

    // 未保存ショットがあればDBに保存
    if (unsavedShots.length > 0) {
      const loadingToast = toast.loading(`統合した${unsavedShots.length}件のショットをクラウドへ保存中...`);
      setSyncInProgress(true);

      try {
        const response = await apiClient.post(`/rounds/${roundId}/shots/batch`, {
          shots: unsavedShots
        });

        const savedShots = response.data.shots || [];

        // 既存のDB由来ショット + 新規保存されたショット
        const dbShotsOnly = mergedShots.filter(s => s.id);
        const updatedAllShots = [...dbShotsOnly, ...savedShots];

        // localStorageを更新
        localStorage.setItem(`shots_${roundId}`, JSON.stringify({
          shots: updatedAllShots.map((shot: Shot) => ({ ...shot, round_id: undefined })),
          timestamp: Date.now()
        }));

        // Stateも更新
        setShots(updatedAllShots);
        setLocalShots([]);
        persistLastSyncedAt();

        toast.dismiss(loadingToast);
        toast.success(`ローカルショットを優先して統合し、${savedShots.length}件のショットを保存しました`);
      } catch (err: any) {
        toast.dismiss(loadingToast);
        // エラーが発生しても統合結果はstateに反映
        setShots(mergedShots);
        setLocalShots([]);
        toast.error(err.response?.data?.detail || '統合後の保存に失敗しました。後で一時保存してください。');
      } finally {
        setSyncInProgress(false);
      }
    } else {
      // 全て保存済みの場合
      setShots(mergedShots);
      setLocalShots([]);
      persistLastSyncedAt();
      toast.success('ローカルショットを優先して統合しました（全て保存済み）');
    }
  };

  const handlePrioritizeCloud = async () => {
    if (!conflictData) return;

    const { dbShots, localShots } = conflictData;

    // Merge local and DB shots, prioritizing cloud (DB) for conflicts
    const mergedShots = [...dbShots];
    localShots.forEach(localShot => {
      const existingIndex = mergedShots.findIndex(dbShot =>
        dbShot.hole_number === localShot.hole_number &&
        dbShot.shot_number === localShot.shot_number
      );
      if (existingIndex === -1) {
        // Only add if no conflict (cloud shot doesn't exist)
        mergedShots.push(localShot);
      }
      // If conflict exists, keep the cloud shot (don't replace)
    });

    // 統合後のローカルショット（IDがないもの）を取得
    const unsavedShots = mergedShots.filter(s => !s.id);

    // モーダルを閉じる
    setShowConflictModal(false);
    setConflictData(null);

    // 未保存ショットがあればDBに保存
    if (unsavedShots.length > 0) {
      const loadingToast = toast.loading(`統合した${unsavedShots.length}件のショットをクラウドへ保存中...`);
      setSyncInProgress(true);

      try {
        const response = await apiClient.post(`/rounds/${roundId}/shots/batch`, {
          shots: unsavedShots
        });

        const savedShots = response.data.shots || [];

        // 既存のDB由来ショット + 新規保存されたショット
        const dbShotsOnly = mergedShots.filter(s => s.id);
        const updatedAllShots = [...dbShotsOnly, ...savedShots];

        // localStorageを更新
        localStorage.setItem(`shots_${roundId}`, JSON.stringify({
          shots: updatedAllShots.map((shot: Shot) => ({ ...shot, round_id: undefined })),
          timestamp: Date.now()
        }));

        // Stateも更新
        setShots(updatedAllShots);
        setLocalShots([]);
        persistLastSyncedAt();

        toast.dismiss(loadingToast);
        toast.success(`クラウドショットを優先して統合し、${savedShots.length}件のショットを保存しました`);
      } catch (err: any) {
        toast.dismiss(loadingToast);
        // エラーが発生しても統合結果はstateに反映
        setShots(mergedShots);
        setLocalShots([]);
        toast.error(err.response?.data?.detail || '統合後の保存に失敗しました。後で一時保存してください。');
      } finally {
        setSyncInProgress(false);
      }
    } else {
      // 全て保存済みの場合
      setShots(mergedShots);
      setLocalShots([]);
      persistLastSyncedAt();
      toast.success('クラウドショットを優先して統合しました（全て保存済み）');
    }
  };

  const handleDeleteConfirm = () => {
    if (!shotToDelete) return;

    // Call the actual delete function
    handleDeleteShot(shotToDelete);

    // Close modal
    setShowDeleteModal(false);
    setShotToDelete(null);
  };

  const handleDeleteCancel = () => {
    setShowDeleteModal(false);
    setShotToDelete(null);
  };

  // 一時保存（統計用の集計ドキュメントには保存しない）
  const saveDraft = async () => {
    try {
      // localStorageから直接読み込み（オフライン対応）
      const stored = localStorage.getItem(`shots_${roundId}`);
      if (!stored) {
        toast.error('localStorageにデータがありません');
        return;
      }

      const parsed = JSON.parse(stored);
      const allShots = (parsed.shots || []).map((shot: Shot) => ({ ...shot, round_id: roundId }));

      if (allShots.length === 0) {
        toast('保存するショットがありません');
        return;
      }

      const loadingToast = toast.loading(`${allShots.length}件のショットをクラウドへ保存中...`);
      setSyncInProgress(true);

      try {
        // localStorageの全ショットを無条件でバッチ保存
        const response = await apiClient.post(`/rounds/${roundId}/shots/batch`, {
          shots: allShots
        });

        // 保存成功後、返却されたショット（ID付き）でlocalStorageを更新
        const savedShots = response.data.shots || [];

        // localStorageを更新
        localStorage.setItem(`shots_${roundId}`, JSON.stringify({
          shots: savedShots.map((shot: Shot) => ({ ...shot, round_id: undefined })),
          timestamp: Date.now()
        }));

        // Stateも更新
        setShots(savedShots);
        setLocalShots([]);
        persistLastSyncedAt();

        toast.dismiss(loadingToast);
        toast.success(`${savedShots.length}件のショットを一時保存しました`);
      } catch (err: any) {
        toast.dismiss(loadingToast);
        throw err;
      } finally {
        setSyncInProgress(false);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.detail || '一時保存に失敗しました');
    }
  };

  // 登録（統計に反映する）
  const completeRound = async () => {

    let loadingToast: string | undefined;
    setSyncInProgress(true);

    try {
      // localStorageから直接読み込み（オフライン対応）
      const stored = localStorage.getItem(`shots_${roundId}`);
      let allLocalShots: Shot[] = [];

      if (stored) {
        const parsed = JSON.parse(stored);
        allLocalShots = (parsed.shots || []).map((shot: Shot) => ({ ...shot, round_id: roundId }));
      }

      // First, save all local shots to database in batch (including existing ones to ensure sync)
      if (allLocalShots.length > 0) {
        loadingToast = toast.loading(`${allLocalShots.length}件のショットを保存中...`);

        try {
          const response = await apiClient.post(`/rounds/${roundId}/shots/batch`, {
            shots: allLocalShots,
            mode: 'replace'
          });

          // 保存成功後、返却されたショット（ID付き）でlocalStorageを更新
          const savedShots = response.data.shots || [];

          if (stored) {
            // localStorageを更新（保存されたショットで完全に置き換え）
            localStorage.setItem(`shots_${roundId}`, JSON.stringify({
              shots: savedShots.map((shot: Shot) => ({ ...shot, round_id: undefined })),
              timestamp: Date.now()
            }));

            // Stateも更新
            setShots(savedShots);
            setLocalShots([]);
            persistLastSyncedAt();
          }

          toast.dismiss(loadingToast);
          loadingToast = undefined;
        } catch (err) {
          if (loadingToast) toast.dismiss(loadingToast);
          throw err;
        }
      }

      // Then complete the round
      const completeToast = toast.loading('ラウンドを完了しています...');
      try {
        console.log('[DEBUG] Calling complete API for round:', roundId); await apiClient.post(`/rounds/${roundId}/complete`);
        toast.dismiss(completeToast);
        toast.success('スコアを登録しました！');
        console.log('[DEBUG] Complete API call successful');
        // Update local round state to reflect completion
        setRound(prev => prev ? { ...prev, status: 'completed' } : null);

        navigate('/rounds');
      } catch (err) {
        toast.dismiss(completeToast);
        throw err;
      }
    } catch (err: any) {
      if (loadingToast) toast.dismiss(loadingToast);
      toast.error(err.response?.data?.detail || 'スコアの登録に失敗しました');
    } finally {
      setSyncInProgress(false);
    }
  };

  const handleUncompleteRound = async () => {
    try {
      await apiClient.patch(`/rounds/${roundId}`, { status: 'draft' });
      toast.success('完了を解除しました。編集可能な状態に戻りました。');
      // Reload round data to reflect the updated status
      await loadRound();
    } catch (err: any) {
      toast.error(err.response?.data?.detail || '完了の解除に失敗しました');
    }
  };

  const getCurrentHoleShots = () => {
    const allShots = [...shots, ...localShots];
    const holeShots = allShots.filter(s => s.hole_number === currentHole).sort((a, b) => a.shot_number - b.shot_number);
    console.log('getCurrentHoleShots:', { shots: shots.length, localShots: localShots.length, holeShots: holeShots.length });
    return holeShots;
  };

  const getCurrentHoleInfo = () => {
    return holes.find(h => h.hole_number === currentHole);
  };

  // 18ホールサマリー集計関数
  const getRoundSummary = () => {
    const allShots = [...shots, ...localShots];
    const summary = [];
    const maxHoles = round?.holes_played || 18;

    for (let holeNum = 1; holeNum <= maxHoles; holeNum++) {
      const holeData = holes.find(h => h.hole_number === holeNum);
      const holeShots = allShots.filter(s => s.hole_number === holeNum);

      // SG合計を計算
      const totalSG = holeShots.reduce((sum, shot) => {
        return sum + (typeof shot.sg_value === 'number' ? shot.sg_value : parseFloat(shot.sg_value) || 0);
      }, 0);

      // 実際のストローク数を計算（ショット数 + ペナルティストローク）
      const penaltyStrokes = holeShots.reduce((sum, shot) => {
        const penaltyCount = shot.penalty ? parseInt(shot.penalty.match(/x(\d+)/)?.[1] || '0') : 0;
        return sum + penaltyCount;
      }, 0);
      const actualStrokes = holeShots.length > 0 ? holeShots.length + penaltyStrokes : 0;

      // holeDataが存在しない、またはparが0の場合はデフォルト値を使用
      const par = holeData?.par || 4; // デフォルトpar 4（データがない場合）

      summary.push({
        hole: holeNum,
        par: par,
        strokes: actualStrokes,
        sg: totalSG,
        score: actualStrokes,
        fairwayHit: holeData?.fairway_hit,
        gir: holeData?.gir,
        isComplete: holeShots.length > 0
      });
    }

    return summary;
  };

  const unsyncedShotCount = localShots.length;

  const syncStatus = useMemo<SyncState>(() => {
    if (!isOnline) {
      return 'offline';
    }
    if (showConflictModal) {
      return 'conflict';
    }
    if (syncInProgress) {
      return 'syncing';
    }
    if (unsyncedShotCount > 0) {
      return 'unsynced';
    }
    return 'synced';
  }, [isOnline, showConflictModal, syncInProgress, unsyncedShotCount]);

  const syncIndicator = useMemo(() => {
    const formattedTimestamp = lastSyncedAt ? formatTimestampLabel(lastSyncedAt) : null;

    switch (syncStatus) {
      case 'syncing':
        return {
          status: syncStatus,
          icon: 'bi-cloud-arrow-up',
          label: '同期中',
          tooltip: 'クラウドへ保存中です'
        };
      case 'unsynced':
        return {
          status: syncStatus,
          icon: 'bi-exclamation-circle-fill',
          label: `未同期 · ${unsyncedShotCount}件`,
          tooltip: 'ローカルに保存されたショットがクラウドへ未保存です'
        };
      case 'offline':
        return {
          status: syncStatus,
          icon: 'bi-wifi-off',
          label: unsyncedShotCount > 0 ? `オフライン · 未同期${unsyncedShotCount}件` : 'オフライン',
          tooltip: '現在オフラインです。接続が回復するとクラウドと同期できます'
        };
      case 'conflict':
        return {
          status: syncStatus,
          icon: 'bi-exclamation-triangle-fill',
          label: '要確認',
          tooltip: 'クラウドとローカルのショットに差分があります。表示中のモーダルで解決してください'
        };
      default:
        return {
          status: syncStatus,
          icon: 'bi-cloud-check',
          label: '同期済み',
          tooltip: formattedTimestamp ? `最終同期: ${formattedTimestamp}` : 'クラウドと同期済みです'
        };
    }
  }, [lastSyncedAt, syncStatus, unsyncedShotCount]);

  const syncButtonState = useMemo(() => {
    switch (syncStatus) {
      case 'syncing':
        return {
          label: '同期中',
          icon: 'bi-arrow-repeat',
          disabled: true,
          spinning: true
        } as const;
      case 'unsynced':
        return {
          label: '同期',
          icon: 'bi-cloud-arrow-up',
          disabled: false,
          spinning: false
        } as const;
      case 'offline':
        return {
          label: 'OFF',
          icon: 'bi-wifi-off',
          disabled: false,
          spinning: false
        } as const;
      case 'conflict':
        return {
          label: '確認',
          icon: 'bi-exclamation-triangle-fill',
          disabled: false,
          spinning: false
        } as const;
      default:
        return {
          label: '同期済',
          icon: 'bi-cloud-check',
          disabled: true,
          spinning: false
        } as const;
    }
  }, [syncStatus, unsyncedShotCount]);

  const handleSyncButtonClick = () => {
    if (syncStatus === 'syncing' || syncStatus === 'synced') {
      return;
    }

    if (syncStatus === 'offline') {
      toast.error('オフラインのため同期できません。通信環境を確認してください。');
      return;
    }

    if (syncStatus === 'conflict') {
      setShowConflictModal(true);
      return;
    }

    if (unsyncedShotCount === 0) {
      toast.success('クラウドと同期済みです');
      return;
    }

    saveDraft();
  };

  const handleScorecardButtonClick = () => {
    navigate(`/rounds/${roundId}`);
  };

  if (loading || !user) {
    return (
      <div className="shots">
        <div className="loading-container">読み込み中...</div>
      </div>
    );
  }

  if (!round) {
    return (
      <div className="shots">
        <div className="error-container">ラウンドが見つかりません</div>
      </div>
    );
  }

  // holesデータが読み込まれるまで待つ
  if (holes.length === 0 && loading) {
    return (
      <div className="shots">
        <div className="loading-container">ホールデータを読み込み中...</div>
      </div>
    );
  }

  const holeShots = getCurrentHoleShots();
  const roundSummary = getRoundSummary();

  return (
    <div className="tracker-optimized">
      {/* Header */}
      <header className="tracker-header shots-header">
        <div className="header-actions">
          <div className={`action-group ${round.status === 'draft' ? 'draft' : 'completed'}`}>
            <button
              onClick={() => navigate(`/rounds/${roundId}/edit`)}
              className="btn-settings"
              title="ラウンド基本情報を編集"
            >
              <i className="bi bi-gear"></i>
              <span>設定</span>
            </button>
            <button
              type="button"
              onClick={handleScorecardButtonClick}
              className="btn-scorecard"
              title="スコアカード画面を開く"
              aria-label="スコアカード画面を開く"
            >
              <i className="bi bi-table"></i>
            </button>
            {round.status === 'draft' ? (
              <>
                <button
                  type="button"
                  onClick={handleSyncButtonClick}
                  className={`btn-sync sync-status-${syncStatus} ${syncButtonState.disabled ? 'is-disabled' : ''}`}
                  title={syncIndicator.tooltip}
                  disabled={syncButtonState.disabled}
                >
                  <i
                    className={`bi ${syncButtonState.icon} btn-sync__icon ${syncButtonState.spinning ? 'btn-sync__icon--spin' : ''}`}
                    aria-hidden="true"
                  ></i>
                  <span>{syncButtonState.label}</span>
                </button>
                <button
                  onClick={() => setShowCompleteModal(true)}
                  className={`btn-complete ${syncStatus === 'syncing' ? 'is-disabled' : ''}`}
                  disabled={syncStatus === 'syncing'}
                >
                  <i className="bi bi-clipboard-check" aria-hidden="true"></i>
                  <span>登録</span>
                </button>
              </>
            ) : (
              <button onClick={() => setShowUncompleteModal(true)} className="btn-uncomplete">
                完了を解除
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="main-content">
        {/* 18ホールサマリー表 */}
        <section className="round-summary-panel">
          <div className="summary-header">
            <h3>{round.round_name}</h3>
          </div>
          <div className="summary-table">
            {/* 前半 HOLE (1-9ホール) */}
            <div className="table-row front-hole">
              <div className="row-label">{round?.first_loop_name || '前半'}</div>
              {roundSummary.slice(0, 9).map(hole => {
                const allShots = [...shots, ...localShots];
                const holeShots = allShots.filter(s => s.hole_number === hole.hole);
                const isComplete = holeShots.length > 0;
                return (
                  <div
                    key={`front-hole-${hole.hole}`}
                    className={`table-cell hole-number ${hole.hole === currentHole ? 'active' : ''} ${isComplete ? 'complete' : ''}`}
                    onClick={() => setCurrentHole(hole.hole)}
                  >
                    {hole.hole}
                  </div>
                );
              })}
              <div className="row-total-spacer"></div>
            </div>

            {/* 前半PAR (1-9ホール) */}
            <div className="table-row front-par">
              <div className="row-label">PAR</div>
              {roundSummary.slice(0, 9).map(hole => (
                <div
                  key={`front-par-${hole.hole}`}
                  className={`table-cell par-value ${hole.hole === currentHole ? 'active' : ''}`}
                  onClick={() => setCurrentHole(hole.hole)}
                >
                  {hole.par}
                </div>
              ))}
              {/* 前半PAR合計 */}
              <div className="row-total">
                {(() => {
                  const frontHoles = roundSummary.slice(0, 9);
                  const totalPar = frontHoles.reduce((sum, h) => sum + h.par, 0);
                  return totalPar;
                })()}
              </div>
            </div>

            {/* 前半TO PAR (1-9ホール) */}
            <div className="table-row front-to-par">
              <div className="row-label">TO PAR</div>
              {roundSummary.slice(0, 9).map(hole => {
                const toPar = hole.strokes > 0 ? hole.strokes - hole.par : null;
                return (
                  <div
                    key={`front-to-par-${hole.hole}`}
                    className={`table-cell to-par-value ${toPar !== null && toPar > 0 ? 'over' : toPar !== null && toPar < 0 ? 'under' : toPar === 0 ? 'even' : 'not-played'} ${hole.hole === currentHole ? 'active' : ''} ${toPar !== null && toPar <= -1 ? 'red-text' : ''}`}
                    onClick={() => setCurrentHole(hole.hole)}
                  >
                    {toPar !== null ? getToParSymbol(toPar) : ''}
                  </div>
                );
              })}
              {/* 前半合計 */}
              <div className="row-total">
                {(() => {
                  const frontHoles = roundSummary.slice(0, 9);
                  const playedHoles = frontHoles.filter(h => h.strokes > 0);
                  const totalStrokes = playedHoles.reduce((sum, h) => sum + h.strokes, 0);
                  return playedHoles.length > 0 ? totalStrokes : '-';
                })()}
              </div>
            </div>

            {/* 後半 HOLE (10-18ホール) */}
            {roundSummary.length > 9 && (
              <>
                <div className="table-row back-hole">
                  <div className="row-label">{round?.second_loop_name || '後半'}</div>
                  {roundSummary.slice(9, 18).map(hole => {
                    const allShots = [...shots, ...localShots];
                    const holeShots = allShots.filter(s => s.hole_number === hole.hole);
                    const isComplete = holeShots.length > 0;
                    return (
                      <div
                        key={`back-hole-${hole.hole}`}
                        className={`table-cell hole-number ${hole.hole === currentHole ? 'active' : ''} ${isComplete ? 'complete' : ''}`}
                        onClick={() => setCurrentHole(hole.hole)}
                      >
                        {hole.hole}
                      </div>
                    );
                  })}
                  <div className="row-total-spacer"></div>
                </div>

                {/* 後半PAR (10-18ホール) */}
                <div className="table-row back-par">
                  <div className="row-label">PAR</div>
                  {roundSummary.slice(9, 18).map(hole => (
                    <div
                      key={`back-par-${hole.hole}`}
                      className={`table-cell par-value ${hole.hole === currentHole ? 'active' : ''}`}
                      onClick={() => setCurrentHole(hole.hole)}
                    >
                      {hole.par}
                    </div>
                  ))}
                  {/* 後半PAR合計 */}
                  <div className="row-total">
                    {(() => {
                      const backHoles = roundSummary.slice(9, 18);
                      const totalPar = backHoles.reduce((sum, h) => sum + h.par, 0);
                      return totalPar;
                    })()}
                  </div>
                </div>

                {/* 後半TO PAR (10-18ホール) */}
                <div className="table-row back-to-par">
                  <div className="row-label">TO PAR</div>
                  {roundSummary.slice(9, 18).map(hole => {
                    const toPar = hole.strokes > 0 ? hole.strokes - hole.par : null;
                    return (
                      <div
                        key={`back-to-par-${hole.hole}`}
                        className={`table-cell to-par-value ${toPar !== null && toPar > 0 ? 'over' : toPar !== null && toPar < 0 ? 'under' : toPar === 0 ? 'even' : 'not-played'} ${hole.hole === currentHole ? 'active' : ''} ${toPar !== null && toPar <= -1 ? 'red-text' : ''}`}
                        onClick={() => setCurrentHole(hole.hole)}
                      >
                        {toPar !== null ? getToParSymbol(toPar) : ''}
                      </div>
                    );
                  })}
                  {/* 後半合計 */}
                  <div className="row-total">
                    {(() => {
                      const backHoles = roundSummary.slice(9, 18);
                      const playedHoles = backHoles.filter(h => h.strokes > 0);
                      const totalStrokes = playedHoles.reduce((sum, h) => sum + h.strokes, 0);
                      return playedHoles.length > 0 ? totalStrokes : '-';
                    })()}
                  </div>
                </div>
              </>
            )}

          </div>
          {/* Current Hole Shot History (Compact) */}
          {holeShots.length > 0 && (
            <div className="shot-history-compact">
              {holeShots.map((shot) => {
                const sgValue = typeof shot.sg_value === 'number' ? shot.sg_value : parseFloat(shot.sg_value);
                const sgColorClass = Math.abs(sgValue) <= 0.24 ? 'black' : (sgValue > 0 ? 'positive' : sgValue < 0 ? 'negative' : 'neutral');

                return (
                  <div key={shot.id || `${shot.hole_number}-${shot.shot_number}`} className={`shot-item-compact ${isEditMode && editingShot?.id === shot.id ? 'editing' : ''}`}>
                    <span className="shot-badge">{shot.shot_number}</span>
                    <span className="shot-club">{shot.club}</span>
                    <span className="shot-distance">
                      {normalizeLie(shot.lie) === 'green'
                        ? `${Math.round(shot.distance_remaining || 0)}ft`
                        : `${Math.round(shot.distance_remaining || 0)}y`
                      }
                    </span>
                    <span className="shot-lie">{shot.lie}</span>
                    {shot.sg_value !== undefined && shot.sg_value !== null && (
                      <span className={`shot-sg ${sgColorClass}`}>
                        SG:{sgValue > 0 ? '+' : ''}{sgValue.toFixed(2)}
                      </span>
                    )}
                    {round?.status !== 'completed' && (
                      <div className="shot-actions-compact">
                        <button onClick={() => handleEditShot(shot)} className="btn-icon" title="編集">✎</button>
                        <button onClick={() => {
                          setShotToDelete(shot);
                          setShowDeleteModal(true);
                        }} className="btn-icon danger" title="削除">×</button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {/* Input Form */}
        <section className={`input-panel ${round?.status === 'completed' ? 'disabled' : ''}`}>
          {round?.status === 'completed' && (
            <div className="completed-overlay">
              <div className="completed-message">
                <p>このラウンドは既に完了しています</p>
                <p>編集するには上部の「完了を解除」ボタンをクリックしてください</p>
              </div>
            </div>
          )}

          {isEditMode && (
            <div className="edit-banner">
              <span>ホール{editingShot?.hole_number} {editingShot?.shot_number}打目 編集中</span>
              <button onClick={() => handleCancelEdit()} className="btn-cancel-edit">キャンセル</button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="shot-form-compact">
            {/* Lie Selection */}
            <fieldset className="form-section">
              <legend>現在のライ</legend>
              <div className="lie-grid-compact">
                {LIES.map(l => (
                  <label key={l.value} className={`lie-btn ${lie === l.value ? 'active' : ''}`}>
                    <input
                      type="radio"
                      name="lie"
                      value={l.value}
                      checked={lie === l.value}
                      onChange={() => setLie(l.value)}
                    />
                    <span className="lie-content">
                      <span className="lie-main">{l.label}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            {/* Club Selection */}
            <fieldset className="form-section">
              <legend>クラブ{club && `: ${club}`}</legend>
              <div className="club-grid-compact">
                {(userClubs.length > 0 ? userClubs : DEFAULT_CLUBS).map(c => (
                  <button
                    key={c}
                    type="button"
                    className={`club-btn ${club === c ? 'active' : ''}`}
                    onClick={() => setClub(c)}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </fieldset>

            {/* Distance Input */}
            <fieldset className="form-section">
              <legend>ホールまでの残り距離 ({lie === 'Green' ? 'ft' : 'yd'})</legend>
              <input
                type="number"
                className="distance-input"
                value={distanceString}
                onChange={(e) => {
                  const value = e.target.value;
                  const normalized = value
                    .replace(/[０-９]/g, (match) => String.fromCharCode(match.charCodeAt(0) - 0xFEE0))
                    .replace(/[^0-9]/g, '');
                  setDistanceString(normalized);
                }}
                onBlur={() => {
                  // Validate on blur as well (if not empty)
                  if (distanceString && !/^[0-9]+$/.test(distanceString.trim())) {
                    toast.error('距離は半角数字のみで入力してください');
                  }
                }}
                placeholder="距離を入力"
                min="0"
                max="750"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                autoFocus
              />
            </fieldset>

            {/* Ball Position Selector */}
            <fieldset className="form-section">
              <legend>ショット後のボール位置（ショット前のボール位置は真下）</legend>

              {/* Pin Mode: Circular Angle Selector */}
              {ballPositionMode === 'pin' && (
                <div className="pin-mode-layout">
                  <div className="angle-svg-container">
                    <div className="circular-angle-selector">
                      <svg
                        width="170"
                        height="136"
                        viewBox="15 10 170 180"
                        onClick={(e) => {
                          const svg = e.currentTarget;
                          const rect = svg.getBoundingClientRect();
                          const centerX = rect.left + rect.width / 2;
                          const centerY = rect.top + rect.height / 2;
                          const clickX = e.clientX - centerX;
                          const clickY = e.clientY - centerY;

                          // Calculate angle in degrees (0° is top, clockwise)
                          const angleRad = Math.atan2(clickY, clickX);
                          let angleDeg = (angleRad * 180 / Math.PI) + 90; // Convert to 0° at top

                          // Normalize to -180 to 180
                          if (angleDeg > 180) angleDeg -= 360;
                          if (angleDeg < -180) angleDeg += 360;

                          // Round to nearest 5 degrees for practical use
                          const roundedAngle = Math.round(angleDeg / 5) * 5;
                          setBallPositionAngle(roundedAngle);
                        }}
                        style={{ cursor: 'crosshair' }}
                      >
                        {/* Background circle */}
                        <circle cx="100" cy="100" r="80" fill="rgba(16, 185, 129, 0.1)" stroke="rgba(16, 185, 129, 0.6)" strokeWidth="2" />

                        {/* Angle lines (every 30 degrees) */}
                        {[0, 30, 60, 90, 120, 150, 180, -150, -120, -90, -60, -30].map((angle) => {
                          const rad = (angle - 90) * Math.PI / 180; // Rotate so 0° is top
                          const x1 = 100 + 70 * Math.cos(rad);
                          const y1 = 100 + 70 * Math.sin(rad);
                          const x2 = 100 + 80 * Math.cos(rad);
                          const y2 = 100 + 80 * Math.sin(rad);
                          return <line key={angle} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#999" strokeWidth="1" />;
                        })}

                        {/* Current angle indicator */}
                        {ballPositionAngle !== undefined && (
                          <>
                            <line
                              x1="100"
                              y1="100"
                              x2={100 + 75 * Math.cos((ballPositionAngle - 90) * Math.PI / 180)}
                              y2={100 + 75 * Math.sin((ballPositionAngle - 90) * Math.PI / 180)}
                              stroke="#3498db"
                              strokeWidth="3"
                            />
                            <circle
                              cx={100 + 75 * Math.cos((ballPositionAngle - 90) * Math.PI / 180)}
                              cy={100 + 75 * Math.sin((ballPositionAngle - 90) * Math.PI / 180)}
                              r="6"
                              fill="#3498db"
                            />
                          </>
                        )}

                        {/* Center point (hole) - moved to front */}
                        <circle cx="100" cy="100" r="5" fill="white" stroke="#333" strokeWidth="1" />
                        <text x="100" y="95" textAnchor="middle" fontSize="15" fill="black" stroke="white" strokeWidth="0.5">ホール</text>
                      </svg>
                    </div>
                  </div>

                  <div className="angle-info-panel">
                    <div className="current-angle-display">
                      <span className="offset-value">角度:{ballPositionAngle !== undefined ? `${ballPositionAngle}°` : ' -'}</span>
                    </div>
                    {/* Mode Toggle Button */}
                    <button
                      type="button"
                      className="mode-toggle-single-btn"
                      onClick={() => {
                        setBallPositionMode('target');
                        setBallPositionOffset(undefined); // 手動切り替え時はリセット
                      }}
                      style={{ width: '90%' }}>
                      レイアップに<br />切り替え
                    </button>
                  </div>
                </div>
              )}

              {/* Target Mode: Vertical Layout with Offset Selector */}
              {ballPositionMode === 'target' && (
                <div className="ball-position-target-mode-vertical">
                  <div className="offset-selector-vertical">
                    <div className="offset-display">
                      <span className="offset-value">
                        {ballPositionOffset === undefined
                          ? '- yd'
                          : ballPositionOffset === 0
                            ? '0yd'
                            : Math.abs(ballPositionOffset) + 'yd' + (ballPositionOffset > 0 ? '右' : '左')
                        }
                      </span>
                    </div>
                    <div className="offset-slider-container">
                      <div className="offset-slider-wrapper">
                        <input
                          type="range"
                          min="-50"
                          max="50"
                          step="1"
                          value={ballPositionOffset ?? 0}
                          onChange={(e) => setBallPositionOffset(parseInt(e.target.value))}
                          className="offset-slider-vertical"
                        />
                        <div className="offset-scale">
                          <span className="scale-left-50">左50</span>
                          <span className="scale-left-25">左25</span>
                          <span className="scale-center">0</span>
                          <span className="scale-right-25">右25</span>
                          <span className="scale-right-50">右50</span>
                        </div>
                      </div>
                    </div>
                    {/* Mode Toggle Button */}
                    <button
                      type="button"
                      className="mode-toggle-single-btn pin-mode-toggle-btn"
                      onClick={() => {
                        setBallPositionMode('pin');
                        setBallPositionAngle(undefined); // 手動切り替え時はリセット
                      }}
                    >
                      ピンに対するショットへ切り替え
                    </button>
                  </div>
                </div>
              )}
            </fieldset>

            {/* Submit Button and Penalty Selection */}
            <div className="button-row">
              <button
                type="button"
                className={`primary-btn-red ${penaltyCount > 0 ? 'active' : ''}`}
                onClick={() => setPenaltyCount(penaltyCount > 0 ? 0 : 1)}
              >
                ペナルティ{penaltyCount > 0 ? ' ON' : ''}
              </button>

              <button
                type="button"
                className="btn-submit primary-btn"
                onClick={(e) => handleSubmit(e as any)}
              >
                {isEditMode ? 'ショット更新' : 'ショット記録'}
              </button>
            </div>

            {/* SG Benchmarks */}
            {sgInfo && (
              <div className="sg-bench">
                <div className="sg-card">
                  <div className="sg-title">自分の平均SG</div>
                  <div className={`sg-value ${sgInfo.my_avg_sg !== null && sgInfo.my_avg_sg < 0 ? 'neg' : sgInfo.my_avg_sg !== null && sgInfo.my_avg_sg > 0 ? 'pos' : 'neutral'}`}>
                    {sgInfo.my_avg_sg === null ? 'データなし' : `${sgInfo.my_avg_sg > 0 ? '+' : ''}${sgInfo.my_avg_sg.toFixed(2)}`}
                    {sgInfo.my_samples > 0 && <span className="samples-count"> ({sgInfo.my_samples})</span>}
                  </div>
                </div>
                <div className="sg-card">
                  <div className="sg-title">PGA期待打数</div>
                  <div className="sg-value neutral">{sgInfo.pga_expected_strokes.toFixed(2)}</div>
                </div>
              </div>
            )}


            {/* OK Putt Button and Hole Out Button */}
            {!isEditMode && (
              <div className="button-row">
                <button
                  type="button"
                  className="btn-ok-putt primary-btn-blue"
                  onClick={handleOKPutt}
                >
                  OKパット
                </button>
                <button
                  type="button"
                  className="btn-hole-out primary-btn"
                  onClick={handleHoleOut}
                >
                  {distanceString && club ? '記録して次へ' : '次のホールへ'}
                </button>
              </div>
            )}
          </form>
        </section>
      </div>

      {/* セッション切れ時のモーダル */}
      {showSessionModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3>未保存のショットがあります</h3>
            <p>{localShots.length}件のショットが保存されていません。どうしますか？</p>
            <div className="modal-actions">
              <button
                className="btn-draft"
                onClick={() => {
                  saveDraft();
                  setShowSessionModal(false);
                }}
              >
                保存
              </button>
              <button
                className="btn-complete"
                onClick={() => {
                  completeRound();
                  setShowSessionModal(false);
                }}
              >
                登録
              </button>
              <button
                className="btn-back"
                onClick={() => setShowSessionModal(false)}
              >
                キャンセル
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 競合確認モーダル */}
      {showConflictModal && conflictData && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3>ショットデータの競合</h3>
            <p>
              クラウドとローカルのデータが競合しています。<br />
              どちらのデータを優先しますか？
            </p>
            <div style={{ margin: '1rem 0', padding: '1rem', backgroundColor: '#f9fafb', borderRadius: '0.5rem' }}>
              <div style={{ marginBottom: '0.5rem' }}>
                <strong>クラウドデータ:</strong> {conflictData.dbShots.length}件のショット
                {conflictData.dbTimestamp && (
                  <span style={{ fontSize: '0.875rem', color: '#6b7280', marginLeft: '0.5rem' }}>
                    (最終保存: {formatTimestampLabel(conflictData.dbTimestamp)})
                  </span>
                )}
              </div>
              <div>
                <strong>ローカルデータ:</strong> {conflictData.localShots.length}件のショット
                {conflictData.localTimestamp && (
                  <span style={{ fontSize: '0.875rem', color: '#6b7280', marginLeft: '0.5rem' }}>
                    (最終保存: {formatTimestampLabel(conflictData.localTimestamp)})
                  </span>
                )}
              </div>
            </div>
            <div className="modal-actions">
              <button
                className="btn-complete"
                onClick={handlePrioritizeLocal}
              >
                ローカルを使用
              </button>
              <button
                className="btn-draft"
                onClick={handlePrioritizeCloud}
              >
                クラウドを使用
              </button>
              <button
                className="btn-back"
                onClick={() => {
                  setShowConflictModal(false);
                  setConflictData(null);
                }}
              >
                キャンセル
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 削除確認モーダル */}
      {showDeleteModal && shotToDelete && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3>ショットを削除</h3>
            <p>
              ホール<strong>{shotToDelete.hole_number}</strong>の<strong>{shotToDelete.shot_number}打目</strong>を削除しますか？
            </p>
            <p style={{ fontSize: '0.875rem', color: '#6b7280', margin: '0.5rem 0' }}>
              {shotToDelete.club} - {normalizeLie(shotToDelete.lie) === 'green'
                ? `${Math.round(shotToDelete.distance_remaining || 0)}ft`
                : `${Math.round(shotToDelete.distance_remaining || 0)}y`
              } - {shotToDelete.lie}
            </p>
            <div className="modal-actions">
              <button
                className="btn-delete"
                onClick={handleDeleteConfirm}
              >
                削除
              </button>
              <button
                className="btn-back"
                onClick={handleDeleteCancel}
              >
                キャンセル
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 完了を解除するモーダル */}
      {showUncompleteModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3>完了を解除しますか？</h3>
            <p>統計から除外され、編集可能な状態に戻ります。</p>
            <div className="modal-actions">
              <button
                className="btn-secondary"
                onClick={() => setShowUncompleteModal(false)}
              >
                キャンセル
              </button>
              <button
                className="btn-primary"
                onClick={async () => {
                  setShowUncompleteModal(false);
                  await handleUncompleteRound();
                }}
              >
                完了を解除
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Green上でPT以外のクラブを保存する確認モーダル */}
      {showGreenClubConfirmModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3>確認</h3>
            <p>本当にGreen上からパター以外のクラブで打ちましたか？</p>
            <div className="modal-actions">
              <button
                className="btn-secondary"
                onClick={() => {
                  setShowGreenClubConfirmModal(false);
                  setPendingGreenClubAction(null);
                }}
              >
                キャンセル
              </button>
              <button
                className="btn-primary"
                onClick={handleConfirmGreenClubShot}
              >
                はい、保存する
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 0yd 入力防止モーダル */}
      {showZeroYardModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3>確認</h3>
            <p>0ydのショットを入力することはありません。</p>
            <div className="modal-actions">
              <button
                className="btn-primary"
                onClick={() => setShowZeroYardModal(false)}
              >
                了解
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 登録確認モーダル */}
      {showCompleteModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3>スコアを登録しますか？</h3>
            <p>登録後は統計に反映されます。</p>
            <div className="modal-actions">
              <button
                className="btn-secondary"
                onClick={() => setShowCompleteModal(false)}
              >
                キャンセル
              </button>
              <button
                className={`btn-primary ${syncStatus === 'syncing' ? 'is-disabled' : ''}`}
                disabled={syncStatus === 'syncing'}
                onClick={async () => {
                  if (syncStatus === 'syncing') return;
                  await completeRound();
                  setShowCompleteModal(false);
                }}
              >
                {syncStatus === 'syncing' ? '処理中...' : '登録'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Shots;

