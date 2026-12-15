import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import apiClient from '../lib/apiClient';
import { useModal } from '../components/ModalContext';
import './HoleSetup.css';

interface HoleData {
  hole_number: number;
  par: number;
  yardage: number;
}

interface Round {
  id: string;
  course_name: string;
  first_loop_name?: string;
  second_loop_name?: string;
  holes_played: number;
  tee_name?: string;
}

export default function HoleSetup() {
  const { roundId } = useParams<{ roundId: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [round, setRound] = useState<Round | null>(null);
  const [holes, setHoles] = useState<HoleData[]>([]);
  const { showModal } = useModal();

  useEffect(() => {
    if (roundId) {
      loadRound();
    }
  }, [roundId]);

  const loadRound = async () => {
    try {
      const response = await apiClient.get(`/rounds/${roundId}`);
      const roundData = response.data;
      setRound(roundData);

      // ホールデータを初期化
      const initialHoles: HoleData[] = [];
      for (let i = 1; i <= roundData.holes_played; i++) {
        initialHoles.push({
          hole_number: i,
          par: 4, // デフォルトはパー4
          yardage: 0,
        });
      }
      setHoles(initialHoles);
    } catch (error) {
      console.error('Failed to load round:', error);
      toast.error('ラウンド情報の読み込みに失敗しました');
    } finally {
      setLoading(false);
    }
  };

  const updateHole = (index: number, field: 'par' | 'yardage', value: number) => {
    const newHoles = [...holes];
    newHoles[index] = { ...newHoles[index], [field]: value };
    setHoles(newHoles);
  };

  const handleSave = async () => {
    // 距離が0のホールがあるか確認
    const emptyYardages = holes.filter(h => h.yardage === 0);
    if (emptyYardages.length > 0) {
      showModal({
        title: '確認',
        message: `${emptyYardages.length}ホールの距離が未入力です。\nこのまま保存しますか？（後でTracker画面で入力できます）`,
        onConfirm: performSave,
        confirmText: '保存する',
        cancelText: 'キャンセル',
        type: 'warning'
      });
      return;
    }

    await performSave();
  };

  const performSave = async () => {
    try {
      setSaving(true);

      // 各ホールのデータをバックエンドに送信
      for (const hole of holes) {
        await apiClient.post(`/rounds/${roundId}/holes`, {
          hole_number: hole.hole_number,
          par: hole.par,
          strokes: 0, // 仮の値（Trackerで更新される）
          putts: 0,
        });

        // 最初のショット（ティーショット）を作成して距離を記録
        if (hole.yardage > 0) {
          await apiClient.post(`/rounds/${roundId}/shots`, {
            hole_number: hole.hole_number,
            shot_number: 1,
            lie: 'Tee',
            club: '',
            distance_remaining: hole.yardage,
            penalty: '',
            holed: false,
          });
        }
      }

      toast.success('ホール情報を保存しました');
      navigate(`/rounds/${roundId}/shots`);
    } catch (error) {
      console.error('Failed to save holes:', error);
      toast.error('保存に失敗しました');
    } finally {
      setSaving(false);
    }
  };

  const handleSkip = () => {
    navigate(`/rounds/${roundId}/tracker/new`);
  };

  const applyPreset = (preset: 'par3' | 'par4' | 'par5') => {
    const presets = {
      par3: { par: 3, yardage: 180 },
      par4: { par: 4, yardage: 380 },
      par5: { par: 5, yardage: 520 },
    };

    setHoles(holes.map((hole, i) => {
      const config = presets[preset];
      return {
        ...hole,
        par: config.par,
        yardage: config.yardage + (i % 3) * 10, // 少し変化をつける
      };
    }));
  };

  if (loading) {
    return (
      <div className="hole-setup">
        <p>読み込み中...</p>
      </div>
    );
  }

  if (!round) {
    return (
      <div className="hole-setup">
        <p>ラウンドが見つかりません</p>
      </div>
    );
  }

  const front9 = holes.filter(h => h.hole_number <= 9);
  const back9 = holes.filter(h => h.hole_number > 9);

  return (
    <div className="hole-setup">
      <div className="hole-setup-header">
        <h1>ホールセットアップ</h1>
        <p className="round-info">
          {round.course_name}
          {round.first_loop_name && ` - ${round.first_loop_name}`}
          {round.second_loop_name && ` / ${round.second_loop_name}`}
          {round.tee_name && ` (${round.tee_name})`}
        </p>
      </div>

      <div className="preset-buttons">
        <p>プリセット:</p>
        <button type="button" onClick={() => applyPreset('par3')} className="btn-preset">
          全てパー3 (180y)
        </button>
        <button type="button" onClick={() => applyPreset('par4')} className="btn-preset">
          全てパー4 (380y)
        </button>
        <button type="button" onClick={() => applyPreset('par5')} className="btn-preset">
          全てパー5 (520y)
        </button>
      </div>

      <div className="holes-grid">
        {front9.length > 0 && (
          <div className="holes-section">
            <h2>OUT</h2>
            <table className="holes-table">
              <thead>
                <tr>
                  <th>ホール</th>
                  <th>PAR</th>
                  <th>距離 (y)</th>
                </tr>
              </thead>
              <tbody>
                {front9.map((hole, index) => (
                  <tr key={hole.hole_number}>
                    <td className="hole-number">{hole.hole_number}</td>
                    <td>
                      <select
                        value={hole.par}
                        onChange={(e) => updateHole(index, 'par', parseInt(e.target.value))}
                        className="par-select"
                      >
                        <option value={3}>3</option>
                        <option value={4}>4</option>
                        <option value={5}>5</option>
                        <option value={6}>6</option>
                      </select>
                    </td>
                    <td>
                      <input
                        type="number"
                        value={hole.yardage || ''}
                        onChange={(e) => updateHole(index, 'yardage', parseInt(e.target.value) || 0)}
                        placeholder="0"
                        min="0"
                        max="850"
                        className="yardage-input"
                      />
                    </td>
                  </tr>
                ))}
                <tr className="totals-row">
                  <td><strong>OUT</strong></td>
                  <td><strong>{front9.reduce((sum, h) => sum + h.par, 0)}</strong></td>
                  <td><strong>{front9.reduce((sum, h) => sum + h.yardage, 0)}</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {back9.length > 0 && (
          <div className="holes-section">
            <h2>IN</h2>
            <table className="holes-table">
              <thead>
                <tr>
                  <th>ホール</th>
                  <th>PAR</th>
                  <th>距離 (y)</th>
                </tr>
              </thead>
              <tbody>
                {back9.map((hole, index) => (
                  <tr key={hole.hole_number}>
                    <td className="hole-number">{hole.hole_number}</td>
                    <td>
                      <select
                        value={hole.par}
                        onChange={(e) => updateHole(9 + index, 'par', parseInt(e.target.value))}
                        className="par-select"
                      >
                        <option value={3}>3</option>
                        <option value={4}>4</option>
                        <option value={5}>5</option>
                        <option value={6}>6</option>
                      </select>
                    </td>
                    <td>
                      <input
                        type="number"
                        value={hole.yardage || ''}
                        onChange={(e) => updateHole(9 + index, 'yardage', parseInt(e.target.value) || 0)}
                        placeholder="0"
                        min="0"
                        max="850"
                        className="yardage-input"
                      />
                    </td>
                  </tr>
                ))}
                <tr className="totals-row">
                  <td><strong>IN</strong></td>
                  <td><strong>{back9.reduce((sum, h) => sum + h.par, 0)}</strong></td>
                  <td><strong>{back9.reduce((sum, h) => sum + h.yardage, 0)}</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="totals-summary">
        <h3>合計</h3>
        <p>
          <strong>PAR:</strong> {holes.reduce((sum, h) => sum + h.par, 0)} |
          <strong> 総距離:</strong> {holes.reduce((sum, h) => sum + h.yardage, 0)} yards
        </p>
      </div>

      <div className="action-buttons">
        <button
          type="button"
          onClick={handleSkip}
          className="btn-secondary"
          disabled={saving}
        >
          スキップ（後で入力）
        </button>
        <button
          type="button"
          onClick={handleSave}
          className="btn-primary"
          disabled={saving}
        >
          {saving ? '保存中...' : '保存してTrackerへ'}
        </button>
      </div>
    </div>
  );
}

