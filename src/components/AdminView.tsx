import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Download,
  FileSpreadsheet,
  FileText,
  Laptop,
  Loader2,
  Lock,
  MapPin,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { fetchExecutiveSummaryWithAI } from '../lib/aiClient';
import { exportClientHoursCSV } from '../lib/firestoreService';
import type { ParsedEmployeeInput } from '../lib/excelImport';
import { lookupIdentifierHash } from '../lib/piiCrypto';
import {
  SAAS_PLANS,
  checkEmailDomainAdvisory,
  getTrialStatus,
  isUnlimitedClients,
} from '../lib/saasPlans';
import type {
  AdjustmentRequest,
  AttendanceRecord,
  AuditLogEvent,
  ConsultoraTenant,
  EmployeeRecord,
  ExecutiveSummaryResponse,
  LeaveRequest,
  SiteLocation,
  SiteType,
  TeamMember,
  TenantReportConfig,
  TenantStaffRole,
} from '../types';
import {
  EmployeeDirectorySection,
  type CollaboratorTemplatePatch,
} from './EmployeeDirectorySection';
import { HrReportsSection } from './HrReportsSection';

interface AdminViewProps {
  tenant?: ConsultoraTenant;
  tenantName?: string;
  members: TeamMember[];
  employees: EmployeeRecord[];
  attendance?: AttendanceRecord[];
  leaves?: LeaveRequest[];
  sites: SiteLocation[];
  auditLogs: AuditLogEvent[];
  adjustments: AdjustmentRequest[];
  isAdminUser: boolean;
  isMasterAdmin?: boolean;
  decryptRole?: 'PLATFORM_OWNER' | 'ADMIN_MAESTRO' | 'ADMIN_RRHH';
  availableClients?: string[];
  availableSites?: string[];
  openManualEmployeeSignal?: number;
  onAddSite: (payload: { name: string; type: SiteType; city: string; radiusMeters: number }) => Promise<void>;
  onImportEmployees: (rows: ParsedEmployeeInput[]) => Promise<void>;
  onUpdateCollaboratorTemplate?: (patch: CollaboratorTemplatePatch) => void;
  onUpdateReportConfig?: (nextConfig: TenantReportConfig) => void;
  onAuditPiiReveal?: (count: number) => void;
  onAddStaffAccount?: (input: {
    role: TenantStaffRole;
    fullName: string;
    email: string;
    phone?: string;
  }) => void | Promise<void>;
  onToggleStaffStatus?: (staffId: string) => void;
  onOpenContract?: () => void;
}

const SHARE_WIDTH_STEPS = [
  'w-0',
  'w-[5%]',
  'w-[10%]',
  'w-[15%]',
  'w-[20%]',
  'w-[25%]',
  'w-[30%]',
  'w-[35%]',
  'w-[40%]',
  'w-[45%]',
  'w-[50%]',
  'w-[55%]',
  'w-[60%]',
  'w-[65%]',
  'w-[70%]',
  'w-[75%]',
  'w-[80%]',
  'w-[85%]',
  'w-[90%]',
  'w-[95%]',
  'w-full',
] as const;

function shareWidthClass(pct: number): string {
  const clamped = Math.max(0, Math.min(100, Math.round(pct / 5) * 5));
  return SHARE_WIDTH_STEPS[clamped / 5] || 'w-0';
}

type AdminSectionTab = 'colaboradores' | 'equipo' | 'reportes' | 'sedes' | 'auditoria';

