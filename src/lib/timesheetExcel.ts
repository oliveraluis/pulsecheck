import type ExcelJS from 'exceljs';
import type { TenantReportConfig } from '../types';
import type { CollaboratorMonthlyReport } from './timesheetEngine';

function sanitizeFileSegment(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
}

function makeUniqueSheetName(base: string, used: Set<string>): string {
  const cleaned = base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\\/*?:[\]]/g, '')
    .trim()
    .slice(0, 31);
  let candidate = cleaned || 'Hoja';
  let idx = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = `_${idx}`;
    candidate = `${cleaned.slice(0, 31 - suffix.length)}${suffix}`;
    idx += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function triggerExcelDownload(buffer: ArrayBuffer, fileName: string): void {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const BLUE_HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF4472C4' },
};

const HOLIDAY_RED_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFFF0000' },
};

const LEAVE_GREEN_HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF00875A' },
};

const WEEKEND_DARK_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF333F4F' },
};

const REGULAR_HOURS_GREEN_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFC6EFCE' },
};

const OVERTIME_HOURS_YELLOW_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFFFE699' },
};

const WHITE_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFFFFFFF' },
};

const ROW_BOTTOM_BORDER: Partial<ExcelJS.Borders> = {
  bottom: { style: 'thin', color: { argb: 'FF8EA9DB' } },
};

const CAL_CELL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF4472C4' } },
  bottom: { style: 'thin', color: { argb: 'FF4472C4' } },
  left: { style: 'thin', color: { argb: 'FF4472C4' } },
  right: { style: 'thin', color: { argb: 'FF4472C4' } },
};

/**
 * Populates a single collaborator monthly worksheet matching the exact consultancy Excel layout:
 * - Columns A-H: Detail table with royal blue header (#4472C4), bold white font, AutoFilter, thin light-blue row dividers
 * - Column I: Clean visual spacer
 * - Columns J-P: Monthly week-by-week calendar (Mon-Sun):
 *   - Row 1 (J1:P1 merged): Month name in bold blue with thin blue frame
 *   - Odd rows: Day numbers (Blue #4472C4 weekdays, Red #FF0000 paid holidays, Emerald #00875A paid leaves, Dark Navy #333F4F weekends)
 *   - Even rows: Daily rounded hours (Soft Green #C6EFCE regular/paid holiday/vacation, Soft Amber #FFE699 overtime, White 0 weekends)
 */
function populateCollaboratorSheet(
  ws: ExcelJS.Worksheet,
  report: CollaboratorMonthlyReport,
  config: TenantReportConfig
): void {
  const labels = config.columnLabels;

  ws.views = [{ state: 'frozen', ySplit: 1 }];

  // Column widths
  const widths = [
    12, // A: Fecha
    16, // B: Chapter / Equipo
    20, // C: Chapter Lead / Gestor
    18, // D: Squad / Proyecto
    17, // E: Tipo de Registro
    11, // F: Duración
    19, // G: Actividad
    30, // H: Observaciones / Comentarios
    3,  // I: Spacer
    6,  // J: Lun
    6,  // K: Mar
    6,  // L: Mié
    6,  // M: Jue
    6,  // N: Vie
    6,  // O: Sáb
    6,  // P: Dom
  ];
  widths.forEach((width, idx) => {
    ws.getColumn(idx + 1).width = width;
  });

  // Row 1: Table header (A1:H1)
  const headers = [
    'Fecha',
    labels.chapter,
    labels.chapterLead,
    labels.squad,
    labels.recordType,
    labels.duration,
    labels.activity,
    labels.notes,
  ];
  const headerRow = ws.getRow(1);
  headerRow.height = 22;

  headers.forEach((title, idx) => {
    const cell = ws.getCell(1, idx + 1);
    cell.value = title;
    cell.fill = BLUE_HEADER_FILL;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: idx === 0 || idx === 5 ? 'center' : 'left',
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF2F5597' } },
      bottom: { style: 'medium', color: { argb: 'FF2F5597' } },
    };
  });

  ws.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: 8 },
  };

  // Detail rows (starting Row 2)
  report.detailRows.forEach((row, idx) => {
    const rNum = idx + 2;
    const xlRow = ws.getRow(rNum);
    xlRow.height = 19;

    const values: Array<string | number> = [
      row.dateDisplay,
      row.chapter,
      row.chapterLead,
      row.squad,
      row.recordType,
      row.duration,
      row.activity,
      row.notes,
    ];

    values.forEach((val, cIdx) => {
      const cell = ws.getCell(rNum, cIdx + 1);
      cell.value = val;
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1F2937' } };
      cell.border = ROW_BOTTOM_BORDER;
      if (cIdx === 0) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (cIdx === 5) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.numFmt = '0.##';
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    });
  });

  // Right-side Calendar Matrix (Columns J=10 .. P=16)
  ws.mergeCells(1, 10, 1, 16);
  const monthCell = ws.getCell(1, 10);
  monthCell.value = report.monthLabel;
  monthCell.fill = WHITE_FILL;
  monthCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF2F5597' } };
  monthCell.alignment = { vertical: 'middle', horizontal: 'center' };
  for (let c = 10; c <= 16; c += 1) {
    ws.getCell(1, c).border = {
      top: { style: 'thin', color: { argb: 'FF4472C4' } },
      bottom: { style: 'thin', color: { argb: 'FF4472C4' } },
      left: c === 10 ? { style: 'thin', color: { argb: 'FF4472C4' } } : undefined,
      right: c === 16 ? { style: 'thin', color: { argb: 'FF4472C4' } } : undefined,
    };
  }

  let calRowCursor = 2;
  for (const week of report.calendarWeeks) {
    const dayRowNum = calRowCursor;
    const hrsRowNum = calRowCursor + 1;
    ws.getRow(dayRowNum).height = 19;
    ws.getRow(hrsRowNum).height = 19;

    week.forEach((cell, dowIdx) => {
      const col = 10 + dowIdx;
      const dayCell = ws.getCell(dayRowNum, col);
      const hrsCell = ws.getCell(hrsRowNum, col);

      if (cell.dayNumber === null) {
        return;
      }

      dayCell.value = cell.dayNumber;
      dayCell.alignment = { vertical: 'middle', horizontal: 'center' };
      dayCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      dayCell.border = CAL_CELL_BORDER;

      if (cell.status === 'holiday') {
        dayCell.fill = HOLIDAY_RED_FILL;
      } else if (cell.status === 'leave') {
        dayCell.fill = LEAVE_GREEN_HEADER_FILL;
      } else if (cell.status === 'weekend') {
        dayCell.fill = WEEKEND_DARK_FILL;
      } else {
        dayCell.fill = BLUE_HEADER_FILL;
      }

      hrsCell.value = cell.hours;
      hrsCell.numFmt = '0.##';
      hrsCell.alignment = { vertical: 'middle', horizontal: 'center' };
      hrsCell.border = CAL_CELL_BORDER;

      if (cell.hours > report.standardDailyHours) {
        hrsCell.fill = OVERTIME_HOURS_YELLOW_FILL;
        hrsCell.font = { name: 'Calibri', size: 10, bold: false, color: { argb: 'FF7F6000' } };
      } else if (cell.hours > 0) {
        hrsCell.fill = REGULAR_HOURS_GREEN_FILL;
        hrsCell.font = { name: 'Calibri', size: 10, bold: false, color: { argb: 'FF006100' } };
      } else {
        hrsCell.fill = WHITE_FILL;
        hrsCell.font = { name: 'Calibri', size: 10, bold: false, color: { argb: 'FF1F2937' } };
      }
    });

    calRowCursor += 2;
  }

  // Compact monthly summary block directly below the calendar
  const summaryStart = calRowCursor + 1;
  ws.mergeCells(summaryStart, 10, summaryStart, 16);
  const sumHeader = ws.getCell(summaryStart, 10);
  sumHeader.value = `${report.member.displayName} · Jornada ${report.standardDailyHours}h`;
  sumHeader.fill = BLUE_HEADER_FILL;
  sumHeader.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
  sumHeader.alignment = { vertical: 'middle', horizontal: 'center' };

  const summaryPairs: Array<[string, number]> = [
    ['Regulares (inc. feriados)', report.totals.regularHours],
    ['Horas Extras', report.totals.overtimeHours],
    ['Total Mes (h)', report.totals.totalHours],
    ['Feriados Pagados (días)', report.totals.holidayDays],
    ['Vacaciones / Perm. (días)', report.totals.leaveDays],
  ];

  summaryPairs.forEach(([label, val], idx) => {
    const r = summaryStart + 1 + idx;
    ws.mergeCells(r, 10, r, 14);
    ws.mergeCells(r, 15, r, 16);
    const lblCell = ws.getCell(r, 10);
    const valCell = ws.getCell(r, 15);
    lblCell.value = label;
    lblCell.font = { name: 'Calibri', size: 9, bold: idx === 2, color: { argb: 'FF1F2937' } };
    lblCell.alignment = { vertical: 'middle', horizontal: 'left' };
    valCell.value = val;
    valCell.numFmt = '0.##';
    valCell.font = { name: 'Calibri', size: 9, bold: idx === 2, color: { argb: 'FF1F4E79' } };
    valCell.alignment = { vertical: 'middle', horizontal: 'right' };
    for (let c = 10; c <= 16; c += 1) {
      ws.getCell(r, c).border = ROW_BOTTOM_BORDER;
    }
  });
}

