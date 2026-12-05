"""PDF (ReportLab + Matplotlib Agg) and Excel-compatible CSV report generation."""

from __future__ import annotations

import csv
import io
from datetime import datetime, timezone
from pathlib import Path
from xml.sax.saxutils import escape

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.models import AIAnalysis, GeneratedReport, MetricPoint, MonitoringSession
from app.schemas.reports import GeneratedReportResponse, ReportListResponse
from app.services.session_service import SessionNotFoundError

CORAL_HEX = "#F26444"
EMERALD_HEX = "#10B981"
SLATE_HEX = "#334155"
PDF_DISCLAIMER = (
    "Educational & Experimental System Notice: PulseSense AI is not a certified "
    "medical device. SpO2 is an experimental estimate and outputs must not be used "
    "for medical diagnosis or treatment."
)


class ReportNotFoundError(LookupError):
    """Raised when a requested report ID or backing file does not exist."""


def _fmt_metric(value: float | None, suffix: str = "", decimals: int = 1) -> str:
    """Format an optional numeric metric cleanly without fabricating values."""
    if value is None:
        return "N/A (Unavailable / Suppressed)"
    return f"{value:.{decimals}f}{suffix}"


def _render_vitals_chart(metrics: list[MetricPoint]) -> io.BytesIO:
    """Render Chart 1: Heart Rate (BPM) and SpO2 Estimate (%) over elapsed time."""
    fig, ax1 = plt.subplots(figsize=(7.2, 2.7), dpi=150)
    try:
        valid_hr = [(m.elapsed_sec, m.bpm) for m in metrics if m.is_valid and m.bpm is not None]
        valid_spo2 = [
            (m.elapsed_sec, m.spo2) for m in metrics if m.is_valid and m.spo2 is not None
        ]

        ax1.set_title("Heart Rate (BPM) & Experimental SpO2 Estimate (%)", fontsize=10, fontweight="bold", color="#0F172A")
        ax1.set_xlabel("Elapsed Time (s)", fontsize=8.5, color=SLATE_HEX)
        ax1.set_ylabel("Heart Rate (BPM)", fontsize=8.5, color=CORAL_HEX)
        ax1.grid(True, linestyle="--", alpha=0.35, color="#CBD5E1")

        if valid_hr:
            xs, ys = zip(*valid_hr)
            ax1.plot(xs, ys, color=CORAL_HEX, linewidth=1.8, marker="o", markersize=2.5, label="BPM")
            ax1.tick_params(axis="y", labelcolor=CORAL_HEX, labelsize=8)
        else:
            ax1.text(
                0.5,
                0.5,
                "No valid BPM/SpO2 points recorded in this session",
                ha="center",
                va="center",
                transform=ax1.transAxes,
                fontsize=9,
                color=SLATE_HEX,
            )

        ax2 = ax1.twinx()
        ax2.set_ylabel("SpO2 Est. (%)", fontsize=8.5, color=EMERALD_HEX)
        ax2.set_ylim(85, 101)
        ax2.tick_params(axis="y", labelcolor=EMERALD_HEX, labelsize=8)

        if valid_spo2:
            xs2, ys2 = zip(*valid_spo2)
            ax2.plot(
                xs2,
                ys2,
                color=EMERALD_HEX,
                linewidth=1.6,
                linestyle="-",
                marker="s",
                markersize=2.3,
                label="SpO2 (Exp.)",
            )

        ax1.tick_params(axis="x", labelsize=8)
        fig.tight_layout()

        buf = io.BytesIO()
        fig.savefig(buf, format="png", dpi=150)
        buf.seek(0)
        return buf
    finally:
        plt.close(fig)


