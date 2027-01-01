import type {
  AttendanceRecord,
  ConsultoraTenant,
  DailyActivityEntry,
  EmployeeRecord,
  HolidayItem,
  LeaveRequest,
  RecordType,
  TeamMember,
  TenantReportConfig,
} from '../types';

export const DEFAULT_ACTIVITY_CATALOG: string[] = [
  'Desarrollo',
  'Reuniones',
  'Análisis',
  'QA / Pruebas',
  'Soporte / Pase a producción',
  'Documentación',
  'Gestión',
];

export const DEFAULT_TENANT_REPORT_CONFIG: TenantReportConfig = {
  roundingToleranceMinutes: 15,
  overtimeStepHours: 0.5,
  lunchBreakMinutes: 60,
  columnLabels: {
    chapter: 'Chapter / Equipo',
    chapterLead: 'Chapter Lead / Gestor',
    squad: 'Squad / Proyecto',
    recordType: 'Tipo de Registro',
    duration: 'Duración',
    activity: 'Actividad',
    notes: 'Observaciones / Comentarios',
  },
  activityCatalog: [...DEFAULT_ACTIVITY_CATALOG],
  customHolidays: [],
};

// Feriados nacionales oficiales del Perú (D. Leg. N° 713 y leyes vigentes) para 2026 y 2027
export const PERU_OFFICIAL_HOLIDAYS: HolidayItem[] = [
  // 2026
  { date: '2026-01-01', name: 'Año Nuevo', scope: 'peru_oficial' },
  { date: '2026-04-02', name: 'Jueves Santo', scope: 'peru_oficial' },
  { date: '2026-04-03', name: 'Viernes Santo', scope: 'peru_oficial' },
  { date: '2026-05-01', name: 'Día del Trabajo', scope: 'peru_oficial' },
  { date: '2026-06-07', name: 'Batalla de Arica y Día de la Bandera', scope: 'peru_oficial' },
  { date: '2026-06-29', name: 'San Pedro y San Pablo', scope: 'peru_oficial' },
  { date: '2026-07-23', name: 'Día de la Fuerza Aérea del Perú', scope: 'peru_oficial' },
  { date: '2026-07-28', name: 'Fiestas Patrias', scope: 'peru_oficial' },
  { date: '2026-07-29', name: 'Fiestas Patrias', scope: 'peru_oficial' },
  { date: '2026-08-06', name: 'Batalla de Junín', scope: 'peru_oficial' },
  { date: '2026-08-30', name: 'Santa Rosa de Lima', scope: 'peru_oficial' },
  { date: '2026-10-08', name: 'Combate de Angamos', scope: 'peru_oficial' },
  { date: '2026-11-01', name: 'Día de Todos los Santos', scope: 'peru_oficial' },
  { date: '2026-12-08', name: 'Inmaculada Concepción', scope: 'peru_oficial' },
  { date: '2026-12-09', name: 'Batalla de Ayacucho', scope: 'peru_oficial' },
  { date: '2026-12-25', name: 'Navidad', scope: 'peru_oficial' },
  // 2027
  { date: '2027-01-01', name: 'Año Nuevo', scope: 'peru_oficial' },
  { date: '2027-03-25', name: 'Jueves Santo', scope: 'peru_oficial' },
  { date: '2027-03-26', name: 'Viernes Santo', scope: 'peru_oficial' },
  { date: '2027-05-01', name: 'Día del Trabajo', scope: 'peru_oficial' },
  { date: '2027-06-07', name: 'Batalla de Arica y Día de la Bandera', scope: 'peru_oficial' },
  { date: '2027-06-29', name: 'San Pedro y San Pablo', scope: 'peru_oficial' },
  { date: '2027-07-23', name: 'Día de la Fuerza Aérea del Perú', scope: 'peru_oficial' },
  { date: '2027-07-28', name: 'Fiestas Patrias', scope: 'peru_oficial' },
  { date: '2027-07-29', name: 'Fiestas Patrias', scope: 'peru_oficial' },
  { date: '2027-08-06', name: 'Batalla de Junín', scope: 'peru_oficial' },
  { date: '2027-08-30', name: 'Santa Rosa de Lima', scope: 'peru_oficial' },
  { date: '2027-10-08', name: 'Combate de Angamos', scope: 'peru_oficial' },
  { date: '2027-11-01', name: 'Día de Todos los Santos', scope: 'peru_oficial' },
  { date: '2027-12-08', name: 'Inmaculada Concepción', scope: 'peru_oficial' },
  { date: '2027-12-09', name: 'Batalla de Ayacucho', scope: 'peru_oficial' },
  { date: '2027-12-25', name: 'Navidad', scope: 'peru_oficial' },
];

