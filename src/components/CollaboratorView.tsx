import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Clock,
  Fingerprint,
  Laptop,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { formatDuration } from '../lib/firestoreService';
import { formatHoursEs, formatIsoToDisplayDate } from '../lib/timesheetEngine';
import type { TrustedDeviceRecord } from '../lib/deviceAuth';
import type {
  AttendanceRecord,
  AuditStatus,
  LeaveRequest,
  LeaveStatus,
  SiteLocation,
  TeamMember,
} from '../types';

interface CollaboratorViewProps {
  member: TeamMember | null;
  attendance: AttendanceRecord[];
  leaves?: LeaveRequest[];
  sites: SiteLocation[];
  defaultSiteOptions?: string[];
  selectedSiteLabel: string;
  trustedDevice?: TrustedDeviceRecord | null;
  onUnlinkTrustedDevice?: () => void;
  onSelectSiteLabel: (label: string) => void;
  onTriggerClock: (action: 'check_in' | 'check_out') => void;
  onOpenJustification: () => void;
  onOpenLeaveRequest?: () => void;
  loading: boolean;
}

const DEFAULT_SCENARIOS = APP_CONFIG.defaultSiteOptions;
const MOBILE_INITIAL_RECORDS = 5;

function auditStatusLabel(status: AuditStatus): { label: string; colorClass: string } {
  switch (status) {
    case 'verificado':
      return { label: 'Verificado', colorClass: 'text-[#00875A] dark:text-[#4BCE97]' };
    case 'ajustado_aprobado':
      return { label: 'Ajustado', colorClass: 'text-[#0052CC] dark:text-[#579DFF]' };
    case 'en_revision':
      return { label: 'En revisión', colorClass: 'text-[#FF991F] dark:text-[#F5CD47]' };
    case 'observado':
      return { label: 'Observado', colorClass: 'text-[#DE350B] dark:text-[#F87168]' };
  }
}

function shortValidationMethod(method: string): string {
  if (method === 'DEVICE_UNLOCK' || method.startsWith('PASSKEY')) return 'Passkey';
  if (method === 'OTP_WEB') return 'OTP';
  return method;
}

function leaveStatusMeta(status: LeaveStatus): { label: string; colorClass: string } {
  switch (status) {
    case 'aprobado':
      return { label: 'Aprobada', colorClass: 'text-[#00875A] dark:text-[#4BCE97]' };
    case 'observado':
      return { label: 'Observada', colorClass: 'text-[#DE350B] dark:text-[#F87168]' };
    default:
      return { label: 'Pendiente', colorClass: 'text-[#FF991F] dark:text-[#F5CD47]' };
  }
}

