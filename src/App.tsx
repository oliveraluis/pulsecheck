import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  Activity,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Globe,
  Loader2,
  LogOut,
  Moon,
  Sun,
  Users,
} from 'lucide-react';
import { AccessScreen } from './components/AccessScreen';
import { AdminView } from './components/AdminView';
import { BiometricModal, type CheckInVerificationMeta } from './components/BiometricModal';
import { CollaboratorView } from './components/CollaboratorView';
import type { CollaboratorTemplatePatch } from './components/EmployeeDirectorySection';
import { JustificationModal } from './components/JustificationModal';
import { LeaderView } from './components/LeaderView';
import { LeaveRequestModal } from './components/LeaveRequestModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OnboardingModal } from './components/OnboardingModal';
import { PlatformBackofficeView, type NewConsultoraInput } from './components/PlatformBackofficeView';
import { PublicLandingView, type NewLeadInput } from './components/PublicLandingView';
import { ShiftCloseModal, type ShiftCloseConfirmPayload } from './components/ShiftCloseModal';
import { TenantNotFoundView } from './components/TenantNotFoundView';
import type { NewPaymentInput } from './components/BackofficePaymentsTab';
import { PWAInstallButton } from './components/PWAInstallButton';
import { APP_CONFIG, slugifyKey } from './config/appConfig';
import {
  approverAuditRoleLabel,
  canApproveAdjustment,
  type ApproverContext,
} from './lib/approvals';
import type { ParsedEmployeeInput } from './lib/excelImport';
import { clearTrustedDevice, getTrustedDevice } from './lib/deviceAuth';
import { auth, googleProvider, isQuotaError, testConnection } from './lib/firebase';
import {
  checkDemoSeeded,
  createSiteLocation,
  ensureOwnMemberProfile,
  formatTimeDisplay,
  importEmployeesBatchToFirestore,
  makeSafeId,
  recordCheckIn,
  recordCheckOut,
  resolveCrossDeviceTenant,
  reviewAdjustmentRequest,
  saveTenantPaymentToFirestore,
  saveTenantToFirestore,
  seedDemoWorkspace,
  subscribeAdjustments,
  subscribeAttendance,
  subscribeAuditLogs,
  subscribeEmployeeDirectory,
  subscribeSites,
  subscribeTeamMembers,
  subscribeTenants,
  submitAdjustmentRequest,
  syncCrossDeviceDirectory,
  formatDateLabel,
  type SyncAccessIndexInput,
  type SyncTenantDirectoryInput,
} from './lib/firestoreService';
import {
  encryptPiiBatch,
  maskBirthDateLocal,
  maskDniLocal,
  maskEmailLocal,
  maskPhoneLocal,
} from './lib/piiCrypto';
import {
  CORPORATIVO_BASE_SEATS,
  DEFAULT_SIMULATOR_CONFIG,
  SAAS_PLANS,
  UNLIMITED_CLIENTS,
  calculatePlanMonthlyBaseUsd,
  createDefaultPayments,
  getTrialStatus,
  isUnlimitedClients,
} from './lib/saasPlans';
import {
  SAAS_PLAN_DEFAULTS,
  buildWorkspaceForTenant,
  createDefaultTenants,
  resolveInitialTenantSlug,
  resolveSubdomainContext,
  stripEnvSuffixFromSlug,
  tenantSubdomainUrl,
  type TenantWorkspace,
} from './lib/tenantSeed';
import {
  formatHoursEs,
  getEffectiveReportConfig,
  resolveCollaboratorProfile,
} from './lib/timesheetEngine';
import {
  ADMIN_EMAILS,
  type AccessIndexEntry,
  type AdjustmentRequest,
  type AiEngineSource,
  type AttendanceRecord,
  type AuditLogEvent,
  type ConsultoraTenant,
  type CostSimulatorConfig,
  type EmployeeRecord,
  type JustificationCategory,
  type LeadStatus,
  type LeaveRequest,
  type LeaveType,
  type OtpSession,
  type PaymentStatus,
  type PreferredVerification,
  type RequesterGovernanceRole,
  type SaasPlan,
  type SiteLocation,
  type SiteType,
  type TeamMember,
  type TenantDirectoryEntry,
  type TenantLead,
  type TenantPayment,
  type TenantReportConfig,
  type TenantStaffAccount,
  type TenantStaffRole,
  type TenantStatus,
  type ToastMessage,
  type UserRole,
  type ValidationMethod,
} from './types';

const LS_SAAS_TENANTS_KEY = `pulsecheck_${APP_CONFIG.appEnv}_saas_tenants_v1`;
const LS_SAAS_WORKSPACES_KEY = `pulsecheck_${APP_CONFIG.appEnv}_saas_workspaces_v1`;
const LS_SAAS_PAYMENTS_KEY = `pulsecheck_${APP_CONFIG.appEnv}_saas_payments_v1`;
const LS_SAAS_LEADS_KEY = `pulsecheck_${APP_CONFIG.appEnv}_saas_leads_v1`;
const LS_SAAS_SIMULATOR_KEY = `pulsecheck_${APP_CONFIG.appEnv}_saas_simulator_v1`;
const LS_ACTIVE_TENANT_KEY = `pulsecheck_${APP_CONFIG.appEnv}_active_tenant_v1`;
const LS_SITE_KEY = `pulsecheck_${APP_CONFIG.appEnv}_selected_site_v1`;
const LS_OTP_SESSION_KEY = `pulsecheck_${APP_CONFIG.appEnv}_otp_session_v1`;

function normalizeTenant(raw: Partial<ConsultoraTenant>): ConsultoraTenant {
  const rawPlan = String(raw.plan || 'freemium');
  const mappedPlan: SaasPlan =
    rawPlan === 'trial'
      ? 'freemium'
      : rawPlan === 'freemium' ||
          rawPlan === 'starter' ||
          rawPlan === 'growth' ||
          rawPlan === 'enterprise' ||
          rawPlan === 'corporativo'
        ? rawPlan
        : 'freemium';
  const spec = SAAS_PLANS[mappedPlan];
  const createdIso = raw.createdAtIso || new Date().toISOString();
  const defaultTrialEnd = new Date(new Date(createdIso).getTime() + 86400000 * 30).toISOString();

  // Seamless migration from earlier 4-tier defaults (Growth 80/8 -> 100/10, Scale/Enterprise 50 -> Ilimitados)
  const rawMaxConsultants = typeof raw.maxConsultants === 'number' && raw.maxConsultants > 0 ? raw.maxConsultants : spec.maxConsultants;
  const migratedMaxConsultants =
    mappedPlan === 'growth' && rawMaxConsultants === 80 ? spec.maxConsultants : rawMaxConsultants;
  const rawMaxClients = typeof raw.maxClients === 'number' && raw.maxClients > 0 ? raw.maxClients : spec.maxClients;
  const migratedMaxClients =
    mappedPlan === 'enterprise' && rawMaxClients === 50
      ? UNLIMITED_CLIENTS
      : mappedPlan === 'corporativo'
        ? UNLIMITED_CLIENTS
        : mappedPlan === 'growth' && rawMaxClients === 8
          ? spec.maxClients
          : rawMaxClients;
  const rawMaxHr = typeof raw.maxHrUsers === 'number' && raw.maxHrUsers > 0 ? raw.maxHrUsers : spec.maxHrUsers;
  const migratedMaxHr = mappedPlan === 'growth' && rawMaxHr === 3 ? spec.maxHrUsers : rawMaxHr;

  return {
    id: raw.id || `tenant_${Date.now()}`,
    slug: raw.slug || 'tenant',
    name: raw.name || 'Consultora',
    ruc: raw.ruc || '20600000000',
    domains: Array.isArray(raw.domains) && raw.domains.length > 0 ? raw.domains : ['consultora.pe'],
    clients: Array.isArray(raw.clients) && raw.clients.length > 0 ? raw.clients : ['Cliente Principal'],
    headquarters: raw.headquarters || 'Oficina Principal',
    plan: mappedPlan,
    maxConsultants: migratedMaxConsultants,
    maxClients: migratedMaxClients,
    maxHrUsers: migratedMaxHr,
    maxManagers: typeof raw.maxManagers === 'number' && raw.maxManagers > 0 ? raw.maxManagers : spec.maxManagers,
    monthlyFeeUsd: typeof raw.monthlyFeeUsd === 'number' ? raw.monthlyFeeUsd : spec.monthlyFeeUsd,
    status: raw.status || (mappedPlan === 'freemium' ? 'prueba' : 'activo'),
    billingStatus: raw.billingStatus || (mappedPlan === 'freemium' ? 'en_prueba' : 'al_dia'),
    trialStartedAtIso: raw.trialStartedAtIso || (mappedPlan === 'freemium' ? createdIso : undefined),
    trialEndsAtIso: raw.trialEndsAtIso || (mappedPlan === 'freemium' ? defaultTrialEnd : undefined),
    nextBillingDateIso: raw.nextBillingDateIso,
    managerName: raw.managerName || 'Gerente de Servicio',
    managerEmail: raw.managerEmail || 'gerente@consultora.pe',
    managerPhone: raw.managerPhone || '',
    managerEmailEnc: raw.managerEmailEnc,
    managerPhoneEnc: raw.managerPhoneEnc,
    managerEmailMasked: raw.managerEmailMasked,
    managerPhoneMasked: raw.managerPhoneMasked,
    hrEmail: typeof raw.hrEmail === 'string' ? raw.hrEmail : '',
    staffAccounts: Array.isArray(raw.staffAccounts) ? raw.staffAccounts : [],
    reportConfig: raw.reportConfig,
    createdAtIso: createdIso,
  };
}

function loadSaasTenants(): ConsultoraTenant[] {
  const defaults = createDefaultTenants();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(LS_SAAS_TENANTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((item) => normalizeTenant(item as Partial<ConsultoraTenant>));
      }
    }
  } catch {
    // ignore storage errors
  }
  return defaults;
}

function loadSaasPayments(): TenantPayment[] {
  const defaults = createDefaultPayments();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(LS_SAAS_PAYMENTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as TenantPayment[];
    }
  } catch {
    // ignore storage errors
  }
  return defaults;
}

function loadSimulatorConfig(): CostSimulatorConfig {
  const defaults = DEFAULT_SIMULATOR_CONFIG();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(LS_SAAS_SIMULATOR_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CostSimulatorConfig>;
      return { ...defaults, ...parsed };
    }
  } catch {
    // ignore
  }
  return defaults;
}

