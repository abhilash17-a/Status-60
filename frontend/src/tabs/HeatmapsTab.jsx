import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useDisplay } from '../context/DisplayContext';
import { fmtNum, fmtPct } from '../utils/format';

function cellBgStyle(amount, maxVal, isCritical, isWarning) {
  const absAmt = Math.abs(Number(amount || 0));
  if (!absAmt || !maxVal) {
    return { backgroundColor: '#FFFFFF', color: '#9CA3AF' };
  }
  const ratio = Math.min(1, Math.pow(absAmt / Math.abs(maxVal), 0.55));
  if (isCritical) {
    const alpha = 0.14 + ratio * 0.72;
    return {
      backgroundColor: `rgba(220, 38, 38, ${alpha.toFixed(2)})`,
      color: alpha > 0.52 ? '#FFFFFF' : '#7F1D1D',
    };
  }
  if (isWarning) {
    const alpha = 0.14 + ratio * 0.7;
    return {
      backgroundColor: `rgba(217, 119, 6, ${alpha.toFixed(2)})`,
      color: alpha > 0.55 ? '#FFFFFF' : '#78350F',
    };
  }
  const alpha = 0.08 + ratio * 0.74;
  return {
    backgroundColor: `rgba(11, 61, 36, ${alpha.toFixed(2)})`,
    color: alpha > 0.48 ? '#FFFFFF' : '#0B3D24',
  };
}

