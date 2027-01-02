import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Building2,
  Calculator,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  Globe,
  Inbox,
  KeyRound,
  Laptop,
  Layers,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Receipt,
  Settings,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { APP_CONFIG, slugifyKey } from '../config/appConfig';
import {
  bootstrapOwnerPrivateKey,
  fetchOwnerAuthStatus,
  type OwnerAuthStatus,
} from '../lib/deviceAuth';
import { lookupIdentifierHash } from '../lib/piiCrypto';
import {
  CORPORATIVO_BASE_SEATS,
  CORPORATIVO_DEFAULT_SEATS,
  CORPORATIVO_EXTRA_SEAT_USD,
  SAAS_PLANS,
  SAAS_PLAN_ORDER,
  calculatePlanMonthlyBaseUsd,
  checkEmailDomainAdvisory,
  formatClientsQuota,
  formatPenFromUsd,
  formatUsd,
  getTrialStatus,
  isUnlimitedClients,
  parseDomainsInput,
  type SaasPlanSpec,
} from '../lib/saasPlans';
import { tenantSubdomainUrl } from '../lib/tenantSeed';
import type {
  ArdRecord,
  ConsultoraTenant,
  CostSimulatorConfig,
  IsoControlRecord,
  IsoControlStatus,
  LeadStatus,
  PaymentReviewOutcome,
  PlanOverride,
  PlatformAuditChange,
  PlatformAuditEvent,
  PlatformConfigDoc,
  PlatformSupportAccount,
  ReleaseTicketRecord,
  SaasPlan,
  TenantLead,
  TenantPayment,
  TenantStaffRole,
  TenantStatus,
} from '../types';
import { BackofficeArdTab } from './BackofficeArdTab';
import { BackofficeCostCalculatorTab } from './BackofficeCostCalculatorTab';
import { BackofficePaymentsTab, type NewPaymentInput } from './BackofficePaymentsTab';
import { BackofficePlansTab } from './BackofficePlansTab';
import { BackofficeSettingsAuditTab } from './BackofficeSettingsAuditTab';
import { ConsultoraDetailModal } from './ConsultoraDetailModal';
import {
  CriticalActionAuthModal,
  type CriticalActionDescriptor,
  type StepUpVerificationMeta,
} from './CriticalActionAuthModal';

const DRASTIC_TENANT_FIELDS = new Set([
  'Estado',
  'Plan',
  'Tarifa USD',
  'Cupo consultores',
  'Cupo clientes',
  'Correo gerente',
  'Correo RR.HH.',
  'Vigencia',
]);

interface PendingCriticalAction {
  descriptor: CriticalActionDescriptor;
  execute: (meta: StepUpVerificationMeta) => Promise<void> | void;
  resolve: () => void;
  reject: (err: Error) => void;
  rejectOnCancel: boolean;
}

export interface NewConsultoraInput {
  name: string;
  slug: string;
  ruc: string;
  domains: string[];
  clients: string[];
  headquarters: string;
  plan: SaasPlan;
  maxConsultants: number;
  maxClients: number;
  maxHrUsers: number;
  maxManagers: number;
  monthlyFeeUsd: number;
  managerName: string;
  managerEmail: string;
  managerPhone: string;
  hrEmail: string;
}

interface PlatformBackofficeViewProps {
  tenants: ConsultoraTenant[];
  payments: TenantPayment[];
  leads: TenantLead[];
  simulatorConfig: CostSimulatorConfig;
  platformConfig: PlatformConfigDoc;
  effectivePlans: Record<SaasPlan, SaasPlanSpec>;
  platformAuditLogs: PlatformAuditEvent[];
  consultantCounts: Record<string, number>;
  ownerEmail?: string;
  actorEmail?: string;
  isSupportMode?: boolean;
  supportStaff?: PlatformSupportAccount[];
  onAddSupportStaff?: (input: {
    fullName: string;
    email: string;
    roleLabel: string;
    phone?: string;
  }) => Promise<void>;
  onToggleSupportStatus?: (staffId: string) => Promise<void>;
  onSimulatorChange: (next: CostSimulatorConfig) => void;
  onCreateTenant: (input: NewConsultoraInput) => Promise<void>;
  onUpdateTenant: (
    updated: ConsultoraTenant,
    reason: string,
    changes: PlatformAuditChange[]
  ) => Promise<void>;
  onSavePlanOverride: (
    planId: SaasPlan,
    override: PlanOverride,
    reason: string,
    changes: PlatformAuditChange[]
  ) => Promise<void>;
  onSavePlatformConfig: (
    nextConfig: PlatformConfigDoc,
    reason: string,
    changes: PlatformAuditChange[]
  ) => Promise<void>;
  onResyncDirectory: () => Promise<void>;
  onToggleTenantStatus: (tenantId: string, nextStatus: TenantStatus) => void;
  onExtendTrial?: (tenantId: string, extraDays: number) => void;
  onCreatePayment: (input: NewPaymentInput) => Promise<void>;
  onReviewPayment?: (
    paymentId: string,
    outcome: PaymentReviewOutcome,
    reviewNote: string,
    authMethodLabel?: string
  ) => Promise<void>;
  onUpdatePaymentStatus: (
    paymentId: string,
    status: 'verificado' | 'rechazado',
    authMethodLabel?: string
  ) => Promise<void>;
  onOpenContract?: (tenant: ConsultoraTenant) => void;
  onUpdateLeadStatus: (leadId: string, status: LeadStatus) => void;
  onAddStaffAccount?: (input: {
    role: TenantStaffRole;
    fullName: string;
    email: string;
    phone?: string;
    tenantId?: string;
  }) => void | Promise<void>;
  onToggleStaffStatus?: (staffId: string, tenantId?: string) => void;
  isoControls?: IsoControlRecord[];
  releaseTickets?: ReleaseTicketRecord[];
  ardItems?: ArdRecord[];
  onSaveIsoControl?: (updated: IsoControlRecord, previousStatus: IsoControlStatus) => Promise<void>;
  onSaveReleaseTicket?: (ticket: ReleaseTicketRecord, isNew: boolean) => Promise<void>;
  onSaveArdItem?: (item: ArdRecord, mode: 'create' | 'edit' | 'archive' | 'restore') => Promise<void>;
}

type BackofficeTab =
  | 'consultoras'
  | 'solicitudes'
  | 'planes'
  | 'pagos'
  | 'costos'
  | 'configuracion'
  | 'ard';

