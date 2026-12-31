import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Mail,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  apiInspectExcel,
  apiUploadEmailMapping,
  apiUploadInvoiceFile,
} from '../utils/api';
import { fmtBytes, fmtNum } from '../utils/format';

export default function UploadModal({
  open,
  mode = 'invoice', // 'invoice' | 'email'
  existingFiles = [],
  onClose,
  onUploaded,
}) {
  const [file, setFile] = useState(null);
  const [label, setLabel] = useState('');
  const [isRecent, setIsRecent] = useState(true);
  const [inspecting, setInspecting] = useState(false);
  const [inspectInfo, setInspectInfo] = useState(null);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [queueFullFiles, setQueueFullFiles] = useState(null);
  const [replaceFileId, setReplaceFileId] = useState('');

  if (!open) return null;

  const isEmail = mode === 'email';

  const reset = () => {
    setFile(null);
    setLabel('');
    setIsRecent(true);
    setInspectInfo(null);
    setSelectedSheet('');
    setError('');
    setQueueFullFiles(null);
    setReplaceFileId('');
  };

  const handleClose = () => {
    if (uploading) return;
    reset();
    onClose();
  };

  const handleFileChange = async (e) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    setFile(picked);
    setError('');
    setQueueFullFiles(null);
    setReplaceFileId('');
    if (!isEmail && !label) {
      setLabel(picked.name.replace(/\.(xlsx|xlsm)$/i, '').replace(/[_-]+/g, ' ').trim());
    }

    // Auto-inspect workbook sheets & header row (for multi-sheet files)
    if (picked.size <= 150 * 1024 * 1024) {
      setInspecting(true);
      try {
        const info = await apiInspectExcel(picked, isEmail ? 'email' : 'invoice');
        setInspectInfo(info);
        setSelectedSheet(info.detected_sheet || '');
      } catch (err) {
        // Non-fatal; backend parser will still report exact error on submit
        setInspectInfo(null);
      } finally {
        setInspecting(false);
      }
    }
  };

  const handleSubmit = async (e, overrideReplaceId = '') => {
    e?.preventDefault();
    if (!file) {
      setError('Please choose an Excel (.xlsx) file to upload.');
      return;
    }
    if (!isEmail && !label.trim()) {
      setError('Please enter a display label (e.g., Jan Week 1, Feb Week 4).');
      return;
    }

    setUploading(true);
    setError('');

    try {
      if (isEmail) {
        const res = await apiUploadEmailMapping(file, selectedSheet);
        reset();
        onUploaded({ kind: 'email', data: res });
      } else {
        const targetReplace = overrideReplaceId || replaceFileId || '';
        const res = await apiUploadInvoiceFile({
          file,
          label: label.trim(),
          isRecent,
          sheetName: selectedSheet,
          replaceFileId: targetReplace || undefined,
        });
        if (res.queueFull) {
          setQueueFullFiles(res.files || existingFiles);
          setUploading(false);
          return;
        }
        reset();
        onUploaded({ kind: 'invoice', data: res });
      }
    } catch (err) {
      setError(err.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-[#0F172A] text-white">
          <div className="flex items-center gap-3">
            {isEmail ? (
              <Mail className="w-5 h-5 text-amber-400" />
            ) : (
              <FileSpreadsheet className="w-5 h-5 text-amber-400" />
            )}
            <div>
              <h2 className="text-base font-bold">
                {isEmail
                  ? 'Upload Email Mapping Excel (Book3.xlsx)'
                  : 'Upload Weekly Invoice Excel (Book2.xlsx)'}
              </h2>
              <p className="text-[11px] text-slate-300">
                {isEmail
                  ? 'Columns: EID/HID, Email ID, MANAGER ID, MANAGER EMAIL ID'
                  : 'Supports 100MB+ workbooks. Header rows auto-detected in first 10 rows.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="text-slate-400 hover:text-white transition-colors"
            disabled={uploading}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* File Dropzone */}
          <label className="block cursor-pointer">
            <input
              type="file"
              accept=".xlsx,.xlsm"
              onChange={handleFileChange}
              className="hidden"
              disabled={uploading}
            />
            <div
              className={`border-2 border-dashed rounded-xl p-5 text-center transition-colors ${
                file
                  ? 'border-[#1E3A5F] bg-slate-50'
                  : 'border-slate-300 hover:border-[#1E3A5F] hover:bg-slate-50/60'
              }`}
            >
              {file ? (
                <div className="flex items-center justify-center gap-3">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                  <div className="text-left min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{file.name}</p>
                    <p className="text-xs text-slate-500">
                      {fmtBytes(file.size)} — click to choose a different file
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Upload className="w-8 h-8 text-[#1E3A5F] mx-auto" />
                  <p className="text-sm font-semibold text-slate-700">
                    Click to select an Excel workbook (.xlsx)
                  </p>
                  <p className="text-xs text-slate-400">
                    Source file is never modified — FX conversion runs non-destructively in memory.
                  </p>
                </div>
              )}
            </div>
          </label>

          {/* Auto-detected Sheet Info */}
          {inspecting && (
            <div className="flex items-center gap-2 text-xs text-slate-600 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1E3A5F]" />
              Scanning worksheets and first 10 rows for headers...
            </div>
          )}

          {inspectInfo && !inspecting && (
            <div className="bg-slate-50 rounded-xl border border-slate-200 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">
                  Auto-detected Header Row: Row {inspectInfo.header_row_1based}
                </span>
                <span className="text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full text-[11px] font-medium">
                  {inspectInfo.matched_columns} columns matched
                </span>
              </div>
              {inspectInfo.available_sheets?.length > 1 && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Worksheet (auto-selected best match, override if needed)
                  </label>
                  <select
                    value={selectedSheet}
                    onChange={(e) => setSelectedSheet(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/30"
                  >
                    {inspectInfo.available_sheets.map((s) => (
                      <option key={s} value={s}>
                        {s}
                        {s === inspectInfo.detected_sheet ? ' (Auto-detected)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Invoice-specific options */}
          {!isEmail && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Display Label <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g., Jan Week 1, Feb Week 4"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/30"
                  disabled={uploading}
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/70 border border-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isRecent}
                  onChange={(e) => setIsRecent(e.target.checked)}
                  className="mt-0.5 rounded border-amber-400 text-[#D97706] focus:ring-amber-500"
                  disabled={uploading}
                />
                <div className="text-xs">
                  <p className="font-semibold text-slate-900">
                    Mark as Recent (Latest Data) File
                  </p>
                  <p className="text-slate-600 mt-0.5">
                    Only the file marked as Recent is used by the Classic Outlook Email Triggering Bot.
                  </p>
                </div>
              </label>
            </>
          )}

          {/* Queue Full Replacement Picker (NO Auto-Delete!) */}
          {queueFullFiles && (
            <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-bold text-amber-900">
                    File Queue Full (6 / 6 Files Stored)
                  </h3>
                  <p className="text-xs text-amber-800 mt-0.5">
                    Auto-delete is disabled. Please explicitly select which existing file to replace
                    with <strong>{label}</strong>:
                  </p>
                </div>
              </div>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {queueFullFiles.map((qf) => {
                  const chosen = replaceFileId === qf.id;
                  return (
                    <button
                      key={qf.id}
                      type="button"
                      onClick={() => setReplaceFileId(qf.id)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border text-left text-xs transition-colors ${
                        chosen
                          ? 'bg-red-50 border-red-400 text-red-900'
                          : 'bg-white border-amber-200 text-slate-800 hover:border-amber-400'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold truncate">
                          {qf.label}
                          {qf.is_recent && (
                            <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] bg-amber-200 text-amber-900 font-bold">
                              RECENT
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {qf.original_filename} · {fmtNum(qf.row_count)} rows
                        </p>
                      </div>
                      <span className="flex items-center gap-1 text-[11px] font-semibold shrink-0 ml-2">
                        <Trash2 className="w-3.5 h-3.5" />
                        {chosen ? 'Will Replace' : 'Replace'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={uploading}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
            >
              Cancel
            </button>
            {queueFullFiles ? (
              <button
                type="button"
                disabled={uploading || !replaceFileId}
                onClick={(e) => handleSubmit(e, replaceFileId)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 rounded-lg transition-colors"
              >
                {uploading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Replace Selected & Upload
              </button>
            ) : (
              <button
                type="submit"
                disabled={uploading || !file}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#1E3A5F] hover:bg-[#0F172A] disabled:opacity-50 rounded-lg transition-colors"
              >
                {uploading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {uploading
                  ? 'Streaming & Parsing...'
                  : isEmail
                  ? 'Upload Email Mapping'
                  : 'Upload & Analyze'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
