import React from 'react';
import { FileSpreadsheet, Mail, ShieldCheck, Upload, Zap } from 'lucide-react';

export default function EmptyOnboarding({ emailCount, onUploadInvoice, onUploadEmail }) {
  return (
    <div className="max-w-4xl mx-auto py-12 px-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-[#0F172A] px-8 py-7 text-white">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-400/30 mb-3">
            READY FOR REAL DATA · ZERO MOCK ROWS
          </span>
          <h1 className="text-2xl font-bold tracking-tight">
            Welcome to STATUS 60 | Invoice Aging & Bottleneck Tracker
          </h1>
          <p className="text-sm text-slate-300 mt-1.5 max-w-2xl">
            No sample or placeholder data is preloaded. Upload your real weekly Excel workbook to
            unlock interactive aging analytics, vendor bottlenecks, multi-week comparisons, and
            Classic Desktop Outlook escalation drafts.
          </p>
        </div>

        <div className="p-8 grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Step 1: Main Invoice Workbook */}
          <div className="rounded-xl border-2 border-dashed border-[#1E3A5F]/40 bg-slate-50/70 p-6 flex flex-col justify-between">
            <div>
              <div className="w-11 h-11 rounded-xl bg-[#1E3A5F] text-white flex items-center justify-center mb-4">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600">
                Step 1 · Required
              </span>
              <h2 className="text-base font-bold text-slate-900 mt-1">
                Weekly Invoice Excel (Book2.xlsx)
              </h2>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Supports 100MB+ files. Automatically scans the first 10 rows and sheets to detect
                headers, preserves <code className="bg-slate-200 px-1 rounded">Ageing Bucket2</code>{' '}
                and <code className="bg-slate-200 px-1 rounded">Ageing Days-2</code>, and converts
                INR → USD in memory.
              </p>
            </div>
            <button
              type="button"
              onClick={onUploadInvoice}
              className="mt-5 inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-lg bg-[#1E3A5F] hover:bg-[#0F172A] text-white text-sm font-semibold transition-colors"
            >
              <Upload className="w-4 h-4" /> Upload Invoice Excel
            </button>
          </div>

          {/* Step 2: Email Mapping Workbook */}
          <div className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between">
            <div>
              <div className="w-11 h-11 rounded-xl bg-amber-50 text-[#D97706] border border-amber-200 flex items-center justify-center mb-4">
                <Mail className="w-6 h-6" />
              </div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Step 2 · For Outlook Bot
              </span>
              <h2 className="text-base font-bold text-slate-900 mt-1">
                Email Mapping Excel (Book3.xlsx)
              </h2>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                Maps <code className="bg-slate-100 px-1 rounded">EID/HID</code> to{' '}
                <code className="bg-slate-100 px-1 rounded">Email ID</code> (To) and{' '}
                <code className="bg-slate-100 px-1 rounded">MANAGER EMAIL ID</code> (CC). Missing
                contacts trigger clear red alerts before drafting.
              </p>
              {emailCount > 0 && (
                <p className="text-xs font-semibold text-emerald-700 mt-2">
                  ✓ {emailCount} contact(s) already loaded
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onUploadEmail}
              className="mt-5 inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-lg border border-slate-300 hover:border-[#1E3A5F] hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors"
            >
              <Upload className="w-4 h-4" /> {emailCount > 0 ? 'Replace Email Mapping' : 'Upload Email Mapping'}
            </button>
          </div>
        </div>

        <div className="px-8 py-4 bg-slate-50 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1E3A5F] shrink-0" />
            <span>100% local on your laptop — never leaves disk</span>
          </div>
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Calamine + Parquet cache for instant filtering</span>
          </div>
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#1E3A5F] shrink-0" />
            <span>Classic Outlook drafts require manual Send</span>
          </div>
        </div>
      </div>
    </div>
  );
}
