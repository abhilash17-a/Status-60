import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowUpRight,
  DollarSign,
  FileText,
  Loader2,
} from 'lucide-react';
import { useDisplay } from '../context/DisplayContext';
import { fmtNum, fmtPct } from '../utils/format';

const FOREST_DONUT_PALETTE = [
  '#0B3D24',
  '#10A857',
  '#1B6B42',
  '#4F8F6D',
  '#84B59A',
  '#D97706',
  '#374151',
  '#0D9488',
  '#6B7280',
];

const CATEGORY_RAMP = [
  '#0B3D24',
  '#0F4D2E',
  '#145F39',
  '#187245',
  '#10A857',
  '#2BB26A',
  '#43BA7B',
  '#5EC28D',
  '#79CA9F',
  '#94D2B1',
  '#ADDAC2',
  '#C4E3D2',
];

const TYPE_COLORS = ['#0B3D24', '#10A857', '#6B9E82', '#D97706', '#374151'];

function CustomTooltip({ active, payload, label, totalVal, formatMoney }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="bg-[#0B3D24] text-white rounded-xl px-3.5 py-2.5 shadow-xl border border-[#1D5A3B] text-xs max-w-xs">
      {label && <p className="font-semibold text-white mb-1.5 break-words">{label}</p>}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const val = Number(entry.value || 0);
          const pct =
            entry.payload?.pct !== undefined && payload.length === 1
              ? entry.payload.pct
              : totalVal > 0
              ? (val / totalVal) * 100
              : 0;
          return (
            <div key={idx} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-[#D1E3D8]">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color || entry.fill }}
                />
                {entry.name}
              </span>
              <span className="font-semibold text-white tabular-nums">
                {formatMoney(val)} ({pct.toFixed(1)}%)
              </span>
            </div>
          );
        })}
        {payload.length === 1 && payload[0]?.payload?.count !== undefined && (
          <p className="text-[11px] text-[#A8C9B6] pt-1 border-t border-[#1D5A3B]">
            {fmtNum(payload[0].payload.count)} invoice(s)
          </p>
        )}
      </div>
    </div>
  );
}

