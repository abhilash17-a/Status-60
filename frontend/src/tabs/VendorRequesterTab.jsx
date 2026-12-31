import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDown, ArrowUp, Loader2, Search } from 'lucide-react';
import { useDisplay } from '../context/DisplayContext';
import { fmtNum, fmtPct } from '../utils/format';

function RankedPanel({ title, subtitle, rows, isRequester = false, accentColor = '#0B3D24' }) {
  const { formatMoney, formatMoneyAxis, unitLabel } = useDisplay();
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState('amount_usd'); // 'count' | 'amount_usd' | 'pct_share'
  const [sortDir, setSortDir] = useState('desc');
  const [chartLimit, setChartLimit] = useState('10'); // '10' | '20' | 'ALL'

  const toggleSort = (key) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const processed = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? rows.filter((r) =>
          isRequester
            ? (r.eid_hid || '').toLowerCase().includes(q) ||
              (r.requestor || '').toLowerCase().includes(q)
            : (r.name || '').toLowerCase().includes(q)
        )
      : rows;
    return [...filtered].sort((a, b) => {
      const av = Number(a[sortKey] || 0);
      const bv = Number(b[sortKey] || 0);
      return sortDir === 'desc' ? bv - av : av - bv;
    });
  }, [rows, search, sortKey, sortDir, isRequester]);

  const chartSlice =
    chartLimit === 'ALL'
      ? processed
      : processed.slice(0, Number(chartLimit) || 10);

  const topChart = chartSlice.map((r) => ({
    label: isRequester
      ? r.requestor && r.requestor !== r.eid_hid
        ? r.requestor
        : r.eid_hid
      : r.name,
    amount_usd: r.amount_usd,
    count: r.count,
    pct_share: r.pct_share,
  }));

  const chartHeight = Math.max(240, topChart.length * 32);
  const shouldScrollChart = topChart.length > 15;

  const SortIcon = ({ col }) => {
    if (sortKey !== col) return null;
    return sortDir === 'desc' ? (
      <ArrowDown className="w-3 h-3 inline ml-0.5 text-[#0B3D24]" />
    ) : (
      <ArrowUp className="w-3 h-3 inline ml-0.5 text-[#0B3D24]" />
    );
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/75 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex flex-col overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200/75">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: accentColor }}
              />
              <h3 className="text-sm font-bold text-[#111827]">{title}</h3>
            </div>
            <p className="text-xs text-[#6B7280] mt-0.5 pl-[18px]">
              {subtitle} ({fmtNum(processed.length)} shown)
            </p>
          </div>
          <select
            aria-label={`Chart display count for ${title}`}
            value={chartLimit}
            onChange={(e) => setChartLimit(e.target.value)}
            className="px-3 py-1 rounded-full text-[11px] font-semibold bg-[#F2F6F3] text-[#0B3D24] border border-[#DCE5DF] focus:outline-none focus:border-[#10A857] focus:ring-2 focus:ring-[#10A857]/20 cursor-pointer shrink-0"
          >
            <option value="10">Top 10</option>
            <option value="20">Top 20</option>
            <option value="ALL">All</option>
          </select>
        </div>
        <div className="relative mt-3">
          <Search className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isRequester ? 'Search EID/HID or requestor name...' : 'Search vendor name...'
            }
            className="w-full pl-9 pr-4 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4DF] rounded-full text-[#111827] placeholder:text-[#9CA3AF] focus:bg-white focus:outline-none focus:border-[#10A857] focus:ring-2 focus:ring-[#10A857]/20 transition-all"
          />
        </div>
      </div>

      {/* Horizontal Bar Chart — Direct Right-End Labels, NO Tooltip, Scrollable when >15 */}
      {topChart.length > 0 && (
        <div
          className={`px-4 pt-3.5 pb-2 border-b border-slate-100 bg-[#F9FBFA] ${
            shouldScrollChart ? 'max-h-[480px] overflow-y-auto' : ''
          }`}
        >
          <div style={{ height: `${chartHeight}px` }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={topChart}
                layout="vertical"
                margin={{ top: 4, right: 108, left: 6, bottom: 4 }}
                barCategoryGap="24%"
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
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  width={185}
                  interval={0}
                  tick={{ fontSize: 10.5, fill: '#374151' }}
                />
                <Bar
                  dataKey="amount_usd"
                  fill={accentColor}
                  radius={[0, 7, 7, 0]}
                  maxBarSize={18}
                  isAnimationActive={false}
                >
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
      )}

      {/* Ranked Sortable Table */}
      <div className="overflow-auto max-h-[440px]">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-[#F6F8F7] border-b border-slate-200/75 z-10">
            <tr className="text-[10.5px] uppercase tracking-wider text-[#6B7280]">
              <th className="px-3.5 py-2.5 text-left font-semibold w-10">#</th>
              <th className="px-3.5 py-2.5 text-left font-semibold">
                {isRequester ? 'EID/HID & Requestor' : 'Vendor'}
              </th>
              <th
                onClick={() => toggleSort('count')}
                className="px-3.5 py-2.5 text-right font-semibold cursor-pointer hover:text-[#111827] whitespace-nowrap select-none"
              >
                Count <SortIcon col="count" />
              </th>
              <th
                onClick={() => toggleSort('amount_usd')}
                className="px-3.5 py-2.5 text-right font-semibold cursor-pointer hover:text-[#111827] whitespace-nowrap select-none"
              >
                Amount ({unitLabel}) <SortIcon col="amount_usd" />
              </th>
              <th
                onClick={() => toggleSort('pct_share')}
                className="px-3.5 py-2.5 text-right font-semibold cursor-pointer hover:text-[#111827] whitespace-nowrap select-none"
              >
                % Share <SortIcon col="pct_share" />
              </th>
            </tr>
          </thead>
          <tbody>
            {processed.map((row, idx) => (
              <tr
                key={isRequester ? row.eid_hid : row.name}
                className="border-b border-slate-100 hover:bg-[#F7FAF8] transition-colors"
              >
                <td className="px-3.5 py-2.5 text-[#9CA3AF] font-medium tabular-nums align-top">
                  {idx + 1}
                </td>
                <td className="px-3.5 py-2.5 align-top">
                  {isRequester ? (
                    <div>
                      <span className="inline-block font-bold text-[#0B3D24] bg-[#E7EFEA] px-2 py-0.5 rounded-full text-[10.5px]">
                        {row.eid_hid}
                      </span>
                      {row.requestor && row.requestor !== row.eid_hid && (
                        <p className="text-[11px] text-[#374151] mt-0.5 whitespace-normal break-words">
                          {row.requestor}
                        </p>
                      )}
                    </div>
                  ) : (
                    <span className="font-semibold text-[#111827] whitespace-normal break-words">
                      {row.name}
                    </span>
                  )}
                </td>
                <td className="px-3.5 py-2.5 text-right font-medium text-[#374151] tabular-nums align-top">
                  {fmtNum(row.count)}
                </td>
                <td className="px-3.5 py-2.5 text-right font-bold text-[#111827] tabular-nums align-top whitespace-nowrap">
                  {formatMoney(row.amount_usd)}
                </td>
                <td className="px-3.5 py-2.5 text-right tabular-nums align-top">
                  <span
                    className={`inline-flex px-2 py-0.5 rounded-full font-semibold text-[10.5px] ${
                      isRequester
                        ? 'bg-[#10A857]/[0.12] text-[#0B3D24]'
                        : 'bg-[#0B3D24]/[0.08] text-[#0B3D24]'
                    }`}
                  >
                    {fmtPct(row.pct_share)}
                  </span>
                </td>
              </tr>
            ))}
            {processed.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-[#6B7280]">
                  No matching entries found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function VendorRequesterTab({ data, loading }) {
  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-24 text-[#6B7280] text-sm gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#0B3D24]" /> Loading vendor & requester summaries...
      </div>
    );
  }
  if (!data) return null;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-bold text-[#111827]">Vendor &amp; Requester Summary</h2>
        <p className="text-xs text-[#6B7280] mt-0.5">
          Side-by-side ranked exposure with full names, Top 10 / Top 20 / All chart selector, live search, and clickable column sorting.
        </p>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <RankedPanel
          title="Vendor Summary"
          subtitle="Ranked by total pending exposure"
          rows={data.vendors || []}
          isRequester={false}
          accentColor="#0B3D24"
        />
        <RankedPanel
          title="Requester Summary (EID/HID)"
          subtitle="Grouped by extracted employee / contractor ID"
          rows={data.requesters || []}
          isRequester={true}
          accentColor="#10A857"
        />
      </div>
    </div>
  );
}
