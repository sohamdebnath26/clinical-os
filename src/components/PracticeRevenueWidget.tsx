import React, { useState, useMemo, useCallback } from 'react';
import {
  PracticeRevenueAnalytics,
  DailyRevenuePoint,
  MonthlyRevenuePoint,
  Patient
} from '../types';
import { api, fastCache } from '../lib/api';
import {
  motion,
  AnimatePresence,
  useReducedMotion,
  getPageStaggerVariants,
  getListContainerVariants,
  getListRowVariants,
  getDetailPanelVariants,
  GlassCard,
  AnimatedNumber,
  AnimatedBar,
  GlassFilterTabs,
  StatusPill,
  LiveBadge,
  IOSToggle,
  GlassSkeleton
} from '../lib/motion';
import {
  TrendingUp,
  TrendingDown,
  Calendar,
  Users,
  Stethoscope,
  ChevronDown,
  ChevronUp,
  Search,
  Printer,
  FileSpreadsheet,
  Receipt,
  BarChart3,
  ArrowRight,
  CheckCircle2,
  Clock
} from 'lucide-react';

type VisitWithPaymentStatus = PracticeRevenueAnalytics['patientBreakdown'][number]['visits'][number] & {
  paymentStatus?: 'paid' | 'pending';
};

type RevenueWithPending = PracticeRevenueAnalytics & {
  pendingPaymentsTotal?: number;
  pendingPaymentsCount?: number;
};

interface PracticeRevenueWidgetProps {
  revenue: PracticeRevenueAnalytics | null;
  onSelectPatient: (patientId: string) => void;
  onRefresh?: () => void;
}

type PaymentStatusTab = 'all' | 'pending' | 'paid';
type ChartTab = 'daily' | 'monthly' | 'mix';

