import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import apiClient from '../lib/apiClient';
import { normalizeLie } from '../utils/golfUtils';
import './AdminUserDetail.css';

interface Round {
  id: string;
  round_name: string;
  played_at: any;
  total_strokes: number;
  course_id?: string;
}

interface Shot {
  id: string;
  hole_number: number;
  shot_number: number;
  club: string;
  distance_remaining?: number;
  lie: string;
  penalty: string;
  holed: boolean;
  sg_value?: number;
}

interface Journal {
  id: string;
  title: string;
  content: string;
  tags: string[];
  created_at: any;
  round_id?: string;
}

interface HoleSummary {
  hole_number: number;
  strokes: number;
  par: number;
  shots: Shot[];
}

interface ExpandedHoles {
  [key: string]: boolean;
}

interface EditingScore {
  [key: string]: number;  // key: "roundId-holeNumber", value: new score
}

export default function AdminUserDetail() {
  const { userId } = useParams<{ userId: string }>();
  const [rounds, setRounds] = useState<Round[]>([]);
  const [journals, setJournals] = useState<Journal[]>([]);
  const [selectedRoundId, setSelectedRoundId] = useState<string | null>(null);
  const [shots, setShots] = useState<Shot[]>([]);
  const [loading, setLoading] = useState(true);
  const [shotsLoading, setShotsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'rounds' | 'journals'>('rounds');
  const [expandedHoles, setExpandedHoles] = useState<ExpandedHoles>({});
  const [editingScore, setEditingScore] = useState<EditingScore>({});

  useEffect(() => {
    if (userId) {
      fetchUserData();
    }
  }, [userId]);

  const fetchUserData = async () => {
    setLoading(true);
    try {
      const [roundsRes, journalsRes] = await Promise.all([
        apiClient.get(`/0879b553-2792-44e7-866f-b8ed1f0eab06/admin/users/${userId}/rounds`),
        apiClient.get(`/0879b553-2792-44e7-866f-b8ed1f0eab06/admin/users/${userId}/journals`),
      ]);
      setRounds(roundsRes.data.rounds);
      setJournals(journalsRes.data.journals);
    } catch (error: any) {
      console.error('データ取得エラー:', error);
      toast.error('データの取得に失敗しました');
    } finally {
      setLoading(false);
    }
  };

  const fetchShots = async (roundId: string) => {
    if (selectedRoundId === roundId) {
      setSelectedRoundId(null);
      setShots([]);
      return;
    }

    setShotsLoading(true);
    try {
      const response = await apiClient.get(
        `/0879b553-2792-44e7-866f-b8ed1f0eab06/admin/users/${userId}/rounds/${roundId}/shots`
      );
      setShots(response.data.shots);
      setSelectedRoundId(roundId);
    } catch (error: any) {
      console.error('ショット取得エラー:', error);
      toast.error('ショットデータの取得に失敗しました');
    } finally {
      setShotsLoading(false);
    }
  };

  const formatDate = (date: any) => {
    if (!date) return '-';
    try {
      const d = date.toDate ? date.toDate() : new Date(date);
      return d.toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' });
    } catch {
      return '-';
    }
  };

  const getHoleSummaries = (shots: Shot[]): HoleSummary[] => {
    const grouped: { [key: number]: Shot[] } = {};
    shots.forEach(shot => {
      if (!grouped[shot.hole_number]) {
        grouped[shot.hole_number] = [];
      }
      grouped[shot.hole_number].push(shot);
    });

    return Object.entries(grouped)
      .map(([holeNum, holeShots]) => ({
        hole_number: parseInt(holeNum),
        strokes: holeShots.length,
        par: getPar(parseInt(holeNum)),
        shots: holeShots.sort((a, b) => a.shot_number - b.shot_number),
      }))
      .sort((a, b) => a.hole_number - b.hole_number);
  };

  const getPar = (holeNumber: number): number => {
    // デフォルトのPar（一般的なコース）
    // 将来的にはコース情報から取得
    if (holeNumber <= 9) {
      return [4, 4, 3, 5, 4, 4, 3, 4, 5][holeNumber - 1] || 4;
    } else {
      return [4, 3, 5, 4, 4, 4, 3, 4, 5][holeNumber - 10] || 4;
    }
  };

  const toggleHole = (roundId: string, holeNumber: number) => {
    const key = `${roundId}-${holeNumber}`;
    setExpandedHoles(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const getRoundStats = (holeSummaries: HoleSummary[]) => {
    const front9 = holeSummaries.filter(h => h.hole_number <= 9);
    const back9 = holeSummaries.filter(h => h.hole_number > 9 && h.hole_number <= 18);

    return {
      front9Total: front9.reduce((sum, h) => sum + h.strokes, 0),
      back9Total: back9.reduce((sum, h) => sum + h.strokes, 0),
      total: holeSummaries.reduce((sum, h) => sum + h.strokes, 0),
    };
  };

  const calculateRoundStatistics = (shots: Shot[], holeSummaries: HoleSummary[]) => {
    // ティーショット（Hole 1-18の最初のショット）を抽出
    const teeShots = holeSummaries
      .filter(h => [1, 2, 5, 8, 10, 13, 14, 15, 17].includes(h.hole_number)) // Par 4/5のホール
      .map(h => h.shots[0])
      .filter(s => s && normalizeLie(s.lie) === 'tee');

    // フェアウェイキープ率
    const fwHits = teeShots.filter(s => {
      const nextShot = shots.find(shot =>
        shot.hole_number === s.hole_number && shot.shot_number === s.shot_number + 1
      );
      return nextShot && normalizeLie(nextShot.lie) === 'fairway';
    }).length;
    const fwPercentage = teeShots.length > 0 ? (fwHits / teeShots.length) * 100 : 0;

    // パーオン率（Par3は1打目、Par4は2打目、Par5は3打目でグリーン）
    let parOnHoles = 0;
    let totalHoles = holeSummaries.length;
    holeSummaries.forEach(hole => {
      const par = hole.par;
      const targetShotNumber = par === 3 ? 1 : par === 4 ? 2 : 3;
      const greenShot = hole.shots.find(s =>
        s.shot_number === targetShotNumber && normalizeLie(s.lie) === 'green'
      );
      if (greenShot) parOnHoles++;
    });
    const parOnPercentage = totalHoles > 0 ? (parOnHoles / totalHoles) * 100 : 0;

    // 平均パット数
    const putts = shots.filter(s => s.club === 'PT');
    const avgPutts = holeSummaries.length > 0 ? putts.length / holeSummaries.length : 0;

    // Total SG
    const totalSG = shots.reduce((sum, s) => sum + (s.sg_value || 0), 0);

    return {
      fwPercentage: fwPercentage.toFixed(1),
      parOnPercentage: parOnPercentage.toFixed(1),
      avgPutts: avgPutts.toFixed(2),
      totalSG: totalSG.toFixed(2),
    };
  };

  const getTopShots = (shots: Shot[], isGood: boolean, limit: number = 10) => {
    return shots
      .filter(s => s.sg_value !== null && s.sg_value !== undefined)
      .sort((a, b) => isGood ? (b.sg_value! - a.sg_value!) : (a.sg_value! - b.sg_value!))
      .slice(0, limit);
  };

  const handleScoreEdit = (roundId: string, holeNumber: number, currentScore: number) => {
    const key = `${roundId}-${holeNumber}`;
    setEditingScore(prev => ({ ...prev, [key]: currentScore }));
  };

  const handleScoreSave = async (roundId: string, holeNumber: number) => {
    const key = `${roundId}-${holeNumber}`;
    const newScore = editingScore[key];

    if (!newScore || newScore < 1) {
      toast.error('無効なスコアです');
      return;
    }

    try {
      await apiClient.put(
        `/0879b553-2792-44e7-866f-b8ed1f0eab06/admin/users/${userId}/rounds/${roundId}/holes/${holeNumber}/score`,
        { strokes: newScore }
      );

      toast.success('スコアを更新しました');

      // スコア編集モードを終了
      setEditingScore(prev => {
        const updated = { ...prev };
        delete updated[key];
        return updated;
      });

      // ショットデータを再取得
      await fetchShots(roundId);
    } catch (error: any) {
      console.error('スコア更新エラー:', error);
      toast.error('スコアの更新に失敗しました');
    }
  };

  const handleScoreCancel = (roundId: string, holeNumber: number) => {
    const key = `${roundId}-${holeNumber}`;
    setEditingScore(prev => {
      const updated = { ...prev };
      delete updated[key];
      return updated;
    });
  };

  return (
    <div className="admin-user-detail-container">
      <div className="detail-header">
        <Link to="/0879b553-2792-44e7-866f-b8ed1f0eab06/admin/users" className="back-link">
          ← ユーザー一覧に戻る
        </Link>
        <h1>ユーザー詳細</h1>
      </div>

      <div className="tabs">
        <button
          className={`tab ${activeTab === 'rounds' ? 'active' : ''}`}
          onClick={() => setActiveTab('rounds')}
        >
          ラウンド履歴 ({rounds.length})
        </button>
        <button
          className={`tab ${activeTab === 'journals' ? 'active' : ''}`}
          onClick={() => setActiveTab('journals')}
        >
          日誌 ({journals.length})
        </button>
      </div>

      {loading ? (
        <div className="loading">読み込み中...</div>
      ) : (
        <>
          {activeTab === 'rounds' && (
            <div className="rounds-section">
              {rounds.length === 0 ? (
                <div className="no-data">ラウンド履歴がありません</div>
              ) : (
                <div className="rounds-list">
                  {rounds.map((round) => {
                    const isExpanded = selectedRoundId === round.id;
                    const holeSummaries = isExpanded ? getHoleSummaries(shots) : [];
                    const stats = isExpanded && holeSummaries.length > 0 ? getRoundStats(holeSummaries) : null;
                    const statistics = isExpanded && shots.length > 0 ? calculateRoundStatistics(shots, holeSummaries) : null;
                    const goodShots = isExpanded && shots.length > 0 ? getTopShots(shots, true, 10) : [];
                    const badShots = isExpanded && shots.length > 0 ? getTopShots(shots, false, 10) : [];

                    return (
                      <div key={round.id} className="round-card">
                        <div className="round-header" onClick={() => fetchShots(round.id)}>
                          <div className="round-info">
                            <h3>{round.round_name}</h3>
                            <p className="round-date">{formatDate(round.played_at)}</p>
                          </div>
                          <div className="round-summary">
                            <span className="total-strokes">{round.total_strokes}打</span>
                            <span className="expand-icon">{isExpanded ? '▼' : '▶'}</span>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="round-details">
                            {shotsLoading ? (
                              <div className="loading-small">読み込み中...</div>
                            ) : shots.length === 0 ? (
                              <div className="no-data">ショットデータがありません</div>
                            ) : (
                              <>
                                {/* Hole by Hole Summary Table */}
                                <div className="hole-by-hole-section">
                                  <div className="scorecard-header">
                                    <h4 className="course-name">{round.round_name}</h4>
                                    <p className="round-date-small">{formatDate(round.played_at)}</p>
                                  </div>
                                  <div className="hole-by-hole-table-container">
                                    <table className="hole-by-hole-table">
                                      <thead>
                                        <tr>
                                          <th>Hole</th>
                                          <th>Par</th>
                                          <th>距離</th>
                                          <th>スコア</th>
                                          <th>結果</th>
                                          <th>OB</th>
                                          <th>バンカー</th>
                                          <th>ペナルティ</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {holeSummaries.filter(h => h.hole_number <= 9).map(hole => {
                                          const scoreDiff = hole.strokes - hole.par;
                                          let scoreSymbol = '';

                                          if (scoreDiff <= -4) {
                                            scoreSymbol = '★';
                                          } else if (scoreDiff === -3) {
                                            scoreSymbol = '★';
                                          } else if (scoreDiff === -2) {
                                            scoreSymbol = '◎';
                                          } else if (scoreDiff === -1) {
                                            scoreSymbol = '○';
                                          } else if (scoreDiff === 0) {
                                            scoreSymbol = '-';
                                          } else if (scoreDiff === 1) {
                                            scoreSymbol = '△';
                                          } else if (scoreDiff === 2) {
                                            scoreSymbol = '□';
                                          } else if (scoreDiff === 3) {
                                            scoreSymbol = '+3';
                                          } else {
                                            scoreSymbol = `+${scoreDiff}`;
                                          }

                                          const teeShot = hole.shots[0];
                                          const distance = teeShot?.distance_remaining || '-';

                                          // Count OB, bunker, penalties
                                          const obCount = hole.shots.filter(s => s.penalty?.includes('OB')).length;
                                          const bunkerCount = hole.shots.filter(s => s.lie?.includes('バンカー')).length;
                                          const penaltyCount = hole.shots.filter(s => s.penalty && s.penalty !== '' && s.penalty !== '-').length;

                                          return (
                                            <tr key={hole.hole_number}>
                                              <td className="hole-number-cell">{hole.hole_number}</td>
                                              <td>{hole.par}</td>
                                              <td className="distance-cell">{distance !== '-' ? `${distance}y` : '-'}</td>
                                              <td className="score-number-cell">{hole.strokes}</td>
                                              <td className={`score-cell diff-${scoreDiff <= -3 ? 'albatross' : scoreDiff === -2 ? 'eagle' : scoreDiff === -1 ? 'birdie' : scoreDiff === 0 ? 'par' : scoreDiff === 1 ? 'bogey' : scoreDiff === 2 ? 'double' : 'triple'}`}>
                                                {scoreSymbol}
                                              </td>
                                              <td className="penalty-cell">{obCount > 0 ? obCount : '-'}</td>
                                              <td className="penalty-cell">{bunkerCount > 0 ? bunkerCount : '-'}</td>
                                              <td className="penalty-cell">{penaltyCount > 0 ? penaltyCount : '-'}</td>
                                            </tr>
                                          );
                                        })}
                                        <tr className="subtotal-row">
                                          <td className="subtotal-label">OUT</td>
                                          <td>{holeSummaries.filter(h => h.hole_number <= 9).reduce((sum, h) => sum + h.par, 0)}</td>
                                          <td className="subtotal-distance">
                                            {holeSummaries.filter(h => h.hole_number <= 9).reduce((sum, h) => {
                                              const teeShot = h.shots[0];
                                              return sum + (teeShot?.distance_remaining || 0);
                                            }, 0)}y
                                          </td>
                                          <td className="subtotal-value">{stats?.front9Total}</td>
                                          <td>-</td>
                                          <td className="subtotal-penalty">
                                            {holeSummaries.filter(h => h.hole_number <= 9).reduce((sum, h) => {
                                              return sum + h.shots.filter(s => s.penalty?.includes('OB')).length;
                                            }, 0) || '-'}
                                          </td>
                                          <td className="subtotal-penalty">
                                            {holeSummaries.filter(h => h.hole_number <= 9).reduce((sum, h) => {
                                              return sum + h.shots.filter(s => s.lie?.includes('バンカー')).length;
                                            }, 0) || '-'}
                                          </td>
                                          <td className="subtotal-penalty">
                                            {holeSummaries.filter(h => h.hole_number <= 9).reduce((sum, h) => {
                                              return sum + h.shots.filter(s => s.penalty && s.penalty !== '' && s.penalty !== '-').length;
                                            }, 0) || '-'}
                                          </td>
                                        </tr>
                                        {holeSummaries.filter(h => h.hole_number > 9 && h.hole_number <= 18).map(hole => {
                                          const scoreDiff = hole.strokes - hole.par;
                                          let scoreSymbol = '';

                                          if (scoreDiff <= -4) {
                                            scoreSymbol = '★';
                                          } else if (scoreDiff === -3) {
                                            scoreSymbol = '★';
                                          } else if (scoreDiff === -2) {
                                            scoreSymbol = '◎';
                                          } else if (scoreDiff === -1) {
                                            scoreSymbol = '○';
                                          } else if (scoreDiff === 0) {
                                            scoreSymbol = '-';
                                          } else if (scoreDiff === 1) {
                                            scoreSymbol = '△';
                                          } else if (scoreDiff === 2) {
                                            scoreSymbol = '□';
                                          } else if (scoreDiff === 3) {
                                            scoreSymbol = '+3';
                                          } else {
                                            scoreSymbol = `+${scoreDiff}`;
                                          }

                                          const teeShot = hole.shots[0];
                                          const distance = teeShot?.distance_remaining || '-';

                                          const obCount = hole.shots.filter(s => s.penalty?.includes('OB')).length;
                                          const bunkerCount = hole.shots.filter(s => s.lie?.includes('バンカー')).length;
                                          const penaltyCount = hole.shots.filter(s => s.penalty && s.penalty !== '' && s.penalty !== '-').length;

                                          return (
                                            <tr key={hole.hole_number}>
                                              <td className="hole-number-cell">{hole.hole_number}</td>
                                              <td>{hole.par}</td>
                                              <td className="distance-cell">{distance !== '-' ? `${distance}y` : '-'}</td>
                                              <td className="score-number-cell">{hole.strokes}</td>
                                              <td className={`score-cell diff-${scoreDiff <= -3 ? 'albatross' : scoreDiff === -2 ? 'eagle' : scoreDiff === -1 ? 'birdie' : scoreDiff === 0 ? 'par' : scoreDiff === 1 ? 'bogey' : scoreDiff === 2 ? 'double' : 'triple'}`}>
                                                {scoreSymbol}
                                              </td>
                                              <td className="penalty-cell">{obCount > 0 ? obCount : '-'}</td>
                                              <td className="penalty-cell">{bunkerCount > 0 ? bunkerCount : '-'}</td>
                                              <td className="penalty-cell">{penaltyCount > 0 ? penaltyCount : '-'}</td>
                                            </tr>
                                          );
                                        })}
                                        <tr className="subtotal-row">
                                          <td className="subtotal-label">IN</td>
                                          <td>{holeSummaries.filter(h => h.hole_number > 9 && h.hole_number <= 18).reduce((sum, h) => sum + h.par, 0)}</td>
                                          <td className="subtotal-distance">
                                            {holeSummaries.filter(h => h.hole_number > 9 && h.hole_number <= 18).reduce((sum, h) => {
                                              const teeShot = h.shots[0];
                                              return sum + (teeShot?.distance_remaining || 0);
                                            }, 0)}y
                                          </td>
                                          <td className="subtotal-value">{stats?.back9Total}</td>
                                          <td>-</td>
                                          <td className="subtotal-penalty">
                                            {holeSummaries.filter(h => h.hole_number > 9 && h.hole_number <= 18).reduce((sum, h) => {
                                              return sum + h.shots.filter(s => s.penalty?.includes('OB')).length;
                                            }, 0) || '-'}
                                          </td>
                                          <td className="subtotal-penalty">
                                            {holeSummaries.filter(h => h.hole_number > 9 && h.hole_number <= 18).reduce((sum, h) => {
                                              return sum + h.shots.filter(s => s.lie?.includes('バンカー')).length;
                                            }, 0) || '-'}
                                          </td>
                                          <td className="subtotal-penalty">
                                            {holeSummaries.filter(h => h.hole_number > 9 && h.hole_number <= 18).reduce((sum, h) => {
                                              return sum + h.shots.filter(s => s.penalty && s.penalty !== '' && s.penalty !== '-').length;
                                            }, 0) || '-'}
                                          </td>
                                        </tr>
                                        <tr className="total-row">
                                          <td className="total-label">Total</td>
                                          <td>{holeSummaries.reduce((sum, h) => sum + h.par, 0)}</td>
                                          <td className="total-distance">
                                            {holeSummaries.reduce((sum, h) => {
                                              const teeShot = h.shots[0];
                                              return sum + (teeShot?.distance_remaining || 0);
                                            }, 0)}y
                                          </td>
                                          <td className="total-value">{stats?.total}</td>
                                          <td>-</td>
                                          <td className="total-penalty">
                                            {holeSummaries.reduce((sum, h) => {
                                              return sum + h.shots.filter(s => s.penalty?.includes('OB')).length;
                                            }, 0) || '-'}
                                          </td>
                                          <td className="total-penalty">
                                            {holeSummaries.reduce((sum, h) => {
                                              return sum + h.shots.filter(s => s.lie?.includes('バンカー')).length;
                                            }, 0) || '-'}
                                          </td>
                                          <td className="total-penalty">
                                            {holeSummaries.reduce((sum, h) => {
                                              return sum + h.shots.filter(s => s.penalty && s.penalty !== '' && s.penalty !== '-').length;
                                            }, 0) || '-'}
                                          </td>
                                        </tr>
                                      </tbody>
                                    </table>
                                  </div>
                                </div>

                                {/* Statistics Summary */}
                                {statistics && (
                                  <div className="statistics-grid">
                                    <div className="stat-box">
                                      <div className="stat-title">FWキープ率</div>
                                      <div className="stat-big-value">{statistics.fwPercentage}%</div>
                                    </div>
                                    <div className="stat-box">
                                      <div className="stat-title">パーオン率</div>
                                      <div className="stat-big-value">{statistics.parOnPercentage}%</div>
                                    </div>
                                    <div className="stat-box">
                                      <div className="stat-title">平均パット</div>
                                      <div className="stat-big-value">{statistics.avgPutts}</div>
                                    </div>
                                    <div className="stat-box">
                                      <div className="stat-title">Total SG</div>
                                      <div className={`stat-big-value ${parseFloat(statistics.totalSG) >= 0 ? 'positive' : 'negative'}`}>
                                        {parseFloat(statistics.totalSG) >= 0 ? '+' : ''}{statistics.totalSG}
                                      </div>
                                    </div>
                                  </div>
                                )}

                                {/* Good Shots Top 10 */}
                                {goodShots.length > 0 && (
                                  <div className="shots-section">
                                    <h4 className="section-title good">GOOD SHOTS Top 10</h4>
                                    <div className="shots-compact-list">
                                      {goodShots.map((shot, idx) => (
                                        <div key={shot.id} className="shot-compact-item">
                                          <span className="shot-rank">#{idx + 1}</span>
                                          <span className="shot-hole">H{shot.hole_number}</span>
                                          <span className="shot-detail">{shot.club} {shot.lie} {shot.distance_remaining}y</span>
                                          <span className="sg-badge positive">+{shot.sg_value?.toFixed(2)}</span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                {/* Bad Shots Top 10 */}
                                {badShots.length > 0 && (
                                  <div className="shots-section">
                                    <h4 className="section-title bad">BAD SHOTS Top 10</h4>
                                    <div className="shots-compact-list">
                                      {badShots.map((shot, idx) => (
                                        <div key={shot.id} className="shot-compact-item">
                                          <span className="shot-rank">#{idx + 1}</span>
                                          <span className="shot-hole">H{shot.hole_number}</span>
                                          <span className="shot-detail">{shot.club} {shot.lie} {shot.distance_remaining}y</span>
                                          <span className="sg-badge negative">{shot.sg_value?.toFixed(2)}</span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                {/* Hole by Hole Details */}
                                <div className="holes-list">
                                  {holeSummaries.map((hole) => {
                                    const holeKey = `${round.id}-${hole.hole_number}`;
                                    const isHoleExpanded = expandedHoles[holeKey];

                                    return (
                                      <div key={hole.hole_number} className="hole-item">
                                        <div
                                          className="hole-summary"
                                          onClick={() => toggleHole(round.id, hole.hole_number)}
                                        >
                                          <span className="hole-label">Hole {hole.hole_number}</span>
                                          <span className="hole-par">Par {hole.par} / {hole.strokes}打</span>
                                          <span className="hole-expand-icon">{isHoleExpanded ? '▼' : '▶'}</span>
                                        </div>

                                        {isHoleExpanded && (
                                          <div className="shots-table-container">
                                            <table className="shots-table">
                                              <thead>
                                                <tr>
                                                  <th>#</th>
                                                  <th>クラブ</th>
                                                  <th>ライ</th>
                                                  <th>残距離</th>
                                                  <th>SG</th>
                                                  <th>備考</th>
                                                </tr>
                                              </thead>
                                              <tbody>
                                                {hole.shots.map((shot) => (
                                                  <tr key={shot.id}>
                                                    <td>{shot.shot_number}</td>
                                                    <td>{shot.club || '-'}</td>
                                                    <td>{shot.lie || '-'}</td>
                                                    <td>{shot.distance_remaining !== null && shot.distance_remaining !== undefined ? `${shot.distance_remaining}y` : '-'}</td>
                                                    <td>
                                                      {shot.sg_value !== null && shot.sg_value !== undefined && (
                                                        <span className={`sg-badge ${shot.sg_value >= 0 ? 'positive' : 'negative'}`}>
                                                          {shot.sg_value >= 0 ? '+' : ''}{shot.sg_value.toFixed(2)}
                                                        </span>
                                                      )}
                                                    </td>
                                                    <td>{shot.penalty || '-'}</td>
                                                  </tr>
                                                ))}
                                              </tbody>
                                            </table>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'journals' && (
            <div className="journals-section">
              {journals.length === 0 ? (
                <div className="no-data">日誌がありません</div>
              ) : (
                <div className="journals-list">
                  {journals.map((journal) => (
                    <div key={journal.id} className="journal-item">
                      <div className="journal-header">
                        <h3>{journal.title || '無題'}</h3>
                        <p className="journal-date">{formatDate(journal.created_at)}</p>
                      </div>
                      <div className="journal-content">
                        {journal.content}
                      </div>
                      {journal.tags && journal.tags.length > 0 && (
                        <div className="journal-tags">
                          {journal.tags.map((tag, idx) => (
                            <span key={idx} className="tag">{tag}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
