import React, { useState } from 'react';
import { Download, FileCode, FileSpreadsheet, FileText, Loader2, X } from 'lucide-react';
import { apiExportReport } from '../utils/api';

const FORMATS = [
  {
    id: 'xlsx',
    label: 'Excel Workbook (.xlsx)',
    desc: 'Multi-sheet report with Executive Summary, Aging Buckets, Categories, and filtered rows.',
    icon: FileSpreadsheet,
    accent: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  },
  {
    id: 'pdf',
    label: 'PDF Executive Report (.pdf)',
    desc: 'Landscape presentation-ready summary with KPIs, aging tables, and optional comparison.',
    icon: FileText,
    accent: 'text-red-700 bg-red-50 border-red-200',
  },
  {
    id: 'html',
    label: 'HTML Snapshot (.html)',
    desc: 'Self-contained shareable snapshot with navy/amber styling — opens in any browser offline.',
    icon: FileCode,
    accent: 'text-[#1E3A5F] bg-slate-100 border-slate-300',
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

  if (!open) return null;

  const handleExport = async () => {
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
      onClose();
    } catch (err) {
      setError(err.message || 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 bg-[#0F172A] text-white">
          <div className="flex items-center gap-2.5">
            <Download className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="text-base font-bold">Export Report</h2>
              <p className="text-[11px] text-slate-300">
                Active dataset: {activeFile?.label || 'None'} · FX: 1 USD = {fxRate} INR
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white"
            disabled={exporting}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="space-y-2">
            {FORMATS.map((f) => {
              const Icon = f.icon;
              const active = format === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFormat(f.id)}
                  className={`w-full flex items-start gap-3 p-3.5 rounded-xl border text-left transition-all ${
                    active
                      ? 'border-[#1E3A5F] bg-slate-50 ring-2 ring-[#1E3A5F]/15'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className={`p-2 rounded-lg border shrink-0 ${f.accent}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{f.label}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{f.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>

          {files.length >= 2 && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeCompare}
                  onChange={(e) => {
                    setIncludeCompare(e.target.checked);
                    if (!fileA && files[0]) setFileA(files[0].id);
                    if (!fileB && files[files.length - 1]) setFileB(files[files.length - 1].id);
                  }}
                  className="rounded border-slate-300 text-[#1E3A5F]"
                />
                Include 2-File Comparison Table
              </label>
              {includeCompare && (
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={fileA}
                    onChange={(e) => setFileA(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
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
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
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
          )}

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={exporting}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting || !activeFile}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#1E3A5F] hover:bg-[#0F172A] disabled:opacity-50 rounded-lg"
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
