import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  FolderKanban,
  Grid3X3,
  LayoutDashboard,
  Mail,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Upload,
  Users,
  X,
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
import { useDisplay } from './context/DisplayContext';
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

const NAV_GROUPS = [
  {
    title: 'MENU',
    items: [
      { id: 'summary', label: 'Summary View', icon: LayoutDashboard },
      { id: 'heatmaps', label: 'Pivot/Ageing Summary', icon: Grid3X3 },
    ],
  },
  {
    title: 'ANALYTICS',
    items: [
      { id: 'top-vendors', label: 'Top 25 Vendors', icon: BarChart3 },
      { id: 'vendor-requester', label: 'Vendor & Requester', icon: Users },
    ],
  },
  {
    title: 'OPERATIONS',
    items: [
      { id: 'file-queue', label: 'File Queue (Max 6)', icon: FolderKanban },
      { id: 'outlook-bot', label: 'Outlook Email Bot', icon: Mail },
    ],
  },
];

const ALL_TABS = NAV_GROUPS.flatMap((g) => g.items);
const VALID_TAB_IDS = new Set(ALL_TABS.map((t) => t.id));
const STORAGE_KEY_TAB = 'status60_active_tab';
const STORAGE_KEY_FILE = 'status60_active_file_id';

function readInitialTab() {
  try {
    const hashId = window.location.hash.replace(/^#\/?/, '').trim();
    if (VALID_TAB_IDS.has(hashId)) return hashId;
    const saved = window.localStorage.getItem(STORAGE_KEY_TAB);
    if (saved && VALID_TAB_IDS.has(saved)) return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'summary';
}

function readInitialFileId() {
  try {
    return window.localStorage.getItem(STORAGE_KEY_FILE) || null;
  } catch {
    return null;
  }
}

const EMPTY_FILTERS = {
  aging_buckets: [],
  cost_centers: [],
  categories: [],
  types: [],
};

export default function App() {
  const {
    showDollarSymbol,
    toggleDollarSymbol,
    valueUnit,
    setValueUnit,
  } = useDisplay();
  const [appState, setAppState] = useState(null);
  const [activeFileId, setActiveFileId] = useState(readInitialFileId);
  const [activeTab, setActiveTab] = useState(readInitialTab);
  const [fxInput, setFxInput] = useState('94.46');
  const [fxRate, setFxRate] = useState(94.46);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [tabData, setTabData] = useState({});
  const [loadingTab, setLoadingTab] = useState(false);
  const [uploadModal, setUploadModal] = useState({ open: false, mode: 'invoice' });
  const [exportOpen, setExportOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [globalError, setGlobalError] = useState('');

  const refreshState = useCallback(
    async (preferredFileId = null) => {
      try {
        const targetId = preferredFileId !== null ? preferredFileId : activeFileId;
        const st = await apiGetState(targetId || undefined);
        setAppState(st);
        setFxRate(st.fx_rate);
        setFxInput(String(st.fx_rate));
        setActiveFileId(st.active_file?.id || null);
        setGlobalError('');
      } catch (err) {
        setGlobalError(err.message || 'Could not reach the local service.');
      }
    },
    [activeFileId]
  );

  useEffect(() => {
    refreshState();
  }, []);

  // Keep URL hash and localStorage synced with active tab (and support Back/Forward)
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY_TAB, activeTab);
      const desiredHash = `#${activeTab}`;
      if (!window.location.hash || !VALID_TAB_IDS.has(window.location.hash.replace(/^#\/?/, '').trim())) {
        window.history.replaceState(null, '', desiredHash);
      }
    } catch {
      // Ignore storage/history errors
    }
  }, [activeTab]);

  useEffect(() => {
    const onHashChange = () => {
      const hashId = window.location.hash.replace(/^#\/?/, '').trim();
      if (VALID_TAB_IDS.has(hashId)) {
        setActiveTab(hashId);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Persist active file selection across reloads
  useEffect(() => {
    try {
      if (activeFileId) {
        window.localStorage.setItem(STORAGE_KEY_FILE, activeFileId);
      } else {
        window.localStorage.removeItem(STORAGE_KEY_FILE);
      }
    } catch {
      // Ignore storage errors
    }
  }, [activeFileId]);

  // Load active analytics tab reactively whenever file, rate, filters, or tab change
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

  const navigateToTab = useCallback((tabId) => {
    if (!VALID_TAB_IDS.has(tabId)) return;
    setActiveTab(tabId);
    try {
      window.localStorage.setItem(STORAGE_KEY_TAB, tabId);
      const desiredHash = `#${tabId}`;
      if (window.location.hash !== desiredHash) {
        window.location.hash = tabId;
      }
    } catch {
      // Ignore storage/history errors
    }
  }, []);

  const handleSelectActiveFile = async (id) => {
    setActiveFileId(id);
    setFilters(EMPTY_FILTERS);
    setTabData({});
    await refreshState(id);
    navigateToTab('summary');
  };

  const handleNavClick = (tabId) => {
    navigateToTab(tabId);
    setMobileNavOpen(false);
  };

  const activeFile = appState?.active_file || null;
  const emailCount = appState?.email_mapping?.contact_count || 0;
  const fileCount = appState?.files?.length || 0;
  const maxFiles = appState?.max_files || 6;
  const filterOptions = appState?.filter_options || EMPTY_FILTERS;
  const activeTabLabel = ALL_TABS.find((t) => t.id === activeTab)?.label || 'Summary View';
  const showStickyFilters =
    activeFile &&
    ['summary', 'heatmaps', 'top-vendors', 'vendor-requester'].includes(activeTab);

  const renderSidebarContent = (isDrawer = false) => {
    const isCollapsed = sidebarCollapsed && !isDrawer;

    return (
      <div className="flex flex-col h-full bg-white rounded-2xl border border-[#E2E7E4] shadow-[0_4px_24px_-8px_rgba(11,61,36,0.08)] overflow-hidden">
        {/* Brand Mark & Collapse Toggle */}
        <div
          className={`pt-4 pb-3 flex items-center ${
            isCollapsed ? 'flex-col gap-2 px-2' : 'justify-between gap-2 px-4'
          }`}
        >
          <div className={`flex items-center gap-2.5 min-w-0 ${isCollapsed ? 'justify-center' : ''}`}>
            <div
              className="w-9 h-9 rounded-xl bg-[#0B3D24] flex items-center justify-center font-extrabold text-xs tracking-tight text-white shadow-sm shrink-0"
              title="Status 60 — Ageing Invoice"
            >
              S60
            </div>
            {!isCollapsed && (
              <div className="min-w-0">
                <p className="text-sm font-extrabold tracking-tight text-[#0B3D24] leading-tight truncate">
                  Status 60
                </p>
                <p className="text-[11px] font-medium text-[#64748B] leading-tight truncate">
                  Ageing Invoice
                </p>
              </div>
            )}
          </div>

          {isDrawer ? (
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="p-1.5 rounded-full text-[#64748B] hover:bg-[#F3F6F4] hover:text-[#0B3D24]"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="p-1.5 rounded-lg text-[#64748B] hover:bg-[#F3F6F4] hover:text-[#0B3D24] transition-colors shrink-0"
              title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {isCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        {/* Grouped Navigation */}
        <nav className={`flex-1 py-2 space-y-4 overflow-y-auto ${isCollapsed ? 'px-2' : 'px-3'}`}>
          {NAV_GROUPS.map((group, idx) => (
            <div key={group.title} className="space-y-1">
              {isCollapsed ? (
                idx > 0 && <div className="mx-2 my-2 border-t border-[#EDF1EE]" />
              ) : (
                <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#94A3B8]">
                  {group.title}
                </p>
              )}

              {group.items.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleNavClick(tab.id)}
                    title={isCollapsed ? tab.label : undefined}
                    className={`relative w-full flex items-center rounded-xl text-[13px] font-medium transition-all ${
                      isCollapsed
                        ? 'justify-center p-2.5'
                        : 'justify-between gap-2 px-3.5 py-2.5'
                    } ${
                      active
                        ? 'bg-[#0B3D24] text-white shadow-sm font-semibold'
                        : 'text-[#475569] hover:bg-[#F3F6F4] hover:text-[#0B3D24]'
                    }`}
                  >
                    <span className={`flex items-center gap-2.5 ${isCollapsed ? 'justify-center' : 'truncate'}`}>
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-[#34D399]' : 'text-[#64748B]'
                        }`}
                      />
                      {!isCollapsed && <span className="truncate">{tab.label}</span>}
                    </span>

                    {!isCollapsed && tab.id === 'file-queue' && fileCount > 0 && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          active
                            ? 'bg-white/15 text-white'
                            : 'bg-[#EEF5F1] text-[#0B3D24]'
                        }`}
                      >
                        {fileCount}/{maxFiles}
                      </span>
                    )}

                    {tab.id === 'outlook-bot' && (
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isCollapsed ? 'absolute top-2 right-2' : ''
                        } ${emailCount > 0 ? 'bg-[#10A857]' : 'bg-[#D97706]'}`}
                        title={
                          emailCount > 0
                            ? `${emailCount} contacts mapped`
                            : 'No email mapping loaded'
                        }
                      />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Bottom Compact Dark Pine Quick Action Card */}
        <div className={isCollapsed ? 'p-2' : 'p-3'}>
          <div
            className={`relative rounded-2xl bg-[#0B3D24] text-white overflow-hidden ${
              isCollapsed ? 'p-2 space-y-2' : 'p-3.5 space-y-2.5'
            }`}
          >
            <div className="pointer-events-none absolute -top-10 -right-10 w-28 h-28 rounded-full bg-[#10A857]/25 blur-xl" />
            <div className="relative space-y-2">
              {!isCollapsed && (
                <div className="flex items-center justify-between gap-2 pb-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#A7F3D0]">
                    Quick Actions
                  </span>
                  <span className="text-[10px] font-medium text-[#C8DDD0]">
                    {fileCount}/{maxFiles} · {fmtNum(emailCount)} mail
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setUploadModal({ open: true, mode: 'invoice' });
                }}
                title="Upload Invoice Excel"
                className={`w-full flex items-center justify-center rounded-xl bg-[#10A857] hover:bg-[#0D944C] text-white text-xs font-semibold shadow-sm transition-colors ${
                  isCollapsed ? 'p-2' : 'gap-2 px-3 py-2'
                }`}
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                {!isCollapsed && <span>Upload Invoice Excel</span>}
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setUploadModal({ open: true, mode: 'email' });
                }}
                title={emailCount > 0 ? `Manage Email Map (${emailCount})` : 'Upload Email Map'}
                className={`w-full flex items-center rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-medium transition-colors ${
                  isCollapsed ? 'justify-center p-2' : 'justify-between gap-2 px-3 py-2'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Mail className="w-3.5 h-3.5 text-[#34D399] shrink-0" />
                  {!isCollapsed && (
                    <span className="truncate">
                      {emailCount > 0 ? 'Manage Email Map' : 'Upload Email Map'}
                    </span>
                  )}
                </span>
                {!isCollapsed && emailCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#34D399]/20 text-[#A7F3D0] text-[10px] font-bold">
                    {fmtNum(emailCount)}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex bg-[#EAEDEB] text-[#1F2937]">
      {/* Desktop Floating Sidebar */}
      <aside
        className={`hidden md:flex shrink-0 p-3 pr-0 sticky top-0 h-screen transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[84px]' : 'w-[268px]'
        }`}
      >
        <div className="w-full h-full">{renderSidebarContent(false)}</div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-[#0B3D24]/35 backdrop-blur-sm"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full p-3 z-10">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Minimalist Floating Top Header */}
        <header className="sticky top-0 z-40 px-3 sm:px-5 pt-3">
          <div className="bg-white/95 backdrop-blur-md border border-[#E2E7E4] rounded-2xl shadow-[0_2px_16px_-6px_rgba(11,61,36,0.06)]">
            <div className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(true)}
                  className="md:hidden p-2 rounded-xl border border-[#E2E7E4] text-[#0B3D24] hover:bg-[#F3F6F4] shrink-0"
                  aria-label="Open navigation"
                >
                  <Menu className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <h1 className="text-base sm:text-lg font-bold tracking-tight text-[#0B3D24] truncate">
                      {activeTabLabel}
                    </h1>
                    <span className="hidden sm:inline-flex items-center gap-1.5 text-[10px] font-semibold text-[#475569] bg-[#F2F5F3] border border-[#E2E7E4] px-2.5 py-0.5 rounded-full shrink-0">
                      <span className="font-bold text-[#0B3D24]">Status 60</span>
                      <span className="text-[#CBD5CE]">·</span>
                      <span>Ageing Invoice</span>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[#64748B] mt-0.5">
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <FileSpreadsheet className="w-3.5 h-3.5 text-[#4B8B6B] shrink-0" />
                      {activeFile ? (
                        <span className="truncate">
                          <strong className="text-[#1F2937] font-semibold">
                            {activeFile.label}
                          </strong>{' '}
                          · {fmtNum(activeFile.row_count)} rows
                          {activeFile.is_recent && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-[#E3F4EB] text-[#0B3D24] font-bold text-[9px] tracking-wide">
                              RECENT
                            </span>
                          )}
                        </span>
                      ) : (
                        <span>No invoice file loaded</span>
                      )}
                    </span>
                    <span className="text-[#CBD5CE]">•</span>
                    <span className="inline-flex items-center gap-1">
                      <Mail
                        className={`w-3.5 h-3.5 ${
                          emailCount > 0 ? 'text-[#10A857]' : 'text-[#D97706]'
                        }`}
                      />
                      <strong className="text-[#1F2937] font-semibold">
                        {fmtNum(emailCount)}
                      </strong>{' '}
                      mapped contact(s)
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Pill Controls */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Global $ Currency Symbol Toggle */}
                <button
                  type="button"
                  onClick={toggleDollarSymbol}
                  title="Show or hide the $ currency symbol across the dashboard"
                  aria-pressed={showDollarSymbol}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all whitespace-nowrap ${
                    showDollarSymbol
                      ? 'bg-[#0B3D24] text-white border-[#0B3D24] shadow-sm'
                      : 'bg-white text-[#475569] border-[#DCE3DF] hover:border-[#0B3D24]/40 hover:text-[#0B3D24]'
                  }`}
                >
                  <span
                    className={`font-extrabold ${
                      showDollarSymbol ? 'text-[#34D399]' : 'text-[#94A3B8]'
                    }`}
                  >
                    $
                  </span>
                  <span>{showDollarSymbol ? 'On' : 'Off'}</span>
                </button>

                {/* Global K / Abs Value Unit Segmented Toggle */}
                <div
                  className="inline-flex items-center bg-[#F4F6F5] border border-[#DCE3DF] rounded-full p-0.5"
                  role="group"
                  aria-label="Monetary value unit"
                  title="Switch all monetary values between thousands (K) and absolute values"
                >
                  <button
                    type="button"
                    onClick={() => setValueUnit('K')}
                    aria-pressed={valueUnit === 'K'}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-all ${
                      valueUnit === 'K'
                        ? 'bg-[#0B3D24] text-white shadow-sm'
                        : 'text-[#475569] hover:text-[#0B3D24]'
                    }`}
                  >
                    K
                  </button>
                  <button
                    type="button"
                    onClick={() => setValueUnit('ABS')}
                    aria-pressed={valueUnit === 'ABS'}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-all ${
                      valueUnit === 'ABS'
                        ? 'bg-[#0B3D24] text-white shadow-sm'
                        : 'text-[#475569] hover:text-[#0B3D24]'
                    }`}
                  >
                    Abs
                  </button>
                </div>

                {/* Editable INR -> USD Exchange Rate Pill */}
                <div className="flex items-center gap-1.5 bg-[#F4F6F5] border border-[#DCE3DF] rounded-full px-3 py-1">
                  <span className="text-[11px] font-semibold text-[#475569] whitespace-nowrap">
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
                    className="w-16 px-2 py-0.5 text-xs font-bold text-[#0B3D24] bg-white border border-[#DCE3DF] rounded-full text-right focus:outline-none focus:ring-2 focus:ring-[#10A857]/25"
                    aria-label="INR to USD Rate"
                  />
                  <button
                    type="button"
                    onClick={handleFxCommit}
                    title="Apply rate"
                    className="p-1 rounded-full text-[#4B8B6B] hover:text-[#0B3D24] hover:bg-white transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>

                {activeFile && (
                  <button
                    type="button"
                    onClick={() => setExportOpen(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#0B3D24] hover:bg-[#14532D] text-white text-xs font-semibold shadow-sm transition-colors"
                  >
                    <Download className="w-3.5 h-3.5 text-[#34D399]" /> Export
                  </button>
                )}

                <div className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F4F6F5] border border-[#E2E7E4] text-[11px] font-medium text-[#475569]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#10A857]" />
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0B3D24]" />
                  <span>Local Workspace</span>
                </div>
              </div>
            </div>

            {/* Global Sticky Pill Filter Bar */}
            {showStickyFilters && (
              <div className="px-4 sm:px-5 py-2.5 border-t border-[#EDF1EE] flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#94A3B8] mr-1">
                  Filters
                </span>
                <MultiSelectFilter
                  label="Ageing Bucket"
                  options={filterOptions.aging_buckets}
                  selected={filters.aging_buckets}
                  onChange={(val) => setFilters((f) => ({ ...f, aging_buckets: val }))}
                />
                <MultiSelectFilter
                  label="SBG"
                  options={filterOptions.cost_centers}
                  selected={filters.cost_centers}
                  onChange={(val) => setFilters((f) => ({ ...f, cost_centers: val }))}
                />
                <MultiSelectFilter
                  label="Category"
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
                    className="ml-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-[#D97706] bg-amber-50 hover:bg-amber-100 border border-amber-200 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset Filters
                  </button>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 px-3 sm:px-5 py-5 min-w-0">
          {globalError && (
            <div className="mb-4 flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              <span>{globalError}</span>
              <button
                type="button"
                onClick={() => setGlobalError('')}
                className="p-1 rounded-full hover:bg-red-100 text-red-600 shrink-0"
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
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
                  maxFiles={maxFiles}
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
        emailMapping={appState?.email_mapping}
        onClose={() => setUploadModal((m) => ({ ...m, open: false }))}
        onUploaded={handleUploaded}
        onEmailDeleted={() => refreshState()}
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
