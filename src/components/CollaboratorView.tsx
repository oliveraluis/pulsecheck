import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  Fingerprint,
  Laptop,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { formatDuration } from '../lib/firestoreService';
import type { AttendanceRecord, AuditStatus, SiteLocation, TeamMember } from '../types';

interface CollaboratorViewProps {
  member: TeamMember | null;
  attendance: AttendanceRecord[];
  sites: SiteLocation[];
  defaultSiteOptions?: string[];
  selectedSiteLabel: string;
  onSelectSiteLabel: (label: string) => void;
  onTriggerClock: (action: 'check_in' | 'check_out') => void;
  onOpenJustification: () => void;
  loading: boolean;
}

const DEFAULT_SCENARIOS = APP_CONFIG.defaultSiteOptions;

function auditStatusLabel(status: AuditStatus): { label: string; colorClass: string } {
  switch (status) {
    case 'verificado':
      return { label: 'Verificado', colorClass: 'text-[#00875A] dark:text-[#4BCE97]' };
    case 'ajustado_aprobado':
      return { label: 'Ajustado (aprobado)', colorClass: 'text-[#0052CC] dark:text-[#579DFF]' };
    case 'en_revision':
      return { label: 'En revisión', colorClass: 'text-[#FF991F] dark:text-[#F5CD47]' };
    case 'observado':
      return { label: 'Observado', colorClass: 'text-[#DE350B] dark:text-[#F87168]' };
  }
}

export const CollaboratorView: React.FC<CollaboratorViewProps> = ({
  member,
  attendance,
  sites,
  defaultSiteOptions,
  selectedSiteLabel,
  onSelectSiteLabel,
  onTriggerClock,
  onOpenJustification,
  loading,
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const ownAttendance = useMemo(() => {
    if (!member) return [];
    return attendance.filter((r) => r.memberId === member.id || r.anonymizedId === member.anonymizedId);
  }, [attendance, member]);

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
  const currentTime = new Date(nowMs).toLocaleTimeString('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).toUpperCase();

  return (
    <div className="space-y-8">
      {/* Main zero-friction hero card */}
      <section className="mx-auto max-w-2xl rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-6 sm:p-10 text-center">
        <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] capitalize">
          {formattedDate} · {currentTime}
        </p>
        <h1 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-[#172B4D] dark:text-[#B6C2CF] text-balance">
          {greeting}, {firstName}
        </h1>
        <p className="mt-1.5 text-sm text-[#5E6C84] dark:text-[#8C9BAB]">
          {member ? `${member.roleTitle} · ${member.clientName}` : 'Listo para registrar tu jornada'}
        </p>

        {/* Live Counter */}
        <div className="mt-8">
          <p className="text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
            {activeRecord ? 'Jornada activa' : 'Contador de jornada'}
          </p>
          <div className="mt-1.5 font-mono text-4xl sm:text-5xl font-semibold tracking-tight tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
            {formatDuration(elapsedSeconds)}
          </div>
          {activeRecord && (
            <p className="mt-2 text-xs text-[#00875A] dark:text-[#4BCE97]">
              Entrada registrada a las {activeRecord.checkInDisplay} · {activeRecord.siteLabel}
            </p>
          )}
        </div>

        {/* Simulated Geofence Business Label Selector (NO GPS coordinates) */}
        <div className="mt-7">
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mb-2">
            Ubicación detectada por geocerca (etiqueta de negocio, sin coordenadas GPS)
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
                  className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition min-h-[40px] disabled:opacity-60 ${
                    isSelected
                      ? 'border-[#0052CC] dark:border-[#579DFF] bg-[#0052CC]/8 dark:bg-[#579DFF]/15 text-[#0052CC] dark:text-[#579DFF]'
                      : 'border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate max-w-[210px]">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Single primary high-contrast CTA */}
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            disabled={!member || loading}
            onClick={() => onTriggerClock(activeRecord ? 'check_out' : 'check_in')}
            className={`w-full sm:w-auto min-w-[220px] inline-flex items-center justify-center gap-2.5 rounded-lg px-7 py-3.5 text-base font-semibold transition active:scale-[0.99] min-h-[52px] disabled:opacity-50 ${
              activeRecord
                ? 'bg-[#DE350B] dark:bg-[#F87168] text-white dark:text-[#1D2125] hover:opacity-95'
                : 'bg-[#0052CC] dark:bg-[#579DFF] text-white dark:text-[#1D2125] hover:opacity-95'
            }`}
          >
            <Fingerprint className="h-5 w-5" />
            {activeRecord ? 'Finalizar Jornada' : 'Iniciar Jornada'}
          </button>

          <button
            type="button"
            disabled={!member}
            onClick={onOpenJustification}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-5 py-3.5 text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition min-h-[52px] disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4 text-[#0052CC] dark:text-[#579DFF]" />
            Justificar / Ajustar con IA
          </button>
        </div>

        <p className="mt-5 text-xs text-[#5E6C84] dark:text-[#8C9BAB] flex items-center justify-center gap-2">
          <CheckCircle2 className="h-3.5 w-3.5 text-[#00875A] dark:text-[#4BCE97]" />
          <span>OTP en web · Desbloqueo nativo en teléfono (biometría o código) · Sin GPS continuo</span>
        </p>
      </section>

      {/* Recent attendance history */}
      <section className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DFE1E6] dark:border-[#38414A]">
          <div>
            <h2 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              Historial reciente
            </h2>
            <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
              Tus últimos marcados con método de validación y estado de auditoría.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
            {ownAttendance.length} registros
          </span>
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 rounded bg-[#F4F5F7] dark:bg-[#1D2125] animate-pulse" />
            ))}
          </div>
        ) : ownAttendance.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <Clock className="mx-auto h-7 w-7 text-[#5E6C84] dark:text-[#8C9BAB]" />
            <p className="mt-2 text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF]">
              Aún no hay marcados registrados
            </p>
            <p className="mt-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
              Pulsa “Iniciar Jornada” arriba para registrar tu primera entrada.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/60 dark:bg-[#1D2125]/60 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                  <th className="py-2.5 px-5 whitespace-nowrap">Fecha</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Entrada / Salida</th>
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
        )}
      </section>
    </div>
  );
};
