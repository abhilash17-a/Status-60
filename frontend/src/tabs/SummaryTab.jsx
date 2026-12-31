import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, DollarSign, FileText, Loader2 } from 'lucide-react';
import { fmtNum, fmtPct, fmtUSD, fmtUSDShort, PALETTE, truncate } from '../utils/format';

function CustomTooltip({ active, payload, label, totalVal }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="bg-[#0F172A] text-white rounded-xl px-3.5 py-2.5 shadow-xl border border-slate-700 text-xs max-w-xs">
      {label && <p className="font-bold text-slate-100 mb-1.5 break-words">{label}</p>}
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
              <span className="flex items-center gap-1.5 text-slate-300">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color || entry.fill }}
                />
                {entry.name}
              </span>
              <span className="font-semibold text-white tabular-nums">
                {fmtUSD(val)} ({pct.toFixed(1)}%)
              </span>
            </div>
          );
        })}
        {payload.length === 1 && payload[0]?.payload?.count !== undefined && (
          <p className="text-[11px] text-slate-400 pt-1 border-t border-slate-700/80">
            {fmtNum(payload[0].payload.count)} invoice(s)
          </p>
        )}
      </div>
    </div>
  );
}

export default function SummaryTab({ data, loading }) {
  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-500 text-sm gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#1E3A5F]" /> Loading summary analytics...
      </div>
    );
  }
  if (!data) return null;

  const { kpis, category_exposure, ownership, aging_buckets, type_series, type_by_bucket } = data;
  const totalVal = kpis.total_value_usd || 0;

  const getBucketColor = (severity) => {
    if (severity === 'critical') return '#DC2626';
    if (severity === 'warning') return '#D97706';
    return '#1E3A5F';
  };

  const catChartData = category_exposure.slice(0, 12);
  const ownershipData = ownership.slice(0, 8);
  if (ownership.length > 8) {
    const rest = ownership.slice(8);
    const restSum = rest.reduce((acc, x) => acc + x.amount_usd, 0);
    const restCnt = rest.reduce((acc, x) => acc + x.count, 0);
    ownershipData.push({
      owner: `Others (${rest.length})`,
      amount_usd: restSum,
      count: restCnt,
      pct: totalVal > 0 ? (restSum / totalVal) * 100 : 0,
    });
  }

  return (
    <div className="space-y-5">
      {/* Unmapped Currency Notice */}
      {kpis.unmapped_currencies?.length > 0 && (
        <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            Note: Additional currencies detected (
            <strong>{kpis.unmapped_currencies.join(', ')}</strong>). Only <strong>INR</strong> is
            auto-converted to USD using the active FX rate; other values are summed as-is.
          </span>
        </div>
      )}

      {/* 3 KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex items-start justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Total Invoices
            </p>
            <p className="text-3xl font-extrabold text-[#0F172A] mt-1.5 tabular-nums">
              {fmtNum(kpis.total_invoices)}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {kpis.inr_row_count > 0
                ? `${fmtNum(kpis.inr_row_count)} INR row(s) converted in-memory`
                : 'Active filtered invoice rows'}
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-slate-100 text-[#1E3A5F] flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex items-start justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Total Value (USD)
            </p>
            <p className="text-3xl font-extrabold text-[#0F172A] mt-1.5 tabular-nums">
              {fmtUSD(kpis.total_value_usd)}
            </p>
            <p className="text-xs text-slate-500 mt-1">Non-destructive FX adjusted exposure</p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-[#1E3A5F] flex items-center justify-center">
            <DollarSign className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-amber-200 border-t-4 border-t-[#D97706] p-5 shadow-sm flex items-start justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#D97706]">
              &gt;90 Days Value (USD)
            </p>
            <p className="text-3xl font-extrabold text-[#D97706] mt-1.5 tabular-nums">
              {fmtUSD(kpis.over_90_value_usd)}
            </p>
            <div className="flex items-center gap-2 mt-1">
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                {fmtPct(kpis.over_90_pct)} of total value
              </span>
              <span className="text-xs text-slate-500">
                ({fmtNum(kpis.over_90_count)} inv)
              </span>
            </div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-[#D97706] flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* 4 Interactive Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Chart 1: Issue Category Exposure (Horizontal Bar) */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">Issue Category Exposure (USD)</h3>
              <p className="text-xs text-slate-500">Top {catChartData.length} bottleneck categories</p>
            </div>
          </div>
          <div className="h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={catChartData}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
                <XAxis
                  type="number"
                  tickFormatter={(v) => fmtUSD(v, true)}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={150}
                  tickFormatter={(v) => truncate(v, 22)}
                  tick={{ fontSize: 11, fill: '#334155' }}
                />
                <Tooltip content={<CustomTooltip totalVal={totalVal} />} />
                <Bar dataKey="amount_usd" name="Exposure (USD)" fill="#1E3A5F" radius={[0, 6, 6, 0]}>
                  {catChartData.map((_, i) => (
                    <Cell key={i} fill={i === 0 ? '#D97706' : '#1E3A5F'} fillOpacity={1 - i * 0.04} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Resolution Ownership (Donut) */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-[#0F172A]">
              Resolution Ownership (Action Owner)
            </h3>
            <p className="text-xs text-slate-500">Share of total pending exposure by owner</p>
          </div>
          <div className="h-[320px] flex flex-col sm:flex-row items-center gap-4">
            <div className="flex-1 w-full h-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={ownershipData}
                    dataKey="amount_usd"
                    nameKey="owner"
                    cx="50%"
                    cy="50%"
                    innerRadius="54%"
                    outerRadius="82%"
                    paddingAngle={2}
                  >
                    {ownershipData.map((_, i) => (
                      <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
                    ))}
                  </Pie>
                  <Tooltip content={<CustomTooltip totalVal={totalVal} />} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="w-full sm:w-52 max-h-[260px] overflow-y-auto space-y-2 pr-1">
              {ownershipData.map((o, i) => (
                <div key={o.owner} className="flex items-start justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 mt-0.5"
                      style={{ backgroundColor: PALETTE[i % PALETTE.length] }}
                    />
                    <span className="text-slate-700 truncate" title={o.owner}>
                      {o.owner}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-semibold text-slate-900 tabular-nums">
                      {fmtPct(o.pct)}
                    </p>
                    <p className="text-[10px] text-slate-500 tabular-nums">
                      {fmtUSDShort(o.amount_usd)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Chart 3: Ageing Buckets (Color-Graded Column) */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-start justify-between mb-4 gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">Ageing Buckets (Ageing Bucket2)</h3>
              <p className="text-xs text-slate-500">90+ days amber · 120+ days critical red</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-medium text-slate-600 shrink-0">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#1E3A5F]" /> &le;90d
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#D97706]" /> 90+d
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#DC2626]" /> 120+d
              </span>
            </div>
          </div>
          <div className="h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={aging_buckets} margin={{ top: 8, right: 16, left: 4, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="bucket"
                  tick={{ fontSize: 11, fill: '#334155' }}
                  interval={0}
                  angle={aging_buckets.length > 6 ? -20 : 0}
                  textAnchor={aging_buckets.length > 6 ? 'end' : 'middle'}
                />
                <YAxis
                  tickFormatter={(v) => fmtUSD(v, true)}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                />
                <Tooltip content={<CustomTooltip totalVal={totalVal} />} />
                <Bar dataKey="amount_usd" name="Value (USD)" radius={[6, 6, 0, 0]}>
                  {aging_buckets.map((entry, idx) => (
                    <Cell key={idx} fill={getBucketColor(entry.severity)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 4: Material vs Services Stacked Bar */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-[#0F172A]">
              Material vs. Services Across Ageing Buckets
            </h3>
            <p className="text-xs text-slate-500">Spend mix composition per aging bucket</p>
          </div>
          <div className="h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={type_by_bucket} margin={{ top: 8, right: 16, left: 4, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="bucket"
                  tick={{ fontSize: 11, fill: '#334155' }}
                  interval={0}
                  angle={type_by_bucket.length > 6 ? -20 : 0}
                  textAnchor={type_by_bucket.length > 6 ? 'end' : 'middle'}
                />
                <YAxis
                  tickFormatter={(v) => fmtUSD(v, true)}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                />
                <Tooltip content={<CustomTooltip totalVal={totalVal} />} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                {type_series.map((t, idx) => (
                  <Bar
                    key={t}
                    dataKey={t}
                    stackId="a"
                    fill={idx === 0 ? '#1E3A5F' : idx === 1 ? '#F59E0B' : PALETTE[(idx + 2) % PALETTE.length]}
                    radius={idx === type_series.length - 1 ? [6, 6, 0, 0] : [0, 0, 0, 0]}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