function loadSaasWorkspaces(tenants: ConsultoraTenant[]): Record<string, TenantWorkspace> {
  const map: Record<string, TenantWorkspace> = {};
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(LS_SAAS_WORKSPACES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, TenantWorkspace>;
        if (parsed && typeof parsed === 'object') {
          Object.assign(map, parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
  }
  for (const t of tenants) {
    if (!map[t.id]) {
      map[t.id] = buildWorkspaceForTenant(t);
    } else if (!Array.isArray(map[t.id].leaves)) {
      // Seamless upgrade of existing localStorage workspaces created before leaves & monthly timesheets
      const fresh = buildWorkspaceForTenant(t);
      const existingWs = map[t.id];
      const existingAttIds = new Set(existingWs.attendance.map((a) => a.id));
      const seededMonthlyAttendance = fresh.attendance.filter((a) => !existingAttIds.has(a.id));
      const freshMemByAnon = new Map(fresh.members.map((m) => [m.anonymizedId, m]));
      const freshEmpByAnon = new Map(fresh.directory.map((e) => [e.anonymizedId, e]));
      map[t.id] = {
        ...existingWs,
        members: existingWs.members.map((m) => {
          const fm = freshMemByAnon.get(m.anonymizedId);
          return fm
            ? {
                ...m,
                chapter: m.chapter || fm.chapter,
                chapterLead: m.chapterLead || fm.chapterLead,
                squad: m.squad || fm.squad,
                standardDailyHours: m.standardDailyHours || fm.standardDailyHours,
                defaultActivities: m.defaultActivities || fm.defaultActivities,
              }
            : m;
        }),
        directory: existingWs.directory.map((e) => {
          const fe = freshEmpByAnon.get(e.anonymizedId);
          return fe
            ? {
                ...e,
                chapter: e.chapter || fe.chapter,
                chapterLead: e.chapterLead || fe.chapterLead,
                squad: e.squad || fe.squad,
                standardDailyHours: e.standardDailyHours || fe.standardDailyHours,
                defaultActivities: e.defaultActivities || fe.defaultActivities,
              }
            : e;
        }),
        attendance: [...existingWs.attendance, ...seededMonthlyAttendance],
        leaves: fresh.leaves,
      };
    }
  }
  return map;
}

function loadSaasLeads(): TenantLead[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_SAAS_LEADS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as TenantLead[];
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('pulsecheck_theme') === 'dark';
  });

  const [tenants, setTenants] = useState<ConsultoraTenant[]>(() => loadSaasTenants());
  const [payments, setPayments] = useState<TenantPayment[]>(() => loadSaasPayments());
  const [leads, setLeads] = useState<TenantLead[]>(() => loadSaasLeads());
  const [simulatorConfig, setSimulatorConfig] = useState<CostSimulatorConfig>(() => loadSimulatorConfig());
  const [unauthView, setUnauthView] = useState<'landing' | 'login' | 'not_found'>(() => {
    const ctx = resolveSubdomainContext(loadSaasTenants());
    if (ctx.kind === 'not_found') return 'not_found';
    if (ctx.kind === 'found') return 'login';
    return 'landing';
  });
  const [unknownSlug, setUnknownSlug] = useState<string>(() => {
    const ctx = resolveSubdomainContext(loadSaasTenants());
    return ctx.kind === 'not_found' ? ctx.requestedSlug : '';
  });
  const [prefillLeadSlug, setPrefillLeadSlug] = useState<string>('');
  const [prefillLoginIdentifier, setPrefillLoginIdentifier] = useState<string>('');
  const lastCrossDeviceSyncSigRef = useRef<string>('');
  const [workspacesByTenant, setWorkspacesByTenant] = useState<Record<string, TenantWorkspace>>(() =>
    loadSaasWorkspaces(loadSaasTenants())
  );
  const [activeTenantId, setActiveTenantId] = useState<string>(() => {
    const initialTenants = loadSaasTenants();
    if (typeof window !== 'undefined') {
      const fromUrlOrHost = new URLSearchParams(window.location.search).get('tenant')?.trim().toLowerCase();
      if (fromUrlOrHost) {
        const cleanSlug = stripEnvSuffixFromSlug(fromUrlOrHost);
        const match = initialTenants.find(
          (t) => t.slug === fromUrlOrHost || t.slug === cleanSlug || t.id === fromUrlOrHost
        );
        if (match) return match.id;
      }
      const saved = window.localStorage.getItem(LS_ACTIVE_TENANT_KEY);
      if (saved && initialTenants.some((t) => t.id === saved)) return saved;
    }
    return resolveInitialTenantSlug(initialTenants);
  });

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [otpSession, setOtpSession] = useState<OtpSession | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(LS_OTP_SESSION_KEY);
      return raw ? (JSON.parse(raw) as OtpSession) : null;
    } catch {
      return null;
    }
  });
  // Ephemeral server-issued 2FA token for Platform Owner (held strictly in memory, never in localStorage)
  const [ownerAuthToken, setOwnerAuthToken] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  const [role, setRole] = useState<UserRole>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(LS_OTP_SESSION_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as OtpSession;
          if (parsed.isPlatformOwner) return 'backoffice';
          if (parsed.isMasterAdmin) return 'lider';
          if (parsed.isAdmin) return 'admin';
          if (parsed.isLeader) return 'lider';
        }
      } catch {
        // ignore
      }
    }
    return 'colaborador';
  });
  const [selectedSiteLabel, setSelectedSiteLabel] = useState<string>(() => {
    if (typeof window === 'undefined') return 'Remoto';
    return window.localStorage.getItem(LS_SITE_KEY) || 'Remoto';
  });

  // Firestore-backed collections (active when signed in with Google)
  const [fsMembers, setFsMembers] = useState<TeamMember[]>([]);
  const [fsAttendance, setFsAttendance] = useState<AttendanceRecord[]>([]);
  const [fsAdjustments, setFsAdjustments] = useState<AdjustmentRequest[]>([]);
  const [fsSites, setFsSites] = useState<SiteLocation[]>([]);
  const [fsAuditLogs, setFsAuditLogs] = useState<AuditLogEvent[]>([]);
  const [fsDirectory, setFsDirectory] = useState<EmployeeRecord[]>([]);

  const [dataLoading, setDataLoading] = useState(true);
  const [isSeeded, setIsSeeded] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [firestoreBannerError, setFirestoreBannerError] = useState('');

  const [biometricState, setBiometricState] = useState<{
    open: boolean;
    action: 'check_in' | 'check_out';
  }>({ open: false, action: 'check_in' });

  const [showJustificationModal, setShowJustificationModal] = useState(false);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [showShiftCloseModal, setShowShiftCloseModal] = useState(false);
  const [pendingCheckoutDraft, setPendingCheckoutDraft] = useState<ShiftCloseConfirmPayload | null>(null);
  const [trustedDeviceVersion, setTrustedDeviceVersion] = useState(0);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const usingFirestore = Boolean(user);

  const activeTenant = useMemo(
    () => tenants.find((t) => t.id === activeTenantId) || tenants[0],
    [tenants, activeTenantId]
  );

  const activeWorkspace = useMemo(
    () => workspacesByTenant[activeTenant.id] || buildWorkspaceForTenant(activeTenant),
    [workspacesByTenant, activeTenant]
  );

  const updateActiveWorkspace = useCallback(
    (updater: (prev: TenantWorkspace) => TenantWorkspace) => {
      setWorkspacesByTenant((prev) => {
        const current = prev[activeTenant.id] || buildWorkspaceForTenant(activeTenant);
        return {
          ...prev,
          [activeTenant.id]: updater(current),
        };
      });
    },
    [activeTenant]
  );

  const isPlatformOwnerUser = useMemo(() => {
    if (otpSession?.isPlatformOwner) return true;
    if (user) {
      return Boolean(
        user.emailVerified &&
          user.email &&
          (user.email.toLowerCase() === APP_CONFIG.platformOwnerEmail.toLowerCase() ||
            ADMIN_EMAILS.includes(user.email.toLowerCase()))
      );
    }
    return false;
  }, [user, otpSession]);

  const isMasterAdminUser = useMemo(() => {
    if (isPlatformOwnerUser) return true;
    if (user) {
      return Boolean(
        user.emailVerified &&
          user.email &&
          user.email.toLowerCase() === APP_CONFIG.masterAdminEmail.toLowerCase()
      );
    }
    return Boolean(otpSession?.isMasterAdmin);
  }, [isPlatformOwnerUser, user, otpSession]);

  const isAdminUser = useMemo(() => {
    if (isMasterAdminUser) return true;
    if (user) {
      return Boolean(
        user.emailVerified && user.email && ADMIN_EMAILS.includes(user.email.toLowerCase())
      );
    }
    return Boolean(otpSession?.isAdmin);
  }, [isMasterAdminUser, user, otpSession]);

  const isLeaderUser = useMemo(
    () => isAdminUser || Boolean(otpSession?.isLeader),
    [isAdminUser, otpSession]
  );

  const effectiveDirectory = useMemo(() => {
    if (usingFirestore && fsDirectory.length > 0 && activeTenant.id === 'idm_technology') {
      return fsDirectory;
    }
    return activeWorkspace.directory;
  }, [usingFirestore, fsDirectory, activeTenant.id, activeWorkspace.directory]);

  const teamMembers = usingFirestore && activeTenant.id === 'idm_technology' ? fsMembers : activeWorkspace.members;
  const attendance = usingFirestore && activeTenant.id === 'idm_technology' ? fsAttendance : activeWorkspace.attendance;
  const adjustments = usingFirestore && activeTenant.id === 'idm_technology' ? fsAdjustments : activeWorkspace.adjustments;
  const leaves = activeWorkspace.leaves || [];
  const sites = usingFirestore && activeTenant.id === 'idm_technology' ? fsSites : activeWorkspace.sites;
  const auditLogs = usingFirestore && activeTenant.id === 'idm_technology' ? fsAuditLogs : activeWorkspace.auditLogs;
  const effectiveReportConfig = useMemo(() => getEffectiveReportConfig(activeTenant), [activeTenant]);

  // Count only consultants (HR and Service Manager seats are accounted separately)
  const consultantCounts = useMemo(() => {
    const nonConsultant = new Set(['admin maestro / gerente', 'admin / rr.hh.']);
    const counts: Record<string, number> = {};
    for (const t of tenants) {
      const ws = workspacesByTenant[t.id];
      if (!ws) {
        counts[t.id] = 0;
        continue;
      }
      const fromMembers = ws.members.filter(
        (m) => !nonConsultant.has(m.roleTitle.trim().toLowerCase())
      ).length;
      counts[t.id] = Math.max(ws.directory.length, fromMembers);
    }
    return counts;
  }, [tenants, workspacesByTenant]);

  const pushToast = useCallback((kind: ToastMessage['kind'], text: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, kind, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  // Persist theme, site label, SaaS tenants, isolated workspaces, and OTP session
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      window.localStorage.setItem('pulsecheck_theme', 'dark');
    } else {
      root.classList.remove('dark');
      window.localStorage.setItem('pulsecheck_theme', 'light');
    }
  }, [darkMode]);

  useEffect(() => {
    window.localStorage.setItem(LS_SITE_KEY, selectedSiteLabel);
  }, [selectedSiteLabel]);

  useEffect(() => {
    window.localStorage.setItem(LS_SAAS_TENANTS_KEY, JSON.stringify(tenants));
  }, [tenants]);

  useEffect(() => {
    window.localStorage.setItem(LS_SAAS_PAYMENTS_KEY, JSON.stringify(payments));
  }, [payments]);

  useEffect(() => {
    window.localStorage.setItem(LS_SAAS_SIMULATOR_KEY, JSON.stringify(simulatorConfig));
  }, [simulatorConfig]);

  useEffect(() => {
    window.localStorage.setItem(LS_SAAS_LEADS_KEY, JSON.stringify(leads));
  }, [leads]);

  useEffect(() => {
    window.localStorage.setItem(LS_SAAS_WORKSPACES_KEY, JSON.stringify(workspacesByTenant));
  }, [workspacesByTenant]);

  useEffect(() => {
    window.localStorage.setItem(LS_ACTIVE_TENANT_KEY, activeTenantId);
  }, [activeTenantId]);

  useEffect(() => {
    if (otpSession) {
      window.localStorage.setItem(LS_OTP_SESSION_KEY, JSON.stringify(otpSession));
    } else {
      window.localStorage.removeItem(LS_OTP_SESSION_KEY);
    }
  }, [otpSession]);

  // Enforce role restriction based on least privilege
  useEffect(() => {
    if (role === 'backoffice' && !isPlatformOwnerUser) {
      setRole(isAdminUser ? 'admin' : isLeaderUser ? 'lider' : 'colaborador');
      return;
    }
    if (otpSession && !otpSession.isPlatformOwner && !otpSession.isAdmin && !otpSession.isLeader) {
      setRole('colaborador');
    } else if (otpSession && otpSession.isLeader && !otpSession.isAdmin && !otpSession.isPlatformOwner && role === 'admin') {
      setRole('lider');
    }
  }, [otpSession, role, isPlatformOwnerUser, isAdminUser, isLeaderUser]);

  // Test Firestore connectivity once on boot
  useEffect(() => {
    void testConnection();
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Subscribe Firestore collections when signed in with Google
  useEffect(() => {
    if (!authReady || !user) {
      setFsMembers([]);
      setFsAttendance([]);
      setFsAdjustments([]);
      setFsSites([]);
      setFsAuditLogs([]);
      setFsDirectory([]);
      setDataLoading(false);
      return;
    }

    let cancelled = false;
    setDataLoading(true);
    setFirestoreBannerError('');

    const init = async () => {
      try {
        const seeded = await checkDemoSeeded(user.uid);
        if (!cancelled) setIsSeeded(seeded);
        await ensureOwnMemberProfile(
          user.uid,
          user.displayName || user.email?.split('@')[0] || 'Consultor'
        );
      } catch (err) {
        if (!cancelled) {
          setFirestoreBannerError(
            isQuotaError(err)
              ? 'Se alcanzó el límite diario gratuito de Firestore. La cuota se restablece a medianoche (hora del Pacífico).'
              : err instanceof Error
                ? err.message
                : 'No se pudo inicializar el perfil en Firestore.'
          );
        }
      }
    };
    void init();

    const handleErr = (err: Error) => {
      if (cancelled) return;
      if (isQuotaError(err)) {
        setFirestoreBannerError(
          'Cuota diaria gratuita de Firestore alcanzada. Se restablecerá mañana a medianoche (hora del Pacífico).'
        );
      } else {
        setFirestoreBannerError('Error de sincronización con Firestore. Verifica permisos e intenta recargar.');
      }
    };

    const unsubs = [
      subscribeTeamMembers(
        isAdminUser,
        user.uid,
        (items) => {
          setFsMembers(items);
          setDataLoading(false);
        },
        handleErr
      ),
      subscribeAttendance(isAdminUser, user.uid, setFsAttendance, handleErr),
      subscribeAdjustments(isAdminUser, user.uid, setFsAdjustments, handleErr),
      subscribeSites(isAdminUser, setFsSites, handleErr),
      subscribeAuditLogs(isAdminUser, user.uid, setFsAuditLogs, handleErr),
      subscribeEmployeeDirectory(isAdminUser, setFsDirectory, handleErr),
      subscribeTenants(
        isAdminUser,
        (remoteTenants) => {
          if (remoteTenants.length === 0) return;
          setTenants((prev) => {
            const byId = new Map(prev.map((t) => [t.id, t]));
            for (const rt of remoteTenants) {
              if (!rt.id) continue;
              const existing = byId.get(rt.id);
              const mergedStaff = (() => {
                const map = new Map<string, TenantStaffAccount>();
                for (const s of existing?.staffAccounts || []) map.set(s.email.toLowerCase(), s);
                for (const s of rt.staffAccounts || []) map.set(s.email.toLowerCase(), s);
                return Array.from(map.values());
              })();
              byId.set(
                rt.id,
                normalizeTenant({
                  ...(existing || {}),
                  ...rt,
                  managerEmail: existing?.managerEmail || rt.managerEmail || APP_CONFIG.masterAdminEmail,
                  managerPhone: existing?.managerPhone || rt.managerPhone || '',
                  reportConfig: existing?.reportConfig || rt.reportConfig,
                  staffAccounts: mergedStaff,
                })
              );
            }
            return Array.from(byId.values());
          });
        },
        handleErr
      ),
    ];

    return () => {
      cancelled = true;
      for (const u of unsubs) u();
    };
  }, [authReady, user, isAdminUser]);

  const buildCrossDevicePayload = useCallback(
    (
      targetTenants: ConsultoraTenant[],
      directoryByTenant: Record<string, EmployeeRecord[]>
    ): { accessEntries: SyncAccessIndexInput[]; tenantEntries: SyncTenantDirectoryInput[] } => {
      const accessEntries: SyncAccessIndexInput[] = [];
      const tenantEntries: SyncTenantDirectoryInput[] = [];

      for (const t of targetTenants) {
        tenantEntries.push({
          tenantId: t.id,
          slug: t.slug,
          name: t.name,
          headquarters: t.headquarters,
          status: t.status,
          domains: t.domains || [],
        });

        // 1) Admin Maestro / Gerente
        if (t.managerEmail && !t.managerEmail.includes('•')) {
          accessEntries.push({
            identifiers: [t.managerEmail, ...(t.managerPhone ? [t.managerPhone] : [])],
            emailPlain: t.managerEmail,
            emailEnc: t.managerEmailEnc,
            emailMasked: t.managerEmailMasked || maskEmailLocal(t.managerEmail),
            tenantId: t.id,
            tenantSlug: t.slug,
            tenantName: t.name,
            role: 'master',
            status: t.status === 'suspendido' ? 'inactivo' : 'activo',
            displayName: t.managerName || 'Admin Maestro',
            anonymizedId: `GER-${t.slug.toUpperCase().slice(0, 4)}`,
            defaultSite: t.headquarters,
            onboarded: true,
          });
        }

        // 2) Legacy primary HR email
        if (t.hrEmail && !t.hrEmail.includes('•')) {
          accessEntries.push({
            identifiers: [t.hrEmail],
            emailPlain: t.hrEmail,
            emailMasked: maskEmailLocal(t.hrEmail),
            tenantId: t.id,
            tenantSlug: t.slug,
            tenantName: t.name,
            role: 'rrhh',
            status: t.status === 'suspendido' ? 'inactivo' : 'activo',
            displayName: 'Recursos Humanos',
            anonymizedId: 'RRHH-0001',
            defaultSite: t.headquarters,
            onboarded: true,
          });
        }

        // 3) Provisioned RR.HH. & Líder/PM accounts
        for (const staff of t.staffAccounts || []) {
          if (!staff.email || staff.email.includes('•')) continue;
          accessEntries.push({
            identifiers: [staff.email, ...(staff.phone ? [staff.phone] : [])],
            emailPlain: staff.email,
            emailMasked: maskEmailLocal(staff.email),
            tenantId: t.id,
            tenantSlug: t.slug,
            tenantName: t.name,
            role: staff.role === 'rrhh' ? 'rrhh' : 'lider_pm',
            status: t.status === 'suspendido' ? 'inactivo' : staff.status,
            displayName: staff.fullName || (staff.role === 'rrhh' ? 'Recursos Humanos' : 'Líder / PM'),
            anonymizedId:
              staff.role === 'rrhh'
                ? `RRHH-${staff.id.slice(-4).toUpperCase()}`
                : `LID-${staff.id.slice(-4).toUpperCase()}`,
            defaultSite: t.headquarters,
            onboarded: true,
          });
        }

        // 4) Collaborators in padrón
        const dirList = directoryByTenant[t.id] || [];
        for (const emp of dirList) {
          const hashes = [emp.emailHash, emp.dniHash, emp.phoneHash].filter(
            (h): h is string => Boolean(h && /^[a-f0-9]{32}$/.test(h))
          );
          const identifiers = [emp.email, emp.dni, emp.phone].filter(
            (v): v is string => Boolean(v && v.trim().length >= 4 && !v.includes('•') && !v.includes('*'))
          );
          if (hashes.length === 0 && identifiers.length === 0) continue;
          accessEntries.push({
            identifiers,
            hashes,
            emailPlain: !emp.email.includes('•') && !emp.email.includes('*') ? emp.email : undefined,
            emailEnc: emp.emailEnc,
            emailMasked: emp.emailMasked || maskEmailLocal(emp.email),
            tenantId: t.id,
            tenantSlug: t.slug,
            tenantName: t.name,
            role: 'employee',
            status: t.status === 'suspendido' ? 'inactivo' : emp.status,
            displayName: emp.fullName,
            anonymizedId: emp.anonymizedId,
            employeeId: emp.id,
            roleTitle: emp.roleTitle,
            project: emp.project,
            clientName: emp.clientName,
            defaultSite: emp.defaultSite || 'Remoto',
            chapter: emp.chapter,
            chapterLead: emp.chapterLead,
            squad: emp.squad,
            standardDailyHours: emp.standardDailyHours,
            onboarded: emp.onboarded,
          });
        }
      }

      return { accessEntries, tenantEntries };
    },
    []
  );

  // Automatic backfill & continuous sync of tenants, staffAccounts, and employeeDirectory to cross-device blind index
  useEffect(() => {
    if (!isAdminUser) return;
    const directoryByTenant: Record<string, EmployeeRecord[]> = {};
    for (const t of tenants) {
      const wsDir = workspacesByTenant[t.id]?.directory || [];
      if (t.id === 'idm_technology' && fsDirectory.length > 0) {
        const merged = new Map<string, EmployeeRecord>();
        for (const e of wsDir) merged.set(e.id, e);
        for (const e of fsDirectory) merged.set(e.id, e);
        directoryByTenant[t.id] = Array.from(merged.values());
      } else {
        directoryByTenant[t.id] = wsDir;
      }
    }

    const sig = JSON.stringify({
      fs: Boolean(user),
      t: tenants.map((t) => [
        t.id,
        t.slug,
        t.status,
        t.hrEmail,
        (t.staffAccounts || []).map((s) => `${s.id}:${s.email}:${s.status}`),
      ]),
      d: Object.entries(directoryByTenant).map(([tid, list]) => [
        tid,
        list.map((e) => `${e.id}:${e.status}:${e.onboarded}:${e.emailHash || e.email}`),
      ]),
    });

    if (sig === lastCrossDeviceSyncSigRef.current) return;
    lastCrossDeviceSyncSigRef.current = sig;

    const { accessEntries, tenantEntries } = buildCrossDevicePayload(tenants, directoryByTenant);
    void syncCrossDeviceDirectory({
      accessEntries,
      tenants: tenantEntries,
      writeToFirestore: Boolean(user && isAdminUser),
    });
  }, [isAdminUser, user, tenants, workspacesByTenant, fsDirectory, buildCrossDevicePayload]);

  const hydrateRemoteTenant = useCallback((remote: TenantDirectoryEntry): ConsultoraTenant => {
    const existing = tenants.find((t) => t.id === remote.tenantId || t.slug === remote.slug);
    if (existing) return existing;
    const synthesized = normalizeTenant({
      id: remote.tenantId,
      slug: remote.slug,
      name: remote.name,
      headquarters: remote.headquarters || 'Oficina Principal',
      status: remote.status,
      domains: remote.domains && remote.domains.length > 0 ? remote.domains : [`${remote.slug}.pe`],
      clients: ['Cliente Principal'],
      plan: 'enterprise',
      managerName: 'Admin Maestro',
      managerEmail: '',
      hrEmail: '',
      createdAtIso: new Date().toISOString(),
    });
    setTenants((prev) => (prev.some((t) => t.id === synthesized.id) ? prev : [...prev, synthesized]));
    setWorkspacesByTenant((prev) =>
      prev[synthesized.id] ? prev : { ...prev, [synthesized.id]: buildWorkspaceForTenant(synthesized) }
    );
    return synthesized;
  }, [tenants]);

  const hydrateRemoteAccessUser = useCallback(
    (entry: AccessIndexEntry): ConsultoraTenant => {
      const tenant = hydrateRemoteTenant({
        tenantId: entry.tenantId,
        slug: entry.tenantSlug,
        name: entry.tenantName,
        headquarters: entry.defaultSite || 'Oficina Principal',
        status: 'activo',
        domains: [`${entry.tenantSlug}.pe`],
      });

      if (entry.role === 'employee') {
        const empId = entry.employeeId || `emp_${entry.anonymizedId}`;
        setWorkspacesByTenant((prev) => {
          const base = prev[tenant.id] || buildWorkspaceForTenant(tenant);
          const hasMember = base.members.some((m) => m.anonymizedId === entry.anonymizedId);
          const hasEmp = base.directory.some((e) => e.id === empId || e.anonymizedId === entry.anonymizedId);
          if (hasMember && hasEmp) return prev;
          const nextMembers = hasMember
            ? base.members
            : [
                ...base.members,
                {
                  id: `mem_${entry.anonymizedId}`,
                  ownerUid: `remote_${tenant.id}`,
                  anonymizedId: entry.anonymizedId,
                  displayName: entry.displayName,
                  roleTitle: entry.roleTitle || 'Consultor',
                  project: entry.project || 'Asignación General',
                  clientName: entry.clientName || tenant.clients[0] || 'Cliente Principal',
                  chapter: entry.chapter,
                  chapterLead: entry.chapterLead,
                  squad: entry.squad || entry.project,
                  standardDailyHours: entry.standardDailyHours || 8,
                  weeklyHours: 0,
                  status: 'pendiente' as const,
                  currentSiteLabel: entry.defaultSite || 'Remoto',
                  lastCheckInDisplay: '',
                  isPrimaryDemoUser: false,
                },
              ];
          const nextDirectory = hasEmp
            ? base.directory
            : [
                ...base.directory,
                {
                  id: empId,
                  ownerUid: `remote_${tenant.id}`,
                  tenantId: tenant.id,
                  anonymizedId: entry.anonymizedId,
                  dni: '••••••',
                  fullName: entry.displayName,
                  email: entry.emailMasked || 'tu correo corporativo',
                  emailEnc: entry.emailEnc,
                  emailMasked: entry.emailMasked,
                  phone: '••••••',
                  birthDate: '',
                  piiEncrypted: Boolean(entry.emailEnc),
                  roleTitle: entry.roleTitle || 'Consultor',
                  project: entry.project || 'Asignación General',
                  clientName: entry.clientName || tenant.clients[0] || 'Cliente Principal',
                  defaultSite: entry.defaultSite || 'Remoto',
                  contractType: 'Planilla',
                  startDate: '',
                  chapter: entry.chapter,
                  chapterLead: entry.chapterLead,
                  squad: entry.squad || entry.project,
                  standardDailyHours: entry.standardDailyHours || 8,
                  onboarded: Boolean(entry.onboarded),
                  preferredVerification: 'otp' as PreferredVerification,
                  status: entry.status,
                },
              ];
          return {
            ...prev,
            [tenant.id]: {
              ...base,
              members: nextMembers,
              directory: nextDirectory,
            },
          };
        });
      }

      setActiveTenantId(tenant.id);
      return tenant;
    },
    [hydrateRemoteTenant]
  );

  // If ?tenant=... wasn't found locally on a brand-new device, check Firestore /tenantDirectory/{slug}
  useEffect(() => {
    if (user || otpSession || unauthView !== 'not_found' || !unknownSlug) return;
    let active = true;
    void resolveCrossDeviceTenant(unknownSlug).then((remote) => {
      if (!active || !remote) return;
      const hydrated = hydrateRemoteTenant(remote);
      setActiveTenantId(hydrated.id);
      setUnknownSlug('');
      setUnauthView('login');
    });
    return () => {
      active = false;
    };
  }, [user, otpSession, unauthView, unknownSlug, hydrateRemoteTenant]);

  const currentMember = useMemo(() => {
    if (user && activeTenant.id === 'idm_technology') {
      return (
        fsMembers.find((m) => m.isPrimaryDemoUser && m.ownerUid === user.uid) ||
        fsMembers.find((m) => m.ownerUid === user.uid) ||
        null
      );
    }
    if (otpSession) {
      return (
        activeWorkspace.members.find((m) => m.anonymizedId === otpSession.anonymizedId) ||
        activeWorkspace.members[0] ||
        null
      );
    }
    return activeWorkspace.members[0] || null;
  }, [user, activeTenant.id, fsMembers, otpSession, activeWorkspace.members]);

  // ALL open records for currentMember (prevents duplicate open shifts from keeping "Jornada activa" stuck!)
  const openAttendanceRecords = useMemo(() => {
    if (!currentMember) return [];
    return attendance.filter(
      (r) =>
        (r.memberId === currentMember.id || r.anonymizedId === currentMember.anonymizedId) &&
        !r.checkOutIso
    );
  }, [attendance, currentMember]);

  const activeAttendanceRecord = openAttendanceRecords[0] || null;

  const currentEmployeeRecord = useMemo(() => {
    if (!currentMember) return undefined;
    return effectiveDirectory.find((e) => e.anonymizedId === currentMember.anonymizedId);
  }, [currentMember, effectiveDirectory]);

  const pendingCount = useMemo(
    () =>
      adjustments.filter((a) => a.status === 'pendiente').length +
      leaves.filter((l) => l.status === 'pendiente').length,
    [adjustments, leaves]
  );

  const activeEmployeeForOnboarding = useMemo(() => {
    if (!otpSession?.needsOnboarding || !otpSession.employeeId) return null;
    return effectiveDirectory.find((e) => e.id === otpSession.employeeId) || null;
  }, [otpSession, effectiveDirectory]);

  const currentUserKey = useMemo(() => {
    const raw =
      user?.email ||
      otpSession?.email ||
      currentMember?.anonymizedId ||
      user?.uid ||
      '';
    return raw.trim().toLowerCase();
  }, [user, otpSession, currentMember]);

  const currentUserPreferredVerification = useMemo<PreferredVerification | undefined>(() => {
    if (otpSession?.employeeId) {
      const emp = effectiveDirectory.find((e) => e.id === otpSession.employeeId);
      if (emp?.preferredVerification) return emp.preferredVerification;
    }
    if (currentUserKey) {
      const emp = effectiveDirectory.find(
        (e) => e.email.trim().toLowerCase() === currentUserKey
      );
      if (emp?.preferredVerification) return emp.preferredVerification;
    }
    return undefined;
  }, [otpSession, effectiveDirectory, currentUserKey]);

  const currentTrustedDevice = useMemo(() => {
    void trustedDeviceVersion;
    if (!currentUserKey) return null;
    return getTrustedDevice(activeTenant.id, currentUserKey);
  }, [activeTenant.id, currentUserKey, trustedDeviceVersion]);

  const handleUnlinkTrustedDevice = useCallback(() => {
    if (!currentUserKey) return;
    clearTrustedDevice(activeTenant.id, currentUserKey);
    setTrustedDeviceVersion((v) => v + 1);
    pushToast('info', 'Dispositivo confiable desvinculado para tu cuenta.');
  }, [activeTenant.id, currentUserKey, pushToast]);

  const tenantDefaultSiteOptions = useMemo(
    () => [
      'Remoto',
      activeTenant.headquarters,
      ...activeTenant.clients.map((client) => `En Cliente: ${client}`),
    ],
    [activeTenant]
  );

  const siteOptionLabels = useMemo(() => {
    const names = new Set<string>(tenantDefaultSiteOptions);
    for (const s of sites) {
      if (s.active) names.add(s.name);
    }
    return Array.from(names);
  }, [tenantDefaultSiteOptions, sites]);

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setOtpSession(null);
    } catch (err) {
      setAuthError(
        err instanceof Error && err.message.includes('popup-closed')
          ? 'Se cerró la ventana de inicio de sesión.'
          : 'No se pudo iniciar sesión con Google. Intenta nuevamente.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleOtpAuthenticated = async (session: OtpSession, ownerToken?: string) => {
    if (user && user.email?.toLowerCase() !== session.email.toLowerCase()) {
      try {
        await signOut(auth);
      } catch {
        // Ignore signOut error when switching to local OTP session
      }
      setUser(null);
    }
    if (session.tenantId && tenants.some((t) => t.id === session.tenantId)) {
      setActiveTenantId(session.tenantId);
    }
    setOwnerAuthToken(session.isPlatformOwner && ownerToken ? ownerToken : null);
    setOtpSession(session);
    if (session.isPlatformOwner) {
      setRole('backoffice');
      pushToast('success', 'Bienvenido al Backoffice SaaS maestro (2FA verificado).');
    } else if (session.isMasterAdmin) {
      setRole('admin');
      pushToast('success', `Bienvenido, Admin Maestro (${activeTenant.name}).`);
    } else if (session.isAdmin) {
      setRole('admin');
      pushToast('success', `Bienvenido, Recursos Humanos (${activeTenant.name}).`);
    } else if (session.isLeader) {
      setRole('lider');
      pushToast('success', `Bienvenido, ${session.displayName.split(' ')[0]}.`);
    } else {
      setRole('colaborador');
      const emp = effectiveDirectory.find((e) => e.id === session.employeeId);
      if (emp?.defaultSite) {
        setSelectedSiteLabel(emp.defaultSite);
      }
      pushToast('success', `Hola, ${session.displayName.split(' ')[0]}.`);
    }
  };

  const handleCompleteOnboarding = (prefs: {
    defaultSite: string;
    preferredVerification: PreferredVerification;
  }) => {
    if (!otpSession?.employeeId) return;
    setSelectedSiteLabel(prefs.defaultSite);
    updateActiveWorkspace((prev) => ({
      ...prev,
      directory: prev.directory.map((emp) =>
        emp.id === otpSession.employeeId
          ? {
              ...emp,
              defaultSite: prefs.defaultSite,
              preferredVerification: prefs.preferredVerification,
              onboarded: true,
              status: 'activo',
            }
          : emp
      ),
      members: prev.members.map((m) =>
        m.anonymizedId === otpSession.anonymizedId
          ? { ...m, currentSiteLabel: prefs.defaultSite }
          : m
      ),
      auditLogs: [
        {
          id: makeSafeId('log'),
          ownerUid: otpSession.anonymizedId,
          timestampIso: new Date().toISOString(),
          anonymizedUserId: otpSession.anonymizedId,
          actorRole: 'COLABORADOR',
          action: 'ONBOARDING_COMPLETADO',
          validationMethod: prefs.preferredVerification === 'device' ? 'DEVICE_UNLOCK' : 'OTP_WEB',
          integrityStatus: 'INTEGRO',
          detail: `Primer ingreso completado. Sede habitual: ${prefs.defaultSite}.`,
        },
        ...prev.auditLogs,
      ],
    }));
    setOtpSession((prev) => (prev ? { ...prev, needsOnboarding: false } : null));
    pushToast('success', 'Onboarding completado. Ya puedes registrar tu asistencia.');
  };

  const handleSignOut = async () => {
    try {
      if (ownerAuthToken) {
        await fetch('/api/auth/owner/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${ownerAuthToken}` },
        }).catch(() => {});
      }
      setOwnerAuthToken(null);
      setOtpSession(null);
      setRole('colaborador');
      setFirestoreBannerError('');
      setAuthError('');
      setToasts([]);
      setBiometricState({ open: false, action: 'check_in' });
      setShowJustificationModal(false);
      setFsMembers([]);
      setFsAttendance([]);
      setFsAdjustments([]);
      setFsSites([]);
      setFsAuditLogs([]);
      setFsDirectory([]);

      window.localStorage.removeItem(LS_OTP_SESSION_KEY);
      window.localStorage.removeItem(LS_SITE_KEY);
      window.sessionStorage.clear();

      if (auth.currentUser) {
        await signOut(auth);
      }

      if (typeof window !== 'undefined' && 'caches' in window) {
        const cacheNames = await window.caches.keys();
        await Promise.all(cacheNames.map((name) => window.caches.delete(name)));
      }

      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((reg) => reg.unregister()));
      }
    } catch {
      // Proceed to hard clean reload even if a browser API is restricted
    } finally {
      window.location.replace(window.location.origin + window.location.pathname);
    }
  };

  const handleSeedDemo = async () => {
    if (!user) return;
    setSeeding(true);
    try {
      await seedDemoWorkspace(isAdminUser, user.displayName || user.email?.split('@')[0] || 'Consultor');
      setIsSeeded(true);
      pushToast('success', 'Datos de demostración cargados en Firestore.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'No se pudieron cargar los datos demo.');
    } finally {
      setSeeding(false);
    }
  };

  const handleBiometricConfirm = useCallback(
    async (usedMethod: ValidationMethod, meta?: CheckInVerificationMeta): Promise<string> => {
      if (!currentMember) throw new Error('Perfil de colaborador no disponible.');
      const deviceSuffix = meta?.deviceLabel ? ` · ${meta.deviceLabel}` : '';

      if (usingFirestore && activeTenant.id === 'idm_technology') {
        if (biometricState.action === 'check_in') {
          if (openAttendanceRecords.length > 0) {
            return `Ya tienes una jornada activa desde las ${openAttendanceRecords[0].checkInDisplay}.`;
          }
          const res = await recordCheckIn({
            member: currentMember,
            siteLabel: selectedSiteLabel,
            validationMethod: usedMethod,
          });
          pushToast(
            'success',
            meta?.enrolledNow && meta.deviceLabel
              ? `Dispositivo vinculado (${meta.deviceLabel}) y entrada registrada a las ${res.displayTime}.`
              : `Entrada registrada a las ${res.displayTime}.`
          );
          return `¡Buen día! Entrada registrada a las ${res.displayTime}`;
        } else {
          const res = await recordCheckOut({
            member: currentMember,
            openRecords: openAttendanceRecords,
            validationMethod: usedMethod,
          });
          setPendingCheckoutDraft(null);
          pushToast('success', `Salida registrada a las ${res.displayTime}.`);
          return `Salida registrada (${res.displayTime}). ¡A descansar!`;
        }
      }

      // Local tenant-isolated OTP workspace persistence
      const now = new Date();
      const displayTime = formatTimeDisplay(now);
      if (biometricState.action === 'check_in') {
        if (openAttendanceRecords.length > 0) {
          return `Ya tienes una jornada activa desde las ${openAttendanceRecords[0].checkInDisplay}.`;
        }
        const newRec: AttendanceRecord = {
          id: makeSafeId('att'),
          ownerUid: currentMember.ownerUid,
          anonymizedId: currentMember.anonymizedId,
          memberId: currentMember.id,
          memberName: currentMember.displayName,
          clientName: currentMember.clientName,
          dateLabel: formatDateLabel(now),
          checkInIso: now.toISOString(),
          checkInDisplay: displayTime,
          checkOutIso: '',
          checkOutDisplay: '',
          durationSeconds: 0,
          siteLabel: selectedSiteLabel,
          validationMethod: usedMethod,
          auditStatus: 'verificado',
          adjustmentNote: '',
        };
        updateActiveWorkspace((prev) => ({
          ...prev,
          attendance: [newRec, ...prev.attendance],
          members: prev.members.map((m) =>
            m.id === currentMember.id
              ? { ...m, status: 'en_jornada', currentSiteLabel: selectedSiteLabel, lastCheckInDisplay: displayTime }
              : m
          ),
          auditLogs: [
            {
              id: makeSafeId('log'),
              ownerUid: currentMember.ownerUid,
              timestampIso: now.toISOString(),
              anonymizedUserId: currentMember.anonymizedId,
              actorRole: 'COLABORADOR',
              action: 'ENTRADA_VERIFICADA',
              validationMethod: usedMethod,
              integrityStatus: 'INTEGRO',
              detail: `Entrada registrada en ${selectedSiteLabel} (${tenantSubdomainUrl(activeTenant.slug)})${deviceSuffix}.`,
            },
            ...prev.auditLogs,
          ],
        }));
        pushToast(
          'success',
          meta?.enrolledNow && meta.deviceLabel
            ? `Dispositivo vinculado (${meta.deviceLabel}) y entrada registrada a las ${displayTime}.`
            : `Entrada registrada a las ${displayTime}.`
        );
        return `¡Buen día! Entrada registrada a las ${displayTime}`;
      } else {
        const openIds = new Set(openAttendanceRecords.map((r) => r.id));
        const latest = openAttendanceRecords[0];
        const durationSeconds = latest
          ? Math.max(1, Math.floor((now.getTime() - new Date(latest.checkInIso).getTime()) / 1000))
          : 1;
        const draft = pendingCheckoutDraft;
        const reportHours = draft ? draft.roundedHours : Number((durationSeconds / 3600).toFixed(2));
        updateActiveWorkspace((prev) => ({
          ...prev,
          attendance: prev.attendance.map((r) =>
            openIds.has(r.id)
              ? {
                  ...r,
                  checkOutIso: now.toISOString(),
                  checkOutDisplay: displayTime,
                  durationSeconds,
                  roundedHours: draft?.roundedHours,
                  overtimeHours: draft?.overtimeHours,
                  dailyActivities: draft?.dailyActivities,
                  voiceTranscript: draft?.voiceTranscript,
                }
              : r
          ),
          members: prev.members.map((m) =>
            m.id === currentMember.id
              ? {
                  ...m,
                  status: 'finalizado',
                  weeklyHours: Number((m.weeklyHours + reportHours).toFixed(2)),
                }
              : m
          ),
          auditLogs: [
            {
              id: makeSafeId('log'),
              ownerUid: currentMember.ownerUid,
              timestampIso: now.toISOString(),
              anonymizedUserId: currentMember.anonymizedId,
              actorRole: 'COLABORADOR',
              action: 'SALIDA_VERIFICADA',
              validationMethod: usedMethod,
              integrityStatus: 'INTEGRO',
              detail: `Salida verificada (${durationSeconds}s exactos · ${formatHoursEs(reportHours)}h reporte) desde ${latest?.siteLabel || selectedSiteLabel}${deviceSuffix}.`,
            },
            ...prev.auditLogs,
          ],
        }));
        setPendingCheckoutDraft(null);
        pushToast(
          'success',
          draft
            ? `Salida registrada (${displayTime}) · ${formatHoursEs(draft.roundedHours)} h confirmadas para reporte.`
            : `Salida registrada a las ${displayTime}.`
        );
        return `Salida registrada (${displayTime}). ¡A descansar!`;
      }
    },
    [
      currentMember,
      usingFirestore,
      activeTenant.id,
      activeTenant.slug,
      biometricState.action,
      openAttendanceRecords,
      selectedSiteLabel,
      pendingCheckoutDraft,
      updateActiveWorkspace,
      pushToast,
    ]
  );

  const handleSubmitJustification = async (payload: {
    rawText: string;
    fecha: string;
    horaAjustada: string;
    motivo: string;
    categoria: JustificationCategory;
    aiSource: AiEngineSource;
    attendanceId?: string;
  }) => {
    if (!currentMember) throw new Error('Perfil de colaborador no disponible.');
    const requesterGovernanceRole: RequesterGovernanceRole = isMasterAdminUser
      ? 'master_admin'
      : isAdminUser
        ? 'rrhh'
        : isLeaderUser
          ? 'lider'
          : 'colaborador';

    if (usingFirestore && activeTenant.id === 'idm_technology') {
      await submitAdjustmentRequest({ member: currentMember, ...payload });
    } else {
      const now = new Date();
      updateActiveWorkspace((prev) => ({
        ...prev,
        adjustments: [
          {
            id: makeSafeId('adj'),
            ownerUid: currentMember.ownerUid,
            anonymizedId: currentMember.anonymizedId,
            memberName: currentMember.displayName,
            attendanceId: payload.attendanceId || '',
            rawText: payload.rawText,
            fecha: payload.fecha,
            horaAjustada: payload.horaAjustada,
            motivo: payload.motivo,
            categoria: payload.categoria,
            aiSource: payload.aiSource,
            status: 'pendiente',
            reviewNote: '',
            reviewedByRole: '',
            requesterRole: requesterGovernanceRole,
          },
          ...prev.adjustments,
        ],
        auditLogs: [
          {
            id: makeSafeId('log'),
            ownerUid: currentMember.ownerUid,
            timestampIso: now.toISOString(),
            anonymizedUserId: currentMember.anonymizedId,
            actorRole: isAdminUser ? 'ADMIN_RRHH' : isLeaderUser ? 'LIDER_PM' : 'COLABORADOR',
            action: 'SOLICITUD_JUSTIFICACION',
            validationMethod: payload.aiSource === 'gemini' ? 'GEMINI_AI' : 'PARSER_LOCAL',
            integrityStatus: 'INTEGRO',
            detail: `Ajuste solicitado para ${payload.fecha} ${payload.horaAjustada} (${payload.categoria}).`,
          },
          ...prev.auditLogs,
        ],
      }));
    }
    pushToast('info', 'Solicitud enviada a la bandeja de aprobaciones.');
  };

  const approverContext: ApproverContext = useMemo(
    () => ({
      uid: user?.uid || null,
      anonymizedId: currentMember?.anonymizedId || otpSession?.anonymizedId || '',
      displayName: user?.displayName || otpSession?.displayName || 'Aprobador',
      isMasterAdmin: isMasterAdminUser,
      isAdmin: isAdminUser,
      isLeader: isLeaderUser,
    }),
    [user, currentMember, otpSession, isMasterAdminUser, isAdminUser, isLeaderUser]
  );

  const handleReviewAdjustment = async (
    request: AdjustmentRequest,
    decision: 'aprobado' | 'observado',
    note: string
  ) => {
    const check = canApproveAdjustment(request, approverContext, teamMembers);
    if (!check.allowed) {
      pushToast('warning', check.reason || 'No tienes permiso para resolver esta solicitud.');
      return;
    }
    const reviewerRoleLabel = approverAuditRoleLabel(approverContext);
    if (usingFirestore && activeTenant.id === 'idm_technology') {
      await reviewAdjustmentRequest({
        request,
        decision,
        reviewNote: note,
        reviewerRoleLabel,
      });
    } else {
      updateActiveWorkspace((prev) => ({
        ...prev,
        adjustments: prev.adjustments.map((a) =>
          a.id === request.id
            ? {
                ...a,
                status: decision,
                reviewNote: note,
                reviewedByRole: reviewerRoleLabel,
                reviewedByName: approverContext.displayName,
              }
            : a
        ),
        attendance: prev.attendance.map((r) =>
          r.id === request.attendanceId
            ? {
                ...r,
                auditStatus: decision === 'aprobado' ? 'ajustado_aprobado' : 'observado',
                adjustmentNote: note,
              }
            : r
        ),
        auditLogs: [
          {
            id: makeSafeId('log'),
            ownerUid: request.ownerUid,
            timestampIso: new Date().toISOString(),
            anonymizedUserId: request.anonymizedId,
            actorRole: reviewerRoleLabel === 'LIDER_PM' ? 'LIDER_PM' : 'ADMIN_RRHH',
            action: decision === 'aprobado' ? 'AJUSTE_APROBADO' : 'AJUSTE_OBSERVADO',
            validationMethod: `RBAC_${reviewerRoleLabel}`,
            integrityStatus: decision === 'aprobado' ? 'AJUSTE_AUDITADO' : 'OBSERVADO',
            detail: `Solicitud ${request.fecha} (${request.horaAjustada}) marcada como ${decision} por ${approverContext.displayName} (${reviewerRoleLabel}).`,
          },
          ...prev.auditLogs,
        ],
      }));
    }
    pushToast(
      decision === 'aprobado' ? 'success' : 'warning',
      decision === 'aprobado'
        ? 'Justificación aprobada y registrada en Audit Log.'
        : 'Justificación marcada como observada.'
    );
  };

  const handleSubmitLeaveRequest = async (payload: {
    type: LeaveType;
    startDate: string;
    endDate: string;
    businessDaysCount: number;
    reason: string;
    voiceTranscript?: string;
    aiSource: AiEngineSource;
  }) => {
    if (!currentMember) throw new Error('Perfil de colaborador no disponible.');
    const profile = resolveCollaboratorProfile(currentMember, currentEmployeeRecord);
    const requesterGovernanceRole: RequesterGovernanceRole = isMasterAdminUser
      ? 'master_admin'
      : isAdminUser
        ? 'rrhh'
        : isLeaderUser
          ? 'lider'
          : 'colaborador';

    const nowIso = new Date().toISOString();
    const newLeave: LeaveRequest = {
      id: makeSafeId('leave'),
      ownerUid: currentMember.ownerUid,
      anonymizedId: currentMember.anonymizedId,
      memberId: currentMember.id,
      memberName: currentMember.displayName,
      chapter: profile.chapter,
      chapterLead: profile.chapterLead,
      squad: profile.squad,
      type: payload.type,
      startDate: payload.startDate,
      endDate: payload.endDate,
      businessDaysCount: payload.businessDaysCount,
      reason: payload.reason,
      voiceTranscript: payload.voiceTranscript,
      aiSource: payload.aiSource,
      status: 'pendiente',
      reviewNote: '',
      reviewedByRole: '',
      requesterRole: requesterGovernanceRole,
      createdAtIso: nowIso,
    };

    updateActiveWorkspace((prev) => ({
      ...prev,
      leaves: [newLeave, ...(prev.leaves || [])],
      auditLogs: [
        {
          id: makeSafeId('log'),
          ownerUid: currentMember.ownerUid,
          timestampIso: nowIso,
          anonymizedUserId: currentMember.anonymizedId,
          actorRole: isAdminUser ? 'ADMIN_RRHH' : isLeaderUser ? 'LIDER_PM' : 'COLABORADOR',
          action: 'SOLICITUD_VACACIONES',
          validationMethod: payload.voiceTranscript ? 'VOZ_GEMINI_AI' : 'FORMULARIO_WEB',
          integrityStatus: 'INTEGRO',
          detail: `${payload.type} (${payload.startDate} → ${payload.endDate}, ${payload.businessDaysCount}d hábiles) enviada a ${profile.chapterLead}.`,
        },
        ...prev.auditLogs,
      ],
    }));

    pushToast('info', `Solicitud de ${payload.type.toLowerCase()} enviada a ${profile.chapterLead}.`);
  };

  const handleReviewLeaveRequest = async (
    leave: LeaveRequest,
    decision: 'aprobado' | 'observado',
    note: string
  ) => {
    const check = canApproveAdjustment(leave, approverContext, teamMembers);
    if (!check.allowed) {
      pushToast('warning', check.reason || 'No tienes permiso para resolver esta solicitud.');
      return;
    }
    const reviewerRoleLabel = approverAuditRoleLabel(approverContext);
    updateActiveWorkspace((prev) => ({
      ...prev,
      leaves: (prev.leaves || []).map((l) =>
        l.id === leave.id
          ? {
              ...l,
              status: decision,
              reviewNote: note,
              reviewedByRole: reviewerRoleLabel,
              reviewedByName: approverContext.displayName,
            }
          : l
      ),
      auditLogs: [
        {
          id: makeSafeId('log'),
          ownerUid: leave.ownerUid,
          timestampIso: new Date().toISOString(),
          anonymizedUserId: leave.anonymizedId,
          actorRole: reviewerRoleLabel === 'LIDER_PM' ? 'LIDER_PM' : 'ADMIN_RRHH',
          action: decision === 'aprobado' ? 'VACACIONES_APROBADAS' : 'VACACIONES_OBSERVADAS',
          validationMethod: `RBAC_${reviewerRoleLabel}`,
          integrityStatus: decision === 'aprobado' ? 'AJUSTE_AUDITADO' : 'OBSERVADO',
          detail: `${leave.type} (${leave.startDate} → ${leave.endDate}) marcada como ${decision} por ${approverContext.displayName}.`,
        },
        ...prev.auditLogs,
      ],
    }));
    pushToast(
      decision === 'aprobado' ? 'success' : 'warning',
      decision === 'aprobado'
        ? `${leave.type} aprobada y sincronizada automáticamente con el reporte mensual.`
        : `Solicitud de ${leave.type.toLowerCase()} marcada como observada.`
    );
  };

  const handleUpdateReportConfig = useCallback(
    (nextConfig: TenantReportConfig) => {
      setTenants((prev) =>
        prev.map((t) => (t.id === activeTenant.id ? { ...t, reportConfig: nextConfig } : t))
      );
      updateActiveWorkspace((prev) => ({
        ...prev,
        auditLogs: [
          {
            id: makeSafeId('log'),
            ownerUid: otpSession?.anonymizedId || user?.uid || 'admin',
            timestampIso: new Date().toISOString(),
            anonymizedUserId: otpSession?.anonymizedId || 'RRHH-0001',
            actorRole: 'ADMIN_RRHH',
            action: 'FORMATO_REPORTE_ACTUALIZADO',
            validationMethod: 'RBAC_ADMIN',
            integrityStatus: 'INTEGRO',
            detail: `Reglas de redondeo (±${nextConfig.roundingToleranceMinutes}m) y feriados actualizados para ${activeTenant.name}.`,
          },
          ...prev.auditLogs,
        ],
      }));
      pushToast('success', `Formato de reportes y feriados guardado para ${activeTenant.name}.`);
    },
    [activeTenant.id, activeTenant.name, otpSession, user, updateActiveWorkspace, pushToast]
  );

  const handleUpdateCollaboratorTemplate = useCallback(
    (patch: CollaboratorTemplatePatch) => {
      updateActiveWorkspace((prev) => ({
        ...prev,
        directory: prev.directory.map((emp) =>
          emp.anonymizedId === patch.anonymizedId
            ? {
                ...emp,
                chapter: patch.chapter,
                chapterLead: patch.chapterLead,
                squad: patch.squad,
                standardDailyHours: patch.standardDailyHours,
                defaultActivities: patch.defaultActivities,
              }
            : emp
        ),
        members: prev.members.map((m) =>
          m.anonymizedId === patch.anonymizedId
            ? {
                ...m,
                chapter: patch.chapter,
                chapterLead: patch.chapterLead,
                squad: patch.squad,
                standardDailyHours: patch.standardDailyHours,
                defaultActivities: patch.defaultActivities,
              }
            : m
        ),
        auditLogs: [
          {
            id: makeSafeId('log'),
            ownerUid: otpSession?.anonymizedId || user?.uid || 'admin',
            timestampIso: new Date().toISOString(),
            anonymizedUserId: patch.anonymizedId,
            actorRole: 'ADMIN_RRHH',
            action: 'PLANTILLA_COLABORADOR_ACTUALIZADA',
            validationMethod: 'RBAC_ADMIN',
            integrityStatus: 'INTEGRO',
            detail: `Plantilla base actualizada: ${patch.chapter} · ${patch.chapterLead} · ${patch.squad} (${patch.standardDailyHours}h/día).`,
          },
          ...prev.auditLogs,
        ],
      }));
      pushToast('success', 'Plantilla de actividades y jornada actualizada.');
    },
    [otpSession, user, updateActiveWorkspace, pushToast]
  );

  const handleAddSite = async (payload: {
    name: string;
    type: SiteType;
    city: string;
    radiusMeters: number;
  }) => {
    const trial = getTrialStatus(activeTenant);
    if (trial.expired) {
      throw new Error('La prueba gratuita de 30 días venció. Activa un plan para registrar nuevas sedes.');
    }
    if (payload.type === 'cliente') {
      const normalized = payload.name.replace(/^En Cliente:\s*/i, '').trim().toLowerCase();
      const existingNames = new Set<string>([
        ...activeTenant.clients.map((c) => c.trim().toLowerCase()),
        ...sites
          .filter((s) => s.type === 'cliente')
          .map((s) => s.name.replace(/^En Cliente:\s*/i, '').trim().toLowerCase()),
      ]);
      if (
        !isUnlimitedClients(activeTenant.maxClients) &&
        !existingNames.has(normalized) &&
        existingNames.size >= activeTenant.maxClients
      ) {
        throw new Error(
          `Tu plan ${SAAS_PLANS[activeTenant.plan].label} permite máximo ${activeTenant.maxClients} ${
            activeTenant.maxClients === 1 ? 'cliente final' : 'clientes finales'
          }.`
        );
      }
      if (!existingNames.has(normalized)) {
        const cleanClientLabel = payload.name.replace(/^En Cliente:\s*/i, '').trim();
        setTenants((prev) =>
          prev.map((t) =>
            t.id === activeTenant.id ? { ...t, clients: [...t.clients, cleanClientLabel] } : t
          )
        );
      }
    }
    if (usingFirestore && activeTenant.id === 'idm_technology') {
      await createSiteLocation(payload);
    } else {
      updateActiveWorkspace((prev) => ({
        ...prev,
        sites: [
          ...prev.sites,
          {
            id: makeSafeId('site'),
            ownerUid: `seed_${activeTenant.id}`,
            name: payload.name,
            type: payload.type,
            city: payload.city,
            radiusMeters: payload.radiusMeters,
            active: true,
          },
        ],
        auditLogs: [
          {
            id: makeSafeId('log'),
            ownerUid: `seed_${activeTenant.id}`,
            timestampIso: new Date().toISOString(),
            anonymizedUserId: 'RRHH-0001',
            actorRole: 'ADMIN_RRHH',
            action: 'SEDE_REGISTRADA',
            validationMethod: 'RBAC_ADMIN',
            integrityStatus: 'INTEGRO',
            detail: `Nueva sede "${payload.name}" (${payload.type}, ${payload.radiusMeters}m).`,
          },
          ...prev.auditLogs,
        ],
      }));
    }
    pushToast('success', `Sede "${payload.name}" agregada.`);
  };

  const handleImportEmployees = async (rows: ParsedEmployeeInput[]) => {
    const encryptedBundles = await encryptPiiBatch(
      rows.map((r) => ({
        dni: r.dni,
        email: r.email,
        phone: r.phone,
        birthDate: r.birthDate,
      }))
    );

    const enrichedRows = rows.map((r, idx) => {
      const enc = encryptedBundles?.[idx];
      return {
        ...r,
        email: r.email.toLowerCase(),
        tenantId: activeTenant.id,
        dniEnc: enc?.dniEnc,
        emailEnc: enc?.emailEnc,
        phoneEnc: enc?.phoneEnc,
        birthDateEnc: enc?.birthDateEnc,
        dniMasked: enc?.dniMasked || maskDniLocal(r.dni),
        emailMasked: enc?.emailMasked || maskEmailLocal(r.email),
        phoneMasked: enc?.phoneMasked || maskPhoneLocal(r.phone),
        birthDateMasked: enc?.birthDateMasked || maskBirthDateLocal(r.birthDate),
        dniHash: enc?.dniHash,
        emailHash: enc?.emailHash,
        phoneHash: enc?.phoneHash,
        piiEncrypted: Boolean(enc),
      };
    });

    let created: EmployeeRecord[] = [];
    if (usingFirestore && isAdminUser && activeTenant.id === 'idm_technology') {
      created = await importEmployeesBatchToFirestore(enrichedRows, activeTenant.id);
    } else {
      created = enrichedRows.map((r) => {
        const cleanDni = r.dni.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
        const anon = `EMP-${cleanDni.slice(-6).toUpperCase() || '0000'}`;
        return {
          id: `emp_${cleanDni}`,
          ownerUid: `seed_${activeTenant.id}`,
          anonymizedId: anon,
          ...r,
          onboarded: false,
          preferredVerification: 'otp' as PreferredVerification,
          status: 'pendiente_activacion' as const,
        };
      });
    }

    updateActiveWorkspace((prev) => {
      const byId = new Map(prev.directory.map((p) => [p.id, p]));
      for (const c of created) byId.set(c.id, c);
      return {
        ...prev,
        directory: Array.from(byId.values()).sort((a, b) => a.fullName.localeCompare(b.fullName)),
        members: [
          ...prev.members.filter((m) => !created.some((c) => c.anonymizedId === m.anonymizedId)),
          ...created.map((c) => ({
            id: `mem_${c.anonymizedId}`,
            ownerUid: `seed_${activeTenant.id}`,
            anonymizedId: c.anonymizedId,
            displayName: c.fullName,
            roleTitle: c.roleTitle,
            project: c.project,
            clientName: c.clientName,
            chapter: c.chapter,
            chapterLead: c.chapterLead,
            squad: c.squad || c.project,
            standardDailyHours: c.standardDailyHours || 8,
            defaultActivities: c.defaultActivities,
            weeklyHours: 0,
            status: 'pendiente' as const,
            currentSiteLabel: c.defaultSite || 'Remoto',
            lastCheckInDisplay: '',
            isPrimaryDemoUser: false,
          })),
        ],
        auditLogs: [
          {
            id: makeSafeId('log'),
            ownerUid: `seed_${activeTenant.id}`,
            timestampIso: new Date().toISOString(),
            anonymizedUserId: 'RRHH-0001',
            actorRole: 'ADMIN_RRHH',
            action: 'IMPORTACION_EXCEL_PADRON',
            validationMethod: encryptedBundles ? 'AES_256_GCM' : 'OTP_WEB',
            integrityStatus: 'INTEGRO',
            detail: `Alta de ${created.length} colaboradores en ${activeTenant.name}${encryptedBundles ? ' con PII cifrada AES-256-GCM.' : '.'}`,
          },
          ...prev.auditLogs,
        ],
      };
    });

    // Immediately sync newly created/imported collaborators to cross-device blind index
    const { accessEntries, tenantEntries } = buildCrossDevicePayload([activeTenant], {
      [activeTenant.id]: created,
    });
    void syncCrossDeviceDirectory({
      accessEntries,
      tenants: tenantEntries,
      writeToFirestore: Boolean(usingFirestore && isAdminUser),
    });

    pushToast(
      'success',
      `${created.length} ${created.length === 1 ? 'colaborador registrado' : 'colaboradores registrados'}${encryptedBundles ? ' con cifrado AES-256-GCM.' : '.'}`
    );
  };

  const handleAuditPiiReveal = useCallback(
    (count: number) => {
      const actorRoleLabel = isPlatformOwnerUser
        ? 'PLATFORM_OWNER'
        : isMasterAdminUser
          ? 'ADMIN_MAESTRO'
          : 'ADMIN_RRHH';
      updateActiveWorkspace((prev) => ({
        ...prev,
        auditLogs: [
          {
            id: makeSafeId('log'),
            ownerUid: otpSession?.anonymizedId || user?.uid || 'admin',
            timestampIso: new Date().toISOString(),
            anonymizedUserId: otpSession?.anonymizedId || 'ADMIN',
            actorRole: 'ADMIN_RRHH',
            action: 'PII_DESENCRIPTADA',
            validationMethod: actorRoleLabel,
            integrityStatus: 'AJUSTE_AUDITADO',
            detail: `Se revelaron datos personales (DNI, correo, teléfono) de ${count} colaboradores en ${activeTenant.name}.`,
          },
          ...prev.auditLogs,
        ],
      }));
      pushToast('info', `Acceso a PII registrado en auditoría (${count} registros).`);
    },
    [isPlatformOwnerUser, isMasterAdminUser, otpSession, user, activeTenant.name, updateActiveWorkspace, pushToast]
  );

  const handleCreateTenant = useCallback(
    async (input: NewConsultoraInput) => {
      const encResult = await encryptPiiBatch([
        {
          dni: input.ruc,
          email: input.managerEmail,
          phone: input.managerPhone,
          birthDate: '',
        },
      ]);
      const enc = encResult?.[0];
      const nowIso = new Date().toISOString();
      const isFreemium = input.plan === 'freemium';
      const trialEndIso = new Date(Date.now() + 86400000 * 30).toISOString();
      const nextBillingIso = new Date(Date.now() + 86400000 * 30).toISOString();
      const tenantId = slugifyKey(input.slug || input.name).slice(0, 40) || `tenant_${Date.now()}`;
      const newTenant: ConsultoraTenant = {
        id: tenantId,
        slug: input.slug,
        name: input.name,
        ruc: input.ruc,
        domains: input.domains,
        clients: input.clients,
        headquarters: input.headquarters,
        plan: input.plan,
        maxConsultants: input.maxConsultants,
        maxClients: input.maxClients,
        maxHrUsers: input.maxHrUsers,
        maxManagers: input.maxManagers,
        monthlyFeeUsd: input.monthlyFeeUsd,
        status: isFreemium ? 'prueba' : 'activo',
        billingStatus: isFreemium ? 'en_prueba' : 'al_dia',
        trialStartedAtIso: isFreemium ? nowIso : undefined,
        trialEndsAtIso: isFreemium ? trialEndIso : undefined,
        nextBillingDateIso: isFreemium ? undefined : nextBillingIso,
        managerName: input.managerName,
        managerEmail: input.managerEmail,
        managerPhone: input.managerPhone,
        managerEmailEnc: enc?.emailEnc,
        managerPhoneEnc: enc?.phoneEnc,
        managerEmailMasked: enc?.emailMasked || maskEmailLocal(input.managerEmail),
        managerPhoneMasked: enc?.phoneMasked || (input.managerPhone ? maskPhoneLocal(input.managerPhone) : ''),
        hrEmail: input.hrEmail,
        staffAccounts: input.hrEmail
          ? [
              {
                id: makeSafeId('staff'),
                role: 'rrhh',
                fullName: 'Recursos Humanos',
                email: input.hrEmail,
                status: 'activo',
                createdBy: otpSession?.email || user?.email || 'platform_owner',
                createdAtIso: nowIso,
              },
            ]
          : [],
        createdAtIso: nowIso,
      };

      const workspace = buildWorkspaceForTenant(newTenant);
      setTenants((prev) => [newTenant, ...prev]);
      setWorkspacesByTenant((prev) => ({ ...prev, [newTenant.id]: workspace }));

      if (usingFirestore && isAdminUser) {
        try {
          await saveTenantToFirestore(newTenant);
        } catch {
          // Non-blocking fallback when Firestore permissions or quota are restricted
        }
      }

      const { accessEntries, tenantEntries } = buildCrossDevicePayload([newTenant], {});
      void syncCrossDeviceDirectory({
        accessEntries,
        tenants: tenantEntries,
        writeToFirestore: Boolean(usingFirestore && isAdminUser),
      });

      pushToast(
        'success',
        `Consultora "${newTenant.name}" activa en ${tenantSubdomainUrl(newTenant.slug)} (${SAAS_PLAN_DEFAULTS[newTenant.plan].label}).`
      );
    },
    [usingFirestore, isAdminUser, otpSession, user, buildCrossDevicePayload, pushToast]
  );

  const handleAddTenantStaff = useCallback(
    (input: { role: TenantStaffRole; fullName: string; email: string; phone?: string }) => {
      if (!isMasterAdminUser) return;
      const nowIso = new Date().toISOString();
      const newStaff: TenantStaffAccount = {
        id: makeSafeId('staff'),
        role: input.role,
        fullName: input.fullName,
        email: input.email.toLowerCase(),
        phone: input.phone,
        status: 'activo',
        createdBy: otpSession?.email || user?.email || activeTenant.managerEmail,
        createdAtIso: nowIso,
      };
      const updatedTenant: ConsultoraTenant = {
        ...activeTenant,
        hrEmail: activeTenant.hrEmail || (input.role === 'rrhh' ? newStaff.email : activeTenant.hrEmail),
        staffAccounts: [newStaff, ...(activeTenant.staffAccounts || [])],
      };
      setTenants((prev) =>
        prev.map((t) => (t.id === activeTenant.id ? updatedTenant : t))
      );
      if (usingFirestore && isAdminUser) {
        void saveTenantToFirestore(updatedTenant).catch(() => {});
      }
      const { accessEntries, tenantEntries } = buildCrossDevicePayload([updatedTenant], {});
      void syncCrossDeviceDirectory({
        accessEntries,
        tenants: tenantEntries,
        writeToFirestore: Boolean(usingFirestore && isAdminUser),
      });
      updateActiveWorkspace((prev) => ({
        ...prev,
        auditLogs: [
          {
            id: makeSafeId('log'),
            ownerUid: otpSession?.anonymizedId || user?.uid || 'master_admin',
            timestampIso: nowIso,
            anonymizedUserId: otpSession?.anonymizedId || 'ADMIN-MAESTRO',
            actorRole: 'ADMIN_RRHH',
            action: 'STAFF_CREADO',
            validationMethod: 'RBAC_ADMIN_MAESTRO',
            integrityStatus: 'INTEGRO',
            detail: `Alta de ${input.role === 'rrhh' ? 'RR.HH.' : 'Líder / PM'}: ${input.fullName} (${maskEmailLocal(input.email)}).`,
          },
          ...prev.auditLogs,
        ],
      }));
      pushToast(
        'success',
        `${input.role === 'rrhh' ? 'Cuenta RR.HH.' : 'Cuenta Líder / PM'} habilitada para ${input.fullName} (sincronizada multidispositivo).`
      );
    },
    [
      isMasterAdminUser,
      usingFirestore,
      isAdminUser,
      otpSession,
      user,
      activeTenant,
      buildCrossDevicePayload,
      updateActiveWorkspace,
      pushToast,
    ]
  );

  const handleToggleTenantStaffStatus = useCallback(
    (staffId: string) => {
      if (!isMasterAdminUser) return;
      const target = (activeTenant.staffAccounts || []).find((s) => s.id === staffId);
      if (!target) return;
      const nextStatus: 'activo' | 'inactivo' = target.status === 'activo' ? 'inactivo' : 'activo';
      const updatedTenant: ConsultoraTenant = {
        ...activeTenant,
        staffAccounts: (activeTenant.staffAccounts || []).map((s) =>
          s.id === staffId ? { ...s, status: nextStatus } : s
        ),
      };
      setTenants((prev) =>
        prev.map((t) => (t.id === activeTenant.id ? updatedTenant : t))
      );
      if (usingFirestore && isAdminUser) {
        void saveTenantToFirestore(updatedTenant).catch(() => {});
      }
      const { accessEntries, tenantEntries } = buildCrossDevicePayload([updatedTenant], {});
      void syncCrossDeviceDirectory({
        accessEntries,
        tenants: tenantEntries,
        writeToFirestore: Boolean(usingFirestore && isAdminUser),
      });
      updateActiveWorkspace((prev) => ({
        ...prev,
        auditLogs: [
          {
            id: makeSafeId('log'),
            ownerUid: otpSession?.anonymizedId || user?.uid || 'master_admin',
            timestampIso: new Date().toISOString(),
            anonymizedUserId: otpSession?.anonymizedId || 'ADMIN-MAESTRO',
            actorRole: 'ADMIN_RRHH',
            action: 'STAFF_ESTADO_ACTUALIZADO',
            validationMethod: 'RBAC_ADMIN_MAESTRO',
            integrityStatus: 'AJUSTE_AUDITADO',
            detail: `Cuenta de gestión ${target.fullName} marcada como ${nextStatus}.`,
          },
          ...prev.auditLogs,
        ],
      }));
      pushToast(
        nextStatus === 'activo' ? 'success' : 'warning',
        `${target.fullName}: cuenta ${nextStatus === 'activo' ? 'reactivada' : 'suspendida'}.`
      );
    },
    [
      isMasterAdminUser,
      usingFirestore,
      isAdminUser,
      activeTenant,
      otpSession,
      user,
      buildCrossDevicePayload,
      updateActiveWorkspace,
      pushToast,
    ]
  );

  const handleExtendTrial = useCallback(
    (tenantId: string, extraDays: number) => {
      setTenants((prev) =>
        prev.map((t) => {
          if (t.id !== tenantId) return t;
          const baseMs = Math.max(Date.now(), t.trialEndsAtIso ? new Date(t.trialEndsAtIso).getTime() : Date.now());
          const nextEnd = new Date(baseMs + 86400000 * extraDays).toISOString();
          return {
            ...t,
            status: 'prueba',
            billingStatus: 'en_prueba',
            trialEndsAtIso: nextEnd,
          };
        })
      );
      pushToast('success', `Prueba gratuita extendida +${extraDays} días.`);
    },
    [pushToast]
  );

  const applyVerifiedPaymentToTenant = useCallback(
    (payment: TenantPayment) => {
      const spec = SAAS_PLANS[payment.plan];
      const days = payment.billingCycle === 'anual' ? 365 : 30;
      const nextRenewal = new Date(Date.now() + 86400000 * days).toISOString();
      const effectiveSeats =
        payment.plan === 'corporativo'
          ? Math.max(CORPORATIVO_BASE_SEATS + 1, payment.consultantCount || spec.maxConsultants)
          : spec.maxConsultants;
      const effectiveMonthlyFee = calculatePlanMonthlyBaseUsd(payment.plan, effectiveSeats);
      setTenants((prev) =>
        prev.map((t) =>
          t.id === payment.tenantId
            ? {
                ...t,
                plan: payment.plan,
                maxConsultants: effectiveSeats,
                maxClients: spec.maxClients,
                maxHrUsers: spec.maxHrUsers,
                maxManagers: spec.maxManagers,
                monthlyFeeUsd: effectiveMonthlyFee,
                status: 'activo',
                billingStatus: 'al_dia',
                nextBillingDateIso: nextRenewal,
              }
            : t
        )
      );
    },
    []
  );

  const handleCreatePayment = useCallback(
    async (input: NewPaymentInput) => {
      const tenant = tenants.find((t) => t.id === input.tenantId);
      if (!tenant) throw new Error('Consultora no encontrada.');
      const nowIso = new Date().toISOString();
      const payment: TenantPayment = {
        id: makeSafeId('pay'),
        tenantId: tenant.id,
        tenantName: tenant.name,
        plan: input.plan,
        billingCycle: input.billingCycle,
        periodLabel: input.periodLabel,
        consultantCount: input.consultantCount,
        amountUsd: input.amountUsd,
        exchangeRate: input.exchangeRate,
        amountPen: Number((input.amountUsd * input.exchangeRate).toFixed(2)),
        method: input.method,
        operationNumber: input.operationNumber,
        paidAtIso: nowIso,
        notes: input.notes,
        receiptDataUrl: input.receiptDataUrl,
        receiptFileName: input.receiptFileName,
        receiptSizeKb: input.receiptSizeKb,
        status: input.verifyImmediately ? 'verificado' : 'pendiente_verificacion',
        verifiedBy: input.verifyImmediately
          ? otpSession?.displayName || user?.displayName || 'Backoffice SaaS'
          : undefined,
        verifiedAtIso: input.verifyImmediately ? nowIso : undefined,
        createdAtIso: nowIso,
      };

      setPayments((prev) => [payment, ...prev]);

      if (input.verifyImmediately) {
        applyVerifiedPaymentToTenant(payment);
      }

      if (usingFirestore && isAdminUser) {
        try {
          await saveTenantPaymentToFirestore(payment);
        } catch {
          // Non-blocking fallback when Firestore permissions or quota are restricted
        }
      }

      pushToast(
        'success',
        input.verifyImmediately
          ? `Pago verificado. ${tenant.name} ahora está activo en plan ${SAAS_PLANS[input.plan].label}.`
          : `Pago registrado para ${tenant.name} (pendiente de verificación).`
      );
    },
    [tenants, user, otpSession, usingFirestore, isAdminUser, applyVerifiedPaymentToTenant, pushToast]
  );

  const handleUpdatePaymentStatus = useCallback(
    async (paymentId: string, status: Exclude<PaymentStatus, 'pendiente_verificacion'>) => {
      const target = payments.find((p) => p.id === paymentId);
      if (!target) return;
      const nowIso = new Date().toISOString();
      const updated: TenantPayment = {
        ...target,
        status,
        verifiedBy: otpSession?.displayName || user?.displayName || 'Backoffice SaaS',
        verifiedAtIso: nowIso,
      };

      setPayments((prev) => prev.map((p) => (p.id === paymentId ? updated : p)));

      if (status === 'verificado') {
        applyVerifiedPaymentToTenant(updated);
      }

      if (usingFirestore && isAdminUser) {
        try {
          await saveTenantPaymentToFirestore(updated);
        } catch {
          // Non-blocking fallback
        }
      }

      pushToast(
        status === 'verificado' ? 'success' : 'warning',
        status === 'verificado'
          ? `Pago verificado. ${target.tenantName} actualizado al plan ${SAAS_PLANS[target.plan].label}.`
          : `Pago ${target.operationNumber} marcado como rechazado.`
      );
    },
    [payments, otpSession, user, usingFirestore, isAdminUser, applyVerifiedPaymentToTenant, pushToast]
  );

  const handleEnterTenant = useCallback(
    (tenantId: string) => {
      const target = tenants.find((t) => t.id === tenantId);
      if (!target) return;
      setActiveTenantId(tenantId);
      setSelectedSiteLabel('Remoto');
      setRole('admin');
      pushToast('info', `Entorno activo: ${target.name} (${tenantSubdomainUrl(target.slug)}).`);
    },
    [tenants, pushToast]
  );

  const handleToggleTenantStatus = useCallback(
    (tenantId: string, nextStatus: TenantStatus) => {
      setTenants((prev) =>
        prev.map((t) =>
          t.id === tenantId
            ? {
                ...t,
                status: nextStatus,
                billingStatus:
                  nextStatus === 'suspendido'
                    ? 'suspendido'
                    : t.plan === 'freemium'
                      ? 'en_prueba'
                      : 'al_dia',
              }
            : t
        )
      );
      pushToast(
        nextStatus === 'suspendido' ? 'warning' : 'success',
        nextStatus === 'suspendido' ? 'Consultora suspendida temporalmente.' : 'Consultora reactivada.'
      );
    },
    [pushToast]
  );

  const handleSubmitLead = useCallback(
    (input: NewLeadInput): TenantLead => {
      const lead: TenantLead = {
        id: makeSafeId('lead'),
        companyName: input.companyName,
        requestedSlug: input.requestedSlug,
        contactName: input.contactName,
        contactEmail: input.contactEmail,
        contactPhone: input.contactPhone,
        consultantsCount: input.consultantsCount,
        clientsCount: input.clientsCount,
        recommendedPlan: input.recommendedPlan,
        notes: input.notes,
        status: 'nuevo',
        createdAtIso: new Date().toISOString(),
      };
      setLeads((prev) => [lead, ...prev]);
      pushToast('success', `Solicitud recibida de ${lead.companyName}.`);
      return lead;
    },
    [pushToast]
  );

  const handleUpdateLeadStatus = useCallback(
    (leadId: string, status: LeadStatus) => {
      setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, status } : l)));
      pushToast(
        'success',
        status === 'convertido' ? 'Solicitud convertida en consultora.' : 'Solicitud marcada como contactada.'
      );
    },
    [pushToast]
  );

  const clearTenantQueryParam = () => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.has('tenant')) {
      url.searchParams.delete('tenant');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F5F7] dark:bg-[#1D2125] flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#0052CC] dark:text-[#579DFF]" />
      </div>
    );
  }

  // Unauthenticated views: Unknown subdomain, Public landing + simulator, or Tenant login
  if (!user && !otpSession) {
    if (unauthView === 'not_found') {
      return (
        <TenantNotFoundView
          requestedSlug={unknownSlug || 'subdominio'}
          tenants={tenants}
          darkMode={darkMode}
          onToggleTheme={() => setDarkMode((prev) => !prev)}
          onGoHome={(prefill) => {
            clearTenantQueryParam();
            setUnknownSlug('');
            setPrefillLeadSlug(prefill || '');
            setUnauthView('landing');
            if (prefill) {
              setTimeout(() => {
                document.getElementById('solicitar')?.scrollIntoView({ behavior: 'smooth' });
              }, 80);
            }
          }}
          onSelectTenant={(tenantId) => {
            clearTenantQueryParam();
            setUnknownSlug('');
            setActiveTenantId(tenantId);
            setUnauthView('login');
          }}
        />
      );
    }

    if (unauthView === 'landing') {
      return (
        <PublicLandingView
          darkMode={darkMode}
          onToggleTheme={() => setDarkMode((prev) => !prev)}
          tenants={tenants}
          exchangeRate={simulatorConfig.exchangeRate}
          initialRequestedSlug={prefillLeadSlug}
          onOpenLogin={(tenantId, initialIdentifier) => {
            if (tenantId) setActiveTenantId(tenantId);
            setPrefillLoginIdentifier(initialIdentifier || '');
            setUnauthView('login');
          }}
          onResolvedRemoteTenant={(remote) => {
            const hydrated = hydrateRemoteTenant(remote);
            setActiveTenantId(hydrated.id);
            setPrefillLoginIdentifier('');
            setUnauthView('login');
          }}
          onResolvedRemoteUser={(entry, typedIdentifier) => {
            hydrateRemoteAccessUser(entry);
            setPrefillLoginIdentifier(typedIdentifier);
            setUnauthView('login');
          }}
          onSimulateUnknownSubdomain={(slug) => {
            setUnknownSlug(slug);
            setUnauthView('not_found');
          }}
          onSubmitLead={handleSubmitLead}
        />
      );
    }

    return (
      <AccessScreen
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((prev) => !prev)}
        tenants={tenants}
        activeTenant={activeTenant}
        onSelectTenant={(tenantId) => setActiveTenantId(tenantId)}
        onResolvedRemoteUser={hydrateRemoteAccessUser}
        initialIdentifier={prefillLoginIdentifier}
        directory={effectiveDirectory}
        signingInGoogle={signingIn}
        googleError={authError}
        onGoogleSignIn={handleGoogleSignIn}
        onOtpAuthenticated={handleOtpAuthenticated}
        onBackHome={() => {
          clearTenantQueryParam();
          setPrefillLoginIdentifier('');
          setUnauthView('landing');
        }}
      />
    );
  }

  const displayName = user?.displayName || otpSession?.displayName || 'Consultor';
  const displayEmail = user?.email || otpSession?.email || '';

  const roleOptions: Array<{
    id: UserRole;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    ...(isPlatformOwnerUser
      ? [{ id: 'backoffice' as UserRole, label: 'Backoffice SaaS', shortLabel: 'SaaS', icon: Globe }]
      : []),
    { id: 'colaborador', label: 'Colaborador', shortLabel: 'Asistencia', icon: CheckCircle2 },
    { id: 'lider', label: 'Líder / PM', shortLabel: 'Equipo', icon: Users },
    { id: 'admin', label: 'Admin / RR.HH.', shortLabel: 'RR.HH.', icon: ClipboardCheck },
  ];

  const allowedRoles = isAdminUser
    ? roleOptions
    : isLeaderUser
      ? roleOptions.filter((r) => r.id === 'colaborador' || r.id === 'lider')
      : roleOptions.filter((r) => r.id === 'colaborador');

  const decryptRole: 'PLATFORM_OWNER' | 'ADMIN_MAESTRO' | 'ADMIN_RRHH' = isPlatformOwnerUser
    ? 'PLATFORM_OWNER'
    : isMasterAdminUser
      ? 'ADMIN_MAESTRO'
      : 'ADMIN_RRHH';

  return (
    <div className="min-h-screen bg-[#F4F5F7] dark:bg-[#1D2125] flex flex-col">
      {/* Minimalist Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF]/95 dark:bg-[#22272B]/95 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#0052CC] dark:bg-[#579DFF]">
              <Activity className="h-4 w-4 text-white dark:text-[#1D2125]" />
            </span>
            <div className="flex items-baseline gap-2">
              <span className="text-base font-bold tracking-tight text-[#172B4D] dark:text-[#B6C2CF]">
                {APP_CONFIG.appName}
              </span>
              <span className="hidden sm:inline text-xs text-[#5E6C84] dark:text-[#8C9BAB] truncate max-w-[200px]">
                · {activeTenant.name}
              </span>
            </div>
          </div>

          {allowedRoles.length > 1 && (
            <nav
              aria-label="Selector de rol"
              className="hidden md:flex items-center gap-1 rounded-lg bg-[#F4F5F7] dark:bg-[#1D2125] p-1 border border-[#DFE1E6] dark:border-[#38414A]"
            >
              {allowedRoles.map((opt) => {
                const active = role === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRole(opt.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#0052CC] dark:text-[#579DFF] shadow-xs'
                        : 'text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF]'
                    }`}
                  >
                    {opt.label}
                    {opt.id === 'lider' && pendingCount > 0 ? ` (${pendingCount})` : ''}
                  </button>
                );
              })}
            </nav>
          )}

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md border border-[#DFE1E6] dark:border-[#38414A] text-[#5E6C84] dark:text-[#8C9BAB] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition"
              aria-label="Cambiar entre modo claro y oscuro"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md border border-[#DFE1E6] dark:border-[#38414A] text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#DE350B] dark:hover:text-[#F87168] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition"
              aria-label="Cerrar sesión"
              title={`Salir (${displayEmail})`}
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 mx-auto w-full max-w-6xl px-3.5 sm:px-6 pt-4 sm:pt-6 pb-24 md:pb-10 space-y-4 sm:space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
          {/* Mobile single-line context */}
          <p className="md:hidden text-xs text-[#5E6C84] dark:text-[#8C9BAB] truncate">
            <strong className="font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              {role === 'backoffice'
                ? 'Backoffice SaaS'
                : role === 'colaborador'
                  ? 'Asistencia'
                  : role === 'lider'
                    ? 'Equipo y aprobaciones'
                    : 'RR.HH.'}
            </strong>
            {role !== 'backoffice' ? ` · ${activeTenant.name}` : ''}
          </p>

          {/* Desktop full context */}
          <p className="hidden md:block text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
            Vista activa:{' '}
            <strong className="font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              {role === 'backoffice'
                ? 'Backoffice SaaS — Dueño de Plataforma'
                : role === 'colaborador'
                  ? 'Colaborador (Consultor)'
                  : role === 'lider'
                    ? 'Líder / PM — Panel de Equipo y Aprobaciones'
                    : isMasterAdminUser
                      ? 'Admin Maestro (Gerente de Servicio) — Gobernanza Total'
                      : 'Admin / RR.HH. — Padrón, Sedes y Auditoría'}
            </strong>
            {role !== 'backoffice' ? ` · ${tenantSubdomainUrl(activeTenant.slug)}` : ''}
            {` · ${displayName}`}
            {!usingFirestore ? ' · Sesión OTP local' : ' · Firestore en línea'}
          </p>

          {usingFirestore && !isSeeded && activeTenant.id === 'idm_technology' && role !== 'backoffice' && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedDemo}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#0052CC]/30 dark:border-[#579DFF]/40 bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-1.5 text-xs font-medium text-[#0052CC] dark:text-[#579DFF] hover:bg-[#0052CC]/5 transition self-start sm:self-auto min-h-[36px]"
            >
              {seeding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Database className="h-3.5 w-3.5" />}
              Cargar datos de demostración
            </button>
          )}
        </div>

        {firestoreBannerError && role !== 'backoffice' && (
          <div className="rounded-lg border border-[#FF991F]/40 bg-[#FFFFFF] dark:bg-[#22272B] px-4 py-3 text-xs text-[#172B4D] dark:text-[#B6C2CF]">
            {firestoreBannerError}
          </div>
        )}

        {role === 'backoffice' && isPlatformOwnerUser && (
          <PlatformBackofficeView
            tenants={tenants}
            payments={payments}
            leads={leads}
            simulatorConfig={simulatorConfig}
            activeTenantId={activeTenant.id}
            consultantCounts={consultantCounts}
            onSimulatorChange={setSimulatorConfig}
            onCreateTenant={handleCreateTenant}
            onEnterTenant={handleEnterTenant}
            onToggleTenantStatus={handleToggleTenantStatus}
            onExtendTrial={handleExtendTrial}
            onCreatePayment={handleCreatePayment}
            onUpdatePaymentStatus={handleUpdatePaymentStatus}
            onUpdateLeadStatus={handleUpdateLeadStatus}
          />
        )}

        {role === 'colaborador' && (
          <CollaboratorView
            member={currentMember}
            attendance={attendance}
            leaves={leaves}
            sites={sites}
            defaultSiteOptions={tenantDefaultSiteOptions}
            selectedSiteLabel={selectedSiteLabel}
            trustedDevice={currentTrustedDevice}
            onUnlinkTrustedDevice={handleUnlinkTrustedDevice}
            onSelectSiteLabel={setSelectedSiteLabel}
            onTriggerClock={(action) => {
              if (action === 'check_out' && activeAttendanceRecord) {
                setShowShiftCloseModal(true);
              } else {
                setBiometricState({ open: true, action });
              }
            }}
            onOpenJustification={() => setShowJustificationModal(true)}
            onOpenLeaveRequest={() => setShowLeaveModal(true)}
            loading={usingFirestore && activeTenant.id === 'idm_technology' && dataLoading}
          />
        )}

        {role === 'lider' && isLeaderUser && (
          <LeaderView
            members={teamMembers}
            adjustments={adjustments}
            leaves={leaves}
            approver={approverContext}
            onReview={handleReviewAdjustment}
            onReviewLeave={handleReviewLeaveRequest}
          />
        )}

        {role === 'admin' && isAdminUser && (
          <AdminView
            tenant={activeTenant}
            tenantName={activeTenant.name}
            members={teamMembers}
            employees={effectiveDirectory}
            attendance={attendance}
            leaves={leaves}
            sites={sites}
            auditLogs={auditLogs}
            adjustments={adjustments}
            isAdminUser={isAdminUser}
            isMasterAdmin={isMasterAdminUser}
            decryptRole={decryptRole}
            availableClients={activeTenant.clients}
            availableSites={siteOptionLabels}
            onAddSite={handleAddSite}
            onImportEmployees={handleImportEmployees}
            onUpdateCollaboratorTemplate={handleUpdateCollaboratorTemplate}
            onUpdateReportConfig={handleUpdateReportConfig}
            onAuditPiiReveal={handleAuditPiiReveal}
            onAddStaffAccount={handleAddTenantStaff}
            onToggleStaffStatus={handleToggleTenantStaffStatus}
          />
        )}
      </main>

      <footer className="hidden md:block border-t border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B]">
        <div className="mx-auto max-w-6xl px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
          <span>Cumplimiento Ley N° 29733 · Cifrado PII AES-256-GCM · Sin rastreo GPS continuo</span>
          <span className="font-mono">
            {APP_CONFIG.appName} · {tenantSubdomainUrl(activeTenant.slug)}
            {!APP_CONFIG.isProduction ? ` · ${APP_CONFIG.envLabel}` : ''}
          </span>
        </div>
      </footer>

      {allowedRoles.length > 1 && (
        <nav
          aria-label="Navegación móvil por rol"
          className={`md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF]/95 dark:bg-[#22272B]/95 backdrop-blur-md grid ${
            allowedRoles.length === 2
              ? 'grid-cols-2'
              : allowedRoles.length === 3
                ? 'grid-cols-3'
                : 'grid-cols-4'
          } h-16`}
        >
          {allowedRoles.map((opt) => {
            const Icon = opt.icon;
            const active = role === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRole(opt.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium min-h-[44px] transition ${
                  active
                    ? 'text-[#0052CC] dark:text-[#579DFF]'
                    : 'text-[#5E6C84] dark:text-[#8C9BAB]'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{opt.shortLabel}</span>
              </button>
            );
          })}
        </nav>
      )}

      <ShiftCloseModal
        open={showShiftCloseModal}
        member={currentMember}
        employee={currentEmployeeRecord}
        activeRecord={activeAttendanceRecord}
        reportConfig={effectiveReportConfig}
        onClose={() => setShowShiftCloseModal(false)}
        onConfirm={(payload) => {
          setPendingCheckoutDraft(payload);
          setShowShiftCloseModal(false);
          setBiometricState({ open: true, action: 'check_out' });
        }}
      />

      <BiometricModal
        open={biometricState.open}
        action={biometricState.action}
        siteLabel={activeAttendanceRecord ? activeAttendanceRecord.siteLabel : selectedSiteLabel}
        tenantId={activeTenant.id}
        userKey={currentUserKey || displayName}
        userEmail={displayEmail}
        userEmailEnc={otpSession?.emailEnc}
        userLabel={displayEmail || displayName}
        preferredVerification={currentUserPreferredVerification}
        onConfirm={handleBiometricConfirm}
        onDeviceChange={() => setTrustedDeviceVersion((v) => v + 1)}
        onClose={() => setBiometricState((prev) => ({ ...prev, open: false }))}
      />

      <JustificationModal
        open={showJustificationModal}
        attendanceRecords={attendance.filter((r) => currentMember && r.memberId === currentMember.id)}
        onClose={() => setShowJustificationModal(false)}
        onSubmit={handleSubmitJustification}
      />

      <LeaveRequestModal
        open={showLeaveModal}
        member={currentMember}
        employee={currentEmployeeRecord}
        reportConfig={effectiveReportConfig}
        onClose={() => setShowLeaveModal(false)}
        onSubmit={handleSubmitLeaveRequest}
      />

      {activeEmployeeForOnboarding && (
        <OnboardingModal
          employee={activeEmployeeForOnboarding}
          siteOptions={siteOptionLabels}
          onComplete={handleCompleteOnboarding}
        />
      )}

      <div className="fixed top-16 right-4 z-50 space-y-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-4 py-2.5 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] shadow-sm"
          >
            {t.text}
          </div>
        ))}
      </div>

      <OfflineIndicator />
    </div>
  );
}
