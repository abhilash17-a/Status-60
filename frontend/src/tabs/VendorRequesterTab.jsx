import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDown, ArrowUp, Loader2, Search } from 'lucide-react';
import { fmtNum, fmtPct, fmtUSD, fmtUSDShort, truncate } from '../utils/format';

function RankedPanel({ title, subtitle, rows, isRequester = false, accentColor = '#1E3A5F' }) {
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState('amount_usd'); // 'count' | 'amount_usd' | 'pct_share'
  const [sortDir, setSortDir] = useState('desc');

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

  const topChart = processed.slice(0, 10).map((r) => ({
    label: isRequester ? r.eid_hid : truncate(r.name, 18),
    fullLabel: isRequester ? `${r.eid_hid} (${r.requestor})` : r.name,
    amount_usd: r.amount_usd,
    count: r.count,
    pct_share: r.pct_share,
  }));

  const SortIcon = ({ col }) => {
    if (sortKey !== col) return null;
    return sortDir === 'desc' ? (
      <ArrowDown className="w-3 h-3 inline ml-0.5" />
    ) : (
      <ArrowUp className="w-3 h-3 inline ml-0.5" />
    );
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#0F172A]">{title}</h3>
            <p className="text-xs text-slate-500">
              {subtitle} ({fmtNum(processed.length)} shown)
            </p>
          </div>
        </div>
        <div className="relative mt-3">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isRequester ? 'Search EID/HID or requestor name...' : 'Search vendor name...'
            }
            className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/30"
          />
        </div>
      </div>

      {/* Top 10 Mini Chart */}
      {topChart.length > 0 && (
        <div className="px-4 pt-3 pb-1 border-b border-slate-100 bg-slate-50/40">
          <div className="h-[190px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={topChart}
                layout="vertical"
                margin={{ top: 4, right: 18, left: 6, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
                <XAxis
                  type="number"
                  tickFormatter={(v) => fmtUSD(v, true)}
                  tick={{ fontSize: 10, fill: '#64748B' }}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={120}
                  tick={{ fontSize: 10, fill: '#334155' }}
                />
                <Tooltip
                  formatter={(value, _name, props) => [
                    `${fmtUSD(value)} (${fmtPct(props.payload.pct_share)})`,
                    props.payload.fullLabel,
                  ]}
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: 'none',
                    borderRadius: '10px',
                    fontSize: '11px',
                    color: '#FFFFFF',
                  }}
                />
                <Bar dataKey="amount_usd" fill={accentColor} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Ranked Sortable Table */}
      <div className="overflow-auto max-h-[420px]">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
            <tr className="text-[11px] uppercase tracking-wider text-slate-600">
              <th className="px-3 py-2.5 text-left font-bold w-10">#</th>
              <th className="px-3 py-2.5 text-left font-bold">
                {isRequester ? 'EID/HID & Requestor' : 'Vendor'}
              </th>
              <th
                onClick={() => toggleSort('count')}
                className="px-3 py-2.5 text-right font-bold cursor-pointer hover:text-[#0F172A] whitespace-nowrap"
              >
                Count <SortIcon col="count" />
              </th>
              <th
                onClick={() => toggleSort('amount_usd')}
                className="px-3 py-2.5 text-right font-bold cursor-pointer hover:text-[#0F172A] whitespace-nowrap"
              >
                Amount $ <SortIcon col="amount_usd" />
              </th>
              <th
                onClick={() => toggleSort('pct_share')}
                className="px-3 py-2.5 text-right font-bold cursor-pointer hover:text-[#0F172A] whitespace-nowrap"
              >
                % Share <SortIcon col="pct_share" />
              </th>
            </tr>
          </thead>
          <tbody>
            {processed.map((row, idx) => (
              <tr
                key={isRequester ? row.eid_hid : row.name}
                className="border-b border-slate-100 hover:bg-slate-50"
              >
                <td className="px-3 py-2 text-slate-400 font-medium tabular-nums">{idx + 1}</td>
                <td className="px-3 py-2">
                  {isRequester ? (
                    <div>
                      <span className="inline-block font-bold text-[#0F172A] bg-slate-100 px-1.5 py-0.5 rounded text-[11px]">
                        {row.eid_hid}
                      </span>
                      {row.requestor && row.requestor !== row.eid_hid && (
                        <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[180px]">
                          {row.requestor}
                        </p>
                      )}
                    </div>
                  ) : (
                    <span className="font-semibold text-slate-800">{row.name}</span>
                  )}
                </td>
                <td className="px-3 py-2 text-right font-medium text-slate-700 tabular-nums">
                  {fmtNum(row.count)}
                </td>
                <td className="px-3 py-2 text-right font-bold text-[#0F172A] tabular-nums">
                  {fmtUSDShort(row.amount_usd)}
                </td>
                <td className="px-3 py-2 text-right font-semibold text-amber-700 tabular-nums">
                  {fmtPct(row.pct_share)}
                </td>
              </tr>
            ))}
            {processed.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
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
      <div className="flex items-center justify-center py-24 text-slate-500 text-sm gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#1E3A5F]" /> Loading vendor & requester summaries...
      </div>
    );
  }
  if (!data) return null;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-bold text-[#0F172A]">Vendor & Requester Summary</h2>
        <p className="text-xs text-slate-500">
          Side-by-side ranked exposure with live search and clickable column sorting.
        </p>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <RankedPanel
          title="Vendor Summary"
          subtitle="Ranked by total pending exposure"
          rows={data.vendors || []}
          isRequester={false}
          accentColor="#1E3A5F"
        />
        <RankedPanel
          title="Requester Summary (EID/HID)"
          subtitle="Grouped by extracted employee / contractor ID"
          rows={data.requesters || []}
          isRequester={true}
          accentColor="#D97706"
        />
      </div>
    </div>
  );
}
