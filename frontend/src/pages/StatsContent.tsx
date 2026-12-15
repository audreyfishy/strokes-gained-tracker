import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import {
  ResponsiveContainer,
  XAxis,
  YAxis,
  CartesianGrid,
  BarChart,
  Bar,
  Cell,
  LineChart,
  Line,
  Tooltip,
  Legend,
} from 'recharts';
import apiClient from '../lib/apiClient';
import SGRadarChart from '../components/SGRadarChart';
import SGTrendChart from '../components/SGTrendChart';
import CustomSelect from '../components/CustomSelect';
import { AVAILABLE_CLUBS } from '../components/ClubSelector';
import { normalizeLie } from '../utils/golfUtils';
import './Stats.css';
import './StatsExtra.css';
import './RoundDetail.css';
import useMediaQuery from '../hooks/useMediaQuery';

const SG_ROW_HEIGHT_DEFAULT = 22;
const SG_ROW_HEIGHT_COMPACT = 18;
const SG_CHART_TOP_DEFAULT = 12;
const SG_CHART_TOP_COMPACT = 8;
const SG_CHART_BOTTOM_PADDING_DEFAULT = 24;
const SG_CHART_BOTTOM_PADDING_COMPACT = 18;

type PeriodFilter =
  | 'last_30_days'
  | 'last_90_days'
  | 'this_year'
  | 'all'
  | 'custom';

interface StatsSummary {
  rounds_count: number;
  avg_score: number | null;
  avg_to_par: number | null;
  avg_putts: number | null;
  avg_sg_total: number | null;
  avg_sg_off_tee: number | null;
  avg_sg_approach: number | null;
  avg_sg_around_green: number | null;
  avg_sg_putting: number | null;
}

interface RoundSummary {
  id: string;
  round_name: string;
  course_name?: string;
  played_at: string;
  total_strokes: number;
  to_par: number;
  sg_total: number;
  sg_off_tee: number;
  sg_approach: number;
  sg_around_green: number;
  sg_putting: number;
  putts: number;
  fairways_hit: number;
  holes_played: number;
}

interface BallPosition {
  isToPin: boolean;
  angle?: number;
  offset?: number;
}

interface Shot {
  id?: string;
  round_id?: string;
  hole_number: number;
  shot_number: number;
  club: string;
  distance_remaining?: number | null;
  lie: string;
  penalty?: string;
  sg_value?: number | null;
  ball_position?: BallPosition | null;
  holed?: boolean;
}

interface DistanceSGRange {
  label: string;
  min: number;
  max: number;
  totalSG: number;
  count: number;
  category: 'tee' | 'approach' | 'putt';
}

interface PinShotPoint {
  x: number;
  y: number;
  hole: number;
  shot: number;
  distance: number;
  angle?: number;
  sg: number;
  fromDistance: number;
  roundId?: string;
  roundName?: string;
  playedAt?: string;
  color: string;
}

interface DistanceScatterGroup {
  label: string;
  min: number;
  max: number;
  data: PinShotPoint[];
}

interface HeatmapCell {
  x: number;
  y: number;
  count: number;
  avgSG: number;
  shots: PinShotPoint[];
}

interface PersonalReferencePoint {
  distance: number;
  lie: string;
  sg: number;
}

const getColorByFromDistance = (fromDistance: number): string => {
  if (fromDistance <= 10) return 'rgb(76, 175, 80)';
  if (fromDistance <= 20) return 'rgb(156, 204, 101)';
  if (fromDistance <= 30) return 'rgb(234, 179, 8)';
  if (fromDistance <= 50) return 'rgb(234, 179, 8)';
  if (fromDistance <= 100) return 'rgb(249, 115, 22)';
  if (fromDistance <= 150) return 'rgb(239, 68, 68)';
  if (fromDistance <= 200) return 'rgb(190, 68, 68)';
  return 'rgb(142, 68, 173)';
};

interface LayupShotDetail {
  roundId?: string;
  roundName?: string;
  hole: number;
  shot: number;
  club: string;
  lateralError: number;
  distance: number;
}

interface LayupHistogramBin {
  label: string;
  min: number;
  max: number;
  count: number;
  shots: LayupShotDetail[];
}

interface Filters {
  period: PeriodFilter;
  start_date: string;
  end_date: string;
  round_limit: string;
  course: string;
}

interface HandicapSummary {
  index?: string | null;
}

interface Leader {
  player: string;
  rank: number;
  sg_off_tee: number;
  sg_approach: number;
  sg_around_green: number;
  sg_putting: number;
  sg_total: number;
}

const PERIOD_LABELS: Record<PeriodFilter, string> = {
  last_30_days: '過去30日',
  last_90_days: '過去90日',
  this_year: '今年',
  all: '全期間',
  custom: 'カスタム',
};