def _render_sqi_chart(metrics: list[MetricPoint]) -> io.BytesIO:
    """Render Chart 2: Signal Quality Index (SQI %) with 50% and 80% thresholds."""
    fig, ax = plt.subplots(figsize=(7.2, 2.5), dpi=150)
    try:
        ax.set_title("Signal Quality Index (SQI %) Over Session", fontsize=10, fontweight="bold", color="#0F172A")
        ax.set_xlabel("Elapsed Time (s)", fontsize=8.5, color=SLATE_HEX)
        ax.set_ylabel("SQI (%)", fontsize=8.5, color=SLATE_HEX)
        ax.set_ylim(0, 105)
        ax.grid(True, linestyle="--", alpha=0.35, color="#CBD5E1")

        ax.axhline(80.0, color=EMERALD_HEX, linestyle="--", linewidth=1.1, label="Optimal (80%)")
        ax.axhline(50.0, color="#F59E0B", linestyle="--", linewidth=1.1, label="Acceptable (50%)")

        if metrics:
            xs = [m.elapsed_sec for m in metrics]
            ys = [m.sqi for m in metrics]
            ax.plot(xs, ys, color=SLATE_HEX, linewidth=1.7, label="SQI")
        else:
            ax.text(
                0.5,
                0.5,
                "No metric samples recorded",
                ha="center",
                va="center",
                transform=ax.transAxes,
                fontsize=9,
                color=SLATE_HEX,
            )

        ax.legend(loc="lower right", fontsize=7.5, frameon=True)
        ax.tick_params(labelsize=8)
        fig.tight_layout()

        buf = io.BytesIO()
        fig.savefig(buf, format="png", dpi=150)
        buf.seek(0)
        return buf
    finally:
        plt.close(fig)


def _to_report_response(row: GeneratedReport) -> GeneratedReportResponse:
    """Build schema response including resolved filename."""
    return GeneratedReportResponse(
        id=row.id,
        session_id=row.session_id,
        report_format=row.report_format,
        language=row.language,
        file_path=row.file_path,
        file_name=Path(row.file_path).name,
        file_size_bytes=row.file_size_bytes,
        included_ai_analysis_id=row.included_ai_analysis_id,
        created_at=row.created_at,
    )


