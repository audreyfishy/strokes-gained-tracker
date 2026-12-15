import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import apiClient from '../lib/apiClient';
import 'bootstrap-icons/font/bootstrap-icons.css';
import './GroupScoreTaking.css';

interface GroupInfo {
  id: string;
  name: string;
  description?: string;
  owner_id: string;
  created_at?: string;
}

interface GroupMember {
  id?: string;
  user_id: string;
  display_name?: string;
  email?: string;
  role?: string;
  student_number?: number;
  school_year?: number;
  grade?: number;
  exclude_from_rankings?: boolean;
}

interface GroupRound {
  id: string;
  user_id: string;
  user_name: string;
  played_at: string;
  course_id?: string;
  round_name?: string;
  course_name?: string;
  total_strokes?: number;
  to_par?: number;
  status: string;
  is_competition: boolean;
}

interface RoundSlot {
  key: string;
  date: string;
  courseId: string;
  courseName: string;
  label: string;
  roundCount: number;
}

interface MemberRow {
  userId: string;
  label: string;
  excluded: boolean;
  values: Array<number | null>;
  count: number;
  total: number | null;
  average: number | null;
  variance: number | null;
  stdDev: number | null;
  best: number | null;
  worst: number | null;
  median: number | null;
  range: number | null;
}

type ScreenStep = 'search' | 'report';

interface PersistedState {
  startDate?: string;
  endDate?: string;
  memberQuery?: string;
  courseQuery?: string;
  selectedMemberIds?: string[];
  selectedSlotKeys?: string[];
  step?: ScreenStep;
  startDateInput?: string;
  endDateInput?: string;
  roundSelectionReady?: boolean;
}

const normalizeMembers = (memberList: GroupMember[]): GroupMember[] => {
  const map = new Map<string, GroupMember>();

  memberList.forEach((member, index) => {
    const existing = map.get(member.user_id);
    if (!existing) {
      map.set(member.user_id, {
        ...member,
        id: member.id || `${member.user_id}:${index}`,
      });
      return;
    }

    map.set(member.user_id, {
      ...existing,
      ...member,
      id: existing.id || member.id || `${member.user_id}:${index}`,
      // どちらかが除外なら除外扱いに寄せる。
      exclude_from_rankings: Boolean(existing.exclude_from_rankings || member.exclude_from_rankings),
    });
  });

  return Array.from(map.values());
};

const formatInputDate = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const formatShortDate = (value?: string): string => {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric' });
};

const formatLongDate = (value?: string): string => {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' });
};

const formatNumber = (value?: number | null, digits = 2): string => {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return value.toFixed(digits);
};

const getMemberLabel = (member: GroupMember): string => {
  return member.display_name || member.email || member.user_id;
};

const getDefaultSelectedMemberIds = (memberList: GroupMember[]): string[] => {
  const included = memberList
    .filter((member) => !member.exclude_from_rankings)
    .map((member) => member.user_id);

  // 全員が除外設定されているケースでは空になってしまうため、その場合は全員を選択。
  if (included.length === 0) {
    return memberList.map((member) => member.user_id);
  }

  return included;
};

const getSlotKey = (round: GroupRound): string => {
  const datePart = round.played_at?.slice(0, 10) || 'unknown';
  const courseId = (round.course_id || '').trim();
  const fallbackCourse = (round.course_name || 'unknown-course').trim();
  const resolvedCourseId = courseId || fallbackCourse;
  return `${resolvedCourseId}__${datePart}`;
};

const calculateStats = (values: number[]) => {
  if (values.length === 0) {
    return {
      count: 0,
      total: null,
      average: null,
      variance: null,
      stdDev: null,
      best: null,
      worst: null,
      median: null,
      range: null,
    };
  }

  const total = values.reduce((sum, value) => sum + value, 0);
  const average = total / values.length;
  const variance = values.reduce((sum, value) => sum + ((value - average) ** 2), 0) / values.length;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];

  return {
    count: values.length,
    total,
    average,
    variance,
    stdDev: Math.sqrt(variance),
    best: sorted[0],
    worst: sorted[sorted.length - 1],
    median,
    range: sorted[sorted.length - 1] - sorted[0],
  };
};

