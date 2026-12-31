import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronDown, ChevronRight, Loader2, Search } from 'lucide-react';
import { fmtNum, fmtPct, fmtUSD, PALETTE, truncate } from '../utils/format';

function VendorTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0]?.payload;
  return (
    <div className="bg-[#0F172A] text-white rounded-xl p-3 shadow-xl border border-slate-700 text-xs max-w-xs">
      <p className="font-bold text-white break-words">{row?.vendor_name || label}</p>
      <p className="text-[11px] text-amber-300 mb-1.5">Cost Center: {row?.cost_center}</p>
      <div className="space-y-1">
        {payload
          .filter((p) => Number(p.value) > 0)
          .sort((a, b) => Number(b.value) - Number(a.value))
          .map((p, i) => (
            <div key={i} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-slate-300 truncate">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                {p.name}
              </span>
              <span className="font-semibold tabular-nums">{fmtUSD(p.value)}</span>
            </div>
          ))}
      </div>
      <div className="mt-1.5 pt-1.5 border-t border-slate-700 flex justify-between font-bold">
        <span>Total ({fmtNum(row?.count)} inv)</span>
        <span>
          {fmtUSD(row?.total_usd)} ({fmtPct(row?.pct)})
        </span>
      </div>
    </div>
  );
}

export default function TopVendorsTab({ data, loading }) {
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState({});

  const filteredTable = useMemo(() => {
    const rows = data?.table_rows || [];
    if (!search.trim()) return rows;
    const q = search.toLowerCase();
    return rows.filter(
      (r) =>
        r.vendor_name.toLowerCase().includes(q) ||
        r.primary_cost_center.toLowerCase().includes(q) ||
        r.subcategories.some(
          (s) =>
            s.subcategory.toLowerCase().includes(q) ||
            s.category.toLowerCase().includes(q)
        )
    );
  }, [data, search]);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-500 text-sm gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#1E3A5F]" /> Loading Top 25 vendors...
      </div>
    );
  }
  if (!data) return null;

  const { categories = [], chart_rows = [] } = data;
  const chartHeight = Math.max(420, chart_rows.length * 28);

  const toggleExpand = (name) => {
    setExpanded((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  return (
    <div className="space-y-5">
      {/* Stacked Horizontal Bar Chart grouped by Cost Center & colored by Issue Category */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
        <div className="mb-4">
          <h3 className="text-sm font-bold text-[#0F172A]">
            Top 25 Vendors — Grouped by Cost Center, Colored by Issue Category
          </h3>
          <p className="text-xs text-slate-500">
            Bars are sorted within primary Cost Center groups to expose concentrated vendor risk.
          </p>
        </div>
        <div style={{ height: `${chartHeight}px` }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chart_rows.map((r) => ({
                ...r,
                displayLabel: `${truncate(r.cost_center, 12)} | ${truncate(r.vendor_name, 22)}`,
              }))}
              layout="vertical"
              margin={{ top: 4, right: 28, left: 16, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
              <XAxis
                type="number"
                tickFormatter={(v) => fmtUSD(v, true)}
                tick={{ fontSize: 11, fill: '#64748B' }}
              />
              <YAxis
                type="category"
                dataKey="displayLabel"
                width={230}
                tick={{ fontSize: 10.5, fill: '#334155' }}
              />
              <Tooltip content={<VendorTooltip />} />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              {categories.map((cat, idx) => (
                <Bar
                  key={cat}
                  dataKey={cat}
                  stackId="v"
                  fill={PALETTE[idx % PALETTE.length]}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Searchable Expandable Drill-Down Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#0F172A]">
              Top 25 Vendor Drill-Down Table
            </h3>
            <p className="text-xs text-slate-500">
              Click any vendor row to expand Subcategory, Invoice Amount ($), and Invoice Count.
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search vendor, cost center, subcategory..."
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/30"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                <th className="px-4 py-3 text-left font-bold">Vendor / Subcategory</th>
                <th className="px-4 py-3 text-left font-bold">Cost Center</th>
                <th className="px-4 py-3 text-right font-bold">Invoice Count</th>
                <th className="px-4 py-3 text-right font-bold">Invoice Amount ($)</th>
                <th className="px-4 py-3 text-right font-bold">% Share</th>
              </tr>
            </thead>
            <tbody>
              {filteredTable.map((row) => {
                const isOpen = !!expanded[row.vendor_name];
                return (
                  <React.Fragment key={row.vendor_name}>
                    <tr
                      onClick={() => toggleExpand(row.vendor_name)}
                      className="border-b border-slate-100 hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3 font-semibold text-[#0F172A] flex items-center gap-2">
                        {isOpen ? (
                          <ChevronDown className="w-4 h-4 text-[#1E3A5F] shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span>{row.vendor_name}</span>
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                          {row.subcategories.length} sub
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{row.primary_cost_center}</td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums">
                        {fmtNum(row.count)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-[#0F172A] tabular-nums">
                        {fmtUSD(row.amount_usd)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-amber-700 tabular-nums">
                        {fmtPct(row.pct)}
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="bg-slate-50/70">
                        <td colSpan={5} className="px-10 py-2">
                          <table className="w-full text-[11px] border border-slate-200 rounded-lg overflow-hidden bg-white">
                            <thead>
                              <tr className="bg-slate-100 text-slate-600">
                                <th className="px-3 py-1.5 text-left font-semibold">Subcategory</th>
                                <th className="px-3 py-1.5 text-left font-semibold">Category</th>
                                <th className="px-3 py-1.5 text-left font-semibold">Cost Center</th>
                                <th className="px-3 py-1.5 text-right font-semibold">Invoice Count</th>
                                <th className="px-3 py-1.5 text-right font-semibold">Invoice Amount ($)</th>
                              </tr>
                            </thead>
                            <tbody>
                              {row.subcategories.map((sub, i) => (
                                <tr key={i} className="border-t border-slate-100">
                                  <td className="px-3 py-1.5 font-medium text-slate-800">
                                    {sub.subcategory}
                                  </td>
                                  <td className="px-3 py-1.5 text-slate-600">{sub.category}</td>
                                  <td className="px-3 py-1.5 text-slate-500">{sub.cost_center}</td>
                                  <td className="px-3 py-1.5 text-right tabular-nums">
                                    {fmtNum(sub.count)}
                                  </td>
                                  <td className="px-3 py-1.5 text-right font-semibold text-[#1E3A5F] tabular-nums">
                                    {fmtUSD(sub.amount_usd)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
              {filteredTable.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    No vendors match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
