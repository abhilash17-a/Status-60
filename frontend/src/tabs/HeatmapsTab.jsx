import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { fmtNum, fmtPct, fmtUSD, fmtUSDShort } from '../utils/format';

function cellBgStyle(amount, maxVal, isCritical, isWarning) {
  if (!amount || amount <= 0 || !maxVal) return { backgroundColor: '#FFFFFF', color: '#94A3B8' };
  const ratio = Math.min(1, Math.pow(amount / maxVal, 0.55)); // sqrt-like perceptual scaling
  if (isCritical) {
    const alpha = 0.14 + ratio * 0.72;
    return {
      backgroundColor: `rgba(220, 38, 38, ${alpha.toFixed(2)})`,
      color: alpha > 0.52 ? '#FFFFFF' : '#7F1D1D',
    };
  }
  if (isWarning) {
    const alpha = 0.14 + ratio * 0.72;
    return {
      backgroundColor: `rgba(217, 119, 6, ${alpha.toFixed(2)})`,
      color: alpha > 0.55 ? '#FFFFFF' : '#78350F',
    };
  }
  const alpha = 0.08 + ratio * 0.68;
  return {
    backgroundColor: `rgba(30, 58, 95, ${alpha.toFixed(2)})`,
    color: alpha > 0.5 ? '#FFFFFF' : '#0F172A',
  };
}

function HeatmapMatrix({ title, subtitle, matrix, metricMode }) {
  if (!matrix || !matrix.rows?.length) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
        <h3 className="text-sm font-bold text-[#0F172A]">{title}</h3>
        <p className="text-xs text-slate-400 mt-4">No matching records for current filters.</p>
      </div>
    );
  }

  const { buckets, rows, col_totals, max_value, total_value } = matrix;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#0F172A]">{title}</h3>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-medium text-slate-600">
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-[#1E3A5F]/60" /> &le;90d
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-[#D97706]/70" /> 90+d
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-[#DC2626]/75" /> 120+d Bottleneck
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200">
              <th className="sticky left-0 z-10 bg-slate-50 px-4 py-3 text-left font-bold text-[#0F172A] border-r border-slate-200 min-w-[200px]">
                Row Label
              </th>
              {buckets.map((b) => (
                <th
                  key={b}
                  className="px-3 py-3 text-right font-bold text-slate-700 border-r border-slate-200 min-w-[110px] whitespace-nowrap"
                >
                  {b}
                </th>
              ))}
              <th className="px-3 py-3 text-right font-bold text-[#0F172A] bg-slate-100 min-w-[120px]">
                Total
              </th>
              <th className="px-3 py-3 text-right font-bold text-slate-600 bg-slate-100 min-w-[72px]">
                %
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-b border-slate-100 hover:bg-slate-50/40">
                <td className="sticky left-0 z-10 bg-white px-4 py-2.5 font-semibold text-slate-800 border-r border-slate-200 truncate max-w-[240px]" title={row.label}>
                  {row.label}
                </td>
                {row.cells.map((cell) => {
                  const style = cellBgStyle(
                    cell.amount_usd,
                    max_value,
                    cell.is_critical,
                    cell.is_warning
                  );
                  return (
                    <td
                      key={cell.bucket}
                      style={style}
                      title={`${row.label} · ${cell.bucket}\nValue: ${fmtUSD(cell.amount_usd)}\nCount: ${fmtNum(cell.count)}\n% of Total: ${fmtPct(cell.pct_of_total)}\n% of Row: ${fmtPct(cell.pct_of_row)}`}
                      className="px-3 py-2.5 text-right border-r border-slate-100 tabular-nums transition-colors cursor-default"
                    >
                      {cell.amount_usd > 0 ? (
                        <div>
                          <div className="font-bold">
                            {metricMode === 'count'
                              ? fmtNum(cell.count)
                              : fmtUSDShort(cell.amount_usd)}
                          </div>
                          <div className="text-[10px] opacity-85">
                            {metricMode === 'count'
                              ? fmtUSD(cell.amount_usd, true)
                              : `${fmtNum(cell.count)} inv · ${fmtPct(cell.pct_of_total)}`}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  );
                })}
                <td className="px-3 py-2.5 text-right font-bold text-[#0F172A] bg-slate-50 tabular-nums">
                  {metricMode === 'count' ? fmtNum(row.total_count) : fmtUSDShort(row.total_usd)}
                </td>
                <td className="px-3 py-2.5 text-right font-semibold text-slate-600 bg-slate-50 tabular-nums">
                  {fmtPct(row.pct_of_total)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-[#0F172A] text-white font-bold">
              <td className="sticky left-0 z-10 bg-[#0F172A] px-4 py-3 border-r border-slate-700">
                Grand Total
              </td>
              {col_totals.map((ct) => (
                <td key={ct.bucket} className="px-3 py-3 text-right border-r border-slate-700 tabular-nums">
                  <div>{metricMode === 'count' ? fmtNum(ct.count) : fmtUSDShort(ct.amount_usd)}</div>
                  <div className="text-[10px] text-slate-300 font-normal">
                    {fmtPct(ct.pct_of_total)}
                  </div>
                </td>
              ))}
              <td className="px-3 py-3 text-right tabular-nums">{fmtUSDShort(total_value)}</td>
              <td className="px-3 py-3 text-right tabular-nums">100%</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

export default function HeatmapsTab({ data, loading }) {
  const [metricMode, setMetricMode] = useState('usd'); // 'usd' | 'count'

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-500 text-sm gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#1E3A5F]" /> Computing aging heatmaps...
      </div>
    );
  }
  if (!data) return null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0F172A]">Pivot / Aging Heatmaps</h2>
          <p className="text-xs text-slate-500">
            Hover any cell for exact USD value, invoice count, row %, and portfolio % share.
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setMetricMode('usd')}
            className={`px-3 py-1.5 rounded-md transition-colors ${
              metricMode === 'usd' ? 'bg-[#1E3A5F] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Primary: USD ($)
          </button>
          <button
            type="button"
            onClick={() => setMetricMode('count')}
            className={`px-3 py-1.5 rounded-md transition-colors ${
              metricMode === 'count' ? 'bg-[#1E3A5F] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Primary: Count
          </button>
        </div>
      </div>

      <HeatmapMatrix
        title="1. Issue Category × Aging Bucket"
        subtitle="Highlights which exception categories are trapping value in 90+ and 120+ day buckets"
        matrix={data.category_matrix}
        metricMode={metricMode}
      />

      <HeatmapMatrix
        title="2. Cost Center (Cost center group 2) × Aging Bucket"
        subtitle="Identifies cost centers accumulating aged overdue invoice backlogs"
        matrix={data.cost_center_matrix}
        metricMode={metricMode}
      />
    </div>
  );
}
