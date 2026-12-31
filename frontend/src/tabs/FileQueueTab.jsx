import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  GitCompare,
  Loader2,
  Star,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
import {
  apiCompareFiles,
  apiDeleteFile,
  apiGetTrend,
  apiMarkRecent,
  apiRenameFile,
} from '../utils/api';
import { fmtBytes, fmtDate, fmtNum, fmtPct, fmtUSD } from '../utils/format';

export default function FileQueueTab({
  files = [],
  maxFiles = 6,
  activeFileId,
  fxRate,
  onSelectActive,
  onFilesChanged,
  onOpenUpload,
  onOpenExport,
}) {
  const [mode, setMode] = useState('compare'); // 'compare' | 'trend'
  const [fileA, setFileA] = useState(files[0]?.id || '');
  const [fileB, setFileB] = useState(files[files.length - 1]?.id || '');
  const [compareData, setCompareData] = useState(null);
  const [trendData, setTrendData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editLabel, setEditLabel] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (files.length >= 1) {
      if (!fileA || !files.some((f) => f.id === fileA)) {
        setFileA(files[0].id);
      }
      if (!fileB || !files.some((f) => f.id === fileB)) {
        setFileB(files[files.length - 1].id);
      }
    }
  }, [files]);

  useEffect(() => {
    let active = true;
    async function load() {
      if (files.length === 0) return;
      setLoading(true);
      setError('');
      try {
        if (mode === 'compare' && files.length >= 2 && fileA && fileB && fileA !== fileB) {
          const res = await apiCompareFiles(fileA, fileB, fxRate);
          if (active) setCompareData(res);
        } else if (mode === 'trend') {
          const res = await apiGetTrend(fxRate);
          if (active) setTrendData(res);
        }
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [mode, fileA, fileB, fxRate, files.length]);

  const handleMarkRecent = async (id) => {
    try {
      await apiMarkRecent(id);
      await onFilesChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (f) => {
    const confirmed = window.confirm(
      `Remove "${f.label}" (${f.original_filename}) from the local queue? This deletes the cached copy.`
    );
    if (!confirmed) return;
    try {
      await apiDeleteFile(f.id);
      await onFilesChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRenameSave = async (id) => {
    if (!editLabel.trim()) return;
    try {
      await apiRenameFile(id, editLabel.trim());
      setEditingId(null);
      await onFilesChanged();
    } catch (err) {
      setError(err.message);
    }
  };

  const deltaColor = (val) =>
    val > 0 ? 'text-red-600' : val < 0 ? 'text-emerald-600' : 'text-slate-600';

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0F172A]">
            File Queue ({files.length} / {maxFiles}) & Comparison
          </h2>
          <p className="text-xs text-slate-500">
            Persistent local storage. Auto-delete is disabled — replacing a 7th file requires your explicit selection.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenExport}
            disabled={files.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50"
          >
            <Download className="w-4 h-4" /> Export (PDF / XLSX / HTML)
          </button>
          <button
            type="button"
            onClick={onOpenUpload}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E3A5F] hover:bg-[#0F172A] text-white text-xs font-semibold"
          >
            <Upload className="w-4 h-4" /> Upload New File
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
          {error}
        </div>
      )}

      {/* 6-File Queue Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {files.map((f) => {
          const isActive = f.id === activeFileId;
          return (
            <div
              key={f.id}
              className={`bg-white rounded-xl border p-4 shadow-sm transition-all flex flex-col justify-between ${
                f.is_recent
                  ? 'border-amber-400 ring-1 ring-amber-200'
                  : isActive
                  ? 'border-[#1E3A5F]'
                  : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileSpreadsheet className="w-5 h-5 text-[#1E3A5F] shrink-0" />
                    {editingId === f.id ? (
                      <div className="flex items-center gap-1">
                        <input
                          value={editLabel}
                          onChange={(e) => setEditLabel(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleRenameSave(f.id)}
                          className="px-2 py-0.5 text-xs border border-slate-300 rounded w-32"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleRenameSave(f.id)}
                          className="text-[11px] font-bold text-[#1E3A5F]"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(f.id);
                          setEditLabel(f.label);
                        }}
                        title="Rename label"
                        className="flex items-center gap-1 text-sm font-bold text-[#0F172A] hover:text-[#1E3A5F] truncate"
                      >
                        <span className="truncate">{f.label}</span>
                        <Edit3 className="w-3 h-3 text-slate-400 shrink-0" />
                      </button>
                    )}
                  </div>
                  {f.is_recent && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 shrink-0">
                      <Star className="w-2.5 h-2.5 fill-amber-600 text-amber-600" /> RECENT
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-slate-500 mt-1.5 truncate" title={f.original_filename}>
                  {f.original_filename}
                </p>

                <div className="mt-3 grid grid-cols-3 gap-2 text-[11px] bg-slate-50 rounded-lg p-2 border border-slate-100">
                  <div>
                    <span className="text-slate-400 block">Rows</span>
                    <span className="font-bold text-slate-800 tabular-nums">
                      {fmtNum(f.row_count)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Size</span>
                    <span className="font-bold text-slate-800">{fmtBytes(f.file_size_bytes)}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Header</span>
                    <span className="font-bold text-slate-800">Row {f.header_row + 1}</span>
                  </div>
                </div>
                <p className="text-[10px] text-slate-400 mt-2">
                  Sheet: <strong className="text-slate-600">{f.sheet_name}</strong> · Uploaded{' '}
                  {fmtDate(f.uploaded_at)}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 mt-4 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => onSelectActive(f.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                    isActive
                      ? 'bg-[#1E3A5F] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  {isActive ? 'Viewing' : 'View in Tabs'}
                </button>
                <div className="flex items-center gap-1.5">
                  {!f.is_recent && (
                    <button
                      type="button"
                      onClick={() => handleMarkRecent(f.id)}
                      className="px-2 py-1 rounded-md text-[11px] font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200"
                      title="Mark as Recent for Outlook Email Bot"
                    >
                      Mark Recent
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(f)}
                    className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                    title="Delete file from queue"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {files.length < maxFiles && (
          <button
            type="button"
            onClick={onOpenUpload}
            className="min-h-[180px] rounded-xl border-2 border-dashed border-slate-300 hover:border-[#1E3A5F] bg-white/50 hover:bg-white flex flex-col items-center justify-center gap-2 text-slate-500 hover:text-[#1E3A5F] transition-all p-5"
          >
            <Upload className="w-6 h-6" />
            <span className="text-xs font-bold">
              Slot {files.length + 1} of {maxFiles} — Add Weekly Workbook
            </span>
            <span className="text-[11px] text-slate-400">Supports 100MB+ .xlsx files</span>
          </button>
        )}
      </div>

      {/* Comparison & Trend Section */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMode('compare')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors ${
                mode === 'compare'
                  ? 'bg-[#1E3A5F] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GitCompare className="w-3.5 h-3.5" /> Compare 2 Files Side-by-Side
            </button>
            <button
              type="button"
              onClick={() => setMode('trend')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors ${
                mode === 'trend'
                  ? 'bg-[#1E3A5F] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" /> All Uploaded Files Trend
            </button>
          </div>

          {mode === 'compare' && files.length >= 2 && (
            <div className="flex items-center gap-2 text-xs">
              <select
                value={fileA}
                onChange={(e) => setFileA(e.target.value)}
                className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-medium"
              >
                {files.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
              <span className="font-bold text-slate-400">vs</span>
              <select
                value={fileB}
                onChange={(e) => setFileB(e.target.value)}
                className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg font-medium"
              >
                {files.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="p-5">
          {loading && (
            <div className="flex items-center justify-center py-12 text-xs text-slate-500 gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#1E3A5F]" /> Computing comparison...
            </div>
          )}

          {!loading && mode === 'compare' && files.length < 2 && (
            <div className="py-12 text-center text-xs text-slate-500">
              Upload at least <strong>2 Excel files</strong> to enable side-by-side KPI delta comparison.
            </div>
          )}

          {!loading && mode === 'compare' && files.length >= 2 && fileA === fileB && (
            <div className="py-12 text-center text-xs text-slate-500">
              Select two <strong>different</strong> files above to compare.
            </div>
          )}

          {!loading && mode === 'compare' && compareData && fileA !== fileB && (
            <div className="space-y-5">
              {/* KPI Deltas */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-bold uppercase text-slate-500">Invoice Count Delta</p>
                  <p
                    className={`text-2xl font-extrabold mt-1 tabular-nums ${deltaColor(
                      compareData.deltas.invoice_count_delta
                    )}`}
                  >
                    {compareData.deltas.invoice_count_delta > 0 ? '+' : ''}
                    {fmtNum(compareData.deltas.invoice_count_delta)}
                  </p>
                  <p className="text-xs text-slate-600 mt-1">
                    {fmtNum(compareData.file_a.kpis.total_invoices)} →{' '}
                    {fmtNum(compareData.file_b.kpis.total_invoices)} (
                    {compareData.deltas.invoice_count_pct >= 0 ? '+' : ''}
                    {compareData.deltas.invoice_count_pct}%)
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-bold uppercase text-slate-500">Total Value Delta (USD)</p>
                  <p
                    className={`text-2xl font-extrabold mt-1 tabular-nums ${deltaColor(
                      compareData.deltas.value_usd_delta
                    )}`}
                  >
                    {compareData.deltas.value_usd_delta > 0 ? '+' : ''}
                    {fmtUSD(compareData.deltas.value_usd_delta)}
                  </p>
                  <p className="text-xs text-slate-600 mt-1">
                    {fmtUSD(compareData.file_a.kpis.total_value_usd, true)} →{' '}
                    {fmtUSD(compareData.file_b.kpis.total_value_usd, true)} (
                    {compareData.deltas.value_usd_pct >= 0 ? '+' : ''}
                    {compareData.deltas.value_usd_pct}%)
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
                  <p className="text-[11px] font-bold uppercase text-amber-700">&gt;90 Days Value Delta</p>
                  <p
                    className={`text-2xl font-extrabold mt-1 tabular-nums ${deltaColor(
                      compareData.deltas.over_90_value_delta
                    )}`}
                  >
                    {compareData.deltas.over_90_value_delta > 0 ? '+' : ''}
                    {fmtUSD(compareData.deltas.over_90_value_delta)}
                  </p>
                  <p className="text-xs text-slate-700 mt-1">
                    {fmtPct(compareData.file_a.kpis.over_90_pct)} →{' '}
                    {fmtPct(compareData.file_b.kpis.over_90_pct)} (
                    {compareData.deltas.over_90_pct_delta >= 0 ? '+' : ''}
                    {compareData.deltas.over_90_pct_delta.toFixed(1)} pp)
                  </p>
                </div>
              </div>

              {/* Side-by-side Bucket & Category Charts */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                <div className="h-[300px]">
                  <p className="text-xs font-bold text-[#0F172A] mb-2">
                    Aging Bucket Comparison (USD)
                  </p>
                  <ResponsiveContainer width="100%" height="92%">
                    <BarChart data={compareData.bucket_compare}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                      <XAxis dataKey="bucket" tick={{ fontSize: 10.5 }} />
                      <YAxis tickFormatter={(v) => fmtUSD(v, true)} tick={{ fontSize: 10.5 }} />
                      <Tooltip formatter={(v) => fmtUSD(v)} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar
                        dataKey="file_a"
                        name={compareData.file_a.label}
                        fill="#1E3A5F"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="file_b"
                        name={compareData.file_b.label}
                        fill="#D97706"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="h-[300px]">
                  <p className="text-xs font-bold text-[#0F172A] mb-2">
                    Top Issue Categories Comparison (USD)
                  </p>
                  <ResponsiveContainer width="100%" height="92%">
                    <BarChart
                      data={compareData.category_compare.slice(0, 8)}
                      layout="vertical"
                      margin={{ left: 10 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
                      <XAxis
                        type="number"
                        tickFormatter={(v) => fmtUSD(v, true)}
                        tick={{ fontSize: 10.5 }}
                      />
                      <YAxis
                        type="category"
                        dataKey="category"
                        width={120}
                        tick={{ fontSize: 10 }}
                      />
                      <Tooltip formatter={(v) => fmtUSD(v)} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar dataKey="file_a" name={compareData.file_a.label} fill="#1E3A5F" />
                      <Bar dataKey="file_b" name={compareData.file_b.label} fill="#D97706" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {!loading && mode === 'trend' && trendData && (
            <div className="space-y-4">
              {trendData.points?.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  No uploaded files yet to plot a trend.
                </div>
              ) : (
                <div className="h-[340px]">
                  <p className="text-xs font-bold text-[#0F172A] mb-2">
                    Total Exposure vs. &gt;90 Days Exposure Across All Queued Files (USD)
                  </p>
                  <ResponsiveContainer width="100%" height="92%">
                    <AreaChart data={trendData.points}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis tickFormatter={(v) => fmtUSD(v, true)} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v) => fmtUSD(v)} />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Area
                        type="monotone"
                        dataKey="total_value_usd"
                        name="Total Value (USD)"
                        stroke="#1E3A5F"
                        fill="#1E3A5F"
                        fillOpacity={0.18}
                        strokeWidth={2.5}
                      />
                      <Area
                        type="monotone"
                        dataKey="over_90_value_usd"
                        name=">90 Days Value (USD)"
                        stroke="#D97706"
                        fill="#F59E0B"
                        fillOpacity={0.28}
                        strokeWidth={2.5}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
