import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileText,
  Loader2,
  Mail,
  Save,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  apiClearEmailMapping,
  apiGetEmailPreview,
  apiSaveEmailTemplate,
  apiSendOutlookBatch,
  apiSendOutlookEmail,
} from '../utils/api';
import { useDisplay } from '../context/DisplayContext';
import { fmtDate, fmtNum } from '../utils/format';

const DEFAULT_STATUS60_SUBJECT =
  'Action Required: Status 60 - {COUNT} Pending Aged Invoice(s) - {EID}';
const DEFAULT_STATUS60_BODY =
  'Hello {REQUESTOR} ({EID}),\n\n' +
  'The following {COUNT} invoice(s) are currently pending action in STATUS 60. ' +
  'Please review and provide status/resolution at the earliest:\n\n' +
  '{TABLE}\n\n' +
  'Thanks & Regards,\n' +
  'Vargheese Kumar C.';

function csvCell(val) {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export default function OutlookBotTab({
  fxRate,
  emailMapping,
  initialTemplate,
  onUploadEmailMapping,
  onRefreshState,
}) {
  const { formatMoney, unitLabel } = useDisplay();
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [includeCc, setIncludeCc] = useState(true);
  const [subjectTpl, setSubjectTpl] = useState(
    initialTemplate?.subject || DEFAULT_STATUS60_SUBJECT
  );
  const [bodyTpl, setBodyTpl] = useState(initialTemplate?.body || DEFAULT_STATUS60_BODY);
  const [savedTemplate, setSavedTemplate] = useState({
    subject: initialTemplate?.subject || DEFAULT_STATUS60_SUBJECT,
    body: initialTemplate?.body || DEFAULT_STATUS60_BODY,
  });
  const [savingTpl, setSavingTpl] = useState(false);
  const [tplSavedMsg, setTplSavedMsg] = useState('');
  const [templateChoice, setTemplateChoice] = useState('default'); // 'default' | 'custom'
  const [search, setSearch] = useState('');
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [previewTab, setPreviewTab] = useState('html'); // 'html' | 'text'
  const [selectedIds, setSelectedIds] = useState([]);
  const [actionMsg, setActionMsg] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const [confirmDeleteMap, setConfirmDeleteMap] = useState(false);
  const [deletingMap, setDeletingMap] = useState(false);
  const [busy, setBusy] = useState(false);
  const [viewMode, setViewMode] = useState('bot'); // 'bot' | 'report'
  const [lastSentReport, setLastSentReport] = useState(null);
  const subjectInputRef = useRef(null);
  const hydratedTpl = useRef(false);

  const loadPreview = async (ccFlag = includeCc) => {
    setLoading(true);
    try {
      const res = await apiGetEmailPreview(fxRate, ccFlag);
      setPreview(res);
      const validIds = new Set(
        (res?.groups || []).filter((g) => !g.is_missing_email).map((g) => g.eid_hid)
      );
      setSelectedIds((prev) => prev.filter((id) => validIds.has(id)));
    } catch (err) {
      setActionMsg({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPreview(includeCc);
  }, [fxRate, includeCc, emailMapping?.contact_count, emailMapping?.updated_at]);

  useEffect(() => {
    if (hydratedTpl.current) return;
    if (initialTemplate?.subject || initialTemplate?.body) {
      const nextSubj = initialTemplate?.subject || DEFAULT_STATUS60_SUBJECT;
      const nextBody = initialTemplate?.body || DEFAULT_STATUS60_BODY;
      setSubjectTpl(nextSubj);
      setBodyTpl(nextBody);
      setSavedTemplate({ subject: nextSubj, body: nextBody });
      const isDefault =
        nextSubj === DEFAULT_STATUS60_SUBJECT && nextBody === DEFAULT_STATUS60_BODY;
      setTemplateChoice(isDefault ? 'default' : 'custom');
      hydratedTpl.current = true;
    }
  }, [initialTemplate]);

  const handleSaveTemplate = async (subj = subjectTpl, body = bodyTpl) => {
    setSavingTpl(true);
    setTplSavedMsg('');
    try {
      await apiSaveEmailTemplate(subj, body);
      setSavedTemplate({ subject: subj, body });
      setTplSavedMsg('Template saved & previews refreshed');
      await loadPreview(includeCc);
      onRefreshState?.();
      setTimeout(() => setTplSavedMsg(''), 3000);
    } catch (err) {
      setActionMsg({ type: 'error', text: err.message });
    } finally {
      setSavingTpl(false);
    }
  };

  const handleUseDefaultTemplate = async () => {
    setTemplateChoice('default');
    setSubjectTpl(DEFAULT_STATUS60_SUBJECT);
    setBodyTpl(DEFAULT_STATUS60_BODY);
    await handleSaveTemplate(DEFAULT_STATUS60_SUBJECT, DEFAULT_STATUS60_BODY);
  };

  const handleCustomizeTemplate = () => {
    setTemplateChoice('custom');
    setTimeout(() => {
      subjectInputRef.current?.focus();
    }, 30);
  };

  const handleConfirmDeleteEmailMapping = async () => {
    setDeletingMap(true);
    setActionMsg(null);
    try {
      const res = await apiClearEmailMapping();
      setConfirmDeleteMap(false);
      setSelectedIds([]);
      setSelectedGroup(null);
      setConfirmState(null);
      setActionMsg({
        type: 'success',
        text:
          res?.message ||
          'Email mapping sheet deleted. Missing-email alerts have been updated.',
      });
      await onRefreshState?.();
      await loadPreview(includeCc);
    } catch (err) {
      setActionMsg({
        type: 'error',
        text: err.message || 'Failed to delete email mapping sheet.',
      });
    } finally {
      setDeletingMap(false);
    }
  };

  const filteredGroups = useMemo(() => {
    const groups = preview?.groups || [];
    if (!search.trim()) return groups;
    const q = search.toLowerCase();
    return groups.filter(
      (g) =>
        (g.eid_hid || '').toLowerCase().includes(q) ||
        (g.requestor || '').toLowerCase().includes(q) ||
        (g.to_email || '').toLowerCase().includes(q) ||
        (g.cc_email || '').toLowerCase().includes(q)
    );
  }, [preview, search]);

  const ccAvailableCount = useMemo(
    () =>
      (preview?.groups || []).filter(
        (g) => !g.is_missing_email && Boolean(g.manager_email_id || g.cc_email)
      ).length,
    [preview]
  );

  const toggleSelect = (eid) => {
    setSelectedIds((prev) =>
      prev.includes(eid) ? prev.filter((x) => x !== eid) : [...prev, eid]
    );
  };

  const buildReportSnapshot = (rows, ccIncluded) => {
    const normalized = rows.map((r) => ({
      eid_hid: r.eid_hid || '',
      requestor: r.requestor || r.eid_hid || '',
      to_email: r.to_email || '',
      cc_email: ccIncluded ? r.cc_email || '' : '',
      invoice_count: Number(r.invoice_count || 0),
      total_usd: Number(r.total_usd || 0),
      status: r.status || 'sent',
      message: r.message || '',
      sent_at: r.sent_at || new Date().toISOString(),
    }));
    const sentRows = normalized.filter((r) => r.status === 'sent' || r.status === 'displayed');
    const failedRows = normalized.filter((r) => r.status !== 'sent' && r.status !== 'displayed');
    return {
      sentAt: new Date().toISOString(),
      includeManagerCc: ccIncluded,
      totalSent: sentRows.length,
      totalFailed: failedRows.length,
      totalInvoices: sentRows.reduce((acc, r) => acc + r.invoice_count, 0),
      totalUsd: sentRows.reduce((acc, r) => acc + r.total_usd, 0),
      rows: normalized,
    };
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
        include_manager_cc: includeCc,
      });
      const reportRows =
        Array.isArray(res?.sent_report) && res.sent_report.length > 0
          ? res.sent_report
          : [
              {
                eid_hid: group.eid_hid,
                requestor: group.requestor,
                to_email: group.to_email,
                cc_email: includeCc ? group.cc_email || '' : '',
                invoice_count: group.invoice_count,
                total_usd: group.total_usd,
                status: res?.status || 'sent',
                message: res?.message || 'Sent via Desktop Outlook',
                sent_at: new Date().toISOString(),
              },
            ];
      setLastSentReport(buildReportSnapshot(reportRows, includeCc));
      setSelectedGroup(null);
      setViewMode('report');
      setActionMsg({ type: 'success', text: `${group.eid_hid}: ${res.message}` });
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
      const targetSnapshot = (preview?.groups || []).filter((g) =>
        selectedIds.includes(g.eid_hid)
      );
      const res = await apiSendOutlookBatch(selectedIds, fxRate, true, includeCc);
      const reportRows =
        Array.isArray(res?.sent_report) && res.sent_report.length > 0
          ? res.sent_report
          : targetSnapshot.map((g) => {
              const err = (res.errors || []).find((e) => e.eid_hid === g.eid_hid);
              return {
                eid_hid: g.eid_hid,
                requestor: g.requestor,
                to_email: g.to_email,
                cc_email: includeCc ? g.cc_email || '' : '',
                invoice_count: g.invoice_count,
                total_usd: g.total_usd,
                status: err ? 'failed' : 'sent',
                message: err ? err.error : 'Sent via Desktop Outlook',
                sent_at: new Date().toISOString(),
              };
            });
      setLastSentReport(buildReportSnapshot(reportRows, includeCc));
      if (res.sent > 0) setSelectedIds([]);
      setViewMode('report');
      setActionMsg({
        type: res.errors?.length ? 'warning' : 'success',
        text: `Sent ${res.sent} email(s) via Desktop Outlook (${
          includeCc ? 'Manager CC Included' : 'Manager CC Excluded'
        }).`,
      });
    } catch (err) {
      setActionMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleExportSentReportCsv = () => {
    if (!lastSentReport) return;
    const headers = [
      'EID/HID',
      'Requestor Name',
      'To',
      'CC',
      'Invoices',
      `Total (${unitLabel})`,
      'Status',
      'Details',
      'Sent Time',
    ];
    const lines = [
      headers.map(csvCell).join(','),
      ...lastSentReport.rows.map((r) =>
        [
          r.eid_hid,
          r.requestor,
          r.to_email,
          r.cc_email,
          r.invoice_count,
          formatMoney(r.total_usd),
          r.status,
          r.message,
          fmtDate(r.sent_at),
        ]
          .map(csvCell)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Status60_Sent_Emails_Report_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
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

  const hasEmailMapping = (emailMapping?.contact_count || 0) > 0;
  const hasUnsavedTemplate =
    subjectTpl !== savedTemplate.subject || bodyTpl !== savedTemplate.body;

  // Dedicated Post-Send "Sent Emails Report" Page
  if (viewMode === 'report' && lastSentReport) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#10A857]/15 text-[#0B3D24] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5 text-[#10A857]" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#111827]">Sent Emails Report</h2>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Dispatch completed at {fmtDate(lastSentReport.sentAt)} · Manager CC:{' '}
                <strong className="text-[#0B3D24]">
                  {lastSentReport.includeManagerCc ? 'Included' : 'Excluded'}
                </strong>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportSentReportCsv}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#CFDCD4] bg-white hover:bg-[#F2F6F3] text-xs font-semibold text-[#0B3D24] transition-colors"
            >
              <Download className="w-3.5 h-3.5" /> Export Report (.csv)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('bot')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0B3D24] hover:bg-[#082E1B] text-white text-xs font-semibold shadow-sm transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Email Bot
            </button>
          </div>
        </div>

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
          <div className="bg-[#0B3D24] text-white rounded-2xl p-4 shadow-sm">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#B8D4C4]">
              Emails Sent
            </p>
            <p className="text-2xl font-bold mt-1.5 tabular-nums">
              {fmtNum(lastSentReport.totalSent)}
            </p>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/75 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280]">
              Failed / Skipped
            </p>
            <p
              className={`text-2xl font-bold mt-1.5 tabular-nums ${
                lastSentReport.totalFailed > 0 ? 'text-[#DC2626]' : 'text-[#111827]'
              }`}
            >
              {fmtNum(lastSentReport.totalFailed)}
            </p>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/75 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280]">
              Invoices Covered
            </p>
            <p className="text-2xl font-bold text-[#111827] mt-1.5 tabular-nums">
              {fmtNum(lastSentReport.totalInvoices)}
            </p>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/75 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280]">
              Total ({unitLabel})
            </p>
            <p className="text-xl font-bold text-[#111827] mt-1.5 tabular-nums">
              {formatMoney(lastSentReport.totalUsd)}
            </p>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/75 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280]">
              Manager CC
            </p>
            <p className="mt-2">
              <span
                className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                  lastSentReport.includeManagerCc
                    ? 'bg-[#10A857]/15 text-[#0B3D24]'
                    : 'bg-slate-100 text-[#6B7280]'
                }`}
              >
                {lastSentReport.includeManagerCc ? 'Included' : 'Excluded'}
              </span>
            </p>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/75 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280]">
              Sent Time
            </p>
            <p className="text-xs font-semibold text-[#111827] mt-2 leading-snug">
              {fmtDate(lastSentReport.sentAt)}
            </p>
          </div>
        </div>

        {/* Sent Report Table */}
        <div className="bg-white rounded-2xl border border-slate-200/75 shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200/75 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#111827]">
              Dispatched Requestors ({lastSentReport.rows.length})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#0B3D24] text-white text-[10.5px] uppercase tracking-wider">
                  <th className="px-4 py-3 text-left font-semibold">EID/HID</th>
                  <th className="px-4 py-3 text-left font-semibold min-w-[200px]">
                    Requestor Name
                  </th>
                  <th className="px-4 py-3 text-left font-semibold">To</th>
                  <th className="px-4 py-3 text-left font-semibold">CC</th>
                  <th className="px-4 py-3 text-right font-semibold">Invoices</th>
                  <th className="px-4 py-3 text-right font-semibold">Total ({unitLabel})</th>
                  <th className="px-4 py-3 text-center font-semibold">Status</th>
                  <th className="px-4 py-3 text-left font-semibold min-w-[200px]">Details</th>
                </tr>
              </thead>
              <tbody>
                {lastSentReport.rows.map((r, idx) => {
                  const ok = r.status === 'sent' || r.status === 'displayed';
                  return (
                    <tr
                      key={`${r.eid_hid}-${idx}`}
                      className="border-b border-slate-100 hover:bg-[#F7FAF8]"
                    >
                      <td className="px-4 py-2.5 font-bold text-[#0B3D24] whitespace-nowrap">
                        {r.eid_hid}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-[#111827] whitespace-normal break-words">
                        {r.requestor}
                      </td>
                      <td className="px-4 py-2.5 text-[#374151] whitespace-normal break-all">
                        {r.to_email || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-[#6B7280] whitespace-normal break-all">
                        {r.cc_email || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-[#374151] tabular-nums">
                        {fmtNum(r.invoice_count)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold text-[#111827] tabular-nums whitespace-nowrap">
                        {formatMoney(r.total_usd)}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-[10.5px] font-bold capitalize ${
                            ok
                              ? 'bg-[#10A857]/15 text-[#0B3D24]'
                              : 'bg-red-100 text-[#DC2626]'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-[#6B7280] whitespace-normal break-words">
                        {r.message || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#111827]">Outlook Email Bot</h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Reads from the <strong className="text-[#374151]">Recent file</strong>, groups invoices by EID/HID with a 10-column USD table, and directly sends emails via <strong className="text-[#374151]">Desktop Outlook</strong> with optional manager CC.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {lastSentReport && (
            <button
              type="button"
              onClick={() => setViewMode('report')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#CFDCD4] bg-white hover:bg-[#F2F6F3] text-[#0B3D24] text-xs font-semibold transition-colors"
            >
              <FileText className="w-3.5 h-3.5" />
              View Last Sent Report
            </button>
          )}
          {hasEmailMapping && (
            <button
              type="button"
              disabled={deletingMap}
              onClick={() => setConfirmDeleteMap((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-red-200 bg-white hover:bg-red-50 text-[#DC2626] text-xs font-semibold transition-colors disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Email Sheet
            </button>
          )}
          <button
            type="button"
            onClick={onUploadEmailMapping}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0B3D24] hover:bg-[#082E1B] text-white text-xs font-semibold shadow-sm transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            {hasEmailMapping
              ? `Update Email Mapping (${emailMapping.contact_count})`
              : 'Upload Email Mapping Sheet'}
          </button>
        </div>
      </div>

      {/* Inline Delete Email Sheet Confirmation Panel */}
      {confirmDeleteMap && hasEmailMapping && (
        <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex flex-wrap items-center justify-between gap-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-red-100 text-[#DC2626] flex items-center justify-center shrink-0">
              <Trash2 className="w-4 h-4" />
            </div>
            <div className="text-xs">
              <p className="font-bold text-red-900">
                Delete uploaded email mapping sheet?
              </p>
              <p className="text-red-700 mt-0.5">
                This will remove all <strong>{fmtNum(emailMapping.contact_count)}</strong> mapped contact(s)
                {emailMapping?.filename ? (
                  <>
                    {' '}from <strong>{emailMapping.filename}</strong>
                  </>
                ) : null}
                . All EID/HID rows will be flagged as missing email until you upload a new sheet.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={deletingMap}
              onClick={() => setConfirmDeleteMap(false)}
              className="px-3.5 py-1.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#374151] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deletingMap}
              onClick={handleConfirmDeleteEmailMapping}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#DC2626] hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50 transition-colors"
            >
              {deletingMap ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              Confirm Delete
            </button>
          </div>
        </div>
      )}

      {/* Status Alert Banner */}
      {actionMsg && (
        <div
          className={`flex items-center justify-between px-4 py-3 rounded-2xl border text-xs font-medium ${
            actionMsg.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : actionMsg.type === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-800'
              : 'bg-[#E7EFEA] border-[#BDD0C5] text-[#0B3D24]'
          }`}
        >
          <span className="flex items-center gap-2">
            {actionMsg.type === 'success' && (
              <CheckCircle2 className="w-4 h-4 text-[#10A857] shrink-0" />
            )}
            {actionMsg.type === 'error' && (
              <AlertCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
            )}
            {actionMsg.type === 'warning' && (
              <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
            )}
            {actionMsg.text}
          </span>
          <button
            type="button"
            onClick={() => setActionMsg(null)}
            className="opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Desktop Outlook Availability Notice */}
      {preview?.outlook && !preview.outlook.available && (
        <div className="flex items-start gap-3 px-4 py-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Desktop Outlook Is Not Available on This Computer</p>
            <p className="mt-0.5 text-amber-800">
              Please open Status 60 on a Windows computer with Classic Microsoft Outlook installed to send emails directly.
            </p>
          </div>
        </div>
      )}

      {/* Prominent Red Missing Email Alert */}
      {preview?.missing_count > 0 && (
        <div className="rounded-2xl bg-red-50 border-2 border-red-300 p-4 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-red-900">
                Missing Email Alert — {preview.missing_count} EID/HID(s) Not Found in Email Mapping
              </h3>
              <p className="text-xs text-red-700 mt-0.5">
                These requestors exist in the Recent invoice file but have no matching email address in your uploaded Email Mapping Sheet. Please add them and re-upload:
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-0.5">
            {preview.missing_eids.map((m) => (
              <span
                key={m.eid_hid}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-red-200 text-xs font-bold text-red-800 shadow-[0_1px_2px_rgba(220,38,38,0.06)]"
              >
                {m.eid_hid}
                <span className="font-normal text-red-600">
                  ({m.invoice_count} inv · {formatMoney(m.total_usd)})
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Editable Message Template with Default vs Custom Prompt */}
      <div className="bg-white rounded-2xl border border-slate-200/75 p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#F6F8F7] border border-[#E2E9E4]">
          <div className="flex items-center gap-2.5 text-xs">
            <Mail className="w-4 h-4 text-[#0B3D24] shrink-0" />
            <span className="font-semibold text-[#111827]">
              Use the default Status 60 email template, or enter your own custom message?
            </span>
          </div>
          <div className="inline-flex rounded-full border border-[#DDE4DF] bg-white p-1 text-xs font-semibold shrink-0">
            <button
              type="button"
              onClick={handleUseDefaultTemplate}
              className={`px-3.5 py-1 rounded-full transition-all ${
                templateChoice === 'default'
                  ? 'bg-[#0B3D24] text-white shadow-sm'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              Use Default Template
            </button>
            <button
              type="button"
              onClick={handleCustomizeTemplate}
              className={`px-3.5 py-1 rounded-full transition-all ${
                templateChoice === 'custom'
                  ? 'bg-[#0B3D24] text-white shadow-sm'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              Customize Message
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#111827]">Email Message Template</h3>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Dynamic placeholders:{' '}
              {['{EID}', '{REQUESTOR}', '{COUNT}', '{TABLE}'].map((ph) => (
                <code
                  key={ph}
                  className="mx-0.5 px-1.5 py-0.5 rounded-md bg-[#E7EFEA] text-[#0B3D24] font-semibold"
                >
                  {ph}
                </code>
              ))}
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            {hasUnsavedTemplate && !tplSavedMsg && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-amber-50 text-[#B45309] border border-amber-200/80">
                <span className="w-1.5 h-1.5 rounded-full bg-[#D97706]" />
                Unsaved changes
              </span>
            )}
            {tplSavedMsg && (
              <span className="text-xs font-semibold text-[#10A857] flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> {tplSavedMsg}
              </span>
            )}
            <button
              type="button"
              onClick={() => handleSaveTemplate()}
              disabled={savingTpl}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#0B3D24] hover:bg-[#082E1B] text-white text-xs font-semibold disabled:opacity-50 transition-colors"
            >
              {savingTpl ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              Save &amp; Refresh Previews
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3">
          <div>
            <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#6B7280] mb-1">
              Email Subject
            </label>
            <input
              ref={subjectInputRef}
              type="text"
              value={subjectTpl}
              onChange={(e) => {
                setSubjectTpl(e.target.value);
                setTemplateChoice('custom');
              }}
              className="w-full px-3.5 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4DF] rounded-xl text-[#111827] focus:bg-white focus:outline-none focus:border-[#10A857] focus:ring-2 focus:ring-[#10A857]/20 transition-all"
              placeholder={DEFAULT_STATUS60_SUBJECT}
            />
          </div>
          <div>
            <label className="block text-[10.5px] font-semibold uppercase tracking-wider text-[#6B7280] mb-1">
              Email Body Template
            </label>
            <textarea
              rows={6}
              value={bodyTpl}
              onChange={(e) => {
                setBodyTpl(e.target.value);
                setTemplateChoice('custom');
              }}
              className="w-full px-3.5 py-2.5 text-xs font-mono bg-[#F6F8F7] border border-[#DDE4DF] rounded-xl text-[#111827] focus:bg-white focus:outline-none focus:border-[#10A857] focus:ring-2 focus:ring-[#10A857]/20 transition-all"
              placeholder="Enter email body with {REQUESTOR}, {EID}, {COUNT}, and {TABLE}..."
            />
          </div>
        </div>
      </div>

      {/* Manager CC Toggle Card */}
      <div className="rounded-2xl bg-gradient-to-r from-[#E7EFEA] to-[#D4E2DA] border border-[#CFDCD4] px-5 py-4 flex flex-wrap items-center justify-between gap-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div>
          <h3 className="text-sm font-bold text-[#0B3D24]">
            Include Manager Email in CC?
          </h3>
          <p className="text-xs text-[#3D5A49] mt-0.5">
            {fmtNum(ccAvailableCount)} matched recipient(s) currently have a mapped manager email address.
            {includeCc
              ? ' Managers will be copied in CC when sending.'
              : ' Emails will be sent to the requestor only (CC excluded).'}
          </p>
        </div>
        <div className="inline-flex rounded-full border border-[#BDD0C5] bg-white/85 p-1 text-xs font-semibold shadow-sm shrink-0">
          <button
            type="button"
            onClick={() => setIncludeCc(true)}
            className={`px-4 py-1.5 rounded-full transition-all ${
              includeCc
                ? 'bg-[#0B3D24] text-white shadow-sm'
                : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            Yes — Include CC
          </button>
          <button
            type="button"
            onClick={() => setIncludeCc(false)}
            className={`px-4 py-1.5 rounded-full transition-all ${
              !includeCc
                ? 'bg-[#0B3D24] text-white shadow-sm'
                : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            No — Exclude CC
          </button>
        </div>
      </div>

      {/* Grouped Requestors Table */}
      <div className="bg-white rounded-2xl border border-slate-200/75 shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/75 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#111827] flex items-center flex-wrap gap-2">
              <span>Grouped Requestors from Recent File</span>
              {preview?.recent_file && (
                <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#10A857]/15 text-[#0B3D24] border border-[#10A857]/30">
                  {preview.recent_file.label}
                </span>
              )}
            </h3>
            <p className="text-xs text-[#6B7280] mt-0.5">
              {preview?.total_groups || 0} requestor group(s) ·{' '}
              <span className="text-[#0B3D24] font-semibold">
                {preview?.ready_groups || 0} matched
              </span>{' '}
              ·{' '}
              <span className={preview?.missing_count > 0 ? 'text-[#DC2626] font-semibold' : ''}>
                {preview?.missing_count || 0} missing email
              </span>{' '}
              · Exchange Rate: 1 USD = {fxRate} INR
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search EID, name, email..."
                className="pl-9 pr-4 py-2 text-xs bg-[#F6F8F7] border border-[#DDE4DF] rounded-full w-56 text-[#111827] placeholder:text-[#9CA3AF] focus:bg-white focus:outline-none focus:border-[#10A857] focus:ring-2 focus:ring-[#10A857]/20 transition-all"
              />
            </div>
            {selectedIds.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={requestSendBatch}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#10A857] hover:bg-[#0D924B] text-white text-xs font-semibold shadow-sm disabled:opacity-50 transition-colors"
              >
                {busy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                Send {selectedIds.length} Email(s)
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#6B7280]">
            <Loader2 className="w-4 h-4 animate-spin text-[#0B3D24]" /> Grouping invoices by EID/HID...
          </div>
        ) : !preview?.recent_file ? (
          <div className="py-12 text-center text-xs text-[#6B7280]">
            No file is currently marked as <strong className="text-[#111827]">Recent (Latest Data)</strong>. Go to{' '}
            <strong className="text-[#111827]">File Queue</strong> to upload or mark a file as Recent.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F6F8F7] border-b border-slate-200/75 text-[10.5px] uppercase tracking-wider text-[#6B7280]">
                  <th className="px-3.5 py-3 w-10">
                    <input
                      type="checkbox"
                      className="accent-[#0B3D24] rounded"
                      checked={
                        filteredGroups.filter((g) => !g.is_missing_email).length > 0 &&
                        filteredGroups
                          .filter((g) => !g.is_missing_email)
                          .every((g) => selectedIds.includes(g.eid_hid))
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedIds(
                            filteredGroups
                              .filter((g) => !g.is_missing_email)
                              .map((g) => g.eid_hid)
                          );
                        } else {
                          setSelectedIds([]);
                        }
                      }}
                    />
                  </th>
                  <th className="px-3.5 py-3 text-left font-semibold min-w-[190px]">
                    EID/HID &amp; Requestor
                  </th>
                  <th className="px-3.5 py-3 text-left font-semibold">To (Email ID)</th>
                  <th className="px-3.5 py-3 text-left font-semibold">
                    CC {includeCc ? '(Manager Email)' : '(Excluded)'}
                  </th>
                  <th className="px-3.5 py-3 text-right font-semibold">Invoices</th>
                  <th className="px-3.5 py-3 text-right font-semibold">Total ({unitLabel})</th>
                  <th className="px-3.5 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredGroups.map((g) => (
                  <tr
                    key={g.eid_hid}
                    className={`border-b border-slate-100 transition-colors ${
                      g.is_missing_email
                        ? 'bg-red-50/40 hover:bg-red-50/70'
                        : 'hover:bg-[#F7FAF8]'
                    }`}
                  >
                    <td className="px-3.5 py-2.5 align-top">
                      <input
                        type="checkbox"
                        className="accent-[#0B3D24] rounded mt-0.5"
                        disabled={g.is_missing_email}
                        checked={selectedIds.includes(g.eid_hid)}
                        onChange={() => toggleSelect(g.eid_hid)}
                      />
                    </td>
                    <td className="px-3.5 py-2.5 align-top">
                      <span className="font-bold text-[#0B3D24]">{g.eid_hid}</span>
                      {g.requestor && g.requestor !== g.eid_hid && (
                        <p className="text-[11px] text-[#374151] whitespace-normal break-words">
                          {g.requestor}
                        </p>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 align-top">
                      {g.is_missing_email ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-[#DC2626] font-bold text-[10px]">
                          <AlertCircle className="w-3 h-3" /> MISSING EMAIL
                        </span>
                      ) : (
                        <span className="text-[#374151] break-all">{g.to_email}</span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 align-top text-[#6B7280] break-all">
                      {includeCc ? (
                        g.cc_email || '—'
                      ) : (
                        <span className="text-[10.5px] italic text-[#9CA3AF]">Excluded</span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 align-top text-right font-semibold text-[#374151] tabular-nums">
                      {fmtNum(g.invoice_count)}
                    </td>
                    <td className="px-3.5 py-2.5 align-top text-right font-bold text-[#111827] tabular-nums whitespace-nowrap">
                      {formatMoney(g.total_usd)}
                    </td>
                    <td className="px-3.5 py-2.5 align-top text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedGroup(g);
                          setPreviewTab('html');
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-[#DDE4DF] bg-white hover:bg-[#F2F6F3] text-[#374151] font-semibold mr-1.5 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#0B3D24]" /> Preview
                      </button>
                      <button
                        type="button"
                        disabled={busy || g.is_missing_email}
                        onClick={() => requestSendSingle(g)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#0B3D24] hover:bg-[#082E1B] text-white font-semibold disabled:opacity-40 transition-colors"
                        title="Send email directly via Desktop Outlook"
                      >
                        <Send className="w-3 h-3" /> Send Email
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
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#061F13]/55 backdrop-blur-sm p-4">
          <div className="w-full max-w-5xl max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-[#CFDCD4] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#0B3D24] text-white shrink-0">
              <div>
                <h3 className="text-base font-bold">
                  Email Preview — {selectedGroup.requestor || selectedGroup.eid_hid} ({selectedGroup.eid_hid}) · {selectedGroup.invoice_count} invoice(s)
                </h3>
                <p className="text-[11px] text-[#B8D4C4] mt-0.5">
                  10-column USD invoice table (sent in exact USD) · Manager CC: {includeCc ? 'Included' : 'Excluded'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedGroup(null)}
                className="text-[#B8D4C4] hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-3 bg-[#F6F8F7] border-b border-slate-200/80 text-xs space-y-1 shrink-0">
              <div className="flex gap-2">
                <span className="font-semibold text-[#6B7280] w-16">To:</span>
                <span className="font-semibold text-[#111827] break-all">
                  {selectedGroup.to_email || (
                    <span className="text-[#DC2626]">
                      MISSING EMAIL — update your Email Mapping Sheet
                    </span>
                  )}
                </span>
              </div>
              <div className="flex gap-2">
                <span className="font-semibold text-[#6B7280] w-16">CC:</span>
                <span className="text-[#374151] break-all">
                  {includeCc ? selectedGroup.cc_email || '—' : 'Excluded (Manager CC is turned off)'}
                </span>
              </div>
              <div className="flex gap-2">
                <span className="font-semibold text-[#6B7280] w-16">Subject:</span>
                <span className="font-semibold text-[#0B3D24]">{selectedGroup.subject}</span>
              </div>
            </div>

            <div className="px-6 py-2.5 border-b border-slate-200/75 flex items-center justify-between bg-white shrink-0">
              <div className="inline-flex rounded-full border border-[#DDE4DF] bg-[#F6F8F7] p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setPreviewTab('html')}
                  className={`px-3.5 py-1 rounded-full transition-colors ${
                    previewTab === 'html' ? 'bg-[#0B3D24] text-white' : 'text-[#6B7280]'
                  }`}
                >
                  Formatted Email
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('text')}
                  className={`px-3.5 py-1 rounded-full transition-colors ${
                    previewTab === 'text' ? 'bg-[#0B3D24] text-white' : 'text-[#6B7280]'
                  }`}
                >
                  Plain Text
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleCopyText(
                    selectedGroup.body_text,
                    `Plain text for ${selectedGroup.requestor || selectedGroup.eid_hid}`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B3D24] hover:bg-[#E7EFEA] rounded-full transition-colors"
              >
                <Copy className="w-3.5 h-3.5" /> Copy Text
              </button>
            </div>

            <div className="p-6 overflow-auto flex-1 bg-white">
              {previewTab === 'html' ? (
                <div dangerouslySetInnerHTML={{ __html: selectedGroup.body_html }} />
              ) : (
                <pre className="text-xs font-mono whitespace-pre-wrap text-[#111827] bg-[#F6F8F7] p-4 rounded-2xl border border-[#E2E9E4]">
                  {selectedGroup.body_text}
                </pre>
              )}
            </div>

            <div className="px-6 py-3.5 bg-[#F6F8F7] border-t border-slate-200/80 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSelectedGroup(null)}
                className="px-4 py-2 text-xs font-semibold text-[#374151] hover:bg-slate-200/70 rounded-full transition-colors"
              >
                Close
              </button>
              <button
                type="button"
                disabled={busy || selectedGroup.is_missing_email}
                onClick={() => requestSendSingle(selectedGroup)}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#10A857] hover:bg-[#0D924B] disabled:opacity-40 rounded-full shadow-sm transition-colors"
              >
                <Send className="w-3.5 h-3.5" /> Send Email via Desktop Outlook
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Direct Send Confirmation Modal */}
      {confirmState && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-[#061F13]/55 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-[#CFDCD4] overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#0B3D24] text-white">
              <div className="flex items-center gap-2.5">
                <Send className="w-5 h-5 text-[#4ADE80]" />
                <h3 className="text-base font-bold">
                  Confirm Direct Send via Desktop Outlook
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmState(null)}
                className="text-[#B8D4C4] hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs text-[#374151]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex-1 min-w-[200px]">
                  You are about to{' '}
                  <strong className="text-[#111827]">
                    send {confirmState.targets.length} email(s) directly
                  </strong>{' '}
                  through Desktop Outlook.
                </p>
                <span
                  className={`inline-flex items-center px-3 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                    includeCc
                      ? 'bg-[#10A857]/15 text-[#0B3D24] border border-[#10A857]/30'
                      : 'bg-slate-100 text-[#6B7280] border border-slate-200'
                  }`}
                >
                  Manager CC: {includeCc ? 'Included' : 'Excluded'}
                </span>
              </div>

              <div className="rounded-2xl bg-gradient-to-b from-[#E7EFEA] to-[#D4E2DA] border border-[#CFDCD4] p-4 grid grid-cols-3 gap-3 text-center">
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#3D5A49] block">
                    Recipients
                  </span>
                  <span className="text-lg font-bold text-[#0B3D24] tabular-nums">
                    {fmtNum(confirmState.targets.length)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#3D5A49] block">
                    Invoices
                  </span>
                  <span className="text-lg font-bold text-[#0B3D24] tabular-nums">
                    {fmtNum(
                      confirmState.targets.reduce((acc, g) => acc + g.invoice_count, 0)
                    )}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#3D5A49] block">
                    Total ({unitLabel})
                  </span>
                  <span className="text-lg font-bold text-[#0B3D24] tabular-nums">
                    {formatMoney(
                      confirmState.targets.reduce((acc, g) => acc + g.total_usd, 0)
                    )}
                  </span>
                </div>
              </div>

              <div className="max-h-40 overflow-y-auto border border-[#E2E9E4] rounded-xl divide-y divide-slate-100">
                {confirmState.targets.slice(0, 20).map((g) => (
                  <div
                    key={g.eid_hid}
                    className="px-3.5 py-2 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-[#0B3D24]">{g.eid_hid}</span>
                      {g.requestor && g.requestor !== g.eid_hid && (
                        <span className="text-[#111827] font-medium"> · {g.requestor}</span>
                      )}
                      <p className="text-[#374151] break-all">To: {g.to_email}</p>
                      {includeCc && g.cc_email && (
                        <p className="text-[10.5px] text-[#6B7280] break-all">CC: {g.cc_email}</p>
                      )}
                    </div>
                    <span className="text-[11px] font-semibold text-[#6B7280] shrink-0 tabular-nums">
                      {g.invoice_count} inv
                    </span>
                  </div>
                ))}
                {confirmState.targets.length > 20 && (
                  <div className="px-3 py-2 text-center text-[11px] text-[#6B7280]">
                    + {confirmState.targets.length - 20} more recipient(s)
                  </div>
                )}
              </div>

              {preview?.outlook && !preview.outlook.available && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-[11px]">
                  <strong>Warning:</strong> Desktop Outlook is not available on this computer, so this send request will fail until Classic Microsoft Outlook is installed and signed in.
                </div>
              )}
            </div>

            <div className="px-6 py-3.5 bg-[#F6F8F7] border-t border-slate-200/80 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmState(null)}
                className="px-4 py-2 text-xs font-semibold text-[#374151] hover:bg-slate-200/70 rounded-full transition-colors"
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
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#10A857] hover:bg-[#0D924B] disabled:opacity-50 rounded-full shadow-sm transition-colors"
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
