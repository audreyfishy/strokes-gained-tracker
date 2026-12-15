import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import {
  XAxis, YAxis, CartesianGrid, ResponsiveContainer,
  BarChart, Bar, Cell
} from 'recharts';
import apiClient from '../lib/apiClient';
import { useAuth } from '../contexts/AuthContext';
import ShareToGroupModal from '../components/ShareToGroupModal';
import { normalizeLie } from '../utils/golfUtils';
import './RoundDetail.css';
import useMediaQuery from '../hooks/useMediaQuery';
import { QRCodeSVG } from 'qrcode.react';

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
  holed?: boolean;
  ball_position?: {
    isToPin: boolean;
    angle?: number;
    offset?: number;
  };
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
  user_name?: string;
  status: string;
  first_loop_name?: string;
  second_loop_name?: string;
  visibility?: 'public' | 'unlisted' | 'private';
  sg_total?: number;
  sg_off_tee?: number;
  sg_approach?: number;
  sg_around_green?: number;
  sg_putting?: number;
}

// グリーン上距離別SG用のレンジ
interface PuttDistanceRange {
  label: string;
  minFt: number;
  maxFt: number;
  totalSG: number;
  count: number;
  shots: Shot[];
}

const createPuttDistanceRanges = (): PuttDistanceRange[] => {
  return [
    { label: '0-3ft', minFt: 0, maxFt: 3, totalSG: 0, count: 0, shots: [] },
    { label: '4-6ft', minFt: 4, maxFt: 6, totalSG: 0, count: 0, shots: [] },
    { label: '7-10ft', minFt: 7, maxFt: 10, totalSG: 0, count: 0, shots: [] },
    { label: '11-15ft', minFt: 11, maxFt: 15, totalSG: 0, count: 0, shots: [] },
    { label: '16-20ft', minFt: 16, maxFt: 20, totalSG: 0, count: 0, shots: [] },
    { label: '21-25ft', minFt: 21, maxFt: 25, totalSG: 0, count: 0, shots: [] },
    { label: '26-30ft', minFt: 26, maxFt: 30, totalSG: 0, count: 0, shots: [] },
    { label: '31-40ft', minFt: 31, maxFt: 40, totalSG: 0, count: 0, shots: [] },
    { label: '41-50ft', minFt: 41, maxFt: 50, totalSG: 0, count: 0, shots: [] },
    { label: '51ft+', minFt: 51, maxFt: 999, totalSG: 0, count: 0, shots: [] },
  ];
};

const SG_ROW_HEIGHT_DEFAULT = 20;
const SG_ROW_HEIGHT_COMPACT = 16;
const SG_CHART_TOP_DEFAULT = 12;
const SG_CHART_TOP_COMPACT = 8;
const SG_CHART_BOTTOM_PADDING_DEFAULT = 12;
const SG_CHART_BOTTOM_PADDING_COMPACT = 8;

// TO PAR記号定義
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

