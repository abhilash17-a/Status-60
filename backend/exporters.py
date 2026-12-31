"""Export generators for Excel (.xlsx), PDF (.pdf), and standalone HTML snapshots (.html)."""
import html
import io
from datetime import datetime
from typing import Any, Dict, List, Optional

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill
import pandas as pd


PINE_HEX = "0B3D24"
FOREST_HEX = "14532D"
EMERALD_HEX = "10A857"
AMBER_HEX = "D97706"
CRITICAL_HEX = "DC2626"
LIGHT_BG_HEX = "EBEEEC"


def _fmt_currency(val: float) -> str:
    return f"${val:,.2f}"


def export_excel_bytes(
    title: str,
    file_label: str,
    fx_rate: float,
    summary: Dict[str, Any],
    filtered_df: pd.DataFrame,
    comparison: Optional[Dict[str, Any]] = None,
) -> bytes:
    wb = openpyxl.Workbook()

    pine_fill = PatternFill("solid", fgColor=PINE_HEX)
    forest_fill = PatternFill("solid", fgColor=FOREST_HEX)
    zebra_fill = PatternFill("solid", fgColor="F5F7F6")
    white_font = Font(color="FFFFFF", bold=True, size=11)
    title_font = Font(color=PINE_HEX, bold=True, size=14)
    bold_font = Font(bold=True, color=PINE_HEX)
    amber_bold_font = Font(bold=True, color=AMBER_HEX)

    ws = wb.active
    ws.title = "Executive Summary"

    ws["A1"] = title or "Status 60 Report"
    ws["A1"].font = title_font
    ws["A2"] = f"INR to USD Rate: {fx_rate} | Exported: {datetime.now().strftime('%Y-%m-%d %H:%M')}"
    ws["A2"].font = Font(color="4B5A52", size=10)

    kpis = summary["kpis"]
    kpi_rows = [
        ("Total Invoices", kpis["total_invoices"]),
        ("Total Value (USD)", kpis["total_value_usd"]),
        (">90 Days Value (USD)", kpis["over_90_value_usd"]),
        (">90 Days % of Total", f"{kpis['over_90_pct']:.2f}%"),
        ("INR Rows Converted", kpis["inr_row_count"]),
    ]
    ws["A4"] = "KPI Metric"
    ws["B4"] = "Value"
    for cell in (ws["A4"], ws["B4"]):
        cell.fill = pine_fill
        cell.font = white_font
        cell.alignment = Alignment(horizontal="left")

    for i, (label, val) in enumerate(kpi_rows, start=5):
        ws.cell(row=i, column=1, value=label).font = bold_font
        c = ws.cell(row=i, column=2, value=val)
        if label.startswith(">90 Days"):
            c.font = amber_bold_font
        if isinstance(val, float):
            c.number_format = "$#,##0.00"

    # Ageing Buckets table
    row_ptr = 12
    ws.cell(row=row_ptr, column=1, value="Ageing Bucket").fill = forest_fill
    ws.cell(row=row_ptr, column=2, value="Invoice Count").fill = forest_fill
    ws.cell(row=row_ptr, column=3, value="Amount (USD)").fill = forest_fill
    ws.cell(row=row_ptr, column=4, value="% Share").fill = forest_fill
    for col in range(1, 5):
        ws.cell(row=row_ptr, column=col).font = white_font
    for item in summary["aging_buckets"]:
        row_ptr += 1
        ws.cell(row=row_ptr, column=1, value=item["bucket"])
        ws.cell(row=row_ptr, column=2, value=item["count"])
        c_amt = ws.cell(row=row_ptr, column=3, value=item["amount_usd"])
        c_amt.number_format = "$#,##0.00"
        ws.cell(row=row_ptr, column=4, value=item["pct"] / 100.0).number_format = "0.00%"

    # Category Exposure
    row_ptr += 2
    ws.cell(row=row_ptr, column=1, value="Category").fill = forest_fill
    ws.cell(row=row_ptr, column=2, value="Invoice Count").fill = forest_fill
    ws.cell(row=row_ptr, column=3, value="Amount (USD)").fill = forest_fill
    ws.cell(row=row_ptr, column=4, value="% Share").fill = forest_fill
    for col in range(1, 5):
        ws.cell(row=row_ptr, column=col).font = white_font
    for item in summary["category_exposure"]:
        row_ptr += 1
        ws.cell(row=row_ptr, column=1, value=item["category"])
        ws.cell(row=row_ptr, column=2, value=item["count"])
        ws.cell(row=row_ptr, column=3, value=item["amount_usd"]).number_format = "$#,##0.00"
        ws.cell(row=row_ptr, column=4, value=item["pct"] / 100.0).number_format = "0.00%"

    for col_letter, width in (("A", 34), ("B", 18), ("C", 20), ("D", 14)):
        ws.column_dimensions[col_letter].width = width

    # Comparison sheet if requested
    if comparison:
        ws_cmp = wb.create_sheet("Comparison")
        ws_cmp["A1"] = f"Side-by-Side Comparison: {comparison['file_a']['label']} vs {comparison['file_b']['label']}"
        ws_cmp["A1"].font = title_font
        headers = ["Metric", comparison["file_a"]["label"], comparison["file_b"]["label"], "Delta"]
        for c_idx, h in enumerate(headers, start=1):
            cell = ws_cmp.cell(row=3, column=c_idx, value=h)
            cell.fill = pine_fill
            cell.font = white_font
        ka = comparison["file_a"]["kpis"]
        kb = comparison["file_b"]["kpis"]
        deltas = comparison["deltas"]
        cmp_rows = [
            ("Total Invoices", ka["total_invoices"], kb["total_invoices"], deltas["invoice_count_delta"]),
            ("Total Value (USD)", ka["total_value_usd"], kb["total_value_usd"], deltas["value_usd_delta"]),
            (">90 Days Value (USD)", ka["over_90_value_usd"], kb["over_90_value_usd"], deltas["over_90_value_delta"]),
            (">90 Days %", f"{ka['over_90_pct']:.2f}%", f"{kb['over_90_pct']:.2f}%", f"{deltas['over_90_pct_delta']:+.2f} pp"),
        ]
        for r_idx, tup in enumerate(cmp_rows, start=4):
            for c_idx, val in enumerate(tup, start=1):
                cell = ws_cmp.cell(row=r_idx, column=c_idx, value=val)
                if isinstance(val, float):
                    cell.number_format = "$#,##0.00"
        for col_letter, width in (("A", 28), ("B", 22), ("C", 22), ("D", 20)):
            ws_cmp.column_dimensions[col_letter].width = width

    # Filtered Data sheet (cap at 50,000 rows for safety)
    ws_data = wb.create_sheet("Filtered Invoices")
    export_cols = [
        ("po_number", "PO Number"),
        ("invoice_no", "Invoice No"),
        ("inv_date", "Invoice Date"),
        ("invoice_value_orig", "Original Value"),
        ("currency", "Currency"),
        ("amount_usd", "Value (USD)"),
        ("ageing_days", "Ageing Days"),
        ("ageing_bucket", "Ageing Bucket"),
        ("vendor_name", "Vendor / Supplier"),
        ("cost_center_group_2", "SBG"),
        ("category", "Category"),
        ("subcategory", "Subcategory"),
        ("action_owner", "Action Owner"),
        ("type_of", "Type"),
        ("account_assignment", "Account Assignment"),
        ("eid_hid", "EID/HID"),
        ("requestor", "Requestor"),
    ]
    for c_idx, (_, label) in enumerate(export_cols, start=1):
        cell = ws_data.cell(row=1, column=c_idx, value=label)
        cell.fill = pine_fill
        cell.font = white_font
    slice_df = filtered_df.head(50000)
    for r_idx, (_, r) in enumerate(slice_df.iterrows(), start=2):
        for c_idx, (key, _) in enumerate(export_cols, start=1):
            val = r.get(key, "")
            if pd.isna(val):
                val = ""
            cell = ws_data.cell(row=r_idx, column=c_idx, value=val)
            if r_idx % 2 == 1:
                cell.fill = zebra_fill
            if key in ("invoice_value_orig", "amount_usd") and isinstance(val, (int, float)):
                cell.number_format = "#,##0.00"
    ws_data.auto_filter.ref = ws_data.dimensions
    for c_idx in range(1, len(export_cols) + 1):
        col_letter = openpyxl.utils.get_column_letter(c_idx)
        ws_data.column_dimensions[col_letter].width = 18

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def export_html_snapshot(
    title: str,
    file_label: str,
    fx_rate: float,
    filters_summary: str,
    summary: Dict[str, Any],
    comparison: Optional[Dict[str, Any]] = None,
) -> str:
    kpis = summary["kpis"]
    max_bucket = max([b["amount_usd"] for b in summary["aging_buckets"]], default=1.0) or 1.0
    max_cat = max([c["amount_usd"] for c in summary["category_exposure"]], default=1.0) or 1.0

    bucket_bars = []
    for b in summary["aging_buckets"]:
        pct_w = max(2, int(round(b["amount_usd"] / max_bucket * 100)))
        bar_color = f"#{CRITICAL_HEX}" if b["severity"] == "critical" else (f"#{AMBER_HEX}" if b["severity"] == "warning" else f"#{FOREST_HEX}")
        bucket_bars.append(
            f"""
            <tr>
              <td style="padding:8px 10px;border-bottom:1px solid #DDE4E0;font-weight:600;white-space:nowrap;">{html.escape(b['bucket'])}</td>
              <td style="padding:8px 10px;border-bottom:1px solid #DDE4E0;width:50%;">
                <div style="background:#E7ECE9;border-radius:6px;height:14px;overflow:hidden;">
                  <div style="background:{bar_color};height:14px;width:{pct_w}%;border-radius:6px;"></div>
                </div>
              </td>
              <td style="padding:8px 10px;border-bottom:1px solid #DDE4E0;text-align:right;">{b['count']:,}</td>
              <td style="padding:8px 10px;border-bottom:1px solid #DDE4E0;text-align:right;font-weight:600;">{_fmt_currency(b['amount_usd'])}</td>
              <td style="padding:8px 10px;border-bottom:1px solid #DDE4E0;text-align:right;color:#4B5A52;">{b['pct']:.1f}%</td>
            </tr>
            """
        )

    cat_bars = []
    for c in summary["category_exposure"][:15]:
        pct_w = max(2, int(round(c["amount_usd"] / max_cat * 100)))
        cat_bars.append(
            f"""
            <tr>
              <td style="padding:8px 10px;border-bottom:1px solid #DDE4E0;font-weight:600;">{html.escape(c['category'])}</td>
              <td style="padding:8px 10px;border-bottom:1px solid #DDE4E0;width:45%;">
                <div style="background:#E7ECE9;border-radius:6px;height:12px;overflow:hidden;">
                  <div style="background:#{EMERALD_HEX};height:12px;width:{pct_w}%;border-radius:6px;"></div>
                </div>
              </td>
              <td style="padding:8px 10px;border-bottom:1px solid #DDE4E0;text-align:right;">{c['count']:,}</td>
              <td style="padding:8px 10px;border-bottom:1px solid #DDE4E0;text-align:right;font-weight:600;">{_fmt_currency(c['amount_usd'])}</td>
              <td style="padding:8px 10px;border-bottom:1px solid #DDE4E0;text-align:right;color:#4B5A52;">{c['pct']:.1f}%</td>
            </tr>
            """
        )

    comparison_html = ""
    if comparison:
        ka = comparison["file_a"]["kpis"]
        kb = comparison["file_b"]["kpis"]
        d = comparison["deltas"]
        comparison_html = f"""
        <div class="card">
          <h2>File Comparison: {html.escape(comparison['file_a']['label'])} vs {html.escape(comparison['file_b']['label'])}</h2>
          <table>
            <thead><tr><th>Metric</th><th style="text-align:right;">{html.escape(comparison['file_a']['label'])}</th><th style="text-align:right;">{html.escape(comparison['file_b']['label'])}</th><th style="text-align:right;">Delta</th></tr></thead>
            <tbody>
              <tr><td>Total Invoices</td><td style="text-align:right;">{ka['total_invoices']:,}</td><td style="text-align:right;">{kb['total_invoices']:,}</td><td style="text-align:right;font-weight:600;">{d['invoice_count_delta']:+,} ({d['invoice_count_pct']:+.1f}%)</td></tr>
              <tr><td>Total Value (USD)</td><td style="text-align:right;">{_fmt_currency(ka['total_value_usd'])}</td><td style="text-align:right;">{_fmt_currency(kb['total_value_usd'])}</td><td style="text-align:right;font-weight:600;">{d['value_usd_delta']:+,.2f} ({d['value_usd_pct']:+.1f}%)</td></tr>
              <tr><td>&gt;90 Days Value (USD)</td><td style="text-align:right;">{_fmt_currency(ka['over_90_value_usd'])}</td><td style="text-align:right;">{_fmt_currency(kb['over_90_value_usd'])}</td><td style="text-align:right;font-weight:600;">{d['over_90_value_delta']:+,.2f}</td></tr>
            </tbody>
          </table>
        </div>
        """

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>{html.escape(title)} — Snapshot</title>
<style>
  body {{ font-family: 'Segoe UI', Arial, sans-serif; background:#{LIGHT_BG_HEX}; color:#14261C; margin:0; padding:24px; }}
  .container {{ max-width:1100px; margin:0 auto; }}
  .header {{ background:#{PINE_HEX}; color:#FFFFFF; padding:24px 28px; border-radius:16px; margin-bottom:20px; }}
  .header h1 {{ margin:0 0 6px; font-size:22px; }}
  .meta {{ color:#C9D8D0; font-size:13px; }}
  .kpis {{ display:grid; grid-template-columns:repeat(3,1fr); gap:16px; margin-bottom:20px; }}
  .kpi {{ background:#FFFFFF; border:1px solid #DDE4E0; border-radius:16px; padding:18px 20px; }}
  .kpi-hero {{ background:#{PINE_HEX}; border-color:#{PINE_HEX}; color:#FFFFFF; }}
  .kpi-hero .kpi-label {{ color:#C9D8D0; }}
  .kpi-hero .kpi-val {{ color:#FFFFFF; }}
  .kpi-label {{ font-size:12px; text-transform:uppercase; letter-spacing:0.05em; color:#5A6B62; font-weight:600; }}
  .kpi-val {{ font-size:28px; font-weight:700; margin-top:6px; color:#{PINE_HEX}; }}
  .kpi-amber {{ border-top:4px solid #{AMBER_HEX}; }}
  .card {{ background:#FFFFFF; border:1px solid #DDE4E0; border-radius:16px; padding:20px 24px; margin-bottom:20px; }}
  h2 {{ margin:0 0 14px; font-size:16px; color:#{FOREST_HEX}; }}
  table {{ width:100%; border-collapse:collapse; font-size:13px; }}
  th {{ text-align:left; background:#F5F7F6; color:#3D4E45; padding:8px 10px; border-bottom:2px solid #CBD5CE; font-size:12px; text-transform:uppercase; }}
</style>
</head>
<body>
<div class="container">
  <div class="header">
    <h1>{html.escape(title or "Status 60 Report")}</h1>
    <div class="meta">INR to USD Rate: {fx_rate} &nbsp;|&nbsp; Filters: {html.escape(filters_summary)} &nbsp;|&nbsp; Exported: {datetime.now().strftime('%Y-%m-%d %H:%M')}</div>
  </div>
  <div class="kpis">
    <div class="kpi"><div class="kpi-label">Total Invoices</div><div class="kpi-val">{kpis['total_invoices']:,}</div></div>
    <div class="kpi kpi-hero"><div class="kpi-label">Total Value (USD)</div><div class="kpi-val">{_fmt_currency(kpis['total_value_usd'])}</div></div>
    <div class="kpi kpi-amber"><div class="kpi-label">&gt;90 Days Value (USD)</div><div class="kpi-val" style="color:#{AMBER_HEX};">{_fmt_currency(kpis['over_90_value_usd'])}</div><div style="font-size:12px;color:#5A6B62;margin-top:4px;">{kpis['over_90_pct']:.2f}% of total value ({kpis['over_90_count']:,} invoices)</div></div>
  </div>
  {comparison_html}
  <div class="card">
    <h2>Ageing Bucket Breakdown</h2>
    <table>
      <thead><tr><th>Ageing Bucket</th><th>Distribution</th><th style="text-align:right;">Count</th><th style="text-align:right;">Amount (USD)</th><th style="text-align:right;">% Share</th></tr></thead>
      <tbody>{''.join(bucket_bars)}</tbody>
    </table>
  </div>
  <div class="card">
    <h2>Category Exposure (Top 15)</h2>
    <table>
      <thead><tr><th>Category</th><th>Distribution</th><th style="text-align:right;">Count</th><th style="text-align:right;">Amount (USD)</th><th style="text-align:right;">% Share</th></tr></thead>
      <tbody>{''.join(cat_bars)}</tbody>
    </table>
  </div>
</div>
</body>
</html>"""


def export_pdf_bytes(
    title: str,
    file_label: str,
    fx_rate: float,
    filters_summary: str,
    summary: Dict[str, Any],
    comparison: Optional[Dict[str, Any]] = None,
) -> bytes:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import letter, landscape
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import inch
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=landscape(letter),
        leftMargin=0.5 * inch,
        rightMargin=0.5 * inch,
        topMargin=0.45 * inch,
        bottomMargin=0.45 * inch,
    )
    styles = getSampleStyleSheet()
    pine = colors.HexColor(f"#{PINE_HEX}")
    forest = colors.HexColor(f"#{FOREST_HEX}")
    amber = colors.HexColor(f"#{AMBER_HEX}")
    border_col = colors.HexColor("#CBD5CE")
    zebra_col = colors.HexColor("#F5F7F6")

    h1 = ParagraphStyle("H1", parent=styles["Title"], textColor=pine, fontSize=18, alignment=0, spaceAfter=4)
    meta = ParagraphStyle("Meta", parent=styles["Normal"], textColor=colors.HexColor("#4B5A52"), fontSize=9, spaceAfter=14)
    h2 = ParagraphStyle("H2", parent=styles["Heading2"], textColor=forest, fontSize=12, spaceBefore=10, spaceAfter=6)

    story: List[Any] = [
        Paragraph(html.escape(title or "Status 60 Report"), h1),
        Paragraph(
            f"INR to USD Rate: <b>{fx_rate}</b> "
            f"&nbsp;|&nbsp; Filters: {html.escape(filters_summary)} "
            f"&nbsp;|&nbsp; Exported: {datetime.now().strftime('%Y-%m-%d %H:%M')}",
            meta,
        ),
    ]

    k = summary["kpis"]
    kpi_table = Table(
        [
            ["TOTAL INVOICES", "TOTAL VALUE (USD)", ">90 DAYS VALUE (USD)", ">90 DAYS % OF TOTAL"],
            [
                f"{k['total_invoices']:,}",
                _fmt_currency(k["total_value_usd"]),
                _fmt_currency(k["over_90_value_usd"]),
                f"{k['over_90_pct']:.2f}% ({k['over_90_count']:,} inv)",
            ],
        ],
        colWidths=[2.2 * inch, 2.6 * inch, 2.6 * inch, 2.6 * inch],
    )
    kpi_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), pine),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, 0), 8),
                ("BACKGROUND", (0, 1), (-1, 1), zebra_col),
                ("TEXTCOLOR", (0, 1), (1, 1), pine),
                ("TEXTCOLOR", (2, 1), (3, 1), amber),
                ("FONTNAME", (0, 1), (-1, 1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 1), (-1, 1), 13),
                ("BOX", (0, 0), (-1, -1), 0.75, border_col),
                ("INNERGRID", (0, 0), (-1, -1), 0.5, border_col),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
            ]
        )
    )
    story.extend([kpi_table, Spacer(1, 12)])

    if comparison:
        story.append(
            Paragraph(
                f"Comparison: {html.escape(comparison['file_a']['label'])} vs {html.escape(comparison['file_b']['label'])}",
                h2,
            )
        )
        ka = comparison["file_a"]["kpis"]
        kb = comparison["file_b"]["kpis"]
        d = comparison["deltas"]
        cmp_data = [
            ["Metric", comparison["file_a"]["label"], comparison["file_b"]["label"], "Delta"],
            ["Total Invoices", f"{ka['total_invoices']:,}", f"{kb['total_invoices']:,}", f"{d['invoice_count_delta']:+,} ({d['invoice_count_pct']:+.1f}%)"],
            ["Total Value (USD)", _fmt_currency(ka["total_value_usd"]), _fmt_currency(kb["total_value_usd"]), f"{d['value_usd_delta']:+,.2f} ({d['value_usd_pct']:+.1f}%)"],
            [">90 Days Value (USD)", _fmt_currency(ka["over_90_value_usd"]), _fmt_currency(kb["over_90_value_usd"]), f"{d['over_90_value_delta']:+,.2f}"],
        ]
        ct = Table(cmp_data, colWidths=[2.5 * inch, 2.5 * inch, 2.5 * inch, 2.5 * inch])
        ct.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), forest),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("GRID", (0, 0), (-1, -1), 0.5, border_col),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, zebra_col]),
                    ("FONTSIZE", (0, 0), (-1, -1), 9),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.extend([ct, Spacer(1, 10)])

    story.append(Paragraph("Ageing Bucket Summary", h2))
    b_data = [["Ageing Bucket", "Invoice Count", "Amount (USD)", "% Share"]] + [
        [b["bucket"], f"{b['count']:,}", _fmt_currency(b["amount_usd"]), f"{b['pct']:.2f}%"]
        for b in summary["aging_buckets"]
    ]
    bt = Table(b_data, colWidths=[3.5 * inch, 2.0 * inch, 2.5 * inch, 2.0 * inch])
    bt.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), forest),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
                ("GRID", (0, 0), (-1, -1), 0.5, border_col),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, zebra_col]),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.extend([bt, Spacer(1, 10)])

    story.append(Paragraph("Category Exposure (Top 15)", h2))
    c_data = [["Category", "Invoice Count", "Amount (USD)", "% Share"]] + [
        [c["category"], f"{c['count']:,}", _fmt_currency(c["amount_usd"]), f"{c['pct']:.2f}%"]
        for c in summary["category_exposure"][:15]
    ]
    cat_t = Table(c_data, colWidths=[4.2 * inch, 1.8 * inch, 2.2 * inch, 1.8 * inch])
    cat_t.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), pine),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
                ("GRID", (0, 0), (-1, -1), 0.5, border_col),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, zebra_col]),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(cat_t)

    doc.build(story)
    return buf.getvalue()
