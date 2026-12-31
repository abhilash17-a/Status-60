import React, { useEffect, useState } from 'react';
import { Download, FileCode, FileSpreadsheet, FileText, Loader2, X } from 'lucide-react';
import { apiExportReport } from '../utils/api';

const FORMATS = [
  {
    id: 'xlsx',
    label: 'Excel Workbook (.xlsx)',
    desc: 'Multi-sheet report with Executive Summary, Ageing Buckets, Categories, and filtered rows.',
    icon: FileSpreadsheet,
    accent: 'text-[#0B3D24] bg-[#EEF5F1] border-[#CBE0D4]',
  },
  {
    id: 'pdf',
    label: 'PDF Executive Report (.pdf)',
    desc: 'Landscape presentation-ready summary with KPIs, ageing tables, and optional comparison.',
    icon: FileText,
    accent: 'text-[#DC2626] bg-red-50 border-red-200',
  },
  {
    id: 'html',
    label: 'HTML Snapshot (.html)',
    desc: 'Self-contained shareable snapshot with forest-pine styling — opens in any browser offline.',
    icon: FileCode,
    accent: 'text-[#14532D] bg-[#F2F6F4] border-[#D5E2DA]',
  },
];

export default function ExportModal({
  open,
  onClose,
  activeFile,
  fxRate,
  filters,
  activeTabLabel,
  files = [],
}) {
  const [format, setFormat] = useState('xlsx');
  const [includeCompare, setIncludeCompare] = useState(false);
  const [fileA, setFileA] = useState(files[0]?.id || '');
  const [fileB, setFileB] = useState(files[files.length - 1]?.id || '');
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  // Clear stale error whenever modal opens or closes
  useEffect(() => {
    setError('');
  }, [open]);

  // Keep selected comparison files in sync when modal opens or file list changes
  useEffect(() => {
    if (!open || files.length === 0) return;
    if (!files.some((f) => f.id === fileA)) {
      setFileA(files[0].id);
    }
    if (!files.some((f) => f.id === fileB)) {
      setFileB(files[files.length - 1].id);
    }
  }, [open, files, fileA, fileB]);

  if (!open) return null;

  const isSameCompareFile = includeCompare && files.length >= 2 && Boolean(fileA) && fileA === fileB;

  const handleClose = () => {
    if (exporting) return;
    setError('');
    onClose();
  };

  const handleExport = async () => {
    if (isSameCompareFile) {
      setError('Please select two different files to include a comparison table.');
      return;
    }
    setExporting(true);
    setError('');
    try {
      await apiExportReport({
        format,
        file_id: activeFile?.id || null,
        fx_rate: Number(fxRate),
        aging_buckets: filters.aging_buckets,
        cost_centers: filters.cost_centers,
        categories: filters.categories,
        types: filters.types,
        compare_file_a: includeCompare && fileA ? fileA : null,
        compare_file_b: includeCompare && fileB ? fileB : null,
        view_name: activeTabLabel,
      });
      setError('');
      onClose();
    } catch (err) {
      setError(err.message || 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0B3D24]/40 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-[#E2E7E4] overflow-hidden">
        {/* Deep Pine Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-[#0B3D24] text-white">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center">
              <Download className="w-4 h-4 text-[#34D399]" />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">Export Report</h2>
              <p className="text-[11px] text-[#C8DDD0]">
                Status 60 Report
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-full text-[#C8DDD0] hover:text-white hover:bg-white/10 transition-colors"
            disabled={exporting}
            aria-label="Close export modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="space-y-2.5">
            {FORMATS.map((f) => {
              const Icon = f.icon;
              const active = format === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFormat(f.id)}
                  className={`w-full flex items-start gap-3 p-3.5 rounded-2xl border text-left transition-all ${
                    active
                      ? 'border-[#0B3D24] bg-[#F4F8F5] ring-2 ring-[#0B3D24]/10'
                      : 'border-[#E2E7E4] hover:border-[#4B8B6B]/50 hover:bg-[#FAFBF9]'
                  }`}
                >
                  <div className={`p-2 rounded-xl border shrink-0 ${f.accent}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#1F2937]">{f.label}</p>
                    <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">{f.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>

          {files.length >= 2 && (
            <div className="p-4 rounded-2xl bg-[#F6F9F7] border border-[#E2E7E4] space-y-2.5">
              <label className="flex items-center gap-2 text-xs font-semibold text-[#1F2937] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCompare}
                  onChange={(e) => {
                    setIncludeCompare(e.target.checked);
                    if (!fileA && files[0]) setFileA(files[0].id);
                    if (!fileB && files[files.length - 1]) setFileB(files[files.length - 1].id);
                  }}
                  className="rounded border-[#C5CFC9] text-[#0B3D24] focus:ring-[#10A857]"
                />
                Include 2-File Comparison Table
              </label>
              {includeCompare && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={fileA}
                      onChange={(e) => setFileA(e.target.value)}
                      className="px-3 py-1.5 text-xs bg-white border border-[#DCE3DF] rounded-xl text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#10A857]/25"
                    >
                      {files.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={fileB}
                      onChange={(e) => setFileB(e.target.value)}
                      className="px-3 py-1.5 text-xs bg-white border border-[#DCE3DF] rounded-xl text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#10A857]/25"
                    >
                      {files.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  {isSameCompareFile && (
                    <p className="text-[11px] font-medium text-[#D97706]">
                      Select two different files to include a comparison table.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={exporting}
              className="px-4 py-2 text-xs font-semibold text-[#64748B] hover:text-[#1F2937] hover:bg-[#F3F6F4] rounded-full transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting || !activeFile || isSameCompareFile}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#0B3D24] hover:bg-[#14532D] disabled:opacity-50 rounded-full shadow-sm transition-colors"
            >
              {exporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              {exporting ? 'Generating...' : `Export .${format.toUpperCase()}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