export const SPANISH_MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export function getEffectiveReportConfig(tenant?: ConsultoraTenant): TenantReportConfig {
  const raw = tenant?.reportConfig;
  if (!raw) {
    return {
      ...DEFAULT_TENANT_REPORT_CONFIG,
      columnLabels: { ...DEFAULT_TENANT_REPORT_CONFIG.columnLabels },
      activityCatalog: [...DEFAULT_TENANT_REPORT_CONFIG.activityCatalog],
      customHolidays: [],
    };
  }
  return {
    roundingToleranceMinutes:
      typeof raw.roundingToleranceMinutes === 'number' && raw.roundingToleranceMinutes >= 0
        ? raw.roundingToleranceMinutes
        : DEFAULT_TENANT_REPORT_CONFIG.roundingToleranceMinutes,
    overtimeStepHours:
      typeof raw.overtimeStepHours === 'number' && raw.overtimeStepHours > 0
        ? raw.overtimeStepHours
        : DEFAULT_TENANT_REPORT_CONFIG.overtimeStepHours,
    lunchBreakMinutes:
      typeof raw.lunchBreakMinutes === 'number' && raw.lunchBreakMinutes >= 0
        ? raw.lunchBreakMinutes
        : DEFAULT_TENANT_REPORT_CONFIG.lunchBreakMinutes,
    columnLabels: {
      ...DEFAULT_TENANT_REPORT_CONFIG.columnLabels,
      ...(raw.columnLabels || {}),
    },
    activityCatalog:
      Array.isArray(raw.activityCatalog) && raw.activityCatalog.length > 0
        ? raw.activityCatalog
        : [...DEFAULT_ACTIVITY_CATALOG],
    customHolidays: Array.isArray(raw.customHolidays) ? raw.customHolidays : [],
  };
}

