import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  GitCompare,
  Loader2,
  RefreshCw,
  Star,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
import {
  apiCompareFiles,
  apiCompareMulti,
  apiDeleteFile,
  apiGetTrend,
  apiMarkRecent,
  apiRenameFile,
} from '../utils/api';
import { useDisplay } from '../context/DisplayContext';
import { fmtBytes, fmtDate, fmtNum, fmtPct } from '../utils/format';

const COMPARE_PALETTE = [
  '#0B3D24',
  '#10A857',
  '#2D6A4F',
  '#6B9E82',
  '#D97706',
  '#374151',
];

function normalizeTwoFileCompare(res) {
  const fa = res.file_a;
  const fb = res.file_b;
  return {
    files: [
      { id: fa.id, label: fa.label, kpis: fa.kpis },
      { id: fb.id, label: fb.label, kpis: fb.kpis },
    ],
    deltas_vs_previous: {
      current_label: fb.label,
      previous_label: fa.label,
      invoice_count: res.deltas.invoice_count_delta,
      invoice_count_pct: res.deltas.invoice_count_pct,
      value_usd: res.deltas.value_usd_delta,
      value_usd_pct: res.deltas.value_usd_pct,
      over_90_value_usd: res.deltas.over_90_value_delta,
      over_90_pct: res.deltas.over_90_pct_delta,
    },
    ageing_breakup: (res.bucket_compare || []).map((b) => ({
      bucket: b.bucket,
      values: {
        [fa.id]: { amount_usd: b.file_a, count: 0 },
        [fb.id]: { amount_usd: b.file_b, count: 0 },
      },
      current_vs_prev_delta: b.delta,
      current_vs_prev_count_delta: 0,
    })),
    category_summary: (res.category_compare || []).map((c) => ({
      category: c.category,
      values: {
        [fa.id]: { amount_usd: c.file_a, count: 0 },
        [fb.id]: { amount_usd: c.file_b, count: 0 },
      },
      current_vs_prev_delta: c.delta,
      current_vs_prev_count_delta: 0,
    })),
    isFallbackTwoFile: true,
  };
}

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
  const { formatMoney, formatMoneyDelta, formatMoneyAxis, unitLabel } = useDisplay();
  const [mode, setMode] = useState('compare'); // 'compare' | 'trend'
  const [selectedCompareIds, setSelectedCompareIds] = useState([]);
  const [compareData, setCompareData] = useState(null);
  const [trendData, setTrendData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editLabel, setEditLabel] = useState('');
  const [error, setError] = useState('');
  const [fallbackNotice, setFallbackNotice] = useState('');
  const [refreshCounter, setRefreshCounter] = useState(0);

  // Keep selected compare IDs in sync with uploaded files (default all selected when >=2)
  useEffect(() => {
    const validIds = files.map((f) => f.id);
    setSelectedCompareIds((prev) => {
      const kept = prev.filter((id) => validIds.includes(id));
      if (kept.length >= 2) return kept;
      if (validIds.length >= 2) return validIds;
      return validIds;
    });
  }, [files]);

  // Preserve upload/queue order when sending compare IDs so Current = latest selected, Previous = prior
  const orderedSelectedIds = useMemo(
    () => files.filter((f) => selectedCompareIds.includes(f.id)).map((f) => f.id),
    [files, selectedCompareIds]
  );
  const filesLabelsKey = useMemo(
    () => files.map((f) => `${f.id}:${f.label}:${f.is_recent ? 1 : 0}`).join('|'),
    [files]
  );

  useEffect(() => {
    let active = true;
    async function load() {
      if (files.length === 0) return;
      setLoading(true);
      setError('');
      setFallbackNotice('');
      try {
        if (mode === 'compare' && orderedSelectedIds.length >= 2) {
          try {
            const res = await apiCompareMulti(orderedSelectedIds, fxRate);
            if (active) setCompareData(res);
          } catch (multiErr) {
            const isNotFound =
              multiErr?.status === 404 ||
              /api endpoint not found/i.test(multiErr?.message || '');
            if (isNotFound) {
              if (orderedSelectedIds.length === 2) {
                const twoRes = await apiCompareFiles(
                  orderedSelectedIds[0],
                  orderedSelectedIds[1],
                  fxRate
                );
                if (active) {
                  setCompareData(normalizeTwoFileCompare(twoRes));
                  setFallbackNotice(
                    'Restart the app to enable comparing 3–6 files at once.'
                  );
                }
              } else {
                if (active) {
                  setCompareData(null);
                  setError(
                    'Please close and restart run_app.bat to enable comparing 3 or more files.'
                  );
                }
              }
            } else {
              throw multiErr;
            }
          }
        } else if (mode === 'compare') {
          if (active) setCompareData(null);
        } else if (mode === 'trend') {
          const res = await apiGetTrend(fxRate);
          if (active) setTrendData(res);
        }
      } catch (err) {
        if (active) {
          setCompareData(null);
          setError(err.message);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [mode, orderedSelectedIds.join('|'), filesLabelsKey, fxRate, files.length, refreshCounter]);

  const toggleCompareFile = (id) => {
    setSelectedCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleMarkRecent = async (id) => {
    try {
      await apiMarkRecent(id);
      await onFilesChanged();
      setRefreshCounter((c) => c + 1);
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
    val > 0 ? 'text-[#DC2626]' : val < 0 ? 'text-[#10A857]' : 'text-[#374151]';

  const deltaPillBg = (val) =>
    val > 0
      ? 'bg-red-50 text-[#DC2626] border-red-200/80'
      : val < 0
      ? 'bg-[#10A857]/[0.12] text-[#0B3D24] border-[#10A857]/30'
      : 'bg-slate-100 text-[#6B7280] border-slate-200';

  const compareFiles = compareData?.files || [];
  const ageingChartData = useMemo(() => {
    const rows = compareData?.ageing_breakup || [];
    return rows.map((row) => {
      const entry = { bucket: row.bucket };
      for (const f of compareFiles) {
        entry[f.id] = Number(row.values?.[f.id]?.amount_usd || 0);
      }
      return entry;
    });
  }, [compareData, compareFiles]);

  const categoryChartData = useMemo(() => {
    const rows = (compareData?.category_summary || []).slice(0, 10);
    return rows.map((row) => {
      const currFile = compareFiles[compareFiles.length - 1];
      const entry = {
        category: row.category,
        current_usd: currFile ? Number(row.values?.[currFile.id]?.amount_usd || 0) : 0,
      };
      for (const f of compareFiles) {
        entry[f.id] = Number(row.values?.[f.id]?.amount_usd || 0);
      }
      return entry;
    });
  }, [compareData, compareFiles]);

  const deltas = compareData?.deltas_vs_previous;
  const currentFileMeta = compareFiles[compareFiles.length - 1];
  const prevFileMeta = compareFiles.length >= 2 ? compareFiles[compareFiles.length - 2] : null;
  const catChartHeight = Math.max(
    300,
    categoryChartData.length * Math.max(30, compareFiles.length * 14)
  );

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#111827]">
            File Queue ({files.length} / {maxFiles}) &amp; Comparison
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Persistent local queue. Replacing a 7th file always requires your explicit selection.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenExport}
            disabled={files.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#CFDCD4] bg-white hover:bg-[#F2F6F3] text-xs font-semibold text-[#111827] disabled:opacity-50 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#0B3D24]" /> Export Report
          </button>
          <button
            type="button"
            onClick={onOpenUpload}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0B3D24] hover:bg-[#082E1B] text-white text-xs font-semibold shadow-sm transition-colors"
          >
            <Upload className="w-3.5 h-3.5" /> Upload New File
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
          {error}
        </div>
      )}

      {fallbackNotice && (
        <div className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium">
          <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
          <span>{fallbackNotice}</span>
        </div>
      )}

      {/* 6-File Queue Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {files.map((f) => {
          const isActive = f.id === activeFileId;
          return (
            <div
              key={f.id}
              className={`bg-white rounded-2xl border p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-all flex flex-col justify-between ${
                isActive
                  ? 'border-[#0B3D24] ring-2 ring-[#0B3D24]/15'
                  : f.is_recent
                  ? 'border-[#10A857]/50'
                  : 'border-slate-200/75 hover:border-[#BDD0C5]'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        isActive
                          ? 'bg-[#0B3D24] text-white'
                          : 'bg-[#E7EFEA] text-[#0B3D24]'
                      }`}
                    >
                      <FileSpreadsheet className="w-4 h-4" />
                    </div>
                    {editingId === f.id ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          value={editLabel}
                          onChange={(e) => setEditLabel(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRenameSave(f.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          className="px-2.5 py-1 text-xs border border-[#10A857] rounded-lg w-36 focus:outline-none focus:ring-2 focus:ring-[#10A857]/20"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleRenameSave(f.id)}
                          className="text-[11px] font-bold text-[#0B3D24] hover:text-[#10A857]"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="text-[11px] font-semibold text-[#6B7280] hover:text-[#111827]"
                        >
                          Cancel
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
                        className="flex items-start gap-1 text-left text-sm font-bold text-[#111827] hover:text-[#0B3D24] whitespace-normal break-words"
                      >
                        <span className="whitespace-normal break-words">{f.label}</span>
                        <Edit3 className="w-3 h-3 text-[#9CA3AF] shrink-0 mt-1" />
                      </button>
                    )}
                  </div>
                  {f.is_recent && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#10A857]/15 text-[#0B3D24] border border-[#10A857]/30 shrink-0">
                      <Star className="w-2.5 h-2.5 fill-[#10A857] text-[#10A857]" /> RECENT
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-[#6B7280] mt-2 break-all">
                  {f.original_filename}
                </p>

                <div className="mt-3 grid grid-cols-3 gap-2 text-[11px] bg-[#F6F8F7] rounded-xl p-2.5 border border-[#E5EBE7]">
                  <div>
                    <span className="text-[#6B7280] block text-[10px]">Rows</span>
                    <span className="font-bold text-[#111827] tabular-nums">
                      {fmtNum(f.row_count)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#6B7280] block text-[10px]">Size</span>
                    <span className="font-bold text-[#111827]">{fmtBytes(f.file_size_bytes)}</span>
                  </div>
                  <div>
                    <span className="text-[#6B7280] block text-[10px]">Header</span>
                    <span className="font-bold text-[#111827]">Row {f.header_row + 1}</span>
                  </div>
                </div>
                <p className="text-[10.5px] text-[#6B7280] mt-2">
                  Sheet: <strong className="text-[#374151]">{f.sheet_name}</strong> · Uploaded{' '}
                  {fmtDate(f.uploaded_at)}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 mt-4 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => onSelectActive(f.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                    isActive
                      ? 'bg-[#0B3D24] text-white'
                      : 'bg-[#EEF3F0] text-[#0B3D24] hover:bg-[#DCE7E0]'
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
                      className="px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#0B3D24] bg-[#10A857]/[0.12] hover:bg-[#10A857]/20 border border-[#10A857]/25 transition-colors"
                      title="Mark as Recent for Outlook Email Bot"
                    >
                      Mark Recent
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(f)}
                    className="p-1.5 rounded-full text-[#9CA3AF] hover:text-[#DC2626] hover:bg-red-50 transition-colors"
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
            className="min-h-[196px] rounded-2xl border-2 border-dashed border-[#CBD7CF] hover:border-[#0B3D24] bg-white/60 hover:bg-white flex flex-col items-center justify-center gap-2 text-[#6B7280] hover:text-[#0B3D24] transition-all p-5"
          >
            <div className="w-10 h-10 rounded-full bg-[#E7EFEA] flex items-center justify-center">
              <Upload className="w-5 h-5 text-[#0B3D24]" />
            </div>
            <span className="text-xs font-bold">
              Slot {files.length + 1} of {maxFiles} — Add Weekly Workbook
            </span>
            <span className="text-[11px] text-[#9CA3AF]">Supports large Excel workbooks</span>
          </button>
        )}
      </div>

      {/* Multi-File Comparison & Trend Section */}
      <div className="bg-white rounded-2xl border border-slate-200/75 shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/75 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-[#DDE4DF] bg-[#F6F8F7] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setMode('compare')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full transition-all ${
                  mode === 'compare'
                    ? 'bg-[#0B3D24] text-white shadow-sm'
                    : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                <GitCompare className="w-3.5 h-3.5" /> Compare Files (2 to {maxFiles})
              </button>
              <button
                type="button"
                onClick={() => setMode('trend')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full transition-all ${
                  mode === 'trend'
                    ? 'bg-[#0B3D24] text-white shadow-sm'
                    : 'text-[#6B7280] hover:text-[#111827]'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" /> All Uploaded Files Trend
              </button>
            </div>
            <button
              type="button"
              disabled={loading || files.length === 0}
              onClick={() => setRefreshCounter((c) => c + 1)}
              title="Refresh comparison and trend data"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#DDE4DF] bg-white hover:bg-[#F2F6F3] text-xs font-semibold text-[#0B3D24] disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {mode === 'compare' && files.length >= 2 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-[11px] font-semibold text-[#6B7280] mr-1">
                Select files to compare:
              </span>
              {files.map((f, idx) => {
                const checked = selectedCompareIds.includes(f.id);
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => toggleCompareFile(f.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold border transition-all ${
                      checked
                        ? 'bg-[#0B3D24] text-white border-[#0B3D24] shadow-sm'
                        : 'bg-[#F6F8F7] text-[#374151] border-[#DDE4DF] hover:border-[#0B3D24]'
                    }`}
                  >
                    <span
                      className={`w-3.5 h-3.5 rounded-full flex items-center justify-center border ${
                        checked
                          ? 'bg-[#10A857] border-[#10A857] text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {checked && <Check className="w-2.5 h-2.5" />}
                    </span>
                    <span className="whitespace-normal break-words">{f.label}</span>
                    {idx === files.length - 1 && (
                      <span
                        className={`text-[9px] px-1.5 py-0.5 rounded-full ${
                          checked ? 'bg-white/20 text-[#BBF7D0]' : 'bg-[#E7EFEA] text-[#0B3D24]'
                        }`}
                      >
                        Latest
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="p-5">
          {loading && (
            <div className="flex items-center justify-center py-12 text-xs text-[#6B7280] gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#0B3D24]" /> Computing comparison...
            </div>
          )}

          {!loading && mode === 'compare' && files.length < 2 && (
            <div className="py-12 text-center text-xs text-[#6B7280]">
              Upload at least <strong className="text-[#111827]">2 Excel files</strong> to compare Current vs. Previous metrics.
            </div>
          )}

          {!loading && mode === 'compare' && files.length >= 2 && orderedSelectedIds.length < 2 && (
            <div className="py-12 text-center text-xs text-[#6B7280]">
              Select at least <strong className="text-[#111827]">2 files</strong> above to view the comparison breakdown.
            </div>
          )}

          {!loading && mode === 'compare' && compareData && orderedSelectedIds.length >= 2 && (
            <div className="space-y-6">
              {/* 1 & 2: Current vs Previous Summary Deltas + Per-File Totals */}
              {deltas && currentFileMeta && prevFileMeta && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-4 rounded-2xl bg-[#F6F8F7] border border-[#E2E9E4]">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                        Total Invoice Count (Current vs Previous)
                      </p>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border tabular-nums shrink-0 ${deltaPillBg(
                          deltas.invoice_count
                        )}`}
                      >
                        {deltas.invoice_count_pct >= 0 ? '+' : ''}
                        {deltas.invoice_count_pct}%
                      </span>
                    </div>
                    <p
                      className={`text-2xl font-bold mt-2 tabular-nums ${deltaColor(
                        deltas.invoice_count
                      )}`}
                    >
                      {deltas.invoice_count > 0 ? '+' : ''}
                      {fmtNum(deltas.invoice_count)}
                    </p>
                    <p className="text-xs text-[#6B7280] mt-1">
                      <strong className="text-[#374151]">{prevFileMeta.label}</strong>:{' '}
                      {fmtNum(prevFileMeta.kpis.total_invoices)} →{' '}
                      <strong className="text-[#0B3D24]">{currentFileMeta.label}</strong>:{' '}
                      {fmtNum(currentFileMeta.kpis.total_invoices)}
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-[#F6F8F7] border border-[#E2E9E4]">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                        Total Amount Delta ({unitLabel})
                      </p>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border tabular-nums shrink-0 ${deltaPillBg(
                          deltas.value_usd
                        )}`}
                      >
                        {deltas.value_usd_pct >= 0 ? '+' : ''}
                        {deltas.value_usd_pct}%
                      </span>
                    </div>
                    <p
                      className={`text-2xl font-bold mt-2 tabular-nums ${deltaColor(
                        deltas.value_usd
                      )}`}
                    >
                      {formatMoneyDelta(deltas.value_usd)}
                    </p>
                    <p className="text-xs text-[#6B7280] mt-1 tabular-nums">
                      {formatMoney(prevFileMeta.kpis.total_value_usd)} →{' '}
                      {formatMoney(currentFileMeta.kpis.total_value_usd)}
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B45309]">
                        &gt;90 Days Value Delta ({unitLabel})
                      </p>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border tabular-nums shrink-0 ${deltaPillBg(
                          deltas.over_90_pct
                        )}`}
                      >
                        {deltas.over_90_pct >= 0 ? '+' : ''}
                        {deltas.over_90_pct.toFixed(1)} pp
                      </span>
                    </div>
                    <p
                      className={`text-2xl font-bold mt-2 tabular-nums ${deltaColor(
                        deltas.over_90_value_usd
                      )}`}
                    >
                      {formatMoneyDelta(deltas.over_90_value_usd)}
                    </p>
                    <p className="text-xs text-[#6B7280] mt-1 tabular-nums">
                      {fmtPct(prevFileMeta.kpis.over_90_pct)} →{' '}
                      {fmtPct(currentFileMeta.kpis.over_90_pct)}
                    </p>
                  </div>
                </div>
              )}

              {/* Selected Files Totals Overview Table */}
              <div className="rounded-2xl border border-[#E2E9E4] overflow-hidden">
                <div className="px-4 py-2.5 bg-[#F6F8F7] border-b border-[#E2E9E4]">
                  <h4 className="text-xs font-bold text-[#111827]">
                    Total Invoice Count &amp; Total Amount ({unitLabel}) Across Selected Files
                  </h4>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-[#EEF4F0] text-[#0B3D24] border-b border-[#DCE5DF]">
                        <th className="px-4 py-2.5 text-left font-semibold">Metric</th>
                        {compareFiles.map((f, idx) => (
                          <th
                            key={f.id}
                            className="px-4 py-2.5 text-right font-semibold whitespace-normal break-words min-w-[145px]"
                          >
                            {f.label}
                            {idx === compareFiles.length - 1 && (
                              <span className="ml-1.5 text-[9.5px] px-1.5 py-0.5 rounded-full bg-[#0B3D24] text-white">
                                Current
                              </span>
                            )}
                            {idx === compareFiles.length - 2 && (
                              <span className="ml-1.5 text-[9.5px] px-1.5 py-0.5 rounded-full bg-white text-[#0B3D24] border border-[#CFDCD4]">
                                Previous
                              </span>
                            )}
                          </th>
                        ))}
                        <th className="px-4 py-2.5 text-right font-bold bg-[#E5EEE8] min-w-[145px]">
                          Current vs Previous
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-slate-100">
                        <td className="px-4 py-2.5 font-semibold text-[#111827]">
                          Total Invoice Count
                        </td>
                        {compareFiles.map((f) => (
                          <td
                            key={f.id}
                            className="px-4 py-2.5 text-right font-semibold text-[#374151] tabular-nums"
                          >
                            {fmtNum(f.kpis.total_invoices)}
                          </td>
                        ))}
                        <td
                          className={`px-4 py-2.5 text-right font-bold tabular-nums bg-[#F8FAF9] ${deltaColor(
                            deltas?.invoice_count || 0
                          )}`}
                        >
                          {(deltas?.invoice_count || 0) > 0 ? '+' : ''}
                          {fmtNum(deltas?.invoice_count || 0)}
                        </td>
                      </tr>
                      <tr className="border-b border-slate-100">
                        <td className="px-4 py-2.5 font-semibold text-[#111827]">
                          Total Amount ({unitLabel})
                        </td>
                        {compareFiles.map((f) => (
                          <td
                            key={f.id}
                            className="px-4 py-2.5 text-right font-bold text-[#111827] tabular-nums whitespace-nowrap"
                          >
                            {formatMoney(f.kpis.total_value_usd)}
                          </td>
                        ))}
                        <td
                          className={`px-4 py-2.5 text-right font-bold tabular-nums bg-[#F8FAF9] whitespace-nowrap ${deltaColor(
                            deltas?.value_usd || 0
                          )}`}
                        >
                          {formatMoneyDelta(deltas?.value_usd || 0)}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2.5 font-semibold text-[#111827]">
                          &gt;90 Days Amount ({unitLabel})
                        </td>
                        {compareFiles.map((f) => (
                          <td
                            key={f.id}
                            className="px-4 py-2.5 text-right font-medium text-[#B45309] tabular-nums whitespace-nowrap"
                          >
                            {formatMoney(f.kpis.over_90_value_usd)}{' '}
                            <span className="text-[10px] text-[#6B7280]">
                              ({fmtPct(f.kpis.over_90_pct)})
                            </span>
                          </td>
                        ))}
                        <td
                          className={`px-4 py-2.5 text-right font-bold tabular-nums bg-[#F8FAF9] whitespace-nowrap ${deltaColor(
                            deltas?.over_90_value_usd || 0
                          )}`}
                        >
                          {formatMoneyDelta(deltas?.over_90_value_usd || 0)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 3: Ageing-wise Breakup */}
              <div className="space-y-4">
                <div>
                  <h4 className="text-sm font-bold text-[#111827]">
                    Ageing-wise Breakup (Current vs. Previous)
                  </h4>
                  <p className="text-xs text-[#6B7280]">
                    Displays ageing bucket amounts ({unitLabel}){compareData.isFallbackTwoFile ? '' : ' and invoice counts'} across selected files.
                  </p>
                </div>
                <div className="h-[300px] bg-[#F9FBFA] rounded-2xl border border-[#E5EBE7] p-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={ageingChartData} barCategoryGap="22%">
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5EBE7" />
                      <XAxis
                        dataKey="bucket"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 10.5, fill: '#374151' }}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        width={92}
                        tickFormatter={(v) => formatMoneyAxis(v)}
                        tick={{ fontSize: 10.5, fill: '#6B7280' }}
                      />
                      <Tooltip
                        cursor={{ fill: '#EEF3F0' }}
                        formatter={(v) => formatMoney(v)}
                        contentStyle={{
                          backgroundColor: '#0B3D24',
                          border: '1px solid #1D5A3B',
                          borderRadius: '12px',
                          fontSize: '11px',
                          color: '#FFFFFF',
                        }}
                        itemStyle={{ color: '#FFFFFF' }}
                      />
                      <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: '11px' }} />
                      {compareFiles.map((f, idx) => (
                        <Bar
                          key={f.id}
                          dataKey={f.id}
                          name={f.label}
                          fill={COMPARE_PALETTE[idx % COMPARE_PALETTE.length]}
                          radius={[6, 6, 0, 0]}
                        />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="rounded-2xl border border-[#E2E9E4] overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-[#0B3D24] text-white">
                          <th className="px-4 py-2.5 text-left font-semibold min-w-[160px]">
                            Ageing Bucket
                          </th>
                          {compareFiles.map((f) => (
                            <th
                              key={f.id}
                              className="px-3.5 py-2.5 text-right font-semibold min-w-[140px]"
                            >
                              {f.label}
                            </th>
                          ))}
                          <th className="px-4 py-2.5 text-right font-semibold min-w-[145px] bg-[#14532D]">
                            Current vs Previous
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(compareData.ageing_breakup || []).map((row) => (
                          <tr
                            key={row.bucket}
                            className="border-b border-slate-100 hover:bg-[#F7FAF8]"
                          >
                            <td className="px-4 py-2.5 font-semibold text-[#111827]">
                              {row.bucket}
                            </td>
                            {compareFiles.map((f) => {
                              const cell = row.values?.[f.id] || { amount_usd: 0, count: 0 };
                              return (
                                <td
                                  key={f.id}
                                  className="px-3.5 py-2.5 text-right tabular-nums whitespace-nowrap"
                                >
                                  <div className="font-semibold text-[#111827]">
                                    {formatMoney(cell.amount_usd)}
                                  </div>
                                  {!compareData.isFallbackTwoFile && (
                                    <div className="text-[10px] text-[#6B7280]">
                                      {fmtNum(cell.count)} inv
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                            <td
                              className={`px-4 py-2.5 text-right tabular-nums bg-[#F8FAF9] whitespace-nowrap ${deltaColor(
                                row.current_vs_prev_delta || 0
                              )}`}
                            >
                              <div className="font-bold">
                                {formatMoneyDelta(row.current_vs_prev_delta || 0)}
                              </div>
                              {!compareData.isFallbackTwoFile && (
                                <div className="text-[10px] text-[#6B7280]">
                                  {(row.current_vs_prev_count_delta || 0) > 0 ? '+' : ''}
                                  {fmtNum(row.current_vs_prev_count_delta || 0)} inv
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* 4: Category-wise Summary */}
              <div className="space-y-4">
                <div>
                  <h4 className="text-sm font-bold text-[#111827]">
                    Category-wise Summary (Current vs. Previous)
                  </h4>
                  <p className="text-xs text-[#6B7280]">
                    Top categories compared across selected files ({unitLabel}).
                  </p>
                </div>
                <div
                  className="bg-[#F9FBFA] rounded-2xl border border-[#E5EBE7] p-4"
                  style={{ height: `${catChartHeight}px` }}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={categoryChartData}
                      layout="vertical"
                      margin={{ top: 4, right: 108, left: 6, bottom: 4 }}
                      barCategoryGap="22%"
                    >
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E5EBE7" />
                      <XAxis
                        type="number"
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) => formatMoneyAxis(v)}
                        tick={{ fontSize: 10.5, fill: '#6B7280' }}
                      />
                      <YAxis
                        type="category"
                        dataKey="category"
                        axisLine={false}
                        tickLine={false}
                        width={175}
                        interval={0}
                        tick={{ fontSize: 10.5, fill: '#374151' }}
                      />
                      <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: '11px' }} />
                      {compareFiles.map((f, idx) => {
                        const isLatest = idx === compareFiles.length - 1;
                        return (
                          <Bar
                            key={f.id}
                            dataKey={f.id}
                            name={f.label}
                            fill={COMPARE_PALETTE[idx % COMPARE_PALETTE.length]}
                            radius={[0, 5, 5, 0]}
                            isAnimationActive={false}
                          >
                            {isLatest && (
                              <LabelList
                                dataKey={f.id}
                                position="right"
                                formatter={(v) => formatMoney(v)}
                                style={{ fill: '#111827', fontSize: 10.5, fontWeight: 600 }}
                              />
                            )}
                          </Bar>
                        );
                      })}
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="rounded-2xl border border-[#E2E9E4] overflow-hidden">
                  <div className="overflow-x-auto max-h-[420px]">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 z-10">
                        <tr className="bg-[#0B3D24] text-white">
                          <th className="px-4 py-2.5 text-left font-semibold min-w-[200px]">
                            Category
                          </th>
                          {compareFiles.map((f) => (
                            <th
                              key={f.id}
                              className="px-3.5 py-2.5 text-right font-semibold min-w-[140px]"
                            >
                              {f.label}
                            </th>
                          ))}
                          <th className="px-4 py-2.5 text-right font-semibold min-w-[145px] bg-[#14532D]">
                            Current vs Previous
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(compareData.category_summary || []).map((row) => (
                          <tr
                            key={row.category}
                            className="border-b border-slate-100 hover:bg-[#F7FAF8]"
                          >
                            <td className="px-4 py-2.5 font-semibold text-[#111827] whitespace-normal break-words">
                              {row.category}
                            </td>
                            {compareFiles.map((f) => {
                              const cell = row.values?.[f.id] || { amount_usd: 0, count: 0 };
                              return (
                                <td
                                  key={f.id}
                                  className="px-3.5 py-2.5 text-right tabular-nums whitespace-nowrap"
                                >
                                  <div className="font-semibold text-[#111827]">
                                    {formatMoney(cell.amount_usd)}
                                  </div>
                                  {!compareData.isFallbackTwoFile && (
                                    <div className="text-[10px] text-[#6B7280]">
                                      {fmtNum(cell.count)} inv
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                            <td
                              className={`px-4 py-2.5 text-right tabular-nums bg-[#F8FAF9] whitespace-nowrap ${deltaColor(
                                row.current_vs_prev_delta || 0
                              )}`}
                            >
                              <div className="font-bold">
                                {formatMoneyDelta(row.current_vs_prev_delta || 0)}
                              </div>
                              {!compareData.isFallbackTwoFile && (
                                <div className="text-[10px] text-[#6B7280]">
                                  {(row.current_vs_prev_count_delta || 0) > 0 ? '+' : ''}
                                  {fmtNum(row.current_vs_prev_count_delta || 0)} inv
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {!loading && mode === 'trend' && trendData && (
            <div className="space-y-4">
              {trendData.points?.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#6B7280]">
                  No uploaded files yet to plot a trend.
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#111827]">
                      Total Exposure vs. &gt;90 Days Exposure Across All Queued Files ({unitLabel})
                    </p>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#E7EFEA] text-[#0B3D24] border border-[#CFDCD4]">
                      Showing all {trendData.points.length} of{' '}
                      {trendData.total_queued ?? files.length} queued file(s)
                    </span>
                  </div>

                  {trendData.skipped_files?.length > 0 && (
                    <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                      <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">
                          {trendData.skipped_files.length} queued file(s) could not be read:
                        </p>
                        <ul className="mt-1 list-disc list-inside space-y-0.5 text-[11px] text-amber-800">
                          {trendData.skipped_files.map((sf) => (
                            <li key={sf.id || sf.label}>
                              <strong>{sf.label}</strong>
                              {sf.error ? ` — ${sf.error}` : ''}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}

                  <div className="overflow-x-auto pb-1">
                    <div
                      className="h-[340px]"
                      style={{
                        minWidth: `${Math.max(640, trendData.points.length * 190)}px`,
                      }}
                    >
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={trendData.points}
                          margin={{ top: 30, right: 24, left: 10, bottom: 12 }}
                          barCategoryGap="24%"
                        >
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5EBE7" />
                          <XAxis
                            dataKey="label"
                            axisLine={false}
                            tickLine={false}
                            interval={0}
                            tick={{ fontSize: 11, fill: '#374151' }}
                          />
                          <YAxis
                            axisLine={false}
                            tickLine={false}
                            width={92}
                            tickFormatter={(v) => formatMoneyAxis(v)}
                            tick={{ fontSize: 10.5, fill: '#6B7280' }}
                          />
                          <Legend
                            iconType="circle"
                            iconSize={8}
                            wrapperStyle={{ fontSize: '12px' }}
                          />
                          <Bar
                            dataKey="total_value_usd"
                            name={`Total Value (${unitLabel})`}
                            fill="#0B3D24"
                            radius={[6, 6, 0, 0]}
                            maxBarSize={56}
                            isAnimationActive={false}
                          >
                            <LabelList
                              dataKey="total_value_usd"
                              position="top"
                              formatter={(v) => formatMoney(v)}
                              style={{ fill: '#111827', fontSize: 11, fontWeight: 600 }}
                            />
                          </Bar>
                          <Bar
                            dataKey="over_90_value_usd"
                            name={`>90 Days Value (${unitLabel})`}
                            fill="#D97706"
                            radius={[6, 6, 0, 0]}
                            maxBarSize={56}
                            isAnimationActive={false}
                          >
                            <LabelList
                              dataKey="over_90_value_usd"
                              position="top"
                              formatter={(v) => formatMoney(v)}
                              style={{ fill: '#111827', fontSize: 11, fontWeight: 600 }}
                            />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
