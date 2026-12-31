import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Loader2,
  Search,
} from 'lucide-react';
import { useDisplay } from '../context/DisplayContext';
import { fmtNum } from '../utils/format';

function buildFallbackSbgGroups(tableRows = []) {
  const sbgMap = new Map();
  for (const row of tableRows) {
    const subs = row.subcategories || [];
    if (subs.length === 0) {
      const sbg = row.primary_cost_center || 'Unassigned';
      if (!sbgMap.has(sbg)) sbgMap.set(sbg, new Map());
      const vMap = sbgMap.get(sbg);
      if (!vMap.has(row.vendor_name)) vMap.set(row.vendor_name, []);
      vMap.get(row.vendor_name).push({
        category: 'Uncategorized',
        subcategory: '—',
        amount_usd: Number(row.amount_usd || 0),
        count: Number(row.count || 0),
      });
    } else {
      for (const s of subs) {
        const sbg = s.cost_center || row.primary_cost_center || 'Unassigned';
        if (!sbgMap.has(sbg)) sbgMap.set(sbg, new Map());
        const vMap = sbgMap.get(sbg);
        if (!vMap.has(row.vendor_name)) vMap.set(row.vendor_name, []);
        vMap.get(row.vendor_name).push({
          category: s.category || 'Uncategorized',
          subcategory: s.subcategory || '—',
          amount_usd: Number(s.amount_usd || 0),
          count: Number(s.count || 0),
        });
      }
    }
  }

  return Array.from(sbgMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([sbg, vMap]) => {
      const vendors = Array.from(vMap.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([vendor_name, rows]) => {
          const sortedRows = [...rows].sort(
            (x, y) =>
              x.category.localeCompare(y.category) ||
              x.subcategory.localeCompare(y.subcategory)
          );
          return {
            vendor_name,
            total_usd: sortedRows.reduce((acc, r) => acc + r.amount_usd, 0),
            total_count: sortedRows.reduce((acc, r) => acc + r.count, 0),
            rows: sortedRows,
          };
        });
      return {
        sbg,
        total_usd: vendors.reduce((acc, v) => acc + v.total_usd, 0),
        total_count: vendors.reduce((acc, v) => acc + v.total_count, 0),
        vendors,
      };
    });
}

function buildFallbackCombinedRows(sbgGroups = []) {
  const vendorBuckets = new Map();
  for (const grp of sbgGroups) {
    for (const v of grp.vendors || []) {
      if (!vendorBuckets.has(v.vendor_name)) {
        vendorBuckets.set(v.vendor_name, {
          vendor_name: v.vendor_name,
          vendor_total_usd: 0,
          vendor_total_count: 0,
          rows: [],
        });
      }
      const bucket = vendorBuckets.get(v.vendor_name);
      for (const r of v.rows || []) {
        const amt = Number(r.amount_usd || 0);
        const cnt = Number(r.count || 0);
        bucket.vendor_total_usd += amt;
        bucket.vendor_total_count += cnt;
        bucket.rows.push({
          sbg: grp.sbg,
          vendor_name: v.vendor_name,
          category: r.category,
          subcategory: r.subcategory,
          amount_usd: amt,
          count: cnt,
        });
      }
    }
  }
  const ranked = Array.from(vendorBuckets.values()).sort(
    (a, b) => b.vendor_total_usd - a.vendor_total_usd
  );
  const out = [];
  ranked.forEach((v, idx) => {
    const sortedRows = [...v.rows].sort((a, b) => b.amount_usd - a.amount_usd);
    for (const r of sortedRows) {
      out.push({
        ...r,
        vendor_rank: idx + 1,
        vendor_total_usd: v.vendor_total_usd,
        vendor_total_count: v.vendor_total_count,
      });
    }
  });
  return out;
}