const SEAT_BAR_CLASSES = [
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

function seatBarWidthClass(pct: number): string {
  const step = Math.max(1, Math.min(20, Math.round(pct / 5)));
  return SEAT_BAR_CLASSES[step - 1] || 'w-[5%]';
}

export const PlatformBackofficeView: React.FC<PlatformBackofficeViewProps> = ({
  tenants,
  payments,
  leads,
  simulatorConfig,
  platformConfig,
  effectivePlans,
  platformAuditLogs,
  consultantCounts,
  ownerEmail,
  actorEmail,
  isSupportMode = false,
  supportStaff = [],
  onAddSupportStaff,
  onToggleSupportStatus,
  onSimulatorChange,
  onCreateTenant,
  onUpdateTenant,
  onSavePlanOverride,
  onSavePlatformConfig,
  onResyncDirectory,
  onToggleTenantStatus,
  onExtendTrial,
  onCreatePayment,
  onReviewPayment,
  onUpdatePaymentStatus,
  onOpenContract,
  onUpdateLeadStatus,
  onAddStaffAccount,
  onToggleStaffStatus,
  isoControls = [],
  releaseTickets = [],
  ardItems = [],
  onSaveIsoControl,
  onSaveReleaseTicket,
  onSaveArdItem,
}) => {
  const [tab, setTab] = useState<BackofficeTab>('consultoras');
  const [paymentTargetTenantId, setPaymentTargetTenantId] = useState<string | undefined>(undefined);
  const [detailTenantId, setDetailTenantId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [revealManagers, setRevealManagers] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [convertingLeadId, setConvertingLeadId] = useState<string | null>(null);
  const [pendingCriticalAction, setPendingCriticalAction] =
    useState<PendingCriticalAction | null>(null);

  useEffect(() => {
    if (isSupportMode && (tab === 'costos' || tab === 'configuracion')) {
      setTab('consultoras');
    }
  }, [isSupportMode, tab]);

  const requestStepUp = (
    descriptor: CriticalActionDescriptor,
    execute: (meta: StepUpVerificationMeta) => Promise<void> | void,
    options?: { rejectOnCancel?: boolean }
  ): Promise<void> =>
    new Promise<void>((resolve, reject) => {
      setPendingCriticalAction({
        descriptor,
        execute,
        resolve,
        reject,
        rejectOnCancel: options?.rejectOnCancel ?? true,
      });
    });

  const handleCancelCriticalAction = () => {
    const current = pendingCriticalAction;
    setPendingCriticalAction(null);
    if (!current) return;
    if (current.rejectOnCancel) {
      current.reject(new Error('STEP_UP_CANCELLED'));
    } else {
      current.resolve();
    }
  };

  const handleVerifyCriticalAction = async (meta: StepUpVerificationMeta) => {
    const current = pendingCriticalAction;
    if (!current) return;
    await current.execute(meta);
    setPendingCriticalAction(null);
    current.resolve();
  };

  const handleGuardedUpdateTenant = async (
    updated: ConsultoraTenant,
    reason: string,
    changes: PlatformAuditChange[]
  ) => {
    const isDrastic = changes.some((c) => DRASTIC_TENANT_FIELDS.has(c.field));
    if (!isDrastic) {
      await onUpdateTenant(updated, reason, changes);
      setDetailTenantId(null);
      return;
    }
    await requestStepUp(
      {
        title: 'Confirmar edición crítica de consultora',
        subtitle:
          'Esta actualización modifica parámetros sensibles de contrato, estado, cupos o correos de administración.',
        targetLabel: updated.name,
        severity: 'high',
        changes,
      },
      async (meta) => {
        await onUpdateTenant(updated, `${reason} · [Autorizado: ${meta.label}]`, changes);
        setDetailTenantId(null);
      },
      { rejectOnCancel: true }
    );
  };

  const handleGuardedToggleTenantStatus = (tenant: ConsultoraTenant) => {
    const nextStatus: TenantStatus = tenant.status === 'suspendido' ? 'activo' : 'suspendido';
    void requestStepUp(
      {
        title: nextStatus === 'suspendido' ? 'Suspender acceso de consultora' : 'Reactivar consultora',
        subtitle:
          nextStatus === 'suspendido'
            ? 'Al suspender, los colaboradores, líderes y RR.HH. de esta consultora perderán acceso inmediato.'
            : 'Se restablecerá el acceso operativo de todos los usuarios activos de esta consultora.',
        targetLabel: tenant.name,
        severity: 'high',
        changes: [{ field: 'Estado', before: tenant.status, after: nextStatus }],
      },
      () => {
        onToggleTenantStatus(tenant.id, nextStatus);
      },
      { rejectOnCancel: false }
    );
  };

  const handleGuardedExtendTrial = (tenant: ConsultoraTenant, extraDays: number) => {
    if (!onExtendTrial) return;
    void requestStepUp(
      {
        title: `Extender periodo de prueba (+${extraDays} días)`,
        subtitle: 'Se ampliará la fecha de vencimiento del piloto Freemium sin cobro asociado.',
        targetLabel: tenant.name,
        severity: 'medium',
        changes: [{ field: 'Vigencia prueba', before: 'Actual', after: `+${extraDays} días` }],
      },
      () => {
        onExtendTrial(tenant.id, extraDays);
      },
      { rejectOnCancel: false }
    );
  };

  const handleGuardedSavePlanOverride = async (
    planId: SaasPlan,
    override: PlanOverride,
    reason: string,
    changes: PlatformAuditChange[]
  ) => {
    const spec = effectivePlans[planId] || SAAS_PLANS[planId];
    await requestStepUp(
      {
        title: `Confirmar cambio en plan ${spec.label}`,
        subtitle:
          'Los nuevos precios y límites aplicarán a futuras consultoras y próximas renovaciones, quedando registrados en auditoría.',
        targetLabel: `Plan ${spec.label}`,
        severity: 'high',
        changes,
      },
      async (meta) => {
        await onSavePlanOverride(
          planId,
          override,
          `${reason} · [Autorizado: ${meta.label}]`,
          changes
        );
      },
      { rejectOnCancel: true }
    );
  };

  const handleGuardedCreatePayment = async (input: NewPaymentInput) => {
    const safeInput: NewPaymentInput = isSupportMode
      ? { ...input, verifyImmediately: false }
      : input;
    if (!safeInput.verifyImmediately) {
      await onCreatePayment(safeInput);
      return;
    }
    const targetTenant = tenants.find((t) => t.id === safeInput.tenantId);
    const planLabel = (effectivePlans[safeInput.plan] || SAAS_PLANS[safeInput.plan]).label;
    await requestStepUp(
      {
        title: 'Registrar y verificar pago inmediatamente',
        subtitle:
          'Esta acción aprobará el comprobante y actualizará el plan, cupos y vigencia de la consultora al instante.',
        targetLabel: targetTenant?.name || 'Consultora',
        severity: 'high',
        changes: [
          { field: 'Plan', before: targetTenant?.plan || 'actual', after: planLabel },
          { field: 'Monto', before: 'Pendiente', after: `$${safeInput.amountUsd.toFixed(2)} USD` },
          { field: 'Operación', before: '—', after: safeInput.operationNumber },
          { field: 'Período', before: '—', after: safeInput.periodLabel },
        ],
      },
      async () => {
        await onCreatePayment(safeInput);
      },
      { rejectOnCancel: true }
    );
  };

  const handleGuardedReviewPayment = async (
    paymentId: string,
    outcome: PaymentReviewOutcome,
    reviewNote: string
  ) => {
    if (!onReviewPayment) return;
    const payment = payments.find((p) => p.id === paymentId);
    await requestStepUp(
      {
        title:
          outcome === 'conforme'
            ? 'Confirmar pre-revisión conforme (Soporte)'
            : 'Registrar comprobante con observaciones (Soporte)',
        subtitle:
          'Tu validación quedará firmada con OTP/Passkey y pasará a la cola de Dictamen Final del Admin Maestro.',
        targetLabel: payment ? `${payment.tenantName} · Op. ${payment.operationNumber}` : 'Pago SaaS',
        severity: 'high',
        changes: [
          {
            field: 'Pre-revisión Soporte',
            before: payment?.status || 'pendiente_verificacion',
            after: outcome === 'conforme' ? 'Revisado: Conforme' : 'Revisado: Con observaciones',
          },
          {
            field: 'Observación',
            before: '—',
            after: reviewNote.trim(),
          },
        ],
      },
      async (meta) => {
        await onReviewPayment(paymentId, outcome, reviewNote.trim(), meta.label);
      },
      { rejectOnCancel: true }
    );
  };

  const handleGuardedUpdatePaymentStatus = async (
    paymentId: string,
    status: 'verificado' | 'rechazado'
  ) => {
    if (isSupportMode) return;
    const payment = payments.find((p) => p.id === paymentId);
    const isApprove = status === 'verificado';
    await requestStepUp(
      {
        title: isApprove ? 'Dictamen Final: Aprobar pago y activar vigencia' : 'Dictamen Final: Rechazar comprobante',
        subtitle: isApprove
          ? 'Se confirmará el ingreso bancario y se activará o renovará el plan contratado de la consultora.'
          : 'El comprobante quedará marcado como rechazado y no extenderá la vigencia de la consultora.',
        targetLabel: payment ? `${payment.tenantName} · Op. ${payment.operationNumber}` : 'Pago SaaS',
        severity: 'high',
        changes: payment
          ? [
              { field: 'Estado pago', before: payment.status, after: status },
              { field: 'Monto', before: `$${payment.amountUsd.toFixed(2)} USD`, after: isApprove ? 'Aprobado' : 'Rechazado' },
              { field: 'Período', before: payment.periodLabel, after: isApprove ? 'Activado' : 'Sin cambios' },
            ]
          : undefined,
      },
      async (meta) => {
        await onUpdatePaymentStatus(paymentId, status, meta.label);
      },
      { rejectOnCancel: false }
    );
  };

  const handleGuardedSavePlatformConfig = async (
    nextConfig: PlatformConfigDoc,
    reason: string,
    changes: PlatformAuditChange[]
  ) => {
    await requestStepUp(
      {
        title: 'Confirmar parámetros globales de Kaypi',
        subtitle:
          'Estos ajustes impactan tipo de cambio, IGV, días de prueba o sedes predeterminadas en toda la plataforma.',
        targetLabel: 'Configuración Maestra Global',
        severity: 'high',
        changes,
      },
      async (meta) => {
        await onSavePlatformConfig(
          nextConfig,
          `${reason} · [Autorizado: ${meta.label}]`,
          changes
        );
      },
      { rejectOnCancel: true }
    );
  };

  // Per-consultora access manager modal state (Gerente + RR.HH. / Líderes only)
  const [accessTenantId, setAccessTenantId] = useState<string | null>(null);
  const [staffRole, setStaffRole] = useState<TenantStaffRole>('rrhh');
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffSaving, setStaffSaving] = useState(false);
  const [staffError, setStaffError] = useState('');

  // Owner 2FA security key generation modal state
  const [ownerStatus, setOwnerStatus] = useState<OwnerAuthStatus | null>(null);
  const [showSecurityModal, setShowSecurityModal] = useState(false);
  const [keyEmailInput, setKeyEmailInput] = useState(() => (ownerEmail || '').trim().toLowerCase());
  const [keyGenerating, setKeyGenerating] = useState(false);
  const [keyError, setKeyError] = useState('');
  const [copiedKeyKind, setCopiedKeyKind] = useState<'primary' | 'backup' | null>(null);
  const [generatedKeys, setGeneratedKeys] = useState<{
    privateKey: string;
    keyHash: string;
    backupKey: string;
    backupKeyHash: string;
    createdAtIso: string;
    ownerEmail: string;
  } | null>(null);

  useEffect(() => {
    let mounted = true;
    void fetchOwnerAuthStatus().then((st) => {
      if (mounted) setOwnerStatus(st);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (ownerEmail && !keyEmailInput) {
      setKeyEmailInput(ownerEmail.trim().toLowerCase());
    }
  }, [ownerEmail, keyEmailInput]);

  const handleGenerateOwnerKeys = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmail = (keyEmailInput || ownerEmail || '').trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes('@')) {
      setKeyError('Ingresa tu correo autorizado de Director de Plataforma.');
      return;
    }
    setKeyGenerating(true);
    setKeyError('');
    const res = await bootstrapOwnerPrivateKey(targetEmail);
    setKeyGenerating(false);
    if (!res.ok) {
      setKeyError(res.error);
      return;
    }
    setGeneratedKeys({
      privateKey: res.privateKey,
      keyHash: res.keyHash,
      backupKey: res.backupKey,
      backupKeyHash: res.backupKeyHash,
      createdAtIso: res.createdAtIso,
      ownerEmail: res.ownerEmail || targetEmail,
    });
    const st = await fetchOwnerAuthStatus();
    if (st) setOwnerStatus(st);
  };

  const handleCopyOwnerKey = async (kind: 'primary' | 'backup') => {
    if (!generatedKeys) return;
    try {
      await navigator.clipboard.writeText(
        kind === 'primary' ? generatedKeys.privateKey : generatedKeys.backupKey
      );
      setCopiedKeyKind(kind);
      window.setTimeout(() => setCopiedKeyKind(null), 2000);
    } catch {
      setKeyError('No se pudo copiar al portapapeles. Usa los botones de descarga.');
    }
  };

  const handleDownloadOwnerKey = (kind: 'primary' | 'backup') => {
    if (!generatedKeys) return;
    const content =
      kind === 'primary'
        ? [
            '# Kaypi — Llave Privada Principal (CONFIDENCIAL · USO DIARIO)',
            `# Generada: ${generatedKeys.createdAtIso}`,
            `# Correo principal: ${generatedKeys.ownerEmail}`,
            '#',
            '# 1) Guarda PRIVATE_KEY en tu gestor de contraseñas (1Password / Bitwarden).',
            '# 2) Pega PLATFORM_OWNER_EMAIL y PLATFORM_OWNER_KEY_HASH (solo el hash scrypt) en Render Secrets.',
            '# 3) Borra este archivo de Descargas luego de resguardarlo.',
            '',
            `PLATFORM_OWNER_EMAIL=${generatedKeys.ownerEmail}`,
            '# Llave para ingresar al Backoffice (NO subir a Render si usas el hash):',
            `PRIVATE_KEY=${generatedKeys.privateKey}`,
            '# Variable recomendada para Render Secrets:',
            `PLATFORM_OWNER_KEY_HASH=${generatedKeys.keyHash}`,
            '',
          ].join('\n')
        : [
            '# Kaypi — Llave de Emergencia / Backup (CONFIDENCIAL · SOLO OFFLINE)',
            `# Generada: ${generatedKeys.createdAtIso}`,
            '#',
            '# 1) Guárdala SEPARADA de tu llave principal (USB cifrada, caja fuerte o copia impresa).',
            '# 2) Pega PLATFORM_OWNER_BACKUP_KEY_HASH en Render Secrets (y opcionalmente PLATFORM_OWNER_BACKUP_EMAIL).',
            '# 3) Al ingresar con esta llave se revocan automáticamente las sesiones previas.',
            '',
            `BACKUP_RECOVERY_KEY=${generatedKeys.backupKey}`,
            `PLATFORM_OWNER_BACKUP_KEY_HASH=${generatedKeys.backupKeyHash}`,
            '',
          ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download =
      kind === 'primary' ? 'kaypi-owner-primary.key' : 'kaypi-owner-backup.key';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const closeSecurityModal = () => {
    setShowSecurityModal(false);
    setGeneratedKeys(null);
    setKeyError('');
    setCopiedKeyKind(null);
  };

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [ruc, setRuc] = useState('');
  const [domainsInput, setDomainsInput] = useState('');
  const [clientsInput, setClientsInput] = useState('');
  const [headquarters, setHeadquarters] = useState('');
  const [plan, setPlan] = useState<SaasPlan>('freemium');
  const [corpSeats, setCorpSeats] = useState<number>(CORPORATIVO_DEFAULT_SEATS);
  const [managerName, setManagerName] = useState('');
  const [managerEmail, setManagerEmail] = useState('');
  const [managerPhone, setManagerPhone] = useState('');
  const [hrEmail, setHrEmail] = useState('');

  const exchangeRate = platformConfig.exchangeRate || simulatorConfig.exchangeRate;
  const accessTenant = useMemo(
    () => (accessTenantId ? tenants.find((t) => t.id === accessTenantId) || null : null),
    [accessTenantId, tenants]
  );
  const detailTenant = useMemo(
    () => (detailTenantId ? tenants.find((t) => t.id === detailTenantId) || null : null),
    [detailTenantId, tenants]
  );
  const staffDomainAdvisory = useMemo(
    () =>
      accessTenant
        ? checkEmailDomainAdvisory(staffEmail, accessTenant.domains || [])
        : { mismatch: false, domain: '', message: '' },
    [accessTenant, staffEmail]
  );
  const planAuditLogs = useMemo(
    () => platformAuditLogs.filter((ev) => ev.category === 'plan'),
    [platformAuditLogs]
  );

  const handleCreateTenantStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessTenant || !onAddStaffAccount) return;
    setStaffError('');
    const cleanName = staffName.trim();
    const cleanEmail = staffEmail.trim().toLowerCase();
    if (cleanName.length < 2) {
      setStaffError('Ingresa el nombre completo.');
      return;
    }
    if (!cleanEmail.includes('@')) {
      setStaffError('Ingresa un correo corporativo válido.');
      return;
    }
    const staffList = accessTenant.staffAccounts || [];
    const activeHrCount = staffList.filter((s) => s.role === 'rrhh' && s.status === 'activo').length;
    const emailHash = await lookupIdentifierHash(cleanEmail);
    if (
      cleanEmail === accessTenant.managerEmail.toLowerCase() ||
      staffList.some(
        (s) =>
          (emailHash && s.emailHash === emailHash) ||
          (!s.email.includes('•') && s.email.toLowerCase() === cleanEmail)
      ) ||
      (emailHash && accessTenant.hrEmailHash === emailHash) ||
      (accessTenant.hrEmail &&
        !accessTenant.hrEmail.includes('•') &&
        accessTenant.hrEmail.toLowerCase() === cleanEmail)
    ) {
      setStaffError('Ese correo ya está asignado en el equipo de gestión de esta consultora.');
      return;
    }
    if (staffRole === 'rrhh' && activeHrCount >= accessTenant.maxHrUsers) {
      const pSpec = SAAS_PLANS[accessTenant.plan] || SAAS_PLANS.freemium;
      setStaffError(
        `El plan ${pSpec.label} permite máximo ${accessTenant.maxHrUsers} ${
          accessTenant.maxHrUsers === 1 ? 'cuenta RR.HH. activa' : 'cuentas RR.HH. activas'
        }.`
      );
      return;
    }

    setStaffSaving(true);
    try {
      await onAddStaffAccount({
        role: staffRole,
        fullName: cleanName,
        email: cleanEmail,
        phone: staffPhone.trim() || undefined,
        tenantId: accessTenant.id,
      });
      setStaffName('');
      setStaffEmail('');
      setStaffPhone('');
      setStaffRole('rrhh');
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'No se pudo habilitar la cuenta.');
    } finally {
      setStaffSaving(false);
    }
  };

  const stats = useMemo(() => {
    const active = tenants.filter((t) => t.status === 'activo').length;
    const trial = tenants.filter((t) => t.plan === 'freemium' && t.status !== 'suspendido').length;
    const mrr = tenants
      .filter((t) => t.status !== 'suspendido')
      .reduce((sum, t) => sum + Number(t.monthlyFeeUsd || 0), 0);
    const pendingPayments = payments.filter((p) => p.status === 'pendiente_verificacion').length;
    const reviewedBySupport = payments.filter((p) => p.status === 'revisado_soporte').length;
    const totalSeats = tenants.reduce((sum, t) => sum + Number(t.maxConsultants || 0), 0);
    const usedSeats = Object.values(consultantCounts).reduce((sum, n) => sum + n, 0);
    return { active, trial, mrr, pendingPayments, reviewedBySupport, totalSeats, usedSeats };
  }, [tenants, payments, consultantCounts]);

  const effectiveSlug = useMemo(
    () => slugifyKey(slug || name).replace(/_/g, '-').slice(0, 28),
    [slug, name]
  );

  const selectedPlanSpec = effectivePlans[plan] || SAAS_PLANS[plan];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (name.trim().length < 2) {
      setFormError('Ingresa el nombre comercial de la consultora.');
      return;
    }
    if (!effectiveSlug) {
      setFormError('Define un subdominio válido.');
      return;
    }
    if (tenants.some((t) => t.slug === effectiveSlug)) {
      setFormError(`El subdominio "${effectiveSlug}.${APP_CONFIG.saasBaseDomain}" ya está registrado.`);
      return;
    }
    if (managerName.trim().length < 2 || !managerEmail.includes('@')) {
      setFormError('Completa el nombre y correo válido del Gerente de Servicio.');
      return;
    }

    const parsedDomains = parseDomainsInput(domainsInput);
    const parsedClientsRaw = clientsInput
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);
    const parsedClients =
      parsedClientsRaw.length > 0 ? parsedClientsRaw : ['Cliente Principal'];

    const effectiveMaxConsultants =
      plan === 'corporativo'
        ? Math.max(CORPORATIVO_BASE_SEATS + 1, corpSeats)
        : selectedPlanSpec.maxConsultants;
    const effectiveMonthlyFee = calculatePlanMonthlyBaseUsd(
      plan,
      effectiveMaxConsultants,
      effectivePlans
    );

    if (!isUnlimitedClients(selectedPlanSpec.maxClients) && parsedClients.length > selectedPlanSpec.maxClients) {
      setFormError(
        `El plan ${selectedPlanSpec.label} permite máximo ${selectedPlanSpec.maxClients} ${
          selectedPlanSpec.maxClients === 1 ? 'cliente final' : 'clientes finales'
        }.`
      );
      return;
    }

    setSaving(true);
    try {
      await onCreateTenant({
        name: name.trim(),
        slug: effectiveSlug,
        ruc: ruc.trim() || '20600000000',
        domains: parsedDomains.length > 0 ? parsedDomains : [`${effectiveSlug}.pe`],
        clients: parsedClients,
        headquarters: headquarters.trim() || `Oficina ${name.trim()}`,
        plan,
        maxConsultants: effectiveMaxConsultants,
        maxClients: selectedPlanSpec.maxClients,
        maxHrUsers: selectedPlanSpec.maxHrUsers,
        maxManagers: selectedPlanSpec.maxManagers,
        monthlyFeeUsd: effectiveMonthlyFee,
        managerName: managerName.trim(),
        managerEmail: managerEmail.trim().toLowerCase(),
        managerPhone: managerPhone.trim(),
        hrEmail: hrEmail.trim().toLowerCase(),
      });
      setName('');
      setSlug('');
      setRuc('');
      setDomainsInput('');
      setClientsInput('');
      setHeadquarters('');
      setManagerName('');
      setManagerEmail('');
      setManagerPhone('');
      setHrEmail('');
      setPlan('freemium');
      setCorpSeats(CORPORATIVO_DEFAULT_SEATS);
      if (convertingLeadId) {
        onUpdateLeadStatus(convertingLeadId, 'convertido');
        setConvertingLeadId(null);
      }
      setShowCreate(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo dar de alta la consultora.');
    } finally {
      setSaving(false);
    }
  };

  const openPaymentForTenant = (tenantId: string) => {
    setPaymentTargetTenantId(tenantId);
    setTab('pagos');
  };

  const startLeadConversion = (lead: TenantLead) => {
    setName(lead.companyName);
    setSlug(lead.requestedSlug);
    setPlan(lead.recommendedPlan);
    if (lead.recommendedPlan === 'corporativo') {
      setCorpSeats(Math.max(251, lead.consultantsCount || 350));
    }
    setManagerName(lead.contactName);
    setManagerEmail(lead.contactEmail);
    setManagerPhone(lead.contactPhone);
    setHrEmail('');
    setConvertingLeadId(lead.id);
    setTab('consultoras');
    setShowCreate(true);
  };

  const newLeadsCount = useMemo(
    () => leads.filter((l) => l.status === 'nuevo').length,
    [leads]
  );

  return (
    <div className="space-y-6">
      {/* Header banner */}
      <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-[#0052CC] dark:text-[#579DFF]">
            <ShieldCheck className="h-4 w-4" />
            <span>
              {isSupportMode
                ? `Backoffice ${APP_CONFIG.appName} · Equipo de Soporte`
                : `Backoffice ${APP_CONFIG.appName}`}
            </span>
          </div>
          <h1 className="mt-1 text-lg sm:text-xl font-semibold tracking-tight text-[#172B4D] dark:text-[#E2E8F0]">
            {isSupportMode ? 'Cartera y pre-revisión de pagos' : 'Cartera de consultoras'}
          </h1>
          <p className="mt-0.5 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
            {isSupportMode
              ? 'Modo Soporte: consulta cartera, planes y contratos, y marca comprobantes como revisados para el dictamen final del Admin Maestro.'
              : 'Gestiona consultoras, cuentas de administración, planes, contratos y pagos desde un solo lugar.'}
          </p>
        </div>

        {!isSupportMode && (
          <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto shrink-0">
            <button
              type="button"
              onClick={() => {
                setKeyError('');
                setShowSecurityModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3.5 py-2.5 text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <KeyRound className="h-3.5 w-3.5 text-[#0052CC] dark:text-[#579DFF]" />
              Llave 2FA
            </button>

            <button
              type="button"
              onClick={() => {
                setTab('consultoras');
                setShowCreate((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2.5 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition whitespace-nowrap shrink-0 min-h-[40px]"
            >
              {showCreate && tab === 'consultoras' ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {showCreate && tab === 'consultoras' ? 'Cerrar formulario' : 'Nueva consultora'}
            </button>
          </div>
        )}
      </section>

      {/* Unconfigured 2FA Security Key Prompt */}
      {!isSupportMode && ownerStatus && !ownerStatus.configured && (
        <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#FF991F]/40 dark:border-[#F5CD47]/40 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="min-w-0">
            <p className="font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
              Llave de seguridad 2FA pendiente de generación
            </p>
            <p className="text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
              Genera tu par de llaves maestras (Principal + Respaldo) para respaldo 2FA en Render.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setKeyError('');
              setShowSecurityModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0052CC] dark:bg-[#579DFF] px-3.5 py-2 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition whitespace-nowrap shrink-0 self-start sm:self-auto min-h-[36px]"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Generar llave ahora
          </button>
        </section>
      )}

      {/* Mobile hint: Backoffice is desktop-first */}
      <section className="md:hidden rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-4 flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F7F8FA] dark:bg-[#1D2125]">
          <Laptop className="h-4 w-4 text-[#0052CC] dark:text-[#579DFF]" />
        </span>
        <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
          El Backoffice (pagos, comprobantes y calculadora de costos) está optimizado para laptop o escritorio.
        </p>
      </section>

      {/* Section Tabs */}
      <nav
        aria-label="Secciones del Backoffice"
        className="flex items-center gap-1 rounded-xl bg-[#F0F2F5] dark:bg-[#1D2125] p-1 border border-[#E4E6EB] dark:border-[#38414A] overflow-x-auto"
      >
        {(
          [
            { id: 'consultoras', label: 'Consultoras', icon: Building2 },
            {
              id: 'solicitudes',
              label: newLeadsCount > 0 ? `Solicitudes (${newLeadsCount})` : 'Solicitudes',
              icon: Inbox,
            },
            { id: 'planes', label: 'Planes y límites', icon: Layers },
            {
              id: 'pagos',
              label:
                (isSupportMode ? stats.pendingPayments : stats.pendingPayments + stats.reviewedBySupport) > 0
                  ? `Pagos y comprobantes (${isSupportMode ? stats.pendingPayments : stats.pendingPayments + stats.reviewedBySupport})`
                  : 'Pagos y comprobantes',
              icon: Receipt,
            },
            ...(!isSupportMode
              ? [
                  { id: 'costos' as const, label: 'Calculadora', icon: Calculator },
                  { id: 'configuracion' as const, label: 'Config. y auditoría', icon: Settings },
                ]
              : []),
            { id: 'ard', label: 'ARD, ISO y Pases', icon: BookOpen },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                if (item.id !== 'pagos') setPaymentTargetTenantId(undefined);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition whitespace-nowrap shrink-0 min-h-[36px] ${
                active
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

      {/* TAB 1: CONSULTORAS */}
      {tab === 'consultoras' && (
        <div className="space-y-6">
          {/* Compact SaaS KPIs */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-4">
              <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Consultoras</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#172B4D] dark:text-[#E2E8F0]">
                {tenants.length}
              </p>
              <p className="mt-0.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                {stats.active} pagas · {stats.trial} en Freemium
              </p>
            </div>

            <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-4">
              <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">MRR recurrente</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#00875A] dark:text-[#4BCE97]">
                {formatUsd(stats.mrr)}
              </p>
              <p className="mt-0.5 text-[11px] font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                ~{formatPenFromUsd(stats.mrr, exchangeRate)} / mes
              </p>
            </div>

            <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-4">
              <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Pagos en cola</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#172B4D] dark:text-[#E2E8F0]">
                {stats.pendingPayments + stats.reviewedBySupport}
              </p>
              <p className="mt-0.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                {stats.pendingPayments} pend. · {stats.reviewedBySupport} rev. soporte
              </p>
            </div>

            <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-4">
              <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Consultores / Cupo</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#172B4D] dark:text-[#E2E8F0]">
                {stats.usedSeats}
                <span className="text-sm font-normal text-[#5E6C84] dark:text-[#8C9BAB]">
                  /{stats.totalSeats}
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">Sin contar RR.HH. / Gerente</p>
            </div>
          </section>

          {/* Create Tenant Form */}
          {!isSupportMode && showCreate && (
            <form
              onSubmit={handleSubmit}
              className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#0052CC]/30 dark:border-[#579DFF]/40 p-6 space-y-5"
            >
              <div>
                <h2 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                  Dar de alta nueva consultora
                </h2>
                <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                  Plan seleccionado: <strong>{selectedPlanSpec.label}</strong> —{' '}
                  {plan === 'corporativo' ? corpSeats : selectedPlanSpec.maxConsultants} consultores,{' '}
                  {isUnlimitedClients(selectedPlanSpec.maxClients)
                    ? 'clientes ilimitados'
                    : `${selectedPlanSpec.maxClients} ${selectedPlanSpec.maxClients === 1 ? 'cliente' : 'clientes'}`}
                  , {selectedPlanSpec.maxHrUsers} RR.HH., {selectedPlanSpec.maxManagers}{' '}
                  {selectedPlanSpec.maxManagers === 1 ? 'Gerente' : 'Gerentes'}.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                    Nombre comercial *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej: Apex Consulting Perú"
                    className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                    Subdominio *
                  </label>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="ej: apex"
                    className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF]"
                  />
                  <p className="mt-1 text-[11px] font-mono text-[#0052CC] dark:text-[#579DFF] truncate">
                    {effectiveSlug ? `${effectiveSlug}.${APP_CONFIG.saasBaseDomain}` : `subdominio.${APP_CONFIG.saasBaseDomain}`}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                    Plan comercial
                  </label>
                  <select
                    value={plan}
                    onChange={(e) => setPlan(e.target.value as SaasPlan)}
                    className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
                  >
                    {SAAS_PLAN_ORDER.map((id) => {
                      const p = effectivePlans[id] || SAAS_PLANS[id];
                      const clientLabel = isUnlimitedClients(p.maxClients) ? 'ilimitados' : `${p.maxClients} cli.`;
                      const priceLabel =
                        id === 'freemium'
                          ? `Gratis ${p.trialDays || platformConfig.defaultTrialDays}d`
                          : id === 'corporativo'
                            ? `$${p.monthlyFeeUsd} + $${(p.extraConsultantUsd ?? CORPORATIVO_EXTRA_SEAT_USD).toFixed(2)}/extra`
                            : `$${p.monthlyFeeUsd}/mes`;
                      return (
                        <option key={id} value={id}>
                          {p.label} — {id === 'corporativo' ? '251–500+' : p.maxConsultants} cons. / {clientLabel} ({priceLabel})
                        </option>
                      );
                    })}
                  </select>
                </div>

                {plan === 'corporativo' && (
                  <div>
                    <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                      Consultores Corporativo (251–5,000)
                    </label>
                    <input
                      type="number"
                      min={251}
                      max={5000}
                      value={corpSeats}
                      onChange={(e) =>
                        setCorpSeats(Math.max(251, Math.min(5000, Number(e.target.value) || 251)))
                      }
                      className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]"
                    />
                    <p className="mt-1 text-[11px] font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                      {formatUsd(calculatePlanMonthlyBaseUsd('corporativo', corpSeats, effectivePlans))}/mes (${selectedPlanSpec.monthlyFeeUsd} + {Math.max(0, corpSeats - CORPORATIVO_BASE_SEATS)} × ${(selectedPlanSpec.extraConsultantUsd ?? CORPORATIVO_EXTRA_SEAT_USD).toFixed(2)} · IGV incl.)
                    </p>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                    RUC
                  </label>
                  <input
                    type="text"
                    value={ruc}
                    onChange={(e) => setRuc(e.target.value)}
                    placeholder="20601234567"
                    className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                    Dominios de correo (coma)
                  </label>
                  <input
                    type="text"
                    value={domainsInput}
                    onChange={(e) => setDomainsInput(e.target.value)}
                    placeholder="apex.pe, apexconsulting.com"
                    className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                    Clientes ({isUnlimitedClients(selectedPlanSpec.maxClients) ? 'ilimitados' : `máx. ${selectedPlanSpec.maxClients}`})
                  </label>
                  <input
                    type="text"
                    value={clientsInput}
                    onChange={(e) => setClientsInput(e.target.value)}
                    placeholder={selectedPlanSpec.maxClients === 1 ? 'Ej: Interbank' : 'BCP, BBVA'}
                    className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                    Gerente de Servicio (1 cupo aparte) *
                  </label>
                  <input
                    type="text"
                    required
                    value={managerName}
                    onChange={(e) => setManagerName(e.target.value)}
                    placeholder="Nombre completo"
                    className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                    Correo del Gerente *
                  </label>
                  <input
                    type="email"
                    required
                    value={managerEmail}
                    onChange={(e) => setManagerEmail(e.target.value)}
                    placeholder="gerente@consultora.pe"
                    className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                    Teléfono del Gerente
                  </label>
                  <input
                    type="text"
                    value={managerPhone}
                    onChange={(e) => setManagerPhone(e.target.value)}
                    placeholder="999888777"
                    className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                    Correo RR.HH. inicial (opcional)
                  </label>
                  <input
                    type="email"
                    value={hrEmail}
                    onChange={(e) => setHrEmail(e.target.value)}
                    placeholder="Opcional: el Admin Maestro puede crearlo luego"
                    className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                    Sede principal
                  </label>
                  <input
                    type="text"
                    value={headquarters}
                    onChange={(e) => setHeadquarters(e.target.value)}
                    placeholder="Ej: Oficina Apex — San Isidro"
                    className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
                  />
                </div>
              </div>

              {formError && (
                <p className="text-xs text-[#DE350B] dark:text-[#F87168]">{formError}</p>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] px-4 py-2 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-xs font-semibold text-white dark:text-[#1D2125] disabled:opacity-50"
                >
                  {saving ? 'Cifrando y creando…' : 'Crear consultora'}
                </button>
              </div>
            </form>
          )}

          {/* Tenants Directory Table */}
          <section className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-[#DFE1E6] dark:border-[#38414A]">
              <div>
                <h2 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                  Consultoras registradas
                </h2>
                <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                  Contacto de gerentes enmascarado por defecto · Cupos de RR.HH. y Gerente contados aparte de consultores.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRevealManagers((p) => !p)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-1.5 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition"
              >
                {revealManagers ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {revealManagers ? 'Enmascarar contactos' : 'Revelar contactos'}
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/60 dark:bg-[#1D2125]/60 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                    <th className="py-2.5 px-5 whitespace-nowrap">Consultora / Subdominio</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Gerente / RR.HH.</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Cupos en vivo</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Plan / MRR</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Vigencia</th>
                    <th className="py-2.5 px-5 whitespace-nowrap text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DFE1E6] dark:divide-[#38414A] text-xs">
                  {tenants.map((t) => {
                    const used = consultantCounts[t.id] || 0;
                    const pct = Math.min(100, Math.round((used / Math.max(1, t.maxConsultants)) * 100));
                    const trial = getTrialStatus(t);
                    const planSpec = effectivePlans[t.plan] || SAAS_PLANS[t.plan] || SAAS_PLANS.freemium;
                    const activeStaffCount = (t.staffAccounts || []).filter((s) => s.status === 'activo').length;

                    return (
                      <tr key={t.id} className="hover:bg-[#F4F5F7]/50 dark:hover:bg-[#2C333A]/50">
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-2 font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                            <Building2 className="h-3.5 w-3.5 text-[#0052CC] dark:text-[#579DFF] shrink-0" />
                            <span>{t.name}</span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                            <Globe className="h-3 w-3 shrink-0" />
                            <span>{tenantSubdomainUrl(t.slug)}</span>
                            <span>· RUC {t.ruc}</span>
                          </div>
                          {t.domains && t.domains.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {t.domains.map((dom) => (
                                <span
                                  key={dom}
                                  className="inline-flex items-center rounded bg-[#F0F2F5] dark:bg-[#1D2125] px-1.5 py-0.5 font-mono text-[10px] text-[#5E6C84] dark:text-[#8C9BAB]"
                                >
                                  @{dom}
                                </span>
                              ))}
                            </div>
                          )}
                          {t.contract && (
                            <div className="mt-1 flex items-center gap-1 text-[10px]">
                              {t.contract.status === 'firmado' ? (
                                <span className="inline-flex items-center gap-1 font-medium text-[#00875A] dark:text-[#4BCE97]">
                                  <FileCheck2 className="h-3 w-3" />
                                  Contrato firmado · {t.contract.contractCode}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-medium text-[#B36B00] dark:text-[#F5CD47]">
                                  <FileText className="h-3 w-3" />
                                  Firma NDA pendiente · {t.contract.contractCode}
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                            {t.managerName}
                          </div>
                          <div className="font-mono text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] flex items-center gap-1">
                            {!revealManagers && <Lock className="h-2.5 w-2.5 shrink-0" />}
                            <span>
                              {revealManagers
                                ? `${t.managerEmail}${t.managerPhone ? ` · ${t.managerPhone}` : ''}`
                                : `${t.managerEmailMasked || t.managerEmail}${t.managerPhoneMasked ? ` · ${t.managerPhoneMasked}` : ''}`}
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 min-w-[160px]">
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                            <span>{used}/{t.maxConsultants} cons.</span>
                            <span>
                              {isUnlimitedClients(t.maxClients)
                                ? `${t.clients.length} cli. · ${formatClientsQuota(t.maxClients)}`
                                : `${t.clients.length}/${t.maxClients} cli.`}
                            </span>
                          </div>
                          <div className="mt-1 h-1 w-full rounded-full bg-[#EBECF0] dark:bg-[#2C333A] overflow-hidden">
                            <div
                              className={`h-full rounded-full ${seatBarWidthClass(pct)} ${
                                pct >= 100
                                  ? 'bg-[#DE350B] dark:bg-[#F87168]'
                                  : 'bg-[#0052CC] dark:bg-[#579DFF]'
                              }`}
                            />
                          </div>
                          <div className="mt-0.5 text-[10px] font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                            {activeStaffCount} RR.HH./Líd. · máx. {t.maxHrUsers} RR.HH.
                          </div>
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                            {planSpec.label}
                          </div>
                          <div className="font-mono text-[11px] tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                            {t.monthlyFeeUsd === 0
                              ? '$0 · Prueba'
                              : `${formatUsd(t.monthlyFeeUsd)} · ~${formatPenFromUsd(t.monthlyFeeUsd, exchangeRate)}`}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 font-medium whitespace-nowrap">
                          <span
                            className={
                              trial.expired || t.status === 'suspendido'
                                ? 'text-[#DE350B] dark:text-[#F87168]'
                                : trial.isFreemium || trial.expiringSoon
                                  ? 'text-[#FF991F] dark:text-[#F5CD47]'
                                  : 'text-[#00875A] dark:text-[#4BCE97]'
                            }
                          >
                            {trial.label}
                          </span>
                        </td>

                        <td className="py-3.5 px-5 text-right whitespace-nowrap align-middle">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDetailTenantId(t.id)}
                              className="inline-flex items-center justify-center gap-1 rounded-md border border-[#0052CC]/35 bg-[#0052CC]/5 dark:bg-[#579DFF]/10 px-2.5 min-h-[30px] text-[11px] font-medium text-[#0052CC] dark:text-[#579DFF] hover:bg-[#0052CC]/10 transition"
                            >
                              {isSupportMode ? <Eye className="h-3 w-3" /> : <Pencil className="h-3 w-3" />}
                              {isSupportMode ? 'Ver detalle' : 'Ver / Editar'}
                            </button>
                            {onOpenContract && (
                              <button
                                type="button"
                                onClick={() => onOpenContract(t)}
                                className="inline-flex items-center justify-center gap-1 rounded-md border border-[#DFE1E6] dark:border-[#38414A] px-2.5 min-h-[30px] text-[11px] font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition"
                              >
                                <FileText className="h-3 w-3" />
                                Contrato
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openPaymentForTenant(t.id)}
                              className="inline-flex items-center justify-center gap-1 rounded-md border border-[#DFE1E6] dark:border-[#38414A] px-2.5 min-h-[30px] text-[11px] font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition"
                            >
                              Pago
                            </button>
                            {!isSupportMode && onAddStaffAccount && (
                              <button
                                type="button"
                                onClick={() => {
                                  setStaffError('');
                                  setAccessTenantId(t.id);
                                }}
                                className="inline-flex items-center justify-center gap-1 rounded-md border border-[#DFE1E6] dark:border-[#38414A] px-2.5 min-h-[30px] text-[11px] font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition"
                              >
                                <Users className="h-3 w-3" />
                                Accesos
                              </button>
                            )}
                            {!isSupportMode && t.plan === 'freemium' && onExtendTrial && (
                              <button
                                type="button"
                                onClick={() => handleGuardedExtendTrial(t, 15)}
                                className="inline-flex items-center justify-center rounded-md border border-[#DFE1E6] dark:border-[#38414A] px-2 min-h-[30px] text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition"
                              >
                                +15d
                              </button>
                            )}
                            {!isSupportMode && (
                              <button
                                type="button"
                                onClick={() => handleGuardedToggleTenantStatus(t)}
                                className={`inline-flex items-center justify-center rounded-md border px-2.5 min-h-[30px] text-[11px] font-medium transition ${
                                  t.status === 'suspendido'
                                    ? 'border-[#00875A]/35 text-[#00875A] dark:text-[#4BCE97] hover:bg-[#00875A]/5'
                                    : 'border-[#DFE1E6] dark:border-[#38414A] text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#DE350B] hover:border-[#DE350B]/35'
                                }`}
                              >
                                {t.status === 'suspendido' ? 'Reactivar' : 'Suspender'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: SOLICITUDES (LEADS FROM LANDING) */}
      {tab === 'solicitudes' && (
        <section className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#DFE1E6] dark:border-[#38414A]">
            <h2 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              Consultoras interesadas (desde la página principal)
            </h2>
            <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
              Convierte cualquier solicitud en un tenant activo prellenando su subdominio, plan y datos de contacto.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/60 dark:bg-[#1D2125]/60 font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                  <th className="py-2.5 px-5 whitespace-nowrap">Consultora / Subdominio</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Contacto</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Tamaño / Plan</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Estado</th>
                  <th className="py-2.5 px-5 whitespace-nowrap text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DFE1E6] dark:divide-[#38414A]">
                {leads.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-[#5E6C84] dark:text-[#8C9BAB]">
                      <Inbox className="mx-auto h-5 w-5 mb-2" />
                      <p>Aún no hay solicitudes registradas desde la página principal.</p>
                    </td>
                  </tr>
                ) : (
                  leads.map((lead) => (
                    <tr key={lead.id} className="hover:bg-[#F4F5F7]/50 dark:hover:bg-[#2C333A]/50">
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                          {lead.companyName}
                        </div>
                        <div className="font-mono text-[11px] text-[#0052CC] dark:text-[#579DFF]">
                          {lead.requestedSlug}.{APP_CONFIG.saasBaseDomain}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-[#172B4D] dark:text-[#B6C2CF]">{lead.contactName}</div>
                        <div className="font-mono text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                          {lead.contactEmail}{lead.contactPhone ? ` · ${lead.contactPhone}` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums">
                        <div className="text-[#172B4D] dark:text-[#B6C2CF]">
                          {SAAS_PLANS[lead.recommendedPlan].label}
                        </div>
                        <div className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                          {lead.consultantsCount} cons. · {lead.clientsCount} cli.
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-medium whitespace-nowrap">
                        <span
                          className={
                            lead.status === 'convertido'
                              ? 'text-[#00875A] dark:text-[#4BCE97]'
                              : lead.status === 'contactado'
                                ? 'text-[#0052CC] dark:text-[#579DFF]'
                                : 'text-[#FF991F] dark:text-[#F5CD47]'
                          }
                        >
                          {lead.status === 'convertido'
                            ? 'Convertido'
                            : lead.status === 'contactado'
                              ? 'Contactado'
                              : 'Nuevo'}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap align-middle">
                        {isSupportMode ? (
                          <span className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">Solo consulta</span>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {lead.status === 'nuevo' && (
                              <button
                                type="button"
                                onClick={() => onUpdateLeadStatus(lead.id, 'contactado')}
                                className="inline-flex items-center justify-center rounded-md border border-[#DFE1E6] dark:border-[#38414A] px-2.5 min-h-[30px] text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition"
                              >
                                Contactado
                              </button>
                            )}
                            {lead.status !== 'convertido' && (
                              <button
                                type="button"
                                onClick={() => startLeadConversion(lead)}
                                className="inline-flex items-center justify-center gap-1 rounded-md border border-[#0052CC]/40 px-2.5 min-h-[30px] text-[11px] font-medium text-[#0052CC] dark:text-[#579DFF] hover:bg-[#0052CC]/5 transition"
                              >
                                Dar de alta
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: PLANES Y LÍMITES */}
      {tab === 'planes' && (
        <BackofficePlansTab
          tenants={tenants}
          exchangeRate={exchangeRate}
          igvRatePercent={platformConfig.igvRatePercent}
          effectivePlans={effectivePlans}
          planAuditLogs={planAuditLogs}
          readOnly={isSupportMode}
          onSavePlanOverride={handleGuardedSavePlanOverride}
        />
      )}

      {/* TAB 4: PAGOS Y COMPROBANTES */}
      {tab === 'pagos' && (
        <BackofficePaymentsTab
          tenants={tenants}
          payments={payments}
          exchangeRate={exchangeRate}
          effectivePlans={effectivePlans}
          defaultTenantId={paymentTargetTenantId}
          isSupportMode={isSupportMode}
          onCreatePayment={handleGuardedCreatePayment}
          onReviewPayment={handleGuardedReviewPayment}
          onUpdatePaymentStatus={handleGuardedUpdatePaymentStatus}
        />
      )}

      {/* TAB 5: CALCULADORA DE COSTOS */}
      {!isSupportMode && tab === 'costos' && (
        <BackofficeCostCalculatorTab
          config={simulatorConfig}
          onChange={onSimulatorChange}
        />
      )}

      {/* TAB 6: CONFIGURACIÓN Y AUDITORÍA MAESTRA */}
      {!isSupportMode && tab === 'configuracion' && (
        <BackofficeSettingsAuditTab
          config={platformConfig}
          auditLogs={platformAuditLogs}
          ownerConfigured={ownerStatus?.configured}
          supportStaff={supportStaff}
          onAddSupportStaff={onAddSupportStaff}
          onToggleSupportStatus={onToggleSupportStatus}
          onSaveConfig={handleGuardedSavePlatformConfig}
          onOpenSecurityModal={() => {
            setKeyError('');
            setShowSecurityModal(true);
          }}
          onResyncDirectory={onResyncDirectory}
        />
      )}

      {/* TAB 7: ARD, CUMPLIMIENTO ISO Y PASES QA -> PROD */}
      {tab === 'ard' && (
        <BackofficeArdTab
          effectivePlans={effectivePlans}
          exchangeRate={exchangeRate}
          igvRatePercent={platformConfig.igvRatePercent}
          tenantsCount={tenants.length}
          legalProvider={platformConfig.legalProvider}
          isoControls={isoControls}
          releaseTickets={releaseTickets}
          ardItems={ardItems}
          actorEmail={actorEmail || ownerEmail || 'admin'}
          readOnly={isSupportMode}
          onSaveIsoControl={onSaveIsoControl}
          onSaveReleaseTicket={onSaveReleaseTicket}
          onSaveArdItem={onSaveArdItem}
        />
      )}

      {/* CONSULTORA DETAIL & EDIT MODAL */}
      {detailTenant && (
        <ConsultoraDetailModal
          tenant={detailTenant}
          usedConsultants={consultantCounts[detailTenant.id] || 0}
          effectivePlans={effectivePlans}
          auditLogs={platformAuditLogs.filter(
            (ev) => ev.targetId === detailTenant.id || ev.targetLabel === detailTenant.name
          )}
          tenantPayments={payments.filter((p) => p.tenantId === detailTenant.id)}
          readOnly={isSupportMode}
          onOpenContract={onOpenContract ? () => onOpenContract(detailTenant) : undefined}
          onClose={() => setDetailTenantId(null)}
          onSave={handleGuardedUpdateTenant}
        />
      )}

      {/* PER-CONSULTORA ACCESS MODAL (Gerente + RR.HH. / Líderes) */}
      {accessTenant && onAddStaffAccount && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Accesos de gestión para ${accessTenant.name}`}
        >
          <div className="w-full max-w-2xl rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-[#DFE1E6] dark:border-[#38414A] flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-mono text-[#0052CC] dark:text-[#579DFF] truncate">
                  {tenantSubdomainUrl(accessTenant.slug)}
                </p>
                <h2 className="mt-0.5 text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF] truncate">
                  Accesos de gestión · {accessTenant.name}
                </h2>
                <p className="mt-0.5 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                  Habilita el equipo RR.HH. o Líder de esta consultora. Los colaboradores los registra RR.HH. en su propio entorno.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAccessTenantId(null)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-md text-[#5E6C84] dark:text-[#8C9BAB] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition shrink-0"
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto divide-y divide-[#DFE1E6] dark:divide-[#38414A]">
              {/* Gerente de Servicio */}
              <div className="px-6 py-3.5 bg-[#F4F5F7]/50 dark:bg-[#1D2125]/50 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                    {accessTenant.managerName}
                  </p>
                  <p className="font-mono text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                    {accessTenant.managerEmailMasked || accessTenant.managerEmail} · Gerente de Servicio
                  </p>
                </div>
                <span className="text-[11px] font-medium text-[#00875A] dark:text-[#4BCE97] shrink-0">
                  Titular
                </span>
              </div>

              {/* Add new RR.HH. or Líder form */}
              <form onSubmit={handleCreateTenantStaff} className="px-6 py-4 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                    Habilitar nueva cuenta RR.HH. o Líder / PM
                  </p>
                  <span className="text-[11px] font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                    {(accessTenant.staffAccounts || []).filter((s) => s.role === 'rrhh' && s.status === 'activo').length}/
                    {accessTenant.maxHrUsers} RR.HH.
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                      Rol *
                    </label>
                    <select
                      value={staffRole}
                      onChange={(e) => setStaffRole(e.target.value as TenantStaffRole)}
                      className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF] min-h-[38px]"
                    >
                      <option value="rrhh">RR.HH. (alta de colaboradores)</option>
                      <option value="lider">Líder / PM (aprobaciones)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                      Nombre completo *
                    </label>
                    <input
                      type="text"
                      required
                      value={staffName}
                      onChange={(e) => setStaffName(e.target.value)}
                      placeholder="Ej: Oriana Serrano"
                      className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF] min-h-[38px]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                      Correo corporativo *
                    </label>
                    <input
                      type="email"
                      required
                      value={staffEmail}
                      onChange={(e) => setStaffEmail(e.target.value)}
                      placeholder={`rrhh@${accessTenant.domains[0] || `${accessTenant.slug}.pe`}`}
                      className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF] min-h-[38px]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                      Teléfono (opcional)
                    </label>
                    <input
                      type="text"
                      value={staffPhone}
                      onChange={(e) => setStaffPhone(e.target.value)}
                      placeholder="999888777"
                      className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF] min-h-[38px]"
                    />
                  </div>
                </div>

                {staffDomainAdvisory.mismatch && (
                  <div className="rounded-lg border border-[#FF991F]/40 bg-[#FF991F]/8 px-3 py-2 text-[11px] text-[#974F0C] dark:text-[#F5CD47] flex items-start gap-2">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>{staffDomainAdvisory.message}</span>
                  </div>
                )}

                {staffError && (
                  <p className="text-xs text-[#DE350B] dark:text-[#F87168]">{staffError}</p>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={staffSaving}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[38px] disabled:opacity-50"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    {staffSaving ? 'Cifrando y habilitando…' : 'Habilitar acceso'}
                  </button>
                </div>
              </form>

              {/* Existing staff list */}
              <div className="divide-y divide-[#DFE1E6] dark:divide-[#38414A]">
                {(accessTenant.staffAccounts || []).length === 0 ? (
                  <div className="px-6 py-6 text-center text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                    Aún no hay cuentas de RR.HH. ni Líderes registradas para {accessTenant.name}.
                  </div>
                ) : (
                  (accessTenant.staffAccounts || []).map((staff) => (
                    <div
                      key={staff.id}
                      className="px-6 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#172B4D] dark:text-[#B6C2CF] truncate">
                          {staff.fullName}
                        </p>
                        <p className="font-mono text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                          {staff.emailMasked || staff.email} · {staff.role === 'rrhh' ? 'RR.HH.' : 'Líder / PM'}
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
                            onClick={() => onToggleStaffStatus(staff.id, accessTenant.id)}
                            className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] px-2.5 py-1 text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition"
                          >
                            {staff.status === 'activo' ? 'Suspender' : 'Reactivar'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* OWNER 2FA SECURITY KEY MODAL */}
      {showSecurityModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Llave de seguridad 2FA de Director de Plataforma"
        >
          <div className="w-full max-w-lg rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-[#DFE1E6] dark:border-[#38414A] flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#0052CC] dark:text-[#579DFF]">
                  Seguridad del Director de Plataforma
                </p>
                <h2 className="mt-0.5 text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                  Llave de seguridad 2FA (Principal + Respaldo)
                </h2>
              </div>
              <button
                type="button"
                onClick={closeSecurityModal}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-md text-[#5E6C84] dark:text-[#8C9BAB] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition shrink-0"
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              {generatedKeys ? (
                <div className="space-y-4">
                  <div className="rounded-lg border border-[#FF991F]/50 bg-[#FF991F]/5 dark:bg-[#F5CD47]/10 p-4 space-y-3">
                    <p className="font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                      Guarda ambas llaves ahora (no volverán a mostrarse al cerrar esta ventana)
                    </p>

                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                        1. Llave Principal (uso diario)
                      </p>
                      <p className="font-mono text-[11px] break-all rounded-md bg-[#FFFFFF] dark:bg-[#1D2125] border border-[#DFE1E6] dark:border-[#38414A] p-2 text-[#172B4D] dark:text-[#B6C2CF] select-all">
                        {generatedKeys.privateKey}
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyOwnerKey('primary')}
                          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] min-h-[38px]"
                        >
                          {copiedKeyKind === 'primary' ? (
                            <Check className="h-3.5 w-3.5 text-[#00875A]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copiedKeyKind === 'primary' ? 'Copiada' : 'Copiar principal'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadOwnerKey('primary')}
                          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] min-h-[38px]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Descargar .key
                        </button>
                      </div>
                    </div>

                    <div className="border-t border-[#DFE1E6] dark:border-[#38414A] pt-3 space-y-1.5">
                      <p className="text-[11px] font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                        2. Llave de Emergencia / Backup (guardar offline)
                      </p>
                      <p className="font-mono text-[11px] break-all rounded-md bg-[#FFFFFF] dark:bg-[#1D2125] border border-[#DFE1E6] dark:border-[#38414A] p-2 text-[#172B4D] dark:text-[#B6C2CF] select-all">
                        {generatedKeys.backupKey}
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyOwnerKey('backup')}
                          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] min-h-[38px]"
                        >
                          {copiedKeyKind === 'backup' ? (
                            <Check className="h-3.5 w-3.5 text-[#00875A]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copiedKeyKind === 'backup' ? 'Copiada' : 'Copiar respaldo'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadOwnerKey('backup')}
                          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] min-h-[38px]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Descargar backup
                        </button>
                      </div>
                    </div>

                    <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
                      Para que persistan tras reiniciar Render, pega en tus variables de entorno únicamente{' '}
                      <span className="font-mono text-[#172B4D] dark:text-[#B6C2CF]">PLATFORM_OWNER_EMAIL</span>,{' '}
                      <span className="font-mono text-[#172B4D] dark:text-[#B6C2CF]">PLATFORM_OWNER_KEY_HASH</span> y{' '}
                      <span className="font-mono text-[#172B4D] dark:text-[#B6C2CF]">PLATFORM_OWNER_BACKUP_KEY_HASH</span>{' '}
                      incluidos en los archivos descargados.
                    </p>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={closeSecurityModal}
                      className="rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-xs font-semibold text-white dark:text-[#1D2125] min-h-[38px]"
                    >
                      Ya las guardé · Cerrar
                    </button>
                  </div>
                </div>
              ) : ownerStatus && ownerStatus.configured ? (
                <div className="space-y-4">
                  <div className="rounded-lg border border-[#00875A]/30 bg-[#00875A]/5 p-4 space-y-1.5">
                    <p className="font-semibold text-[#00875A] dark:text-[#4BCE97]">
                      Llave de seguridad 2FA activa
                    </p>
                    <p className="text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
                      Origen:{' '}
                      <span className="font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                        {ownerStatus.source === 'env_hash' || ownerStatus.source === 'env_key'
                          ? 'Variables de entorno (Render Secrets)'
                          : 'Inicializada en sesión actual'}
                      </span>
                      {ownerStatus.backupConfigured ? ' · Llave de respaldo activa' : ''}
                    </p>
                    {ownerStatus.source === 'bootstrapped' && (
                      <p className="text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
                        Si aún no pegaste <span className="font-mono">PLATFORM_OWNER_KEY_HASH</span> en Render Secrets, recuerda hacerlo para que la llave no se reinicie al redeployar.
                      </p>
                    )}
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={closeSecurityModal}
                      className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] px-4 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] min-h-[38px]"
                    >
                      Entendido
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleGenerateOwnerKeys} className="space-y-4">
                  <p className="text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
                    Al inicializar se generan dos llaves independientes de 256 bits (Principal + Respaldo offline). Solo se almacena su hash <span className="font-mono">scrypt</span> en el servidor; las llaves se muestran una sola vez para descargarlas.
                  </p>
                  <div>
                    <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                      Correo autorizado de Director de Plataforma
                    </label>
                    <input
                      type="email"
                      required
                      value={keyEmailInput}
                      onChange={(e) => {
                        setKeyEmailInput(e.target.value);
                        setKeyError('');
                      }}
                      placeholder="tu_correo@gmail.com"
                      className="mt-1.5 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF] min-h-[40px]"
                    />
                  </div>
                  {keyError && (
                    <p className="text-xs text-[#DE350B] dark:text-[#F87168]">{keyError}</p>
                  )}
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={closeSecurityModal}
                      className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] px-4 py-2 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB] min-h-[38px]"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={keyGenerating}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-xs font-semibold text-white dark:text-[#1D2125] min-h-[38px] disabled:opacity-50"
                    >
                      {keyGenerating ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Lock className="h-3.5 w-3.5" />
                      )}
                      {keyGenerating ? 'Generando…' : 'Generar par de llaves'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* STEP-UP CONFIRMATION MODAL (PASSKEY / OTP) FOR DRASTIC BACKOFFICE ACTIONS */}
      <CriticalActionAuthModal
        open={Boolean(pendingCriticalAction)}
        action={pendingCriticalAction?.descriptor || null}
        ownerEmail={actorEmail || ownerEmail || APP_CONFIG.platformOwnerEmail}
        onClose={handleCancelCriticalAction}
        onVerified={handleVerifyCriticalAction}
      />
    </div>
  );
};