const parseNumber = (value: number | string | null | undefined): number => {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const parsed = parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const formatSigned = (value: number | null | undefined, digits = 2): string => {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const rounded = Number(value.toFixed(digits));
  if (Math.abs(rounded) < Math.pow(10, -digits)) {
    return `±0.${'0'.repeat(Math.max(digits - 1, 0))}`;
  }
  const formatted = rounded.toFixed(digits);
  return rounded > 0 ? `+${formatted}` : formatted;
};

const formatPlain = (value: number | null | undefined, digits = 2): string => {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return value.toFixed(digits);
};

const createDistanceRanges = (): DistanceSGRange[] => {
  const ranges: DistanceSGRange[] = [];
  ranges.push({ label: 'Tee-off', min: 250, max: 999, totalSG: 0, count: 0, category: 'tee' });
  ranges.push({ label: '275yd+', min: 275, max: 999, totalSG: 0, count: 0, category: 'tee' });
  for (let dist = 250; dist >= 0; dist -= 25) {
    const min = dist;
    const max = dist + 24;
    ranges.push({ label: `${min}-${max}yd`, min, max, totalSG: 0, count: 0, category: 'approach' });
  }
  ranges.push({ label: 'パター', min: 0, max: 999, totalSG: 0, count: 0, category: 'putt' });
  return ranges;
};

interface PuttDistanceRange {
  label: string;
  minFt: number;
  maxFt: number;
  totalSG: number;
  count: number;
}

const createPuttDistanceRanges = (): PuttDistanceRange[] => [
  { label: '0-3ft', minFt: 0, maxFt: 3, totalSG: 0, count: 0 },
  { label: '4-6ft', minFt: 4, maxFt: 6, totalSG: 0, count: 0 },
  { label: '7-10ft', minFt: 7, maxFt: 10, totalSG: 0, count: 0 },
  { label: '11-15ft', minFt: 11, maxFt: 15, totalSG: 0, count: 0 },
  { label: '16-20ft', minFt: 16, maxFt: 20, totalSG: 0, count: 0 },
  { label: '21-25ft', minFt: 21, maxFt: 25, totalSG: 0, count: 0 },
  { label: '26-30ft', minFt: 26, maxFt: 30, totalSG: 0, count: 0 },
  { label: '31-40ft', minFt: 31, maxFt: 40, totalSG: 0, count: 0 },
  { label: '41-50ft', minFt: 41, maxFt: 50, totalSG: 0, count: 0 },
  { label: '51ft+', minFt: 51, maxFt: 999, totalSG: 0, count: 0 },
];

const calculatePuttDistanceSG = (shots: Shot[]): PuttDistanceRange[] => {
  const ranges = createPuttDistanceRanges();
  shots.forEach((shot) => {
    if (normalizeLie(shot.lie) !== 'green') return;
    const distanceFt = parseNumber(shot.distance_remaining);
    const sgValue = parseNumber(shot.sg_value);
    const range = ranges.find((r) => distanceFt >= r.minFt && distanceFt <= r.maxFt);
    if (range) {
      range.totalSG += sgValue;
      range.count += 1;
    }
  });
  return ranges;
};

const calculateDistanceBasedSG = (shots: Shot[]): DistanceSGRange[] => {
  const ranges = createDistanceRanges();
  shots.forEach((shot) => {
    const distance = parseNumber(shot.distance_remaining);
    const sgValue = parseNumber(shot.sg_value);
    if (normalizeLie(shot.lie) === 'green') {
      const puttRange = ranges.find((r) => r.label === 'パター');
      if (puttRange) { puttRange.totalSG += sgValue; puttRange.count += 1; }
      return;
    }
    if (shot.shot_number === 1 && distance >= 250) {
      const teeRange = ranges.find((r) => r.label === 'Tee-off');
      if (teeRange) { teeRange.totalSG += sgValue; teeRange.count += 1; }
      return;
    }
    if (distance >= 270) {
      const longRange = ranges.find((r) => r.label === '270y+');
      if (longRange) { longRange.totalSG += sgValue; longRange.count += 1; }
      return;
    }
    const range = ranges.find((r) => r.category === 'approach' && distance >= r.min && distance <= r.max);
    if (range) { range.totalSG += sgValue; range.count += 1; }
  });
  return ranges;
};

const buildPinShotsData = (shots: Shot[], roundLookup: Record<string, RoundSummary>): PinShotPoint[] => {
  const grouped: Record<string, Shot[]> = {};
  shots.forEach((shot) => {
    const roundId = shot.round_id || 'unknown';
    const key = `${roundId}-${shot.hole_number}`;
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(shot);
  });

  const data: PinShotPoint[] = [];
  Object.values(grouped).forEach((holeShots) => {
    const sorted = [...holeShots].sort((a, b) => a.shot_number - b.shot_number);
    sorted.forEach((shot, index) => {
      if (shot.lie === 'green' || shot.lie === 'グリーン') return;
      if (shot.ball_position?.isToPin && typeof shot.ball_position.angle === 'number') {
        const nextShot = sorted[index + 1];
        const resultDistance = nextShot ? parseNumber(nextShot.distance_remaining) : 0;
        const fromDistance = parseNumber(shot.distance_remaining);
        const angleRad = (shot.ball_position.angle * Math.PI) / 180;
        const x = resultDistance * Math.sin(angleRad);
        const y = resultDistance * Math.cos(angleRad);
        const roundData = roundLookup[shot.round_id || ''];
        data.push({
          x: Number(x.toFixed(2)),
          y: Number(y.toFixed(2)),
          hole: shot.hole_number,
          shot: shot.shot_number,
          distance: resultDistance,
          angle: shot.ball_position.angle,
          sg: parseNumber(shot.sg_value),
          fromDistance,
          roundId: shot.round_id,
          roundName: roundData?.round_name,
          playedAt: roundData?.played_at,
          color: getColorByFromDistance(fromDistance),
        });
      }
    });
  });
  return data;
};

const buildPinShotsByDistance = (pinShots: PinShotPoint[]): DistanceScatterGroup[] => {
  const groups: DistanceScatterGroup[] = [];
  const ranges = [];
  for (let i = 0; i < 300; i += 25) ranges.push({ min: i, max: i + 25 });
  ranges.push({ min: 300, max: 999 });
  ranges.forEach((range) => {
    const label = range.max === 999 ? `${range.min}yd+` : `${range.min}-${range.max}yd`;
    const data = pinShots.filter((shot) => shot.fromDistance >= range.min && shot.fromDistance < range.max);
    if (data.length > 0) groups.push({ label, min: range.min, max: range.max, data });
  });
  return groups;
};

const buildHeatmapData = (pinShots: PinShotPoint[]): HeatmapCell[] => {
  if (pinShots.length === 0) return [];
  const filteredShots = pinShots.filter((shot) => shot.sg > -3 && shot.sg < 3 && shot.distance < 100);
  if (filteredShots.length === 0) return [];
  const gridSize = 5;
  const gridExtent = 30;
  const gridMap: Map<string, HeatmapCell> = new Map();
  filteredShots.forEach((shot) => {
    const xIndex = Math.floor(shot.x / gridSize);
    const yIndex = Math.floor(shot.y / gridSize);
    const key = `${xIndex},${yIndex}`;
    if (!gridMap.has(key)) {
      gridMap.set(key, { x: xIndex, y: yIndex, count: 0, avgSG: 0, shots: [] });
    }
    const cell = gridMap.get(key)!;
    cell.shots.push(shot);
    cell.count += 1;
  });
  gridMap.forEach((cell) => {
    cell.avgSG = cell.shots.reduce((sum, s) => sum + s.sg, 0) / cell.count;
  });
  return Array.from(gridMap.values());
};

const buildLayupHistogramData = (shots: Shot[], roundLookup: Record<string, RoundSummary>): LayupHistogramBin[] => {
  const bins: LayupHistogramBin[] = [];
  bins.push({ label: 'L50+', min: -999, max: -47.5, count: 0, shots: [] });
  for (let val = 45; val >= 5; val -= 5) {
    bins.push({ label: `L${val}`, min: -(val + 2.5), max: -(val - 2.5), count: 0, shots: [] });
  }
  bins.push({ label: 'C', min: -2.5, max: 2.5, count: 0, shots: [] });
  for (let val = 5; val <= 45; val += 5) {
    bins.push({ label: `R${val}`, min: val - 2.5, max: val + 2.5, count: 0, shots: [] });
  }
  bins.push({ label: 'R50+', min: 47.5, max: 999, count: 0, shots: [] });

  const grouped: Record<string, Shot[]> = {};
  shots.forEach((shot) => {
    const roundId = shot.round_id || 'unknown';
    const key = `${roundId}-${shot.hole_number}`;
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(shot);
  });

  Object.values(grouped).forEach((holeShots) => {
    const sorted = [...holeShots].sort((a, b) => a.shot_number - b.shot_number);
    sorted.forEach((shot, index) => {
      if (shot.ball_position && shot.ball_position.isToPin === false && typeof shot.ball_position.offset === 'number') {
        let shotDistance = 0;
        const nextShot = sorted[index + 1];
        if (nextShot) {
          shotDistance = parseNumber(shot.distance_remaining) - parseNumber(nextShot.distance_remaining);
        } else {
          shotDistance = parseNumber(shot.distance_remaining);
        }
        if (shotDistance < 10) shotDistance = 10;
        const lateralError = shot.ball_position.offset;
        const bin = bins.find((b) => lateralError >= b.min && lateralError < b.max);
        if (bin) {
          bin.count += 1;
          bin.shots.push({
            roundId: shot.round_id,
            roundName: roundLookup[shot.round_id || '']?.round_name,
            hole: shot.hole_number,
            shot: shot.shot_number,
            club: shot.club,
            lateralError,
            distance: shotDistance,
          });
        }
      }
    });
  });
  return bins;
};

const applyPeriodFilter = (rounds: RoundSummary[], filters: Filters): RoundSummary[] => {
  if (!filters.period || filters.period === 'all') {
    return rounds;
  }
  const now = new Date();
  let startDate: Date | null = null;
  let endDate: Date | null = null;
  switch (filters.period) {
    case 'last_30_days':
      startDate = new Date(now);
      startDate.setDate(now.getDate() - 30);
      break;
    case 'last_90_days':
      startDate = new Date(now);
      startDate.setDate(now.getDate() - 90);
      break;
    case 'this_year':
      startDate = new Date(now.getFullYear(), 0, 1);
      break;
    case 'custom':
      if (filters.start_date && filters.end_date) {
        startDate = new Date(filters.start_date);
        endDate = new Date(filters.end_date);
        endDate.setHours(23, 59, 59, 999);
      }
      break;
  }
  return rounds.filter((round) => {
    const playedAt = new Date(round.played_at);
    if (startDate && playedAt < startDate) return false;
    if (endDate && playedAt > endDate) return false;
    return true;
  });
};

type StatsTab = 'summary' | 'distance' | 'accuracy';

const TABS: { key: StatsTab; label: string }[] = [
  { key: 'summary', label: '概要' },
  { key: 'distance', label: '距離別' },
  { key: 'accuracy', label: '精度' },
];

const StatsContent: React.FC = () => {
  const navigate = useNavigate();
  const [summary, setSummary] = useState<StatsSummary | null>(null);
  const [rounds, setRounds] = useState<RoundSummary[]>([]);
  const [shots, setShots] = useState<Shot[]>([]);
  const [loading, setLoading] = useState(true);
  const [personalCurve, setPersonalCurve] = useState<PersonalReferencePoint[]>([]);
  const isMobile = useMediaQuery('(max-width: 640px)');
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [selectedComparison, setSelectedComparison] = useState<string>('');
  const [handicap, setHandicap] = useState<HandicapSummary | null>(null);
  const [filters, setFilters] = useState<Filters>({
    period: 'all',
    start_date: '',
    end_date: '',
    round_limit: '10',
    course: 'all',
  });
  const [selectedDistanceRange, setSelectedDistanceRange] = useState<string>('all');
  const [selectedClubForAccuracy, setSelectedClubForAccuracy] = useState<string>('all');
  const [showAllStrokeBuckets, setShowAllStrokeBuckets] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<StatsTab>('summary');

  const [scatterFilters, setScatterFilters] = useState<Record<string, boolean>>({
    '25-50yd': true,
    '50-75yd': true,
    '75-100yd': true,
    '100-125yd': true,
    '125-150yd': true,
    '150-175yd': true,
    '175-200yd': true,
    '200yd+': true,
  });

  const [visibleLines, setVisibleLines] = useState({
    tee: true,
    fairway: true,
    rough: true,
    sand: false,
    recovery: false,
  });

  const toggleLine = (key: keyof typeof visibleLines) => {
    setVisibleLines((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const roundLookup = useMemo(() => {
    const lookup: Record<string, RoundSummary> = {};
    rounds.forEach((round) => { if (round.id) lookup[round.id] = round; });
    return lookup;
  }, [rounds]);

  const fetchLeaders = useCallback(async () => {
    try {
      const res = await apiClient.get('/rounds/stats/pga-leaders', { params: { season: 'default', limit: 10 } });
      const ls: Leader[] = res.data?.leaders || [];
      setLeaders(ls);
      setSelectedComparison((prev) => {
        if (prev && ls.some((item) => item.player === prev)) return prev;
        return '';
      });
    } catch (e) {
      console.error('Failed to fetch PGA leaders', e);
    }
  }, []);

  const fetchHandicap = useCallback(async () => {
    try {
      const res = await apiClient.get('/rounds/stats/handicap');
      setHandicap({ index: res.data?.handicap_index_display ?? null });
    } catch (e) {
      console.error('Failed to fetch handicap', e);
    }
  }, []);

  const fetchStats = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const limitValue = filters.round_limit === 'all' ? 1000 : parseInt(filters.round_limit, 10) || 10;

      const [summaryRes, roundsRes] = await Promise.all([
        apiClient.get('/rounds/stats/summary', { params: { limit: limitValue } }),
        apiClient.get('/rounds', { params: { limit: limitValue, status: 'completed' } }),
      ]);

      setSummary(summaryRes.data || null);
      const roundsData = roundsRes.data?.items ?? roundsRes.data ?? [];
      const normalizedRounds: RoundSummary[] = roundsData.map((round: any) => ({
        id: round.id,
        round_name: round.round_name,
        course_name: round.course_name,
        played_at: round.played_at,
        total_strokes: round.total_strokes,
        to_par: round.to_par,
        sg_total: parseNumber(round.sg_total),
        sg_off_tee: parseNumber(round.sg_off_tee),
        sg_approach: parseNumber(round.sg_approach),
        sg_around_green: parseNumber(round.sg_around_green),
        sg_putting: parseNumber(round.sg_putting),
        putts: round.putts || 0,
        fairways_hit: round.fairways_hit || 0,
        holes_played: round.holes_played || 0,
      }));

      let filteredRounds = applyPeriodFilter(normalizedRounds, filters);
      if (filters.round_limit !== 'all') filteredRounds = filteredRounds.slice(0, limitValue);
      setRounds(filteredRounds);

      if (filteredRounds.length === 0) {
        setShots([]);
        setPersonalCurve([]);
        return;
      }

      const roundIds = filteredRounds.map((r) => r.id);
      try {
        const batchRes = await apiClient.post('/rounds/shots/batch', roundIds);
        const shotsByRound: Record<string, any[]> = batchRes.data || {};
        const allShots: Shot[] = [];
        for (const round of filteredRounds) {
          const roundShots = shotsByRound[round.id] || [];
          for (const shot of roundShots) {
            allShots.push({
              id: shot.id,
              round_id: shot.round_id || round.id,
              hole_number: shot.hole_number,
              shot_number: shot.shot_number,
              club: shot.club,
              distance_remaining: parseNumber(shot.distance_remaining),
              lie: shot.lie,
              penalty: shot.penalty,
              sg_value: parseNumber(shot.sg_value),
              ball_position: shot.ball_position,
              holed: shot.holed,
            });
          }
        }
        setShots(allShots);
      } catch (batchErr) {
        console.error('Batch shots fetch failed, falling back to individual requests', batchErr);
        const shotArrays = await Promise.all(
          filteredRounds.map(async (round) => {
            try {
              const response = await apiClient.get(`/rounds/${round.id}/shots`);
              const roundShots = response.data || [];
              return roundShots.map((shot: any) => ({
                id: shot.id,
                round_id: shot.round_id || round.id,
                hole_number: shot.hole_number,
                shot_number: shot.shot_number,
                club: shot.club,
                distance_remaining: parseNumber(shot.distance_remaining),
                lie: shot.lie,
                penalty: shot.penalty,
                sg_value: parseNumber(shot.sg_value),
                ball_position: shot.ball_position,
                holed: shot.holed,
              }));
            } catch (roundError) {
              console.error('Failed to load shots for round', round.id, roundError);
              return [];
            }
          }),
        );
        setShots(shotArrays.flat());
      }

      try {
        const respCurve = await apiClient.get('/rounds/stats/personal-shots');
        if (respCurve.data && respCurve.data.curve) setPersonalCurve(respCurve.data.curve);
      } catch (err) {
        console.warn('Failed to fetch personal curve:', err);
      }
    } catch (err) {
      console.error('Failed to load stats', err);
      setError('統計データの取得に失敗しました');
      toast.error('統計データの取得に失敗しました');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchStats();
    fetchLeaders();
    fetchHandicap();
  }, [fetchStats, fetchLeaders, fetchHandicap]);

  const distanceBasedSG = useMemo(() => calculateDistanceBasedSG(shots), [shots]);
  const puttDistanceSG = useMemo(() => calculatePuttDistanceSG(shots), [shots]);
  const pinShotsData = useMemo(() => buildPinShotsData(shots, roundLookup), [shots, roundLookup]);
  const pinShotsByDistance = useMemo(() => buildPinShotsByDistance(pinShotsData), [pinShotsData]);

  const accuracyClubs = useMemo(() => {
    const clubsSet = new Set<string>();
    shots.forEach((s) => {
      if (s.ball_position && s.ball_position.isToPin === false && typeof s.ball_position.offset === 'number') {
        if (s.club) clubsSet.add(s.club);
      }
    });
    const orderMap = new Map(AVAILABLE_CLUBS.map((c, i) => [c.id, i]));
    return Array.from(clubsSet).sort((a, b) => {
      const ia = orderMap.get(a) ?? 999;
      const ib = orderMap.get(b) ?? 999;
      return ia - ib;
    });
  }, [shots]);

  const filteredPinShots = useMemo(() => {
    if (selectedDistanceRange === 'all') return pinShotsData;
    const group = pinShotsByDistance.find((g) => g.label === selectedDistanceRange);
    return group ? group.data : [];
  }, [pinShotsData, pinShotsByDistance, selectedDistanceRange]);

  const heatmapData = useMemo(() => buildHeatmapData(filteredPinShots), [filteredPinShots]);

  const heatmapExtent = useMemo(() => {
    if (heatmapData.length === 0) return { gridSize: 5, extent: 30 };
    const filteredShots = filteredPinShots.filter((shot) => shot.sg > -3 && shot.sg < 3 && shot.distance < 100);
    if (filteredShots.length === 0) return { gridSize: 5, extent: 30 };
    return { gridSize: 5, extent: 30 };
  }, [heatmapData, filteredPinShots]);

  const pinShotsNear = useMemo(() => pinShotsData.filter((p) => p.fromDistance <= 25), [pinShotsData]);
  const pinShotsFar = useMemo(() => {
    const farShots = pinShotsData.filter((p) => p.fromDistance > 25);
    return farShots.filter((p) => {
      if (p.fromDistance <= 50) return scatterFilters['25-50yd'];
      if (p.fromDistance <= 75) return scatterFilters['50-75yd'];
      if (p.fromDistance <= 100) return scatterFilters['75-100yd'];
      if (p.fromDistance <= 125) return scatterFilters['100-125yd'];
      if (p.fromDistance <= 150) return scatterFilters['125-150yd'];
      if (p.fromDistance <= 175) return scatterFilters['150-175yd'];
      if (p.fromDistance <= 200) return scatterFilters['175-200yd'];
      return scatterFilters['200yd+'];
    });
  }, [pinShotsData, scatterFilters]);

  const layupHistogramData = useMemo(() => {
    return buildLayupHistogramData(
      shots.filter((s) => {
        if (s.ball_position && s.ball_position.isToPin === false) {
          return selectedClubForAccuracy === 'all' || s.club === selectedClubForAccuracy;
        }
        return true;
      }),
      roundLookup,
    );
  }, [shots, roundLookup, selectedClubForAccuracy]);

  const totalLayupShots = useMemo(() => layupHistogramData.reduce((sum, bin) => sum + bin.count, 0), [layupHistogramData]);

  const trendRounds = useMemo(
    () =>
      rounds.map((round) => ({
        date: round.played_at,
        sgTotal: round.sg_total,
        sgOffTee: round.sg_off_tee,
        sgApproach: round.sg_approach,
        sgAroundGreen: round.sg_around_green,
        sgPutting: round.sg_putting,
      })),
    [rounds],
  );

  const isCompactViewport = useMediaQuery('(max-width: 420px)');
  const rowHeight = isCompactViewport ? SG_ROW_HEIGHT_COMPACT : SG_ROW_HEIGHT_DEFAULT;
  const chartTop = isCompactViewport ? SG_CHART_TOP_COMPACT : SG_CHART_TOP_DEFAULT;
  const chartBottomPadding = isCompactViewport ? SG_CHART_BOTTOM_PADDING_COMPACT : SG_CHART_BOTTOM_PADDING_DEFAULT;
  const gridTopOffset = isCompactViewport ? 4 : 6;
  const gridBottomExtra = isCompactViewport ? 6 : 10;
  const tickLabelOffset = isCompactViewport ? 20 : 28;
  const barYOffset = isCompactViewport ? 8 : 10;
  const valueYOffset = isCompactViewport ? 3 : 4;
  const labelFontSize = isCompactViewport ? 9 : 10;
  const chartLabelX = isCompactViewport ? 70 : 76;
  const chartAxisX = isCompactViewport ? 74 : 82;
  const chartWidth = isCompactViewport ? 232 : 248;
  const barHeight = isCompactViewport ? 14 : 18;
  const tickFontSize = Math.max(labelFontSize - 1, 7);
  const valueFontSize = Math.max(labelFontSize - 1, 7);

  const pgaBaseline = useMemo(() => {
    if (leaders.length === 0) return null;
    const totals = leaders.reduce(
      (acc, player) => {
        acc.offTee += player.sg_off_tee;
        acc.approach += player.sg_approach;
        acc.around += player.sg_around_green;
        acc.putting += player.sg_putting;
        return acc;
      },
      { offTee: 0, approach: 0, around: 0, putting: 0 },
    );
    const divisor = leaders.length;
    return {
      label: 'PGA平均',
      offTee: totals.offTee / divisor,
      approach: totals.approach / divisor,
      aroundGreen: totals.around / divisor,
      putting: totals.putting / divisor,
    };
  }, [leaders]);

  const selectedLeader = useMemo(
    () => leaders.find((player) => player.player === selectedComparison) || null,
    [leaders, selectedComparison],
  );

  const selectedPlayerData = useMemo(() => {
    if (!selectedLeader) return null;
    return {
      label: `${selectedLeader.rank}. ${selectedLeader.player}`,
      offTee: selectedLeader.sg_off_tee,
      approach: selectedLeader.sg_approach,
      aroundGreen: selectedLeader.sg_around_green,
      putting: selectedLeader.sg_putting,
    };
  }, [selectedLeader]);

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (filters.period === 'custom' && (!filters.start_date || !filters.end_date)) {
      toast.error('カスタム期間の開始日と終了日を入力してください');
      return;
    }
    fetchStats();
  };

  const distanceBasedChartHeight = chartTop + distanceBasedSG.length * rowHeight + chartBottomPadding;
  const puttChartHeight = chartTop + puttDistanceSG.length * rowHeight + chartBottomPadding;
  const totalPutts = puttDistanceSG.reduce((sum, r) => sum + r.count, 0);
  const roundsCount = summary?.rounds_count ?? rounds.length;
  const holesTracked = rounds.reduce((sum, round) => sum + (round.holes_played || 0), 0);
  const totalFairways = rounds.reduce((sum, round) => sum + (round.fairways_hit || 0), 0);

  const additionalStats = useMemo(() => {
    if (shots.length === 0 || rounds.length === 0) return null;
    const totalPenalties = shots.filter((s) => s.penalty && s.penalty !== '').length;
    const totalOBs = shots.filter((s) => s.sg_value === -2.0).length;
    const roundHoleMap: Map<string, Map<number, Shot[]>> = new Map();
    shots.forEach((shot) => {
      if (!shot.round_id) return;
      if (!roundHoleMap.has(shot.round_id)) roundHoleMap.set(shot.round_id, new Map());
      const holeMap = roundHoleMap.get(shot.round_id)!;
      if (!holeMap.has(shot.hole_number)) holeMap.set(shot.hole_number, []);
      holeMap.get(shot.hole_number)!.push(shot);
    });

    let totalScrambleOpportunities = 0;
    let totalScrambleSaves = 0;
    let totalParOnHoles = 0;
    let totalBogeyOnHoles = 0;
    let totalHolesForGIR = 0;

    roundHoleMap.forEach((holeMap) => {
      holeMap.forEach((holeShots) => {
        if (!holeShots || holeShots.length === 0) return;
        const sortedShots = [...holeShots].sort((a, b) => a.shot_number - b.shot_number);
        const teeShot = sortedShots.find((s) => s.shot_number === 1);
        const teeDistance = teeShot?.distance_remaining || 400;
        const par = teeDistance < 250 ? 3 : teeDistance > 470 ? 5 : 4;
        const puttsOnHole = holeShots.filter((s) => s.lie === 'Green' || s.lie === 'グリーン' || s.lie?.toLowerCase() === 'green').length;
        const nonPutts = holeShots.length - puttsOnHole;
        totalHolesForGIR++;
        if (nonPutts <= par - 2 && puttsOnHole > 0) totalParOnHoles++;
        if (nonPutts <= par - 1 && puttsOnHole > 0) totalBogeyOnHoles++;
        if (nonPutts > par - 2) {
          totalScrambleOpportunities++;
          const totalShotsOnHole = holeShots.length;
          if (totalShotsOnHole <= par) totalScrambleSaves++;
        }
      });
    });

    let sandSaveCount = 0;
    let sandSaveOpportunities = 0;
    roundHoleMap.forEach((holeMap, roundId) => {
      const round = rounds.find((r) => r.id === roundId);
      if (!round) return;
      holeMap.forEach((holeShots) => {
        const bunkerShot = holeShots.find((s) => normalizeLie(s.lie) === 'sand' && (s.distance_remaining || 0) <= 50);
        if (bunkerShot) {
          sandSaveOpportunities++;
          const teeShot = holeShots.find((s) => s.shot_number === 1);
          const teeDistance = teeShot?.distance_remaining || 400;
          const par = teeDistance < 250 ? 3 : teeDistance > 470 ? 5 : 4;
          if (holeShots.length <= par) sandSaveCount++;
        }
      });
    });

    const divisor = rounds.length;
    return {
      avgPenalties: totalPenalties / divisor,
      avgOBs: totalOBs / divisor,
      scrambleRate: totalScrambleOpportunities > 0 ? (totalScrambleSaves / totalScrambleOpportunities) * 100 : null,
      parOnRate: totalHolesForGIR > 0 ? (totalParOnHoles / totalHolesForGIR) * 100 : null,
      bogeyOnRate: totalHolesForGIR > 0 ? (totalBogeyOnHoles / totalHolesForGIR) * 100 : null,
      sandSaveRate: sandSaveOpportunities > 0 ? (sandSaveCount / sandSaveOpportunities) * 100 : null,
    };
  }, [shots, rounds]);

  const detailedStats = useMemo(() => {
    if (shots.length === 0) return null;
    const buckets: { label: string; min: number; max: number }[] = [];
    for (let i = 0; i < 600; i += 25) buckets.push({ label: `${i}-${i + 25}yd`, min: i, max: i + 25 });
    buckets.push({ label: '600yd+', min: 600, max: 9999 });
    const statsMap = new Map<string, { totalStrokes: number; count: number }>();
    buckets.forEach((b) => statsMap.set(b.label, { totalStrokes: 0, count: 0 }));
    const roundHoleMap = new Map<string, Map<number, Shot[]>>();
    shots.forEach((s) => {
      if (!s.round_id) return;
      if (!roundHoleMap.has(s.round_id)) roundHoleMap.set(s.round_id, new Map());
      const holeMap = roundHoleMap.get(s.round_id)!;
      if (!holeMap.has(s.hole_number)) holeMap.set(s.hole_number, []);
      holeMap.get(s.hole_number)!.push(s);
    });
    roundHoleMap.forEach((holeMap) => {
      holeMap.forEach((holeShots) => {
        const sortedShots = [...holeShots].sort((a, b) => a.shot_number - b.shot_number);
        const totalScore = sortedShots.length;
        sortedShots.forEach((shot) => {
          if (normalizeLie(shot.lie) === 'green') return;
          const dist = shot.distance_remaining || 0;
          if (dist <= 0) return;
          const strokesToHole = totalScore - shot.shot_number + 1;
          const bucket = buckets.find((b) => dist > b.min && dist <= b.max);
          if (bucket) {
            const stat = statsMap.get(bucket.label)!;
            stat.totalStrokes += strokesToHole;
            stat.count++;
          }
        });
      });
    });
    return {
      strokesByDistance: buckets
        .map((b) => {
          const stat = statsMap.get(b.label)!;
          return { label: b.label, avg: stat.count > 0 ? stat.totalStrokes / stat.count : null, count: stat.count };
        })
        .filter((d) => d.count > 0),
    };
  }, [shots]);

  const aggregatedMetrics = useMemo(() => {
    if (rounds.length === 0) return null;
    const fullRounds = rounds.filter((r) => (r.holes_played ?? 18) >= 18);
    const allRounds = rounds;
    const scoreMetricsTotals = fullRounds.reduce(
      (acc, round) => {
        acc.score += round.total_strokes || 0;
        acc.toPar += round.to_par || 0;
        acc.putts += round.putts || 0;
        return acc;
      },
      { score: 0, toPar: 0, putts: 0 },
    );
    const sgMetricsTotals = allRounds.reduce(
      (acc, round) => {
        acc.sgTotal += round.sg_total || 0;
        acc.sgOffTee += round.sg_off_tee || 0;
        acc.sgApproach += round.sg_approach || 0;
        acc.sgAround += round.sg_around_green || 0;
        acc.sgPutting += round.sg_putting || 0;
        return acc;
      },
      { sgTotal: 0, sgOffTee: 0, sgApproach: 0, sgAround: 0, sgPutting: 0 },
    );
    const fairwayTotals = fullRounds.reduce((acc, round) => { acc.fairways += round.fairways_hit || 0; return acc; }, { fairways: 0 });
    const scoreMetricsDivisor = fullRounds.length;
    const sgMetricsDivisor = allRounds.length;
    return {
      avgScore: scoreMetricsDivisor > 0 ? scoreMetricsTotals.score / scoreMetricsDivisor : 0,
      avgToPar: scoreMetricsDivisor > 0 ? scoreMetricsTotals.toPar / scoreMetricsDivisor : 0,
      avgPutts: scoreMetricsDivisor > 0 ? scoreMetricsTotals.putts / scoreMetricsDivisor : 0,
      avgSGTotal: sgMetricsDivisor > 0 ? sgMetricsTotals.sgTotal / sgMetricsDivisor : 0,
      avgSGOffTee: sgMetricsDivisor > 0 ? sgMetricsTotals.sgOffTee / sgMetricsDivisor : 0,
      avgSGApproach: sgMetricsDivisor > 0 ? sgMetricsTotals.sgApproach / sgMetricsDivisor : 0,
      avgSGAround: sgMetricsDivisor > 0 ? sgMetricsTotals.sgAround / sgMetricsDivisor : 0,
      avgSGPutting: sgMetricsDivisor > 0 ? sgMetricsTotals.sgPutting / sgMetricsDivisor : 0,
      avgFairwaysHit: scoreMetricsDivisor > 0 ? fairwayTotals.fairways / scoreMetricsDivisor : 0,
      avgFairwayRate: holesTracked > 0 ? fullRounds.reduce((sum, r) => sum + (r.fairways_hit || 0), 0) / holesTracked : null,
    } as const;
  }, [rounds, holesTracked]);

  const resolvedAvgScore = aggregatedMetrics?.avgScore ?? summary?.avg_score ?? null;
  const resolvedAvgToPar = aggregatedMetrics?.avgToPar ?? summary?.avg_to_par ?? null;
  const resolvedAvgPutts = aggregatedMetrics?.avgPutts ?? summary?.avg_putts ?? null;
  const resolvedAvgSGTotal = aggregatedMetrics?.avgSGTotal ?? summary?.avg_sg_total ?? null;
  const resolvedAvgSGOffTee = aggregatedMetrics?.avgSGOffTee ?? summary?.avg_sg_off_tee ?? null;
  const resolvedAvgSGApproach = aggregatedMetrics?.avgSGApproach ?? summary?.avg_sg_approach ?? null;
  const resolvedAvgSGAround = aggregatedMetrics?.avgSGAround ?? summary?.avg_sg_around_green ?? null;
  const resolvedAvgSGPutting = aggregatedMetrics?.avgSGPutting ?? summary?.avg_sg_putting ?? null;
  const resolvedAvgFairwaysHit = aggregatedMetrics?.avgFairwaysHit ?? (roundsCount > 0 ? totalFairways / roundsCount : null);
  const fairwayRate = aggregatedMetrics?.avgFairwayRate ?? (holesTracked > 0 ? totalFairways / holesTracked : null);
  const fairwayPct = typeof fairwayRate === 'number' ? `${Math.round(fairwayRate * 100)}%` : '—';

  const sgDescriptions: Record<string, string> = {
    'SG OTT': 'Off The Tee - ティーショットの良し悪し。ドライバーやフェアウェイウッドでのティーショットを評価。',
    'SG APP': 'Approach - アプローチショットの良し悪し。100yd以上のグリーンを狙うショットを評価。',
    'SG ARG': 'Around the Green - グリーン周りの良し悪し。50yd以内のアプローチやバンカーショットを評価。',
    'SG PUT': 'Putting - パッティングの良し悪し。グリーン上でのパット数を評価。',
  };

  const [openTooltip, setOpenTooltip] = useState<string | null>(null);

  const roundAvgRows: Array<{ label: React.ReactNode; value: React.ReactNode }> = [
    { label: 'スコア', value: <span>{formatPlain(resolvedAvgScore, 1)}</span> },
    ...(handicap?.index !== null && handicap?.index !== undefined
      ? [{
        label: (
          <>
            HDCP
            <button
              type="button"
              className="stats-inline-link-btn"
              onClick={() => navigate('/handicap')}
              title="ハンディキャップ詳細を表示"
              aria-label="ハンディキャップ詳細を表示"
            >
              <i className="bi bi-chevron-right" aria-hidden="true" />
            </button>
          </>
        ) as React.ReactNode,
        value: handicap.index as React.ReactNode,
      }]
      : []),
    { label: '対パー', value: formatSigned(resolvedAvgToPar, 1) },
    { label: 'パット', value: formatPlain(resolvedAvgPutts, 1) },
    { label: 'FW率', value: fairwayPct },
    { label: 'パーオン', value: additionalStats?.parOnRate != null ? `${Math.round(additionalStats.parOnRate)}%` : '—' },
    { label: 'ボギーオン', value: additionalStats?.bogeyOnRate != null ? `${Math.round(additionalStats.bogeyOnRate)}%` : '—' },
    { label: 'ヨセワン', value: additionalStats?.scrambleRate != null ? `${Math.round(additionalStats.scrambleRate)}%` : '—' },
    { label: 'サンドセーブ', value: additionalStats?.sandSaveRate != null ? `${Math.round(additionalStats.sandSaveRate)}%` : '—' },
    { label: 'ペナルティ', value: additionalStats?.avgPenalties != null ? formatPlain(additionalStats.avgPenalties, 2) : '—' },
    { label: 'OB', value: additionalStats?.avgOBs != null ? formatPlain(additionalStats.avgOBs, 2) : '—' },
  ];

  const sgRows: Array<{ label: string; value: string; tooltip?: string }> = [
    { label: 'SG合計', value: formatSigned(resolvedAvgSGTotal, 2) },
    { label: 'SG OTT', value: formatSigned(resolvedAvgSGOffTee, 2), tooltip: sgDescriptions['SG OTT'] },
    { label: 'SG APP', value: formatSigned(resolvedAvgSGApproach, 2), tooltip: sgDescriptions['SG APP'] },
    { label: 'SG ARG', value: formatSigned(resolvedAvgSGAround, 2), tooltip: sgDescriptions['SG ARG'] },
    { label: 'SG PUT', value: formatSigned(resolvedAvgSGPutting, 2), tooltip: sgDescriptions['SG PUT'] },
  ];

  const periodLabel =
    filters.period === 'custom'
      ? `${filters.start_date || '開始未設定'} ~ ${filters.end_date || '終了未設定'}`
      : PERIOD_LABELS[filters.period];

  const curveChartData = useMemo(() => {
    if (!personalCurve.length) return [];
    const bucketSize = 15;
    const distanceMap: Record<number, any> = {};
    const counts: Record<string, number> = {};
    personalCurve.forEach((pt) => {
      const d = pt.distance;
      if (d > 600) return;
      const bucket = Math.floor(d / bucketSize) * bucketSize;
      const lie = normalizeLie(pt.lie).toLowerCase();
      if (!distanceMap[bucket]) distanceMap[bucket] = { distance: bucket };
      const key = `${bucket}-${lie}`;
      if (!distanceMap[bucket][lie]) {
        distanceMap[bucket][lie] = pt.sg;
        counts[key] = 1;
      } else {
        distanceMap[bucket][lie] = (distanceMap[bucket][lie] * counts[key] + pt.sg) / (counts[key] + 1);
        counts[key]++;
      }
    });
    return Object.values(distanceMap).sort((a: any, b: any) => a.distance - b.distance);
  }, [personalCurve]);

  if (loading) {
    return (
      <div className="tracker-optimized stats-page">
        <div className="round-detail">
          <div className="loading-container">読み込み中...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="tracker-optimized stats-page">
      <div className="round-detail">
        <section className="stats-main" aria-labelledby="statsPageTitle">
          <div className="stats-grid">
            <form onSubmit={handleFilterSubmit} className="stats-filter stats-card" aria-label="統計フィルタ">
              <div className="stats-filter__grid">
                <div className="stats-filter__field">
                  <label htmlFor="statsPeriod">対象期間</label>
                  <CustomSelect
                    id="statsPeriod"
                    value={filters.period}
                    onChange={(value) => setFilters((prev) => ({ ...prev, period: value as PeriodFilter }))}
                    options={[
                      { value: 'last_30_days', label: '過去30日' },
                      { value: 'last_90_days', label: '過去90日' },
                      { value: 'this_year', label: '今年' },
                      { value: 'all', label: '全期間' },
                      { value: 'custom', label: 'カスタム' },
                    ]}
                  />
                </div>
                {filters.period === 'custom' && (
                  <>
                    <div className="stats-filter__field">
                      <label htmlFor="statsStartDate">開始日</label>
                      <input
                        type="date"
                        id="statsStartDate"
                        value={filters.start_date}
                        onChange={(e) => setFilters((prev) => ({ ...prev, start_date: e.target.value }))}
                      />
                    </div>
                    <div className="stats-filter__field">
                      <label htmlFor="statsEndDate">終了日</label>
                      <input
                        type="date"
                        id="statsEndDate"
                        value={filters.end_date}
                        onChange={(e) => setFilters((prev) => ({ ...prev, end_date: e.target.value }))}
                      />
                    </div>
                  </>
                )}
                <div className="stats-filter__field">
                  <label htmlFor="statsRoundLimit">対象ラウンド</label>
                  <CustomSelect
                    id="statsRoundLimit"
                    value={filters.round_limit}
                    onChange={(value) => setFilters((prev) => ({ ...prev, round_limit: value }))}
                    options={[
                      { value: '10', label: '最新10件' },
                      { value: '20', label: '最新20件' },
                      { value: '40', label: '最新40件' },
                      { value: 'all', label: '全て' },
                    ]}
                  />
                </div>
              </div>
              <div className="stats-filter__actions">
                <button type="submit" className="btn-primary">統計を更新</button>
              </div>
            </form>
          </div>

          {error && <div className="stats-error stats-card">{error}</div>}

          {/* Tab Navigation */}
          <div className="stats-tab-nav" role="tablist" aria-label="統計カテゴリ">
            {TABS.map((tab) => (
              <button
                key={tab.key}
                role="tab"
                aria-selected={activeTab === tab.key}
                className={`stats-tab-btn${activeTab === tab.key ? ' active' : ''}`}
                onClick={() => setActiveTab(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* ===== SUMMARY TAB ===== */}
          {activeTab === 'summary' && (
            <>
              <section className="stats-summary-panel stats-card" aria-label="集計サマリー">
                <header className="stats-summary-header-compact" id="statsPageTitle">
                  <h1>SGアナリティクス</h1>
                  <div className="stats-header-meta">
                    <span className="stats-period-badge">{periodLabel}</span>
                    <span className="stats-round-count-badge">{rounds.length}ラウンド</span>
                  </div>
                </header>

                <div className="summary-section">
                  <h2 className="summary-section-title">ラウンド平均</h2>
                  <dl className="summary-table-compact" aria-label="ラウンド平均指標">
                    {roundAvgRows.map((row, index) => (
                      <div key={index} className="summary-table__row">
                        <dt>{row.label}</dt>
                        <dd>{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>

                <div className="summary-section">
                  <h2 className="summary-section-title">ストロークスゲインド</h2>
                  <dl className="summary-table-compact" aria-label="SG指標">
                    {sgRows.map((row) => (
                      <div key={row.label} className="summary-table__row">
                        <dt>
                          {row.label}
                          {row.tooltip && (
                            <button
                              type="button"
                              className="tooltip-trigger"
                              onClick={() => setOpenTooltip(openTooltip === row.label ? null : row.label)}
                              aria-label={`${row.label}の説明を表示`}
                            >
                              ?
                            </button>
                          )}
                          {row.tooltip && openTooltip === row.label && (
                            <div className="tooltip-content">
                              {row.tooltip}
                              <button type="button" className="tooltip-close" onClick={() => setOpenTooltip(null)} aria-label="閉じる">
                                ×
                              </button>
                            </div>
                          )}
                        </dt>
                        <dd>{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </section>

              {(summary || rounds.length > 0) && (
                <section className="stats-section" aria-label="SG可視化">
                  <article className="chart-card stats-card">
                    <div className="chart-header">
                      <div>
                        <h3 className="chart-title">SG 4カテゴリ分析</h3>
                        <p className="chart-subtitle">各カテゴリのSG値をひと目で確認</p>
                      </div>
                    </div>
                    <div className="chart-container chart-container--full">
                      <SGRadarChart
                        sgOffTee={resolvedAvgSGOffTee ?? 0}
                        sgApproach={resolvedAvgSGApproach ?? 0}
                        sgAroundGreen={resolvedAvgSGAround ?? 0}
                        sgPutting={resolvedAvgSGPutting ?? 0}
                        pgaBaseline={pgaBaseline}
                        selectedPlayer={selectedPlayerData}
                      />
                    </div>
                    {leaders.length > 0 && (
                      <div className="chart-footer">
                        <div className="comparison-select">
                          <span>比較対象</span>
                          <CustomSelect
                            value={selectedComparison}
                            onChange={(value) => setSelectedComparison(value)}
                            options={[
                              { value: '', label: 'PGA平均' },
                              ...leaders.map((player) => ({
                                value: player.player,
                                label: `${player.rank}. ${player.player}`,
                              })),
                            ]}
                          />
                        </div>
                      </div>
                    )}
                  </article>
                </section>
              )}

              {trendRounds.length > 1 && (
                <section className="stats-section" aria-label="SGトレンド">
                  <article className="chart-card stats-card">
                    <div className="chart-header">
                      <div>
                        <h3 className="chart-title">SGトレンド</h3>
                        <p className="chart-subtitle">ラウンドごとの推移を確認</p>
                      </div>
                      <span className="chart-count">対象 {trendRounds.length} ラウンド</span>
                    </div>
                    <div className="chart-container chart-container--full">
                      <SGTrendChart rounds={trendRounds} showCategories />
                    </div>
                  </article>
                </section>
              )}
            </>
          )}

          {/* ===== DISTANCE TAB ===== */}
          {activeTab === 'distance' && (
            <section className="stats-distance stats-section" aria-label="距離別SG">
              <article className="chart-card stats-card">
                <div className="chart-header">
                  <h3 className="chart-title">残り距離ごとのSG</h3>
                  <span className="chart-count">サンプル {shots.length}</span>
                </div>
                {shots.length === 0 ? (
                  <p className="stats-empty">まだショット統計がありません。</p>
                ) : (
                  <div className="distance-sg-chart">
                    <svg
                      width="100%"
                      height={distanceBasedChartHeight}
                      viewBox={`0 0 340 ${distanceBasedChartHeight}`}
                      preserveAspectRatio="xMidYMid meet"
                      className="sg-bar-chart"
                    >
                      {(() => {
                        const maxAbsSG = Math.max(
                          0.5,
                          ...distanceBasedSG.map((range) => (range.count > 0 ? Math.abs(range.totalSG / range.count) : 0)),
                        );
                        const scale = Math.ceil(maxAbsSG * 1.2);
                        const axisX = chartAxisX;
                        const centerX = axisX + chartWidth / 2;
                        const gridStartY = chartTop - gridTopOffset;
                        const gridEndY = chartTop + (distanceBasedSG.length - 1) * rowHeight + gridBottomExtra;
                        const tickLabelY = gridEndY + tickLabelOffset;
                        const ticks: number[] = [];
                        const step = Math.max(1, Math.ceil(scale / 2.5));
                        for (let i = -scale; i <= scale; i += step) { if (i !== 0) ticks.push(i); }
                        ticks.unshift(0);
                        return (
                          <>
                            {distanceBasedSG.map((range, index) => {
                              const labelY = chartTop + index * rowHeight;
                              return (
                                <text key={`label-${range.label}`} x={chartLabelX} y={labelY} textAnchor="end" fontSize={labelFontSize} fill="#64748b" fontWeight="600">
                                  {range.label} ({range.count})
                                </text>
                              );
                            })}
                            <line x1={axisX} y1={gridStartY} x2={axisX} y2={gridEndY} stroke="#e2e8f0" strokeWidth="1" />
                            <line x1={centerX} y1={gridStartY} x2={centerX} y2={gridEndY} stroke="#e2e8f0" strokeWidth="1" />
                            {ticks.map((tick) => {
                              const x = centerX + (tick / scale) * (chartWidth / 2);
                              return (
                                <g key={`tick-${tick}`}>
                                  <line x1={x} y1={gridStartY} x2={x} y2={gridEndY} stroke="#f1f5f9" strokeWidth="1" />
                                  <text x={x} y={tickLabelY} textAnchor="middle" fontSize={tickFontSize} fill="#64748b">{tick > 0 ? `+${tick}` : tick}</text>
                                </g>
                              );
                            })}
                            {distanceBasedSG.map((range, index) => {
                              const labelY = chartTop + index * rowHeight;
                              const barY = labelY - barYOffset;
                              const valueY = labelY + valueYOffset;
                              const avgSG = range.count > 0 ? range.totalSG / range.count : 0;
                              const barWidth = (Math.abs(avgSG) * (chartWidth / 2)) / scale;
                              const barX = avgSG >= 0 ? centerX : centerX - barWidth;
                              const barColor = Math.abs(avgSG) <= 0.24 ? '#1f2937' : avgSG > 0 ? '#10b981' : '#ef4444';
                              return (
                                <g key={`bar-${range.label}`}>
                                  <rect x={barX} y={barY} width={barWidth} height={barHeight} fill={barColor} rx="2" />
                                  <text x={range.count > 0 ? (avgSG >= 0 ? barX + barWidth + 4 : barX - 4) : centerX} y={valueY} textAnchor={range.count > 0 ? (avgSG >= 0 ? 'start' : 'end') : 'middle'} fontSize={valueFontSize} fill="#374151" fontWeight="600">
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
                )}
              </article>

              <article className="chart-card stats-card">
                <div className="chart-header">
                  <h3 className="chart-title">グリーン上距離別SG</h3>
                  <span className="chart-count">サンプル {totalPutts}</span>
                </div>
                {totalPutts === 0 ? (
                  <p className="stats-empty">まだパットデータがありません。</p>
                ) : (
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
                        const axisX = chartAxisX;
                        const centerX = axisX + chartWidth / 2;
                        const gridStartY = chartTop - gridTopOffset;
                        const gridEndY = chartTop + (puttDistanceSG.length - 1) * rowHeight + gridBottomExtra;
                        const tickLabelY = gridEndY + tickLabelOffset;
                        const ticks: number[] = [];
                        const step = Math.max(1, Math.ceil(scale / 2.5));
                        for (let i = -scale; i <= scale; i += step) { if (i !== 0) ticks.push(i); }
                        ticks.unshift(0);
                        return (
                          <>
                            {puttDistanceSG.map((range, index) => {
                              const labelY = chartTop + index * rowHeight;
                              return (
                                <text key={`label-${range.label}`} x={chartLabelX} y={labelY} textAnchor="end" fontSize={labelFontSize} fill="#64748b" fontWeight="600">
                                  {range.label} ({range.count})
                                </text>
                              );
                            })}
                            <line x1={axisX} y1={gridStartY} x2={axisX} y2={gridEndY} stroke="#e2e8f0" strokeWidth="1" />
                            <line x1={centerX} y1={gridStartY} x2={centerX} y2={gridEndY} stroke="#e2e8f0" strokeWidth="1" />
                            {ticks.map((tick) => {
                              const x = centerX + (tick / scale) * (chartWidth / 2);
                              return (
                                <g key={`tick-${tick}`}>
                                  <line x1={x} y1={gridStartY} x2={x} y2={gridEndY} stroke="#f1f5f9" strokeWidth="1" />
                                  <text x={x} y={tickLabelY} textAnchor="middle" fontSize={tickFontSize} fill="#64748b">{tick > 0 ? `+${tick}` : tick}</text>
                                </g>
                              );
                            })}
                            {puttDistanceSG.map((range, index) => {
                              const labelY = chartTop + index * rowHeight;
                              const barY = labelY - barYOffset;
                              const valueY = labelY + valueYOffset;
                              const avgSG = range.count > 0 ? range.totalSG / range.count : 0;
                              const barWidth = (Math.abs(avgSG) * (chartWidth / 2)) / scale;
                              const barX = avgSG >= 0 ? centerX : centerX - barWidth;
                              const barColor = Math.abs(avgSG) <= 0.24 ? '#1f2937' : avgSG > 0 ? '#10b981' : '#ef4444';
                              return (
                                <g key={`bar-${range.label}`}>
                                  <rect x={barX} y={barY} width={barWidth} height={barHeight} fill={barColor} rx="2" />
                                  <text x={range.count > 0 ? (avgSG >= 0 ? barX + barWidth + 4 : barX - 4) : centerX} y={valueY} textAnchor={range.count > 0 ? (avgSG >= 0 ? 'start' : 'end') : 'middle'} fontSize={valueFontSize} fill="#374151" fontWeight="600">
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
                )}
              </article>

              {detailedStats && detailedStats.strokesByDistance.length > 0 && (
                <article className="chart-card stats-card">
                  <div
                    className="chart-header"
                    style={{ cursor: 'pointer', userSelect: 'none' }}
                    onClick={() => setShowAllStrokeBuckets(!showAllStrokeBuckets)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                      <div>
                        <h3 className="chart-title">
                          残り距離別平均ストローク
                          <span style={{ marginLeft: '8px', fontSize: '12px', color: '#3b82f6' }}>
                            {showAllStrokeBuckets ? '▲ 閉じる' : '▼ 展開して表示'}
                          </span>
                        </h3>
                        <p className="chart-subtitle">ホールアウトまでの平均打数（パット含む）</p>
                      </div>
                    </div>
                  </div>
                  {showAllStrokeBuckets && (
                    <div className="stats-table-container">
                      <table className="stats-basic-table">
                        <thead>
                          <tr><th>距離</th><th>平均打数</th><th>サンプル数</th></tr>
                        </thead>
                        <tbody>
                          {detailedStats.strokesByDistance.map((row) => (
                            <tr key={row.label}>
                              <td style={{ fontWeight: '600' }}>{row.label}</td>
                              <td style={{ fontWeight: 'bold', color: '#0f172a' }}>
                                {row.avg ? row.avg.toFixed(2) : '-'} <span style={{ fontSize: '0.8em', color: '#64748b' }}>打</span>
                              </td>
                              <td style={{ color: '#64748b' }}>{row.count}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </article>
              )}

              {curveChartData.length > 0 && (
                <section className="stats-section" aria-label="SG Performance Curve">
                  <article className="chart-card stats-card">
                    <div className="chart-header">
                      <div>
                        <h3 className="chart-title">SG Performance Curve</h3>
                        <p className="chart-subtitle">距離別のSGパフォーマンス（凡例クリックで表示切替）</p>
                      </div>
                      <span className="chart-count">対象 {personalCurve.length} ポイント</span>
                    </div>
                    <div className="chart-container chart-container--full">
                      <ResponsiveContainer width="100%" height={300}>
                        <LineChart data={curveChartData} margin={{ top: 20, right: 10, left: -15, bottom: 20 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                          <XAxis dataKey="distance" type="number" domain={[0, 'auto']} tickFormatter={(val) => `${val}y`} stroke="#94a3b8" fontSize={11} />
                          <YAxis stroke="#94a3b8" fontSize={11} width={50} />
                          <Tooltip formatter={(value: number) => value.toFixed(2)} labelFormatter={(label) => `${label} yd`} contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }} />
                          <Legend
                            onClick={(e) => { const key = e.dataKey as keyof typeof visibleLines; if (key && key in visibleLines) toggleLine(key); }}
                            wrapperStyle={{ cursor: 'pointer' }}
                            formatter={(value, entry) => {
                              const key = (entry as any).dataKey as keyof typeof visibleLines;
                              const isActive = visibleLines[key];
                              return <span style={{ color: isActive ? entry.color : '#ccc', textDecoration: isActive ? 'none' : 'line-through' }}>{value}</span>;
                            }}
                          />
                          <Line type="monotone" dataKey="tee" stroke="#3b82f6" strokeWidth={2} dot={false} name="Tee" connectNulls strokeOpacity={visibleLines.tee ? 1 : 0} />
                          <Line type="monotone" dataKey="fairway" stroke="#10b981" strokeWidth={2} dot={false} name="Fairway" connectNulls strokeOpacity={visibleLines.fairway ? 1 : 0} />
                          <Line type="monotone" dataKey="rough" stroke="#f59e0b" strokeWidth={2} dot={false} name="Rough" connectNulls strokeOpacity={visibleLines.rough ? 1 : 0} />
                          <Line type="monotone" dataKey="sand" stroke="#ef4444" strokeWidth={2} dot={false} name="Sand" connectNulls strokeOpacity={visibleLines.sand ? 1 : 0} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </article>
                </section>
              )}
            </section>
          )}

          {/* ===== ACCURACY TAB ===== */}
          {activeTab === 'accuracy' && (
            <section className="stats-section" aria-label="精度分析">
              {pinShotsNear.length > 0 && (
                <article className="chart-card stats-card">
                  <div className="chart-header">
                    <h3 className="chart-title">Shot to Pin (0-25yd)</h3>
                    <span className="chart-count">Total: {pinShotsNear.length}</span>
                  </div>
                  <div className="pin-shot-legend">
                    <span className="legend-title">直前距離:</span>
                    <div className="legend-items">
                      <span className="legend-item"><span className="legend-dot" style={{ background: 'rgb(76, 175, 80)' }}></span>〜10yd</span>
                      <span className="legend-item"><span className="legend-dot" style={{ background: 'rgb(156, 204, 101)' }}></span>10-20yd</span>
                      <span className="legend-item"><span className="legend-dot" style={{ background: 'rgb(234, 179, 8)' }}></span>20-25yd</span>
                    </div>
                  </div>
                  <div className="pin-shot-chart-wrapper">
                    <svg className="pin-shot-svg" viewBox="-5 -5 110 110" preserveAspectRatio="xMidYMid meet">
                      <circle cx="50" cy="50" r="16.67" fill="none" stroke="#e2e8f0" strokeWidth="0.5" />
                      <circle cx="50" cy="50" r="33.33" fill="none" stroke="#e2e8f0" strokeWidth="0.5" />
                      <circle cx="50" cy="50" r="50" fill="none" stroke="#e2e8f0" strokeWidth="0.5" />
                      <line x1="50" y1="0" x2="50" y2="100" stroke="#e2e8f0" strokeWidth="0.5" />
                      <line x1="0" y1="50" x2="100" y2="50" stroke="#e2e8f0" strokeWidth="0.5" />
                      <g transform="translate(5, 90)">
                        <line x1="0" y1="0" x2="25" y2="0" stroke="#64748b" strokeWidth="0.8" />
                        <line x1="0" y1="-1.5" x2="0" y2="1.5" stroke="#64748b" strokeWidth="0.8" />
                        <line x1="25" y1="-1.5" x2="25" y2="1.5" stroke="#64748b" strokeWidth="0.8" />
                        <text x="12.5" y="5" textAnchor="middle" fontSize="3.5" fill="#64748b" fontWeight="600">5yd</text>
                      </g>
                      {pinShotsNear.map((point, i) => {
                        const isOutside = point.distance > 10;
                        let plotX = point.x;
                        let plotY = point.y;
                        if (isOutside && point.distance > 0) {
                          const ratio = 11 / point.distance;
                          plotX = point.x * ratio;
                          plotY = point.y * ratio;
                        }
                        const cx = 50 + (plotX / 10) * 50;
                        const cy = 50 - (plotY / 10) * 50;
                        return (
                          <circle
                            key={i}
                            cx={cx}
                            cy={cy}
                            r="1.5"
                            fill={isOutside ? 'transparent' : point.color}
                            stroke={isOutside ? '#9ca3af' : '#fff'}
                            strokeWidth={isOutside ? '0.8' : '0.3'}
                            strokeDasharray={isOutside ? '1,1' : 'none'}
                          />
                        );
                      })}
                    </svg>
                  </div>
                </article>
              )}

              {pinShotsData.some((p) => p.fromDistance > 25) && (
                <article className="chart-card stats-card">
                  <div className="chart-header">
                    <h3 className="chart-title">Shot to Pin (25yd+)</h3>
                    <span className="chart-count">表示: {pinShotsFar.length} / 全: {pinShotsData.filter((p) => p.fromDistance > 25).length}</span>
                  </div>
                  <div className="pin-shot-legend-interactive">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginBottom: '8px' }}>
                      <span className="legend-title">表示フィルタ:</span>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          onClick={() => {
                            const newFilters = { ...scatterFilters };
                            Object.keys(newFilters).forEach((key) => (newFilters[key] = true));
                            setScatterFilters(newFilters);
                          }}
                          style={{ fontSize: '11px', color: '#3b82f6', background: 'none', border: '1px solid #3b82f6', borderRadius: '4px', padding: '2px 6px', cursor: 'pointer' }}
                        >
                          全読み込み
                        </button>
                        <button
                          onClick={() => {
                            const newFilters = { ...scatterFilters };
                            Object.keys(newFilters).forEach((key) => (newFilters[key] = false));
                            setScatterFilters(newFilters);
                          }}
                          style={{ fontSize: '11px', color: '#64748b', background: 'none', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '2px 6px', cursor: 'pointer' }}
                        >
                          全解除
                        </button>
                      </div>
                    </div>
                    <div className="legend-items">
                      {[
                        { key: '25-50yd', color: 'rgb(234, 179, 8)' },
                        { key: '50-75yd', color: 'rgb(240, 150, 20)' },
                        { key: '75-100yd', color: 'rgb(249, 115, 22)' },
                        { key: '100-125yd', color: 'rgb(244, 90, 40)' },
                        { key: '125-150yd', color: 'rgb(239, 68, 68)' },
                        { key: '150-175yd', color: 'rgb(215, 68, 68)' },
                        { key: '175-200yd', color: 'rgb(190, 68, 68)' },
                        { key: '200yd+', color: 'rgb(142, 68, 173)' },
                      ].map((item) => {
                        const isActive = scatterFilters[item.key];
                        return (
                          <label key={item.key} className="legend-item-checkbox" style={{ opacity: isActive ? 1 : 0.5 }}>
                            <input
                              type="checkbox"
                              checked={isActive}
                              onChange={(e) => setScatterFilters((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                              className="hidden-checkbox"
                            />
                            <span className="legend-dot" style={{ background: item.color, display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%', marginRight: '4px' }}></span>
                            <span style={{ textDecoration: isActive ? 'none' : 'line-through' }}>{item.key}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <div className="pin-shot-chart-wrapper">
                    <svg className="pin-shot-svg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
                      <circle cx="50" cy="50" r="16.67" fill="none" stroke="#e2e8f0" strokeWidth="0.5" />
                      <circle cx="50" cy="50" r="33.33" fill="none" stroke="#e2e8f0" strokeWidth="0.5" />
                      <circle cx="50" cy="50" r="50" fill="none" stroke="#e2e8f0" strokeWidth="0.5" />
                      <line x1="50" y1="0" x2="50" y2="100" stroke="#e2e8f0" strokeWidth="0.5" />
                      <line x1="0" y1="50" x2="100" y2="50" stroke="#e2e8f0" strokeWidth="0.5" />
                      <g transform="translate(5, 90)">
                        <line x1="0" y1="0" x2="16.67" y2="0" stroke="#64748b" strokeWidth="0.8" />
                        <line x1="0" y1="-1.5" x2="0" y2="1.5" stroke="#64748b" strokeWidth="0.8" />
                        <line x1="16.67" y1="-1.5" x2="16.67" y2="1.5" stroke="#64748b" strokeWidth="0.8" />
                        <text x="8.33" y="5" textAnchor="middle" fontSize="3.5" fill="#64748b" fontWeight="600">10yd</text>
                      </g>
                      {pinShotsFar.map((point, i) => {
                        const isOutside = point.distance > 30;
                        let plotX = point.x;
                        let plotY = point.y;
                        if (isOutside && point.distance > 0) {
                          const ratio = 31 / point.distance;
                          plotX = point.x * ratio;
                          plotY = point.y * ratio;
                        }
                        const cx = 50 + (plotX / 30) * 50;
                        const cy = 50 - (plotY / 30) * 50;
                        return (
                          <circle
                            key={i}
                            cx={cx}
                            cy={cy}
                            r="1.5"
                            fill={isOutside ? 'transparent' : point.color}
                            stroke={isOutside ? '#9ca3af' : '#fff'}
                            strokeWidth={isOutside ? '0.8' : '0.3'}
                            strokeDasharray={isOutside ? '1,1' : 'none'}
                          />
                        );
                      })}
                    </svg>
                  </div>
                </article>
              )}

              {pinShotsByDistance.length > 0 && heatmapData.length > 0 && (
                <article className="chart-card stats-card">
                  <div className="chart-header">
                    <h3 className="chart-title">Shot to Pin ヒートマップ (距離別)</h3>
                    <div className="heatmap-select-row">
                      <select
                        value={selectedDistanceRange}
                        onChange={(e) => setSelectedDistanceRange(e.target.value)}
                        className="heatmap-range-select"
                        style={{ padding: '4px 8px', borderRadius: '4px', border: '1px solid #d1d5db', fontSize: '14px', cursor: 'pointer' }}
                      >
                        <option value="all">全距離 ({pinShotsData.length})</option>
                        {pinShotsByDistance.map((group) => (
                          <option key={group.label} value={group.label}>{group.label} ({group.data.length})</option>
                        ))}
                      </select>
                      <span className="chart-count">Total: {filteredPinShots.length}</span>
                    </div>
                  </div>
                  <div className="pin-shot-chart-wrapper">
                    <svg className="pin-shot-svg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
                      {(() => {
                        const circles = [];
                        const extent = heatmapExtent.extent;
                        const step = 5;
                        for (let d = step; d <= extent; d += step) {
                          const radius = (d / extent) * 50;
                          circles.push(
                            <g key={d}>
                              <circle cx="50" cy="50" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="0.5" />
                              <text x="50" y={50 - radius - 1} textAnchor="middle" fontSize="3" fill="#94a3b8">{d}yd</text>
                            </g>
                          );
                        }
                        return circles;
                      })()}
                      <line x1="50" y1="0" x2="50" y2="100" stroke="#e2e8f0" strokeWidth="0.5" />
                      <line x1="0" y1="50" x2="100" y2="50" stroke="#e2e8f0" strokeWidth="0.5" />
                      {(() => {
                        const extent = heatmapExtent.extent;
                        const quarterDist = extent / 4;
                        const barWidth = (quarterDist / extent) * 50;
                        return (
                          <g transform="translate(5, 90)">
                            <line x1="0" y1="0" x2={barWidth} y2="0" stroke="#64748b" strokeWidth="0.8" />
                            <line x1="0" y1="-1.5" x2="0" y2="1.5" stroke="#64748b" strokeWidth="0.8" />
                            <line x1={barWidth} y1="-1.5" x2={barWidth} y2="1.5" stroke="#64748b" strokeWidth="0.8" />
                            <text x={barWidth / 2} y="5" textAnchor="middle" fontSize="3.5" fill="#64748b" fontWeight="600">{quarterDist.toFixed(1)}yd</text>
                          </g>
                        );
                      })()}
                      {heatmapData.map((cell, i) => {
                        const extent = heatmapExtent.extent;
                        const gridSize = heatmapExtent.gridSize;
                        const cellCenterX = (cell.x * gridSize) + (gridSize / 2);
                        const cellCenterY = (cell.y * gridSize) + (gridSize / 2);
                        const svgX = 50 + (cellCenterX / extent) * 50;
                        const svgY = 50 - (cellCenterY / extent) * 50;
                        const cellWidth = (gridSize / extent) * 50;
                        const maxCount = Math.max(...heatmapData.map((c) => c.count));
                        const intensity = cell.count / maxCount;
                        let color: string;
                        if (intensity >= 0.8) color = '#1e40af';
                        else if (intensity >= 0.6) color = '#3b82f6';
                        else if (intensity >= 0.4) color = '#60a5fa';
                        else if (intensity >= 0.2) color = '#93c5fd';
                        else color = '#dbeafe';
                        const opacity = Math.min(0.4 + intensity * 0.5, 0.9);
                        return (
                          <rect
                            key={i}
                            x={svgX - cellWidth / 2}
                            y={svgY - cellWidth / 2}
                            width={cellWidth}
                            height={cellWidth}
                            fill={color}
                            fillOpacity={opacity}
                            stroke="#fff"
                            strokeWidth="0.2"
                          >
                            <title>{`${cell.count}ショット\n平均SG: ${cell.avgSG.toFixed(2)}`}</title>
                          </rect>
                        );
                      })}
                    </svg>
                  </div>
                  <div style={{ textAlign: 'center', fontSize: '12px', color: '#64748b', marginTop: '8px' }}>
                    範囲: ±{heatmapExtent.extent.toFixed(0)}yd | グリッド: {heatmapExtent.gridSize}yd刻み
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginTop: '8px', fontSize: '11px', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><div style={{ width: '12px', height: '12px', backgroundColor: '#dbeafe', borderRadius: '2px' }}></div><span>非常に少ない</span></div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><div style={{ width: '12px', height: '12px', backgroundColor: '#93c5fd', borderRadius: '2px' }}></div><span>少ない</span></div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><div style={{ width: '12px', height: '12px', backgroundColor: '#60a5fa', borderRadius: '2px' }}></div><span>中程度</span></div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><div style={{ width: '12px', height: '12px', backgroundColor: '#3b82f6', borderRadius: '2px' }}></div><span>多い</span></div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><div style={{ width: '12px', height: '12px', backgroundColor: '#1e40af', borderRadius: '2px' }}></div><span>非常に多い</span></div>
                  </div>
                </article>
              )}

              {totalLayupShots > 0 && (
                <article className="chart-card stats-card">
                  <div className="chart-header" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <h3 className="chart-title">方向のバラつき (左右誤差)</h3>
                      <span className="chart-count" style={{ marginLeft: 'auto' }}>Total: {totalLayupShots}</span>
                    </div>
                    <div>
                      <select
                        value={selectedClubForAccuracy}
                        onChange={(e) => setSelectedClubForAccuracy(e.target.value)}
                        style={{ padding: '4px 8px', borderRadius: '4px', border: '1px solid #d1d5db', fontSize: '14px', cursor: 'pointer', width: '150px' }}
                      >
                        <option value="all">全番手</option>
                        {accuracyClubs.map((club) => (<option key={club} value={club}>{club}</option>))}
                      </select>
                    </div>
                  </div>
                  <div className="chart-container">
                    <ResponsiveContainer width="100%" height={260}>
                      <BarChart data={layupHistogramData} margin={{ top: 20, right: 10, left: 0, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                        <XAxis dataKey="label" tick={{ fontSize: 9, fill: '#64748b' }} interval={2} />
                        <YAxis allowDecimals={false} width={25} tick={{ fontSize: 10, fill: '#64748b' }} />
                        <Bar dataKey="count">
                          {layupHistogramData.map((entry, index) => (<Cell key={`cell-${index}`} fill="#0ea5e9" />))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </article>
              )}
            </section>
          )}
        </section>
      </div>
    </div>
  );
};

export default StatsContent;