export default function SummaryTab({ data, loading }) {
  const { formatMoney, formatMoneyAxis, unitLabel, valueUnit } = useDisplay();

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-24 text-[#6B7280] text-sm gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#0B3D24]" /> Loading summary analytics...
      </div>
    );
  }
  if (!data) return null;

  const { kpis, category_exposure, ownership, aging_buckets, type_series, type_by_bucket } = data;
  const totalVal = kpis.total_value_usd || 0;

  if (
    (kpis?.total_invoices || 0) === 0 &&
    (!category_exposure || category_exposure.length === 0) &&
    (!aging_buckets || aging_buckets.length === 0)
  ) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/75 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-12 text-center">
        <div className="w-12 h-12 rounded-full bg-[#E7EFEA] text-[#0B3D24] flex items-center justify-center mx-auto mb-3">
          <FileText className="w-5 h-5" />
        </div>
        <h3 className="text-sm font-bold text-[#111827]">No matching invoices for current filters</h3>
        <p className="text-xs text-[#6B7280] mt-1 max-w-md mx-auto">
          Try clearing or adjusting your active Ageing Bucket, SBG, Category, or Type filters to view summary analytics.
        </p>
      </div>
    );
  }

  const getBucketColor = (severity) => {
    if (severity === 'critical') return '#DC2626';
    if (severity === 'warning') return '#D97706';
    return '#0B3D24';
  };

  const catChartData = category_exposure.slice(0, 12);
  const catChartHeight = Math.max(320, catChartData.length * 30);

  const ownershipData = ownership.slice(0, 6);
  if (ownership.length > 6) {
    const rest = ownership.slice(6);
    const restSum = rest.reduce((acc, x) => acc + x.amount_usd, 0);
    const restCnt = rest.reduce((acc, x) => acc + x.count, 0);
    ownershipData.push({
      owner: `Others (${rest.length})`,
      amount_usd: restSum,
      count: restCnt,
      pct: totalVal > 0 ? (restSum / totalVal) * 100 : 0,
    });
  }

  const isCriticalShare = (kpis.over_90_pct || 0) >= 50;
  const unitHint = valueUnit === 'K' ? 'in thousands (K)' : 'absolute values';

  return (
    <div className="space-y-5">
      {/* Unmapped Currency Notice */}
      {kpis.unmapped_currencies?.length > 0 && (
        <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-amber-50 border border-amber-200/80 text-xs text-amber-900 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
          <span>
            Note: Additional currencies detected (
            <strong>{kpis.unmapped_currencies.join(', ')}</strong>). Only <strong>INR</strong> is
            auto-converted to USD using the active exchange rate; other values are summed as-is.
          </span>
        </div>
      )}

      {/* Asymmetric Executive Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Left / Main Area (8 cols) */}
        <div className="xl:col-span-8 flex flex-col gap-5 min-w-0">
          {/* 3 KPI Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Hero KPI: Total Value in Deep Forest Pine */}
            <div className="relative overflow-hidden rounded-2xl bg-[#0B3D24] text-white p-5 shadow-[0_8px_24px_-12px_rgba(11,61,36,0.45)] flex flex-col justify-between min-h-[146px]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-8 -top-10 w-36 h-36 rounded-full bg-[#10A857]/20 blur-2xl"
              />
              <div className="relative flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B8D4C4]">
                  Total Value ({unitLabel})
                </p>
                <div className="w-9 h-9 rounded-full bg-white/[0.12] border border-white/15 flex items-center justify-center shrink-0">
                  <DollarSign className="w-4 h-4 text-[#4ADE80]" />
                </div>
              </div>
              <div className="relative mt-3">
                <p className="text-2xl 2xl:text-[28px] font-bold tracking-tight tabular-nums leading-tight">
                  {formatMoney(kpis.total_value_usd)}
                </p>
                <div className="flex items-center gap-1.5 mt-2">
                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#10A857]/25 text-[#BBF7D0]">
                    <ArrowUpRight className="w-3 h-3" /> Rate Adjusted
                  </span>
                  <span className="text-[11px] text-[#B8D4C4] truncate">USD Exposure</span>
                </div>
              </div>
            </div>

            {/* KPI 2: Total Invoices */}
            <div className="bg-white rounded-2xl border border-slate-200/75 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex flex-col justify-between min-h-[146px]">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                  Total Invoices
                </p>
                <div className="w-9 h-9 rounded-full bg-[#E7EFEA] text-[#0B3D24] flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-2xl 2xl:text-[28px] font-bold text-[#111827] tracking-tight tabular-nums leading-tight">
                  {fmtNum(kpis.total_invoices)}
                </p>
                <p className="text-[11px] text-[#6B7280] mt-2 truncate">
                  {kpis.inr_row_count > 0
                    ? `${fmtNum(kpis.inr_row_count)} INR row(s) converted`
                    : 'Active filtered invoice rows'}
                </p>
              </div>
            </div>

            {/* KPI 3: >90 Days Value */}
            <div className="bg-white rounded-2xl border border-slate-200/75 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex flex-col justify-between min-h-[146px]">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                  &gt;90 Days Value ({unitLabel})
                </p>
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                    isCriticalShare
                      ? 'bg-red-50 text-[#DC2626]'
                      : 'bg-amber-50 text-[#D97706]'
                  }`}
                >
                  <AlertTriangle className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-2xl 2xl:text-[28px] font-bold text-[#111827] tracking-tight tabular-nums leading-tight">
                  {formatMoney(kpis.over_90_value_usd)}
                </p>
                <div className="flex items-center flex-wrap gap-1.5 mt-2">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      isCriticalShare
                        ? 'bg-red-50 text-[#DC2626] border border-red-200/80'
                        : 'bg-amber-50 text-[#D97706] border border-amber-200/80'
                    }`}
                  >
                    {fmtPct(kpis.over_90_pct)} of total
                  </span>
                  <span className="text-[11px] text-[#6B7280] tabular-nums">
                    ({fmtNum(kpis.over_90_count)} inv)
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Chart: Ageing Buckets */}
          <div className="bg-white rounded-2xl border border-slate-200/75 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
            <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
              <div>
                <h3 className="text-sm font-bold text-[#111827]">
                  Ageing Buckets
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Exposure by overdue age tier ({unitHint}) · urgency highlighted above 90 days
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-medium text-[#6B7280] shrink-0 bg-[#F6F8F7] px-3 py-1 rounded-full border border-[#E5EBE7]">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#0B3D24]" /> &le;90d
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#D97706]" /> 90+d
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#DC2626]" /> 120+d
                </span>
              </div>
            </div>
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={aging_buckets}
                  margin={{ top: 24, right: 16, left: 6, bottom: 20 }}
                  barCategoryGap="24%"
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5EBE7" />
                  <XAxis
                    dataKey="bucket"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#374151' }}
                    interval={0}
                    angle={aging_buckets.length > 6 ? -20 : 0}
                    textAnchor={aging_buckets.length > 6 ? 'end' : 'middle'}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    width={92}
                    tickFormatter={(v) => formatMoneyAxis(v)}
                    tick={{ fontSize: 10.5, fill: '#6B7280' }}
                  />
                  <Tooltip
                    cursor={{ fill: '#F1F5F2' }}
                    content={<CustomTooltip totalVal={totalVal} formatMoney={formatMoney} />}
                  />
                  <Bar
                    dataKey="amount_usd"
                    name={`Value (${unitLabel})`}
                    radius={[12, 12, 4, 4]}
                    maxBarSize={48}
                  >
                    {aging_buckets.map((entry, idx) => (
                      <Cell key={idx} fill={getBucketColor(entry.severity)} />
                    ))}
                    <LabelList
                      dataKey="amount_usd"
                      position="top"
                      formatter={(v) => formatMoney(v)}
                      style={{ fill: '#111827', fontSize: 10.5, fontWeight: 600 }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Chart: Material vs Services Across Ageing Buckets */}
          <div className="bg-white rounded-2xl border border-slate-200/75 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex-1">
            <div className="mb-4">
              <h3 className="text-sm font-bold text-[#111827]">
                Material vs. Services Across Ageing Buckets
              </h3>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Spend mix composition per overdue aging tier ({unitHint})
              </p>
            </div>
            <div className="h-[290px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={type_by_bucket}
                  margin={{ top: 12, right: 16, left: 6, bottom: 20 }}
                  barCategoryGap="24%"
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5EBE7" />
                  <XAxis
                    dataKey="bucket"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#374151' }}
                    interval={0}
                    angle={type_by_bucket.length > 6 ? -20 : 0}
                    textAnchor={type_by_bucket.length > 6 ? 'end' : 'middle'}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    width={92}
                    tickFormatter={(v) => formatMoneyAxis(v)}
                    tick={{ fontSize: 10.5, fill: '#6B7280' }}
                  />
                  <Tooltip
                    cursor={{ fill: '#F1F5F2' }}
                    content={<CustomTooltip totalVal={totalVal} formatMoney={formatMoney} />}
                  />
                  <Legend
                    iconType="circle"
                    iconSize={8}
                    wrapperStyle={{ fontSize: '12px', color: '#374151', paddingTop: '6px' }}
                  />
                  {type_series.map((t, idx) => (
                    <Bar
                      key={t}
                      dataKey={t}
                      stackId="a"
                      maxBarSize={48}
                      fill={TYPE_COLORS[idx % TYPE_COLORS.length]}
                      radius={
                        idx === type_series.length - 1 ? [10, 10, 0, 0] : [0, 0, 0, 0]
                      }
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Right Featured Column (4 cols) */}
        <div className="xl:col-span-4 flex flex-col gap-5 min-w-0">
          {/* Soft Sage Gradient Featured Card: Resolution Ownership Donut */}
          <div className="rounded-2xl bg-gradient-to-b from-[#E7EFEA] to-[#BDD0C5] border border-[#CFDCD4] p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex flex-col">
            <div className="flex items-start justify-between gap-2 mb-2">
              <div>
                <h3 className="text-sm font-bold text-[#0B3D24]">
                  Resolution Ownership
                </h3>
                <p className="text-xs text-[#3D5A49] mt-0.5">
                  Action Owner share of pending exposure
                </p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-white/70 text-[#0B3D24] border border-white/80 shrink-0">
                {ownership.length} owner{ownership.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="relative h-[220px] w-full my-1">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={ownershipData}
                    dataKey="amount_usd"
                    nameKey="owner"
                    cx="50%"
                    cy="50%"
                    innerRadius="62%"
                    outerRadius="88%"
                    paddingAngle={2.5}
                    stroke="rgba(255,255,255,0.6)"
                    strokeWidth={1.5}
                  >
                    {ownershipData.map((_, i) => (
                      <Cell
                        key={i}
                        fill={FOREST_DONUT_PALETTE[i % FOREST_DONUT_PALETTE.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    content={<CustomTooltip totalVal={totalVal} formatMoney={formatMoney} />}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#3D5A49]">
                  Total {unitLabel}
                </span>
                <span className="text-sm font-bold text-[#0B3D24] tabular-nums leading-tight mt-0.5">
                  {formatMoney(totalVal)}
                </span>
              </div>
            </div>

            {/* Sleek Percentage Rows */}
            <div className="space-y-1.5 mt-2 max-h-[240px] overflow-y-auto pr-0.5">
              {ownershipData.map((o, i) => (
                <div
                  key={o.owner}
                  className="flex items-start justify-between gap-2 px-3 py-2 rounded-xl bg-white/75 backdrop-blur-sm border border-white/80 text-xs"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 mt-1"
                      style={{
                        backgroundColor:
                          FOREST_DONUT_PALETTE[i % FOREST_DONUT_PALETTE.length],
                      }}
                    />
                    <span className="font-medium text-[#111827] whitespace-normal break-words">
                      {o.owner}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span className="text-[11px] text-[#6B7280]">
                      {formatMoney(o.amount_usd)}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-[#0B3D24]/10 text-[#0B3D24] text-[10px] font-bold min-w-[44px] text-right">
                      {fmtPct(o.pct)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Category Exposure (Horizontal Bar — Direct Right-End Labels, NO Tooltip) */}
          <div className="bg-white rounded-2xl border border-slate-200/75 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex-1 flex flex-col">
            <div className="mb-3">
              <h3 className="text-sm font-bold text-[#111827]">
                Category Exposure
              </h3>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Top {catChartData.length} categories ({unitLabel})
              </p>
            </div>
            <div className="flex-1" style={{ height: `${catChartHeight}px`, minHeight: '320px' }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={catChartData}
                  layout="vertical"
                  margin={{ top: 4, right: 108, left: 4, bottom: 4 }}
                  barCategoryGap="22%"
                >
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E5EBE7" />
                  <XAxis
                    type="number"
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => formatMoneyAxis(v)}
                    tick={{ fontSize: 10, fill: '#6B7280' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="category"
                    axisLine={false}
                    tickLine={false}
                    width={165}
                    interval={0}
                    tick={{ fontSize: 10.5, fill: '#374151' }}
                  />
                  <Bar
                    dataKey="amount_usd"
                    name={`Exposure (${unitLabel})`}
                    radius={[0, 8, 8, 0]}
                    maxBarSize={20}
                    isAnimationActive={false}
                  >
                    {catChartData.map((_, i) => (
                      <Cell
                        key={i}
                        fill={CATEGORY_RAMP[i % CATEGORY_RAMP.length]}
                      />
                    ))}
                    <LabelList
                      dataKey="amount_usd"
                      position="right"
                      formatter={(v) => formatMoney(v)}
                      style={{ fill: '#111827', fontSize: 11, fontWeight: 600 }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
