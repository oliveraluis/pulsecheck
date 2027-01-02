import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CalendarDays,
  ChevronDown,
  Clock,
  Fingerprint,
  Laptop,
  MapPin,
  ShieldCheck,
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

type SecondaryTab = 'historial' | 'solicitudes';

const DEFAULT_SCENARIOS = APP_CONFIG.defaultSiteOptions;
const INITIAL_VISIBLE_RECORDS = 5;

function auditStatusLabel(status: AuditStatus): { label: string; colorClass: string } {
  switch (status) {
    case 'verificado':
      return { label: 'Verificado', colorClass: 'text-[#00875A] dark:text-[#4BCE97]' };
    case 'ajustado_aprobado':
      return { label: 'Ajustado', colorClass: 'text-[#0052CC] dark:text-[#579DFF]' };
    case 'en_revision':
      return { label: 'En revisión', colorClass: 'text-[#B36B00] dark:text-[#F5CD47]' };
    case 'observado':
      return { label: 'Observado', colorClass: 'text-[#DE350B] dark:text-[#F87168]' };
  }
}

function humanValidationMethod(method: string): string {
  const upper = (method || '').toUpperCase();
  if (upper === 'DEVICE_UNLOCK' || upper.startsWith('PASSKEY')) return 'Biometría';
  if (upper === 'OTP_WEB' || upper.includes('OTP')) return 'Código OTP';
  if (upper.includes('AJUSTE') || upper.includes('IA')) return 'Ajuste aprobado';
  return 'Verificado';
}