const RoundDetail: React.FC = () => {
  const { roundId } = useParams<{ roundId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();

  // 戻り先の情報をクエリパラメータから取得
  const fromPage = searchParams.get('from');
  const fromGroupId = searchParams.get('groupId');
  const fromUserId = searchParams.get('userId');
  const fromHistoryType = searchParams.get('type');
  const fromPeriod = searchParams.get('period');

  // 戻るボタンのハンドラー
  const handleBack = () => {
    if (fromPage === 'member-profile' && fromGroupId && fromUserId) {
      // メンバープロフィールページから来た場合はメンバープロフィールに戻る
      navigate(`/groups/${fromGroupId}/members/${fromUserId}`);
    } else if (fromPage === 'group-member-history' && fromGroupId && fromUserId) {
      // メンバー履歴ページから来た場合は履歴ページに戻る
      const params = new URLSearchParams();
      if (fromHistoryType) params.set('type', fromHistoryType);
      if (fromPeriod) params.set('period', fromPeriod);
      navigate(`/groups/${fromGroupId}/members/${fromUserId}/history?${params.toString()}`);
    } else if (fromPage === 'group-rounds' && fromGroupId) {
      // グループラウンド検索ページから来た場合
      navigate(`/groups/${fromGroupId}/rounds`);
    } else {
      // デフォルトはブラウザの履歴を戻る（なければラウンド一覧へ）
      if (window.history.length > 1) {
        navigate(-1);
      } else {
        navigate('/rounds');
      }
    }
  };

  const [round, setRound] = useState<Round | null>(null);
  const [holes, setHoles] = useState<RoundHole[]>([]);
  const [shots, setShots] = useState<Shot[]>([]);
  const [currentHole, setCurrentHole] = useState(1);
  const [loading, setLoading] = useState(true);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showQRCardModal, setShowQRCardModal] = useState(false); // New Instagram-style modal
  const [shareMode, setShareMode] = useState<'select' | 'url' | 'group'>('select');
  const [showVisibilityWarning, setShowVisibilityWarning] = useState(false);
  const [selectedPinShot, setSelectedPinShot] = useState<any>(null);
  const [selectedLayupShot, setSelectedLayupShot] = useState<any>(null);
  const [selectedRange, setSelectedRange] = useState<any>(null);
  const [generatedShareUrl, setGeneratedShareUrl] = useState<string>('');
  const [showGroupShareModal, setShowGroupShareModal] = useState(false);
  const [isUpdatingVisibility, setIsUpdatingVisibility] = useState(false);
  const isCompactViewport = useMediaQuery('(max-width: 420px)');


  // 自分のラウンドかどうか
  const isOwner = round?.user_id === user?.id;

  // モーダル表示時に背景のスクロールを禁止
  useEffect(() => {
    const isAnyModalOpen = showShareModal || showVisibilityWarning || showGroupShareModal;
    if (isAnyModalOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [showShareModal, showVisibilityWarning, showGroupShareModal]);

  // ユニークなホール番号（昇順）をメモ化
  const uniqueHoleNumbers = useMemo(() => {
    const nums = Array.from(new Set(holes.map(h => h.hole_number)));
    nums.sort((a, b) => a - b);
    return nums;
  }, [holes]);

  useEffect(() => {
    if (roundId && user) {
      loadRound();
      loadHoles();
      loadShots();
    }
  }, [roundId, user]);

  // ホール配列に応じて現在ホールを補正
  useEffect(() => {
    if (uniqueHoleNumbers.length > 0 && !uniqueHoleNumbers.includes(currentHole)) {
      setCurrentHole(uniqueHoleNumbers[0]);
    }
  }, [uniqueHoleNumbers, currentHole]);

  const loadRound = async () => {
    try {
      setLoading(true);
      const response = await apiClient.get(`/rounds/${roundId}`);
      console.log('loadRound response:', response.data);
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
      // APIは green_in_regulation を返すが、フロントエンドは gir を使う
      const holesWithGir = (response.data || []).map((hole: any) => ({
        ...hole,
        gir: hole.green_in_regulation ?? hole.gir ?? null
      }));
      setHoles(holesWithGir);
    } catch (err: any) {
      console.error('Failed to load holes:', err);
    }
  };

  const loadShots = async () => {
    try {
      const response = await apiClient.get(`/rounds/${roundId}/shots`);
      setShots(response.data || []);
    } catch (err: any) {
      console.error('Failed to load shots:', err);
      toast.error('ショットデータの読み込みに失敗しました');
    }
  };

  // 共有ボタンハンドラ
  const handleShareClick = () => {
    if (!round) return;

    // 非公開の場合は警告モーダルを表示
    if (round.visibility === 'private') {
      setShowVisibilityWarning(true);
    } else {
      // 即座にURL共有モードにする
      setShareMode('url');
      setShowShareModal(true);
    }
  };

  // URL共有モードになったら自動でトークン生成＆URL取得
  useEffect(() => {
    if (showShareModal && shareMode === 'url' && !generatedShareUrl) {
      const generateUrl = async () => {
        if (!round || !roundId) return;
        try {
          // トークンを生成
          const response = await apiClient.post(`/rounds/${roundId}/generate-share-token`);
          const { share_url } = response.data;
          // フルURLを構築
          const fullShareUrl = `${window.location.origin}${share_url}`;
          setGeneratedShareUrl(fullShareUrl);
        } catch (err: any) {
          console.error('Failed to generate share URL:', err);
          toast.error('共有URLの生成に失敗しました');
        }
      };
      generateUrl();
    }
  }, [showShareModal, shareMode, roundId, generatedShareUrl]);

  // URLコピー画面に移動（今は直接呼ばれないが互換性のため残すか、削除しても良い）
  const handleSelectUrlShare = () => {
    setShareMode('url');
  };

  // グループ共有画面に移動
  const handleSelectGroupShare = () => {
    setShowShareModal(false);
    setShowGroupShareModal(true);
  };

  // 可視性を限定公開に変更
  const handleChangeToUnlisted = async () => {
    if (!round || !roundId) return;

    try {
      setIsUpdatingVisibility(true);
      await apiClient.patch(`/rounds/${roundId}`, {
        visibility: 'unlisted'
      });

      // ラウンド情報を再読み込み
      await loadRound();

      // 警告モーダルを閉じて共有モーダルを開く
      setShowVisibilityWarning(false);
      setShareMode('url');
      setShowShareModal(true);

      toast.success('ラウンドを限定公開に変更しました');
    } catch (err: any) {
      toast.error('公開設定の変更に失敗しました');
    } finally {
      setIsUpdatingVisibility(false);
    }
  };

  // 共有URLをコピー
  const handleCopyShareUrl = async () => {
    if (!generatedShareUrl) return;

    try {
      await navigator.clipboard.writeText(generatedShareUrl);
      toast.success('共有URLをコピーしました');
      // コピー後もモーダルは閉じない（UX: 連続でコピーしたり確認したりするため）
      // 必要なら setShowShareModal(false);
    } catch (err: any) {
      console.error('Failed to copy share URL:', err);
      toast.error('URLのコピーに失敗しました');
    }
  };

  const getCurrentHoleShots = () => {
    return shots.filter(s => s.hole_number === currentHole).sort((a, b) => a.shot_number - b.shot_number);
  };

  /* ... (省略) ... */

  {/* 共有モーダル */ }
  {
    showShareModal && (
      <div className="modal-overlay" onClick={() => setShowShareModal(false)}>
        <div className="modal-content" onClick={(e) => e.stopPropagation()}>
          <div className="modal-header">
            <h3>リンクで共有</h3>
            <button className="modal-close" onClick={() => setShowShareModal(false)}>
              <i className="bi bi-x-lg"></i>
            </button>
          </div>

          <div className="modal-body">
            <p>このラウンドは現在「{round?.visibility === 'public' ? '公開' : '限定公開'}」に設定されています。</p>

            <div style={{ fontSize: '0.85rem', color: '#ef4444', marginTop: '0.5rem', padding: '0.5rem', background: '#fef2f2', borderRadius: '4px', border: '1px solid #fecaca' }}>
              <strong>⚠️ 重要:</strong> ラウンドを「非公開」に変更すると、この共有リンクは無効になります。
            </div>

            {generatedShareUrl ? (
              <div style={{ marginTop: '1rem', padding: '0.75rem', background: '#f1f5f9', borderRadius: '8px', wordBreak: 'break-all', fontSize: '0.9rem', border: '1px solid #e2e8f0' }}>
                {generatedShareUrl}
              </div>
            ) : (
              <div style={{ marginTop: '1rem', padding: '1rem', textAlign: 'center', color: '#64748b' }}>
                <div className="loading-spinner" style={{ display: 'inline-block', width: '1.5rem', height: '1.5rem', border: '2px solid #cbd5e1', borderTopColor: '#3b82f6', borderRadius: '50%', animation: 'spin 1s linear infinite' }}></div>
                <div style={{ marginTop: '0.5rem', fontSize: '0.8rem' }}>URLを生成中...</div>
              </div>
            )}
          </div>

          <div className="modal-actions" style={{ flexDirection: 'column', gap: '0.75rem' }}>
            <button
              className="primary-btn"
              onClick={handleCopyShareUrl}
              disabled={!generatedShareUrl}
              style={{ width: '100%', justifyContent: 'center', padding: '0.8rem' }}
            >
              <i className="bi bi-clipboard"></i>
              URLをコピー
            </button>

            <button
              className="ghost-btn"
              onClick={handleSelectGroupShare}
              style={{ width: '100%', justifyContent: 'center', fontSize: '0.85rem', color: '#64748b' }}
            >
              <i className="bi bi-people-fill" style={{ marginRight: '0.4rem' }}></i>
              グループにのみ共有する
            </button>
          </div>
        </div>
      </div>
    )
  }

  const getCurrentHoleInfo = () => {
    const holeData = holes.find(h => h.hole_number === currentHole);
    if (!holeData) return undefined;

    // GIRが設定されていない場合、ショットデータから計算
    if (holeData.gir === null) {
      const holeShots = shots.filter(s => s.hole_number === currentHole).sort((a, b) => a.shot_number - b.shot_number);
      if (holeShots.length > 0) {
        const par = holeData.par || 4;
        const regulationShots = par - 2;

        let shotsToGreen = 0;
        for (const shot of holeShots) {
          shotsToGreen++;
          const nextShotIndex = holeShots.findIndex(s => s.shot_number === shot.shot_number + 1);
          if (nextShotIndex >= 0 && normalizeLie(holeShots[nextShotIndex].lie) === 'green') {
            const penaltiesBeforeGreen = holeShots.slice(0, shotsToGreen).reduce((sum, s) => {
              if (s.penalty && s.penalty !== '') {
                const match = s.penalty.match(/x(\d+)/);
                return sum + (match ? parseInt(match[1]) : 1);
              }
              return sum;
            }, 0);
            const actualShotsToGreen = shotsToGreen - penaltiesBeforeGreen;
            return {
              ...holeData,
              gir: actualShotsToGreen <= regulationShots
            };
          }
        }
      }
    }

    return holeData;
  };

  // 残り距離ごとのSG集計関数（15yd刻み）
  const getDistanceBasedSG = () => {
    const ranges: Array<{
      label: string;
      min: number;
      max: number;
      shots: Shot[];
      totalSG: number;
      count: number;
    }> = [];
    // Tee-offを最初に追加
    ranges.push({
      label: 'Tee-off',
      min: 250,
      max: 999,
      shots: [],
      totalSG: 0,
      count: 0
    });

    // アプローチ270yd以上を追加
    ranges.push({
      label: '270y+',
      min: 270,
      max: 999,
      shots: [],
      totalSG: 0,
      count: 0
    });

    // 15yd刻みでアプローチ範囲を作成（255-269yから0-14yまで）
    for (let dist = 255; dist >= 0; dist -= 15) {
      const min = dist;
      const max = dist + 14;
      ranges.push({
        label: `${min}-${max}yd`,
        min: min,
        max: max,
        shots: [],
        totalSG: 0,
        count: 0
      });
    }

    // パター（Greenライのショット）を最後に追加
    ranges.push({
      label: 'パター',
      min: 0,
      max: 999,
      shots: [],
      totalSG: 0,
      count: 0
    });

    // すべてのショットを距離範囲ごとに分類
    shots.forEach(shot => {
      const distance = shot.distance_remaining || 0;
      const sgValue = typeof shot.sg_value === 'number' ? shot.sg_value : parseFloat(shot.sg_value) || 0;

      // まずパター（Greenライ）をチェック - 日本語/英語両対応
      if (normalizeLie(shot.lie) === 'green') {
        const range = ranges.find(r => r.label === 'パター');
        if (range) {
          range.shots.push(shot);
          range.totalSG += sgValue;
          range.count += 1;
        }
      }
      // 次にTee-off（shot_number === 1 && distance >= 250）をチェック
      else if (shot.shot_number === 1 && distance >= 250) {
        const range = ranges.find(r => r.label === 'Tee-off');
        if (range) {
          range.shots.push(shot);
          range.totalSG += sgValue;
          range.count += 1;
        }
      }
      // 次にアプローチ270yd以上をチェック
      else if (distance >= 270) {
        const range = ranges.find(r => r.label === '270y+');
        if (range) {
          range.shots.push(shot);
          range.totalSG += sgValue;
          range.count += 1;
        }
      }
      // 残りをアプローチとして分類（0-269yd）
      else {
        const range = ranges.find(r => distance >= r.min && distance <= r.max && r.label !== 'Tee-off' && r.label !== 'パター' && r.label !== '270y+');
        if (range) {
          range.shots.push(shot);
          range.totalSG += sgValue;
          range.count += 1;
        }
      }
    });

    return ranges;
  };

  // 18ホールサマリー集計関数
  const getRoundSummary = () => {
    const summary = [];

    for (let holeNum = 1; holeNum <= 18; holeNum++) {
      const holeData = holes.find(h => h.hole_number === holeNum);
      const holeShots = shots.filter(s => s.hole_number === holeNum).sort((a, b) => a.shot_number - b.shot_number);

      // SG合計を計算（ショットデータがある場合のみ）
      const totalSG = holeShots.reduce((sum, shot) => {
        return sum + (typeof shot.sg_value === 'number' ? shot.sg_value : parseFloat(shot.sg_value) || 0);
      }, 0);

      // ペナルティ数を計算
      const penalties = holeShots.reduce((sum, shot) => {
        if (shot.penalty && shot.penalty !== '') {
          const match = shot.penalty.match(/x(\d+)/);
          return sum + (match ? parseInt(match[1]) : 1);
        }
        return sum;
      }, 0);

      // ストローク数: ショット数 + ペナルティ数、なければholesから取得
      const actualStrokes = holeShots.length > 0 ? holeShots.length + penalties : (holeData?.strokes || 0);

      // パット数: ショットがあればショットから計算、なければholesから取得
      const putts = holeShots.length > 0
        ? holeShots.filter(s => normalizeLie(s.lie) === 'green').length
        : (holeData?.putts || 0);

      // バンカー数を計算(Bunkerライのショット数) - 日本語/英語両対応
      const bunkers = holeShots.filter(s => normalizeLie(s.lie) === 'bunker').length;

      // 距離取得
      const yardage = holeData?.yardage || null;

      // GIR判定: holesデータにない場合はショットから計算
      let gir = holeData?.gir;
      if (gir === null && holeShots.length > 0) {
        const par = holeData?.par || 4;
        const regulationShots = par - 2; // Par 3なら1打、Par 4なら2打、Par 5なら3打

        // ペナルティを含まない実際のショット数でグリーンに到達したか確認
        let shotsToGreen = 0;
        for (const shot of holeShots) {
          shotsToGreen++;
          // 次のショットがグリーン上なら、このショットでグリーンに乗った
          const nextShotIndex = holeShots.findIndex(s => s.shot_number === shot.shot_number + 1);
          if (nextShotIndex >= 0 && normalizeLie(holeShots[nextShotIndex].lie) === 'green') {
            // ペナルティショット数を引く
            const penaltiesBeforeGreen = holeShots.slice(0, shotsToGreen).reduce((sum, s) => {
              if (s.penalty && s.penalty !== '') {
                const match = s.penalty.match(/x(\d+)/);
                return sum + (match ? parseInt(match[1]) : 1);
              }
              return sum;
            }, 0);
            const actualShotsToGreen = shotsToGreen - penaltiesBeforeGreen;
            gir = actualShotsToGreen <= regulationShots;
            break;
          }
        }
      }

      summary.push({
        hole: holeNum,
        par: holeData?.par || 4,
        yardage: yardage,
        strokes: actualStrokes,
        putts: putts,
        sg: totalSG,
        penalties: penalties,
        bunkers: bunkers,
        fairwayHit: holeData?.fairway_hit,
        gir: gir,
        isComplete: holeShots.length > 0 || (holeData?.strokes && holeData.strokes > 0)
      });
    }

    return summary;
  };

  // ピンへのショットデータ作成
  const getPinShotsData = () => {
    const data: any[] = [];
    // ホールごとに処理
    const shotsByHole: { [key: number]: Shot[] } = {};
    shots.forEach(s => {
      if (!shotsByHole[s.hole_number]) shotsByHole[s.hole_number] = [];
      shotsByHole[s.hole_number].push(s);
    });

    Object.keys(shotsByHole).forEach(hNum => {
      const holeShots = shotsByHole[parseInt(hNum)].sort((a, b) => a.shot_number - b.shot_number);
      holeShots.forEach((shot, index) => {
        // グリーンショット（パッティング）を除外
        if (shot.lie === 'green' || shot.lie === 'グリーン') {
          return;
        }
        if (shot.ball_position?.isToPin && shot.ball_position.angle !== undefined) {
          // 次のショットを探す
          let resultDistance = 0;
          if (index < holeShots.length - 1) {
            const nextShot = holeShots[index + 1];
            resultDistance = nextShot.distance_remaining;

            // 次のショットがグリーン上の場合、distance_remainingはft単位なのでydに変換
            if (nextShot.lie === 'Green' || nextShot.lie === 'グリーン' || nextShot.lie === 'green') {
              resultDistance = resultDistance / 3;
            }
          } else {
            // 最後のショットならカップインとみなして0
            resultDistance = 0;
          }

          // 座標計算 (0度が上、時計回り)
          const angleRad = (shot.ball_position.angle * Math.PI) / 180;
          // x, y は実際の距離で保持（スケーリングは表示時に行う）
          const x = resultDistance * Math.sin(angleRad);
          const y = resultDistance * Math.cos(angleRad);

          // 直前距離に応じた色
          const fromDist = shot.distance_remaining || 0;
          let color: string;
          if (fromDist <= 10) {
            color = '#22c55e'; // 緑 (〜10yd)
          } else if (fromDist <= 20) {
            color = '#84cc16'; // 黄緑 (10-20yd)
          } else if (fromDist <= 30) {
            color = '#eab308'; // 黄色 (20-30yd)
          } else if (fromDist <= 50) {
            color = '#eab308'; // 黄色 (30-50yd)
          } else if (fromDist <= 100) {
            color = '#f97316'; // オレンジ (50-100yd)
          } else if (fromDist <= 150) {
            color = '#ef4444'; // 赤 (100-150yd)
          } else if (fromDist <= 200) {
            color = '#dc2626'; // ダーク赤 (150-200yd)
          } else {
            color = '#8b5cf6'; // 紫 (200yd+)
          }

          data.push({
            x: parseFloat(x.toFixed(2)),
            y: parseFloat(y.toFixed(2)),
            hole: shot.hole_number,
            shot: shot.shot_number,
            distance: resultDistance,
            angle: shot.ball_position.angle,
            sg: typeof shot.sg_value === 'number' ? shot.sg_value : parseFloat(shot.sg_value) || 0,
            fromDistance: fromDist,
            color: color
          });
        }
      });
    });
    return data;
  };

  // レイアップショットデータ作成（ヒストグラム用）
  const getLayupHistogramData = () => {
    // 5yd刻みでビンを作成 (Centerは±2.5yd)
    // 50ydまで拡張
    const bins: Array<{ label: string; min: number; max: number; count: number; shots: any[] }> = [];

    // L50+
    bins.push({ label: 'L50+', min: -999, max: -47.5, count: 0, shots: [] });

    // L45 ~ L5
    for (let val = 45; val >= 5; val -= 5) {
      bins.push({
        label: `L${val}`,
        min: -(val + 2.5),
        max: -(val - 2.5),
        count: 0,
        shots: []
      });
    }

    // Center
    bins.push({ label: 'C', min: -2.5, max: 2.5, count: 0, shots: [] });

    // R5 ~ R45
    for (let val = 5; val <= 45; val += 5) {
      bins.push({
        label: `R${val}`,
        min: val - 2.5,
        max: val + 2.5,
        count: 0,
        shots: []
      });
    }

    // R50+
    bins.push({ label: 'R50+', min: 47.5, max: 999, count: 0, shots: [] });

    // ホールごとにショットを整理
    const shotsByHole: { [key: number]: Shot[] } = {};
    shots.forEach(s => {
      if (!shotsByHole[s.hole_number]) shotsByHole[s.hole_number] = [];
      shotsByHole[s.hole_number].push(s);
    });

    Object.keys(shotsByHole).forEach(hNum => {
      const holeShots = shotsByHole[parseInt(hNum)].sort((a, b) => a.shot_number - b.shot_number);
      holeShots.forEach((shot, index) => {
        if (shot.ball_position && shot.ball_position.isToPin === false && shot.ball_position.offset !== undefined) {
          // 飛距離を推定 (現在の残り距離 - 次のショットの残り距離)
          let shotDistance = 0;
          if (index < holeShots.length - 1) {
            shotDistance = (shot.distance_remaining || 0) - (holeShots[index + 1].distance_remaining || 0);
          } else {
            // 最後のショットの場合はそのままの距離（カップイン想定）
            shotDistance = shot.distance_remaining || 0;
          }

          // 飛距離が負になる場合（グリーンオーバーなど）や極端に小さい場合は補正
          if (shotDistance < 10) shotDistance = 10;

          // 横ズレ計算 (レイアップの場合はoffsetに横ブレ距離(yd)が入っている)
          const lateralError = shot.ball_position.offset;

          // ビンに振り分け
          const bin = bins.find(b => lateralError >= b.min && lateralError < b.max);
          if (bin) {
            bin.count++;
            bin.shots.push({
              hole: shot.hole_number,
              shot: shot.shot_number,
              club: shot.club,
              lateralError: lateralError,
              distance: shotDistance,
              angle: shot.ball_position.offset
            });
          }
        }
      });
    });

    return bins;
  };

  // グリーン上距離別SG計算
  const getPuttDistanceSG = (): PuttDistanceRange[] => {
    const ranges = createPuttDistanceRanges();
    shots.forEach((shot) => {
      if (normalizeLie(shot.lie) !== 'green') return;
      const distanceFt = typeof shot.distance_remaining === 'number' ? shot.distance_remaining : parseFloat(shot.distance_remaining) || 0;
      const sgValue = typeof shot.sg_value === 'number' ? shot.sg_value : parseFloat(shot.sg_value) || 0;
      const range = ranges.find((r) => distanceFt >= r.minFt && distanceFt <= r.maxFt);
      if (range) {
        range.totalSG += sgValue;
        range.count += 1;
        range.shots.push(shot);
      }
    });
    return ranges;
  };

  if (loading || !user) {
    return (
      <div className="round-detail">
        <div className="loading-container">読み込み中...</div>
      </div>
    );
  }

  if (!round) {
    return (
      <div className="round-detail">
        <div className="error-container">ラウンドが見つかりません</div>
      </div>
    );
  }

  const holeInfo = getCurrentHoleInfo();
  const holeShots = getCurrentHoleShots();
  const roundSummary = getRoundSummary();
  const distanceBasedSG = getDistanceBasedSG();
  const puttDistanceSG = getPuttDistanceSG();
  const totalPutts = puttDistanceSG.reduce((sum, r) => sum + r.count, 0);
  const sgRowHeight = isCompactViewport ? SG_ROW_HEIGHT_COMPACT : SG_ROW_HEIGHT_DEFAULT;
  const sgChartTop = isCompactViewport ? SG_CHART_TOP_COMPACT : SG_CHART_TOP_DEFAULT;
  const sgChartBottomPadding = isCompactViewport
    ? SG_CHART_BOTTOM_PADDING_COMPACT
    : SG_CHART_BOTTOM_PADDING_DEFAULT;
  const chartLabelX = isCompactViewport ? 64 : 68;
  const chartAxisX = isCompactViewport ? 66 : 70;
  const chartWidth = isCompactViewport ? 232 : 260;
  const barHeight = isCompactViewport ? 14 : 18;
  const gridTopOffset = isCompactViewport ? 3 : 4;
  const gridBottomExtra = isCompactViewport ? 3 : 4;
  const tickLabelOffset = isCompactViewport ? 18 : 24;
  const valueYOffset = isCompactViewport ? 3 : 4;
  const labelFontSize = isCompactViewport ? 9 : 10;
  const tickFontSize = Math.max(labelFontSize - 1, 7);
  const valueFontSize = Math.max(labelFontSize - 1, 7);
  const scatterChartHeight = isCompactViewport ? 260 : 300;
  const distanceBasedChartHeight = sgChartTop + distanceBasedSG.length * sgRowHeight + sgChartBottomPadding;
  const puttChartHeight = sgChartTop + puttDistanceSG.length * sgRowHeight + sgChartBottomPadding;
  const pinShotsData = getPinShotsData();

  // Shot to Pinデータを2つに分割: 0-30ydと30yd+
  const pinShotsNear = pinShotsData.filter((p: any) => p.fromDistance <= 30);
  const pinShotsFar = pinShotsData.filter((p: any) => p.fromDistance > 30);

  const layupHistogramData = getLayupHistogramData();
  const totalLayupShots = layupHistogramData.reduce((sum, bin) => sum + bin.count, 0);

  return (
    <div className="tracker-optimized">
      {/* Header */}
      <header className="tracker-header">
        <div className="header-badge">
          {isOwner && <span className="status-badge-rd completed">完了</span>}
        </div>
        <div className="header-actions">
          {/* Back Button */}
          {/* Back Button */}
          <button onClick={handleBack} className="btn-action" title="戻る">
            <i className="bi bi-chevron-left"></i>
            <span>戻る</span>
          </button>


          {isOwner ? (
            <>
              <button onClick={() => navigate(`/rounds/${roundId}/shots`)} className="btn-action" title="ショット入力に戻る">
                <i className="bi bi-pencil-square"></i>
                <span>入力</span>
              </button>
              <button onClick={handleShareClick} className="btn-action" title="共有">
                <i className="bi bi-share"></i>
                <span>共有</span>
              </button>
              <button onClick={() => navigate(`/rounds/${roundId}/edit`)} className="btn-action" title="ラウンド基本情報編集">
                <i className="bi bi-gear"></i>
                <span>設定</span>
              </button>
            </>
          ) : (
            round.user_name && (
              <span className="round-owner-name">{round.user_name}さんのラウンド</span>
            )
          )}
        </div>
      </header>

      <div className="main-content">
        {/* Scorecard Summary - Combined OUT/IN */}
        <section className="scorecard-summary-vertical">
          <div className="scorecard-container">
            {/* コース名と日付 */}
            <div id="scorecard-title-bar" className="scorecard-title-bar">
              <div id="rd-course-name" className="course-name rd-course-name">{round.round_name}</div>
              <div className="scorecard-loop-info">
                <div className="loop-names">
                  {round.first_loop_name && `前半：${round.first_loop_name}`}
                  {round.first_loop_name && round.second_loop_name && ' / '}
                  {round.second_loop_name && `後半：${round.second_loop_name}`}
                </div>
                <span className="play-date rd-play-date">
                  {new Date(round.played_at).toLocaleDateString('ja-JP', {
                    year: 'numeric',
                    month: 'numeric',
                    day: 'numeric'
                  })}
                </span>
              </div>
            </div>

            {/* Combined Scorecard */}
            <div className="scorecard-section scorecard-combined">
              <div className="scorecard-table-wrapper">
                <table className="scorecard-table scorecard-compact">
                  <thead>
                    <tr>
                      <th className="col-hole-sm">H</th>
                      <th className="col-par">P</th>
                      <th className="col-yard">Y</th>
                      <th className="col-score-header" colSpan={2}>打</th>
                      <th className="col-putt">Pt</th>
                      <th className="col-fw">FW</th>
                      <th className="col-gir">GIR</th>
                      <th className="col-sg">SG</th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* OUT (前半9ホール) */}
                    {roundSummary.slice(0, 9).map(hole => {
                      const sgClass = Math.abs(hole.sg) <= 0.24 ? 'black' : (hole.sg > 0 ? 'positive' : hole.sg < 0 ? 'negative' : 'neutral');
                      const toPar = hole.strokes > 0 ? hole.strokes - hole.par : null;
                      let scoreClass = '';
                      let symbol = '-';
                      if (toPar !== null) {
                        if (toPar <= -2) { scoreClass = 'score-eagle'; symbol = '◎'; }
                        else if (toPar === -1) { scoreClass = 'score-birdie'; symbol = '○'; }
                        else if (toPar === 0) { scoreClass = ''; symbol = '-'; }
                        else if (toPar === 1) { scoreClass = 'score-bogey'; symbol = '△'; }
                        else if (toPar >= 2) { scoreClass = 'score-double'; symbol = '□'; }
                      }
                      return (
                        <tr key={`out-hole-${hole.hole}`} className={hole.isComplete ? 'row-complete' : 'row-incomplete'}>
                          <td className="col-hole-sm">{hole.hole}</td>
                          <td className="col-par">{hole.par}</td>
                          <td className="col-yard">{hole.yardage || '-'}</td>
                          <td className={`col-score ${scoreClass}`}>
                            {hole.strokes > 0 ? hole.strokes : '-'}
                          </td>
                          <td className={`col-symbol ${scoreClass}`}>{symbol}</td>
                          <td className="col-putt">{hole.putts > 0 ? hole.putts : '-'}</td>
                          <td className="col-fw">{hole.par >= 4 ? (hole.fairwayHit ? '◯' : '×') : '-'}</td>
                          <td className="col-gir">{hole.gir ? '◯' : '×'}</td>
                          <td className={`col-sg ${sgClass}`}>
                            {hole.isComplete ? (hole.sg > 0 ? '+' : '') + hole.sg.toFixed(2) : '-'}
                          </td>
                        </tr>
                      );
                    })}
                    {/* OUT合計行 */}
                    <tr className="row-subtotal">
                      <td className="col-hole-sm"><span className="subtotal-label">前半</span></td>
                      <td className="col-par">{roundSummary.slice(0, 9).reduce((sum, h) => sum + h.par, 0)}</td>
                      <td className="col-yard">{roundSummary.slice(0, 9).reduce((sum, h) => sum + (h.yardage || 0), 0)}</td>
                      {(() => {
                        const played = roundSummary.slice(0, 9).filter(h => h.strokes > 0);
                        const totalStrokes = played.length > 0 ? played.reduce((sum, h) => sum + h.strokes, 0) : 0;
                        const totalPar = roundSummary.slice(0, 9).reduce((sum, h) => sum + h.par, 0);
                        const toPar = totalStrokes - totalPar;
                        const toParClass = toPar > 0 ? 'to-par-over' : toPar < 0 ? 'to-par-under' : '';
                        const toParText = played.length > 0 ? (toPar > 0 ? `+${toPar}` : toPar < 0 ? `${toPar}` : 'E') : '-';
                        return (
                          <>
                            <td className="col-score subtotal-score">{played.length > 0 ? totalStrokes : '-'}</td>
                            <td className={`col-symbol ${toParClass}`}>{toParText}</td>
                          </>
                        );
                      })()}
                      <td className="col-putt">
                        {(() => {
                          const total = roundSummary.slice(0, 9).reduce((sum, h) => sum + h.putts, 0);
                          return total > 0 ? total : '-';
                        })()}
                      </td>
                      <td className="col-fw">
                        {(() => {
                          const par4Plus = roundSummary.slice(0, 9).filter(h => h.par >= 4 && h.strokes > 0);
                          if (par4Plus.length === 0) return '-';
                          const hit = par4Plus.filter(h => h.fairwayHit).length;
                          return `${Math.round(hit / par4Plus.length * 100)}%`;
                        })()}
                      </td>
                      <td className="col-gir">
                        {(() => {
                          const played = roundSummary.slice(0, 9).filter(h => h.strokes > 0);
                          if (played.length === 0) return '-';
                          const girs = played.filter(h => h.gir).length;
                          return `${Math.round(girs / played.length * 100)}%`;
                        })()}
                      </td>
                      {(() => {
                        const played = roundSummary.slice(0, 9).filter(h => h.isComplete);
                        if (played.length === 0) return <td className="col-sg subtotal-sg">-</td>;
                        const totalSG = played.reduce((sum, h) => sum + h.sg, 0);
                        const sgClass = Math.abs(totalSG) <= 0.24 ? '' : totalSG > 0 ? 'sg-positive' : 'sg-negative';
                        return <td className={`col-sg subtotal-sg ${sgClass}`}>{(totalSG > 0 ? '+' : '') + totalSG.toFixed(2)}</td>;
                      })()}
                    </tr>

                    {/* IN (後半9ホール) */}
                    {roundSummary.slice(9, 18).map(hole => {
                      const sgClass = Math.abs(hole.sg) <= 0.24 ? 'black' : (hole.sg > 0 ? 'positive' : hole.sg < 0 ? 'negative' : 'neutral');
                      const toPar = hole.strokes > 0 ? hole.strokes - hole.par : null;
                      let scoreClass = '';
                      let symbol = '-';
                      if (toPar !== null) {
                        if (toPar <= -2) { scoreClass = 'score-eagle'; symbol = '◎'; }
                        else if (toPar === -1) { scoreClass = 'score-birdie'; symbol = '○'; }
                        else if (toPar === 0) { scoreClass = ''; symbol = '-'; }
                        else if (toPar === 1) { scoreClass = 'score-bogey'; symbol = '△'; }
                        else if (toPar >= 2) { scoreClass = 'score-double'; symbol = '□'; }
                      }
                      return (
                        <tr key={`in-hole-${hole.hole}`} className={hole.isComplete ? 'row-complete' : 'row-incomplete'}>
                          <td className="col-hole-sm">{hole.hole}</td>
                          <td className="col-par">{hole.par}</td>
                          <td className="col-yard">{hole.yardage || '-'}</td>
                          <td className={`col-score ${scoreClass}`}>
                            {hole.strokes > 0 ? hole.strokes : '-'}
                          </td>
                          <td className={`col-symbol ${scoreClass}`}>{symbol}</td>
                          <td className="col-putt">{hole.putts > 0 ? hole.putts : '-'}</td>
                          <td className="col-fw">{hole.par >= 4 ? (hole.fairwayHit ? '◯' : '×') : '-'}</td>
                          <td className="col-gir">{hole.gir ? '◯' : '×'}</td>
                          <td className={`col-sg ${sgClass}`}>
                            {hole.isComplete ? (hole.sg > 0 ? '+' : '') + hole.sg.toFixed(2) : '-'}
                          </td>
                        </tr>
                      );
                    })}
                    {/* IN合計行 */}
                    <tr className="row-subtotal">
                      <td className="col-hole-sm"><span className="subtotal-label">後半</span></td>
                      <td className="col-par">{roundSummary.slice(9, 18).reduce((sum, h) => sum + h.par, 0)}</td>
                      <td className="col-yard">{roundSummary.slice(9, 18).reduce((sum, h) => sum + (h.yardage || 0), 0)}</td>
                      {(() => {
                        const played = roundSummary.slice(9, 18).filter(h => h.strokes > 0);
                        const totalStrokes = played.length > 0 ? played.reduce((sum, h) => sum + h.strokes, 0) : 0;
                        const totalPar = roundSummary.slice(9, 18).reduce((sum, h) => sum + h.par, 0);
                        const toPar = totalStrokes - totalPar;
                        const toParClass = toPar > 0 ? 'to-par-over' : toPar < 0 ? 'to-par-under' : '';
                        const toParText = played.length > 0 ? (toPar > 0 ? `+${toPar}` : toPar < 0 ? `${toPar}` : 'E') : '-';
                        return (
                          <>
                            <td className="col-score subtotal-score">{played.length > 0 ? totalStrokes : '-'}</td>
                            <td className={`col-symbol ${toParClass}`}>{toParText}</td>
                          </>
                        );
                      })()}
                      <td className="col-putt">
                        {(() => {
                          const total = roundSummary.slice(9, 18).reduce((sum, h) => sum + h.putts, 0);
                          return total > 0 ? total : '-';
                        })()}
                      </td>
                      <td className="col-fw">
                        {(() => {
                          const par4Plus = roundSummary.slice(9, 18).filter(h => h.par >= 4 && h.strokes > 0);
                          if (par4Plus.length === 0) return '-';
                          const hit = par4Plus.filter(h => h.fairwayHit).length;
                          return `${Math.round(hit / par4Plus.length * 100)}%`;
                        })()}
                      </td>
                      <td className="col-gir">
                        {(() => {
                          const played = roundSummary.slice(9, 18).filter(h => h.strokes > 0);
                          if (played.length === 0) return '-';
                          const girs = played.filter(h => h.gir).length;
                          return `${Math.round(girs / played.length * 100)}%`;
                        })()}
                      </td>
                      {(() => {
                        const played = roundSummary.slice(9, 18).filter(h => h.isComplete);
                        if (played.length === 0) return <td className="col-sg subtotal-sg">-</td>;
                        const totalSG = played.reduce((sum, h) => sum + h.sg, 0);
                        const sgClass = Math.abs(totalSG) <= 0.24 ? '' : totalSG > 0 ? 'sg-positive' : 'sg-negative';
                        return <td className={`col-sg subtotal-sg ${sgClass}`}>{(totalSG > 0 ? '+' : '') + totalSG.toFixed(2)}</td>;
                      })()}
                    </tr>

                    {/* 総合計行 */}
                    <tr className="scorecard-total-row">
                      <td className="col-hole-sm"><span className="total-label">合計</span></td>
                      <td className="col-par">{roundSummary.reduce((sum, h) => sum + h.par, 0)}</td>
                      <td className="col-yard">{roundSummary.reduce((sum, h) => sum + (h.yardage || 0), 0)}</td>
                      {(() => {
                        const played = roundSummary.filter(h => h.strokes > 0);
                        const totalStrokes = played.length > 0 ? played.reduce((sum, h) => sum + h.strokes, 0) : 0;
                        const totalPar = roundSummary.reduce((sum, h) => sum + h.par, 0);
                        const toPar = totalStrokes - totalPar;
                        const toParClass = toPar > 0 ? 'to-par-over-total' : toPar < 0 ? 'to-par-under-total' : '';
                        const toParText = played.length > 0 ? (toPar > 0 ? `+${toPar}` : toPar < 0 ? `${toPar}` : 'E') : '-';
                        return (
                          <>
                            <td className="col-score total-score">{played.length > 0 ? totalStrokes : '-'}</td>
                            <td className={`col-symbol ${toParClass}`}>{toParText}</td>
                          </>
                        );
                      })()}
                      <td className="col-putt">
                        {(() => {
                          const total = roundSummary.reduce((sum, h) => sum + h.putts, 0);
                          return total > 0 ? total : '-';
                        })()}
                      </td>
                      <td className="col-fw">
                        {(() => {
                          const par4Plus = roundSummary.filter(h => h.par >= 4 && h.strokes > 0);
                          if (par4Plus.length === 0) return '-';
                          const hit = par4Plus.filter(h => h.fairwayHit).length;
                          return `${Math.round(hit / par4Plus.length * 100)}%`;
                        })()}
                      </td>
                      <td className="col-gir">
                        {(() => {
                          const played = roundSummary.filter(h => h.strokes > 0);
                          if (played.length === 0) return '-';
                          const girs = played.filter(h => h.gir).length;
                          return `${Math.round(girs / played.length * 100)}%`;
                        })()}
                      </td>
                      {(() => {
                        const played = roundSummary.filter(h => h.isComplete);
                        if (played.length === 0) return <td className="col-sg total-sg">-</td>;
                        const totalSG = played.reduce((sum, h) => sum + h.sg, 0);
                        const sgClass = totalSG > 0 ? 'sg-positive' : totalSG < 0 ? 'sg-negative' : '';
                        return (
                          <td className={`col-sg total-sg ${sgClass}`}>
                            {(totalSG > 0 ? '+' : '') + totalSG.toFixed(2)}
                          </td>
                        );
                      })()}
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* SG Categories Summary */}
              {round && (
                <div className="sg-categories-summary">
                  <div className="sg-category-label">SG:</div>
                  <div className="sg-category-item">
                    <span className="sg-summary-label">OTT</span>
                    <span className={`sg-summary-value ${round.sg_off_tee && round.sg_off_tee > 0 ? 'positive' : round.sg_off_tee && round.sg_off_tee < 0 ? 'negative' : ''}`}>
                      {round.sg_off_tee !== undefined ? (round.sg_off_tee > 0 ? '+' : '') + round.sg_off_tee.toFixed(2) : '0.00'}
                    </span>
                  </div>
                  <div className="sg-category-item">
                    <span className="sg-summary-label">APP</span>
                    <span className={`sg-summary-value ${round.sg_approach && round.sg_approach > 0 ? 'positive' : round.sg_approach && round.sg_approach < 0 ? 'negative' : ''}`}>
                      {round.sg_approach !== undefined ? (round.sg_approach > 0 ? '+' : '') + round.sg_approach.toFixed(2) : '0.00'}
                    </span>
                  </div>
                  <div className="sg-category-item">
                    <span className="sg-summary-label">ARG</span>
                    <span className={`sg-summary-value ${round.sg_around_green && round.sg_around_green > 0 ? 'positive' : round.sg_around_green && round.sg_around_green < 0 ? 'negative' : ''}`}>
                      {round.sg_around_green !== undefined ? (round.sg_around_green > 0 ? '+' : '') + round.sg_around_green.toFixed(2) : '0.00'}
                    </span>
                  </div>
                  <div className="sg-category-item">
                    <span className="sg-summary-label">PUT</span>
                    <span className={`sg-summary-value ${round.sg_putting && round.sg_putting > 0 ? 'positive' : round.sg_putting && round.sg_putting < 0 ? 'negative' : ''}`}>
                      {round.sg_putting !== undefined ? (round.sg_putting > 0 ? '+' : '') + round.sg_putting.toFixed(2) : '0.00'}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* TOTAL (残り距離ごとのSG棒グラフ) */}
            <div className="round-total-summary">
              <div className="chart-card">
                <div className="chart-header">
                  <h3 className="chart-title">残り距離ごとのSG</h3>
                </div>
                <div className="distance-sg-chart">
                  <svg
                    width="100%"
                    height={distanceBasedChartHeight}
                    viewBox={`0 0 340 ${distanceBasedChartHeight}`}
                    preserveAspectRatio="xMidYMid meet"
                    className="sg-bar-chart"
                  >
                    {(() => {
                      // データから最大絶対値SGを計算
                      const maxAbsSG = Math.max(0.5, Math.max(...distanceBasedSG.map(range =>
                        range.count > 0 ? Math.abs(range.totalSG / range.count) : 0
                      )));
                      const scale = Math.ceil(maxAbsSG * 1.2);
                      const centerX = chartAxisX + chartWidth / 2;
                      const gridStartY = sgChartTop - gridTopOffset;
                      const gridEndY = sgChartTop + (distanceBasedSG.length - 1) * sgRowHeight + gridBottomExtra;
                      const tickLabelY = gridEndY + tickLabelOffset;

                      // 目盛りを生成（0を中心に±scaleまで）
                      const ticks = [];
                      const step = Math.max(1, Math.ceil(scale / 2.5));
                      for (let i = -scale; i <= scale; i += step) {
                        if (i !== 0) ticks.push(i);
                      }
                      ticks.unshift(0);

                      return (
                        <>
                          {/* Y軸ラベル */}
                          {distanceBasedSG.map((range, index) => {
                            const labelY = sgChartTop + index * sgRowHeight;
                            return (
                              <text
                                key={`label-${range.label}`}
                                x={chartLabelX}
                                y={labelY}
                                textAnchor="end"
                                fontSize={labelFontSize}
                                fill="#64748b"
                                fontWeight="600"
                              >
                                {range.label} ({range.count})
                              </text>
                            );
                          })}

                          {/* グリッド線 */}
                          <line x1={chartAxisX} y1={gridStartY} x2={chartAxisX} y2={gridEndY} stroke="#e2e8f0" strokeWidth="1" />
                          <line x1={centerX} y1={gridStartY} x2={centerX} y2={gridEndY} stroke="#e2e8f0" strokeWidth="1" />

                          {/* 動的な縦グリッド線とX軸ラベル */}
                          {ticks.map(tick => {
                            const x = centerX + (tick / scale) * (chartWidth / 2);
                            return (
                              <g key={`tick-${tick}`}>
                                <line x1={x} y1={gridStartY} x2={x} y2={gridEndY} stroke="#f1f5f9" strokeWidth="1" />
                                <text x={x} y={tickLabelY} textAnchor="middle" fontSize={tickFontSize} fill="#64748b">
                                  {tick > 0 ? `+${tick}` : tick}
                                </text>
                              </g>
                            );
                          })}

                          {/* 棒グラフ */}
                          {distanceBasedSG.map((range, index) => {
                            const labelY = sgChartTop + index * sgRowHeight;
                            const barY = labelY - barHeight / 2;
                            const valueY = labelY + valueYOffset;
                            const avgSG = range.count > 0 ? range.totalSG / range.count : 0;
                            const barWidth = Math.abs(avgSG) * (chartWidth / 2) / scale;
                            const barX = avgSG >= 0 ? centerX : centerX - barWidth;
                            const barColor = Math.abs(avgSG) <= 0.24 ? '#1f2937' : avgSG > 0 ? '#10b981' : '#ef4444';

                            return (
                              <g
                                key={`bar-${range.label}`}
                                style={{ cursor: 'pointer' }}
                                onClick={() => setSelectedRange(selectedRange?.label === range.label ? null : range)}
                              >
                                <rect
                                  x={barX}
                                  y={barY}
                                  width={barWidth}
                                  height={barHeight}
                                  fill={barColor}
                                  rx="2"
                                  filter="drop-shadow(0 1px 2px rgba(0,0,0,0.1))"
                                  opacity={selectedRange && selectedRange.label !== range.label ? 0.4 : 1}
                                  stroke={selectedRange?.label === range.label ? '#000' : 'none'}
                                  strokeWidth="1"
                                />
                                <text
                                  x={range.count > 0 ? (avgSG >= 0 ? barX + barWidth + 4 : barX - 4) : centerX}
                                  y={valueY}
                                  textAnchor={range.count > 0 ? (avgSG >= 0 ? "start" : "end") : "middle"}
                                  fontSize={valueFontSize}
                                  fill="#374151"
                                  fontWeight="600"
                                  opacity={selectedRange && selectedRange.label !== range.label ? 0.4 : 1}
                                >
                                  {range.count > 0 ? avgSG.toFixed(2) : '-'}
                                </text>
                              </g>
                            );
                          })}
                        </>
                      );
                    })()}
                  </svg>
                </div>

                {/* 選択された距離帯のショット一覧 (カード内に表示) */}
                {selectedRange && distanceBasedSG.some(r => r.label === selectedRange.label) && (
                  <div className="selected-range-shots-inline" style={{ marginTop: '1rem', borderTop: '1px solid #f1f5f9', paddingTop: '1rem' }}>
                    <div className="chart-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                      <h4 style={{ fontSize: '0.9rem', fontWeight: '700', margin: 0 }}>{selectedRange.label} のショット一覧</h4>
                      <button
                        onClick={() => setSelectedRange(null)}
                        style={{
                          background: 'none',
                          border: 'none',
                          fontSize: '1.2rem',
                          cursor: 'pointer',
                          color: '#64748b',
                          padding: '0 0.5rem'
                        }}
                      >
                        ×
                      </button>
                    </div>
                    <div className="shot-list" style={{ maxHeight: '300px', overflowY: 'auto' }}>
                      {selectedRange.shots.map((shot: any, idx: number) => {
                        const sgValue = typeof shot.sg_value === 'number' ? shot.sg_value : parseFloat(shot.sg_value);
                        const sgColorClass = Math.abs(sgValue) <= 0.24 ? 'black' : (sgValue > 0 ? 'positive' : sgValue < 0 ? 'negative' : 'neutral');
                        return (
                          <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.6rem 0', borderBottom: '1px solid #f1f5f9' }}>
                            <div style={{ color: '#64748b', fontSize: '0.75rem', fontWeight: '600', minWidth: '60px' }}>H{shot.hole_number} S{shot.shot_number}</div>
                            <div style={{ fontWeight: '700', fontSize: '0.85rem', minWidth: '35px' }}>{shot.club}</div>
                            <div style={{ flex: 1, display: 'flex', gap: '0.4rem', fontSize: '0.85rem', color: '#334155' }}>
                              <span>
                                {normalizeLie(shot.lie) === 'green'
                                  ? `${Math.round(shot.distance_remaining || 0)}ft`
                                  : `${Math.round(shot.distance_remaining || 0)}yd`
                                }
                              </span>
                              <span style={{ color: '#cbd5e1' }}>/</span>
                              <span>{shot.lie}</span>
                            </div>
                            <div className={`shot-sg ${sgColorClass}`} style={{ fontWeight: '700', fontSize: '0.85rem' }}>
                              {sgValue > 0 ? '+' : ''}{sgValue.toFixed(2)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* グリーン上距離別SG */}
              {totalPutts > 0 && (
                <div className="chart-card">
                  <div className="chart-header">
                    <h3 className="chart-title">グリーン上距離別SG</h3>
                    <span className="chart-count">Total: {totalPutts}</span>
                  </div>
                  <div className="distance-sg-chart">
                    <svg
                      width="100%"
                      height={puttChartHeight}
                      viewBox={`0 0 340 ${puttChartHeight}`}
                      preserveAspectRatio="xMidYMid meet"
                      className="sg-bar-chart"
                    >
                      {(() => {
                        const maxAbsSG = Math.max(
                          0.5,
                          ...puttDistanceSG.map((range) => (range.count > 0 ? Math.abs(range.totalSG / range.count) : 0)),
                        );
                        const scale = Math.ceil(maxAbsSG * 1.2);
                        const centerX = chartAxisX + chartWidth / 2;
                        const gridStartY = sgChartTop - gridTopOffset;
                        const gridEndY = sgChartTop + (puttDistanceSG.length - 1) * sgRowHeight + gridBottomExtra;
                        const tickLabelY = gridEndY + tickLabelOffset;
                        const ticks: number[] = [];
                        const step = Math.max(1, Math.ceil(scale / 2.5));
                        for (let i = -scale; i <= scale; i += step) {
                          if (i !== 0) ticks.push(i);
                        }
                        ticks.unshift(0);

                        return (
                          <>
                            {puttDistanceSG.map((range, index) => {
                              const labelY = sgChartTop + index * sgRowHeight;
                              return (
                                <text
                                  key={`label-${range.label}`}
                                  x={chartLabelX}
                                  y={labelY}
                                  textAnchor="end"
                                  fontSize={labelFontSize}
                                  fill="#64748b"
                                  fontWeight="600"
                                >
                                  {range.label} ({range.count})
                                </text>
                              );
                            })}

                            <line x1={chartAxisX} y1={gridStartY} x2={chartAxisX} y2={gridEndY} stroke="#e2e8f0" strokeWidth="1" />
                            <line x1={centerX} y1={gridStartY} x2={centerX} y2={gridEndY} stroke="#e2e8f0" strokeWidth="1" />

                            {ticks.map((tick) => {
                              const x = centerX + (tick / scale) * (chartWidth / 2);
                              return (
                                <g key={`tick-${tick}`}>
                                  <line x1={x} y1={gridStartY} x2={x} y2={gridEndY} stroke="#f1f5f9" strokeWidth="1" />
                                  <text x={x} y={tickLabelY} textAnchor="middle" fontSize={tickFontSize} fill="#64748b">
                                    {tick > 0 ? `+${tick}` : tick}
                                  </text>
                                </g>
                              );
                            })}

                            {puttDistanceSG.map((range, index) => {
                              const labelY = sgChartTop + index * sgRowHeight;
                              const barY = labelY - barHeight / 2;
                              const valueY = labelY + valueYOffset;
                              const avgSG = range.count > 0 ? range.totalSG / range.count : 0;
                              const barWidth = (Math.abs(avgSG) * (chartWidth / 2)) / scale;
                              const barX = avgSG >= 0 ? centerX : centerX - barWidth;
                              const barColor = Math.abs(avgSG) <= 0.24 ? '#1f2937' : avgSG > 0 ? '#10b981' : '#ef4444';

                              return (
                                <g
                                  key={`bar-${range.label}`}
                                  style={{ cursor: 'pointer' }}
                                  onClick={() => setSelectedRange(selectedRange?.label === range.label ? null : range)}
                                >
                                  <rect
                                    x={barX}
                                    y={barY}
                                    width={barWidth}
                                    height={barHeight}
                                    fill={barColor}
                                    rx="2"
                                    opacity={selectedRange && selectedRange.label !== range.label ? 0.4 : 1}
                                    stroke={selectedRange?.label === range.label ? '#000' : 'none'}
                                    strokeWidth="1"
                                  />
                                  <text
                                    x={range.count > 0 ? (avgSG >= 0 ? barX + barWidth + 4 : barX - 4) : centerX}
                                    y={valueY}
                                    textAnchor={range.count > 0 ? (avgSG >= 0 ? 'start' : 'end') : 'middle'}
                                    fontSize={valueFontSize}
                                    fill="#374151"
                                    fontWeight="600"
                                    opacity={selectedRange && selectedRange.label !== range.label ? 0.4 : 1}
                                  >
                                    {range.count > 0 ? avgSG.toFixed(2) : '-'}
                                  </text>
                                </g>
                              );
                            })}
                          </>
                        );
                      })()}
                    </svg>
                  </div>

                  {/* 選択された距離帯のショット一覧 (パター用カード内に表示) */}
                  {selectedRange && puttDistanceSG.some(r => r.label === selectedRange.label) && (
                    <div className="selected-range-shots-inline" style={{ marginTop: '1rem', borderTop: '1px solid #f1f5f9', paddingTop: '1rem' }}>
                      <div className="chart-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                        <h4 style={{ fontSize: '0.9rem', fontWeight: '700', margin: 0 }}>{selectedRange.label} のショット一覧</h4>
                        <button
                          onClick={() => setSelectedRange(null)}
                          style={{
                            background: 'none',
                            border: 'none',
                            fontSize: '1.2rem',
                            cursor: 'pointer',
                            color: '#64748b',
                            padding: '0 0.5rem'
                          }}
                        >
                          ×
                        </button>
                      </div>
                      <div className="shot-list" style={{ maxHeight: '300px', overflowY: 'auto' }}>
                        {selectedRange.shots.map((shot: any, idx: number) => {
                          const sgValue = typeof shot.sg_value === 'number' ? shot.sg_value : parseFloat(shot.sg_value);
                          const sgColorClass = Math.abs(sgValue) <= 0.24 ? 'black' : (sgValue > 0 ? 'positive' : sgValue < 0 ? 'negative' : 'neutral');
                          return (
                            <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.6rem 0', borderBottom: '1px solid #f1f5f9' }}>
                              <div style={{ color: '#64748b', fontSize: '0.75rem', fontWeight: '600', minWidth: '60px' }}>H{shot.hole_number} S{shot.shot_number}</div>
                              <div style={{ fontWeight: '700', fontSize: '0.85rem', minWidth: '35px' }}>{shot.club}</div>
                              <div style={{ flex: 1, display: 'flex', gap: '0.4rem', fontSize: '0.85rem', color: '#334155' }}>
                                <span>
                                  {normalizeLie(shot.lie) === 'green'
                                    ? `${Math.round(shot.distance_remaining || 0)}ft`
                                    : `${Math.round(shot.distance_remaining || 0)}yd`
                                  }
                                </span>
                                <span style={{ color: '#cbd5e1' }}>/</span>
                                <span>{shot.lie}</span>
                              </div>
                              <div className={`shot-sg ${sgColorClass}`} style={{ fontWeight: '700', fontSize: '0.85rem' }}>
                                {sgValue > 0 ? '+' : ''}{sgValue.toFixed(2)}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Shot to Pin: 0-30yd (動的スケール) */}

              {/* Shot to Pin: 0-30yd (動的スケール) */}
              {pinShotsNear.length > 0 && (
                <div className="chart-card">
                  <div className="chart-header">
                    <h3 className="chart-title">Shot to Pin (0-30yd)</h3>
                    <span className="chart-count">Total: {pinShotsNear.length}</span>
                  </div>

                  {/* 凡例 */}
                  <div className="pin-shot-legend">
                    <span className="legend-title">直前距離:</span>
                    <div className="legend-items">
                      <span className="legend-item"><span className="legend-dot" style={{ background: '#22c55e' }}></span>〜10yd</span>
                      <span className="legend-item"><span className="legend-dot" style={{ background: '#84cc16' }}></span>10-20yd</span>
                      <span className="legend-item"><span className="legend-dot" style={{ background: '#eab308' }}></span>20-30yd</span>
                    </div>
                  </div>

                  <div className="pin-shot-chart-wrapper">
                    <svg viewBox="-10 -10 220 220" className="pin-shot-svg">
                      {(() => {
                        // 統計画面と同じデザイン: 10yd固定スケール
                        const maxDist = 10;
                        const scale = 100 / maxDist;

                        const circles = [];
                        // 3.3yd, 6.7yd, 10yd の円を描画
                        const steps = [3.33, 6.67, 10];
                        for (const d of steps) {
                          const radius = d * scale;
                          const isLast = d === 10;
                          circles.push(
                            <g key={d}>
                              <circle cx="100" cy="100" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="1" />
                              {isLast && (
                                <text x="100" y={100 - radius - 2} textAnchor="middle" fontSize="10" fill="#94a3b8">
                                  10yd
                                </text>
                              )}
                            </g>
                          );
                        }

                        // Scale Bar (5yd)
                        const barDist = 5;
                        const barWidthPx = barDist * scale;
                        const barLabel = "5yd";

                        return (
                          <>
                            {circles}
                            {/* 十字線 */}
                            <line x1="100" y1="0" x2="100" y2="200" stroke="#e2e8f0" strokeWidth="1" />
                            <line x1="0" y1="100" x2="200" y2="100" stroke="#e2e8f0" strokeWidth="1" />

                            {/* Scale Bar */}
                            <g transform="translate(10, 190)">
                              <line x1="0" y1="0" x2={barWidthPx} y2="0" stroke="#64748b" strokeWidth="1.5" />
                              <line x1="0" y1="-3" x2="0" y2="3" stroke="#64748b" strokeWidth="1.5" />
                              <line x1={barWidthPx} y1="-3" x2={barWidthPx} y2="3" stroke="#64748b" strokeWidth="1.5" />
                              <text x={barWidthPx / 2} y="12" textAnchor="middle" fontSize="10" fill="#64748b" fontWeight="600">
                                {barLabel}
                              </text>
                            </g>

                            {/* ショットポイント */}
                            {pinShotsNear.map((shot: any, idx: number) => {
                              const isOutside = shot.distance > maxDist;
                              let plotX = shot.x;
                              let plotY = shot.y;
                              if (isOutside && shot.distance > 0) {
                                // 範囲外は11yd相当の場所に配置
                                const ratio = 11 / shot.distance;
                                plotX = shot.x * ratio;
                                plotY = shot.y * ratio;
                              }
                              const cx = 100 + plotX * scale;
                              const cy = 100 - plotY * scale;

                              // 半径を3px (統計画面の1.5px相当)
                              const radius = 3;

                              return (
                                <circle
                                  key={idx}
                                  cx={cx}
                                  cy={cy}
                                  r={radius}
                                  fill={isOutside ? 'transparent' : shot.color}
                                  stroke={isOutside ? '#9ca3af' : '#fff'}
                                  strokeWidth={isOutside ? '1.6' : '0.6'}
                                  strokeDasharray={isOutside ? '2,2' : 'none'}
                                  style={{ cursor: 'pointer' }}
                                  onClick={() => setSelectedPinShot(shot)}
                                />
                              );
                            })}
                          </>
                        );
                      })()}
                    </svg>
                  </div>

                  {/* 選択されたショットの詳細 */}
                  {selectedPinShot && selectedPinShot.fromDistance <= 30 && (
                    <div className="selected-shot-detail">
                      <div className="detail-header">
                        <span className="detail-hole">Hole {selectedPinShot.hole}</span>
                        <span className="detail-shot">Shot {selectedPinShot.shot}</span>
                      </div>
                      <div className="detail-metrics">
                        <div className="metric">
                          <span className="label">Distance (yd)</span>
                          <span className="value">{selectedPinShot.distance.toFixed(1)}yd</span>
                        </div>
                        <div className="metric">
                          <span className="label">Angle</span>
                          <span className="value">{selectedPinShot.angle}°</span>
                        </div>
                        <div className="metric">
                          <span className="label">From</span>
                          <span className="value">{selectedPinShot.fromDistance ? selectedPinShot.fromDistance.toFixed(1) + 'yd' : '-'}</span>
                        </div>
                        <div className="metric">
                          <span className="label">SG</span>
                          <span className="value">{selectedPinShot.sg !== undefined ? (selectedPinShot.sg > 0 ? '+' : '') + Number(selectedPinShot.sg).toFixed(2) : '-'}</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Shot to Pin: 30yd+ (動的スケール) */}
              {pinShotsFar.length > 0 && (
                <div className="chart-card">
                  <div className="chart-header">
                    <h3 className="chart-title">Shot to Pin (30yd+)</h3>
                    <span className="chart-count">Total: {pinShotsFar.length}</span>
                  </div>

                  {/* 凡例 */}
                  <div className="pin-shot-legend">
                    <span className="legend-title">直前距離:</span>
                    <div className="legend-items">
                      <span className="legend-item"><span className="legend-dot" style={{ background: '#eab308' }}></span>30-50yd</span>
                      <span className="legend-item"><span className="legend-dot" style={{ background: '#f97316' }}></span>50-100yd</span>
                      <span className="legend-item"><span className="legend-dot" style={{ background: '#ef4444' }}></span>100-150yd</span>
                      <span className="legend-item"><span className="legend-dot" style={{ background: '#dc2626' }}></span>150-200yd</span>
                      <span className="legend-item"><span className="legend-dot" style={{ background: '#8b5cf6' }}></span>200yd+</span>
                    </div>
                  </div>

                  <div className="pin-shot-chart-wrapper">
                    <svg viewBox="-10 -10 220 220" className="pin-shot-svg">
                      {(() => {
                        // 統計画面と同じデザイン: 30yd固定スケール
                        const maxDist = 30;
                        const scale = 100 / maxDist;

                        const circles = [];
                        // 10yd, 20yd, 30yd の円を描画
                        const steps = [10, 20, 30];
                        for (const d of steps) {
                          const radius = d * scale;
                          const isLast = d === 30;
                          circles.push(
                            <g key={d}>
                              <circle cx="100" cy="100" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="1" />
                              {isLast && (
                                <text x="100" y={100 - radius - 2} textAnchor="middle" fontSize="10" fill="#94a3b8">
                                  30yd
                                </text>
                              )}
                            </g>
                          );
                        }

                        // Scale Bar (10yd)
                        const barDist = 10;
                        const barWidthPx = barDist * scale;
                        const barLabel = "10yd";

                        return (
                          <>
                            {circles}
                            {/* 十字線 */}
                            <line x1="100" y1="0" x2="100" y2="200" stroke="#e2e8f0" strokeWidth="1" />
                            <line x1="0" y1="100" x2="200" y2="100" stroke="#e2e8f0" strokeWidth="1" />

                            {/* Scale Bar */}
                            <g transform="translate(10, 190)">
                              <line x1="0" y1="0" x2={barWidthPx} y2="0" stroke="#64748b" strokeWidth="1.5" />
                              <line x1="0" y1="-3" x2="0" y2="3" stroke="#64748b" strokeWidth="1.5" />
                              <line x1={barWidthPx} y1="-3" x2={barWidthPx} y2="3" stroke="#64748b" strokeWidth="1.5" />
                              <text x={barWidthPx / 2} y="12" textAnchor="middle" fontSize="10" fill="#64748b" fontWeight="600">
                                {barLabel}
                              </text>
                            </g>

                            {/* ショットポイント */}
                            {pinShotsFar.map((shot: any, idx: number) => {
                              const isOutside = shot.distance > maxDist;
                              let plotX = shot.x;
                              let plotY = shot.y;
                              if (isOutside && shot.distance > 0) {
                                // 範囲外は33yd相当の場所に配置
                                const ratio = 33 / shot.distance;
                                plotX = shot.x * ratio;
                                plotY = shot.y * ratio;
                              }
                              const cx = 100 + plotX * scale;
                              const cy = 100 - plotY * scale;

                              // 半径を3px (統計画面の1.5px相当)
                              const radius = 3;

                              return (
                                <circle
                                  key={idx}
                                  cx={cx}
                                  cy={cy}
                                  r={radius}
                                  fill={isOutside ? 'transparent' : shot.color}
                                  stroke={isOutside ? '#9ca3af' : '#fff'}
                                  strokeWidth={isOutside ? '1.6' : '0.6'}
                                  strokeDasharray={isOutside ? '2,2' : 'none'}
                                  style={{ cursor: 'pointer' }}
                                  onClick={() => setSelectedPinShot(shot)}
                                />
                              );
                            })}
                          </>
                        );
                      })()}
                    </svg>
                  </div>

                  {/* 選択されたショットの詳細 */}
                  {selectedPinShot && selectedPinShot.fromDistance > 30 && (
                    <div className="selected-shot-detail">
                      <div className="detail-header">
                        <span className="detail-hole">Hole {selectedPinShot.hole}</span>
                        <span className="detail-shot">Shot {selectedPinShot.shot}</span>
                      </div>
                      <div className="detail-metrics">
                        <div className="metric">
                          <span className="label">Distance (yd)</span>
                          <span className="value">{selectedPinShot.distance.toFixed(1)}yd</span>
                        </div>
                        <div className="metric">
                          <span className="label">Angle</span>
                          <span className="value">{selectedPinShot.angle}°</span>
                        </div>
                        <div className="metric">
                          <span className="label">From</span>
                          <span className="value">{selectedPinShot.fromDistance ? selectedPinShot.fromDistance.toFixed(1) + 'yd' : '-'}</span>
                        </div>
                        <div className="metric">
                          <span className="label">SG</span>
                          <span className="value">{selectedPinShot.sg !== undefined ? (selectedPinShot.sg > 0 ? '+' : '') + Number(selectedPinShot.sg).toFixed(2) : '-'}</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Shot to Pin: 全距離 (動的スケール) */}
              {pinShotsData.length > 0 && (
                <div className="chart-card">
                  <div className="chart-header">
                    <h3 className="chart-title">Shot to Pin (全距離)</h3>
                    <span className="chart-count">Total: {pinShotsData.length}</span>
                  </div>

                  {/* 凡例 */}
                  <div className="pin-shot-legend">
                    <span className="legend-title">直前距離:</span>
                    <div className="legend-items">
                      <span className="legend-item"><span className="legend-dot" style={{ background: '#22c55e' }}></span>〜10yd</span>
                      <span className="legend-item"><span className="legend-dot" style={{ background: '#84cc16' }}></span>10-20yd</span>
                      <span className="legend-item"><span className="legend-dot" style={{ background: '#eab308' }}></span>20-50yd</span>
                      <span className="legend-item"><span className="legend-dot" style={{ background: '#f97316' }}></span>50-100yd</span>
                      <span className="legend-item"><span className="legend-dot" style={{ background: '#ef4444' }}></span>100-150yd</span>
                      <span className="legend-item"><span className="legend-dot" style={{ background: '#8b5cf6' }}></span>150yd+</span>
                    </div>
                  </div>

                  <div className="pin-shot-chart-wrapper">
                    <svg viewBox="-10 -10 220 220" className="pin-shot-svg">
                      {(() => {
                        // 統計画面と同じデザイン: 30yd固定スケール
                        const maxDist = 30;
                        const scale = 100 / maxDist;

                        const circles = [];
                        // 10yd, 20yd, 30yd の円を描画
                        const steps = [10, 20, 30];
                        for (const d of steps) {
                          const radius = d * scale;
                          const isLast = d === 30;
                          circles.push(
                            <g key={d}>
                              <circle cx="100" cy="100" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="1" />
                              {isLast && (
                                <text x="100" y={100 - radius - 2} textAnchor="middle" fontSize="10" fill="#94a3b8">
                                  30yd
                                </text>
                              )}
                            </g>
                          );
                        }

                        // Scale Bar (10yd)
                        const barDist = 10;
                        const barWidthPx = barDist * scale;
                        const barLabel = "10yd";

                        return (
                          <>
                            {circles}
                            {/* 十字線 */}
                            <line x1="100" y1="0" x2="100" y2="200" stroke="#e2e8f0" strokeWidth="1" />
                            <line x1="0" y1="100" x2="200" y2="100" stroke="#e2e8f0" strokeWidth="1" />

                            {/* Scale Bar */}
                            <g transform="translate(10, 190)">
                              <line x1="0" y1="0" x2={barWidthPx} y2="0" stroke="#64748b" strokeWidth="1.5" />
                              <line x1="0" y1="-3" x2="0" y2="3" stroke="#64748b" strokeWidth="1.5" />
                              <line x1={barWidthPx} y1="-3" x2={barWidthPx} y2="3" stroke="#64748b" strokeWidth="1.5" />
                              <text x={barWidthPx / 2} y="12" textAnchor="middle" fontSize="10" fill="#64748b" fontWeight="600">
                                {barLabel}
                              </text>
                            </g>

                            {/* ショットポイント */}
                            {pinShotsData.map((shot: any, idx: number) => {
                              const isOutside = shot.distance > maxDist;
                              let plotX = shot.x;
                              let plotY = shot.y;
                              if (isOutside && shot.distance > 0) {
                                // 範囲外は33yd相当の場所に配置
                                const ratio = 33 / shot.distance;
                                plotX = shot.x * ratio;
                                plotY = shot.y * ratio;
                              }
                              const cx = 100 + plotX * scale;
                              const cy = 100 - plotY * scale;

                              // 半径を3px (統計画面の1.5px相当)
                              const radius = 3;

                              return (
                                <circle
                                  key={idx}
                                  cx={cx}
                                  cy={cy}
                                  r={radius}
                                  fill={isOutside ? 'transparent' : shot.color}
                                  stroke={isOutside ? '#9ca3af' : '#fff'}
                                  strokeWidth={isOutside ? '1.6' : '0.6'}
                                  strokeDasharray={isOutside ? '2,2' : 'none'}
                                  style={{ cursor: 'pointer' }}
                                  onClick={() => setSelectedPinShot(shot)}
                                />
                              );
                            })}
                          </>
                        );
                      })()}
                    </svg>
                  </div>

                  {/* 選択されたショットの詳細 */}
                  {selectedPinShot && (
                    <div className="selected-shot-detail">
                      <div className="detail-header">
                        <span className="detail-hole">Hole {selectedPinShot.hole}</span>
                        <span className="detail-shot">Shot {selectedPinShot.shot}</span>
                      </div>
                      <div className="detail-metrics">
                        <div className="metric">
                          <span className="label">Distance (yd)</span>
                          <span className="value">{selectedPinShot.distance.toFixed(1)}yd</span>
                        </div>
                        <div className="metric">
                          <span className="label">Angle</span>
                          <span className="value">{selectedPinShot.angle}°</span>
                        </div>
                        <div className="metric">
                          <span className="label">From</span>
                          <span className="value">{selectedPinShot.fromDistance ? selectedPinShot.fromDistance.toFixed(1) + 'yd' : '-'}</span>
                        </div>
                        <div className="metric">
                          <span className="label">SG</span>
                          <span className="value">{selectedPinShot.sg !== undefined ? (selectedPinShot.sg > 0 ? '+' : '') + Number(selectedPinShot.sg).toFixed(2) : '-'}</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* レイアップショット棒グラフ (左右ブレ分布) */}
              {totalLayupShots > 0 && (
                <div className="chart-card">
                  <div className="chart-header">
                    <h3 className="chart-title">Layup Accuracy (Distribution)</h3>
                    <span className="chart-count">Total: {totalLayupShots}</span>
                  </div>
                  <div className="chart-container">
                    <ResponsiveContainer width="100%" height={scatterChartHeight}>
                      <BarChart
                        data={layupHistogramData}
                        margin={{ top: 20, right: 10, left: 0, bottom: 5 }}
                        onClick={(data) => {
                          if (data && data.activePayload && data.activePayload.length > 0) {
                            // ビン内のショットリストを表示するために選択状態にする
                            // ここでは最初のショットを表示するのではなく、リストを表示するUIが必要だが
                            // 簡易的にビン情報をセットする
                            setSelectedLayupShot(data.activePayload[0].payload);
                          }
                        }}
                      >
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 8 }} interval={1} height={30} />
                        <YAxis allowDecimals={false} width={20} tick={{ fontSize: 10 }} />
                        <Bar dataKey="count" cursor="pointer">
                          {layupHistogramData.map((entry, index) => (
                            <Cell
                              key={`cell-${index}`}
                              fill={entry.label === 'Center' ? '#10b981' : '#0ea5e9'}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  {/* 選択されたビンの詳細（ショットリスト） */}
                  {selectedLayupShot && selectedLayupShot.shots.length > 0 && (
                    <div className="selected-shot-detail">
                      <div className="detail-header">
                        <span className="detail-hole" style={{ color: '#334155' }}>{selectedLayupShot.label} Range</span>
                        <span className="detail-shot">{selectedLayupShot.count} shots</span>
                      </div>
                      <div className="shot-list-scroll">
                        {selectedLayupShot.shots.map((shot: any, idx: number) => (
                          <div key={idx} className="shot-list-item">
                            <span className="shot-id">H{shot.hole}-{shot.shot}</span>
                            <span className="shot-club-sm">{shot.club}</span>
                            <span className="shot-err">
                              {shot.lateralError > 0 ? 'R' : 'L'} {Math.abs(shot.lateralError).toFixed(1)}yd
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Main Content */}
        <div>
          {/* 18ホールサマリー表 */}
          <section id="rd-round-summary-panel" className="round-summary-panel">
            <div className="summary-table">
              {/* 前半 HOLE (1-9ホール) */}
              <div className="table-row front-hole">
                <div className="row-label">{round?.first_loop_name || '前半'}</div>
                {roundSummary.slice(0, 9).map(hole => {
                  const holeShotsCount = shots.filter(s => s.hole_number === hole.hole).length;
                  const isComplete = holeShotsCount > 0;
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
              <div className="table-row back-hole">
                <div className="row-label">{round?.second_loop_name || '後半'}</div>
                {roundSummary.slice(9, 18).map(hole => {
                  const holeShotsCount = shots.filter(s => s.hole_number === hole.hole).length;
                  const isComplete = holeShotsCount > 0;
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
            </div>

            {/* Current Hole Detail Panel */}
            <div className="hole-detail-panel">
              <div className="hole-header">
                <div className="hole-detail-title">
                  <span className="hole-num">{currentHole}</span>
                  <span className="hole-par">PAR {holeInfo?.par || 4}</span>
                </div>
                <div className="hole-stats">
                  {holeInfo?.yardage && (
                    <span className="stat-chip">{holeInfo.yardage}yd</span>
                  )}
                  {holeInfo && holeInfo.fairway_hit !== null && (
                    <span className={`stat-chip ${holeInfo.fairway_hit ? 'fairway-hit' : 'fairway-miss'}`}>
                      FW: {holeInfo.fairway_hit ? '○' : '×'}
                    </span>
                  )}
                  {holeInfo && holeInfo.gir !== null && (
                    <span className={`stat-chip ${holeInfo.gir ? 'gir' : 'no-gir'}`}>
                      GIR: {holeInfo.gir ? '○' : '×'}
                    </span>
                  )}
                </div>
              </div>

              {/* Shot History for Current Hole */}
              {holeShots.length > 0 && (
                <div className="shot-history-detail">
                  <h4>ショット履歴</h4>
                  {holeShots.map((shot, index) => {
                    const sgValue = typeof shot.sg_value === 'number' ? shot.sg_value : parseFloat(shot.sg_value);
                    const sgColorClass = Math.abs(sgValue) <= 0.24 ? 'black' : (sgValue > 0 ? 'positive' : sgValue < 0 ? 'negative' : 'neutral');
                    const nextShot = holeShots[index + 1];

                    return (
                      <div key={shot.id || `${shot.hole_number}-${shot.shot_number}`} className="shot-item-detail">
                        <div className="shot-number-simple">{shot.shot_number}</div>
                        <div className="shot-info">
                          <div className="shot-text-content">
                            <div className="shot-club">{shot.club}</div>
                            <div className="shot-details">
                              <span className="shot-distance">
                                {normalizeLie(shot.lie) === 'green'
                                  ? `${Math.round(shot.distance_remaining || 0)}ft`
                                  : `${Math.round(shot.distance_remaining || 0)}yd`
                                }
                              </span>
                              <span className="shot-lie">{shot.lie}</span>
                              {shot.penalty && shot.penalty !== '' && (
                                <span className="shot-penalty">{shot.penalty}</span>
                              )}
                              {/* レイアップ結果表示 (インライン) */}
                              {shot.ball_position && !shot.ball_position.isToPin && nextShot && (
                                <div className="layup-badge">
                                  <span className="layup-badge-label">→</span>
                                  <span className="layup-badge-value">{nextShot.lie}</span>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* to the pin 散布図表示 (右側に配置) */}
                          {shot.ball_position && shot.ball_position.isToPin && shot.ball_position.angle !== undefined && (
                            <div className="pin-shot-result">
                              <div className="pin-shot-diagram">
                                <svg viewBox="0 0 80 80" className="pin-diagram">
                                  {/* グリーンを模した背景 (半径を半分に: 38 -> 19) */}
                                  <circle cx="40" cy="40" r="19" fill="#f0fdf4" stroke="#dcfce7" strokeWidth="1" />

                                  {/* ピン（フラッグアイコン） */}
                                  <g transform="translate(34, 32) scale(0.5)">
                                    <path d="M12.5 2V22M12.5 2L20 7L12.5 12" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="#ef4444" />
                                  </g>

                                  {/* 角度と距離に基づくボール位置 */}
                                  {(() => {
                                    const angle = shot.ball_position!.angle!;
                                    // 結果の距離を計算
                                    let resultDistance = 0;
                                    let isOnGreen = false;

                                    if (nextShot) {
                                      resultDistance = nextShot.distance_remaining || 0;
                                      isOnGreen = normalizeLie(nextShot.lie) === 'green';
                                      if (isOnGreen) {
                                        resultDistance = resultDistance / 3; // ft -> yd
                                      }
                                    }

                                    // 配置ロジック: グリーン上なら半径の半分、それ以外なら半径の1.5倍
                                    const greenRadius = 19;
                                    const placementRadius = isOnGreen ? greenRadius / 2 : greenRadius * 1.5;

                                    const radian = (angle * Math.PI) / 180;
                                    const x = 40 + placementRadius * Math.sin(radian);
                                    const y = 40 - placementRadius * Math.cos(radian);

                                    return (
                                      <>
                                        {/* ボール */}
                                        <circle cx={x} cy={y} r="2.2" fill="#ffffff" stroke="#000000" strokeWidth="1" />

                                        {/* 距離ラベル */}
                                        <text
                                          x={x}
                                          y={y > 40 ? y + 10 : y - 6}
                                          textAnchor="middle"
                                          fontSize="8"
                                          fill="#1e293b"
                                          fontWeight="bold"
                                        >
                                          {resultDistance.toFixed(1)}yd
                                        </text>
                                      </>
                                    );
                                  })()}
                                </svg>
                              </div>
                            </div>
                          )}
                        </div>
                        <div className={`shot-sg ${sgColorClass}`}>
                          SG: {sgValue > 0 ? '+' : ''}{sgValue.toFixed(2)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Hole Statistics */}
              <div className="hole-statistics">
                <h4>ホール統計</h4>
                <div className="stats-grid">
                  <div className="stat-item">
                    <span className="stat-label">ストローク</span>
                    <span className="stat-value">{holeShots.length || '-'}</span>
                  </div>
                  <div className="stat-item">
                    <span className="stat-label">パー</span>
                    <span className="stat-value">{holeInfo?.par || 4}</span>
                  </div>
                  <div className="stat-item">
                    <span className="stat-label">スコア</span>
                    <span className="stat-value">
                      {holeShots.length > 0 ? getToParSymbol(holeShots.length - (holeInfo?.par || 4)) : '-'}
                    </span>
                  </div>
                  <div className="stat-item">
                    <span className="stat-label">SG合計</span>
                    <span className="stat-value">
                      {holeShots.length > 0
                        ? holeShots.reduce((sum, shot) => {
                          const sgValue = typeof shot.sg_value === 'number' ? shot.sg_value : parseFloat(shot.sg_value) || 0;
                          return sum + sgValue;
                        }, 0).toFixed(2)
                        : '-'
                      }
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* グループ共有モーダル */}
        <ShareToGroupModal
          isOpen={showGroupShareModal}
          onClose={() => setShowGroupShareModal(false)}
          roundId={roundId || ''}
          roundName={round?.round_name || ''}
          onShareSuccess={() => {
            toast.success('ラウンドをグループに共有しました！');
            setShowGroupShareModal(false);
          }}
        />

        {/* 公開設定警告モーダル */}
        {
          showVisibilityWarning && (
            <div className="modal-overlay" onClick={() => setShowVisibilityWarning(false)}>
              <div className="modal-content" onClick={(e) => e.stopPropagation()}>
                <div className="modal-header">
                  <h3>ラウンドを共有</h3>
                  <button className="modal-close" onClick={() => setShowVisibilityWarning(false)}>
                    <i className="bi bi-x-lg"></i>
                  </button>
                </div>
                <div className="modal-body">
                  <p>このラウンドは現在「非公開」に設定されています。</p>
                  <p>ゲストに共有するには、少なくとも「限定公開」に変更する必要があります。</p>
                  <div className="share-warning-card" role="alert" aria-live="polite">
                    <div className="share-warning-content">
                      <div className="share-warning-title">
                        <div className="share-warning-icon" aria-hidden>
                          {/* Inline SVG (custom) - use instead of default icon font */}
                          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <circle cx="12" cy="12" r="11" fill="#fef3c7" stroke="#fde68a" />
                            <path d="M12 7.5v5" stroke="#f59e0b" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
                            <circle cx="12" cy="16.2" r="0.9" fill="#f59e0b" />
                          </svg>
                        </div>
                        <span>注意</span>
                      </div>
                      <ul>
                        <li>共有リンクを持っている人は誰でも閲覧できます</li>
                        <li>再び「非公開」に変更すると、共有リンクは無効になります</li>
                        <li>元のラウンドIDは共有リンクには含まれません（セキュア）</li>
                      </ul>
                    </div>
                  </div>
                </div>
                <div className="modal-actions">
                  <button className="ghost-btn" onClick={() => setShowVisibilityWarning(false)}>
                    キャンセル
                  </button>
                  <button
                    className="primary-btn"
                    onClick={handleChangeToUnlisted}
                    disabled={isUpdatingVisibility}
                  >
                    {isUpdatingVisibility ? (
                      <>
                        <i className="bi bi-arrow-repeat spin"></i>
                        更新中...
                      </>
                    ) : (
                      '限定公開に変更して共有'
                    )}
                  </button>
                </div>
              </div>
            </div>
          )
        }

        {/* 共有モーダル */}
        {
          showShareModal && (
            <div className="modal-overlay" onClick={() => setShowShareModal(false)}>
              <div className="modal-content" onClick={(e) => e.stopPropagation()}>
                <div className="modal-header">
                  <h3>リンクで共有</h3>
                  <button className="modal-close" onClick={() => setShowShareModal(false)}>
                    <i className="bi bi-x-lg"></i>
                  </button>
                </div>

                <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
                  <div style={{ width: '100%', textAlign: 'center' }}>
                    <p style={{ margin: 0, fontSize: '0.9rem', color: '#64748b' }}>
                      このラウンドは現在「{round?.visibility === 'public' ? '公開' : '限定公開'}」です
                    </p>
                  </div>

                  {generatedShareUrl ? (
                    <div className="share-url-box">
                      {generatedShareUrl}
                    </div>
                  ) : (
                    <div className="loading-state">
                      <div className="loading-spinner"></div>
                      <div>URLを生成中...</div>
                    </div>
                  )}

                  <div style={{ fontSize: '0.8rem', color: '#ef4444', background: '#fef2f2', padding: '0.5rem', borderRadius: '4px', width: '100%' }}>
                    <strong>⚠️ 注意:</strong> 「非公開」にするとリンクは無効になります
                  </div>
                </div>

                <div className="modal-actions" style={{ flexDirection: 'column', gap: '0.75rem', marginTop: '1rem' }}>
                  <button
                    className="primary-btn"
                    onClick={handleCopyShareUrl}
                    disabled={!generatedShareUrl}
                    style={{ width: '100%', justifyContent: 'center', padding: '0.8rem' }}
                  >
                    <i className="bi bi-clipboard" style={{ marginRight: '8px' }}></i>
                    リンクをコピー
                  </button>

                  <button
                    className="ghost-btn"
                    onClick={() => {
                      setShowShareModal(false);
                      setShowQRCardModal(true);
                    }}
                    disabled={!generatedShareUrl}
                    style={{ width: '100%', justifyContent: 'center' }}
                  >
                    <i className="bi bi-qr-code" style={{ marginRight: '8px' }}></i>
                    QRコードを表示
                  </button>
                </div>
              </div>
            </div>
          )
        }

        {/* Instagram/Social Style QR Card Modal */}
        {showQRCardModal && (
          <div className="qr-card-overlay" onClick={() => setShowQRCardModal(false)}>
            <button className="qr-card-close-btn" onClick={() => setShowQRCardModal(false)}>
              <i className="bi bi-x-lg"></i>
            </button>
            <div className="qr-card" onClick={e => e.stopPropagation()}>
              <div className="qr-card-header">
                {/* SG Tracker Brand Mark (Replicated from Header) */}
                <div className="qr-brand-mark"></div>
                <div className="qr-brand-text">SG Tracker</div>
              </div>

              <div className="qr-round-info">
                <div className="qr-round-name-main">{round?.round_name}</div>
                <div className="qr-round-name-sub">のラウンド詳細はこちら</div>
              </div>

              <div className="qr-code-area">
                {generatedShareUrl && (
                  <QRCodeSVG
                    value={generatedShareUrl}
                    size={240}
                    level="H"
                    includeMargin={true}
                    imageSettings={{
                      src: "/SGTan.png",
                      x: undefined,
                      y: undefined,
                      height: 48,
                      width: 48,
                      excavate: true,
                    }}
                  />
                )}
              </div>

              <div className="qr-card-footer">
                <i className="bi bi-camera"></i>
                <span>Scan to View Round</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default RoundDetail;