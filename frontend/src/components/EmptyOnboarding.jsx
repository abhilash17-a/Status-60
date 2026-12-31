import React from 'react';
import { CheckCircle2, FileSpreadsheet, Mail, ShieldCheck, Upload, Zap } from 'lucide-react';

export default function EmptyOnboarding({ emailCount, onUploadInvoice, onUploadEmail }) {
  return (
    <div className="max-w-4xl mx-auto py-8 sm:py-12 px-2">
      <div className="bg-white rounded-2xl border border-[#E2E7E4] shadow-[0_4px_24px_-8px_rgba(11,61,36,0.08)] overflow-hidden">
        {/* Minimalist Deep Pine Hero Band */}
        <div className="relative bg-[#0B3D24] px-7 sm:px-9 py-8 text-white overflow-hidden">
          <div className="pointer-events-none absolute -top-16 -right-12 w-56 h-56 rounded-full bg-[#10A857]/20 blur-2xl" />
          <div className="relative">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-semibold tracking-wider uppercase bg-[#10A857]/20 text-[#A7F3D0] border border-[#34D399]/30 mb-3.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#34D399]" />
              Ageing Invoice · Zero sample rows
            </span>
            <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight leading-snug">
              Welcome to Status 60
            </h1>
            <p className="text-sm text-[#D1E3D8] mt-2 max-w-2xl leading-relaxed">
              No sample or placeholder records are preloaded. Upload your real weekly Excel
              workbook to view ageing summaries, vendor bottlenecks, multi-week comparisons, and
              send follow-up emails directly through Desktop Outlook.
            </p>
          </div>
        </div>

        {/* Two-step onboarding cards */}
        <div className="p-6 sm:p-8 grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Step 1: Main Invoice Workbook */}
          <div className="rounded-2xl border border-dashed border-[#0B3D24]/30 bg-[#F6F9F7] p-6 flex flex-col justify-between transition-colors hover:border-[#0B3D24]/50">
            <div>
              <div className="w-11 h-11 rounded-xl bg-[#0B3D24] text-white flex items-center justify-center mb-4 shadow-sm">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <span className="text-[10px] font-bold uppercase tracking-widest text-[#10A857]">
                Step 1 · Required
              </span>
              <h2 className="text-base font-bold text-[#1F2937] mt-1">
                Weekly Invoice Excel Workbook
              </h2>
              <p className="text-xs text-[#64748B] mt-2 leading-relaxed">
                Supports large Excel files. Automatically scans sheets and header rows to read your
                ageing buckets, SBG, categories, and converts INR amounts to USD in memory without
                altering the original file.
              </p>
            </div>
            <button
              type="button"
              onClick={onUploadInvoice}
              className="mt-6 inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-full bg-[#0B3D24] hover:bg-[#14532D] text-white text-xs font-semibold shadow-sm transition-colors"
            >
              <Upload className="w-3.5 h-3.5" /> Upload Invoice Excel
            </button>
          </div>

          {/* Step 2: Email Mapping Workbook */}
          <div className="rounded-2xl border border-[#E2E7E4] bg-white p-6 flex flex-col justify-between transition-colors hover:border-[#4B8B6B]/50">
            <div>
              <div className="w-11 h-11 rounded-xl bg-[#EEF5F1] text-[#0B3D24] border border-[#CFE0D6] flex items-center justify-center mb-4">
                <Mail className="w-5 h-5" />
              </div>
              <span className="text-[10px] font-bold uppercase tracking-widest text-[#64748B]">
                Step 2 · For Outlook Bot
              </span>
              <h2 className="text-base font-bold text-[#1F2937] mt-1">
                Email Mapping Workbook
              </h2>
              <p className="text-xs text-[#64748B] mt-2 leading-relaxed">
                Maps Emp ID (Column A) to Email ID (Column B, To) and Manager Email ID (Column C,
                CC). Missing contacts display clear red alerts before you send any follow-up email.
              </p>
              {emailCount > 0 && (
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#10A857] bg-[#ECFDF3] border border-[#C6F0D8] px-2.5 py-1 rounded-full mt-3">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {emailCount} contact(s) loaded
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onUploadEmail}
              className="mt-6 inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-full border border-[#DCE3DF] hover:border-[#0B3D24] hover:bg-[#F5F8F6] text-[#1F2937] text-xs font-semibold transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              {emailCount > 0 ? 'Manage Email Mapping' : 'Upload Email Mapping'}
            </button>
          </div>
        </div>

        {/* Clean Trust Footer */}
        <div className="px-6 sm:px-8 py-4 bg-[#F7F9F8] border-t border-[#E2E7E4] grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-[#64748B]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0B3D24] shrink-0" />
            <span>100% local on your computer — files never leave disk</span>
          </div>
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-[#10A857] shrink-0" />
            <span>Fast local storage for instant filtering &amp; comparisons</span>
          </div>
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#0B3D24] shrink-0" />
            <span>Direct email sending via Desktop Outlook with confirmation</span>
          </div>
        </div>
      </div>
    </div>
  );
}