/**
 * Exports a monthly styled Excel (.xlsx) for 1 specific collaborator OR N selected collaborators:
 * - 1 collaborator: single sheet named "MM_YYYY" (e.g. "10_2026") matching the exact consultancy format
 * - N collaborators (>1): "Resumen_MM_YYYY" sheet first + 1 full formatted sheet per selected collaborator
 */
export async function exportMonthlyCollaboratorsExcel(
  reports: CollaboratorMonthlyReport[],
  config: TenantReportConfig,
  tenantName: string
): Promise<void> {
  if (reports.length === 0) return;

  const excelModule = await import('exceljs');
  const Excel = (excelModule as unknown as { default?: typeof ExcelJS }).default || excelModule;
  const wb = new Excel.Workbook();
  wb.creator = `${tenantName} — PulseCheck`;
  wb.created = new Date();

  const first = reports[0];
  const monthCode = `${String(first.month1To12).padStart(2, '0')}_${first.year}`;
  const usedNames = new Set<string>();

  if (reports.length === 1) {
    const ws = wb.addWorksheet(makeUniqueSheetName(monthCode, usedNames));
    populateCollaboratorSheet(ws, first, config);

    const buffer = await wb.xlsx.writeBuffer();
    const fileName = `${sanitizeFileSegment(tenantName)}_${sanitizeFileSegment(
      first.member.displayName
    )}_${monthCode}.xlsx`;
    triggerExcelDownload(buffer as ArrayBuffer, fileName);
    return;
  }

  // Multi-collaborator workbook: Consolidated Summary sheet + 1 styled sheet per selected collaborator
  const labels = config.columnLabels;
  const summaryWs = wb.addWorksheet(makeUniqueSheetName(`Resumen_${monthCode}`, usedNames));
  summaryWs.views = [{ state: 'frozen', ySplit: 3 }];

  summaryWs.mergeCells('A1:K1');
  const titleCell = summaryWs.getCell('A1');
  titleCell.value = `${tenantName} — Reporte Mensual (${first.monthLabel} ${first.year}) · ${reports.length} colaboradores`;
  titleCell.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF1F4E79' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  summaryWs.getRow(1).height = 24;

  const sumHeaders = [
    'Colaborador',
    labels.chapter,
    labels.chapterLead,
    labels.squad,
    'Jornada (h)',
    'Días Lab.',
    'Feriados Pag.',
    'Vacac. / Perm.',
    'Horas Regulares',
    'Horas Extras',
    'Total Horas',
  ];

  const sumColWidths = [24, 16, 20, 18, 12, 11, 13, 14, 16, 13, 13];
  sumColWidths.forEach((w, idx) => {
    summaryWs.getColumn(idx + 1).width = w;
  });

  summaryWs.getRow(3).height = 22;
  sumHeaders.forEach((h, idx) => {
    const cell = summaryWs.getCell(3, idx + 1);
    cell.value = h;
    cell.fill = BLUE_HEADER_FILL;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: idx >= 4 ? 'center' : 'left' };
  });

  let totWorked = 0;
  let totHol = 0;
  let totLeave = 0;
  let totReg = 0;
  let totOver = 0;
  let totAll = 0;

  reports.forEach((rep, idx) => {
    const r = 4 + idx;
    summaryWs.getRow(r).height = 19;
    totWorked += rep.totals.workedDays;
    totHol += rep.totals.holidayDays;
    totLeave += rep.totals.leaveDays;
    totReg += rep.totals.regularHours;
    totOver += rep.totals.overtimeHours;
    totAll += rep.totals.totalHours;

    const vals: Array<string | number> = [
      rep.member.displayName,
      rep.chapter,
      rep.chapterLead,
      rep.squad,
      rep.standardDailyHours,
      rep.totals.workedDays,
      rep.totals.holidayDays,
      rep.totals.leaveDays,
      rep.totals.regularHours,
      rep.totals.overtimeHours,
      rep.totals.totalHours,
    ];
    vals.forEach((v, cIdx) => {
      const cell = summaryWs.getCell(r, cIdx + 1);
      cell.value = v;
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1F2937' } };
      cell.border = ROW_BOTTOM_BORDER;
      if (cIdx >= 4) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.numFmt = '0.##';
      }
    });
  });

  const totalRowNum = 4 + reports.length;
  summaryWs.getRow(totalRowNum).height = 21;
  const totalVals: Array<string | number> = [
    `TOTAL (${reports.length} colaboradores)`,
    '',
    '',
    '',
    '',
    totWorked,
    totHol,
    totLeave,
    Number(totReg.toFixed(2)),
    Number(totOver.toFixed(2)),
    Number(totAll.toFixed(2)),
  ];
  totalVals.forEach((v, cIdx) => {
    const cell = summaryWs.getCell(totalRowNum, cIdx + 1);
    cell.value = v;
    cell.fill = REGULAR_HOURS_GREEN_FILL;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF006100' } };
    if (cIdx >= 5) {
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.numFmt = '0.##';
    }
  });

  // 1 individual sheet per selected collaborator with the exact table + colored calendar format
  for (const rep of reports) {
    const parts = rep.member.displayName.trim().split(/\s+/);
    const shortName =
      parts.length >= 2 ? `${parts[0]}_${parts[1].slice(0, 3)}` : parts[0] || 'Colab';
    const tabName = makeUniqueSheetName(`${shortName}_${monthCode}`, usedNames);
    const ws = wb.addWorksheet(tabName);
    populateCollaboratorSheet(ws, rep, config);
  }

  const buffer = await wb.xlsx.writeBuffer();
  const fileName = `${sanitizeFileSegment(tenantName)}_reporte_${reports.length}_colaboradores_${monthCode}.xlsx`;
  triggerExcelDownload(buffer as ArrayBuffer, fileName);
}
