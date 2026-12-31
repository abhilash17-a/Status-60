const API_BASE = '/api';

function buildFilterParams({ fileId, fxRate, filters }) {
  const params = new URLSearchParams();
  if (fileId) params.set('file_id', fileId);
  if (fxRate && Number(fxRate) > 0) params.set('fx_rate', String(fxRate));
  if (filters) {
    (filters.aging_buckets || []).forEach((v) => params.append('aging_bucket', v));
    (filters.cost_centers || []).forEach((v) => params.append('cost_center', v));
    (filters.categories || []).forEach((v) => params.append('category', v));
    (filters.types || []).forEach((v) => params.append('type_of', v));
  }
  return params.toString();
}

async function parseError(res) {
  try {
    const data = await res.json();
    const message = data.detail || data.message || `Request failed (${res.status})`;
    const err = new Error(message);
    err.status = res.status;
    return err;
  } catch {
    const err = new Error(`Request failed (${res.status})`);
    err.status = res.status;
    return err;
  }
}

export async function apiGetState(activeFileId) {
  const q = activeFileId ? `?active_file_id=${encodeURIComponent(activeFileId)}` : '';
  const res = await fetch(`${API_BASE}/state${q}`);
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiUpdateFxRate(fxRate) {
  const res = await fetch(`${API_BASE}/settings/fx-rate`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fx_rate: Number(fxRate) }),
  });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiInspectExcel(file, kind = 'invoice') {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('kind', kind);
  const res = await fetch(`${API_BASE}/files/inspect`, { method: 'POST', body: fd });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiUploadInvoiceFile({ file, label, isRecent, sheetName, replaceFileId }) {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('label', label);
  fd.append('is_recent', isRecent ? 'true' : 'false');
  if (sheetName) fd.append('sheet_name', sheetName);
  if (replaceFileId) fd.append('replace_file_id', replaceFileId);

  const res = await fetch(`${API_BASE}/files/upload`, { method: 'POST', body: fd });
  const data = await res.json().catch(() => ({}));
  if (res.status === 409 && data.code === 'QUEUE_FULL') {
    return { queueFull: true, message: data.message, files: data.files || [] };
  }
  if (!res.ok) {
    const err = new Error(data.detail || data.message || `Upload failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return { queueFull: false, ...data };
}

export async function apiMarkRecent(fileId) {
  const res = await fetch(`${API_BASE}/files/${encodeURIComponent(fileId)}/recent`, { method: 'PUT' });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiRenameFile(fileId, label) {
  const res = await fetch(`${API_BASE}/files/${encodeURIComponent(fileId)}/label`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ label }),
  });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiDeleteFile(fileId) {
  const res = await fetch(`${API_BASE}/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiUploadEmailMapping(file, sheetName = '') {
  const fd = new FormData();
  fd.append('file', file);
  if (sheetName) fd.append('sheet_name', sheetName);
  const res = await fetch(`${API_BASE}/email-mapping/upload`, { method: 'POST', body: fd });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiClearEmailMapping() {
  const res = await fetch(`${API_BASE}/email-mapping`, { method: 'DELETE' });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiGetSummary(opts) {
  const res = await fetch(`${API_BASE}/analytics/summary?${buildFilterParams(opts)}`);
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiGetHeatmaps(opts) {
  const res = await fetch(`${API_BASE}/analytics/heatmaps?${buildFilterParams(opts)}`);
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiGetTopVendors(opts) {
  const res = await fetch(`${API_BASE}/analytics/top-vendors?${buildFilterParams(opts)}`);
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiGetVendorRequester(opts) {
  const res = await fetch(`${API_BASE}/analytics/vendor-requester?${buildFilterParams(opts)}`);
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiCompareFiles(fileA, fileB, fxRate) {
  const params = new URLSearchParams({ file_a: fileA, file_b: fileB });
  if (fxRate) params.set('fx_rate', String(fxRate));
  const res = await fetch(`${API_BASE}/analytics/compare?${params.toString()}`);
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiCompareMulti(fileIds = [], fxRate) {
  const params = new URLSearchParams();
  (fileIds || []).forEach((id) => params.append('file_ids', id));
  if (fxRate && Number(fxRate) > 0) params.set('fx_rate', String(fxRate));
  const res = await fetch(`${API_BASE}/analytics/compare-multi?${params.toString()}`);
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiGetTrend(fxRate) {
  const q = fxRate ? `?fx_rate=${encodeURIComponent(fxRate)}` : '';
  const res = await fetch(`${API_BASE}/analytics/trend${q}`);
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiGetEmailPreview(fxRate, includeCc = true) {
  const params = new URLSearchParams();
  if (fxRate) params.set('fx_rate', String(fxRate));
  params.set('include_cc', includeCc ? 'true' : 'false');
  const res = await fetch(`${API_BASE}/email-bot/preview?${params.toString()}`);
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiSaveEmailTemplate(subject, body) {
  const res = await fetch(`${API_BASE}/email-bot/template`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subject, body }),
  });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiSendOutlookEmail(payload) {
  const res = await fetch(`${API_BASE}/email-bot/send-outlook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      send_directly: payload.send_directly ?? true,
      include_manager_cc: payload.include_manager_cc ?? true,
    }),
  });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiSendOutlookBatch(
  eidHids,
  fxRate,
  sendDirectly = true,
  includeManagerCc = true
) {
  const res = await fetch(`${API_BASE}/email-bot/send-outlook-batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      eid_hids: eidHids,
      fx_rate: Number(fxRate),
      send_directly: sendDirectly,
      include_manager_cc: includeManagerCc,
    }),
  });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiGetEmailLogs() {
  const res = await fetch(`${API_BASE}/email-bot/logs`);
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function apiExportReport(payload) {
  const res = await fetch(`${API_BASE}/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw await parseError(res);
  const blob = await res.blob();
  const cd = res.headers.get('Content-Disposition') || '';
  const match = cd.match(/filename="?([^";]+)"?/i);
  const filename = match ? match[1].trim() : `STATUS60_Export.${payload.format}`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
