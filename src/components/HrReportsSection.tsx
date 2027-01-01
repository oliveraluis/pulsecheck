import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  CheckSquare,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  Search,
  Settings2,
  Square,
  Trash2,
  Users,
} from 'lucide-react';
import {
  buildCollaboratorMonthlyReport,
  buildGeneralMonthlyReport,
  formatHoursEs,
  formatIsoToDisplayDate,
  getAllHolidays,
  getEffectiveReportConfig,
  SPANISH_MONTH_NAMES,
} from '../lib/timesheetEngine';
import { exportMonthlyCollaboratorsExcel } from '../lib/timesheetExcel';
import type {
  AttendanceRecord,
  ConsultoraTenant,
  EmployeeRecord,
  HolidayItem,
  LeaveRequest,
  TeamMember,
  TenantReportConfig,
} from '../types';

interface HrReportsSectionProps {
  tenant?: ConsultoraTenant;
  tenantName: string;
  members: TeamMember[];
  employees: EmployeeRecord[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  isAdminUser: boolean;
  onUpdateReportConfig?: (nextConfig: TenantReportConfig) => void;
}

type ReportTab = 'mensual' | 'config';
type SelectionScope = 'individual' | 'multiple';

export const HrReportsSection: React.FC<HrReportsSectionProps> = ({
  tenant,
  tenantName,
  members,
  employees,
  attendance,
  leaves,
  isAdminUser,
  onUpdateReportConfig,
}) => {
  const config = useMemo(() => getEffectiveReportConfig(tenant), [tenant]);

  // Default to October 2026 if seeded October 2026 attendance exists, else current month
  const defaultPeriod = useMemo(() => {
    const hasOct2026 = attendance.some(
      (a) => a.dateLabel.includes('/10/2026') || a.checkInIso.startsWith('2026-10')
    );
    if (hasOct2026) return { year: 2026, month: 10 };
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  }, [attendance]);

  const [activeTab, setActiveTab] = useState<ReportTab>('mensual');
  const [scope, setScope] = useState<SelectionScope>('individual');
  const [selectedYear, setSelectedYear] = useState<number>(defaultPeriod.year);
  const [selectedMonth, setSelectedMonth] = useState<number>(defaultPeriod.month);
  const [exporting, setExporting] = useState(false);

  const reportableMembers = useMemo(() => {
    const nonConsultant = new Set(['admin maestro / gerente']);
    const list = members.filter((m) => !nonConsultant.has(m.roleTitle.trim().toLowerCase()));
    return list.length > 0 ? list : members;
  }, [members]);

  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [selectedMultiIds, setSelectedMultiIds] = useState<string[]>([]);
  const [multiSearch, setMultiSearch] = useState('');

  // Keep default multi-selection synced with all reportable members initially
  useEffect(() => {
    setSelectedMultiIds((prev) => {
      const validIds = new Set(reportableMembers.map((m) => m.id));
      const kept = prev.filter((id) => validIds.has(id));
      if (kept.length > 0) return kept;
      return reportableMembers.map((m) => m.id);
    });
  }, [reportableMembers]);

  const effectiveMember = useMemo(() => {
    if (reportableMembers.length === 0) return null;
    return (
      reportableMembers.find((m) => m.id === selectedMemberId) ||
      reportableMembers.find((m) => m.isPrimaryDemoUser) ||
      reportableMembers[0]
    );
  }, [reportableMembers, selectedMemberId]);

  const employeeByAnon = useMemo(
    () => new Map(employees.map((e) => [e.anonymizedId, e])),
    [employees]
  );

  const specificReport = useMemo(() => {
    if (!effectiveMember) return null;
    return buildCollaboratorMonthlyReport({
      member: effectiveMember,
      employee: employeeByAnon.get(effectiveMember.anonymizedId),
      attendance,
      leaves,
      year: selectedYear,
      month1To12: selectedMonth,
      config,
    });
  }, [effectiveMember, employeeByAnon, attendance, leaves, selectedYear, selectedMonth, config]);

  const generalReport = useMemo(
    () =>
      buildGeneralMonthlyReport({
        members: reportableMembers,
        employees,
        attendance,
        leaves,
        year: selectedYear,
        month1To12: selectedMonth,
        config,
      }),
    [reportableMembers, employees, attendance, leaves, selectedYear, selectedMonth, config]
  );

  const filteredCollaboratorReports = useMemo(() => {
    const q = multiSearch.trim().toLowerCase();
    if (!q) return generalReport.collaborators;
    return generalReport.collaborators.filter(
      (c) =>
        c.member.displayName.toLowerCase().includes(q) ||
        c.chapter.toLowerCase().includes(q) ||
        c.chapterLead.toLowerCase().includes(q) ||
        c.squad.toLowerCase().includes(q)
    );
  }, [generalReport.collaborators, multiSearch]);

  const selectedMultiReports = useMemo(() => {
    const set = new Set(selectedMultiIds);
    return generalReport.collaborators.filter((c) => set.has(c.member.id));
  }, [generalReport.collaborators, selectedMultiIds]);

  const toggleMultiMember = (id: string) => {
    setSelectedMultiIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectAllFiltered = () => {
    const ids = new Set(selectedMultiIds);
    for (const c of filteredCollaboratorReports) ids.add(c.member.id);
    setSelectedMultiIds(Array.from(ids));
  };

  const clearMultiSelection = () => {
    setSelectedMultiIds([]);
  };

  const monthCode = `${String(selectedMonth).padStart(2, '0')}_${selectedYear}`;

  const handleExport = async () => {
    const toExport =
      scope === 'individual' ? (specificReport ? [specificReport] : []) : selectedMultiReports;
    if (toExport.length === 0) return;
    setExporting(true);
    try {
      await exportMonthlyCollaboratorsExcel(toExport, config, tenantName);
    } finally {
      setExporting(false);
    }
  };

  // Config editor local state
  const [draftConfig, setDraftConfig] = useState<TenantReportConfig>(config);
  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newHolidayName, setNewHolidayName] = useState('');
  const [newActivity, setNewActivity] = useState('');
  const [configSavedNotice, setConfigSavedNotice] = useState(false);

  const syncDraftFromConfig = () => {
    setDraftConfig({
      ...config,
      columnLabels: { ...config.columnLabels },
      activityCatalog: [...config.activityCatalog],
      customHolidays: [...config.customHolidays],
    });
    setConfigSavedNotice(false);
  };

  const allHolidaysForYear = useMemo(
    () =>
      getAllHolidays(activeTab === 'config' ? draftConfig : config).filter((h) =>
        h.date.startsWith(`${selectedYear}-`)
      ),
    [activeTab, draftConfig, config, selectedYear]
  );

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateReportConfig) return;
    onUpdateReportConfig(draftConfig);
    setConfigSavedNotice(true);
    window.setTimeout(() => setConfigSavedNotice(false), 3000);
  };

  const handleAddCustomHoliday = () => {
    if (!newHolidayDate || !newHolidayName.trim()) return;
    const item: HolidayItem = {
      date: newHolidayDate,
      name: newHolidayName.trim(),
      scope: 'consultora',
    };
    setDraftConfig((prev) => ({
      ...prev,
      customHolidays: [
        ...prev.customHolidays.filter((h) => h.date !== item.date),
        item,
      ].sort((a, b) => a.date.localeCompare(b.date)),
    }));
    setNewHolidayDate('');
    setNewHolidayName('');
  };

  const handleRemoveCustomHoliday = (date: string) => {
    setDraftConfig((prev) => ({
      ...prev,
      customHolidays: prev.customHolidays.filter((h) => h.date !== date),
    }));
  };

  const handleAddActivity = () => {
    const clean = newActivity.trim();
    if (!clean || draftConfig.activityCatalog.includes(clean)) return;
    setDraftConfig((prev) => ({
      ...prev,
      activityCatalog: [...prev.activityCatalog, clean],
    }));
    setNewActivity('');
  };

  const handleRemoveActivity = (name: string) => {
    if (draftConfig.activityCatalog.length <= 1) return;
    setDraftConfig((prev) => ({
      ...prev,
      activityCatalog: prev.activityCatalog.filter((a) => a !== name),
    }));
  };

  const labels = config.columnLabels;

  return (
    <section className="hidden md:block rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] overflow-hidden">
      {/* Header & Mode Switcher */}
      <div className="px-6 py-4 border-b border-[#DFE1E6] dark:border-[#38414A] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-[#0052CC] dark:text-[#579DFF]" />
            <h2 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              Reporte Mensual Excel (.xlsx) — 1 o N Colaboradores
            </h2>
          </div>
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
            Feriados pagados automáticamente según jornada (8h / 9h), formato idéntico al Excel con tabla detalle y calendario coloreado por hoja ({monthCode}).
          </p>
        </div>

        <div className="inline-flex items-center rounded-lg bg-[#F4F5F7] dark:bg-[#1D2125] p-1 border border-[#DFE1E6] dark:border-[#38414A] self-start lg:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab('mensual')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap ${
              activeTab === 'mensual'
                ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#172B4D] dark:text-[#B6C2CF] shadow-xs'
                : 'text-[#5E6C84] dark:text-[#8C9BAB]'
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            Reporte Mensual
          </button>
          {isAdminUser && onUpdateReportConfig && (
            <button
              type="button"
              onClick={() => {
                syncDraftFromConfig();
                setActiveTab('config');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap ${
                activeTab === 'config'
                  ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#172B4D] dark:text-[#B6C2CF] shadow-xs'
                  : 'text-[#5E6C84] dark:text-[#8C9BAB]'
              }`}
            >
              <Settings2 className="h-3.5 w-3.5" />
              Feriados y Formato
            </button>
          )}
        </div>
      </div>

      {/* Period, Scope & Export Bar */}
      <div className="px-6 py-3 bg-[#F4F5F7]/60 dark:bg-[#1D2125]/60 border-b border-[#DFE1E6] dark:border-[#38414A] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(Number(e.target.value))}
            aria-label="Mes del reporte"
            className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-1.5 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] min-h-[36px]"
          >
            {SPANISH_MONTH_NAMES.map((name, idx) => (
              <option key={name} value={idx + 1}>
                {name}
              </option>
            ))}
          </select>

          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            aria-label="Año del reporte"
            className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-1.5 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF] min-h-[36px]"
          >
            <option value={2026}>2026</option>
            <option value={2027}>2027</option>
          </select>

          {activeTab === 'mensual' && (
            <>
              <div className="inline-flex items-center rounded-md bg-[#FFFFFF] dark:bg-[#22272B] p-0.5 border border-[#DFE1E6] dark:border-[#38414A]">
                <button
                  type="button"
                  onClick={() => setScope('individual')}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition whitespace-nowrap ${
                    scope === 'individual'
                      ? 'bg-[#0052CC] dark:bg-[#579DFF] text-white dark:text-[#1D2125]'
                      : 'text-[#5E6C84] dark:text-[#8C9BAB]'
                  }`}
                >
                  1 Colaborador
                </button>
                <button
                  type="button"
                  onClick={() => setScope('multiple')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition whitespace-nowrap ${
                    scope === 'multiple'
                      ? 'bg-[#0052CC] dark:bg-[#579DFF] text-white dark:text-[#1D2125]'
                      : 'text-[#5E6C84] dark:text-[#8C9BAB]'
                  }`}
                >
                  <Users className="h-3 w-3" />
                  Elegir N ({selectedMultiReports.length})
                </button>
              </div>

              {scope === 'individual' && reportableMembers.length > 0 && (
                <select
                  value={effectiveMember?.id || ''}
                  onChange={(e) => setSelectedMemberId(e.target.value)}
                  aria-label="Colaborador"
                  className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-1.5 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] min-h-[36px] min-w-[215px]"
                >
                  {reportableMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName} ({m.standardDailyHours || 8}h · {m.chapter || 'Backend'})
                    </option>
                  ))}
                </select>
              )}
            </>
          )}
        </div>

        {activeTab === 'mensual' && (
          <button
            type="button"
            disabled={
              exporting ||
              (scope === 'individual' ? !specificReport : selectedMultiReports.length === 0)
            }
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#00875A] dark:bg-[#4BCE97] px-3.5 py-1.5 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[36px] disabled:opacity-50"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {scope === 'individual'
              ? `Exportar Excel (${monthCode}.xlsx)`
              : `Exportar Excel (${selectedMultiReports.length} ${
                  selectedMultiReports.length === 1 ? 'hoja' : 'hojas + resumen'
                })`}
          </button>
        )}
      </div>

      {/* MODE A: 1 COLLABORATOR PREVIEW (Exact Excel Layout: Royal Blue Table + Colored Calendar) */}
      {activeTab === 'mensual' && scope === 'individual' && specificReport && (
        <div className="p-6 space-y-5">
          {/* 4 KPI Strip */}
          <div className="grid grid-cols-4 gap-3">
            <div className="rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/50 dark:bg-[#1D2125]/50 p-3">
              <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">Horas Regulares (inc. feriados)</p>
              <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                {formatHoursEs(specificReport.totals.regularHours)} h
              </p>
              <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                Jornada base {specificReport.standardDailyHours} h/día
              </p>
            </div>
            <div className="rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/50 dark:bg-[#1D2125]/50 p-3">
              <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">Horas Extras</p>
              <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#974F0C] dark:text-[#F5CD47]">
                {formatHoursEs(specificReport.totals.overtimeHours)} h
              </p>
              <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                Total mes: {formatHoursEs(specificReport.totals.totalHours)} h
              </p>
            </div>
            <div className="rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/50 dark:bg-[#1D2125]/50 p-3">
              <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">Días Laborados</p>
              <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#0052CC] dark:text-[#579DFF]">
                {specificReport.totals.workedDays}
              </p>
              <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                {specificReport.chapter} · {specificReport.squad}
              </p>
            </div>
            <div className="rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/50 dark:bg-[#1D2125]/50 p-3">
              <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">Feriados Pagados / Vacac.</p>
              <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#00875A] dark:text-[#4BCE97]">
                {specificReport.totals.holidayDays} fer. · {specificReport.totals.leaveDays} vac.
              </p>
              <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                +{specificReport.standardDailyHours}h por feriado pagado
              </p>
            </div>
          </div>

          {/* Side-by-side Detail Table (8 cols) + Exact Excel Calendar Matrix (4 cols) */}
          <div className="grid grid-cols-12 gap-5 items-start">
            {/* Detail Table (Royal Blue Excel Header) */}
            <div className="col-span-12 xl:col-span-8 rounded-lg border border-[#4472C4]/40 overflow-hidden">
              <div className="max-h-[450px] overflow-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-[#4472C4] text-white text-[11px] font-semibold">
                    <tr>
                      <th className="py-2 px-3 whitespace-nowrap">Fecha</th>
                      <th className="py-2 px-2.5 whitespace-nowrap">{labels.chapter}</th>
                      <th className="py-2 px-2.5 whitespace-nowrap">{labels.chapterLead}</th>
                      <th className="py-2 px-2.5 whitespace-nowrap">{labels.squad}</th>
                      <th className="py-2 px-2.5 whitespace-nowrap">{labels.recordType}</th>
                      <th className="py-2 px-2.5 whitespace-nowrap text-center">{labels.duration}</th>
                      <th className="py-2 px-2.5 whitespace-nowrap">{labels.activity}</th>
                      <th className="py-2 px-3 whitespace-nowrap">{labels.notes}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#8EA9DB]/50 dark:divide-[#38414A]">
                    {specificReport.detailRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={8}
                          className="py-8 text-center text-[#5E6C84] dark:text-[#8C9BAB]"
                        >
                          No hay registros para {specificReport.monthLabel} {specificReport.year}.
                        </td>
                      </tr>
                    ) : (
                      specificReport.detailRows.map((row, idx) => (
                        <tr
                          key={`${row.isoDate}-${idx}`}
                          className="hover:bg-[#F4F5F7]/60 dark:hover:bg-[#2C333A]/50"
                        >
                          <td className="py-1.5 px-3 font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF] whitespace-nowrap">
                            {row.dateDisplay}
                          </td>
                          <td className="py-1.5 px-2.5 text-[#5E6C84] dark:text-[#8C9BAB] whitespace-nowrap">
                            {row.chapter}
                          </td>
                          <td className="py-1.5 px-2.5 text-[#5E6C84] dark:text-[#8C9BAB] whitespace-nowrap">
                            {row.chapterLead}
                          </td>
                          <td className="py-1.5 px-2.5 text-[#5E6C84] dark:text-[#8C9BAB] whitespace-nowrap">
                            {row.squad}
                          </td>
                          <td className="py-1.5 px-2.5 font-medium whitespace-nowrap">
                            <span
                              className={
                                row.recordType === 'Feriado'
                                  ? 'text-[#DE350B] dark:text-[#F87168] font-semibold'
                                  : row.recordType === 'Horas Extras' || row.recordType === 'Feriado Laborado'
                                    ? 'text-[#974F0C] dark:text-[#F5CD47] font-semibold'
                                    : row.recordType === 'Vacaciones' ||
                                        row.recordType === 'Permiso' ||
                                        row.recordType === 'Descanso Médico'
                                      ? 'text-[#00875A] dark:text-[#4BCE97] font-semibold'
                                      : 'text-[#172B4D] dark:text-[#B6C2CF]'
                              }
                            >
                              {row.recordType}
                            </span>
                          </td>
                          <td className="py-1.5 px-2.5 text-center font-mono font-semibold tabular-nums text-[#172B4D] dark:text-[#B6C2CF] whitespace-nowrap">
                            {row.durationFormatted}
                          </td>
                          <td className="py-1.5 px-2.5 text-[#172B4D] dark:text-[#B6C2CF] whitespace-nowrap">
                            {row.activity}
                          </td>
                          <td className="py-1.5 px-3 text-[#5E6C84] dark:text-[#8C9BAB] max-w-[180px] truncate">
                            {row.notes}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Right Side: Exact Excel-Styled Monthly Calendar Preview */}
            <div className="col-span-12 xl:col-span-4 space-y-2.5">
              <div className="rounded-lg border border-[#4472C4] bg-[#FFFFFF] dark:bg-[#1D2125] overflow-hidden">
                {/* Framed Month Header */}
                <div className="py-2 text-center border-b border-[#4472C4] bg-[#FFFFFF] dark:bg-[#22272B]">
                  <span className="text-sm font-bold text-[#2F5597] dark:text-[#579DFF]">
                    {specificReport.monthLabel}
                  </span>
                  <span className="ml-2 font-mono text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                    ({monthCode})
                  </span>
                </div>

                {/* Week-by-Week Rows (Matching Screenshot Colors) */}
                <div className="p-2 space-y-0.5">
                  {specificReport.calendarWeeks.map((week, wIdx) => (
                    <div key={wIdx}>
                      {/* Day Numbers Row */}
                      <div className="grid grid-cols-7">
                        {week.map((cell, cIdx) => {
                          if (cell.dayNumber === null) {
                            return <div key={`d-${wIdx}-${cIdx}`} className="h-6" />;
                          }
                          const dayBg =
                            cell.status === 'holiday'
                              ? 'bg-[#FF0000] text-white'
                              : cell.status === 'leave'
                                ? 'bg-[#00875A] text-white'
                                : cell.status === 'weekend'
                                  ? 'bg-[#333F4F] text-white'
                                  : 'bg-[#4472C4] text-white';
                          return (
                            <div
                              key={`d-${wIdx}-${cIdx}`}
                              title={cell.label}
                              className={`h-6 flex items-center justify-center font-mono text-xs font-bold tabular-nums border border-[#4472C4]/40 ${dayBg}`}
                            >
                              {cell.dayNumber}
                            </div>
                          );
                        })}
                      </div>

                      {/* Daily Rounded Hours Row */}
                      <div className="grid grid-cols-7">
                        {week.map((cell, cIdx) => {
                          if (cell.dayNumber === null) {
                            return <div key={`h-${wIdx}-${cIdx}`} className="h-6" />;
                          }
                          const hrsBg =
                            cell.hours > specificReport.standardDailyHours
                              ? 'bg-[#FFE699] text-[#7F6000] font-semibold'
                              : cell.hours > 0
                                ? 'bg-[#C6EFCE] text-[#006100] font-semibold'
                                : 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#172B4D] dark:text-[#B6C2CF]';
                          return (
                            <div
                              key={`h-${wIdx}-${cIdx}`}
                              title={
                                cell.label
                                  ? `${cell.label}`
                                  : `${formatHoursEs(cell.hours)} h`
                              }
                              className={`h-6 flex items-center justify-center font-mono text-xs tabular-nums border border-[#4472C4]/40 ${hrsBg}`}
                            >
                              {formatHoursEs(cell.hours)}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Compact Visual Legend */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] px-1">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#C6EFCE] border border-[#006100]/30" />
                  Regular / Feriado ({specificReport.standardDailyHours}h)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#FF0000]" />
                  Feriado pagado
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#FFE699] border border-[#7F6000]/30" />
                  Extras
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-[#333F4F]" />
                  Fin de semana
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODE B: MULTI-COLLABORATOR SELECTOR (1..N Selected Collaborators -> Multi-Sheet Styled Excel) */}
      {activeTab === 'mensual' && scope === 'multiple' && (
        <div className="space-y-0">
          <div className="px-6 py-3 border-b border-[#DFE1E6] dark:border-[#38414A] flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="h-3.5 w-3.5 text-[#5E6C84] dark:text-[#8C9BAB] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={multiSearch}
                onChange={(e) => setMultiSearch(e.target.value)}
                placeholder="Buscar colaborador, chapter o squad…"
                className="w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] pl-8 pr-3 py-1.5 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
              />
            </div>

            <div className="flex items-center gap-3 text-xs">
              <span className="font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                {selectedMultiReports.length} de {generalReport.collaborators.length} seleccionados
              </span>
              <button
                type="button"
                onClick={selectAllFiltered}
                className="text-[#0052CC] dark:text-[#579DFF] font-medium hover:underline"
              >
                Seleccionar todos
              </button>
              <button
                type="button"
                onClick={clearMultiSelection}
                className="text-[#5E6C84] dark:text-[#8C9BAB] hover:underline"
              >
                Limpiar
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DFE1E6] dark:border-[#38414A] bg-[#4472C4] text-white font-semibold">
                  <th className="py-2.5 px-4 w-10 text-center">Inc.</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Colaborador</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">{labels.chapter}</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">{labels.chapterLead}</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">{labels.squad}</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Jornada</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Regulares</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Extras</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Fer. Pag.</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-right">Total Horas</th>
                  <th className="py-2.5 px-4 whitespace-nowrap text-right">Vista</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DFE1E6] dark:divide-[#38414A]">
                {filteredCollaboratorReports.map((c) => {
                  const checked = selectedMultiIds.includes(c.member.id);
                  return (
                    <tr
                      key={c.member.id}
                      onClick={() => toggleMultiMember(c.member.id)}
                      className={`cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[#0052CC]/4 dark:bg-[#579DFF]/8 hover:bg-[#0052CC]/8 dark:hover:bg-[#579DFF]/12'
                          : 'hover:bg-[#F4F5F7]/60 dark:hover:bg-[#2C333A]/50 opacity-70'
                      }`}
                    >
                      <td className="py-2.5 px-4 text-center">
                        {checked ? (
                          <CheckSquare className="h-4 w-4 text-[#0052CC] dark:text-[#579DFF] inline" />
                        ) : (
                          <Square className="h-4 w-4 text-[#5E6C84] dark:text-[#8C9BAB] inline" />
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-[#172B4D] dark:text-[#B6C2CF] whitespace-nowrap">
                        {c.member.displayName}
                      </td>
                      <td className="py-2.5 px-3 text-[#5E6C84] dark:text-[#8C9BAB] whitespace-nowrap">
                        {c.chapter}
                      </td>
                      <td className="py-2.5 px-3 text-[#5E6C84] dark:text-[#8C9BAB] whitespace-nowrap">
                        {c.chapterLead}
                      </td>
                      <td className="py-2.5 px-3 text-[#5E6C84] dark:text-[#8C9BAB] whitespace-nowrap">
                        {c.squad}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                        {c.standardDailyHours} h
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                        {formatHoursEs(c.totals.regularHours)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#974F0C] dark:text-[#F5CD47]">
                        {formatHoursEs(c.totals.overtimeHours)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#00875A] dark:text-[#4BCE97]">
                        {c.totals.holidayDays}d ({c.totals.holidayDays * c.standardDailyHours}h)
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                        {formatHoursEs(c.totals.totalHours)} h
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedMemberId(c.member.id);
                            setScope('individual');
                          }}
                          className="text-[#0052CC] dark:text-[#579DFF] font-medium hover:underline"
                        >
                          Ver hoja
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="px-6 py-2.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] border-t border-[#DFE1E6] dark:border-[#38414A]">
            Al exportar {selectedMultiReports.length > 1 ? `los ${selectedMultiReports.length} colaboradores seleccionados` : 'el colaborador seleccionado'}, el archivo Excel incluirá {selectedMultiReports.length > 1 ? 'una pestaña Resumen y una pestaña individual con tabla detalle + calendario coloreado por cada persona.' : `una pestaña ${monthCode} idéntica al formato oficial.`}
          </p>
        </div>
      )}

      {/* TAB 2: TENANT HOLIDAYS & REPORT FORMAT CONFIG */}
      {activeTab === 'config' && isAdminUser && onUpdateReportConfig && (
        <form onSubmit={handleSaveConfig} className="p-6 space-y-6 text-xs">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-5">
              <div>
                <h3 className="font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                  Reglas de redondeo para reportes de {tenantName}
                </h3>
                <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                  Evita horas truncas (ej. 7h 53m se reporta como 8h). El Audit Log siempre conserva el segundo exacto.
                </p>
                <div className="mt-3 grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                      Tolerancia (± min)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={45}
                      value={draftConfig.roundingToleranceMinutes}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          roundingToleranceMinutes: Number(e.target.value) || 0,
                        })
                      }
                      className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-2.5 py-2 font-mono text-[#172B4D] dark:text-[#B6C2CF]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                      Paso extras (h)
                    </label>
                    <select
                      value={draftConfig.overtimeStepHours}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          overtimeStepHours: Number(e.target.value) || 0.5,
                        })
                      }
                      className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-2.5 py-2 font-mono text-[#172B4D] dark:text-[#B6C2CF]"
                    >
                      <option value={0.5}>0.5 h (30 min)</option>
                      <option value={1}>1.0 h (hora entera)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                      Refrigerio (min)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={draftConfig.lunchBreakMinutes}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          lunchBreakMinutes: Number(e.target.value) || 0,
                        })
                      }
                      className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-2.5 py-2 font-mono text-[#172B4D] dark:text-[#B6C2CF]"
                    />
                  </div>
                </div>
              </div>

              <div>
                <h3 className="font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                  Encabezados adaptables del Excel por consultora
                </h3>
                <div className="mt-2.5 grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">Columna Equipo</label>
                    <input
                      type="text"
                      value={draftConfig.columnLabels.chapter}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          columnLabels: { ...draftConfig.columnLabels, chapter: e.target.value },
                        })
                      }
                      className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-2.5 py-1.5 text-[#172B4D] dark:text-[#B6C2CF]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">Columna Líder</label>
                    <input
                      type="text"
                      value={draftConfig.columnLabels.chapterLead}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          columnLabels: { ...draftConfig.columnLabels, chapterLead: e.target.value },
                        })
                      }
                      className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-2.5 py-1.5 text-[#172B4D] dark:text-[#B6C2CF]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">Columna Proyecto</label>
                    <input
                      type="text"
                      value={draftConfig.columnLabels.squad}
                      onChange={(e) =>
                        setDraftConfig({
                          ...draftConfig,
                          columnLabels: { ...draftConfig.columnLabels, squad: e.target.value },
                        })
                      }
                      className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-2.5 py-1.5 text-[#172B4D] dark:text-[#B6C2CF]"
                    />
                  </div>
                </div>
              </div>

              <div>
                <h3 className="font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                  Catálogo de actividades permitidas
                </h3>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {draftConfig.activityCatalog.map((act) => (
                    <span
                      key={act}
                      className="inline-flex items-center gap-1 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-2.5 py-1 text-[11px] text-[#172B4D] dark:text-[#B6C2CF]"
                    >
                      {act}
                      {draftConfig.activityCatalog.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveActivity(act)}
                          className="text-[#5E6C84] hover:text-[#DE350B] dark:hover:text-[#F87168]"
                          aria-label={`Eliminar ${act}`}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    value={newActivity}
                    onChange={(e) => setNewActivity(e.target.value)}
                    placeholder="Nueva actividad (ej. Arquitectura)"
                    className="flex-1 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-2.5 py-1.5 text-[#172B4D] dark:text-[#B6C2CF]"
                  />
                  <button
                    type="button"
                    onClick={handleAddActivity}
                    className="inline-flex items-center gap-1 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-1.5 font-medium text-[#172B4D] dark:text-[#B6C2CF]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Agregar
                  </button>
                </div>
              </div>
            </div>

            {/* Official Peru Holidays + Custom Consultora Holidays */}
            <div className="lg:col-span-5 space-y-3">
              <div>
                <h3 className="font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                  Feriados pagados automáticos ({selectedYear})
                </h3>
                <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                  Cada feriado en día laborable suma automáticamente 8h o 9h según la jornada del colaborador.
                </p>
              </div>

              <div className="flex gap-2">
                <input
                  type="date"
                  value={newHolidayDate}
                  onChange={(e) => setNewHolidayDate(e.target.value)}
                  className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-2 py-1.5 font-mono text-[#172B4D] dark:text-[#B6C2CF]"
                />
                <input
                  type="text"
                  value={newHolidayName}
                  onChange={(e) => setNewHolidayName(e.target.value)}
                  placeholder="Ej: Aniversario consultora"
                  className="flex-1 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-2.5 py-1.5 text-[#172B4D] dark:text-[#B6C2CF]"
                />
                <button
                  type="button"
                  onClick={handleAddCustomHoliday}
                  className="inline-flex items-center gap-1 rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-3 py-1.5 font-medium text-white dark:text-[#1D2125]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="max-h-56 overflow-y-auto rounded-lg border border-[#DFE1E6] dark:border-[#38414A] divide-y divide-[#DFE1E6] dark:divide-[#38414A]">
                {allHolidaysForYear.map((h) => (
                  <div
                    key={h.date}
                    className="px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                        {formatIsoToDisplayDate(h.date)}
                      </span>
                      <span className="ml-2 text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                        {h.name}
                      </span>
                    </div>
                    {h.scope === 'consultora' ? (
                      <button
                        type="button"
                        onClick={() => handleRemoveCustomHoliday(h.date)}
                        className="text-[#DE350B] dark:text-[#F87168] hover:underline shrink-0"
                      >
                        Quitar
                      </button>
                    ) : (
                      <span className="text-[10px] text-[#0052CC] dark:text-[#579DFF] shrink-0">
                        Perú oficial
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-[#DFE1E6] dark:border-[#38414A] flex items-center justify-between">
            {configSavedNotice ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#00875A] dark:text-[#4BCE97]">
                <Check className="h-4 w-4" />
                Configuración guardada y aplicada a los reportes de {tenantName}.
              </span>
            ) : (
              <span className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                Los cambios solo afectan a {tenantName} (aislamiento multi-tenant).
              </span>
            )}
            <button
              type="submit"
              className="rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[38px]"
            >
              Guardar formato y feriados
            </button>
          </div>
        </form>
      )}
    </section>
  );
};