export function getAllHolidays(config: TenantReportConfig): HolidayItem[] {
  const map = new Map<string, HolidayItem>();
  for (const h of PERU_OFFICIAL_HOLIDAYS) {
    map.set(h.date, h);
  }
  for (const custom of config.customHolidays || []) {
    if (custom?.date && custom?.name) {
      map.set(custom.date, {
        date: custom.date,
        name: custom.name,
        scope: 'consultora',
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function getHolidaysForMonth(
  year: number,
  month1To12: number,
  config: TenantReportConfig
): HolidayItem[] {
  const prefix = `${year}-${String(month1To12).padStart(2, '0')}-`;
  return getAllHolidays(config).filter((h) => h.date.startsWith(prefix));
}

export function toIsoDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIsoToDisplayDate(isoDate: string): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function parseDateLabelToIso(dateLabel: string, fallbackIso?: string): string {
  const trimmed = (dateLabel || '').trim();
  const dmy = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  if (fallbackIso) {
    const parsed = new Date(fallbackIso);
    if (!Number.isNaN(parsed.getTime())) return toIsoDateKey(parsed);
  }
  return toIsoDateKey(new Date());
}

export function formatHoursEs(hours: number): string {
  const rounded = Math.round(hours * 100) / 100;
  if (Number.isInteger(rounded)) return String(rounded);
  return String(rounded).replace('.', ',');
}

export function getDefaultActivitiesForShift(standardDailyHours = 8): DailyActivityEntry[] {
  const cleanShift = Math.max(4, Math.min(12, Number(standardDailyHours) || 8));
  const meetings = 0.5;
  const dev = Math.max(0.5, Number((cleanShift - meetings).toFixed(2)));
  return [
    {
      activity: 'Desarrollo',
      hours: dev,
      recordType: 'Regular',
      notes: 'Desarrollo',
    },
    {
      activity: 'Reuniones',
      hours: meetings,
      recordType: 'Regular',
      notes: 'Reuniones',
    },
  ];
}

export function resolveCollaboratorProfile(
  member: TeamMember,
  employee?: EmployeeRecord
): {
  chapter: string;
  chapterLead: string;
  squad: string;
  standardDailyHours: number;
  defaultActivities: DailyActivityEntry[];
} {
  const standardDailyHours =
    employee?.standardDailyHours || member.standardDailyHours || 8;
  const chapter = employee?.chapter || member.chapter || 'Backend';
  const chapterLead = employee?.chapterLead || member.chapterLead || 'Wilber Carrasco';
  const squad = employee?.squad || member.squad || member.project || 'Los Ardiles';
  const defaultActivities =
    (employee?.defaultActivities && employee.defaultActivities.length > 0
      ? employee.defaultActivities
      : member.defaultActivities && member.defaultActivities.length > 0
        ? member.defaultActivities
        : getDefaultActivitiesForShift(standardDailyHours));

  return {
    chapter,
    chapterLead,
    squad,
    standardDailyHours,
    defaultActivities,
  };
}

export interface RoundedHoursCalculation {
  exactMinutes: number;
  netWorkedMinutes: number;
  roundedHours: number;
  regularHours: number;
  overtimeHours: number;
  snappedToStandard: boolean;
  usedStandardSuggestionForShortTest: boolean;
}

/**
 * Dual-precision engine:
 * - Preserves exact durationSeconds in audit logs.
 * - Produces clean rounded hours (8h, 9h, +0.5h steps) for HR reports and Excel exports.
 */
export function calculateRoundedDayHours(
  exactDurationSeconds: number,
  standardDailyHours: number,
  config: TenantReportConfig
): RoundedHoursCalculation {
  const shift = Math.max(4, Math.min(12, Number(standardDailyHours) || 8));
  const exactMinutes = Math.max(0, Math.round(exactDurationSeconds / 60));
  const step = Math.max(0.25, Math.min(1, config.overtimeStepHours || 0.5));
  const tolerance = Math.max(0, Math.min(60, config.roundingToleranceMinutes || 15));
  const lunch = Math.max(0, Math.min(120, config.lunchBreakMinutes || 60));

  // If the user is testing a quick check-in/check-out (< 30 min), suggest standard shift cleanly
  if (exactMinutes < 30) {
    return {
      exactMinutes,
      netWorkedMinutes: exactMinutes,
      roundedHours: shift,
      regularHours: shift,
      overtimeHours: 0,
      snappedToStandard: true,
      usedStandardSuggestionForShortTest: true,
    };
  }

  // Subtract configured lunch break for full-day shifts (> 6 hours gross)
  const netWorkedMinutes =
    exactMinutes >= 360 ? Math.max(60, exactMinutes - lunch) : exactMinutes;
  const standardMinutes = shift * 60;

  if (Math.abs(netWorkedMinutes - standardMinutes) <= tolerance) {
    return {
      exactMinutes,
      netWorkedMinutes,
      roundedHours: shift,
      regularHours: shift,
      overtimeHours: 0,
      snappedToStandard: true,
      usedStandardSuggestionForShortTest: false,
    };
  }

  const rawHours = netWorkedMinutes / 60;
  const roundedHours = Math.max(step, Math.round(rawHours / step) * step);
  const regularHours = Math.min(shift, roundedHours);
  const overtimeHours = Math.max(0, Number((roundedHours - shift).toFixed(2)));

  return {
    exactMinutes,
    netWorkedMinutes,
    roundedHours: Number(roundedHours.toFixed(2)),
    regularHours: Number(regularHours.toFixed(2)),
    overtimeHours,
    snappedToStandard: false,
    usedStandardSuggestionForShortTest: false,
  };
}

export function scaleActivitiesToTotalHours(
  template: DailyActivityEntry[],
  targetTotalHours: number,
  standardDailyHours: number,
  isWorkedHoliday = false
): DailyActivityEntry[] {
  const base =
    template.length > 0 ? template : getDefaultActivitiesForShift(standardDailyHours);
  const cleanTarget = Math.max(0.5, Number(targetTotalHours) || standardDailyHours);
  const shift = Math.max(4, Number(standardDailyHours) || 8);

  const regularBudget = isWorkedHoliday ? 0 : Math.min(shift, cleanTarget);
  const overtimeBudget = isWorkedHoliday
    ? cleanTarget
    : Math.max(0, Number((cleanTarget - shift).toFixed(2)));

  const templateSum = base.reduce((acc, item) => acc + Math.max(0, Number(item.hours || 0)), 0);
  const entries: DailyActivityEntry[] = [];

  if (regularBudget > 0) {
    let remaining = regularBudget;
    base.forEach((item, idx) => {
      const isLast = idx === base.length - 1;
      const proportional =
        templateSum > 0 ? (item.hours / templateSum) * regularBudget : regularBudget / base.length;
      const snapped = isLast
        ? Math.max(0, Number(remaining.toFixed(2)))
        : Math.max(0.5, Math.round(proportional * 2) / 2);
      const bounded = Math.min(remaining, snapped);
      remaining = Math.max(0, Number((remaining - bounded).toFixed(2)));
      if (bounded > 0) {
        entries.push({
          activity: item.activity,
          hours: bounded,
          recordType: 'Regular',
          notes: item.notes || item.activity,
        });
      }
    });
  }

  if (overtimeBudget > 0) {
    entries.push({
      activity: base[0]?.activity || 'Desarrollo',
      hours: overtimeBudget,
      recordType: isWorkedHoliday ? 'Feriado Laborado' : 'Horas Extras',
      notes: isWorkedHoliday ? 'Feriado laborado' : 'Extensión de jornada',
    });
  }

  return entries;
}

export function enumerateIsoDates(startIso: string, endIso: string): string[] {
  const result: string[] = [];
  const start = new Date(`${startIso}T12:00:00`);
  const end = new Date(`${endIso}T12:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return result;
  }
  const cursor = new Date(start);
  let guard = 0;
  while (cursor <= end && guard < 90) {
    result.push(toIsoDateKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
    guard += 1;
  }
  return result;
}

export function countBusinessDays(
  startIso: string,
  endIso: string,
  config: TenantReportConfig
): {
  totalDays: number;
  businessDays: number;
  skippedHolidays: HolidayItem[];
} {
  const dates = enumerateIsoDates(startIso, endIso);
  const holidayMap = new Map(getAllHolidays(config).map((h) => [h.date, h]));
  let businessDays = 0;
  const skippedHolidays: HolidayItem[] = [];

  for (const iso of dates) {
    const dt = new Date(`${iso}T12:00:00`);
    const dow = dt.getDay(); // 0=Sun, 6=Sat
    if (dow === 0 || dow === 6) continue;
    const holiday = holidayMap.get(iso);
    if (holiday) {
      skippedHolidays.push(holiday);
      continue;
    }
    businessDays += 1;
  }

  return {
    totalDays: dates.length,
    businessDays,
    skippedHolidays,
  };
}

export interface MonthlyDetailRow {
  isoDate: string;
  dateDisplay: string;
  memberId: string;
  memberName: string;
  chapter: string;
  chapterLead: string;
  squad: string;
  recordType: RecordType;
  duration: number;
  durationFormatted: string;
  activity: string;
  notes: string;
  sourceKind: 'attendance' | 'holiday' | 'leave';
}

export interface CalendarDayCell {
  dayNumber: number | null;
  isoDate: string | null;
  hours: number;
  status: 'regular' | 'overtime' | 'holiday' | 'leave' | 'weekend' | 'empty';
  label?: string;
}

export interface CollaboratorMonthlyReport {
  member: TeamMember;
  year: number;
  month1To12: number;
  monthLabel: string;
  chapter: string;
  chapterLead: string;
  squad: string;
  standardDailyHours: number;
  detailRows: MonthlyDetailRow[];
  calendarWeeks: CalendarDayCell[][];
  dailyHoursByDay: Record<number, number>;
  totals: {
    totalHours: number;
    regularHours: number;
    overtimeHours: number;
    workedDays: number;
    holidayDays: number;
    leaveDays: number;
  };
}

export function buildCollaboratorMonthlyReport(params: {
  member: TeamMember;
  employee?: EmployeeRecord;
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  year: number;
  month1To12: number;
  config: TenantReportConfig;
}): CollaboratorMonthlyReport {
  const { member, employee, attendance, leaves, year, month1To12, config } = params;
  const profile = resolveCollaboratorProfile(member, employee);
  const daysInMonth = new Date(year, month1To12, 0).getDate();
  const monthPrefix = `${year}-${String(month1To12).padStart(2, '0')}-`;

  const holidayMap = new Map(
    getHolidaysForMonth(year, month1To12, config).map((h) => [h.date, h])
  );

  // Index approved leave requests for this collaborator by ISO date
  const approvedLeaveByDate = new Map<string, LeaveRequest>();
  for (const lr of leaves) {
    if (lr.status !== 'aprobado') continue;
    if (lr.memberId !== member.id && lr.anonymizedId !== member.anonymizedId) continue;
    for (const iso of enumerateIsoDates(lr.startDate, lr.endDate)) {
      if (iso.startsWith(monthPrefix)) {
        approvedLeaveByDate.set(iso, lr);
      }
    }
  }

  // Index attendance records for this collaborator by ISO date
  const attendanceByDate = new Map<string, AttendanceRecord[]>();
  for (const rec of attendance) {
    if (rec.memberId !== member.id && rec.anonymizedId !== member.anonymizedId) continue;
    const iso = parseDateLabelToIso(rec.dateLabel, rec.checkInIso);
    if (!iso.startsWith(monthPrefix)) continue;
    const list = attendanceByDate.get(iso) || [];
    list.push(rec);
    attendanceByDate.set(iso, list);
  }

  const detailRows: MonthlyDetailRow[] = [];
  const dailyHoursByDay: Record<number, number> = {};
  const dayCellsByDay = new Map<number, CalendarDayCell>();

  let totalHours = 0;
  let regularHours = 0;
  let overtimeHours = 0;
  let workedDays = 0;
  let holidayDays = 0;
  let leaveDays = 0;

  for (let day = 1; day <= daysInMonth; day += 1) {
    const iso = `${monthPrefix}${String(day).padStart(2, '0')}`;
    const dt = new Date(`${iso}T12:00:00`);
    const dow = dt.getDay(); // 0=Sun, 6=Sat
    const isWeekend = dow === 0 || dow === 6;
    const holiday = holidayMap.get(iso);
    const leave = approvedLeaveByDate.get(iso);
    const dayRecords = attendanceByDate.get(iso) || [];

    if (dayRecords.length > 0) {
      let dayTotal = 0;
      const dayActivities: DailyActivityEntry[] = [];

      for (const rec of dayRecords) {
        if (rec.dailyActivities && rec.dailyActivities.length > 0) {
          for (const act of rec.dailyActivities) {
            const hrs = Number(act.hours || 0);
            if (hrs <= 0) continue;
            dayTotal += hrs;
            dayActivities.push(act);
          }
        } else {
          const calc =
            typeof rec.roundedHours === 'number' && rec.roundedHours > 0
              ? {
                  roundedHours: rec.roundedHours,
                  regularHours: Math.min(profile.standardDailyHours, rec.roundedHours),
                  overtimeHours: Math.max(
                    0,
                    Number((rec.roundedHours - profile.standardDailyHours).toFixed(2))
                  ),
                }
              : calculateRoundedDayHours(
                  rec.durationSeconds,
                  profile.standardDailyHours,
                  config
                );
          const scaled = scaleActivitiesToTotalHours(
            profile.defaultActivities,
            calc.roundedHours,
            profile.standardDailyHours,
            Boolean(holiday)
          );
          for (const act of scaled) {
            dayTotal += act.hours;
            dayActivities.push(act);
          }
        }
      }

      dayTotal = Number(dayTotal.toFixed(2));
      workedDays += 1;
      totalHours += dayTotal;
      const dayReg = holiday ? 0 : Math.min(profile.standardDailyHours, dayTotal);
      const dayOver = holiday
        ? dayTotal
        : Math.max(0, Number((dayTotal - profile.standardDailyHours).toFixed(2)));
      regularHours += dayReg;
      overtimeHours += dayOver;

      for (const act of dayActivities) {
        detailRows.push({
          isoDate: iso,
          dateDisplay: formatIsoToDisplayDate(iso),
          memberId: member.id,
          memberName: member.displayName,
          chapter: profile.chapter,
          chapterLead: profile.chapterLead,
          squad: profile.squad,
          recordType: holiday && act.recordType === 'Regular' ? 'Feriado Laborado' : act.recordType,
          duration: act.hours,
          durationFormatted: formatHoursEs(act.hours),
          activity: act.activity,
          notes: act.notes || act.activity,
          sourceKind: 'attendance',
        });
      }

      dailyHoursByDay[day] = dayTotal;
      dayCellsByDay.set(day, {
        dayNumber: day,
        isoDate: iso,
        hours: dayTotal,
        status: dayTotal > profile.standardDailyHours || holiday ? 'overtime' : 'regular',
        label: holiday ? `Feriado laborado (${holiday.name})` : undefined,
      });
    } else if (leave && !isWeekend && !holiday) {
      leaveDays += 1;
      const isPaidLeave = leave.type === 'Vacaciones' || leave.type === 'Descanso Médico';
      const paidHours = isPaidLeave ? profile.standardDailyHours : 0;
      dailyHoursByDay[day] = paidHours;
      regularHours += paidHours;
      totalHours += paidHours;
      const leaveRecordType: RecordType =
        leave.type === 'Vacaciones'
          ? 'Vacaciones'
          : leave.type === 'Descanso Médico'
            ? 'Descanso Médico'
            : 'Permiso';
      detailRows.push({
        isoDate: iso,
        dateDisplay: formatIsoToDisplayDate(iso),
        memberId: member.id,
        memberName: member.displayName,
        chapter: profile.chapter,
        chapterLead: profile.chapterLead,
        squad: profile.squad,
        recordType: leaveRecordType,
        duration: paidHours,
        durationFormatted: formatHoursEs(paidHours),
        activity: leave.type,
        notes: `${leave.reason} (Aprobado por ${leave.reviewedByName || leave.chapterLead})`,
        sourceKind: 'leave',
      });
      dayCellsByDay.set(day, {
        dayNumber: day,
        isoDate: iso,
        hours: paidHours,
        status: 'leave',
        label: `${leave.type} (${formatHoursEs(paidHours)}h)`,
      });
    } else if (holiday && !isWeekend) {
      // Official Peru & company holidays are PAID according to the collaborator's shift (8h or 9h)
      holidayDays += 1;
      const paidHolidayHours = profile.standardDailyHours;
      dailyHoursByDay[day] = paidHolidayHours;
      regularHours += paidHolidayHours;
      totalHours += paidHolidayHours;
      detailRows.push({
        isoDate: iso,
        dateDisplay: formatIsoToDisplayDate(iso),
        memberId: member.id,
        memberName: member.displayName,
        chapter: profile.chapter,
        chapterLead: profile.chapterLead,
        squad: profile.squad,
        recordType: 'Feriado',
        duration: paidHolidayHours,
        durationFormatted: formatHoursEs(paidHolidayHours),
        activity: 'Feriado',
        notes: `Feriado — ${holiday.name}`,
        sourceKind: 'holiday',
      });
      dayCellsByDay.set(day, {
        dayNumber: day,
        isoDate: iso,
        hours: paidHolidayHours,
        status: 'holiday',
        label: `${holiday.name} (Feriado pagado ${formatHoursEs(paidHolidayHours)}h)`,
      });
    } else {
      dailyHoursByDay[day] = 0;
      dayCellsByDay.set(day, {
        dayNumber: day,
        isoDate: iso,
        hours: 0,
        status: isWeekend ? 'weekend' : 'empty',
        label: holiday ? holiday.name : undefined,
      });
    }
  }

  // Build Monday-to-Sunday calendar grid (exactly like the consultancy Excel side-block)
  const firstDayDate = new Date(year, month1To12 - 1, 1);
  // Convert JS Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const startOffsetMon = (firstDayDate.getDay() + 6) % 7;
  const calendarWeeks: CalendarDayCell[][] = [];
  let currentWeek: CalendarDayCell[] = [];

  for (let i = 0; i < startOffsetMon; i += 1) {
    currentWeek.push({ dayNumber: null, isoDate: null, hours: 0, status: 'empty' });
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    currentWeek.push(
      dayCellsByDay.get(day) || {
        dayNumber: day,
        isoDate: `${monthPrefix}${String(day).padStart(2, '0')}`,
        hours: 0,
        status: 'empty',
      }
    );
    if (currentWeek.length === 7) {
      calendarWeeks.push(currentWeek);
      currentWeek = [];
    }
  }

  if (currentWeek.length > 0) {
    while (currentWeek.length < 7) {
      currentWeek.push({ dayNumber: null, isoDate: null, hours: 0, status: 'empty' });
    }
    calendarWeeks.push(currentWeek);
  }

  return {
    member,
    year,
    month1To12,
    monthLabel: SPANISH_MONTH_NAMES[month1To12 - 1] || String(month1To12),
    chapter: profile.chapter,
    chapterLead: profile.chapterLead,
    squad: profile.squad,
    standardDailyHours: profile.standardDailyHours,
    detailRows,
    calendarWeeks,
    dailyHoursByDay,
    totals: {
      totalHours: Number(totalHours.toFixed(2)),
      regularHours: Number(regularHours.toFixed(2)),
      overtimeHours: Number(overtimeHours.toFixed(2)),
      workedDays,
      holidayDays,
      leaveDays,
    },
  };
}

export interface GeneralMonthlyReport {
  year: number;
  month1To12: number;
  monthLabel: string;
  daysInMonth: number;
  collaborators: CollaboratorMonthlyReport[];
  totals: {
    totalHours: number;
    regularHours: number;
    overtimeHours: number;
    totalLeaveDays: number;
    holidayDays: number;
  };
}

export function buildGeneralMonthlyReport(params: {
  members: TeamMember[];
  employees: EmployeeRecord[];
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  year: number;
  month1To12: number;
  config: TenantReportConfig;
}): GeneralMonthlyReport {
  const { members, employees, attendance, leaves, year, month1To12, config } = params;
  const employeeByAnon = new Map(employees.map((e) => [e.anonymizedId, e]));
  const collaborators = members.map((member) =>
    buildCollaboratorMonthlyReport({
      member,
      employee: employeeByAnon.get(member.anonymizedId),
      attendance,
      leaves,
      year,
      month1To12,
      config,
    })
  );

  const daysInMonth = new Date(year, month1To12, 0).getDate();
  const holidaysInMonth = getHolidaysForMonth(year, month1To12, config).filter((h) => {
    const dow = new Date(`${h.date}T12:00:00`).getDay();
    return dow !== 0 && dow !== 6;
  }).length;

  return {
    year,
    month1To12,
    monthLabel: SPANISH_MONTH_NAMES[month1To12 - 1] || String(month1To12),
    daysInMonth,
    collaborators,
    totals: {
      totalHours: Number(
        collaborators.reduce((sum, c) => sum + c.totals.totalHours, 0).toFixed(2)
      ),
      regularHours: Number(
        collaborators.reduce((sum, c) => sum + c.totals.regularHours, 0).toFixed(2)
      ),
      overtimeHours: Number(
        collaborators.reduce((sum, c) => sum + c.totals.overtimeHours, 0).toFixed(2)
      ),
      totalLeaveDays: collaborators.reduce((sum, c) => sum + c.totals.leaveDays, 0),
      holidayDays: holidaysInMonth,
    },
  };
}