function HeatmapMatrix({ title, subtitle, matrix, metricMode, formatMoney }) {
  if (!matrix || !matrix.rows?.length) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/75 p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <h3 className="text-sm font-bold text-[#111827]">{title}</h3>
        <p className="text-xs text-[#6B7280] mt-3">No matching records for current filters.</p>
      </div>
    );
  }

  const { buckets, rows, col_totals, max_value, total_value } = matrix;
  const grandTotalCount =
    matrix.total_count !== undefined
      ? Number(matrix.total_count || 0)
      : col_totals.reduce((acc, ct) => acc + Number(ct.count || 0), 0);

  return (
    <div className="bg-white rounded-2xl border border-slate-200/75 shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200/75 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#111827]">{title}</h3>
          <p className="text-xs text-[#6B7280] mt-0.5">{subtitle}</p>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-medium text-[#6B7280] bg-[#F6F8F7] px-3 py-1.5 rounded-full border border-[#E5EBE7]">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0B3D24]/75" /> &le;90d
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#D97706]/80" /> 90+d
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626]/85" /> 120+d Bottleneck
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-[#F6F8F7] border-b border-slate-200/80">
              <th className="sticky left-0 z-10 bg-[#F6F8F7] px-4 py-3 text-left font-bold text-[#111827] border-r border-slate-200/70 min-w-[220px]">
                Row Label
              </th>
              {buckets.map((b) => (
                <th
                  key={b}
                  className="px-3 py-3 text-right font-semibold text-[#374151] border-r border-slate-200/60 min-w-[120px] whitespace-nowrap"
                >
                  {b}
                </th>
              ))}
              <th className="px-3.5 py-3 text-right font-bold text-[#0B3D24] bg-[#EBF1ED] min-w-[136px]">
                Total
              </th>
              <th className="px-3 py-3 text-right font-semibold text-[#3D5A49] bg-[#EBF1ED] min-w-[72px]">
                %
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.label}
                className="border-b border-slate-100 hover:bg-[#F5F8F6]/60 transition-colors"
              >
                <td className="sticky left-0 z-10 bg-white px-4 py-2.5 font-semibold text-[#111827] border-r border-slate-200/70 whitespace-normal break-words min-w-[220px]">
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
                      title={`${row.label} · ${cell.bucket}\nValue: ${formatMoney(cell.amount_usd)}\nCount: ${fmtNum(cell.count)}\n% of Total: ${fmtPct(cell.pct_of_total)}\n% of Row: ${fmtPct(cell.pct_of_row)}`}
                      className="px-3 py-2.5 text-right border-r border-white/60 tabular-nums transition-colors cursor-default"
                    >
                      {cell.count > 0 || cell.amount_usd !== 0 ? (
                        <div>
                          <div className="font-bold">
                            {metricMode === 'count'
                              ? fmtNum(cell.count)
                              : formatMoney(cell.amount_usd)}
                          </div>
                          <div className="text-[10px] opacity-85">
                            {metricMode === 'count'
                              ? formatMoney(cell.amount_usd)
                              : `${fmtNum(cell.count)} inv · ${fmtPct(cell.pct_of_total)}`}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  );
                })}
                <td className="px-3.5 py-2.5 text-right font-bold text-[#111827] bg-[#F8FAF9] tabular-nums whitespace-nowrap">
                  {metricMode === 'count' ? fmtNum(row.total_count) : formatMoney(row.total_usd)}
                </td>
                <td className="px-3 py-2.5 text-right font-semibold text-[#0B3D24] bg-[#F8FAF9] tabular-nums">
                  {fmtPct(row.pct_of_total)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-[#0B3D24] text-white font-semibold">
              <td className="sticky left-0 z-10 bg-[#0B3D24] px-4 py-3 border-r border-[#1B5738]">
                Grand Total
              </td>
              {col_totals.map((ct) => (
                <td
                  key={ct.bucket}
                  className="px-3 py-3 text-right border-r border-[#1B5738] tabular-nums whitespace-nowrap"
                >
                  <div className="font-bold">
                    {metricMode === 'count' ? fmtNum(ct.count) : formatMoney(ct.amount_usd)}
                  </div>
                  <div className="text-[10px] text-[#B8D4C4] font-normal">
                    {fmtPct(ct.pct_of_total)}
                  </div>
                </td>
              ))}
              <td className="px-3.5 py-3 text-right font-bold tabular-nums whitespace-nowrap">
                {metricMode === 'count' ? fmtNum(grandTotalCount) : formatMoney(total_value)}
              </td>
              <td className="px-3 py-3 text-right font-bold text-[#86EFAC] tabular-nums">
                100%
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

export default function HeatmapsTab({ data, loading }) {
  const [metricMode, setMetricMode] = useState('usd'); // 'usd' | 'count'
  const { formatMoney, unitLabel } = useDisplay();

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-24 text-[#6B7280] text-sm gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#0B3D24]" /> Computing ageing summary...
      </div>
    );
  }
  if (!data) return null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#111827]">Pivot/Ageing Summary</h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Hover any cell for exact value ({unitLabel}), invoice count, row %, and portfolio % share.
          </p>
        </div>
        <div className="inline-flex rounded-full border border-[#DDE4DF] bg-white p-1 text-xs font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <button
            type="button"
            onClick={() => setMetricMode('usd')}
            className={`px-3.5 py-1.5 rounded-full transition-all ${
              metricMode === 'usd'
                ? 'bg-[#0B3D24] text-white shadow-sm'
                : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            Primary: {unitLabel}
          </button>
          <button
            type="button"
            onClick={() => setMetricMode('count')}
            className={`px-3.5 py-1.5 rounded-full transition-all ${
              metricMode === 'count'
                ? 'bg-[#0B3D24] text-white shadow-sm'
                : 'text-[#6B7280] hover:text-[#111827]'
            }`}
          >
            Primary: Count
          </button>
        </div>
      </div>

      <HeatmapMatrix
        title="1. Category × Ageing Bucket"
        subtitle="Highlights which categories are trapping value in 90+ and 120+ day buckets"
        matrix={data.category_matrix}
        metricMode={metricMode}
        formatMoney={formatMoney}
      />

      <HeatmapMatrix
        title="2. SBG × Ageing Bucket"
        subtitle="Identifies SBGs accumulating aged overdue invoice backlogs"
        matrix={data.cost_center_matrix}
        metricMode={metricMode}
        formatMoney={formatMoney}
      />
    </div>
  );
}