export const AdminView: React.FC<AdminViewProps> = ({
  tenant,
  tenantName,
  members,
  employees,
  attendance = [],
  leaves = [],
  sites,
  auditLogs,
  adjustments,
  isAdminUser,
  isMasterAdmin = false,
  decryptRole,
  availableClients,
  availableSites,
  openManualEmployeeSignal = 0,
  onAddSite,
  onImportEmployees,
  onUpdateCollaboratorTemplate,
  onUpdateReportConfig,
  onAuditPiiReveal,
  onAddStaffAccount,
  onToggleStaffStatus,
  onOpenContract,
}) => {
  const [activeTab, setActiveTab] = useState<AdminSectionTab>(
    isMasterAdmin ? 'equipo' : 'colaboradores'
  );
  const [showSiteForm, setShowSiteForm] = useState(false);
  const [siteName, setSiteName] = useState('');
  const [siteType, setSiteType] = useState<SiteType>('cliente');
  const [siteCity, setSiteCity] = useState('Lima — San Isidro');
  const [siteRadius, setSiteRadius] = useState('150');
  const [savingSite, setSavingSite] = useState(false);
  const [siteError, setSiteError] = useState('');

  const [showStaffForm, setShowStaffForm] = useState(false);
  const [staffRole, setStaffRole] = useState<TenantStaffRole>('rrhh');
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffError, setStaffError] = useState('');

  useEffect(() => {
    if (openManualEmployeeSignal > 0) {
      setActiveTab('colaboradores');
    }
  }, [openManualEmployeeSignal]);

  const staffDomainAdvisory = useMemo(
    () => checkEmailDomainAdvisory(staffEmail, tenant?.domains || []),
    [staffEmail, tenant?.domains]
  );

  const [auditSearch, setAuditSearch] = useState('');
  const [auditFilter, setAuditFilter] = useState<'TODOS' | 'INTEGRO' | 'AJUSTE_AUDITADO' | 'OBSERVADO'>('TODOS');

  const [execSummary, setExecSummary] = useState<ExecutiveSummaryResponse | null>(null);
  const [loadingExec, setLoadingExec] = useState(false);

  const clientBillingRows = useMemo(() => {
    const map = new Map<string, { clientName: string; consultants: number; totalHours: number; verifiedEvents: number }>();
    for (const m of members) {
      const current = map.get(m.clientName) || {
        clientName: m.clientName,
        consultants: 0,
        totalHours: 0,
        verifiedEvents: 0,
      };
      current.consultants += 1;
      current.totalHours += Number(m.weeklyHours || 0);
      map.set(m.clientName, current);
    }
    const perClient = Array.from(map.values()).sort((a, b) => b.totalHours - a.totalHours);
    const totalEvents = auditLogs.length;
    if (perClient.length > 0 && totalEvents > 0) {
      perClient[0].verifiedEvents = totalEvents;
    }
    return perClient;
  }, [members, auditLogs.length]);

  const totalHours = useMemo(
    () => clientBillingRows.reduce((sum, r) => sum + r.totalHours, 0),
    [clientBillingRows]
  );

  const activeConsultantsCount = useMemo(
    () => members.filter((m) => m.status === 'en_jornada').length,
    [members]
  );

  const pendingAdjustments = useMemo(
    () => adjustments.filter((a) => a.status === 'pendiente').length,
    [adjustments]
  );

  const filteredLogs = useMemo(() => {
    const term = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditFilter !== 'TODOS' && log.integrityStatus !== auditFilter) return false;
      if (!term) return true;
      return (
        log.anonymizedUserId.toLowerCase().includes(term) ||
        log.action.toLowerCase().includes(term) ||
        log.detail.toLowerCase().includes(term) ||
        log.validationMethod.toLowerCase().includes(term)
      );
    });
  }, [auditLogs, auditSearch, auditFilter]);

  const handleGenerateExecutive = async () => {
    setLoadingExec(true);
    try {
      const res = await fetchExecutiveSummaryWithAI({
        clients: clientBillingRows.map((c) => ({
          clientName: c.clientName,
          hours: c.totalHours,
          consultants: c.consultants,
        })),
        totalHours,
        auditCount: auditLogs.length,
        pendingAdjustments,
      });
      setExecSummary(res);
    } catch {
      setExecSummary({
        summary: `Total consolidado de ${totalHours.toFixed(1)} h en ${clientBillingRows.length} clientes activos.`,
        recommendations: ['Exporta el CSV para revisión de facturación mensual.'],
        source: 'local_fallback',
      });
    } finally {
      setLoadingExec(false);
    }
  };

  const trialInfo = useMemo(() => (tenant ? getTrialStatus(tenant) : null), [tenant]);
  const planSpec = tenant ? SAAS_PLANS[tenant.plan] : null;
  const consultantMembersCount = useMemo(() => {
    const nonConsultant = new Set(['admin maestro / gerente', 'admin / rr.hh.']);
    const activeFromMembers = members.filter(
      (m) => !nonConsultant.has(m.roleTitle.trim().toLowerCase())
    ).length;
    return Math.max(employees.length, activeFromMembers);
  }, [members, employees.length]);

  const distinctClientSitesCount = useMemo(() => {
    const set = new Set<string>(tenant?.clients.map((c) => c.trim().toLowerCase()) || []);
    for (const s of sites) {
      if (s.type === 'cliente') {
        set.add(s.name.replace(/^En Cliente:\s*/i, '').trim().toLowerCase());
      }
    }
    return set.size;
  }, [tenant?.clients, sites]);

  const handleCreateSite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSiteError('');
    if (trialInfo?.expired) {
      setSiteError('La prueba gratuita de 30 días ha vencido. Activa un plan para agregar nuevas sedes.');
      return;
    }
    if (siteType === 'cliente' && tenant) {
      const normalized = siteName.replace(/^En Cliente:\s*/i, '').trim().toLowerCase();
      const existingNames = new Set<string>([
        ...tenant.clients.map((c) => c.trim().toLowerCase()),
        ...sites
          .filter((s) => s.type === 'cliente')
          .map((s) => s.name.replace(/^En Cliente:\s*/i, '').trim().toLowerCase()),
      ]);
      if (
        !isUnlimitedClients(tenant.maxClients) &&
        !existingNames.has(normalized) &&
        existingNames.size >= tenant.maxClients
      ) {
        setSiteError(
          `Tu plan ${planSpec?.label || tenant.plan} permite máximo ${tenant.maxClients} ${
            tenant.maxClients === 1 ? 'cliente final' : 'clientes finales'
          }.`
        );
        return;
      }
    }
    const radiusNum = Number(siteRadius);
    if (siteName.trim().length < 3) {
      setSiteError('Ingresa un nombre válido (mínimo 3 caracteres).');
      return;
    }
    if (Number.isNaN(radiusNum) || radiusNum < 20 || radiusNum > 2000) {
      setSiteError('El radio debe estar entre 20 y 2000 metros.');
      return;
    }
    setSavingSite(true);
    try {
      await onAddSite({
        name: siteName.trim(),
        type: siteType,
        city: siteCity.trim(),
        radiusMeters: radiusNum,
      });
      setSiteName('');
      setSiteRadius('150');
      setShowSiteForm(false);
    } catch (err) {
      setSiteError(err instanceof Error ? err.message : 'No se pudo guardar la sede.');
    } finally {
      setSavingSite(false);
    }
  };

  const staffList = useMemo(() => tenant?.staffAccounts || [], [tenant?.staffAccounts]);
  const activeHrCount = useMemo(() => {
    const activeFromStaff = staffList.filter((s) => s.role === 'rrhh' && s.status === 'activo').length;
    const legacyHr =
      tenant?.hrEmail &&
      !staffList.some((s) => s.email.toLowerCase() === tenant.hrEmail.toLowerCase())
        ? 1
        : 0;
    return activeFromStaff + legacyHr;
  }, [staffList, tenant?.hrEmail]);

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffError('');
    if (!tenant || !onAddStaffAccount) return;
    if (trialInfo?.expired) {
      setStaffError('La prueba gratuita venció. Activa un plan para crear cuentas de gestión.');
      return;
    }
    const cleanName = staffName.trim();
    const cleanEmail = staffEmail.trim().toLowerCase();
    if (cleanName.length < 2) {
      setStaffError('Ingresa el nombre completo del responsable.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setStaffError('Ingresa un correo corporativo válido.');
      return;
    }
    const emailHash = await lookupIdentifierHash(cleanEmail);
    if (
      cleanEmail === tenant.managerEmail.toLowerCase() ||
      staffList.some(
        (s) =>
          (emailHash && s.emailHash === emailHash) ||
          (!s.email.includes('•') && s.email.toLowerCase() === cleanEmail)
      ) ||
      (emailHash && tenant.hrEmailHash === emailHash) ||
      (tenant.hrEmail && !tenant.hrEmail.includes('•') && tenant.hrEmail.toLowerCase() === cleanEmail)
    ) {
      setStaffError('Ese correo ya está asignado en el equipo de gestión de esta consultora.');
      return;
    }
    if (staffRole === 'rrhh' && activeHrCount >= tenant.maxHrUsers) {
      setStaffError(
        `Tu plan ${planSpec?.label || tenant.plan} permite máximo ${tenant.maxHrUsers} ${
          tenant.maxHrUsers === 1 ? 'cuenta RR.HH. activa' : 'cuentas RR.HH. activas'
        }.`
      );
      return;
    }

    await onAddStaffAccount({
      role: staffRole,
      fullName: cleanName,
      email: cleanEmail,
      phone: staffPhone.trim() || undefined,
    });
    setStaffName('');
    setStaffEmail('');
    setStaffPhone('');
    setStaffRole('rrhh');
    setShowStaffForm(false);
  };

  const adminTabs: Array<{
    id: AdminSectionTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    ...(isMasterAdmin && tenant && onAddStaffAccount
      ? [{ id: 'equipo' as const, label: 'Equipo RR.HH. / Líderes', icon: ShieldCheck }]
      : []),
    { id: 'colaboradores', label: `Colaboradores (${consultantMembersCount})`, icon: Users },
    { id: 'reportes', label: 'Reportes y facturación', icon: FileSpreadsheet },
    { id: 'sedes', label: `Sedes (${sites.length})`, icon: MapPin },
    { id: 'auditoria', label: 'Auditoría', icon: Lock },
  ];

  const effectiveTab: AdminSectionTab = adminTabs.some((t) => t.id === activeTab)
    ? activeTab
    : adminTabs[0].id;

  return (
    <div className="space-y-5">
      {/* Compact Plan & Quota Strip */}
      {tenant && trialInfo && planSpec && (
        <section
          className={`rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs ${
            trialInfo.expired
              ? 'border-[#DE350B]/40 dark:border-[#F87168]/50'
              : trialInfo.isFreemium
                ? 'border-[#FF991F]/40 dark:border-[#F5CD47]/40'
                : 'border-[#E4E6EB] dark:border-[#38414A]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[#172B4D] dark:text-[#E2E8F0]">
            <span className="font-semibold">Plan {planSpec.label}</span>
            <span className="text-[#5E6C84] dark:text-[#8C9BAB]" aria-hidden="true">·</span>
            <span
              className={`font-medium ${
                trialInfo.expired
                  ? 'text-[#DE350B] dark:text-[#F87168]'
                  : trialInfo.isFreemium || trialInfo.expiringSoon
                    ? 'text-[#B36B00] dark:text-[#F5CD47]'
                    : 'text-[#00875A] dark:text-[#4BCE97]'
              }`}
            >
              {trialInfo.label}
            </span>
            <span className="text-[#5E6C84] dark:text-[#8C9BAB]" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
              {consultantMembersCount}/{tenant.maxConsultants} consultores
            </span>
            <span className="hidden sm:inline text-[#5E6C84] dark:text-[#8C9BAB]" aria-hidden="true">·</span>
            <span className="hidden sm:inline font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
              {activeConsultantsCount} en jornada hoy
            </span>
            <span className="hidden md:inline text-[#5E6C84] dark:text-[#8C9BAB]" aria-hidden="true">·</span>
            <span className="hidden md:inline font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
              {isUnlimitedClients(tenant.maxClients)
                ? `${distinctClientSitesCount} clientes · Ilimitados`
                : `${distinctClientSitesCount}/${tenant.maxClients} ${tenant.maxClients === 1 ? 'cliente' : 'clientes'}`}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {trialInfo.expired && (
              <span className="text-[11px] font-medium text-[#DE350B] dark:text-[#F87168]">
                Solo lectura · Prueba vencida
              </span>
            )}
            {tenant.contract && onOpenContract && (
              <button
                type="button"
                onClick={onOpenContract}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-2.5 py-1 text-[11px] font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition whitespace-nowrap shrink-0"
              >
                <FileText className="h-3.5 w-3.5 text-[#0052CC] dark:text-[#579DFF]" />
                {tenant.contract.status === 'firmado'
                  ? 'Contrato SaaS + NDA (Firmado)'
                  : 'Contrato SaaS + NDA (Pendiente)'}
              </button>
            )}
          </div>
        </section>
      )}

      {/* Focused Workspace Tabs */}
      <nav
        aria-label="Módulos de gestión"
        className="flex items-center gap-1 rounded-xl bg-[#F0F2F5] dark:bg-[#1D2125] p-1 border border-[#E4E6EB] dark:border-[#38414A] overflow-x-auto"
      >
        {adminTabs.map((item) => {
          const Icon = item.icon;
          const isActive = effectiveTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition whitespace-nowrap shrink-0 min-h-[36px] ${
                isActive
                  ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#0052CC] dark:text-[#579DFF] shadow-[0_1px_2px_rgba(9,30,66,0.06)]'
                  : 'text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* TAB: EQUIPO DE GESTIÓN (Gerente / Admin Maestro only) */}
      {effectiveTab === 'equipo' && isMasterAdmin && tenant && onAddStaffAccount && (
        <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-[#E4E6EB] dark:border-[#38414A] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#0052CC] dark:text-[#579DFF]">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Administración de accesos</span>
              </div>
              <h2 className="mt-0.5 text-sm font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                Equipo de gestión (RR.HH. y Líderes)
              </h2>
              <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                Habilita cuentas de RR.HH. ({activeHrCount}/{tenant.maxHrUsers} cupo) o Líderes para aprobar solicitudes.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setStaffError('');
                setShowStaffForm((prev) => !prev);
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0052CC] dark:bg-[#579DFF] px-3.5 py-2 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[40px] self-start sm:self-auto whitespace-nowrap shrink-0"
            >
              {showStaffForm ? <X className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
              {showStaffForm ? 'Cerrar' : 'Crear RR.HH. / Líder'}
            </button>
          </div>

          {showStaffForm && (
            <form
              onSubmit={handleCreateStaff}
              className="px-4 sm:px-6 py-4 bg-[#F4F5F7]/70 dark:bg-[#1D2125]/70 border-b border-[#DFE1E6] dark:border-[#38414A] grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
            >
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                  Rol operativo *
                </label>
                <select
                  value={staffRole}
                  onChange={(e) => setStaffRole(e.target.value as TenantStaffRole)}
                  className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF] min-h-[40px]"
                >
                  <option value="rrhh">RR.HH. (gestiona colaboradores)</option>
                  <option value="lider">Líder / PM (aprueba equipo)</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                  Nombre completo *
                </label>
                <input
                  type="text"
                  required
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="Ej: Valeria Torres"
                  className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF] min-h-[40px]"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                  Correo corporativo *
                </label>
                <input
                  type="email"
                  required
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="rrhh@consultora.pe"
                  className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF] min-h-[40px]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                  Teléfono
                </label>
                <input
                  type="text"
                  value={staffPhone}
                  onChange={(e) => setStaffPhone(e.target.value)}
                  placeholder="999888777"
                  className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF] min-h-[40px]"
                />
              </div>
              <div className="sm:col-span-1">
                <button
                  type="submit"
                  className="w-full rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-3 py-2 text-xs font-semibold text-white dark:text-[#1D2125] min-h-[40px]"
                >
                  Alta
                </button>
              </div>
              {staffDomainAdvisory.mismatch && (
                <div className="sm:col-span-12 rounded-lg border border-[#FF991F]/40 bg-[#FF991F]/8 px-3 py-2 text-[11px] text-[#974F0C] dark:text-[#F5CD47] flex items-start gap-2">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{staffDomainAdvisory.message}</span>
                </div>
              )}
              {staffError && (
                <p className="sm:col-span-12 text-xs text-[#DE350B] dark:text-[#F87168]">{staffError}</p>
              )}
            </form>
          )}

          <div className="divide-y divide-[#DFE1E6] dark:divide-[#38414A]">
            {tenant.hrEmail &&
              !staffList.some((s) => s.email.toLowerCase() === tenant.hrEmail.toLowerCase()) && (
                <div className="px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                      Recursos Humanos (Inicial)
                    </p>
                    <p className="font-mono text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                      {tenant.hrEmail} · RR.HH.
                    </p>
                  </div>
                  <span className="text-[11px] font-medium text-[#00875A] dark:text-[#4BCE97]">
                    Activo
                  </span>
                </div>
              )}

            {staffList.length === 0 && !tenant.hrEmail ? (
              <div className="px-4 sm:px-6 py-6 text-center text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                Aún no has creado cuentas de RR.HH. ni Líderes. Pulsa “Crear RR.HH. / Líder” para delegar el alta de colaboradores.
              </div>
            ) : (
              staffList.map((staff) => (
                <div
                  key={staff.id}
                  className="px-4 sm:px-6 py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[#172B4D] dark:text-[#B6C2CF] truncate">
                      {staff.fullName}
                    </p>
                    <p className="font-mono text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                      {staff.email} · {staff.role === 'rrhh' ? 'RR.HH.' : 'Líder / PM'}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={
                        staff.status === 'activo'
                          ? 'text-[11px] font-medium text-[#00875A] dark:text-[#4BCE97]'
                          : 'text-[11px] font-medium text-[#DE350B] dark:text-[#F87168]'
                      }
                    >
                      {staff.status === 'activo' ? 'Activo' : 'Suspendido'}
                    </span>
                    {onToggleStaffStatus && (
                      <button
                        type="button"
                        onClick={() => onToggleStaffStatus(staff.id)}
                        className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] px-2.5 py-1.5 text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition min-h-[34px]"
                      >
                        {staff.status === 'activo' ? 'Suspender' : 'Reactivar'}
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* TAB: COLABORADORES */}
      {effectiveTab === 'colaboradores' && (
        <EmployeeDirectorySection
          employees={employees}
          isAdminUser={isAdminUser}
          decryptRole={decryptRole}
          availableClients={availableClients}
          availableSites={availableSites}
          tenantDomains={tenant?.domains || []}
          openManualSignal={openManualEmployeeSignal}
          planLabel={planSpec?.label}
          maxConsultants={tenant?.maxConsultants}
          currentConsultants={consultantMembersCount}
          trialExpired={trialInfo?.expired}
          onImportEmployees={onImportEmployees}
          onUpdateCollaboratorTemplate={onUpdateCollaboratorTemplate}
          onAuditPiiReveal={onAuditPiiReveal}
        />
      )}

      {/* TAB: REPORTES Y FACTURACIÓN */}
      {effectiveTab === 'reportes' && (
        <div className="space-y-5">
          <HrReportsSection
            tenant={tenant}
            tenantName={tenantName || APP_CONFIG.tenantName}
            members={members}
            employees={employees}
            attendance={attendance}
            leaves={leaves}
            isAdminUser={isAdminUser}
            onUpdateReportConfig={onUpdateReportConfig}
          />

          <section className="md:hidden rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-4 flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F4F5F7] dark:bg-[#1D2125]">
              <Laptop className="h-4 w-4 text-[#0052CC] dark:text-[#579DFF]" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                Exportación Excel desde escritorio
              </p>
              <p className="mt-0.5 text-xs text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
                Abre Kaypi en tu laptop para descargar los reportes mensuales Excel y configurar feriados.
              </p>
            </div>
          </section>

          <section className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              Consolidado de facturación por cliente · {tenantName || APP_CONFIG.tenantName}
            </h2>
            <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
              Horas semanales auditadas ·{' '}
              <span className="font-mono tabular-nums">{totalHours.toFixed(1)}h</span> totales
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loadingExec || clientBillingRows.length === 0}
              onClick={handleGenerateExecutive}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-xs font-medium text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[40px] disabled:opacity-50"
            >
              {loadingExec ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              Resumen ejecutivo IA
            </button>
            <button
              type="button"
              disabled={clientBillingRows.length === 0}
              onClick={() => exportClientHoursCSV(clientBillingRows)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-4 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition min-h-[40px] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar CSV
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {clientBillingRows.map((row) => {
            const share = totalHours > 0 ? Math.round((row.totalHours / totalHours) * 100) : 0;
            return (
              <div key={row.clientName} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#172B4D] dark:text-[#B6C2CF] truncate">
                    {row.clientName}
                  </span>
                  <span className="font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                    {row.totalHours.toFixed(1)}h ({share}%)
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#EBECF0] dark:bg-[#2C333A] overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-[#0052CC] dark:bg-[#579DFF] ${shareWidthClass(share)}`}
                  />
                </div>
                <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                  {row.consultants} {row.consultants === 1 ? 'consultor' : 'consultores'}
                </p>
              </div>
            );
          })}
        </div>

        {execSummary && (
          <div className="pt-4 border-t border-[#DFE1E6] dark:border-[#38414A] space-y-2">
            <p className="text-xs font-semibold text-[#0052CC] dark:text-[#579DFF]">
              Lectura ejecutiva ·{' '}
              <span className="font-normal text-[#5E6C84] dark:text-[#8C9BAB]">
                {execSummary.source === 'gemini' ? 'Gemini AI' : 'Respaldo local'}
              </span>
            </p>
            <p className="text-sm text-[#172B4D] dark:text-[#B6C2CF]">{execSummary.summary}</p>
            {execSummary.recommendations.length > 0 && (
              <ul className="space-y-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                {execSummary.recommendations.map((rec, i) => (
                  <li key={i}>— {rec}</li>
                ))}
              </ul>
            )}
          </div>
        )}
          </section>
        </div>
      )}

      {/* TAB: SEDES Y GEOCERCAS */}
      {effectiveTab === 'sedes' && (
      <section className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 border-b border-[#DFE1E6] dark:border-[#38414A]">
          <div>
            <h2 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              Gestión de sedes y geocercas
            </h2>
            <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
              Solo etiqueta de negocio y radio de tolerancia (sin almacenamiento de coordenadas GPS).
            </p>
          </div>
          {isAdminUser && (
            <button
              type="button"
              onClick={() => setShowSiteForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition min-h-[38px] self-start sm:self-auto"
            >
              <Plus className="h-3.5 w-3.5" />
              Nueva sede
            </button>
          )}
        </div>

        {showSiteForm && isAdminUser && (
          <form
            onSubmit={handleCreateSite}
            className="px-6 py-4 bg-[#F4F5F7]/70 dark:bg-[#1D2125]/70 border-b border-[#DFE1E6] dark:border-[#38414A] grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
          >
            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                Etiqueta de sede
              </label>
              <input
                type="text"
                required
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                placeholder={`Ej: En Cliente: ${APP_CONFIG.defaultClient}`}
                className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                Tipo
              </label>
              <select
                value={siteType}
                onChange={(e) => setSiteType(e.target.value as SiteType)}
                className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
              >
                <option value="cliente">Cliente</option>
                <option value="proveedor">Proveedor</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                Ciudad / Distrito
              </label>
              <input
                type="text"
                required
                value={siteCity}
                onChange={(e) => setSiteCity(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
              />
            </div>
            <div className="sm:col-span-1">
              <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                Radio (m)
              </label>
              <input
                type="number"
                min={20}
                max={2000}
                required
                value={siteRadius}
                onChange={(e) => setSiteRadius(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]"
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={savingSite}
                className="w-full rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-3 py-2 text-xs font-medium text-white dark:text-[#1D2125] min-h-[34px] disabled:opacity-50"
              >
                {savingSite ? 'Guardando…' : 'Guardar sede'}
              </button>
            </div>
            {siteError && (
              <p className="sm:col-span-12 text-xs text-[#DE350B] dark:text-[#F87168]">{siteError}</p>
            )}
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/60 dark:bg-[#1D2125]/60 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                <th className="py-2.5 px-6 whitespace-nowrap">Sede</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Tipo</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Ciudad / Distrito</th>
                <th className="py-2.5 px-6 whitespace-nowrap text-right">Radio tolerancia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFE1E6] dark:divide-[#38414A] text-sm">
              {sites.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                    <Building2 className="mx-auto h-5 w-5 mb-1.5" />
                    Aún no hay sedes registradas.
                  </td>
                </tr>
              ) : (
                sites.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F4F5F7]/50 dark:hover:bg-[#2C333A]/50">
                    <td className="py-3 px-6 font-medium text-xs text-[#172B4D] dark:text-[#B6C2CF]">
                      {s.name}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#5E6C84] dark:text-[#8C9BAB] capitalize">
                      {s.type}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                      {s.city}
                    </td>
                    <td className="py-3 px-6 text-right font-mono text-xs tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                      {s.radiusMeters} m
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
      )}

      {/* TAB: AUDITORÍA */}
      {effectiveTab === 'auditoria' && (
      <section className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 px-6 py-4 border-b border-[#DFE1E6] dark:border-[#38414A]">
          <div>
            <div className="flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 text-[#00875A] dark:text-[#4BCE97]" />
              <h2 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                Audit Log inmutable
              </h2>
            </div>
            <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
              Registro de solo inserción protegido por reglas Firestore: ningún evento se modifica ni elimina.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#5E6C84] dark:text-[#8C9BAB] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Buscar ID o acción…"
                className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] pl-8 pr-3 py-1.5 text-xs text-[#172B4D] dark:text-[#B6C2CF] w-48"
              />
            </div>
            <div className="inline-flex items-center rounded-md bg-[#F4F5F7] dark:bg-[#1D2125] p-0.5 border border-[#DFE1E6] dark:border-[#38414A]">
              {(['TODOS', 'INTEGRO', 'AJUSTE_AUDITADO', 'OBSERVADO'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setAuditFilter(key)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded transition whitespace-nowrap ${
                    auditFilter === key
                      ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#172B4D] dark:text-[#B6C2CF]'
                      : 'text-[#5E6C84] dark:text-[#8C9BAB]'
                  }`}
                >
                  {key === 'TODOS'
                    ? 'Todos'
                    : key === 'INTEGRO'
                      ? 'Íntegro'
                      : key === 'AJUSTE_AUDITADO'
                        ? 'Auditado'
                        : 'Observado'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/60 dark:bg-[#1D2125]/60 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                <th className="py-2.5 px-5 whitespace-nowrap">Timestamp</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Usuario (Anonim.)</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Acción</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Método</th>
                <th className="py-2.5 px-5 whitespace-nowrap text-right">Integridad</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFE1E6] dark:divide-[#38414A] text-xs">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[#5E6C84] dark:text-[#8C9BAB]">
                    No se encontraron eventos con ese filtro.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F4F5F7]/50 dark:hover:bg-[#2C333A]/50">
                    <td className="py-3 px-5 font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB] whitespace-nowrap">
                      {new Date(log.timestampIso).toLocaleString('es-PE', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4 font-mono text-[#172B4D] dark:text-[#B6C2CF] whitespace-nowrap">
                      {log.anonymizedUserId}
                    </td>
                    <td className="py-3 px-4 text-[#172B4D] dark:text-[#B6C2CF]">
                      <div className="font-mono font-medium">{log.action}</div>
                      <div className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] truncate max-w-xs">
                        {log.detail}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[#5E6C84] dark:text-[#8C9BAB] whitespace-nowrap">
                      {log.validationMethod}
                    </td>
                    <td className="py-3 px-5 text-right font-mono font-medium whitespace-nowrap">
                      <span
                        className={
                          log.integrityStatus === 'INTEGRO'
                            ? 'text-[#00875A] dark:text-[#4BCE97]'
                            : log.integrityStatus === 'AJUSTE_AUDITADO'
                              ? 'text-[#0052CC] dark:text-[#579DFF]'
                              : 'text-[#DE350B] dark:text-[#F87168]'
                        }
                      >
                        {log.integrityStatus}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
      )}
    </div>
  );
};
