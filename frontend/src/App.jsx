import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  FolderKanban,
  Grid3X3,
  LayoutDashboard,
  Mail,
  RotateCcw,
  RefreshCw,
  Upload,
  Users,
} from 'lucide-react';
import {
  apiGetHeatmaps,
  apiGetState,
  apiGetSummary,
  apiGetTopVendors,
  apiGetVendorRequester,
  apiUpdateFxRate,
} from './utils/api';
import { fmtNum } from './utils/format';
import MultiSelectFilter from './components/MultiSelectFilter';
import UploadModal from './components/UploadModal';
import ExportModal from './components/ExportModal';
import EmptyOnboarding from './components/EmptyOnboarding';
import SummaryTab from './tabs/SummaryTab';
import HeatmapsTab from './tabs/HeatmapsTab';
import TopVendorsTab from './tabs/TopVendorsTab';
import VendorRequesterTab from './tabs/VendorRequesterTab';
import FileQueueTab from './tabs/FileQueueTab';
import OutlookBotTab from './tabs/OutlookBotTab';

const NAV_TABS = [
  { id: 'summary', label: 'Summary View', icon: LayoutDashboard },
  { id: 'heatmaps', label: 'Pivot / Aging Heatmaps', icon: Grid3X3 },
  { id: 'top-vendors', label: 'Top 25 Vendors', icon: BarChart3 },
  { id: 'vendor-requester', label: 'Vendor & Requester', icon: Users },
  { id: 'file-queue', label: 'File Queue (Max 6)', icon: FolderKanban },
  { id: 'outlook-bot', label: 'Outlook Email Bot', icon: Mail },
];

const EMPTY_FILTERS = {
  aging_buckets: [],
  cost_centers: [],
  categories: [],
  types: [],
};