const escapeCsvCell = (value: string | number | null | undefined): string => {
  if (value === null || value === undefined) return '';
  const stringValue = String(value);
  const escaped = stringValue.replace(/"/g, '""');
  return `"${escaped}"`;
};

const escapeHtml = (value: string): string => {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

const GroupScoreTaking = () => {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();

  const today = new Date();
  const thirtyDaysAgo = new Date(today);
  thirtyDaysAgo.setDate(today.getDate() - 30);

  const [group, setGroup] = useState<GroupInfo | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [rounds, setRounds] = useState<GroupRound[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startDateInput, setStartDateInput] = useState<string>(formatInputDate(thirtyDaysAgo));
  const [endDateInput, setEndDateInput] = useState<string>(formatInputDate(today));
  const [startDate, setStartDate] = useState<string>(formatInputDate(thirtyDaysAgo));
  const [endDate, setEndDate] = useState<string>(formatInputDate(today));
  const [memberQuery, setMemberQuery] = useState<string>('');
  const [courseQuery, setCourseQuery] = useState<string>('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<Set<string>>(new Set());
  const [selectedSlotKeys, setSelectedSlotKeys] = useState<Set<string>>(new Set());
  const [roundRequestMemberIds, setRoundRequestMemberIds] = useState<string[]>([]);
  const [roundRequestCourseQuery, setRoundRequestCourseQuery] = useState<string>('');
  const [expandedMemberIds, setExpandedMemberIds] = useState<Set<string>>(new Set());
  const [roundSelectionReady, setRoundSelectionReady] = useState(false);
  const [roundFetchVersion, setRoundFetchVersion] = useState(0);
  const [step, setStep] = useState<ScreenStep>('search');
  const slotInitializedRef = useRef(false);
  const persistedRef = useRef<PersistedState | null>(null);
  const roundsRequestKeyRef = useRef<string | null>(null);

  const storageKey = useMemo(
    () => `group-score-taking:${groupId || 'unknown'}`,
    [groupId],
  );

  useEffect(() => {
    if (!groupId) return;
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as PersistedState;
      persistedRef.current = parsed;
      if (parsed.startDateInput) setStartDateInput(parsed.startDateInput);
      if (parsed.endDateInput) setEndDateInput(parsed.endDateInput);
      if (parsed.startDate) setStartDate(parsed.startDate);
      if (parsed.endDate) setEndDate(parsed.endDate);
      if (parsed.memberQuery) setMemberQuery(parsed.memberQuery);
      if (parsed.courseQuery) setCourseQuery(parsed.courseQuery);
      if (parsed.step === 'search' || parsed.step === 'report') setStep(parsed.step);
      if (typeof parsed.roundSelectionReady === 'boolean') {
        setRoundSelectionReady(parsed.roundSelectionReady);
      } else if (parsed.step === 'report') {
        setRoundSelectionReady(true);
      }
    } catch (error) {
      console.warn('Failed to restore score-taking state', error);
    }
  }, [groupId, storageKey]);

  useEffect(() => {
    const fetchGroup = async () => {
      if (!groupId) return;

      try {
        const [groupRes, membersRes] = await Promise.all([
          apiClient.get(`/groups/${groupId}`),
          apiClient.get(`/groups/${groupId}/members`),
        ]);

        setGroup(groupRes.data);
        const memberList: GroupMember[] = normalizeMembers(membersRes.data || []);
        setMembers(memberList);

        const persistedMemberIds = persistedRef.current?.selectedMemberIds || [];
        const defaultSelected = getDefaultSelectedMemberIds(memberList);
        if (persistedMemberIds.length > 0) {
          const valid = new Set(memberList.map((member) => member.user_id));
          const filtered = persistedMemberIds.filter((id) => valid.has(id));
          setSelectedMemberIds(new Set(filtered.length > 0 ? filtered : defaultSelected));
        } else {
          setSelectedMemberIds(new Set(defaultSelected));
        }
      } catch (err: any) {
        console.error('Failed to fetch group info:', err);
        setError(err.response?.data?.detail || 'グループ情報の取得に失敗しました');
      }
    };

    fetchGroup();
  }, [groupId]);

  useEffect(() => {
    const fetchRounds = async () => {
      if (!groupId || !startDate || !endDate || !roundSelectionReady) return;

      const requestMemberIds = roundRequestMemberIds;
      const requestKey = `${groupId}:${startDate}:${endDate}:${requestMemberIds.join('|')}:${roundRequestCourseQuery}:${roundFetchVersion}`;
      if (roundsRequestKeyRef.current === requestKey) {
        return;
      }
      roundsRequestKeyRef.current = requestKey;

      setLoading(true);
      setError(null);

      try {
        const response = await apiClient.get(`/groups/${groupId}/rounds`, {
          params: {
            start_date: startDate,
            end_date: endDate,
            user_ids_filter: requestMemberIds.length > 0 ? requestMemberIds.join(',') : undefined,
            q: roundRequestCourseQuery || undefined,
            limit: 1000,
          },
          timeout: 60000,
        });

        const roundList: GroupRound[] = response.data || [];
        setRounds(roundList);
      } catch (err: any) {
        console.error('Failed to fetch rounds:', err);
        setError(err.response?.data?.detail || 'ラウンドの取得に失敗しました');
        setRounds([]);
        setSelectedSlotKeys(new Set());
      } finally {
        if (roundsRequestKeyRef.current === requestKey) {
          roundsRequestKeyRef.current = null;
        }
        setLoading(false);
      }
    };

    fetchRounds();
  }, [groupId, startDate, endDate, roundSelectionReady, roundFetchVersion, roundRequestMemberIds, roundRequestCourseQuery]);

  const filteredMembers = useMemo(() => {
    const keyword = memberQuery.trim().toLowerCase();
    return members.filter((member) => {
      if (!keyword) return true;
      const label = getMemberLabel(member).toLowerCase();
      return label.includes(keyword);
    });
  }, [members, memberQuery]);

  const visibleRounds = useMemo(() => {
    return rounds.filter((round) => selectedMemberIds.has(round.user_id));
  }, [rounds, selectedMemberIds]);

  const roundSlots = useMemo<RoundSlot[]>(() => {
    const grouped = new Map<string, GroupRound[]>();

    visibleRounds.forEach((round) => {
      const key = getSlotKey(round);
      const current = grouped.get(key) || [];
      current.push(round);
      grouped.set(key, current);
    });

    return Array.from(grouped.entries())
      .map(([key, list]) => {
        const first = list[0];
        const date = first?.played_at?.slice(0, 10) || 'unknown';
        const courseId = (first?.course_id || first?.course_name || 'unknown-course').trim();
        const courseName = first?.course_name || first?.round_name || 'コース未設定';
        return {
          key,
          date,
          courseId,
          courseName,
          label: `${formatShortDate(date)} ${courseName}`,
          roundCount: list.length,
        };
      })
      .sort((left, right) => {
        const dateSort = left.date.localeCompare(right.date);
        if (dateSort !== 0) return dateSort;
        return left.courseName.localeCompare(right.courseName, 'ja');
      });
  }, [visibleRounds]);

  useEffect(() => {
    const available = new Set(roundSlots.map((slot) => slot.key));
    const persistedSlotKeys = persistedRef.current?.selectedSlotKeys || [];

    if (!slotInitializedRef.current) {
      if (persistedSlotKeys.length > 0) {
        const next = persistedSlotKeys.filter((slotKey) => available.has(slotKey));
        setSelectedSlotKeys(new Set(next.length > 0 ? next : roundSlots.map((slot) => slot.key)));
      } else {
        setSelectedSlotKeys(new Set(roundSlots.map((slot) => slot.key)));
      }
      slotInitializedRef.current = true;
      return;
    }

    setSelectedSlotKeys((prev) => {
      const next = new Set(Array.from(prev).filter((slotKey) => available.has(slotKey)));
      return next;
    });
  }, [roundSlots]);

  const selectedSlots = useMemo(() => {
    return roundSlots.filter((slot) => selectedSlotKeys.has(slot.key));
  }, [roundSlots, selectedSlotKeys]);

  const includedRounds = useMemo(() => {
    return visibleRounds.filter((round) => selectedSlotKeys.has(getSlotKey(round)));
  }, [visibleRounds, selectedSlotKeys]);

  const memberRows = useMemo<MemberRow[]>(() => {
    const selectedMemberList = members.filter((member) => selectedMemberIds.has(member.user_id));

    return selectedMemberList.map((member) => {
      const values = selectedSlots.map((slot) => {
        const matchingRounds = includedRounds
          .filter((round) => round.user_id === member.user_id && getSlotKey(round) === slot.key)
          .sort((left, right) => {
            const leftTime = new Date(left.played_at).getTime();
            const rightTime = new Date(right.played_at).getTime();
            return rightTime - leftTime;
          });

        return matchingRounds[0]?.total_strokes ?? null;
      });

      const numericValues = values.filter((value): value is number => typeof value === 'number');
      const stats = calculateStats(numericValues);

      return {
        userId: member.user_id,
        label: getMemberLabel(member),
        excluded: Boolean(member.exclude_from_rankings),
        values,
        ...stats,
      };
    }).sort((left, right) => {
      const leftAverage = left.average ?? Number.POSITIVE_INFINITY;
      const rightAverage = right.average ?? Number.POSITIVE_INFINITY;
      if (leftAverage !== rightAverage) return leftAverage - rightAverage;
      const leftVariance = left.variance ?? Number.POSITIVE_INFINITY;
      const rightVariance = right.variance ?? Number.POSITIVE_INFINITY;
      if (leftVariance !== rightVariance) return leftVariance - rightVariance;
      return left.label.localeCompare(right.label, 'ja');
    });
  }, [members, selectedMemberIds, selectedSlots, includedRounds]);

  const duplicateSlotWarnings = useMemo(() => {
    const warnings = new Map<string, number>();

    includedRounds.forEach((round) => {
      const key = `${round.user_id}:${getSlotKey(round)}`;
      warnings.set(key, (warnings.get(key) || 0) + 1);
    });

    return warnings;
  }, [includedRounds]);

  const handleBack = () => {
    if (groupId) {
      navigate(`/groups/${groupId}`);
    } else {
      navigate('/groups');
    }
  };

  const buildExportRows = () => {
    if (memberRows.length === 0 || selectedSlots.length === 0) {
      return { header: [] as string[], body: [] as Array<Array<string | number>> };
    }

    const header = [
      '順位',
      '氏名',
      ...selectedSlots.map((slot) => `${slot.courseName} ${formatShortDate(slot.date)}`),
      'ラウンド数',
      '平均',
      '分散',
      '標準偏差',
      '最良',
      '最悪',
      '中央値',
      '範囲',
      '合計',
    ];

    const body = memberRows.map((row, index) => [
      index + 1,
      row.label,
      ...row.values.map((value) => (value === null ? '' : value)),
      row.count,
      row.average === null ? '' : Number(row.average.toFixed(1)),
      row.variance === null ? '' : Number(row.variance.toFixed(2)),
      row.stdDev === null ? '' : Number(row.stdDev.toFixed(2)),
      row.best ?? '',
      row.worst ?? '',
      row.median === null ? '' : Number(row.median.toFixed(1)),
      row.range ?? '',
      row.total ?? '',
    ]);

    return { header, body };
  };

  const handleExportPdf = () => {
    const { header, body } = buildExportRows();
    if (header.length === 0 || body.length === 0) return;

    const win = window.open('', '_blank', 'noopener,noreferrer,width=1400,height=900');
    if (!win) return;

    const headerHtml = `<tr>${header.map((item) => `<th>${escapeHtml(String(item))}</th>`).join('')}</tr>`;
    const bodyHtml = body.map((row) => `<tr>${row
      .map((cell) => `<td>${escapeHtml(cell === null || cell === undefined || cell === '' ? '—' : String(cell))}</td>`)
      .join('')}</tr>`).join('');

    const title = `${group?.name || 'グループ'} スコア採り`;
    const range = `${formatLongDate(startDate)} 〜 ${formatLongDate(endDate)}`;

    win.document.open();
    win.document.write(`<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)} PDF</title>
  <style>
    body { font-family: 'Noto Sans JP', 'Hiragino Sans', sans-serif; margin: 20px; color: #0f172a; }
    h1 { margin: 0 0 6px; font-size: 20px; }
    p { margin: 0 0 14px; color: #475569; font-size: 13px; }
    table { border-collapse: collapse; width: 100%; font-size: 11px; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: center; white-space: nowrap; }
    th { background: #eff6ff; position: sticky; top: 0; }
    td:nth-child(2), th:nth-child(2) { text-align: left; }
    @media print {
      @page { size: A4 landscape; margin: 10mm; }
      body { margin: 0; }
    }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(range)}</p>
  <table>
    <thead>${headerHtml}</thead>
    <tbody>${bodyHtml}</tbody>
  </table>
</body>
</html>`);
    win.document.close();
    win.focus();
    win.onload = () => {
      win.print();
    };
  };

  const handleExportExcel = () => {
    const { header, body } = buildExportRows();
    if (header.length === 0 || body.length === 0) return;

    const csv = [header, ...body]
      .map((line) => line.map((cell) => escapeCsvCell(cell)).join(','))
      .join('\n');

    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeGroupName = (group?.name || 'group').replace(/[\\/:*?"<>|\s]+/g, '_');
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    link.href = url;
    link.download = `${safeGroupName}_score_report_${stamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const toggleMember = (userId: string) => {
    setSelectedMemberIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) {
        next.delete(userId);
      } else {
        next.add(userId);
      }
      return next;
    });
  };

  const setAllMembers = (enabled: boolean) => {
    setSelectedMemberIds(enabled ? new Set(members.map((member) => member.user_id)) : new Set());
  };

  const toggleMemberExpansion = (userId: string) => {
    setExpandedMemberIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) {
        next.delete(userId);
      } else {
        next.add(userId);
      }
      return next;
    });
  };

  const toggleSlot = (slotKey: string) => {
    setSelectedSlotKeys((prev) => {
      const next = new Set(prev);
      if (next.has(slotKey)) {
        next.delete(slotKey);
      } else {
        next.add(slotKey);
      }
      return next;
    });
  };

  const resetSelection = () => {
    setSelectedMemberIds(new Set(getDefaultSelectedMemberIds(members)));
    setSelectedSlotKeys(new Set());
    setRoundRequestMemberIds([]);
    setRoundRequestCourseQuery('');
    setCourseQuery('');
    setExpandedMemberIds(new Set());
    setRounds([]);
    setRoundSelectionReady(false);
    setRoundFetchVersion(0);
    setStep('search');
    setStartDateInput(formatInputDate(thirtyDaysAgo));
    setEndDateInput(formatInputDate(today));
    setStartDate(formatInputDate(thirtyDaysAgo));
    setEndDate(formatInputDate(today));
  };

  const applyDateFilter = () => {
    if (!startDateInput || !endDateInput) return;
    slotInitializedRef.current = false;
    setStartDate(startDateInput);
    setEndDate(endDateInput);
    setStep('search');
  };

  const handleLoadRounds = () => {
    if (!startDateInput || !endDateInput || selectedMemberIds.size === 0) return;
    slotInitializedRef.current = false;
    setExpandedMemberIds(new Set());
    setRoundSelectionReady(true);
    setRoundRequestMemberIds(Array.from(selectedMemberIds));
    setRoundRequestCourseQuery(courseQuery.trim());
    setStartDate(startDateInput);
    setEndDate(endDateInput);
    setRoundFetchVersion((prev) => prev + 1);
    setStep('search');
  };

  const handleGoToReport = () => {
    if (loading || !roundSelectionReady || selectedMemberCount === 0) return;

    if (selectedSlotKeys.size === 0 && roundSlots.length > 0) {
      setSelectedSlotKeys(new Set(roundSlots.map((slot) => slot.key)));
    }

    setStep('report');
  };

  useEffect(() => {
    setExpandedMemberIds((prev) => {
      const next = new Set(Array.from(prev).filter((userId) => selectedMemberIds.has(userId)));
      return next;
    });
  }, [selectedMemberIds]);

  useEffect(() => {
    if (!groupId) return;
    const payload: PersistedState = {
      startDateInput,
      endDateInput,
      startDate,
      endDate,
      memberQuery,
      courseQuery,
      selectedMemberIds: Array.from(selectedMemberIds),
      selectedSlotKeys: Array.from(selectedSlotKeys),
      roundSelectionReady,
      step,
    };
    localStorage.setItem(storageKey, JSON.stringify(payload));
  }, [
    groupId,
    startDateInput,
    endDateInput,
    startDate,
    endDate,
    memberQuery,
    courseQuery,
    selectedMemberIds,
    selectedSlotKeys,
    roundSelectionReady,
    step,
    storageKey,
  ]);

  const selectedMemberCount = selectedMemberIds.size;
  const selectedRoundCount = includedRounds.length;
  const reportColumnCount = selectedSlots.length;

  const memberSlotsMap = useMemo(() => {
    const groupedByMember = new Map<string, Map<string, GroupRound[]>>();

    rounds.forEach((round) => {
      const bySlot = groupedByMember.get(round.user_id) || new Map<string, GroupRound[]>();
      const slotKey = getSlotKey(round);
      const list = bySlot.get(slotKey) || [];
      list.push(round);
      bySlot.set(slotKey, list);
      groupedByMember.set(round.user_id, bySlot);
    });

    const result = new Map<string, RoundSlot[]>();
    groupedByMember.forEach((slotMap, userId) => {
      const slots = Array.from(slotMap.entries())
        .map(([key, list]) => {
          const first = list[0];
          const date = first?.played_at?.slice(0, 10) || 'unknown';
          const courseId = (first?.course_id || first?.course_name || 'unknown-course').trim();
          const courseName = first?.course_name || first?.round_name || 'コース未設定';
          return {
            key,
            date,
            courseId,
            courseName,
            label: `${formatShortDate(date)} ${courseName}`,
            roundCount: list.length,
          } as RoundSlot;
        })
        .sort((left, right) => {
          const dateSort = left.date.localeCompare(right.date);
          if (dateSort !== 0) return dateSort;
          return left.courseName.localeCompare(right.courseName, 'ja');
        });
      result.set(userId, slots);
    });

    return result;
  }, [rounds]);

  const slotsByMember = useMemo(() => {
    if (!roundSelectionReady) return [];

    const selectedMembers = members.filter((member) => selectedMemberIds.has(member.user_id));

    return selectedMembers.map((member) => {
      const slots = memberSlotsMap.get(member.user_id) || [];
      return {
        member,
        slots,
        selectedCount: slots.filter((slot) => selectedSlotKeys.has(slot.key)).length,
      };
    });
  }, [members, selectedMemberIds, memberSlotsMap, selectedSlotKeys, roundSelectionReady]);

  const canShowReport = roundSelectionReady && !loading && selectedMemberCount > 0 && reportColumnCount > 0;

  return (
    <div className="group-score-taking">
      <header className="score-taking-hero">
        <div className="score-taking-hero__nav">
          <button type="button" className="pill-button" onClick={handleBack}>
            <i className="bi bi-arrow-left-short" aria-hidden="true" />
            <span>グループトップへ戻る</span>
          </button>
        </div>
        <div className="score-taking-hero__content">
          <p className="eyebrow">SCORE TAKING</p>
          <h1>{group?.name || 'グループ'} のスコア採り</h1>
          <p className="muted">メンバーと日付を選んで、集計表を画面表示し、Excel/PDF出力できます。</p>
          <div className="hero-actions">
            <button type="button" className="action-button" onClick={resetSelection}>
              <i className="bi bi-arrow-counterclockwise" aria-hidden="true" />
              <span>選択を初期化</span>
            </button>
          </div>
        </div>
      </header>

      <section className="score-taking-meta">
        <div className="metric-card">
          <span className="metric-label">対象メンバー</span>
          <strong>{selectedMemberCount}名</strong>
        </div>
        <div className="metric-card">
          <span className="metric-label">選択ラウンド</span>
          <strong>{reportColumnCount}列 / {selectedRoundCount}件</strong>
        </div>
        <div className="metric-card">
          <span className="metric-label">集計列数</span>
          <strong>{reportColumnCount}列</strong>
        </div>
      </section>

      {step === 'search' && (
        <section className="score-taking-selection">
          <div className="selection-header">
            <div>
              <p className="panel-eyebrow">Search & Select</p>
              <h2>1. 検索と選択</h2>
            </div>
            <div className="selection-actions">
              <button
                type="button"
                className="action-button action-button--primary"
                onClick={handleGoToReport}
                disabled={!canShowReport}
              >
                <i className="bi bi-table" aria-hidden="true" />
                <span>結果画面へ</span>
              </button>
            </div>
          </div>

          <div className="selection-panels">
            <div className="selection-panel is-active">
              <div className="flow-section">
                <h3>1. 日付指定</h3>
                <p className="flow-note">日付を変更したら「日付条件を適用」を押してください。</p>
              </div>
              <div className="filter-panel">
                <div className="filter-group">
                  <label htmlFor="startDate">開始日</label>
                  <input
                    id="startDate"
                    type="date"
                    value={startDateInput}
                    onChange={(e) => setStartDateInput(e.target.value)}
                  />
                </div>
                <div className="filter-group">
                  <label htmlFor="endDate">終了日</label>
                  <input
                    id="endDate"
                    type="date"
                    value={endDateInput}
                    onChange={(e) => setEndDateInput(e.target.value)}
                  />
                </div>
                <div className="filter-actions filter-actions--apply">
                  <button type="button" className="action-button action-button--primary" onClick={applyDateFilter}>
                    日付条件を適用
                  </button>
                </div>
              </div>

              <div className="flow-current-range">
                現在の検索条件: {formatLongDate(startDate)} 〜 {formatLongDate(endDate)}
              </div>

              <div className="member-panel">
                <div className="flow-section">
                  <h3>2. メンバ指定</h3>
                </div>
                <div className="member-panel__header">
                  <div>
                    <p className="panel-eyebrow">Members</p>
                    <h2>対象メンバー</h2>
                  </div>
                  <div className="filter-actions">
                    <button type="button" className="secondary-button" onClick={() => setAllMembers(true)}>
                      すべて
                    </button>
                    <button type="button" className="secondary-button" onClick={() => setAllMembers(false)}>
                      解除
                    </button>
                  </div>
                </div>
                <div className="search-box">
                  <i className="bi bi-search" aria-hidden="true" />
                  <input
                    type="text"
                    placeholder="名前やメールで絞り込み..."
                    value={memberQuery}
                    onChange={(e) => setMemberQuery(e.target.value)}
                  />
                </div>
                <div className="member-list">
                  {filteredMembers.length === 0 ? (
                    <div className="empty-hint">一致するメンバーがいません</div>
                  ) : (
                    filteredMembers.map((member) => (
                      <button
                        key={member.id || member.user_id}
                        type="button"
                        className={`hero-nav-btn hero-nav-btn--blue ${selectedMemberIds.has(member.user_id) ? 'is-selected' : ''}`}
                        onClick={() => toggleMember(member.user_id)}
                        style={{ width: '100%', opacity: selectedMemberIds.has(member.user_id) ? 1 : 0.6 }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <i className={`bi ${selectedMemberIds.has(member.user_id) ? 'bi-check-circle-fill' : 'bi-circle'}`} />
                          <span>{getMemberLabel(member)}</span>
                          {member.exclude_from_rankings && (
                            <span style={{ fontSize: '0.6rem', padding: '1px 4px', background: 'rgba(0,0,0,0.1)', borderRadius: '4px' }}>除外</span>
                          )}
                        </div>
                      </button>
                    ))
                  )}
                </div>
                <div className="rounds-load-actions">
                  <button
                    type="button"
                    className="action-button action-button--primary"
                    onClick={handleLoadRounds}
                    disabled={selectedMemberCount === 0 || !startDateInput || !endDateInput}
                  >
                    <i className="bi bi-arrow-repeat" aria-hidden="true" />
                    <span>{roundSelectionReady ? 'ラウンド一覧を再読み込み' : 'ラウンド一覧を表示'}</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="selection-panel is-active">
              <div className="score-taking-rounds">
                <div className="flow-section">
                  <h3>3. ラウンド指定</h3>
                  <p className="flow-note">対象のラウンドを選択します。</p>
                </div>
                <div className="section-header section-header--rounds">
                  <div>
                    <p className="panel-eyebrow">Round Selection</p>
                    <h2>対象ラウンド（メンバーを押して展開）</h2>
                  </div>
                </div>

                <div className="rounds-search">
                  <div className="search-box">
                    <i className="bi bi-search" aria-hidden="true" />
                    <input
                      type="text"
                      placeholder="コース名で検索（表示ボタンで反映）"
                      value={courseQuery}
                      onChange={(e) => setCourseQuery(e.target.value)}
                    />
                  </div>
                </div>

                {!roundSelectionReady && (
                  <div className="state-card state-card--empty">
                    <i className="bi bi-cursor" aria-hidden="true" />
                    <p>日付とメンバーを確認して「ラウンド一覧を表示」を押してください</p>
                  </div>
                )}

                {roundSelectionReady && loading && (
                  <div className="state-card state-card--loading">
                    <span className="spinner" />
                    <p>ラウンドを読み込み中...</p>
                  </div>
                )}

                {roundSelectionReady && !loading && error && (
                  <div className="state-card state-card--error">
                    <i className="bi bi-exclamation-triangle" aria-hidden="true" />
                    <p>{error}</p>
                  </div>
                )}

                {roundSelectionReady && !loading && !error && slotsByMember.length > 0 && (
                  <div className="rounds-board">
                    {slotsByMember.map((grouped) => {
                      const isExpanded = expandedMemberIds.has(grouped.member.user_id);
                      return (
                        <div key={`${grouped.member.user_id}:${grouped.member.id || grouped.member.email || grouped.member.role || 'member'}`} className="date-group">
                          <div className="date-group__header">
                            <button
                              type="button"
                              className="member-round-toggle"
                              onClick={() => toggleMemberExpansion(grouped.member.user_id)}
                              aria-expanded={isExpanded}
                            >
                              <h3>{getMemberLabel(grouped.member)}</h3>
                              <p>{grouped.selectedCount}/{grouped.slots.length}件を選択中</p>
                              <i className={`bi ${isExpanded ? 'bi-chevron-up' : 'bi-chevron-down'}`} aria-hidden="true" />
                            </button>
                          </div>
                          {isExpanded && (
                            <div className="slot-list">
                              {grouped.slots.map((slot) => (
                                <label key={slot.key} className={`slot-item ${selectedSlotKeys.has(slot.key) ? 'is-selected' : ''}`}>
                                  <input
                                    type="checkbox"
                                    checked={selectedSlotKeys.has(slot.key)}
                                    onChange={() => toggleSlot(slot.key)}
                                  />
                                  <div className="slot-item__body">
                                    <strong>{formatLongDate(slot.date)} / {slot.courseName}</strong>
                                  </div>
                                </label>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {roundSelectionReady && !loading && !error && slotsByMember.length === 0 && (
                  <div className="state-card state-card--empty">
                    <i className="bi bi-calendar-x" aria-hidden="true" />
                    <p>対象期間・対象メンバーのラウンドがありません</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="selection-bottom-actions">
            <button
              type="button"
              className="action-button action-button--primary"
              onClick={handleGoToReport}
              disabled={!canShowReport}
            >
              <i className="bi bi-table" aria-hidden="true" />
              <span>結果画面へ</span>
            </button>
          </div>
        </section>
      )}

      {step === 'report' && (
        <section className="score-taking-report">
          <div className="report-header">
            <div>
              <p className="panel-eyebrow">Report</p>
              <h2>2. 集計表（人を行・ラウンドを列）</h2>
            </div>
            <div className="report-header__summary">
              <span>{formatLongDate(startDate)}</span>
              <span>〜</span>
              <span>{formatLongDate(endDate)}</span>
            </div>
          </div>

          <div className="report-header-actions">
            <button type="button" className="action-button" onClick={() => setStep('search')}>
              <i className="bi bi-sliders" aria-hidden="true" />
              <span>戻る</span>
            </button>
            <button type="button" className="action-button" onClick={handleExportExcel}>
              <i className="bi bi-file-earmark-spreadsheet" aria-hidden="true" />
              <span>Excel</span>
            </button>
            <button type="button" className="action-button action-button--primary" onClick={handleExportPdf}>
              <i className="bi bi-printer" aria-hidden="true" />
              <span>PDF</span>
            </button>
          </div>

          {loading && (
            <div className="state-card state-card--loading">
              <span className="spinner" />
              <p>読み込み中...</p>
            </div>
          )}

          {!loading && error && (
            <div className="state-card state-card--error">
              <i className="bi bi-exclamation-triangle" aria-hidden="true" />
              <p>{error}</p>
            </div>
          )}

          {!loading && !error && includedRounds.length === 0 && (
            <div className="state-card state-card--empty">
              <i className="bi bi-flag" aria-hidden="true" />
              <p>選択条件に一致するラウンドがありません</p>
            </div>
          )}

          {!loading && !error && includedRounds.length > 0 && (
            <div className="report-card">
              <div className="report-table-wrap">
                <table className="report-table">
                  <thead>
                    <tr>
                      <th className="sticky-col report-col-rank">順位</th>
                      <th className="sticky-col report-col-name">氏名</th>
                      {selectedSlots.map((slot) => (
                        <th key={slot.key} className="report-col-date">
                          <span className="date-head__main">{slot.courseName}</span>
                          <span className="date-head__sub">{formatShortDate(slot.date)} / ID:{slot.courseId}</span>
                        </th>
                      ))}
                      <th>ラウンド数</th>
                      <th>平均</th>
                      <th>分散</th>
                      <th>標準偏差</th>
                      <th>最良</th>
                      <th>最悪</th>
                      <th>中央値</th>
                      <th>範囲</th>
                      <th>合計</th>
                    </tr>
                  </thead>
                  <tbody>
                    {memberRows.map((row, index) => (
                      <tr key={row.userId} className={row.excluded ? 'is-excluded' : ''}>
                        <td className="sticky-col report-col-rank">{index + 1}</td>
                        <td className="sticky-col report-col-name">
                          <div className="name-cell">
                            <span>{row.label}</span>
                            {row.excluded && <span className="mini-badge">除外</span>}
                          </div>
                        </td>
                        {row.values.map((value, valueIndex) => {
                          const slotKey = selectedSlots[valueIndex]?.key;
                          const warningKey = `${row.userId}:${slotKey}`;
                          const duplicates = duplicateSlotWarnings.get(warningKey) || 0;

                          return (
                            <td key={`${row.userId}-${slotKey}`} className={`score-cell ${value === null ? 'is-empty' : ''}`}>
                              <div className="score-cell__value">
                                {value === null ? '—' : value}
                              </div>
                              {duplicates > 1 && <div className="score-cell__hint">{duplicates}件</div>}
                            </td>
                          );
                        })}
                        <td>{row.count}</td>
                        <td>{formatNumber(row.average, 1)}</td>
                        <td>{formatNumber(row.variance, 2)}</td>
                        <td>{formatNumber(row.stdDev, 2)}</td>
                        <td>{formatNumber(row.best, 0)}</td>
                        <td>{formatNumber(row.worst, 0)}</td>
                        <td>{formatNumber(row.median, 1)}</td>
                        <td>{formatNumber(row.range, 0)}</td>
                        <td>{formatNumber(row.total, 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default GroupScoreTaking;