export const CollaboratorView: React.FC<CollaboratorViewProps> = ({
  member,
  attendance,
  leaves = [],
  sites,
  defaultSiteOptions,
  selectedSiteLabel,
  trustedDevice,
  onUnlinkTrustedDevice,
  onSelectSiteLabel,
  onTriggerClock,
  onOpenJustification,
  onOpenLeaveRequest,
  loading,
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [showAllMobileHistory, setShowAllMobileHistory] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const ownAttendance = useMemo(() => {
    if (!member) return [];
    return attendance.filter((r) => r.memberId === member.id || r.anonymizedId === member.anonymizedId);
  }, [attendance, member]);

  const ownLeaves = useMemo(() => {
    if (!member) return [];
    return leaves.filter((l) => l.memberId === member.id || l.anonymizedId === member.anonymizedId);
  }, [leaves, member]);

  const activeRecord = useMemo(
    () => ownAttendance.find((r) => !r.checkOutIso) || null,
    [ownAttendance]
  );

  const scenarioOptions = useMemo(() => {
    const base = defaultSiteOptions && defaultSiteOptions.length > 0 ? defaultSiteOptions : DEFAULT_SCENARIOS;
    const names = new Set<string>(base);
    for (const s of sites) {
      if (s.active) names.add(s.name);
    }
    return Array.from(names);
  }, [sites, defaultSiteOptions]);

  const elapsedSeconds = useMemo(() => {
    if (!activeRecord) return 0;
    const startMs = new Date(activeRecord.checkInIso).getTime();
    return Math.max(0, Math.floor((nowMs - startMs) / 1000));
  }, [activeRecord, nowMs]);

  const greeting = useMemo(() => {
    const hour = new Date(nowMs).getHours();
    if (hour < 12) return 'Buenos días';
    if (hour < 19) return 'Buenas tardes';
    return 'Buenas noches';
  }, [nowMs]);

  const formattedDate = useMemo(
    () =>
      new Date(nowMs).toLocaleDateString('es-PE', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }),
    [nowMs]
  );

  const firstName = member?.displayName.split(' ')[0] || 'Consultor';
  const currentTime = new Date(nowMs)
    .toLocaleTimeString('es-PE', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    })
    .toUpperCase();

  const mobileRecords = showAllMobileHistory
    ? ownAttendance.slice(0, 12)
    : ownAttendance.slice(0, MOBILE_INITIAL_RECORDS);

  return (
    <div className="space-y-5 sm:space-y-8">
      {/* Main zero-friction hero card */}
      <section className="mx-auto max-w-2xl rounded-2xl sm:rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-5 sm:p-10 text-center">
        <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] capitalize">
          {formattedDate} · {currentTime}
        </p>
        <h1 className="mt-1.5 text-xl sm:text-3xl font-semibold tracking-tight text-[#172B4D] dark:text-[#B6C2CF] text-balance">
          {greeting}, {firstName}
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-[#5E6C84] dark:text-[#8C9BAB]">
          {member ? `${member.roleTitle} · ${member.clientName}` : 'Listo para registrar tu jornada'}
        </p>
        {member && (member.chapter || member.standardDailyHours) && (
          <p className="mt-1 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
            Plantilla base: <span className="font-mono tabular-nums font-medium text-[#172B4D] dark:text-[#B6C2CF]">{member.standardDailyHours || 8} h</span>
            {member.chapter ? ` · ${member.chapter}` : ''}
            {member.chapterLead ? ` · ${member.chapterLead}` : ''}
          </p>
        )}

        {/* Live Counter */}
        <div className="mt-5 sm:mt-8">
          <p className="text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
            {activeRecord ? 'Jornada activa' : 'Contador de jornada'}
          </p>
          <div className="mt-1 font-mono text-4xl sm:text-5xl font-semibold tracking-tight tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
            {formatDuration(elapsedSeconds)}
          </div>
          {activeRecord && (
            <p className="mt-1.5 text-xs text-[#00875A] dark:text-[#4BCE97]">
              Entrada {activeRecord.checkInDisplay} · {activeRecord.siteLabel}
            </p>
          )}
        </div>

        {/* Business Site Label Selector (NO GPS coordinates) */}
        <div className="mt-5 sm:mt-7">
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mb-2">
            Modalidad de hoy (sin coordenadas GPS)
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {scenarioOptions.map((label) => {
              const displayedSite = activeRecord ? activeRecord.siteLabel : selectedSiteLabel;
              const isSelected = displayedSite === label;
              const Icon = label.toLowerCase().includes('remoto')
                ? Laptop
                : label.toLowerCase().includes('cliente')
                  ? MapPin
                  : Building2;
              return (
                <button
                  key={label}
                  type="button"
                  disabled={Boolean(activeRecord)}
                  onClick={() => onSelectSiteLabel(label)}
                  className={`inline-flex items-center gap-1.5 rounded-lg sm:rounded-md border px-3 py-2 text-xs font-medium transition min-h-[44px] sm:min-h-[40px] disabled:opacity-60 ${
                    isSelected
                      ? 'border-[#0052CC] dark:border-[#579DFF] bg-[#0052CC]/8 dark:bg-[#579DFF]/15 text-[#0052CC] dark:text-[#579DFF]'
                      : 'border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate max-w-[190px] sm:max-w-[210px]">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary high-contrast CTA + AI Justification + Vacations */}
        <div className="mt-6 sm:mt-8 flex flex-col sm:flex-row sm:flex-wrap items-center justify-center gap-2.5 sm:gap-3">
          <button
            type="button"
            disabled={!member || loading}
            onClick={() => onTriggerClock(activeRecord ? 'check_out' : 'check_in')}
            className={`w-full sm:w-auto min-w-[220px] inline-flex items-center justify-center gap-2.5 rounded-xl sm:rounded-lg px-7 py-3.5 text-base font-semibold transition active:scale-[0.99] min-h-[52px] disabled:opacity-50 ${
              activeRecord
                ? 'bg-[#DE350B] dark:bg-[#F87168] text-white dark:text-[#1D2125] hover:opacity-95'
                : 'bg-[#0052CC] dark:bg-[#579DFF] text-white dark:text-[#1D2125] hover:opacity-95'
            }`}
          >
            <Fingerprint className="h-5 w-5" />
            {activeRecord ? 'Finalizar Jornada' : 'Iniciar Jornada'}
          </button>

          <div className="w-full sm:w-auto grid grid-cols-2 sm:flex items-center gap-2">
            <button
              type="button"
              disabled={!member}
              onClick={onOpenJustification}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl sm:rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-3.5 sm:px-4 py-3 text-xs sm:text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition min-h-[48px] sm:min-h-[52px] disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4 text-[#0052CC] dark:text-[#579DFF] shrink-0" />
              <span className="truncate">Justificar IA</span>
            </button>

            {onOpenLeaveRequest && (
              <button
                type="button"
                disabled={!member}
                onClick={onOpenLeaveRequest}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl sm:rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-3.5 sm:px-4 py-3 text-xs sm:text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition min-h-[48px] sm:min-h-[52px] disabled:opacity-50"
              >
                <CalendarDays className="h-4 w-4 text-[#00875A] dark:text-[#4BCE97] shrink-0" />
                <span className="truncate">Vacaciones</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 sm:mt-5 text-xs text-[#5E6C84] dark:text-[#8C9BAB] flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-[#00875A] dark:text-[#4BCE97] shrink-0" />
            {trustedDevice ? (
              <span>
                Dispositivo confiable:{' '}
                <strong className="font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                  {trustedDevice.deviceLabel}
                </strong>{' '}
                · Sin GPS
              </span>
            ) : (
              <span>Passkey móvil (Face ID / Huella) con respaldo OTP · Sin GPS</span>
            )}
          </span>
          {trustedDevice && onUnlinkTrustedDevice && (
            <button
              type="button"
              onClick={onUnlinkTrustedDevice}
              className="text-xs font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline px-1.5 py-1 min-h-[36px]"
            >
              Desvincular
            </button>
          )}
        </div>
      </section>

      {/* Recent attendance history: compact stacked cards on mobile (last 5), full table on desktop */}
      <section className="rounded-2xl sm:rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] overflow-hidden">
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#DFE1E6] dark:border-[#38414A]">
          <div>
            <h2 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              <span className="md:hidden">Últimos marcados</span>
              <span className="hidden md:inline">Historial reciente</span>
            </h2>
            <p className="hidden md:block text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
              Tus últimos marcados con método de validación y estado de auditoría.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
            {ownAttendance.length} {ownAttendance.length === 1 ? 'registro' : 'registros'}
          </span>
        </div>

        {loading ? (
          <div className="p-4 sm:p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 rounded-lg bg-[#F4F5F7] dark:bg-[#1D2125] animate-pulse" />
            ))}
          </div>
        ) : ownAttendance.length === 0 ? (
          <div className="px-5 py-8 sm:py-10 text-center">
            <Clock className="mx-auto h-6 w-6 text-[#5E6C84] dark:text-[#8C9BAB]" />
            <p className="mt-2 text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF]">
              Aún no hay marcados registrados
            </p>
            <p className="mt-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
              Pulsa “Iniciar Jornada” arriba para registrar tu primera entrada.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Compact Card List (last 5 days, zero horizontal scroll) */}
            <div className="md:hidden divide-y divide-[#DFE1E6] dark:divide-[#38414A]">
              {mobileRecords.map((row) => {
                const status = auditStatusLabel(row.auditStatus);
                return (
                  <div key={row.id} className="px-4 py-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                        {row.dateLabel}
                      </span>
                      <span className={`text-xs font-medium ${status.colorClass}`}>
                        {status.label}
                      </span>
                    </div>
                    <p className="font-mono text-sm font-medium tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                      {row.checkInDisplay} → {row.checkOutDisplay || 'En curso'}
                      {typeof row.roundedHours === 'number' && (
                        <span className="ml-2 text-xs text-[#0052CC] dark:text-[#579DFF]">
                          · {formatHoursEs(row.roundedHours)} h
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                      {row.siteLabel} · {shortValidationMethod(row.validationMethod)}
                    </p>
                  </div>
                );
              })}

              {ownAttendance.length > MOBILE_INITIAL_RECORDS && (
                <button
                  type="button"
                  onClick={() => setShowAllMobileHistory((prev) => !prev)}
                  className="w-full py-3 px-4 text-xs font-medium text-[#0052CC] dark:text-[#579DFF] flex items-center justify-center gap-1 min-h-[44px] hover:bg-[#F4F5F7]/60 dark:hover:bg-[#2C333A]/50 transition"
                >
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${showAllMobileHistory ? 'rotate-180' : ''}`}
                  />
                  {showAllMobileHistory
                    ? 'Ver solo últimos 5'
                    : `Ver ${Math.min(ownAttendance.length, 12) - MOBILE_INITIAL_RECORDS} registros más`}
                </button>
              )}
            </div>

            {/* Desktop Full Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/60 dark:bg-[#1D2125]/60 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                    <th className="py-2.5 px-5 whitespace-nowrap">Fecha</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Entrada / Salida</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Reporte</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Modalidad</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Validación</th>
                    <th className="py-2.5 px-5 whitespace-nowrap text-right">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DFE1E6] dark:divide-[#38414A] text-sm">
                  {ownAttendance.slice(0, 12).map((row) => {
                    const status = auditStatusLabel(row.auditStatus);
                    return (
                      <tr
                        key={row.id}
                        className="hover:bg-[#F4F5F7]/50 dark:hover:bg-[#2C333A]/50 transition-colors"
                      >
                        <td className="py-3 px-5 font-mono text-xs tabular-nums text-[#172B4D] dark:text-[#B6C2CF] whitespace-nowrap">
                          {row.dateLabel}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs tabular-nums text-[#172B4D] dark:text-[#B6C2CF] whitespace-nowrap">
                          {row.checkInDisplay} → {row.checkOutDisplay || 'En curso'}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs tabular-nums text-[#0052CC] dark:text-[#579DFF] whitespace-nowrap">
                          {typeof row.roundedHours === 'number'
                            ? `${formatHoursEs(row.roundedHours)} h`
                            : '—'}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#5E6C84] dark:text-[#8C9BAB] whitespace-nowrap">
                          {row.siteLabel}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#5E6C84] dark:text-[#8C9BAB] whitespace-nowrap">
                          {row.validationMethod}
                        </td>
                        <td className="py-3 px-5 text-xs font-medium text-right whitespace-nowrap">
                          <span className={status.colorClass}>{status.label}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Personal Vacation & Leave Requests Status */}
      {ownLeaves.length > 0 && (
        <section className="rounded-2xl sm:rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] overflow-hidden">
          <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-[#DFE1E6] dark:border-[#38414A]">
            <div>
              <h2 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                Mis solicitudes de vacaciones y permisos
              </h2>
              <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                Al aprobarse por tu Chapter Lead, se reflejan automáticamente en tu reporte mensual.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
              {ownLeaves.length}
            </span>
          </div>
          <div className="divide-y divide-[#DFE1E6] dark:divide-[#38414A]">
            {ownLeaves.slice(0, 5).map((leave) => {
              const meta = leaveStatusMeta(leave.status);
              return (
                <div
                  key={leave.id}
                  className="px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                      {leave.type} ·{' '}
                      <span className="font-mono tabular-nums">
                        {formatIsoToDisplayDate(leave.startDate)} → {formatIsoToDisplayDate(leave.endDate)}
                      </span>{' '}
                      ({leave.businessDaysCount} {leave.businessDaysCount === 1 ? 'día hábil' : 'días hábiles'})
                    </p>
                    <p className="text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                      {leave.reason}
                      {leave.reviewNote ? ` · Nota: ${leave.reviewNote}` : ''}
                    </p>
                  </div>
                  <span className={`font-semibold shrink-0 ${meta.colorClass}`}>{meta.label}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