// Native SVG Stacked Bar Chart for 14-day daily trend (Glass Styled)
const DailyStackedBarChart: React.FC<{ data: DailyRevenuePoint[] }> = ({ data }) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const maxVal = useMemo(() => {
    const highest = Math.max(...data.map(d => d.totalRevenue), 0);
    if (highest <= 0) return 1000;
    if (highest <= 1000) return 1000;
    if (highest <= 2500) return 2500;
    if (highest <= 5000) return 5000;
    return Math.ceil(highest / 1000) * 1000;
  }, [data]);

  const vbWidth = 720;
  const vbHeight = 210;
  const padLeft = 55;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 35;
  const chartW = vbWidth - padLeft - padRight;
  const chartH = vbHeight - padTop - padBottom;

  const count = Math.max(1, data.length);
  const colWidth = chartW / count;
  const barW = Math.min(26, Math.max(14, colWidth * 0.55));

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(ratio => ({
    val: Math.round(maxVal * ratio),
    y: padTop + chartH - chartH * ratio
  }));

  const activeItem = hoveredIndex !== null && data[hoveredIndex] ? data[hoveredIndex] : null;

  return (
    <div className="w-full h-full flex flex-col justify-between select-none">
      <div className="relative w-full h-[185px]">
        <svg
          viewBox={`0 0 ${vbWidth} ${vbHeight}`}
          className="w-full h-full overflow-visible"
          preserveAspectRatio="none"
        >
          {yTicks.map((tick, i) => (
            <g key={i}>
              <line
                x1={padLeft}
                y1={tick.y}
                x2={vbWidth - padRight}
                y2={tick.y}
                stroke={i === 0 ? 'var(--chart-grid-strong)' : 'var(--chart-grid)'}
                strokeWidth={i === 0 ? 1.5 : 1}
                strokeDasharray={i === 0 ? 'none' : '3 3'}
              />
              <text
                x={padLeft - 8}
                y={tick.y + 3.5}
                textAnchor="end"
                className="text-[10px] fill-slate-400 font-mono font-medium"
              >
                ₹{tick.val >= 1000 ? `${(tick.val / 1000).toFixed(tick.val % 1000 === 0 ? 0 : 1)}k` : tick.val}
              </text>
            </g>
          ))}

          {data.map((d, idx) => {
            const xCenter = padLeft + idx * colWidth + colWidth / 2;
            const xBar = xCenter - barW / 2;

            const consultRatio = Math.min(1, Math.max(0, d.consultationRevenue / maxVal));
            const procRatio = Math.min(1, Math.max(0, d.procedureRevenue / maxVal));

            const hConsult = chartH * consultRatio;
            const hProc = chartH * procRatio;

            const yConsult = padTop + chartH - hConsult;
            const yProc = yConsult - hProc;

            const isHovered = hoveredIndex === idx;

            const labelParts = d.dayLabel ? d.dayLabel.split(',') : [d.date];
            const shortDay = labelParts[1] ? labelParts[1].trim() : d.date.slice(5);

            return (
              <g
                key={d.date}
                className="cursor-pointer group"
                onMouseEnter={() => setHoveredIndex(idx)}
                onMouseLeave={() => setHoveredIndex(null)}
              >
                <rect
                  x={padLeft + idx * colWidth}
                  y={padTop}
                  width={colWidth}
                  height={chartH}
                  fill={isHovered ? 'var(--chart-hover-bg)' : 'transparent'}
                  rx={4}
                  className="transition-colors duration-150"
                />

                {hConsult > 0 && (
                  <rect
                    x={xBar}
                    y={yConsult}
                    width={barW}
                    height={hConsult}
                    fill={isHovered ? 'var(--accent-secondary)' : 'var(--accent-primary)'}
                    rx={hProc > 0 ? 0 : 3}
                    className="transition-all duration-150"
                  />
                )}

                {hProc > 0 && (
                  <rect
                    x={xBar}
                    y={yProc}
                    width={barW}
                    height={hProc}
                    fill={isHovered ? 'var(--accent-secondary)' : 'var(--accent-success)'}
                    rx={3}
                    className="transition-all duration-150"
                  />
                )}

                {d.totalRevenue === 0 && (
                  <circle
                    cx={xCenter}
                    cy={padTop + chartH - 2}
                    r={2}
                    fill={isHovered ? 'var(--accent-primary)' : 'var(--chart-zero-dot)'}
                  />
                )}

                <text
                  x={xCenter}
                  y={vbHeight - padBottom + 16}
                  textAnchor="middle"
                  className={`text-[9.5px] font-medium transition-colors ${
                    isHovered ? 'fill-white font-bold' : 'fill-slate-400'
                  }`}
                >
                  {shortDay}
                </text>
              </g>
            );
          })}
        </svg>

        {activeItem && hoveredIndex !== null && (
          <div
            className="absolute -top-3 z-20 pointer-events-none transform -translate-x-1/2 transition-all duration-150"
            style={{
              left: `${((padLeft + hoveredIndex * colWidth + colWidth / 2) / vbWidth) * 100}%`
            }}
          >
            <div className="theme-tooltip bg-slate-900/95 backdrop-blur-xl text-white rounded-xl shadow-2xl px-3 py-2 text-xs border border-slate-700 space-y-1 min-w-[155px]">
              <div className="font-semibold text-[11px] text-cyan-300 border-b border-white/10 pb-1">
                {activeItem.dayLabel || activeItem.date}
              </div>
              <div className="flex items-center justify-between gap-3 text-[11px]">
                <span className="flex items-center gap-1.5 text-slate-300">
                  <span className="w-2 h-2 rounded-full bg-[#3B82F6] inline-block" />
                  Consultation
                </span>
                <span className="font-mono font-semibold text-slate-100">
                  ₹{activeItem.consultationRevenue.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 text-[11px]">
                <span className="flex items-center gap-1.5 text-slate-300">
                  <span className="w-2 h-2 rounded-full bg-[#34D399] inline-block" />
                  Procedures
                </span>
                <span className="font-mono font-semibold text-slate-100">
                  ₹{activeItem.procedureRevenue.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 text-[11px] pt-1 border-t border-white/10">
                <span className="font-medium text-slate-200">Daily Total:</span>
                <span className="font-mono font-bold text-[#34D399]">
                  ₹{activeItem.totalRevenue.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="text-[9.5px] text-slate-400 text-right">
                {activeItem.visitCount} visit(s)
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-center gap-6 pt-1 text-[11px] font-medium text-slate-300">
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-[#3B82F6] inline-block" />
          <span>Consultation Fees</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-[#34D399] inline-block" />
          <span>Clinical Procedure Fees</span>
        </div>
      </div>
    </div>
  );
};

// Native SVG Smooth Area Chart for 6-month MRR trend (Glass Styled)
const MonthlyMRRAreaChart: React.FC<{ data: MonthlyRevenuePoint[] }> = ({ data }) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const maxVal = useMemo(() => {
    const highest = Math.max(...data.map(d => d.totalRevenue), 0);
    if (highest <= 0) return 2000;
    if (highest <= 2000) return 2000;
    if (highest <= 5000) return 5000;
    return Math.ceil(highest / 1000) * 1000;
  }, [data]);

  const vbWidth = 720;
  const vbHeight = 210;
  const padLeft = 55;
  const padRight = 25;
  const padTop = 20;
  const padBottom = 35;
  const chartW = vbWidth - padLeft - padRight;
  const chartH = vbHeight - padTop - padBottom;

  const count = Math.max(1, data.length);
  const stepX = count > 1 ? chartW / (count - 1) : chartW;

  const points = data.map((d, idx) => {
    const x = padLeft + idx * stepX;
    const ratio = Math.min(1, Math.max(0, d.totalRevenue / maxVal));
    const y = padTop + chartH - chartH * ratio;
    return { x, y, d, idx };
  });

  const pathD = useMemo(() => {
    if (points.length === 0) return '';
    if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const cpX1 = p0.x + (p1.x - p0.x) / 2;
      const cpY1 = p0.y;
      const cpX2 = p0.x + (p1.x - p0.x) / 2;
      const cpY2 = p1.y;
      d += ` C ${cpX1} ${cpY1}, ${cpX2} ${cpY2}, ${p1.x} ${p1.y}`;
    }
    return d;
  }, [points]);

  const areaD = useMemo(() => {
    if (points.length < 2) return '';
    const last = points[points.length - 1];
    const first = points[0];
    const baselineY = padTop + chartH;
    return `${pathD} L ${last.x} ${baselineY} L ${first.x} ${baselineY} Z`;
  }, [pathD, points]);

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(ratio => ({
    val: Math.round(maxVal * ratio),
    y: padTop + chartH - chartH * ratio
  }));

  const activePoint = hoveredIndex !== null && points[hoveredIndex] ? points[hoveredIndex] : null;

  return (
    <div className="w-full h-full flex flex-col justify-between select-none">
      <div className="relative w-full h-[185px]">
        <svg
          viewBox={`0 0 ${vbWidth} ${vbHeight}`}
          className="w-full h-full overflow-visible"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="mrrGlassAreaGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--accent-primary)" stopOpacity={0.45} />
              <stop offset="95%" stopColor="var(--accent-primary)" stopOpacity={0.02} />
            </linearGradient>
          </defs>

          {yTicks.map((tick, i) => (
            <g key={i}>
              <line
                x1={padLeft}
                y1={tick.y}
                x2={vbWidth - padRight}
                y2={tick.y}
                stroke={i === 0 ? 'var(--chart-grid-strong)' : 'var(--chart-grid)'}
                strokeWidth={i === 0 ? 1.5 : 1}
                strokeDasharray={i === 0 ? 'none' : '3 3'}
              />
              <text
                x={padLeft - 8}
                y={tick.y + 3.5}
                textAnchor="end"
                className="text-[10px] fill-slate-400 font-mono font-medium"
              >
                ₹{tick.val >= 1000 ? `${(tick.val / 1000).toFixed(tick.val % 1000 === 0 ? 0 : 1)}k` : tick.val}
              </text>
            </g>
          ))}

          {areaD && <path d={areaD} fill="url(#mrrGlassAreaGradient)" />}

          {pathD && (
            <path
              d={pathD}
              fill="none"
              stroke="var(--accent-primary)"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {points.map(pt => {
            const isHovered = hoveredIndex === pt.idx;
            const hitW = chartW / count;

            return (
              <g
                key={pt.d.month}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIndex(pt.idx)}
                onMouseLeave={() => setHoveredIndex(null)}
              >
                <rect
                  x={pt.x - hitW / 2}
                  y={padTop}
                  width={hitW}
                  height={chartH + padBottom}
                  fill="transparent"
                />

                {isHovered && (
                  <line
                    x1={pt.x}
                    y1={padTop}
                    x2={pt.x}
                    y2={padTop + chartH}
                    stroke="var(--accent-secondary)"
                    strokeWidth={1.5}
                    strokeDasharray="3 3"
                  />
                )}

                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered ? 6 : 4}
                  fill="#ffffff"
                  stroke="var(--accent-primary)"
                  strokeWidth={2.5}
                  className="transition-all duration-150"
                />

                <text
                  x={pt.x}
                  y={vbHeight - padBottom + 16}
                  textAnchor="middle"
                  className={`text-[10px] font-medium transition-colors ${
                    isHovered ? 'fill-white font-bold' : 'fill-slate-400'
                  }`}
                >
                  {pt.d.monthLabel || pt.d.month}
                </text>
              </g>
            );
          })}
        </svg>

        {activePoint && (
          <div
            className="absolute -top-3 z-20 pointer-events-none transform -translate-x-1/2 transition-all duration-150"
            style={{
              left: `${(activePoint.x / vbWidth) * 100}%`
            }}
          >
            <div className="theme-tooltip bg-slate-900/95 backdrop-blur-xl text-white rounded-xl shadow-2xl px-3 py-2 text-xs border border-slate-700 space-y-1 min-w-[165px]">
              <div className="font-semibold text-[11px] text-cyan-300 border-b border-white/10 pb-1">
                {activePoint.d.monthLabel || activePoint.d.month}
              </div>
              <div className="flex items-center justify-between gap-3 text-[11px]">
                <span className="text-slate-300">Monthly Revenue:</span>
                <span className="font-mono font-bold text-[#34D399]">
                  ₹{activePoint.d.totalRevenue.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 text-[10px] text-slate-300">
                <span>Consultations:</span>
                <span className="font-mono text-slate-100">
                  ₹{activePoint.d.consultationRevenue.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 text-[10px] text-slate-300">
                <span>Procedures:</span>
                <span className="font-mono text-slate-100">
                  ₹{activePoint.d.procedureRevenue.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 text-[10px] pt-1 border-t border-white/10 text-slate-300">
                <span>Unique Patients:</span>
                <span className="font-semibold text-[#34D399]">{activePoint.d.uniquePatients}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-center gap-6 pt-1 text-[11px] font-medium text-slate-300">
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-0.5 bg-[#3B82F6] inline-block" />
          <span className="w-2 h-2 rounded-full border-2 border-[#3B82F6] bg-white inline-block" />
          <span>Monthly Revenue Trend</span>
        </div>
      </div>
    </div>
  );
};

export const PracticeRevenueWidget: React.FC<PracticeRevenueWidgetProps> = ({
  revenue,
  onSelectPatient,
  onRefresh
}) => {
  const reduced = useReducedMotion();
  const [activeTab, setActiveTab] = useState<ChartTab>('daily');
  const [paymentStatusTab, setPaymentStatusTab] = useState<PaymentStatusTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<
    'all' | 'high_value' | 'with_procedures' | 'repeat_visits'
  >('all');
  const [sortBy, setSortBy] = useState<'revenue_desc' | 'visits_desc' | 'recent' | 'name'>(
    'revenue_desc'
  );
  const [showAllPatients, setShowAllPatients] = useState(false);
  const [expandedPatientId, setExpandedPatientId] = useState<string | null>(null);
  const [selectedPreviewPatientId, setSelectedPreviewPatientId] = useState<string | null>(null);
  const [markedPaidIds, setMarkedPaidIds] = useState<Record<string, 'paid' | 'pending'>>({});
  const [markingId, setMarkingId] = useState<string | null>(null);

  const getVisitPaymentStatus = useCallback(
    (v: VisitWithPaymentStatus): 'paid' | 'pending' => {
      if (markedPaidIds[v.consultationId]) {
        return markedPaidIds[v.consultationId];
      }
      return v.paymentStatus === 'pending' ? 'pending' : 'paid';
    },
    [markedPaidIds]
  );

  const handleMarkVisitPaid = async (patientId: string, consultationId: string) => {
    setMarkingId(consultationId);
    setMarkedPaidIds(prev => ({ ...prev, [consultationId]: 'paid' }));
    try {
      await api.patients.update(
        patientId,
        { consultationId, paymentStatus: 'paid' } as unknown as Partial<Patient>
      );
      fastCache.invalidate('api_/api/dashboard');
      onRefresh?.();
    } catch (err) {
      console.warn('Failed to mark visit paid:', err);
      setMarkedPaidIds(prev => {
        const next = { ...prev };
        delete next[consultationId];
        return next;
      });
    } finally {
      setMarkingId(null);
    }
  };

  const { pendingPaymentsTotal, pendingPaymentsCount } = useMemo(() => {
    if (!revenue) return { pendingPaymentsTotal: 0, pendingPaymentsCount: 0 };
    const breakdown = revenue.patientBreakdown || [];
    const hasVisitRows = breakdown.some(p => (p.visits || []).length > 0);
    if (hasVisitRows) {
      let total = 0;
      let count = 0;
      for (const p of breakdown) {
        for (const rawV of p.visits || []) {
          const v = rawV as VisitWithPaymentStatus;
          if (getVisitPaymentStatus(v) === 'pending') {
            total += v.totalAmount || 0;
            count += 1;
          }
        }
      }
      return { pendingPaymentsTotal: total, pendingPaymentsCount: count };
    }
    const revWithPending = revenue as RevenueWithPending;
    return {
      pendingPaymentsTotal: revWithPending.pendingPaymentsTotal ?? 0,
      pendingPaymentsCount: revWithPending.pendingPaymentsCount ?? 0
    };
  }, [revenue, getVisitPaymentStatus]);

  const filteredPatients = useMemo(() => {
    if (!revenue || !revenue.patientBreakdown) return [];
    let list = [...revenue.patientBreakdown];

    if (!showAllPatients) {
      list = list.filter(p => p.totalRevenue > 0 || p.visitCount > 0);
    }

    if (paymentStatusTab !== 'all') {
      list = list.filter(p => {
        const hasPending = (p.visits || []).some(
          rawV => getVisitPaymentStatus(rawV as VisitWithPaymentStatus) === 'pending'
        );
        return paymentStatusTab === 'pending' ? hasPending : !hasPending && p.visitCount > 0;
      });
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        p => p.patientName.toLowerCase().includes(q) || p.patientCode.toLowerCase().includes(q)
      );
    }

    if (filterType === 'high_value') {
      list = list.filter(p => p.totalRevenue >= 1500);
    } else if (filterType === 'with_procedures') {
      list = list.filter(p => p.procedureCount > 0);
    } else if (filterType === 'repeat_visits') {
      list = list.filter(p => p.visitCount >= 2);
    }

    list.sort((a, b) => {
      if (sortBy === 'revenue_desc') return b.totalRevenue - a.totalRevenue;
      if (sortBy === 'visits_desc') return b.visitCount - a.visitCount;
      if (sortBy === 'recent') {
        return new Date(b.lastVisitDate || 0).getTime() - new Date(a.lastVisitDate || 0).getTime();
      }
      if (sortBy === 'name') return a.patientName.localeCompare(b.patientName);
      return 0;
    });

    return list;
  }, [
    revenue,
    showAllPatients,
    paymentStatusTab,
    searchQuery,
    filterType,
    sortBy,
    getVisitPaymentStatus
  ]);

  const activePreviewPatient =
    filteredPatients.find(p => p.patientId === selectedPreviewPatientId) ||
    filteredPatients[0] ||
    null;

  const staggerVariants = getPageStaggerVariants(reduced);
  const listContainerVariants = getListContainerVariants(reduced);
  const listRowVariants = getListRowVariants(reduced);
  const detailPanelVariants = getDetailPanelVariants(reduced);

  if (!revenue) {
    return (
      <div className="space-y-5">
        <GlassSkeleton className="h-24 w-full rounded-2xl" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <GlassSkeleton className="h-32 w-full rounded-2xl" />
          <GlassSkeleton className="h-32 w-full rounded-2xl" />
          <GlassSkeleton className="h-32 w-full rounded-2xl" />
        </div>
        <GlassSkeleton className="h-72 w-full rounded-2xl" />
      </div>
    );
  }

  const handleExportCSV = () => {
    const headers = [
      'Patient Name',
      'Patient Code',
      'Age',
      'Gender',
      'Total Revenue (INR)',
      'Consultation Revenue (INR)',
      'Procedure Revenue (INR)',
      'Visit Count',
      'Procedure Count',
      'Last Visit Date',
      'Procedures Conducted'
    ];

    const rows = (revenue.patientBreakdown || []).map(p => [
      `"${p.patientName}"`,
      `"${p.patientCode}"`,
      p.age,
      p.gender,
      p.totalRevenue,
      p.consultationRevenue,
      p.procedureRevenue,
      p.visitCount,
      p.procedureCount,
      p.lastVisitDate ? p.lastVisitDate.split('T')[0] : 'N/A',
      `"${p.proceduresList.map(pr => `${pr.name} (₹${pr.cost})`).join('; ')}"`
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `practice_revenue_ledger_${new Date().toISOString().split('T')[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrint = () => {
    window.print();
  };

  const toggleExpand = (patientId: string) => {
    setExpandedPatientId(prev => (prev === patientId ? null : patientId));
  };

  const formatDate = (isoString?: string) => {
    if (!isoString) return 'N/A';
    try {
      return new Date(isoString).toLocaleDateString('en-IN', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      });
    } catch {
      return isoString;
    }
  };

  const hasAnyRevenue = revenue.allTimeRevenue > 0;
  const consultPct = hasAnyRevenue
    ? Math.round((revenue.totalConsultationsRevenue / revenue.allTimeRevenue) * 100)
    : 0;
  const procPct = hasAnyRevenue ? 100 - consultPct : 0;

  return (
    <motion.div
      variants={staggerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-5 text-slate-100"
    >
      {/* Top Header Card */}
      <GlassCard className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
            <Receipt className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-lg font-semibold text-slate-100 tracking-tight">
                Practice Revenue &amp; Billing Dashboard
              </h2>
              <LiveBadge label="LIVE LEDGER" showGreenOrb />
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              Daily collections, monthly trend, and itemized patient billing across past visits and procedures
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <motion.button
            type="button"
            onClick={handleExportCSV}
            whileHover={reduced ? undefined : { scale: 1.03 }}
            whileTap={reduced ? undefined : { scale: 0.95 }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900/70 hover:bg-slate-700/60 border border-slate-600 text-slate-100 rounded-xl text-xs font-semibold transition cursor-pointer"
            title="Download CSV breakdown"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#34D399]" />
            <span>Export CSV</span>
          </motion.button>

          <motion.button
            type="button"
            onClick={handlePrint}
            whileHover={reduced ? undefined : { scale: 1.03 }}
            whileTap={reduced ? undefined : { scale: 0.95 }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#3B82F6] hover:brightness-110 text-white rounded-xl text-xs font-semibold shadow-[0_8px_20px_rgba(59,130,246,0.45)] transition cursor-pointer"
            title="Print financial summary"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Ledger</span>
          </motion.button>
        </div>
      </GlassCard>

      {/* 3 Primary Reference Metric Cards + 3 Secondary Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* 1. Month to Date (MTD) */}
        <GlassCard className="p-5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 uppercase tracking-wider font-medium">
              Month to Date (MTD)
            </span>
            <StatusPill
              tone={revenue.mrrGrowthPercent >= 0 ? 'green' : 'pink'}
              label={
                revenue.lastMonthRevenue > 0
                  ? `${revenue.mrrGrowthPercent >= 0 ? '+' : ''}${revenue.mrrGrowthPercent}%`
                  : 'Active'
              }
            />
          </div>
          <div className="text-4xl font-semibold text-slate-100 tracking-tight">
            <AnimatedNumber value={revenue.currentMonthRevenue} prefix="₹" compactK />
          </div>
          <div className="text-xs text-slate-400">
            All-time total: ₹{revenue.allTimeRevenue.toLocaleString('en-IN')}
          </div>
        </GlassCard>

        {/* 2. Daily Total (Today) */}
        <GlassCard className="p-5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 uppercase tracking-wider font-medium">
              Daily Total (Today)
            </span>
            <Calendar className="w-4 h-4 text-[#34D399]" />
          </div>
          <div className="text-4xl font-semibold text-slate-100 tracking-tight">
            <AnimatedNumber value={revenue.dailyTotalRevenue} prefix="₹" />
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            {revenue.yesterdayRevenue > 0 ? (
              revenue.dailyChangePercent >= 0 ? (
                <>
                  <TrendingUp className="w-3.5 h-3.5 text-[#34D399]" />
                  <span className="text-[#34D399]">+{revenue.dailyChangePercent}% vs yesterday</span>
                </>
              ) : (
                <>
                  <TrendingDown className="w-3.5 h-3.5 text-[#F87171]" />
                  <span className="text-[#F87171]">{revenue.dailyChangePercent}% vs yesterday</span>
                </>
              )
            ) : (
              <span>Repeat patients (30d): ₹{revenue.monthlyRecurringRevenue.toLocaleString('en-IN')}</span>
            )}
          </div>
        </GlassCard>

        {/* 3. Pending Payments & Procedures Share */}
        <GlassCard className="p-5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 uppercase tracking-wider font-medium">
              Pending Payments
            </span>
            <StatusPill
              tone={pendingPaymentsCount > 0 ? 'amber' : 'green'}
              label={`${pendingPaymentsCount} pending`}
            />
          </div>
          <div className="text-4xl font-semibold text-slate-100 tracking-tight">
            <AnimatedNumber value={pendingPaymentsTotal} prefix="₹" />
          </div>
          <div className="text-xs text-slate-400">
            Procedures share: {procPct}% (₹{revenue.totalProceduresRevenue.toLocaleString('en-IN')})
          </div>
        </GlassCard>
      </div>

      {/* Visual Analytics & Trends Section */}
      <GlassCard className="p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-cyan-300" />
            <h3 className="text-xs font-semibold text-slate-100 uppercase tracking-wider">
              Revenue Dynamics &amp; Temporal Breakdown
            </h3>
          </div>

          <GlassFilterTabs<ChartTab>
            layoutGroupId="revenue-chart-tabs"
            activeTab={activeTab}
            onChange={setActiveTab}
            tabs={[
              { id: 'daily', label: 'Daily Trend (14d)' },
              { id: 'monthly', label: 'Monthly Trend (6m)' },
              { id: 'mix', label: 'Service Stream Mix' }
            ]}
          />
        </div>

        <div className="h-64 w-full pt-2">
          {activeTab === 'daily' && <DailyStackedBarChart data={revenue.dailyTrend || []} />}

          {activeTab === 'monthly' && <MonthlyMRRAreaChart data={revenue.monthlyTrend || []} />}

          {activeTab === 'mix' && (
            <div className="h-full flex flex-col justify-center space-y-5 px-2 sm:px-8">
              <div className="space-y-4">
                <AnimatedBar
                  index={0}
                  tone="blue"
                  value={consultPct}
                  max={100}
                  label={`Consultation Visits (${consultPct}%)`}
                  rightLabel={`₹${revenue.totalConsultationsRevenue.toLocaleString('en-IN')}`}
                  heightClass="h-3"
                />
                <AnimatedBar
                  index={1}
                  tone="green"
                  value={procPct}
                  max={100}
                  label={`Clinical Procedures (${procPct}%)`}
                  rightLabel={`₹${revenue.totalProceduresRevenue.toLocaleString('en-IN')}`}
                  heightClass="h-3"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-slate-900/60 p-4 rounded-xl border border-white/10">
                <div>
                  <span className="text-[10px] uppercase font-medium text-slate-400 block">
                    All-time Collections
                  </span>
                  <span className="text-lg font-semibold text-slate-100">
                    <AnimatedNumber value={revenue.allTimeRevenue} prefix="₹" />
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-medium text-slate-400 block">
                    Avg Rev / Patient
                  </span>
                  <span className="text-lg font-semibold text-[#34D399]">
                    <AnimatedNumber value={revenue.avgRevenuePerPatient} prefix="₹" />
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-medium text-slate-400 block">
                    Procedures Conducted
                  </span>
                  <span className="text-lg font-semibold text-cyan-300">
                    {revenue.totalProceduresCount} across {revenue.activeBillingPatientsCount} patient(s)
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </GlassCard>

      {/* Itemized Revenue Filter & Search Header */}
      <GlassCard className="p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <h3 className="text-sm font-semibold text-slate-100 tracking-tight">
              Itemized Revenue Breakdown by Patient
            </h3>
            <StatusPill tone="blue" label={`${filteredPatients.length} patient(s)`} />
          </div>

          {/* Sliding White-Pill Filter Tabs (All / Pending / Paid) */}
          <div className="flex items-center gap-3 flex-wrap">
            <GlassFilterTabs<PaymentStatusTab>
              layoutGroupId="revenue-payment-status"
              activeTab={paymentStatusTab}
              onChange={setPaymentStatusTab}
              tabs={[
                { id: 'all', label: 'All' },
                { id: 'pending', label: 'Pending', count: pendingPaymentsCount },
                { id: 'paid', label: 'Paid' }
              ]}
            />

            <div className="flex items-center gap-2 text-xs text-slate-300">
              <span>Show ₹0</span>
              <IOSToggle
                checked={showAllPatients}
                onChange={setShowAllPatients}
                activeColor="blue"
                label="Show all patients including zero revenue"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search patient name, code..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-600 bg-slate-900/70 text-slate-100 placeholder-slate-400 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={filterType}
              onChange={e => setFilterType(e.target.value as any)}
              className="text-xs border border-slate-600 rounded-xl px-3 py-2 bg-slate-900 text-slate-100 focus:outline-none focus:border-cyan-400 font-medium"
            >
              <option value="all">All Categories</option>
              <option value="high_value">High Spend (≥₹1.5k)</option>
              <option value="with_procedures">With Procedures</option>
              <option value="repeat_visits">Repeat Visits (≥2)</option>
            </select>

            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as any)}
              className="text-xs border border-slate-600 rounded-xl px-3 py-2 bg-slate-900 text-slate-100 focus:outline-none focus:border-cyan-400 font-medium"
            >
              <option value="revenue_desc">Highest Revenue</option>
              <option value="visits_desc">Most Visits</option>
              <option value="recent">Most Recent</option>
              <option value="name">Alphabetical</option>
            </select>
          </div>
        </div>
      </GlassCard>

      {/* Main Split: Itemized Ledger Table (Left) + Solid WHITE Invoice Preview Card (Right, Section 3.7) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <GlassCard
          noPadding
          className={`${
            activePreviewPatient ? 'lg:col-span-8' : 'lg:col-span-12'
          } overflow-hidden`}
        >
          {filteredPatients.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              No patient records match the selected search or filter criteria.
            </div>
          ) : (
            <div className="divide-y divide-white/10">
              <div className="bg-slate-900/60 px-4 py-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400 grid grid-cols-12 gap-3 items-center">
                <div className="col-span-4 sm:col-span-3">Patient</div>
                <div className="col-span-3 sm:col-span-2 text-right">Total Revenue</div>
                <div className="hidden sm:block col-span-2 text-center">Visits &amp; Fees</div>
                <div className="hidden sm:block col-span-3">Procedures</div>
                <div className="col-span-5 sm:col-span-2 text-right">Actions</div>
              </div>

              <AnimatePresence mode="popLayout">
                <motion.div
                  key={`rev-rows-${paymentStatusTab}-${filterType}-${sortBy}`}
                  variants={listContainerVariants}
                  initial="hidden"
                  animate="visible"
                  className="divide-y divide-white/10"
                >
                  {filteredPatients.map(p => {
                    const isExpanded = expandedPatientId === p.patientId;
                    const isSelected = activePreviewPatient?.patientId === p.patientId;
                    const patientPendingVisits = (p.visits || []).filter(
                      rawV => getVisitPaymentStatus(rawV as VisitWithPaymentStatus) === 'pending'
                    );

                    return (
                      <motion.div
                        key={p.patientId}
                        variants={listRowVariants}
                        layout
                        onMouseEnter={() => setSelectedPreviewPatientId(p.patientId)}
                        className={`transition-colors duration-120 ${
                          isSelected
                            ? 'bg-blue-50 dark:bg-slate-700/60'
                            : 'hover:bg-slate-100 dark:hover:bg-slate-700/50'
                        }`}
                      >
                        <div className="px-4 py-3.5 grid grid-cols-12 gap-3 items-center text-xs">
                          <div className="col-span-4 sm:col-span-3 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => onSelectPatient(p.patientId)}
                                className="font-semibold text-slate-100 hover:text-cyan-300 cursor-pointer truncate transition-colors text-left"
                              >
                                {p.patientName}
                              </button>
                              {p.visitCount > 0 && (
                                <StatusPill
                                  tone={patientPendingVisits.length > 0 ? 'amber' : 'green'}
                                  label={patientPendingVisits.length > 0 ? 'Pending' : 'Paid'}
                                />
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5 tabular-nums">
                              <span className="font-mono text-emerald-300">{p.patientCode}</span>
                              <span>·</span>
                              <span>
                                {p.age}y, {p.gender}
                              </span>
                            </div>
                          </div>

                          <div className="col-span-3 sm:col-span-2 text-right">
                            <div className="font-semibold text-slate-100 tabular-nums text-sm">
                              ₹{p.totalRevenue.toLocaleString('en-IN')}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {p.visitCount} encounter(s)
                            </div>
                          </div>

                          <div className="hidden sm:block col-span-2 text-center">
                            <span className="font-semibold text-slate-100 tabular-nums">
                              ₹{p.consultationRevenue.toLocaleString('en-IN')}
                            </span>
                            <span className="text-[10px] text-slate-400 block">
                              {p.visitCount} visit(s)
                            </span>
                          </div>

                          <div className="hidden sm:block col-span-3 min-w-0">
                            {p.procedureCount === 0 ? (
                              <span className="text-[11px] text-slate-400 italic">
                                No procedures
                              </span>
                            ) : (
                              <div>
                                <span className="font-semibold text-emerald-300 tabular-nums">
                                  ₹{p.procedureRevenue.toLocaleString('en-IN')}
                                </span>
                                <span className="text-[11px] text-slate-300 block truncate">
                                  {p.proceduresList.map(pr => pr.name).join(', ')}
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="col-span-5 sm:col-span-2 flex items-center justify-end gap-1.5">
                            {!isExpanded && patientPendingVisits.length > 0 && (
                              <button
                                type="button"
                                disabled={markingId === patientPendingVisits[0].consultationId}
                                onClick={() =>
                                  handleMarkVisitPaid(
                                    p.patientId,
                                    patientPendingVisits[0].consultationId
                                  )
                                }
                                className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-[#34D399] hover:brightness-110 text-slate-950 transition disabled:opacity-50 cursor-pointer"
                              >
                                {markingId === patientPendingVisits[0].consultationId
                                  ? 'Saving...'
                                  : 'Mark paid'}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => toggleExpand(p.patientId)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 transition cursor-pointer ${
                                isExpanded
                                  ? 'bg-[#3B82F6] text-white'
                                  : 'bg-slate-900/70 hover:bg-slate-700/60 border border-slate-600 text-slate-200'
                              }`}
                            >
                              <span>{isExpanded ? 'Hide' : 'Itemize'}</span>
                              {isExpanded ? (
                                <ChevronUp className="w-3 h-3" />
                              ) : (
                                <ChevronDown className="w-3 h-3" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => onSelectPatient(p.patientId)}
                              className="p-1 text-slate-400 hover:text-white transition cursor-pointer"
                              title="Open Patient Profile"
                            >
                              <ArrowRight className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="p-4 bg-slate-950/50 border-t border-white/10 space-y-4">
                            <div className="flex items-center justify-between border-b border-white/10 pb-2">
                              <span className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                                <Receipt className="w-3.5 h-3.5 text-[#34D399]" />
                                <span>Detailed Billing Ledger for {p.patientName}</span>
                              </span>
                              <span className="text-xs font-semibold text-emerald-300 tabular-nums">
                                Total Spend: ₹{p.totalRevenue.toLocaleString('en-IN')}
                              </span>
                            </div>

                            <div className="space-y-2">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                                Past Visits &amp; Encounter Fees:
                              </span>
                              {p.visits.length === 0 ? (
                                <p className="text-xs text-slate-400 italic">
                                  No past visits recorded.
                                </p>
                              ) : (
                                <div className="space-y-1.5">
                                  {p.visits.map((v, i) => {
                                    const visitStatus = getVisitPaymentStatus(
                                      v as VisitWithPaymentStatus
                                    );

                                    return (
                                      <div
                                        key={v.consultationId}
                                        className="p-3 rounded-xl bg-slate-800/70 border border-white/10 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                      >
                                        <div>
                                          <div className="flex items-center gap-2 flex-wrap">
                                            <span className="font-semibold text-slate-100">
                                              Visit #{p.visits.length - i} · {formatDate(v.date)}
                                            </span>
                                            <span className="text-[11px] text-slate-300">
                                              Attending: {v.doctorName}
                                            </span>
                                            <StatusPill
                                              tone={visitStatus === 'paid' ? 'green' : 'amber'}
                                              label={visitStatus === 'paid' ? 'Paid' : 'Pending'}
                                            />
                                          </div>
                                          <div className="text-[11px] text-slate-300 mt-0.5">
                                            Diagnoses:{' '}
                                            {v.diagnoses.join(', ') || 'General encounter'}
                                          </div>
                                        </div>

                                        <div className="text-right flex sm:flex-col items-center sm:items-end justify-between gap-1 pt-1 sm:pt-0 border-t sm:border-0 border-white/10">
                                          <div className="text-slate-300 text-[11px] tabular-nums">
                                            Consult: <strong className="text-slate-100">₹{v.fee}</strong>
                                            {v.procedures.length > 0 && (
                                              <span>
                                                {' '}
                                                + Proc:{' '}
                                                <strong className="text-emerald-300">
                                                  ₹
                                                  {v.procedures.reduce(
                                                    (s, pr) => s + pr.cost,
                                                    0
                                                  )}
                                                </strong>
                                              </span>
                                            )}
                                          </div>
                                          <div className="flex items-center gap-2">
                                            <span className="text-xs font-semibold text-slate-100 bg-slate-900/70 px-2 py-0.5 rounded-lg border border-slate-700 tabular-nums">
                                              Visit Total: ₹{v.totalAmount}
                                            </span>
                                            {visitStatus === 'pending' && (
                                              <button
                                                type="button"
                                                disabled={markingId === v.consultationId}
                                                onClick={() =>
                                                  handleMarkVisitPaid(
                                                    p.patientId,
                                                    v.consultationId
                                                  )
                                                }
                                                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#34D399] hover:brightness-110 text-slate-950 transition disabled:opacity-50 cursor-pointer"
                                              >
                                                {markingId === v.consultationId
                                                  ? 'Saving...'
                                                  : 'Mark paid'}
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </motion.div>
                    );
                  })}
                </motion.div>
              </AnimatePresence>
            </div>
          )}
        </GlassCard>

        {/* Right Solid WHITE Invoice Preview Card (Section 3.7: bg-white text-slate-900) */}
        <AnimatePresence mode="wait">
          {activePreviewPatient && (
            <motion.aside
              key={activePreviewPatient.patientId}
              variants={detailPanelVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="lg:col-span-4 space-y-3"
            >
              {(() => {
                const pendingVisits = (activePreviewPatient.visits || []).filter(
                  rawV => getVisitPaymentStatus(rawV as VisitWithPaymentStatus) === 'pending'
                );
                const isPending = pendingVisits.length > 0;
                return (
                  <>
                    <div className="detail-panel-card bg-white text-slate-900 rounded-2xl p-6 shadow-lg dark:shadow-2xl border border-slate-200 space-y-4">
                      <div className="flex items-start justify-between gap-2 pb-4 border-b border-slate-100">
                        <div>
                          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 block">
                            INV-{activePreviewPatient.patientCode}
                          </span>
                          <span className="text-[11px] text-slate-500 block mt-0.5">
                            Billed to
                          </span>
                          <h4 className="text-base font-bold text-slate-900">
                            {activePreviewPatient.patientName}
                          </h4>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            isPending
                              ? 'bg-amber-500/15 text-amber-700'
                              : 'bg-emerald-500/15 text-emerald-700'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isPending ? 'bg-amber-500' : 'bg-emerald-500'
                            }`}
                          />
                          {isPending ? 'Pending' : 'Paid'}
                        </span>
                      </div>

                      <div className="space-y-2.5 text-xs">
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Consultation Fees ({activePreviewPatient.visitCount})</span>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            ₹{activePreviewPatient.consultationRevenue.toLocaleString('en-IN')}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Clinical Procedures ({activePreviewPatient.procedureCount})</span>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            ₹{activePreviewPatient.procedureRevenue.toLocaleString('en-IN')}
                          </span>
                        </div>
                        {activePreviewPatient.proceduresList.slice(0, 2).map(proc => (
                          <div
                            key={proc.id}
                            className="flex items-center justify-between text-[11px] text-slate-500 pl-2 border-l-2 border-slate-200"
                          >
                            <span className="truncate max-w-[170px]">{proc.name}</span>
                            <span className="font-mono tabular-nums">₹{proc.cost}</span>
                          </div>
                        ))}
                      </div>

                      <div className="pt-4 border-t border-slate-200 flex items-baseline justify-between">
                        <span className="text-xs font-semibold text-slate-600">Total</span>
                        <span className="text-2xl font-bold text-slate-900 tabular-nums">
                          ₹{activePreviewPatient.totalRevenue.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>

                    {/* Action buttons below the white invoice card fade up after the panel (3.7) */}
                    <motion.div
                      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                      animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
                      transition={{ delay: 0.08, duration: 0.22 }}
                      className="grid grid-cols-3 gap-2"
                    >
                      {isPending ? (
                        <button
                          type="button"
                          disabled={markingId === pendingVisits[0].consultationId}
                          onClick={() =>
                            handleMarkVisitPaid(
                              activePreviewPatient.patientId,
                              pendingVisits[0].consultationId
                            )
                          }
                          className="py-2.5 px-3 rounded-xl bg-[#34D399] hover:brightness-110 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1 shadow-lg transition cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Mark paid</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => toggleExpand(activePreviewPatient.patientId)}
                          className="py-2.5 px-3 rounded-xl bg-[#34D399] hover:brightness-110 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1 shadow-lg transition cursor-pointer"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          <span>Itemize</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onSelectPatient(activePreviewPatient.patientId)}
                        className="py-2.5 px-3 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 border border-slate-600 text-slate-100 font-semibold text-xs flex items-center justify-center gap-1 transition cursor-pointer"
                      >
                        <span>Patient</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleExportCSV}
                        className="py-2.5 px-3 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 border border-slate-600 text-slate-100 font-semibold text-xs flex items-center justify-center gap-1 transition cursor-pointer"
                      >
                        <span>Download</span>
                      </button>
                    </motion.div>
                  </>
                );
              })()}
            </motion.aside>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
};
