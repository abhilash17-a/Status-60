import React, { useRef, useState } from 'react';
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
  apiClearEmailMapping,
  apiInspectExcel,
  apiUploadEmailMapping,
  apiUploadInvoiceFile,
} from '../utils/api';
import { fmtBytes, fmtNum } from '../utils/format';

export default function UploadModal({
  open,
  mode = 'invoice', // 'invoice' | 'email'
  existingFiles = [],
  emailMapping = null,
  onClose,
  onUploaded,
  onEmailDeleted = null,
}) {
  const [file, setFile] = useState(null);
  const [label, setLabel] = useState('');
  const [labelAutoFilled, setLabelAutoFilled] = useState(true);
  const [isRecent, setIsRecent] = useState(true);
  const fileInputRef = useRef(null);
  const [inspecting, setInspecting] = useState(false);
  const [inspectInfo, setInspectInfo] = useState(null);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [queueFullFiles, setQueueFullFiles] = useState(null);
  const [replaceFileId, setReplaceFileId] = useState('');
  const [confirmDeleteEmail, setConfirmDeleteEmail] = useState(false);
  const [deletingEmail, setDeletingEmail] = useState(false);
  const [deleteSuccess, setDeleteSuccess] = useState('');

  if (!open) return null;

  const isEmail = mode === 'email';
  const hasLoadedEmail = isEmail && (emailMapping?.contact_count || 0) > 0;
  const loadedEmailFilename =
    emailMapping?.filename || emailMapping?.original_filename || 'Current Email Mapping';

  const reset = () => {
    setFile(null);
    setLabel('');
    setLabelAutoFilled(true);
    setIsRecent(true);
    setInspectInfo(null);
    setSelectedSheet('');
    setError('');
    setQueueFullFiles(null);
    setReplaceFileId('');
    setConfirmDeleteEmail(false);
    setDeletingEmail(false);
    setDeleteSuccess('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    if (uploading || deletingEmail) return;
    reset();
    onClose();
  };

  const handleDeleteEmailSheet = async () => {
    setDeletingEmail(true);
    setError('');
    setDeleteSuccess('');
    try {
      await apiClearEmailMapping();
      setConfirmDeleteEmail(false);
      setDeleteSuccess('Email mapping sheet deleted. Missing-email alerts have been updated.');
      if (onEmailDeleted) {
        await onEmailDeleted();
      }
    } catch (err) {
      setError(err.message || 'Could not delete email mapping sheet.');
    } finally {
      setDeletingEmail(false);
    }
  };

  const handleFileChange = async (e) => {
    const picked = e.target.files?.[0];
    // Reset input value so re-selecting the exact same file path triggers onChange again
    e.target.value = '';
    if (!picked) return;
    setFile(picked);
    setError('');
    setDeleteSuccess('');
    setQueueFullFiles(null);
    setReplaceFileId('');
    if (!isEmail && (!label || labelAutoFilled)) {
      const derived = picked.name.replace(/\.(xlsx|xlsm)$/i, '').replace(/[_-]+/g, ' ').trim();
      setLabel(derived);
      setLabelAutoFilled(true);
    }

    // Auto-inspect workbook sheets & header row (for multi-sheet files)
    if (picked.size <= 150 * 1024 * 1024) {
      setInspecting(true);
      try {
        const info = await apiInspectExcel(picked, isEmail ? 'email' : 'invoice');
        setInspectInfo(info);
        setSelectedSheet(info.detected_sheet || '');
      } catch {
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
    setDeleteSuccess('');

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
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0B3D24]/40 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-[#E2E7E4] overflow-hidden max-h-[92vh] flex flex-col">
        {/* Deep Pine Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-[#0B3D24] text-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              {isEmail ? (
                <Mail className="w-4 h-4 text-[#34D399]" />
              ) : (
                <FileSpreadsheet className="w-4 h-4 text-[#34D399]" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold tracking-tight truncate">
                {isEmail ? 'Manage Email Mapping Excel' : 'Upload Weekly Invoice Excel'}
              </h2>
              <p className="text-[11px] text-[#C8DDD0] truncate">
                {isEmail
                  ? 'Column A: Emp ID · Column B: Email ID (To) · Column C: Manager Email ID (CC)'
                  : 'Supports large Excel files. Headers auto-detected in the first 10 rows.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-full text-[#C8DDD0] hover:text-white hover:bg-white/10 transition-colors shrink-0"
            disabled={uploading || deletingEmail}
            aria-label="Close upload modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {/* Currently Loaded Email Sheet + Delete Flow */}
          {hasLoadedEmail && (
            <div className="rounded-2xl border border-[#CFE0D6] bg-[#F4F8F5] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-white border border-[#DCE3DF] flex items-center justify-center shrink-0">
                    <Mail className="w-4 h-4 text-[#10A857]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#1F2937] truncate">
                      {loadedEmailFilename}
                    </p>
                    <p className="text-[11px] text-[#64748B] truncate">
                      <span className="font-semibold text-[#0B3D24]">
                        {fmtNum(emailMapping.contact_count)} contact(s)
                      </span>
                      {emailMapping.sheet_name ? ` · Sheet: ${emailMapping.sheet_name}` : ''}
                    </p>
                  </div>
                </div>

                {!confirmDeleteEmail && (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteEmail(true);
                      setError('');
                    }}
                    disabled={uploading || deletingEmail}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-[#DC2626] bg-white hover:bg-red-50 border border-red-200 transition-colors shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete Email Sheet
                  </button>
                )}
              </div>

              {confirmDeleteEmail && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#DCE3DF]">
                  <p className="text-[11px] font-medium text-[#991B1B]">
                    Remove all {fmtNum(emailMapping.contact_count)} mapped contact(s)?
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteEmail(false)}
                      disabled={deletingEmail}
                      className="px-3 py-1 rounded-full text-[11px] font-semibold text-[#64748B] bg-white border border-[#DCE3DF] hover:bg-[#F7F9F8] transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteEmailSheet}
                      disabled={deletingEmail}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[11px] font-semibold text-white bg-[#DC2626] hover:bg-red-700 disabled:opacity-60 transition-colors"
                    >
                      {deletingEmail && <Loader2 className="w-3 h-3 animate-spin" />}
                      {deletingEmail ? 'Deleting...' : 'Confirm Delete'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {deleteSuccess && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-[#ECFDF3] border border-[#C6F0D8] text-xs text-[#0B3D24] font-medium">
              <CheckCircle2 className="w-4 h-4 text-[#10A857] shrink-0" />
              <span>{deleteSuccess}</span>
            </div>
          )}

          {/* File Dropzone */}
          <label className="block cursor-pointer">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xlsm"
              onChange={handleFileChange}
              className="hidden"
              disabled={uploading || deletingEmail}
            />
            <div
              className={`border-2 border-dashed rounded-2xl p-5 text-center transition-colors ${
                file
                  ? 'border-[#10A857] bg-[#F2F9F5]'
                  : 'border-[#CFD8D3] hover:border-[#0B3D24]/50 hover:bg-[#F7FAF8]'
              }`}
            >
              {file ? (
                <div className="flex items-center justify-center gap-3">
                  <CheckCircle2 className="w-6 h-6 text-[#10A857] shrink-0" />
                  <div className="text-left min-w-0">
                    <p className="text-sm font-semibold text-[#1F2937] truncate">{file.name}</p>
                    <p className="text-xs text-[#64748B]">
                      {fmtBytes(file.size)} — click to choose a different file
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="w-10 h-10 rounded-full bg-[#EEF5F1] text-[#0B3D24] flex items-center justify-center mx-auto">
                    <Upload className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-semibold text-[#1F2937]">
                    {hasLoadedEmail
                      ? 'Upload a replacement Excel (.xlsx) workbook'
                      : 'Click to select an Excel workbook (.xlsx)'}
                  </p>
                  <p className="text-xs text-[#64748B]">
                    Your source Excel file is never modified — currency conversion runs in memory.
                  </p>
                </div>
              )}
            </div>
          </label>

          {/* Auto-detected Sheet Info */}
          {inspecting && (
            <div className="flex items-center gap-2 text-xs text-[#4B8B6B] bg-[#F4F8F5] px-3.5 py-2.5 rounded-xl border border-[#DCE3DF]">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0B3D24]" />
              Scanning worksheets and first 10 rows for headers...
            </div>
          )}

          {inspectInfo && !inspecting && (
            <div className="bg-[#F6F9F7] rounded-2xl border border-[#E2E7E4] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#1F2937]">
                  Auto-detected Header Row: Row {inspectInfo.header_row_1based}
                </span>
                <span className="text-[#0B3D24] bg-[#E3F4EB] border border-[#C0E6D1] px-2.5 py-0.5 rounded-full text-[11px] font-semibold">
                  {inspectInfo.matched_columns} columns matched
                </span>
              </div>
              {inspectInfo.available_sheets?.length > 1 && (
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                    Worksheet (auto-selected best match, override if needed)
                  </label>
                  <select
                    value={selectedSheet}
                    onChange={(e) => setSelectedSheet(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-[#DCE3DF] rounded-xl text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#10A857]/25"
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
                <label className="block text-xs font-semibold text-[#1F2937] mb-1.5">
                  Display Label <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => {
                    setLabel(e.target.value);
                    setLabelAutoFilled(false);
                  }}
                  placeholder="e.g., Jan Week 1, Feb Week 4"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-[#DCE3DF] rounded-xl text-[#1F2937] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#10A857]/25 focus:border-[#0B3D24]/40"
                  disabled={uploading}
                />
              </div>

              <label className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[#F2F8F4] border border-[#CFE0D6] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isRecent}
                  onChange={(e) => setIsRecent(e.target.checked)}
                  className="mt-0.5 rounded border-[#9EB8A9] text-[#0B3D24] focus:ring-[#10A857]"
                  disabled={uploading}
                />
                <div className="text-xs">
                  <p className="font-semibold text-[#0B3D24]">
                    Mark as Recent (Latest Data) File
                  </p>
                  <p className="text-[#4B8B6B] mt-0.5 leading-relaxed">
                    Only the file marked as Recent is used by the Outlook Email Bot.
                  </p>
                </div>
              </label>
            </>
          )}

          {/* Queue Full Replacement Picker (NO Auto-Delete!) */}
          {queueFullFiles && (
            <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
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
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left text-xs transition-colors ${
                        chosen
                          ? 'bg-red-50 border-red-400 text-red-900'
                          : 'bg-white border-amber-200 text-[#1F2937] hover:border-amber-400'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold truncate">
                          {qf.label}
                          {qf.is_recent && (
                            <span className="ml-2 px-1.5 py-0.5 rounded-full text-[10px] bg-amber-200 text-amber-900 font-bold">
                              RECENT
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-[#64748B] truncate">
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
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={handleClose}
              disabled={uploading || deletingEmail}
              className="px-4 py-2 text-xs font-semibold text-[#64748B] hover:text-[#1F2937] hover:bg-[#F3F6F4] rounded-full transition-colors"
            >
              {deleteSuccess && !file ? 'Done' : 'Cancel'}
            </button>
            {queueFullFiles ? (
              <button
                type="button"
                disabled={uploading || !replaceFileId}
                onClick={(e) => handleSubmit(e, replaceFileId)}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#D97706] hover:bg-amber-700 disabled:opacity-50 rounded-full transition-colors"
              >
                {uploading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Replace Selected & Upload
              </button>
            ) : (
              <button
                type="submit"
                disabled={uploading || deletingEmail || !file}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-[#0B3D24] hover:bg-[#14532D] disabled:opacity-50 rounded-full shadow-sm transition-colors"
              >
                {uploading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {uploading
                  ? 'Streaming & Parsing...'
                  : isEmail
                  ? hasLoadedEmail
                    ? 'Replace Email Mapping'
                    : 'Upload Email Mapping'
                  : 'Upload & Analyze'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