export default function App() {
  const [appState, setAppState] = useState(null);
  const [activeFileId, setActiveFileId] = useState(null);
  const [activeTab, setActiveTab] = useState('summary');
  const [fxInput, setFxInput] = useState('94.46');
  const [fxRate, setFxRate] = useState(94.46);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [tabData, setTabData] = useState({});
  const [loadingTab, setLoadingTab] = useState(false);
  const [uploadModal, setUploadModal] = useState({ open: false, mode: 'invoice' });
  const [exportOpen, setExportOpen] = useState(false);
  const [globalError, setGlobalError] = useState('');

  const refreshState = useCallback(async (preferredFileId = null) => {
    try {
      const targetId = preferredFileId !== null ? preferredFileId : activeFileId;
      const st = await apiGetState(targetId || undefined);
      setAppState(st);
      setFxRate(st.fx_rate);
      setFxInput(String(st.fx_rate));
      setActiveFileId(st.active_file?.id || null);
      setGlobalError('');
    } catch (err) {
      setGlobalError(err.message || 'Could not reach backend API.');
    }
  }, [activeFileId]);

  useEffect(() => {
    refreshState();
  }, []);

  // Load active analytics tab reactively whenever file, FX rate, filters, or tab change
  useEffect(() => {
    if (!appState?.active_file) return;
    if (activeTab === 'file-queue' || activeTab === 'outlook-bot') return;

    let cancelled = false;
    async function fetchTab() {
      setLoadingTab(true);
      const opts = { fileId: activeFileId || appState.active_file.id, fxRate, filters };
      try {
        let result = null;
        if (activeTab === 'summary') result = await apiGetSummary(opts);
        else if (activeTab === 'heatmaps') result = await apiGetHeatmaps(opts);
        else if (activeTab === 'top-vendors') result = await apiGetTopVendors(opts);
        else if (activeTab === 'vendor-requester') result = await apiGetVendorRequester(opts);
        if (!cancelled && result) {
          setTabData((prev) => ({ ...prev, [activeTab]: result }));
        }
      } catch (err) {
        if (!cancelled) setGlobalError(err.message);
      } finally {
        if (!cancelled) setLoadingTab(false);
      }
    }
    fetchTab();
    return () => {
      cancelled = true;
    };
  }, [activeTab, activeFileId, appState?.active_file?.id, fxRate, filters]);

  const handleFxCommit = async () => {
    const parsed = parseFloat(fxInput);
    if (Number.isNaN(parsed) || parsed <= 0) {
      setFxInput(String(fxRate));
      return;
    }
    try {
      const res = await apiUpdateFxRate(parsed);
      setFxRate(res.fx_rate);
      setFxInput(String(res.fx_rate));
    } catch (err) {
      setGlobalError(err.message);
    }
  };

  const handleResetFilters = () => setFilters(EMPTY_FILTERS);

  const hasActiveFilters =
    filters.aging_buckets.length > 0 ||
    filters.cost_centers.length > 0 ||
    filters.categories.length > 0 ||
    filters.types.length > 0;

  const handleUploaded = async ({ kind, data }) => {
    setUploadModal({ open: false, mode: 'invoice' });
    if (kind === 'invoice') {
      const newId = data.file?.id || null;
      setFilters(EMPTY_FILTERS);
      setTabData({});
      await refreshState(newId);
    } else {
      await refreshState();
    }
  };

  const handleSelectActiveFile = async (id) => {
    setActiveFileId(id);
    setFilters(EMPTY_FILTERS);
    setTabData({});
    await refreshState(id);
    setActiveTab('summary');
  };

  const activeFile = appState?.active_file || null;
  const emailCount = appState?.email_mapping?.contact_count || 0;
  const filterOptions = appState?.filter_options || EMPTY_FILTERS;
  const activeTabLabel = NAV_TABS.find((t) => t.id === activeTab)?.label || 'Summary View';
  const showStickyFilters =
    activeFile &&
    ['summary', 'heatmaps', 'top-vendors', 'vendor-requester'].includes(activeTab);

  return (
    <div className="min-h-screen flex bg-[#F1F5F9]">
      {/* Left Navigation Sidebar (Deep Navy #0F172A) */}
      <aside className="w-64 bg-[#0F172A] text-white flex flex-col shrink-0 sticky top-0 h-screen">
        <div className="px-5 py-5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#D97706] flex items-center justify-center font-black text-sm text-white shadow">
              S60
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold tracking-wide leading-tight">STATUS 60</p>
              <p className="text-[10px] text-slate-400 leading-tight truncate">
                Invoice Aging & Bottleneck Tracker
              </p>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-all ${
                  active
                    ? 'bg-[#1E3A5F] text-white shadow-sm border-l-4 border-[#F59E0B]'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white border-l-4 border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-amber-400' : 'text-slate-400'}`} />
                  <span className="truncate">{tab.label}</span>
                </span>
                {tab.id === 'file-queue' && appState?.files?.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-700 text-slate-200 font-bold">
                    {appState.files.length}/6
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Upload Quick Actions */}
        <div className="p-3 border-t border-slate-800 space-y-2">
          <button
            type="button"
            onClick={() => setUploadModal({ open: true, mode: 'invoice' })}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#D97706] hover:bg-amber-600 text-white text-xs font-bold transition-colors"
          >
            <Upload className="w-3.5 h-3.5" /> Upload Invoice Excel
          </button>
          <button
            type="button"
            onClick={() => setUploadModal({ open: true, mode: 'email' })}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors"
          >
            <Mail className="w-3.5 h-3.5 text-amber-400" />
            {emailCount > 0 ? `Email Map (${emailCount})` : 'Upload Email Map'}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Global Sticky Header */}
        <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-sm">
          <div className="px-6 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-base font-extrabold text-[#0F172A] truncate">
                STATUS 60 | Invoice Aging &amp; Bottleneck Tracker
              </h1>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 mt-0.5">
                <span className="inline-flex items-center gap-1">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#1E3A5F]" />
                  {activeFile ? (
                    <>
                      <strong className="text-slate-800">{activeFile.label}</strong> ·{' '}
                      {fmtNum(activeFile.row_count)} rows
                      {activeFile.is_recent && (
                        <span className="ml-1 px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 font-bold text-[9px]">
                          RECENT
                        </span>
                      )}
                    </>
                  ) : (
                    <span>No invoice file loaded</span>
                  )}
                </span>
                <span className="text-slate-300">|</span>
                <span className="inline-flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5 text-amber-600" />
                  <strong className="text-slate-800">{fmtNum(emailCount)}</strong> mapped contact(s)
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              {/* Editable INR -> USD Exchange Rate */}
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1">
                <span className="text-[11px] font-bold text-slate-600 whitespace-nowrap">
                  INR → USD Rate
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={fxInput}
                  onChange={(e) => setFxInput(e.target.value)}
                  onBlur={handleFxCommit}
                  onKeyDown={(e) => e.key === 'Enter' && handleFxCommit()}
                  className="w-16 px-1.5 py-0.5 text-xs font-bold text-[#0F172A] bg-white border border-slate-300 rounded text-right focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/30"
                />
                <button
                  type="button"
                  onClick={handleFxCommit}
                  title="Apply exchange rate"
                  className="p-0.5 text-[#1E3A5F] hover:text-[#0F172A]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              {activeFile && (
                <button
                  type="button"
                  onClick={() => setExportOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                >
                  <Download className="w-3.5 h-3.5" /> Export
                </button>
              )}
            </div>
          </div>

          {/* Global Sticky Filter Bar */}
          {showStickyFilters && (
            <div className="px-6 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                Filters:
              </span>
              <MultiSelectFilter
                label="Aging Bucket"
                options={filterOptions.aging_buckets}
                selected={filters.aging_buckets}
                onChange={(val) => setFilters((f) => ({ ...f, aging_buckets: val }))}
              />
              <MultiSelectFilter
                label="Cost Center"
                options={filterOptions.cost_centers}
                selected={filters.cost_centers}
                onChange={(val) => setFilters((f) => ({ ...f, cost_centers: val }))}
              />
              <MultiSelectFilter
                label="Issue Category"
                options={filterOptions.categories}
                selected={filters.categories}
                onChange={(val) => setFilters((f) => ({ ...f, categories: val }))}
              />
              <MultiSelectFilter
                label="Type"
                options={filterOptions.types}
                selected={filters.types}
                onChange={(val) => setFilters((f) => ({ ...f, types: val }))}
              />
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="ml-1 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" /> Reset Filters
                </button>
              )}
            </div>
          )}
        </header>

        {/* Main Workspace */}
        <main className="flex-1 p-6">
          {globalError && (
            <div className="mb-4 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {globalError}
            </div>
          )}

          {!activeFile && activeTab !== 'outlook-bot' ? (
            <EmptyOnboarding
              emailCount={emailCount}
              onUploadInvoice={() => setUploadModal({ open: true, mode: 'invoice' })}
              onUploadEmail={() => setUploadModal({ open: true, mode: 'email' })}
            />
          ) : (
            <>
              {activeTab === 'summary' && (
                <SummaryTab data={tabData.summary} loading={loadingTab} />
              )}
              {activeTab === 'heatmaps' && (
                <HeatmapsTab data={tabData.heatmaps} loading={loadingTab} />
              )}
              {activeTab === 'top-vendors' && (
                <TopVendorsTab data={tabData['top-vendors']} loading={loadingTab} />
              )}
              {activeTab === 'vendor-requester' && (
                <VendorRequesterTab data={tabData['vendor-requester']} loading={loadingTab} />
              )}
              {activeTab === 'file-queue' && (
                <FileQueueTab
                  files={appState?.files || []}
                  maxFiles={appState?.max_files || 6}
                  activeFileId={activeFile?.id}
                  fxRate={fxRate}
                  onSelectActive={handleSelectActiveFile}
                  onFilesChanged={() => refreshState()}
                  onOpenUpload={() => setUploadModal({ open: true, mode: 'invoice' })}
                  onOpenExport={() => setExportOpen(true)}
                />
              )}
              {activeTab === 'outlook-bot' && (
                <OutlookBotTab
                  fxRate={fxRate}
                  emailMapping={appState?.email_mapping}
                  initialTemplate={appState?.email_template}
                  onUploadEmailMapping={() => setUploadModal({ open: true, mode: 'email' })}
                  onRefreshState={() => refreshState()}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Modals */}
      <UploadModal
        open={uploadModal.open}
        mode={uploadModal.mode}
        existingFiles={appState?.files || []}
        onClose={() => setUploadModal((m) => ({ ...m, open: false }))}
        onUploaded={handleUploaded}
      />

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        activeFile={activeFile}
        fxRate={fxRate}
        filters={filters}
        activeTabLabel={activeTabLabel}
        files={appState?.files || []}
      />
    </div>
  );
}