export default function TopVendorsTab({ data, loading }) {
  const { formatMoney, unitLabel } = useDisplay();
  const [viewMode, setViewMode] = useState('combined'); // 'combined' (default) | 'grouped'
  const [sbgFilter, setSbgFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [collapsedSbgs, setCollapsedSbgs] = useState({});
  const [collapsedVendors, setCollapsedVendors] = useState({});

  const baseGroups = useMemo(() => {
    if (Array.isArray(data?.sbg_groups) && data.sbg_groups.length > 0) {
      return data.sbg_groups;
    }
    return buildFallbackSbgGroups(data?.table_rows || []);
  }, [data]);

  const baseCombinedRows = useMemo(() => {
    if (Array.isArray(data?.combined_rows) && data.combined_rows.length > 0) {
      return data.combined_rows;
    }
    return buildFallbackCombinedRows(baseGroups);
  }, [data, baseGroups]);

  const allSbgOptions = useMemo(() => {
    const set = new Set();
    for (const g of baseGroups) {
      if (g.sbg) set.add(g.sbg);
    }
    for (const r of baseCombinedRows) {
      if (r.sbg) set.add(r.sbg);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [baseGroups, baseCombinedRows]);

  // Filtered Combined rows (ranked descending by vendor total invoice amount)
  const filteredCombinedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseCombinedRows.filter((r) => {
      if (sbgFilter !== 'ALL' && r.sbg !== sbgFilter) return false;
      if (!q) return true;
      return (
        (r.sbg || '').toLowerCase().includes(q) ||
        (r.vendor_name || '').toLowerCase().includes(q) ||
        (r.category || '').toLowerCase().includes(q) ||
        (r.subcategory || '').toLowerCase().includes(q)
      );
    });
  }, [baseCombinedRows, sbgFilter, search]);

  // Group filtered combined rows by vendor preserving descending rank order
  const combinedVendors = useMemo(() => {
    const map = new Map();
    for (const r of filteredCombinedRows) {
      if (!map.has(r.vendor_name)) {
        map.set(r.vendor_name, {
          vendor_name: r.vendor_name,
          rows: [],
          total_usd: 0,
          total_count: 0,
        });
      }
      const entry = map.get(r.vendor_name);
      entry.rows.push(r);
      entry.total_usd += Number(r.amount_usd || 0);
      entry.total_count += Number(r.count || 0);
    }
    return Array.from(map.values()).sort((a, b) => b.total_usd - a.total_usd);
  }, [filteredCombinedRows]);

  // Filtered Grouped-by-SBG rows
  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const result = [];
    for (const grp of baseGroups) {
      if (sbgFilter !== 'ALL' && grp.sbg !== sbgFilter) continue;
      const sbgMatch = !q || (grp.sbg || '').toLowerCase().includes(q);
      const matchedVendors = [];
      for (const v of grp.vendors || []) {
        const vendorMatch = (v.vendor_name || '').toLowerCase().includes(q);
        const rows =
          sbgMatch || vendorMatch
            ? v.rows || []
            : (v.rows || []).filter(
                (r) =>
                  (r.category || '').toLowerCase().includes(q) ||
                  (r.subcategory || '').toLowerCase().includes(q)
              );
        if (rows.length > 0) {
          matchedVendors.push({
            ...v,
            rows,
            total_usd: rows.reduce((acc, r) => acc + Number(r.amount_usd || 0), 0),
            total_count: rows.reduce((acc, r) => acc + Number(r.count || 0), 0),
          });
        }
      }
      if (matchedVendors.length > 0) {
        result.push({
          ...grp,
          vendors: matchedVendors,
          total_usd: matchedVendors.reduce((acc, v) => acc + v.total_usd, 0),
          total_count: matchedVendors.reduce((acc, v) => acc + v.total_count, 0),
        });
      }
    }
    return result;
  }, [baseGroups, sbgFilter, search]);

  const totals = useMemo(() => {
    if (viewMode === 'combined') {
      return filteredCombinedRows.reduce(
        (acc, r) => ({
          usd: acc.usd + Number(r.amount_usd || 0),
          count: acc.count + Number(r.count || 0),
        }),
        { usd: 0, count: 0 }
      );
    }
    return filteredGroups.reduce(
      (acc, g) => ({
        usd: acc.usd + Number(g.total_usd || 0),
        count: acc.count + Number(g.total_count || 0),
      }),
      { usd: 0, count: 0 }
    );
  }, [viewMode, filteredCombinedRows, filteredGroups]);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-24 text-[#6B7280] text-sm gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#0B3D24]" /> Loading Top 25 vendors...
      </div>
    );
  }
  if (!data) return null;

  if (baseGroups.length === 0 && baseCombinedRows.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/75 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-12 text-center">
        <div className="w-12 h-12 rounded-full bg-[#E7EFEA] text-[#0B3D24] flex items-center justify-center mx-auto mb-3">
          <Search className="w-5 h-5" />
        </div>
        <h3 className="text-sm font-bold text-[#111827]">No matching vendors for current filters</h3>
        <p className="text-xs text-[#6B7280] mt-1 max-w-md mx-auto">
          Adjust or reset the active global filters to inspect Top 25 Vendors.
        </p>
      </div>
    );
  }

  const toggleSbg = (sbg) => {
    setCollapsedSbgs((prev) => ({ ...prev, [sbg]: !prev[sbg] }));
  };

  const toggleVendor = (key) => {
    setCollapsedVendors((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleExpandAll = () => {
    setCollapsedSbgs({});
    setCollapsedVendors({});
  };

  const handleCollapseAll = () => {
    if (viewMode === 'grouped') {
      const sbgMap = {};
      for (const g of baseGroups) {
        sbgMap[g.sbg] = true;
      }
      setCollapsedSbgs(sbgMap);
    } else {
      const vMap = {};
      for (const v of combinedVendors) {
        vMap[`combined||${v.vendor_name}`] = true;
      }
      setCollapsedVendors(vMap);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#111827]">Top 25 Vendors</h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            {viewMode === 'combined'
              ? 'Ranked #1 to #25 in descending order by total invoice amount across all SBGs.'
              : 'Grouped by SBG with Vendor, Category, Subcategory rows and SBG subtotals.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Segmented Toggle: Combined (Default) | Group by SBG */}
          <div className="inline-flex rounded-full border border-[#DDE4DF] bg-white p-1 text-xs font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <button
              type="button"
              onClick={() => setViewMode('combined')}
              className={`px-3.5 py-1.5 rounded-full transition-all ${
                viewMode === 'combined'
                  ? 'bg-[#0B3D24] text-white shadow-sm'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              Combined
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grouped')}
              className={`px-3.5 py-1.5 rounded-full transition-all ${
                viewMode === 'grouped'
                  ? 'bg-[#0B3D24] text-white shadow-sm'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              Group by SBG
            </button>
          </div>

          <button
            type="button"
            onClick={handleExpandAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#DDE4DF] bg-white hover:bg-[#F2F6F3] text-xs font-semibold text-[#0B3D24] transition-colors"
          >
            <ChevronsUpDown className="w-3.5 h-3.5" /> Expand All
          </button>
          <button
            type="button"
            onClick={handleCollapseAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#DDE4DF] bg-white hover:bg-[#F2F6F3] text-xs font-semibold text-[#374151] transition-colors"
          >
            <ChevronsDownUp className="w-3.5 h-3.5" /> Collapse All
          </button>
        </div>
      </div>

      {/* Table Card */}
      <div className="bg-white rounded-2xl border border-slate-200/75 shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/75 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#6B7280]">
            <label className="inline-flex items-center gap-1.5 font-semibold text-[#374151]">
              <span>SBG:</span>
              <select
                value={sbgFilter}
                onChange={(e) => setSbgFilter(e.target.value)}
                className="px-3 py-1.5 text-xs font-semibold bg-[#F6F8F7] border border-[#DDE4DF] rounded-full text-[#111827] focus:outline-none focus:border-[#10A857] focus:ring-2 focus:ring-[#10A857]/20"
              >
                <option value="ALL">All SBGs</option>
                {allSbgOptions.map((sbg) => (
                  <option key={sbg} value={sbg}>
                    {sbg}
                  </option>
                ))}
              </select>
            </label>
            <span className="px-2.5 py-0.5 rounded-full bg-[#E7EFEA] text-[#0B3D24] font-semibold">
              {viewMode === 'combined'
                ? `${combinedVendors.length} vendor${combinedVendors.length === 1 ? '' : 's'}`
                : `${filteredGroups.length} SBG${filteredGroups.length === 1 ? '' : 's'}`}
            </span>
          </div>
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SBG, vendor, category, subcategory..."
              className="w-full pl-9 pr-4 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4DF] rounded-full text-[#111827] placeholder:text-[#9CA3AF] focus:bg-white focus:outline-none focus:border-[#10A857] focus:ring-2 focus:ring-[#10A857]/20 transition-all"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#0B3D24] text-white text-[11px] uppercase tracking-wider">
                {viewMode === 'combined' && (
                  <th className="px-3.5 py-3 text-center font-semibold w-12 border-r border-[#1B5738]">
                    #
                  </th>
                )}
                <th className="px-4 py-3 text-left font-semibold min-w-[155px] border-r border-[#1B5738]">
                  SBG
                </th>
                <th className="px-4 py-3 text-left font-semibold min-w-[230px] border-r border-[#1B5738]">
                  Vendor Name
                </th>
                <th className="px-4 py-3 text-left font-semibold min-w-[175px] border-r border-[#1B5738]">
                  Category
                </th>
                <th className="px-4 py-3 text-left font-semibold min-w-[215px] border-r border-[#1B5738]">
                  Subcategory
                </th>
                <th className="px-4 py-3 text-right font-semibold min-w-[155px] border-r border-[#1B5738] whitespace-nowrap">
                  Invoice Amount ({unitLabel})
                </th>
                <th className="px-4 py-3 text-right font-semibold min-w-[130px] whitespace-nowrap">
                  Count of Invoices
                </th>
              </tr>
            </thead>
            <tbody>
              {viewMode === 'combined'
                ? combinedVendors.map((vendor, vIdx) => {
                    const vKey = `combined||${vendor.vendor_name}`;
                    const isCollapsed = !!collapsedVendors[vKey];
                    const rows = vendor.rows || [];
                    const rank = vIdx + 1;

                    if (isCollapsed) {
                      return (
                        <tr
                          key={vKey}
                          onClick={() => toggleVendor(vKey)}
                          className="border-b border-[#CBD7CF] bg-[#F4F8F5] hover:bg-[#EAF1EC] cursor-pointer transition-colors"
                        >
                          <td className="px-3.5 py-2.5 text-center font-bold text-[#0B3D24] tabular-nums border-r border-slate-200/60">
                            {rank}
                          </td>
                          <td
                            colSpan={4}
                            className="px-4 py-2.5 font-bold text-[#111827] border-r border-slate-200/60"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <ChevronRight className="w-3.5 h-3.5 text-[#0B3D24] shrink-0" />
                              <span className="whitespace-normal break-words">
                                {vendor.vendor_name}
                              </span>
                              <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-white text-[#3D5A49] border border-[#CFDCD4]">
                                {rows.length} line{rows.length === 1 ? '' : 's'}
                              </span>
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-bold text-[#0B3D24] tabular-nums border-r border-slate-200/60 whitespace-nowrap">
                            {formatMoney(vendor.total_usd)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-bold text-[#0B3D24] tabular-nums whitespace-nowrap">
                            {fmtNum(vendor.total_count)}
                          </td>
                        </tr>
                      );
                    }

                    return (
                      <React.Fragment key={vKey}>
                        {rows.map((r, rIdx) => (
                          <tr
                            key={`${vKey}||${r.sbg}||${r.category}||${r.subcategory}||${rIdx}`}
                            className="border-b border-slate-100 hover:bg-[#F7FAF8] transition-colors"
                          >
                            <td className="px-3.5 py-2 align-top text-center font-bold text-[#0B3D24] tabular-nums border-r border-slate-200/60">
                              {rIdx === 0 ? rank : ''}
                            </td>
                            <td className="px-4 py-2 align-top font-semibold text-[#0B3D24] border-r border-slate-200/60 whitespace-normal break-words">
                              {r.sbg}
                            </td>
                            <td className="px-4 py-2 align-top font-semibold text-[#111827] border-r border-slate-200/60 whitespace-normal break-words">
                              {rIdx === 0 ? (
                                <button
                                  type="button"
                                  onClick={() => toggleVendor(vKey)}
                                  className="inline-flex items-start gap-1 text-left hover:text-[#0B3D24]"
                                >
                                  <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] shrink-0 mt-0.5" />
                                  <span>{vendor.vendor_name}</span>
                                </button>
                              ) : (
                                <span className="text-[#6B7280] pl-[18px] font-normal">
                                  {vendor.vendor_name}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2 align-top text-[#374151] border-r border-slate-200/60 whitespace-normal break-words">
                              {r.category}
                            </td>
                            <td className="px-4 py-2 align-top text-[#6B7280] border-r border-slate-200/60 whitespace-normal break-words">
                              {r.subcategory}
                            </td>
                            <td className="px-4 py-2 align-top text-right font-medium text-[#111827] tabular-nums border-r border-slate-200/60 whitespace-nowrap">
                              {formatMoney(r.amount_usd)}
                            </td>
                            <td className="px-4 py-2 align-top text-right font-medium text-[#374151] tabular-nums whitespace-nowrap">
                              {fmtNum(r.count)}
                            </td>
                          </tr>
                        ))}
                        {rows.length > 1 && (
                          <tr className="bg-[#EEF4F0] border-b border-[#CBD7CF]">
                            <td className="px-3.5 py-2 border-r border-[#CBD7CF]/60" />
                            <td
                              colSpan={4}
                              className="px-4 py-2 font-bold text-[#0B3D24] border-r border-[#CBD7CF]/60 whitespace-normal break-words"
                            >
                              {vendor.vendor_name} Subtotal
                            </td>
                            <td className="px-4 py-2 text-right font-bold text-[#0B3D24] tabular-nums border-r border-[#CBD7CF]/60 whitespace-nowrap">
                              {formatMoney(vendor.total_usd)}
                            </td>
                            <td className="px-4 py-2 text-right font-bold text-[#0B3D24] tabular-nums whitespace-nowrap">
                              {fmtNum(vendor.total_count)}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                : filteredGroups.map((group) => {
                    const sbgCollapsed = !!collapsedSbgs[group.sbg];
                    let isFirstRowOfSbg = true;

                    return (
                      <React.Fragment key={group.sbg}>
                        {sbgCollapsed ? (
                          <tr
                            onClick={() => toggleSbg(group.sbg)}
                            className="bg-[#EEF4F0] border-b border-[#CBD7CF] cursor-pointer hover:bg-[#E3ECE6] transition-colors"
                          >
                            <td
                              colSpan={4}
                              className="px-4 py-2.5 font-bold text-[#0B3D24] border-r border-slate-200/70"
                            >
                              <span className="inline-flex items-center gap-1.5">
                                <ChevronRight className="w-4 h-4 text-[#0B3D24] shrink-0" />
                                <span>{group.sbg} Total</span>
                                <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-white/80 text-[#3D5A49] border border-[#CFDCD4] ml-1">
                                  {group.vendors.length} vendor
                                  {group.vendors.length === 1 ? '' : 's'}
                                </span>
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right font-bold text-[#0B3D24] tabular-nums border-r border-slate-200/70 whitespace-nowrap">
                              {formatMoney(group.total_usd)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-bold text-[#0B3D24] tabular-nums whitespace-nowrap">
                              {fmtNum(group.total_count)}
                            </td>
                          </tr>
                        ) : (
                          <>
                            {group.vendors.map((vendor) => {
                              const vKey = `${group.sbg}||${vendor.vendor_name}`;
                              const vendorCollapsed = !!collapsedVendors[vKey];
                              const rows = vendor.rows || [];

                              if (vendorCollapsed) {
                                const showSbgLabel = isFirstRowOfSbg;
                                isFirstRowOfSbg = false;
                                return (
                                  <tr
                                    key={vKey}
                                    className="border-b border-slate-100 hover:bg-[#F7FAF8] transition-colors"
                                  >
                                    <td className="px-4 py-2 align-top font-bold text-[#0B3D24] border-r border-slate-200/60 whitespace-normal break-words">
                                      {showSbgLabel ? (
                                        <button
                                          type="button"
                                          onClick={() => toggleSbg(group.sbg)}
                                          className="inline-flex items-start gap-1 text-left hover:text-[#10A857]"
                                        >
                                          <ChevronDown className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                          <span>{group.sbg}</span>
                                        </button>
                                      ) : null}
                                    </td>
                                    <td
                                      colSpan={3}
                                      className="px-4 py-2 font-semibold text-[#111827] border-r border-slate-200/60"
                                    >
                                      <button
                                        type="button"
                                        onClick={() => toggleVendor(vKey)}
                                        className="inline-flex items-start gap-1.5 text-left hover:text-[#0B3D24]"
                                      >
                                        <ChevronRight className="w-3.5 h-3.5 text-[#6B7280] shrink-0 mt-0.5" />
                                        <span className="whitespace-normal break-words">
                                          {vendor.vendor_name}
                                        </span>
                                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-[#E7EFEA] text-[#0B3D24] shrink-0">
                                          {rows.length} row{rows.length === 1 ? '' : 's'}
                                        </span>
                                      </button>
                                    </td>
                                    <td className="px-4 py-2 text-right font-semibold text-[#111827] tabular-nums border-r border-slate-200/60 whitespace-nowrap">
                                      {formatMoney(vendor.total_usd)}
                                    </td>
                                    <td className="px-4 py-2 text-right font-semibold text-[#374151] tabular-nums whitespace-nowrap">
                                      {fmtNum(vendor.total_count)}
                                    </td>
                                  </tr>
                                );
                              }

                              return (
                                <React.Fragment key={vKey}>
                                  {rows.map((r, rIdx) => {
                                    const showSbgLabel = isFirstRowOfSbg;
                                    if (isFirstRowOfSbg) isFirstRowOfSbg = false;
                                    const showVendorLabel = rIdx === 0;

                                    return (
                                      <tr
                                        key={`${vKey}||${r.category}||${r.subcategory}||${rIdx}`}
                                        className="border-b border-slate-100 hover:bg-[#F7FAF8] transition-colors"
                                      >
                                        <td className="px-4 py-2 align-top font-bold text-[#0B3D24] border-r border-slate-200/60 whitespace-normal break-words">
                                          {showSbgLabel ? (
                                            <button
                                              type="button"
                                              onClick={() => toggleSbg(group.sbg)}
                                              className="inline-flex items-start gap-1 text-left hover:text-[#10A857]"
                                            >
                                              <ChevronDown className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                              <span>{group.sbg}</span>
                                            </button>
                                          ) : null}
                                        </td>
                                        <td className="px-4 py-2 align-top font-semibold text-[#111827] border-r border-slate-200/60 whitespace-normal break-words">
                                          {showVendorLabel ? (
                                            <button
                                              type="button"
                                              onClick={() => toggleVendor(vKey)}
                                              className="inline-flex items-start gap-1 text-left hover:text-[#0B3D24]"
                                            >
                                              <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] shrink-0 mt-0.5" />
                                              <span>{vendor.vendor_name}</span>
                                            </button>
                                          ) : null}
                                        </td>
                                        <td className="px-4 py-2 align-top text-[#374151] border-r border-slate-200/60 whitespace-normal break-words">
                                          {r.category}
                                        </td>
                                        <td className="px-4 py-2 align-top text-[#6B7280] border-r border-slate-200/60 whitespace-normal break-words">
                                          {r.subcategory}
                                        </td>
                                        <td className="px-4 py-2 align-top text-right font-medium text-[#111827] tabular-nums border-r border-slate-200/60 whitespace-nowrap">
                                          {formatMoney(r.amount_usd)}
                                        </td>
                                        <td className="px-4 py-2 align-top text-right font-medium text-[#374151] tabular-nums whitespace-nowrap">
                                          {fmtNum(r.count)}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </React.Fragment>
                              );
                            })}

                            {/* Bold SBG Total Subtotal Row */}
                            <tr className="bg-[#EEF4F0] border-y border-[#CBD7CF]">
                              <td
                                colSpan={4}
                                className="px-4 py-2.5 font-bold text-[#0B3D24] border-r border-[#CBD7CF]/70 whitespace-normal break-words"
                              >
                                {group.sbg} Total
                              </td>
                              <td className="px-4 py-2.5 text-right font-bold text-[#0B3D24] tabular-nums border-r border-[#CBD7CF]/70 whitespace-nowrap">
                                {formatMoney(group.total_usd)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-bold text-[#0B3D24] tabular-nums whitespace-nowrap">
                                {fmtNum(group.total_count)}
                              </td>
                            </tr>
                          </>
                        )}
                      </React.Fragment>
                    );
                  })}

              {((viewMode === 'combined' && combinedVendors.length === 0) ||
                (viewMode === 'grouped' && filteredGroups.length === 0)) && (
                <tr>
                  <td
                    colSpan={viewMode === 'combined' ? 7 : 6}
                    className="px-4 py-10 text-center text-[#6B7280]"
                  >
                    No SBG, vendor, category, or subcategory matches your filter.
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="bg-[#0B3D24] text-white font-bold text-xs">
                <td
                  colSpan={viewMode === 'combined' ? 5 : 4}
                  className="px-4 py-3 border-r border-[#1B5738]"
                >
                  Grand Total
                </td>
                <td className="px-4 py-3 text-right tabular-nums border-r border-[#1B5738] whitespace-nowrap">
                  {formatMoney(totals.usd)}
                </td>
                <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                  {fmtNum(totals.count)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