class ReportService:
    """Generates, lists, serves, and deletes PDF and CSV session reports."""

    def generate_report(
        self,
        db: Session,
        session_id: str,
        report_format: str = "pdf",
        language: str = "en",
        include_ai_analysis: bool = True,
    ) -> GeneratedReportResponse:
        """Generate a PDF or CSV report for a session and persist metadata in SQLite."""
        session_obj = db.get(MonitoringSession, session_id)
        if session_obj is None:
            raise SessionNotFoundError(f"Session '{session_id}' not found.")

        metrics = db.scalars(
            select(MetricPoint)
            .where(MetricPoint.session_id == session_id)
            .order_by(MetricPoint.timestamp_ms.asc())
        ).all()

        exports_dir = settings.EXPORTS_DIR
        exports_dir.mkdir(parents=True, exist_ok=True)
        short_id = session_id[:8]
        ts_tag = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S_%f")

        included_ai: AIAnalysis | None = None
        if report_format == "pdf" and include_ai_analysis:
            included_ai = db.scalar(
                select(AIAnalysis)
                .where(
                    AIAnalysis.session_id == session_id,
                    AIAnalysis.language == language,
                )
                .order_by(AIAnalysis.created_at.desc())
                .limit(1)
            )
            if included_ai is None:
                included_ai = db.scalar(
                    select(AIAnalysis)
                    .where(AIAnalysis.session_id == session_id)
                    .order_by(AIAnalysis.created_at.desc())
                    .limit(1)
                )

        if report_format == "csv":
            out_path = exports_dir / f"pulsesense_session_{short_id}_{ts_tag}.csv"
            self._write_csv(out_path=out_path, metrics=metrics)
        elif report_format == "pdf":
            out_path = exports_dir / f"pulsesense_report_{short_id}_{ts_tag}.pdf"
            self._write_pdf(
                out_path=out_path,
                session_obj=session_obj,
                metrics=metrics,
                ai_analysis=included_ai,
            )
        else:
            raise ValueError(f"Unsupported report_format '{report_format}'.")

        file_size = out_path.stat().st_size
        record = GeneratedReport(
            session_id=session_id,
            report_format=report_format,
            language=language,
            file_path=str(out_path),
            file_size_bytes=file_size,
            included_ai_analysis_id=included_ai.id if included_ai is not None else None,
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        return _to_report_response(record)

    def _write_csv(self, out_path: Path, metrics: list[MetricPoint]) -> None:
        """Write UTF-8 BOM CSV compatible with Microsoft Excel on Windows."""
        headers = [
            "elapsed_sec",
            "timestamp_ms",
            "bpm",
            "spo2_estimate",
            "hrv_rmssd",
            "ibi_ms",
            "perfusion_index",
            "sqi",
            "finger_detected",
            "is_valid",
            "signal_state",
        ]
        with out_path.open("w", encoding="utf-8-sig", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(headers)
            for m in metrics:
                writer.writerow(
                    [
                        m.elapsed_sec,
                        m.timestamp_ms,
                        m.bpm if m.bpm is not None else "",
                        m.spo2 if m.spo2 is not None else "",
                        m.hrv_rmssd if m.hrv_rmssd is not None else "",
                        m.ibi_ms if m.ibi_ms is not None else "",
                        m.perfusion_index if m.perfusion_index is not None else "",
                        m.sqi,
                        m.finger_detected,
                        m.is_valid,
                        m.signal_state,
                    ]
                )

    def _write_pdf(
        self,
        out_path: Path,
        session_obj: MonitoringSession,
        metrics: list[MetricPoint],
        ai_analysis: AIAnalysis | None,
    ) -> None:
        """Render a clean A4 ReportLab PDF with KPI summary, charts, AI notes, and disclaimer."""
        doc = SimpleDocTemplate(
            str(out_path),
            pagesize=A4,
            leftMargin=16 * mm,
            rightMargin=16 * mm,
            topMargin=14 * mm,
            bottomMargin=14 * mm,
        )
        styles = getSampleStyleSheet()
        title_style = ParagraphStyle(
            "PulseTitle",
            parent=styles["Heading1"],
            fontSize=16,
            textColor=colors.white,
            spaceAfter=2,
        )
        subtitle_style = ParagraphStyle(
            "PulseSubtitle",
            parent=styles["Normal"],
            fontSize=9,
            textColor=colors.HexColor("#F8FAFC"),
        )
        section_style = ParagraphStyle(
            "PulseSection",
            parent=styles["Heading2"],
            fontSize=11.5,
            textColor=colors.HexColor("#0F172A"),
            spaceBefore=8,
            spaceAfter=4,
        )
        body_style = ParagraphStyle(
            "PulseBody",
            parent=styles["Normal"],
            fontSize=9.2,
            leading=13,
            textColor=colors.HexColor("#1E293B"),
        )
        disclaimer_style = ParagraphStyle(
            "PulseDisclaimer",
            parent=styles["Normal"],
            fontSize=8.3,
            leading=11.5,
            textColor=colors.HexColor("#7C2D12"),
        )

        story = []

        # Header banner
        banner_table = Table(
            [
                [Paragraph("PulseSense AI — Monitoring Session Report", title_style)],
                [
                    Paragraph(
                        f"Session: {escape(session_obj.title)} | Mode: {escape(session_obj.source_mode)} | Status: {escape(session_obj.status)}",
                        subtitle_style,
                    )
                ],
                [
                    Paragraph(
                        f"Started (UTC): {session_obj.started_at.isoformat()} | Duration: {session_obj.duration_sec:.1f}s",
                        subtitle_style,
                    )
                ],
            ],
            colWidths=[178 * mm],
        )
        banner_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#1E293B")),
                    ("LINEABOVE", (0, 0), (-1, 0), 3, colors.HexColor(CORAL_HEX)),
                    ("LEFTPADDING", (0, 0), (-1, -1), 10),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                    ("TOPPADDING", (0, 0), (-1, 0), 8),
                    ("BOTTOMPADDING", (0, -1), (-1, -1), 8),
                ]
            )
        )
        story.append(banner_table)
        story.append(Spacer(1, 6 * mm))

        # KPI Summary Table
        story.append(Paragraph("Session Summary Metrics", section_style))
        valid_ratio_str = (
            f"{session_obj.valid_sample_ratio * 100:.1f}%"
            if session_obj.valid_sample_ratio is not None
            else "N/A"
        )
        kpi_rows = [
            ["Metric", "Value", "Metric", "Value"],
            [
                "Average Heart Rate",
                _fmt_metric(session_obj.avg_bpm, " BPM", 1),
                "Min / Max BPM",
                (
                    f"{session_obj.min_bpm:.1f} / {session_obj.max_bpm:.1f} BPM"
                    if session_obj.min_bpm is not None and session_obj.max_bpm is not None
                    else "N/A"
                ),
            ],
            [
                "Avg SpO2 (Experimental)",
                _fmt_metric(session_obj.avg_spo2, "%", 1),
                "Avg HRV (RMSSD)",
                _fmt_metric(session_obj.avg_hrv_rmssd, " ms", 2),
            ],
            [
                "Avg Perfusion Index",
                _fmt_metric(session_obj.avg_perfusion_index, "%", 3),
                "Avg SQI / Valid Ratio",
                f"{_fmt_metric(session_obj.avg_sqi, '%', 1)} ({valid_ratio_str})",
            ],
        ]
        kpi_table = Table(kpi_rows, colWidths=[42 * mm, 47 * mm, 42 * mm, 47 * mm])
        kpi_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F1F5F9")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(kpi_table)
        story.append(Spacer(1, 5 * mm))

        # Embedded Charts
        vitals_buf = _render_vitals_chart(metrics)
        sqi_buf = _render_sqi_chart(metrics)

        story.append(Paragraph("Physiological & Signal Quality Trends", section_style))
        story.append(Image(vitals_buf, width=176 * mm, height=66 * mm))
        story.append(Spacer(1, 3 * mm))
        story.append(Image(sqi_buf, width=176 * mm, height=61 * mm))
        story.append(Spacer(1, 4 * mm))

        # AI Analysis Section (strictly real saved analysis or explicit non-existence notice)
        story.append(Paragraph("AI Analysis Summary", section_style))
        if ai_analysis is not None:
            meta_line = (
                f"Provider: {escape(ai_analysis.provider)} | Model: {escape(ai_analysis.model)} "
                f"| Type: {escape(ai_analysis.analysis_type)} | Language: {escape(ai_analysis.language)}"
            )
            story.append(Paragraph(f"<i>{meta_line}</i>", body_style))
            story.append(Spacer(1, 2 * mm))
            safe_text = escape(ai_analysis.response_markdown).replace("\n", "<br/>")
            story.append(Paragraph(safe_text, body_style))
        else:
            story.append(
                Paragraph(
                    "No AI analysis has been generated for this session yet.",
                    body_style,
                )
            )

        story.append(Spacer(1, 6 * mm))

        # Prominent boxed disclaimer
        disclaimer_box = Table([[Paragraph(escape(PDF_DISCLAIMER), disclaimer_style)]], colWidths=[178 * mm])
        disclaimer_box.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#FFF7ED")),
                    ("BOX", (0, 0), (-1, -1), 1.0, colors.HexColor(CORAL_HEX)),
                    ("LEFTPADDING", (0, 0), (-1, -1), 8),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                    ("TOPPADDING", (0, 0), (-1, -1), 6),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ]
            )
        )
        story.append(disclaimer_box)

        doc.build(story)

    def list_reports(
        self,
        db: Session,
        session_id: str | None = None,
        limit: int = 50,
    ) -> ReportListResponse:
        """List generated reports ordered newest first."""
        filters = []
        if session_id:
            filters.append(GeneratedReport.session_id == session_id)

        rows = db.scalars(
            select(GeneratedReport)
            .where(*filters)
            .order_by(GeneratedReport.created_at.desc())
            .limit(limit)
        ).all()
        items = [_to_report_response(r) for r in rows]
        return ReportListResponse(reports=items, total=len(items))

    def get_report_for_download(self, db: Session, report_id: str) -> tuple[GeneratedReport, Path]:
        """Locate report DB row and verify its backing file exists on disk."""
        row = db.get(GeneratedReport, report_id)
        if row is None:
            raise ReportNotFoundError(f"Report '{report_id}' not found.")

        file_path = Path(row.file_path)
        if not file_path.is_file():
            raise ReportNotFoundError(f"Report file missing on disk for '{report_id}'.")

        return row, file_path

    def delete_report(self, db: Session, report_id: str) -> None:
        """Delete generated report file (if present) and remove DB record."""
        row = db.get(GeneratedReport, report_id)
        if row is None:
            raise ReportNotFoundError(f"Report '{report_id}' not found.")

        file_path = Path(row.file_path)
        if file_path.exists():
            file_path.unlink(missing_ok=True)

        db.delete(row)
        db.commit()
