import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check, X } from 'lucide-react';

export default function MultiSelectFilter({ label, options = [], selected = [], onChange }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const filtered = options.filter((opt) =>
    String(opt).toLowerCase().includes(search.toLowerCase())
  );

  const toggle = (val) => {
    if (selected.includes(val)) {
      onChange(selected.filter((x) => x !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  const hasSelection = selected.length > 0;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-xs font-medium transition-all whitespace-nowrap ${
          hasSelection
            ? 'bg-[#0B3D24] text-white border-[#0B3D24] shadow-sm'
            : 'bg-white text-[#334155] border-[#DCE3DF] hover:border-[#0B3D24]/40 hover:text-[#0B3D24]'
        }`}
      >
        <span>{label}</span>
        {hasSelection && (
          <span className="inline-flex items-center justify-center rounded-full bg-[#10A857] text-white text-[10px] font-bold px-1.5 min-w-[18px] h-[18px]">
            {selected.length}
          </span>
        )}
        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute left-0 mt-2 w-64 bg-white border border-[#E2E7E4] rounded-2xl shadow-[0_12px_32px_-8px_rgba(11,61,36,0.16)] z-50 overflow-hidden">
          {options.length > 6 && (
            <div className="p-2.5 border-b border-[#EDF1EE]">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Filter ${label.toLowerCase()}...`}
                className="w-full px-3 py-1.5 text-xs bg-[#F7F9F8] border border-[#DCE3DF] rounded-full text-[#1F2937] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#10A857]/25 focus:border-[#0B3D24]/40"
              />
            </div>
          )}
          <div className="max-h-56 overflow-y-auto p-1.5 space-y-0.5">
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-xs text-[#94A3B8] text-center">No options</div>
            ) : (
              filtered.map((opt) => {
                const active = selected.includes(opt);
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => toggle(opt)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-left text-xs transition-colors ${
                      active
                        ? 'bg-[#EEF5F1] text-[#0B3D24] font-semibold'
                        : 'text-[#334155] hover:bg-[#F5F8F6]'
                    }`}
                  >
                    <span className="truncate">{opt}</span>
                    {active && <Check className="w-3.5 h-3.5 text-[#10A857] shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
          {hasSelection && (
            <div className="p-1.5 border-t border-[#EDF1EE] bg-[#F7F9F8]">
              <button
                type="button"
                onClick={() => {
                  onChange([]);
                  setSearch('');
                }}
                className="w-full flex items-center justify-center gap-1 py-1.5 rounded-xl text-[11px] font-semibold text-[#4B8B6B] hover:text-[#0B3D24] hover:bg-[#EAF1EC] transition-colors"
              >
                <X className="w-3 h-3" /> Clear {label}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