function leaveStatusMeta(status: LeaveStatus): { label: string; colorClass: string } {
  switch (status) {
    case 'aprobado':
      return { label: 'Aprobada', colorClass: 'text-[#00875A] dark:text-[#4BCE97]' };
    case 'observado':
      return { label: 'Observada', colorClass: 'text-[#DE350B] dark:text-[#F87168]' };
    default:
      return { label: 'Pendiente', colorClass: 'text-[#B36B00] dark:text-[#F5CD47]' };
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
  const [activeTab, setActiveTab] = useState<SecondaryTab>('historial');
  const [showAllHistory, setShowAllHistory] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const ownAttendance = useMemo(() => {
    if (!member) return [];
    return attendance.filter(
      (r) => r.memberId === member.id || r.anonymizedId === member.anonymizedId
    );
  }, [attendance, member]);

  const ownLeaves = useMemo(() => {
    if (!member) return [];
    return leaves.filter(
      (l) => l.memberId === member.id || l.anonymizedId === member.anonymizedId
    );
  }, [leaves, member]);

  const activeRecord = useMemo(
    () => ownAttendance.find((r) => !r.checkOutIso) || null,
    [ownAttendance]
  );

  const scenarioOptions = useMemo(() => {
    const base =
      defaultSiteOptions && defaultSiteOptions.length > 0
        ? defaultSiteOptions
        : DEFAULT_SCENARIOS;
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

  const currentClock = useMemo(
    () =>
      new Date(nowMs).toLocaleTimeString('es-PE', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }),
    [nowMs]
  );

  const firstName = member?.displayName.split(' ')[0] || 'Hola';
  const displayedSite = activeRecord ? activeRecord.siteLabel : selectedSiteLabel;
  const visibleRecords = showAllHistory
    ? ownAttendance.slice(0, 12)
    : ownAttendance.slice(0, INITIAL_VISIBLE_RECORDS);

  return (
    <div className="mx-auto max-w-3xl space-y-6 sm:space-y-8">
      {/* Ultra-focused daily check-in hero: greeting, clock, modality, ONE CTA */}
      <section className="mx-auto max-w-xl rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] px-6 py-8 sm:px-10 sm:py-11 text-center shadow-[0_1px_2px_rgba(9,30,66,0.04)]">
        <p className="text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB] capitalize">
          {formattedDate}
        </p>
        <h1 className="mt-1.5 text-2xl sm:text-3xl font-semibold tracking-tight text-[#172B4D] dark:text-[#E2E8F0] text-balance">
          {greeting}, {firstName}
        </h1>

        {/* Crisp Tabular Clock */}
        <div className="mt-7 sm:mt-8">
          <div className="font-mono text-5xl sm:text-6xl font-semibold tracking-tight tabular-nums text-[#172B4D] dark:text-[#F1F5F9]">
            {activeRecord ? formatDuration(elapsedSeconds) : currentClock}
          </div>
          <div className="mt-2.5 flex items-center justify-center gap-2 text-xs">
            {activeRecord ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#00875A] dark:text-[#4BCE97]">
                <span className="h-2 w-2 rounded-full bg-[#00875A] dark:bg-[#4BCE97]" />
                En jornada desde {activeRecord.checkInDisplay}
              </span>
            ) : (
              <span className="text-[#5E6C84] dark:text-[#8C9BAB]">
                Listo para iniciar tu jornada
              </span>
            )}
          </div>
        </div>

        {/* Clean Work Modality Selector */}
        <div className="mt-7 sm:mt-8">
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mb-2.5">
            {activeRecord ? 'Modalidad activa' : 'Elige tu modalidad de hoy'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {scenarioOptions.map((label) => {
              const isSelected = displayedSite === label;
              const lower = label.toLowerCase();
              const Icon = lower.includes('remoto')
                ? Laptop
                : lower.includes('cliente')
                  ? MapPin
                  : Building2;
              return (
                <button
                  key={label}
                  type="button"
                  disabled={Boolean(activeRecord)}
                  onClick={() => onSelectSiteLabel(label)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition min-h-[40px] disabled:opacity-65 ${
                    isSelected
                      ? 'border-[#0052CC] dark:border-[#579DFF] bg-[#0052CC]/8 dark:bg-[#579DFF]/15 text-[#0052CC] dark:text-[#579DFF]'
                      : 'border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate max-w-[185px]">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ONE Primary CTA Button */}
        <div className="mt-7 sm:mt-8">
          <button
            type="button"
            disabled={!member || loading}
            onClick={() => onTriggerClock(activeRecord ? 'check_out' : 'check_in')}
            className={`w-full sm:w-auto sm:min-w-[260px] inline-flex items-center justify-center gap-2.5 rounded-xl px-8 py-4 text-base font-semibold transition active:scale-[0.99] min-h-[54px] disabled:opacity-50 ${
              activeRecord
                ? 'bg-[#DE350B] dark:bg-[#F87168] text-white dark:text-[#1D2125] hover:opacity-95'
                : 'bg-[#0052CC] dark:bg-[#579DFF] text-white dark:text-[#1D2125] hover:opacity-95'
            }`}
          >
            <Fingerprint className="h-5 w-5" />
            {activeRecord ? 'Finalizar Jornada' : 'Iniciar Jornada'}
          </button>
        </div>

        {/* Discreet Secondary Actions (below CTA, no visual competition) */}
        <div className="mt-6 pt-5 border-t border-[#E4E6EB]/80 dark:border-[#38414A]/80 flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
          <button
            type="button"
            disabled={!member}
            onClick={onOpenJustification}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#0052CC] dark:hover:text-[#579DFF] transition py-1 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Justificar ajuste
          </button>

          {onOpenLeaveRequest && (
            <button
              type="button"
              disabled={!member}
              onClick={onOpenLeaveRequest}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#0052CC] dark:hover:text-[#579DFF] transition py-1 disabled:opacity-50"
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Pedir vacaciones
            </button>
          )}
        </div>
      </section>

      {/* Secondary Calm Tabbed Card: Mi historial | Mis solicitudes */}
      <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 border-b border-[#E4E6EB] dark:border-[#38414A]">
          <div className="flex items-center gap-5" role="tablist" aria-label="Actividad personal">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'historial'}
              onClick={() => setActiveTab('historial')}
              className={`relative py-3.5 text-xs sm:text-sm font-medium transition ${
                activeTab === 'historial'
                  ? 'text-[#172B4D] dark:text-[#E2E8F0]'
                  : 'text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0]'
              }`}
            >
              Mi historial
              <span className="ml-1.5 font-mono text-[11px] tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                {ownAttendance.length}
              </span>
              {activeTab === 'historial' && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#0052CC] dark:bg-[#579DFF]" />
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'solicitudes'}
              onClick={() => setActiveTab('solicitudes')}
              className={`relative py-3.5 text-xs sm:text-sm font-medium transition ${
                activeTab === 'solicitudes'
                  ? 'text-[#172B4D] dark:text-[#E2E8F0]'
                  : 'text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0]'
              }`}
            >
              Mis solicitudes
              <span className="ml-1.5 font-mono text-[11px] tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                {ownLeaves.length}
              </span>
              {activeTab === 'solicitudes' && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#0052CC] dark:bg-[#579DFF]" />
              )}
            </button>
          </div>
        </div>

        {activeTab === 'historial' ? (
          loading ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-11 rounded-xl bg-[#F7F8FA] dark:bg-[#1D2125] animate-pulse"
                />
              ))}
            </div>
          ) : ownAttendance.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <Clock className="mx-auto h-5 w-5 text-[#5E6C84] dark:text-[#8C9BAB]" />
              <p className="mt-2 text-sm font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                Aún no tienes marcados registrados
              </p>
              <p className="mt-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                Cuando inicies tu jornada aparecerá aquí tu historial.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E4E6EB] dark:divide-[#38414A]">
              {visibleRecords.map((row) => {
                const status = auditStatusLabel(row.auditStatus);
                return (
                  <div
                    key={row.id}
                    className="px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-4 hover:bg-[#F7F8FA]/70 dark:hover:bg-[#2C333A]/40 transition-colors"
                  >
                    <div className="flex items-baseline gap-3 min-w-0">
                      <span className="font-mono text-xs font-medium tabular-nums text-[#5E6C84] dark:text-[#8C9BAB] shrink-0">
                        {row.dateLabel}
                      </span>
                      <span className="font-mono text-sm font-medium tabular-nums text-[#172B4D] dark:text-[#E2E8F0] whitespace-nowrap">
                        {row.checkInDisplay} → {row.checkOutDisplay || 'En curso'}
                      </span>
                      {typeof row.roundedHours === 'number' && (
                        <span className="font-mono text-xs tabular-nums text-[#0052CC] dark:text-[#579DFF] shrink-0">
                          {formatHoursEs(row.roundedHours)} h
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 text-xs">
                      <span className="text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                        {row.siteLabel} · {humanValidationMethod(row.validationMethod)}
                      </span>
                      <span className={`font-medium shrink-0 ${status.colorClass}`}>
                        {status.label}
                      </span>
                    </div>
                  </div>
                );
              })}

              {ownAttendance.length > INITIAL_VISIBLE_RECORDS && (
                <button
                  type="button"
                  onClick={() => setShowAllHistory((prev) => !prev)}
                  className="w-full py-3 px-4 text-xs font-medium text-[#0052CC] dark:text-[#579DFF] flex items-center justify-center gap-1 min-h-[44px] hover:bg-[#F7F8FA] dark:hover:bg-[#2C333A]/40 transition"
                >
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${showAllHistory ? 'rotate-180' : ''}`}
                  />
                  {showAllHistory
                    ? 'Ver menos'
                    : `Ver ${Math.min(ownAttendance.length, 12) - INITIAL_VISIBLE_RECORDS} registros más`}
                </button>
              )}
            </div>
          )
        ) : ownLeaves.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <CalendarDays className="mx-auto h-5 w-5 text-[#5E6C84] dark:text-[#8C9BAB]" />
            <p className="mt-2 text-sm font-medium text-[#172B4D] dark:text-[#E2E8F0]">
              Sin solicitudes registradas
            </p>
            <p className="mt-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
              Tus solicitudes de vacaciones o permisos aparecerán aquí con su estado.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E4E6EB] dark:divide-[#38414A]">
            {ownLeaves.slice(0, 8).map((leave) => {
              const meta = leaveStatusMeta(leave.status);
              return (
                <div
                  key={leave.id}
                  className="px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                      {leave.type} ·{' '}
                      <span className="font-mono tabular-nums">
                        {formatIsoToDisplayDate(leave.startDate)} →{' '}
                        {formatIsoToDisplayDate(leave.endDate)}
                      </span>{' '}
                      <span className="text-[#5E6C84] dark:text-[#8C9BAB] font-normal">
                        ({leave.businessDaysCount}{' '}
                        {leave.businessDaysCount === 1 ? 'día hábil' : 'días hábiles'})
                      </span>
                    </p>
                    <p className="text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                      {leave.reason}
                      {leave.reviewNote ? ` · ${leave.reviewNote}` : ''}
                    </p>
                  </div>
                  <span className={`font-medium shrink-0 ${meta.colorClass}`}>{meta.label}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Discreet Device Trust Footer */}
      {trustedDevice && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB] pb-2">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-[#00875A] dark:text-[#4BCE97]" />
            Dispositivo confiable: {trustedDevice.deviceLabel}
          </span>
          {onUnlinkTrustedDevice && (
            <button
              type="button"
              onClick={onUnlinkTrustedDevice}
              className="text-[#0052CC] dark:text-[#579DFF] hover:underline"
            >
              Desvincular
            </button>
          )}
        </div>
      )}
    </div>
  );
};
