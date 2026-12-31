import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  Loader2,
  Save,
  Search,
  Send,
  Upload,
  X,
} from 'lucide-react';
import {
  apiGetEmailPreview,
  apiSaveEmailTemplate,
  apiSendOutlookBatch,
  apiSendOutlookEmail,
} from '../utils/api';
import { fmtNum, fmtUSD } from '../utils/format';

export default function OutlookBotTab({
  fxRate,
  emailMapping,
  initialTemplate,
  onUploadEmailMapping,
  onRefreshState,
}) {
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [subjectTpl, setSubjectTpl] = useState(initialTemplate?.subject || '');
  const [bodyTpl, setBodyTpl] = useState(initialTemplate?.body || '');
  const [savingTpl, setSavingTpl] = useState(false);
  const [tplSavedMsg, setTplSavedMsg] = useState('');
  const [search, setSearch] = useState('');
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [previewTab, setPreviewTab] = useState('html'); // 'html' | 'text'
  const [selectedIds, setSelectedIds] = useState([]);
  const [actionMsg, setActionMsg] = useState(null);
  const [confirmState, setConfirmState] = useState(null); // { mode: 'single' | 'batch', group?, targets? }
  const [busy, setBusy] = useState(false);

  const loadPreview = async () => {
    setLoading(true);
    try {
      const res = await apiGetEmailPreview(fxRate);
      setPreview(res);
    } catch (err) {
      setActionMsg({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPreview();
  }, [fxRate, emailMapping?.contact_count, emailMapping?.updated_at]);

  useEffect(() => {
    if (initialTemplate?.subject && !subjectTpl) setSubjectTpl(initialTemplate.subject);
    if (initialTemplate?.body && !bodyTpl) setBodyTpl(initialTemplate.body);
  }, [initialTemplate]);

  const handleSaveTemplate = async () => {
    setSavingTpl(true);
    setTplSavedMsg('');
    try {
      await apiSaveEmailTemplate(subjectTpl, bodyTpl);
      setTplSavedMsg('Template saved & preview refreshed');
      await loadPreview();
      onRefreshState?.();
      setTimeout(() => setTplSavedMsg(''), 3000);
    } catch (err) {
      setActionMsg({ type: 'error', text: err.message });
    } finally {
      setSavingTpl(false);
    }
  };

  const filteredGroups = useMemo(() => {
    const groups = preview?.groups || [];
    if (!search.trim()) return groups;
    const q = search.toLowerCase();
    return groups.filter(
      (g) =>
        g.eid_hid.toLowerCase().includes(q) ||
        g.requestor.toLowerCase().includes(q) ||
        g.to_email.toLowerCase().includes(q)
    );
  }, [preview, search]);

  const toggleSelect = (eid) => {
    setSelectedIds((prev) =>
      prev.includes(eid) ? prev.filter((x) => x !== eid) : [...prev, eid]
    );
  };

  const executeSendSingle = async (group) => {
    setConfirmState(null);
    setBusy(true);
    setActionMsg(null);
    try {
      const res = await apiSendOutlookEmail({
        eid_hid: group.eid_hid,
        fx_rate: Number(fxRate),
        send_directly: true,
      });
      setActionMsg({ type: 'success', text: `${group.eid_hid}: ${res.message}` });
      setSelectedGroup(null);
    } catch (err) {
      setActionMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const executeSendBatch = async () => {
    if (selectedIds.length === 0) return;
    setConfirmState(null);
    setBusy(true);
    setActionMsg(null);
    try {
      const res = await apiSendOutlookBatch(selectedIds, fxRate, true);
      const errDetail =
        res.errors?.length > 0
          ? ` Failed/skipped (${res.errors.length}): ${res.errors
              .slice(0, 3)
              .map((e) => `${e.eid_hid} (${e.error})`)
              .join('; ')}${res.errors.length > 3 ? '…' : ''}`
          : '';
      setActionMsg({
        type: res.errors?.length ? 'warning' : 'success',
        text: `Sent ${res.sent} email(s) directly via Classic Outlook with CC included.${errDetail}`,
      });
      if (res.sent > 0) setSelectedIds([]);
    } catch (err) {
      setActionMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const requestSendSingle = (group) => {
    setConfirmState({
      mode: 'single',
      group,
      targets: [group],
    });
  };

  const requestSendBatch = () => {
    const targets = (preview?.groups || []).filter(
      (g) => selectedIds.includes(g.eid_hid) && !g.is_missing_email
    );
    if (targets.length === 0) return;
    setConfirmState({
      mode: 'batch',
      targets,
    });
  };

  const handleCopyText = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      setActionMsg({ type: 'success', text: `${label} copied to clipboard.` });
    } catch {
      setActionMsg({ type: 'error', text: 'Clipboard copy failed.' });
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0F172A]">
            Classic Outlook Email Triggering Bot
          </h2>
          <p className="text-xs text-slate-500">
            Reads <strong>strictly from the Recent file</strong>, groups by EID/HID, uses strict 10-column USD table, and sends emails directly via Classic Desktop Outlook (<code className="bg-slate-200 px-1 rounded">mail.Send()</code>) to <strong>To</strong> with <strong>CC</strong> included.
          </p>
        </div>
        <button
          type="button"
          onClick={onUploadEmailMapping}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E3A5F] hover:bg-[#0F172A] text-white text-xs font-semibold"
        >
          <Upload className="w-4 h-4" />
          {emailMapping?.contact_count > 0
            ? `Update Email Mapping (${emailMapping.contact_count})`
            : 'Upload Email Mapping (Book3.xlsx)'}
        </button>
      </div>

      {/* Status Alert Banner */}
      {actionMsg && (
        <div
          className={`flex items-center justify-between px-4 py-3 rounded-xl border text-xs font-medium ${
            actionMsg.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : actionMsg.type === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{actionMsg.text}</span>
          <button type="button" onClick={() => setActionMsg(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Outlook Availability Notice */}
      {preview?.outlook && !preview.outlook.available && (
        <div className="flex items-start gap-3 px-4 py-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Classic Desktop Outlook COM Not Detected on This Machine</p>
            <p className="mt-0.5 text-amber-800">{preview.outlook.reason}</p>
          </div>
        </div>
      )}

      {/* Prominent Red Missing Email Alert */}
      {preview?.missing_count > 0 && (
        <div className="rounded-xl bg-red-50 border-2 border-red-400 p-4 space-y-2">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-red-900">
                Missing Email Alert — {preview.missing_count} EID/HID(s) Not Found in Email Mapping
              </h3>
              <p className="text-xs text-red-700 mt-0.5">
                These requestors exist in the Recent invoice file but have no matching email address
                in your uploaded Book3.xlsx mapping. Please add them and re-upload:
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            {preview.missing_eids.map((m) => (
              <span
                key={m.eid_hid}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-red-300 text-xs font-bold text-red-800"
              >
                {m.eid_hid}
                <span className="font-normal text-red-600">
                  ({m.invoice_count} inv · {fmtUSD(m.total_usd, true)})
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Editable Subject & Body Template */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#0F172A]">Editable Message Template</h3>
            <p className="text-xs text-slate-500">
              Available placeholders:{' '}
              {['{EID}', '{REQUESTOR}', '{COUNT}', '{TABLE}'].map((ph) => (
                <code
                  key={ph}
                  className="mx-0.5 px-1.5 py-0.5 rounded bg-slate-100 text-[#1E3A5F] font-semibold"
                >
                  {ph}
                </code>
              ))}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {tplSavedMsg && (
              <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> {tplSavedMsg}
              </span>
            )}
            <button
              type="button"
              onClick={handleSaveTemplate}
              disabled={savingTpl}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1E3A5F] hover:bg-[#0F172A] text-white text-xs font-semibold disabled:opacity-50"
            >
              {savingTpl ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              Save & Refresh Previews
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Email Subject
            </label>
            <input
              type="text"
              value={subjectTpl}
              onChange={(e) => setSubjectTpl(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/30"
              placeholder="Action Required: {COUNT} Pending Aged Invoice(s) - {EID}"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Email Body Template
            </label>
            <textarea
              rows={5}
              value={bodyTpl}
              onChange={(e) => setBodyTpl(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/30"
              placeholder="Enter email body with {REQUESTOR}, {EID}, {COUNT}, and {TABLE}..."
            />
          </div>
        </div>
      </div>

      {/* Grouped Requestors Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#0F172A]">
              Grouped Requestors from Recent File
              {preview?.recent_file && (
                <span className="ml-2 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                  {preview.recent_file.label}
                </span>
              )}
            </h3>
            <p className="text-xs text-slate-500">
              {preview?.total_groups || 0} requestor group(s) · {preview?.ready_groups || 0} matched ·{' '}
              {preview?.missing_count || 0} missing email · Active FX: 1 USD = {fxRate} INR
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search EID, name, email..."
                className="pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-52 focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/30"
              />
            </div>
            {selectedIds.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={requestSendBatch}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D97706] hover:bg-amber-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                Send {selectedIds.length} Email(s) via Outlook
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-[#1E3A5F]" /> Grouping invoices by EID/HID...
          </div>
        ) : !preview?.recent_file ? (
          <div className="py-12 text-center text-xs text-slate-500">
            No file is currently marked as <strong>Recent (Latest Data)</strong>. Go to{' '}
            <strong>File Queue</strong> to upload or mark a file as Recent.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-600">
                  <th className="px-3 py-3 w-10">
                    <input
                      type="checkbox"
                      checked={
                        filteredGroups.length > 0 &&
                        filteredGroups
                          .filter((g) => !g.is_missing_email)
                          .every((g) => selectedIds.includes(g.eid_hid))
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedIds(
                            filteredGroups.filter((g) => !g.is_missing_email).map((g) => g.eid_hid)
                          );
                        } else {
                          setSelectedIds([]);
                        }
                      }}
                    />
                  </th>
                  <th className="px-3 py-3 text-left font-bold">EID/HID</th>
                  <th className="px-3 py-3 text-left font-bold">To (Email ID)</th>
                  <th className="px-3 py-3 text-left font-bold">CC (Manager Email)</th>
                  <th className="px-3 py-3 text-right font-bold">Invoices</th>
                  <th className="px-3 py-3 text-right font-bold">Total (USD)</th>
                  <th className="px-3 py-3 text-right font-bold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredGroups.map((g) => (
                  <tr
                    key={g.eid_hid}
                    className={`border-b border-slate-100 hover:bg-slate-50 ${
                      g.is_missing_email ? 'bg-red-50/40' : ''
                    }`}
                  >
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        disabled={g.is_missing_email}
                        checked={selectedIds.includes(g.eid_hid)}
                        onChange={() => toggleSelect(g.eid_hid)}
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="font-bold text-[#0F172A]">{g.eid_hid}</span>
                      {g.requestor && g.requestor !== g.eid_hid && (
                        <p className="text-[11px] text-slate-500">{g.requestor}</p>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {g.is_missing_email ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-100 text-red-700 font-bold text-[10px]">
                          <AlertCircle className="w-3 h-3" /> MISSING EMAIL
                        </span>
                      ) : (
                        <span className="text-slate-700">{g.to_email}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-slate-500">{g.cc_email || '—'}</td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                      {fmtNum(g.invoice_count)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold text-[#0F172A] tabular-nums">
                      {fmtUSD(g.total_usd)}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedGroup(g);
                          setPreviewTab('html');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold mr-1.5"
                      >
                        <Eye className="w-3.5 h-3.5" /> Preview
                      </button>
                      <button
                        type="button"
                        disabled={busy || g.is_missing_email}
                        onClick={() => requestSendSingle(g)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1E3A5F] hover:bg-[#0F172A] text-white font-semibold disabled:opacity-40"
                        title="Send email directly via Classic Desktop Outlook (To + CC)"
                      >
                        <Send className="w-3.5 h-3.5" /> Send Email
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Email Preview Modal */}
      {selectedGroup && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-5xl max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#0F172A] text-white shrink-0">
              <div>
                <h3 className="text-base font-bold">
                  Email Preview — {selectedGroup.eid_hid} ({selectedGroup.invoice_count} invoice(s))
                </h3>
                <p className="text-[11px] text-slate-300">
                  Strict 10-column USD table · Direct send via Classic Outlook (To + CC)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedGroup(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 text-xs space-y-1 shrink-0">
              <div className="flex gap-2">
                <span className="font-bold text-slate-500 w-16">To:</span>
                <span className="font-semibold text-slate-900">
                  {selectedGroup.to_email || (
                    <span className="text-red-600">MISSING EMAIL — update Book3.xlsx</span>
                  )}
                </span>
              </div>
              <div className="flex gap-2">
                <span className="font-bold text-slate-500 w-16">CC:</span>
                <span className="text-slate-700">{selectedGroup.cc_email || '—'}</span>
              </div>
              <div className="flex gap-2">
                <span className="font-bold text-slate-500 w-16">Subject:</span>
                <span className="font-semibold text-[#1E3A5F]">{selectedGroup.subject}</span>
              </div>
            </div>

            <div className="px-6 py-2 border-b border-slate-200 flex items-center justify-between bg-white shrink-0">
              <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setPreviewTab('html')}
                  className={`px-3 py-1 rounded-md ${
                    previewTab === 'html' ? 'bg-[#1E3A5F] text-white' : 'text-slate-600'
                  }`}
                >
                  Formatted HTML
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('text')}
                  className={`px-3 py-1 rounded-md ${
                    previewTab === 'text' ? 'bg-[#1E3A5F] text-white' : 'text-slate-600'
                  }`}
                >
                  Plain Text
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleCopyText(selectedGroup.body_text, `Plain text for ${selectedGroup.eid_hid}`)
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-md"
              >
                <Copy className="w-3.5 h-3.5" /> Copy Text
              </button>
            </div>

            <div className="p-6 overflow-auto flex-1 bg-white">
              {previewTab === 'html' ? (
                <div dangerouslySetInnerHTML={{ __html: selectedGroup.body_html }} />
              ) : (
                <pre className="text-xs font-mono whitespace-pre-wrap text-slate-800 bg-slate-50 p-4 rounded-xl border border-slate-200">
                  {selectedGroup.body_text}
                </pre>
              )}
            </div>

            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSelectedGroup(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-lg"
              >
                Close
              </button>
              <button
                type="button"
                disabled={busy || selectedGroup.is_missing_email}
                onClick={() => requestSendSingle(selectedGroup)}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#D97706] hover:bg-amber-700 disabled:opacity-40 rounded-lg"
              >
                <Send className="w-4 h-4" /> Send Email via Outlook
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Direct Send Confirmation Modal */}
      {confirmState && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#0F172A] text-white">
              <div className="flex items-center gap-2.5">
                <Send className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-bold">
                  Confirm Direct Send via Outlook
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmState(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs text-slate-700">
              <p>
                You are about to <strong>send {confirmState.targets.length} email(s) directly</strong>{' '}
                through Classic Desktop Outlook (not drafts) to each receiver&apos;s{' '}
                <strong>To</strong> address with their manager in <strong>CC</strong>.
              </p>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 grid grid-cols-3 gap-3 text-center">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Recipients
                  </span>
                  <span className="text-lg font-extrabold text-[#0F172A] tabular-nums">
                    {fmtNum(confirmState.targets.length)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Invoices
                  </span>
                  <span className="text-lg font-extrabold text-[#1E3A5F] tabular-nums">
                    {fmtNum(
                      confirmState.targets.reduce((acc, g) => acc + g.invoice_count, 0)
                    )}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Total USD
                  </span>
                  <span className="text-lg font-extrabold text-[#D97706] tabular-nums">
                    {fmtUSD(
                      confirmState.targets.reduce((acc, g) => acc + g.total_usd, 0),
                      true
                    )}
                  </span>
                </div>
              </div>

              <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                {confirmState.targets.slice(0, 15).map((g) => (
                  <div key={g.eid_hid} className="px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-bold text-[#0F172A]">{g.eid_hid}</span>{' '}
                      <span className="text-slate-600 truncate">→ {g.to_email}</span>
                      {g.cc_email && (
                        <p className="text-[10px] text-slate-400 truncate">CC: {g.cc_email}</p>
                      )}
                    </div>
                    <span className="text-[11px] font-semibold text-slate-600 shrink-0 tabular-nums">
                      {g.invoice_count} inv
                    </span>
                  </div>
                ))}
                {confirmState.targets.length > 15 && (
                  <div className="px-3 py-2 text-center text-[11px] text-slate-400">
                    + {confirmState.targets.length - 15} more recipient(s)
                  </div>
                )}
              </div>

              {preview?.outlook && !preview.outlook.available && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-[11px]">
                  <strong>Warning:</strong> Classic Desktop Outlook COM is not detected on this PC,
                  so this send request will fail until Classic Outlook is installed/registered.
                </div>
              )}
            </div>

            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmState(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  confirmState.mode === 'single'
                    ? executeSendSingle(confirmState.group)
                    : executeSendBatch()
                }
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#D97706] hover:bg-amber-700 disabled:opacity-50 rounded-lg"
              >
                <Send className="w-3.5 h-3.5" />
                Confirm &amp; Send {confirmState.targets.length} Email(s) Now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
