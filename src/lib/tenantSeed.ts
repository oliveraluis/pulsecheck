import { APP_CONFIG, slugifyKey } from '../config/appConfig';
import type {
  AdjustmentRequest,
  AttendanceRecord,
  AuditLogEvent,
  ConsultoraTenant,
  EmployeeRecord,
  LeaveRequest,
  SaasPlan,
  SiteLocation,
  SiteType,
  TeamMember,
} from '../types';
import { formatDateLabel } from './firestoreService';
import { maskBirthDateLocal, maskDniLocal, maskEmailLocal, maskPhoneLocal } from './piiCrypto';
import { SAAS_PLANS } from './saasPlans';
import {
  DEFAULT_TENANT_REPORT_CONFIG,
  formatIsoToDisplayDate,
  getDefaultActivitiesForShift,
  getHolidaysForMonth,
  scaleActivitiesToTotalHours,
} from './timesheetEngine';

export const SAAS_PLAN_DEFAULTS = SAAS_PLANS;

export interface TenantWorkspace {
  members: TeamMember[];
  attendance: AttendanceRecord[];
  adjustments: AdjustmentRequest[];
  leaves: LeaveRequest[];
  sites: SiteLocation[];
  auditLogs: AuditLogEvent[];
  directory: EmployeeRecord[];
}

export function sanitizeSubdomainSlug(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
}

export function isPlatformPreviewHostname(hostname?: string): boolean {
  const host = (hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '')).toLowerCase();
  if (!host) return true;
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.run.app') ||
    host.endsWith('.onrender.com') ||
    host.endsWith('.web.app') ||
    host.endsWith('.firebaseapp.com') ||
    host.endsWith('.pages.dev')
  );
}

export function tenantSubdomainUrl(slug: string, options?: { forceProductionFormat?: boolean }): string {
  const clean = sanitizeSubdomainSlug(slug) || 'tenant';
  const suffix = options?.forceProductionFormat ? '' : APP_CONFIG.subdomainSuffix;
  return `${clean}${suffix}.${APP_CONFIG.saasBaseDomain}`;
}

export function tenantEntryDisplayUrl(slug: string): string {
  const clean = sanitizeSubdomainSlug(slug) || 'tenant';
  if (typeof window !== 'undefined' && isPlatformPreviewHostname(window.location.hostname)) {
    const host = window.location.hostname.toLowerCase();
    if (host.endsWith('.onrender.com')) {
      return `${host}/?tenant=${clean}`;
    }
  }
  return tenantSubdomainUrl(clean);
}

export function stripEnvSuffixFromSlug(raw: string): string {
  const clean = sanitizeSubdomainSlug(raw);
  if (!clean) return '';
  const suffixes = [APP_CONFIG.subdomainSuffix, '-qa', '-dev', '-staging'].filter(Boolean);
  for (const suffix of suffixes) {
    if (clean.endsWith(suffix) && clean.length > suffix.length + 1) {
      return clean.slice(0, -suffix.length);
    }
  }
  return clean;
}

function normalizeHostSubdomainForEnv(sub: string): string {
  return stripEnvSuffixFromSlug(sub);
}

export function resolveInitialTenantSlug(tenants: ConsultoraTenant[]): string {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('tenant')?.trim().toLowerCase();
    if (fromQuery) {
      const clean = stripEnvSuffixFromSlug(fromQuery);
      const match = tenants.find((t) => t.slug === fromQuery || t.slug === clean || t.id === fromQuery);
      if (match) return match.id;
    }
    const host = window.location.hostname.toLowerCase();
    const parts = host.split('.');
    if (!isPlatformPreviewHostname(host) && parts.length >= 3) {
      const sub = normalizeHostSubdomainForEnv(parts[0]);
      const match = tenants.find((t) => t.slug === sub);
      if (match) return match.id;
    }
  }
  return tenants[0]?.id || 'idm_technology';
}

const RESERVED_SUBDOMAINS = new Set([
  'www',
  'app',
  'admin',
  'backoffice',
  'api',
  'mail',
  'qa',
  'dev',
  'staging',
  'preview',
]);

export type SubdomainResolution =
  | { kind: 'root' }
  | { kind: 'found'; tenant: ConsultoraTenant; slug: string }
  | { kind: 'not_found'; requestedSlug: string };

export function resolveSubdomainContext(tenants: ConsultoraTenant[]): SubdomainResolution {
  if (typeof window === 'undefined') return { kind: 'root' };

  const params = new URLSearchParams(window.location.search);
  const fromQuery = params.get('tenant')?.trim().toLowerCase();
  if (fromQuery) {
    const clean = stripEnvSuffixFromSlug(fromQuery);
    const match = tenants.find((t) => t.slug === fromQuery || t.slug === clean || t.id === fromQuery);
    if (match) return { kind: 'found', tenant: match, slug: match.slug };
    return { kind: 'not_found', requestedSlug: clean || fromQuery };
  }

  const host = window.location.hostname.toLowerCase();
  const parts = host.split('.');

  if (!isPlatformPreviewHostname(host) && parts.length >= 3) {
    const rawSub = parts[0];
    if (RESERVED_SUBDOMAINS.has(rawSub)) return { kind: 'root' };
    const normalizedSub = normalizeHostSubdomainForEnv(rawSub);
    if (RESERVED_SUBDOMAINS.has(normalizedSub)) return { kind: 'root' };
    const match = tenants.find((t) => t.slug === normalizedSub);
    if (match) return { kind: 'found', tenant: match, slug: match.slug };
    return { kind: 'not_found', requestedSlug: normalizedSub || rawSub };
  }

  return { kind: 'root' };
}

export function createDefaultTenants(): ConsultoraTenant[] {
  const now = Date.now();
  const trialStart = new Date(now - 86400000 * 8).toISOString();
  const trialEnd = new Date(now + 86400000 * 22).toISOString();
  const nextMonth = new Date(now + 86400000 * 25).toISOString();

  return [
    {
      id: 'idm_technology',
      slug: 'idm',
      name: APP_CONFIG.tenantName,
      ruc: '20601234567',
      domains: Array.from(new Set([APP_CONFIG.tenantDomain, 'idmtechnology.com.pe'])),
      clients: [...APP_CONFIG.clients],
      headquarters: APP_CONFIG.headquartersLabel,
      plan: 'enterprise',
      maxConsultants: SAAS_PLANS.enterprise.maxConsultants,
      maxClients: SAAS_PLANS.enterprise.maxClients,
      maxHrUsers: SAAS_PLANS.enterprise.maxHrUsers,
      maxManagers: SAAS_PLANS.enterprise.maxManagers,
      monthlyFeeUsd: SAAS_PLANS.enterprise.monthlyFeeUsd,
      status: 'activo',
      billingStatus: 'al_dia',
      nextBillingDateIso: nextMonth,
      managerName: 'Gerente de Servicio',
      managerEmail: APP_CONFIG.masterAdminEmail,
      managerPhone: '987112233',
      managerEmailMasked: maskEmailLocal(APP_CONFIG.masterAdminEmail),
      managerPhoneMasked: maskPhoneLocal('987112233'),
      hrEmail: APP_CONFIG.hrDemoEmail,
      reportConfig: {
        ...DEFAULT_TENANT_REPORT_CONFIG,
        columnLabels: { ...DEFAULT_TENANT_REPORT_CONFIG.columnLabels },
        activityCatalog: [...DEFAULT_TENANT_REPORT_CONFIG.activityCatalog],
        customHolidays: [],
      },
      createdAtIso: new Date(now - 86400000 * 14).toISOString(),
    },
    {
      id: 'cloudperu_consulting',
      slug: 'cloudperu',
      name: 'CloudPeru Consulting',
      ruc: '20609876543',
      domains: ['cloudperu.pe', 'cloudperu.com'],
      clients: ['Interbank'],
      headquarters: 'Oficina CloudPeru — Miraflores',
      plan: 'freemium',
      maxConsultants: SAAS_PLANS.freemium.maxConsultants,
      maxClients: SAAS_PLANS.freemium.maxClients,
      maxHrUsers: SAAS_PLANS.freemium.maxHrUsers,
      maxManagers: SAAS_PLANS.freemium.maxManagers,
      monthlyFeeUsd: 0,
      status: 'prueba',
      billingStatus: 'en_prueba',
      trialStartedAtIso: trialStart,
      trialEndsAtIso: trialEnd,
      managerName: 'Andrea Navarro',
      managerEmail: 'gerente@cloudperu.pe',
      managerPhone: '945667788',
      managerEmailMasked: maskEmailLocal('gerente@cloudperu.pe'),
      managerPhoneMasked: maskPhoneLocal('945667788'),
      hrEmail: 'rrhh@cloudperu.pe',
      reportConfig: {
        ...DEFAULT_TENANT_REPORT_CONFIG,
        columnLabels: {
          ...DEFAULT_TENANT_REPORT_CONFIG.columnLabels,
          chapter: 'Área / Equipo',
          chapterLead: 'Líder Técnico',
          squad: 'Proyecto',
        },
        activityCatalog: [...DEFAULT_TENANT_REPORT_CONFIG.activityCatalog],
        customHolidays: [],
      },
      createdAtIso: trialStart,
    },
  ];
}

function buildSampleMonthlyAttendance(
  members: TeamMember[],
  year: number,
  month1To12: number,
  siteLabel: string
): AttendanceRecord[] {
  const daysInMonth = new Date(year, month1To12, 0).getDate();
  const holidays = new Set(
    getHolidaysForMonth(year, month1To12, DEFAULT_TENANT_REPORT_CONFIG).map((h) => h.date)
  );
  const records: AttendanceRecord[] = [];

  for (const m of members) {
    if (m.roleTitle.toLowerCase().includes('gerente') || m.roleTitle.toLowerCase().includes('rr.hh.')) {
      continue;
    }
    const shift = m.standardDailyHours || 8;
    const template = m.defaultActivities || getDefaultActivitiesForShift(shift);
    let workedCount = 0;

    for (let day = 1; day <= daysInMonth; day += 1) {
      const iso = `${year}-${String(month1To12).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dt = new Date(`${iso}T09:00:00`);
      const dow = dt.getDay();
      if (dow === 0 || dow === 6) continue;
      if (holidays.has(iso)) continue;
      // Leave 2 days open for approved vacation on Mateo (days 15-16 if weekday)
      if (m.anonymizedId === 'EMP-891234' && (day === 15 || day === 16)) continue;

      workedCount += 1;
      if (workedCount > 16) break;

      // Realistic slight variance in exact check-in/out minutes so Audit shows exact while Report shows clean 8h/9h/10h
      const extraHours =
        m.anonymizedId === 'EMP-234567' && workedCount === 12
          ? 2
          : m.anonymizedId === 'EMP-234567' && workedCount === 14
            ? 4
            : 0;
      const roundedHours = shift + extraHours;
      const exactOffsetMin = (day % 7) - 3; // -3 to +3 min realistic punch
      const checkInDate = new Date(year, month1To12 - 1, day, 8, 57 + Math.max(0, exactOffsetMin), 12);
      const grossMinutes = (roundedHours + 1) * 60 + exactOffsetMin; // includes 1h lunch
      const checkOutDate = new Date(checkInDate.getTime() + grossMinutes * 60 * 1000);
      const activities = scaleActivitiesToTotalHours(template, roundedHours, shift);

      records.push({
        id: `att_seed_${m.anonymizedId}_${iso}`,
        ownerUid: m.ownerUid,
        anonymizedId: m.anonymizedId,
        memberId: m.id,
        memberName: m.displayName,
        clientName: m.clientName,
        dateLabel: formatIsoToDisplayDate(iso),
        checkInIso: checkInDate.toISOString(),
        checkInDisplay: checkInDate
          .toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: true })
          .toUpperCase(),
        checkOutIso: checkOutDate.toISOString(),
        checkOutDisplay: checkOutDate
          .toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: true })
          .toUpperCase(),
        durationSeconds: Math.round((checkOutDate.getTime() - checkInDate.getTime()) / 1000),
        roundedHours,
        overtimeHours: extraHours,
        dailyActivities: activities,
        siteLabel: m.currentSiteLabel || siteLabel,
        validationMethod: m.anonymizedId === 'EMP-234567' ? 'PASSKEY_IOS' : 'OTP_WEB',
        auditStatus: 'verificado',
        adjustmentNote: '',
      });
    }
  }

  return records.sort((a, b) => b.checkInIso.localeCompare(a.checkInIso));
}

export function buildWorkspaceForTenant(tenant: ConsultoraTenant): TenantWorkspace {
  const primaryClient = tenant.clients[0] || 'Cliente Principal';
  const secondaryClient = tenant.clients[1] || primaryClient;
  const primaryClientSite = `En Cliente: ${primaryClient}`;
  const secondaryClientSite = `En Cliente: ${secondaryClient}`;
  const domain = tenant.domains[0] || `${tenant.slug}.${APP_CONFIG.saasBaseDomain}`;

  const sites: SiteLocation[] = [
    {
      id: `site_${tenant.id}_hq`,
      ownerUid: `seed_${tenant.id}`,
      name: tenant.headquarters,
      type: 'proveedor',
      city: 'Lima — San Isidro',
      radiusMeters: 150,
      active: true,
    },
    ...tenant.clients.map((client, idx) => ({
      id: `site_${tenant.id}_cli_${slugifyKey(client)}`,
      ownerUid: `seed_${tenant.id}`,
      name: `En Cliente: ${client}`,
      type: 'cliente' as SiteType,
      city: idx % 2 === 0 ? 'Lima — San Isidro' : 'Lima — Miraflores',
      radiusMeters: 140 + idx * 20,
      active: true,
    })),
  ];

  if (tenant.id === 'idm_technology') {
    const directory: EmployeeRecord[] = [
      {
        id: 'emp_71234567',
        ownerUid: `seed_${tenant.id}`,
        tenantId: tenant.id,
        anonymizedId: 'EMP-234567',
        dni: '71234567',
        fullName: 'Lucía Fernández Torres',
        email: `lucia.fernandez@${domain}`,
        phone: '987654321',
        birthDate: '14/05/1994',
        dniMasked: maskDniLocal('71234567'),
        emailMasked: maskEmailLocal(`lucia.fernandez@${domain}`),
        phoneMasked: maskPhoneLocal('987654321'),
        birthDateMasked: maskBirthDateLocal('14/05/1994'),
        piiEncrypted: false,
        roleTitle: 'Backend Engineer',
        project: 'Los Ardiles',
        clientName: primaryClient,
        defaultSite: 'Remoto',
        contractType: 'Planilla',
        startDate: '02/01/2026',
        chapter: 'Backend',
        chapterLead: 'Wilber Carrasco',
        squad: 'Los Ardiles',
        standardDailyHours: 8,
        defaultActivities: getDefaultActivitiesForShift(8),
        onboarded: false,
        preferredVerification: 'otp',
        status: 'pendiente_activacion',
      },
      {
        id: 'emp_45891234',
        ownerUid: `seed_${tenant.id}`,
        tenantId: tenant.id,
        anonymizedId: 'EMP-891234',
        dni: '45891234',
        fullName: 'Mateo Salazar Vega',
        email: `mateo.salazar@${domain}`,
        phone: '912345678',
        birthDate: '23/11/1991',
        dniMasked: maskDniLocal('45891234'),
        emailMasked: maskEmailLocal(`mateo.salazar@${domain}`),
        phoneMasked: maskPhoneLocal('912345678'),
        birthDateMasked: maskBirthDateLocal('23/11/1991'),
        piiEncrypted: false,
        roleTitle: 'Data Engineer',
        project: 'Analítica de Riesgos',
        clientName: secondaryClient,
        defaultSite: tenant.headquarters,
        contractType: 'Locación de Servicios',
        startDate: '15/03/2026',
        chapter: 'Data & Analytics',
        chapterLead: 'Camila Mendoza',
        squad: 'Analítica de Riesgos',
        standardDailyHours: 9,
        defaultActivities: getDefaultActivitiesForShift(9),
        onboarded: true,
        preferredVerification: 'device',
        status: 'activo',
      },
    ];

    const idmMembers: TeamMember[] = [
      {
        id: 'mem_GER-0001',
        ownerUid: `seed_${tenant.id}`,
        anonymizedId: 'GER-0001',
        displayName: tenant.managerName,
        roleTitle: 'Admin Maestro / Gerente',
        project: `Dirección ${tenant.name}`,
        clientName: primaryClient,
        weeklyHours: 39.0,
        status: 'finalizado',
        currentSiteLabel: tenant.headquarters,
        lastCheckInDisplay: '08:45 AM',
        isPrimaryDemoUser: false,
        chapter: 'Dirección',
        chapterLead: tenant.managerName,
        squad: `Dirección ${tenant.name}`,
        standardDailyHours: 8,
        defaultActivities: getDefaultActivitiesForShift(8),
      },
      {
        id: 'mem_RRHH',
        ownerUid: `seed_${tenant.id}`,
        anonymizedId: 'RRHH-0001',
        displayName: 'Recursos Humanos',
        roleTitle: 'Admin / RR.HH.',
        project: `Gobernanza ${tenant.name}`,
        clientName: primaryClient,
        weeklyHours: 32.0,
        status: 'finalizado',
        currentSiteLabel: 'Remoto',
        lastCheckInDisplay: '09:00 AM',
        isPrimaryDemoUser: true,
        chapter: 'Gestión Humana',
        chapterLead: tenant.managerName,
        squad: 'Operaciones RR.HH.',
        standardDailyHours: 8,
        defaultActivities: getDefaultActivitiesForShift(8),
      },
      {
        id: 'mem_LID-0102',
        ownerUid: `seed_${tenant.id}`,
        anonymizedId: 'LID-0102',
        displayName: 'Wilber Carrasco',
        roleTitle: 'Chapter Lead Backend',
        project: 'Los Ardiles',
        clientName: primaryClient,
        weeklyHours: 41.0,
        status: 'en_jornada',
        currentSiteLabel: tenant.headquarters,
        lastCheckInDisplay: '08:50 AM',
        isPrimaryDemoUser: false,
        chapter: 'Backend',
        chapterLead: tenant.managerName,
        squad: 'Los Ardiles',
        standardDailyHours: 8,
        defaultActivities: [
          { activity: 'Desarrollo', hours: 5.5, recordType: 'Regular', notes: 'Arquitectura y code review' },
          { activity: 'Gestión', hours: 1.5, recordType: 'Regular', notes: 'Seguimiento de Chapter' },
          { activity: 'Reuniones', hours: 1, recordType: 'Regular', notes: 'Comité técnico' },
        ],
      },
      {
        id: 'mem_LID-0205',
        ownerUid: `seed_${tenant.id}`,
        anonymizedId: 'LID-0205',
        displayName: 'Camila Mendoza',
        roleTitle: 'Chapter Lead Data',
        project: 'Analítica de Riesgos',
        clientName: secondaryClient,
        weeklyHours: 42.5,
        status: 'en_jornada',
        currentSiteLabel: secondaryClientSite,
        lastCheckInDisplay: '08:52 AM',
        isPrimaryDemoUser: false,
        chapter: 'Data & Analytics',
        chapterLead: tenant.managerName,
        squad: 'Analítica de Riesgos',
        standardDailyHours: 8,
        defaultActivities: getDefaultActivitiesForShift(8),
      },
      {
        id: 'mem_EMP-234567',
        ownerUid: `seed_${tenant.id}`,
        anonymizedId: 'EMP-234567',
        displayName: 'Lucía Fernández Torres',
        roleTitle: 'Backend Engineer',
        project: 'Los Ardiles',
        clientName: primaryClient,
        weeklyHours: 46.0,
        status: 'en_jornada',
        currentSiteLabel: primaryClientSite,
        lastCheckInDisplay: '08:55 AM',
        isPrimaryDemoUser: false,
        chapter: 'Backend',
        chapterLead: 'Wilber Carrasco',
        squad: 'Los Ardiles',
        standardDailyHours: 8,
        defaultActivities: getDefaultActivitiesForShift(8),
      },
      {
        id: 'mem_EMP-891234',
        ownerUid: `seed_${tenant.id}`,
        anonymizedId: 'EMP-891234',
        displayName: 'Mateo Salazar Vega',
        roleTitle: 'Data Engineer',
        project: 'Analítica de Riesgos',
        clientName: secondaryClient,
        weeklyHours: 45.0,
        status: 'en_jornada',
        currentSiteLabel: secondaryClientSite,
        lastCheckInDisplay: '09:04 AM',
        isPrimaryDemoUser: false,
        chapter: 'Data & Analytics',
        chapterLead: 'Camila Mendoza',
        squad: 'Analítica de Riesgos',
        standardDailyHours: 9,
        defaultActivities: getDefaultActivitiesForShift(9),
      },
    ];

    const nowDate = new Date();
    const curYear = nowDate.getFullYear();
    const curMonth = nowDate.getMonth() + 1;
    const monthStr = String(curMonth).padStart(2, '0');

    // Seed sample attendance for current month AND October 2026 (so user can inspect both current month and the October example!)
    const sampleAttendance = [
      ...buildSampleMonthlyAttendance(idmMembers, curYear, curMonth, primaryClientSite),
      ...(curYear === 2026 && curMonth === 10
        ? []
        : buildSampleMonthlyAttendance(idmMembers, 2026, 10, primaryClientSite)),
    ];

    const sampleLeaves: LeaveRequest[] = [
      {
        id: 'leave_idm_1',
        ownerUid: 'seed_emp_idm',
        anonymizedId: 'EMP-234567',
        memberId: 'mem_EMP-234567',
        memberName: 'Lucía Fernández Torres',
        chapter: 'Backend',
        chapterLead: 'Wilber Carrasco',
        squad: 'Los Ardiles',
        type: 'Vacaciones',
        startDate: `${curYear}-${monthStr}-22`,
        endDate: `${curYear}-${monthStr}-24`,
        businessDaysCount: 3,
        reason: 'Vacaciones programadas con entrega cerrada del sprint.',
        voiceTranscript: 'Pido vacaciones del 22 al 24 de este mes, ya coordiné el cierre del sprint.',
        aiSource: 'gemini',
        status: 'pendiente',
        reviewNote: '',
        reviewedByRole: '',
        requesterRole: 'colaborador',
        createdAtIso: new Date(Date.now() - 3600000 * 6).toISOString(),
      },
      {
        id: 'leave_idm_2',
        ownerUid: 'seed_emp2_idm',
        anonymizedId: 'EMP-891234',
        memberId: 'mem_EMP-891234',
        memberName: 'Mateo Salazar Vega',
        chapter: 'Data & Analytics',
        chapterLead: 'Camila Mendoza',
        squad: 'Analítica de Riesgos',
        type: 'Vacaciones',
        startDate: `${curYear}-${monthStr}-15`,
        endDate: `${curYear}-${monthStr}-16`,
        businessDaysCount: 2,
        reason: 'Descanso vacacional aprobado por Chapter Lead.',
        aiSource: 'local_fallback',
        status: 'aprobado',
        reviewNote: 'Aprobado por Chapter Lead.',
        reviewedByRole: 'LIDER_PM',
        reviewedByName: 'Camila Mendoza',
        requesterRole: 'colaborador',
        createdAtIso: new Date(Date.now() - 86400000 * 5).toISOString(),
      },
    ];

    return {
      sites,
      directory,
      attendance: sampleAttendance,
      leaves: sampleLeaves,
      members: idmMembers,
      adjustments: [
        {
          id: 'adj_idm_1',
          ownerUid: 'seed_emp_idm',
          anonymizedId: 'EMP-234567',
          memberName: 'Lucía Fernández Torres',
          attendanceId: '',
          rawText: `Ayer salí a las 7:30 pm por pase a producción con el cliente ${primaryClient}.`,
          fecha: formatDateLabel(new Date(Date.now() - 86400000)),
          horaAjustada: '19:30',
          motivo: `Extensión de jornada por pase a producción con ${primaryClient}.`,
          categoria: 'Soporte / Pase a producción',
          aiSource: 'gemini',
          status: 'pendiente',
          reviewNote: '',
          reviewedByRole: '',
          requesterRole: 'colaborador',
        },
        {
          id: 'adj_idm_2',
          ownerUid: 'seed_lid1_idm',
          anonymizedId: 'LID-0102',
          memberName: 'Wilber Carrasco',
          attendanceId: '',
          rawText: `Reunión técnica extendida hasta las 7:00 pm con equipo de ${primaryClient}.`,
          fecha: formatDateLabel(new Date(Date.now() - 86400000)),
          horaAjustada: '19:00',
          motivo: `Cierre de arquitectura con ${primaryClient} (requiere otro Líder Técnico o Gerente).`,
          categoria: 'Reunión cliente',
          aiSource: 'gemini',
          status: 'pendiente',
          reviewNote: '',
          reviewedByRole: '',
          requesterRole: 'lider',
        },
        {
          id: 'adj_idm_3',
          ownerUid: 'seed_rrhh_idm',
          anonymizedId: 'RRHH-0001',
          memberName: 'Recursos Humanos',
          attendanceId: '',
          rawText: 'Cierre de nómina mensual extendido hasta las 8:00 pm.',
          fecha: formatDateLabel(new Date()),
          horaAjustada: '20:00',
          motivo: 'Cierre operativo de RR.HH. (requiere Admin Maestro / Gerente de Servicio).',
          categoria: 'Omisión de marcado',
          aiSource: 'local_fallback',
          status: 'pendiente',
          reviewNote: '',
          reviewedByRole: '',
          requesterRole: 'rrhh',
        },
      ],
      auditLogs: [
        {
          id: `log_${tenant.id}_1`,
          ownerUid: `seed_${tenant.id}`,
          timestampIso: new Date(Date.now() - 3600000 * 4).toISOString(),
          anonymizedUserId: 'EMP-234567',
          actorRole: 'COLABORADOR',
          action: 'ENTRADA_VERIFICADA',
          validationMethod: 'PASSKEY_IOS',
          integrityStatus: 'INTEGRO',
          detail: `Jornada iniciada en ${primaryClientSite} (hora exacta registrada en auditoría). Subdominio ${tenantSubdomainUrl(tenant.slug)}.`,
        },
      ],
    };
  }

  // Newly created or secondary SaaS consultora workspace
  const secondaryMembers: TeamMember[] = [
    {
      id: `mem_${tenant.id}_ger`,
      ownerUid: `seed_${tenant.id}`,
      anonymizedId: `GER-${tenant.slug.toUpperCase().slice(0, 4)}`,
      displayName: tenant.managerName,
      roleTitle: 'Admin Maestro / Gerente',
      project: `Dirección ${tenant.name}`,
      clientName: primaryClient,
      weeklyHours: 36.0,
      status: 'finalizado',
      currentSiteLabel: tenant.headquarters,
      lastCheckInDisplay: '08:50 AM',
      isPrimaryDemoUser: true,
      chapter: 'Dirección',
      chapterLead: tenant.managerName,
      squad: `Dirección ${tenant.name}`,
      standardDailyHours: 8,
      defaultActivities: getDefaultActivitiesForShift(8),
    },
    {
      id: `mem_${tenant.id}_con1`,
      ownerUid: `seed_${tenant.id}`,
      anonymizedId: `CON-${tenant.slug.toUpperCase().slice(0, 3)}1`,
      displayName: 'Renato Campos',
      roleTitle: 'Arquitecto Cloud',
      project: 'Migración Digital',
      clientName: primaryClient,
      weeklyHours: 40.0,
      status: 'en_jornada',
      currentSiteLabel: primaryClientSite,
      lastCheckInDisplay: '09:02 AM',
      isPrimaryDemoUser: false,
      chapter: 'Cloud & DevOps',
      chapterLead: tenant.managerName,
      squad: 'Migración Digital',
      standardDailyHours: 8,
      defaultActivities: getDefaultActivitiesForShift(8),
    },
  ];
  const nowDate = new Date();
  return {
    sites,
    directory: [],
    attendance: buildSampleMonthlyAttendance(
      secondaryMembers,
      nowDate.getFullYear(),
      nowDate.getMonth() + 1,
      primaryClientSite
    ),
    leaves: [],
    members: secondaryMembers,
    adjustments: [],
    auditLogs: [
      {
        id: `log_${tenant.id}_init`,
        ownerUid: `seed_${tenant.id}`,
        timestampIso: tenant.createdAtIso,
        anonymizedUserId: 'PLATFORM-OWNER',
        actorRole: 'ADMIN_RRHH',
        action: 'TENANT_PROVISIONADO',
        validationMethod: 'AES_256_GCM',
        integrityStatus: 'INTEGRO',
        detail: `Consultora ${tenant.name} activada en ${tenantSubdomainUrl(tenant.slug)} (Plan ${SAAS_PLAN_DEFAULTS[tenant.plan].label}).`,
      },
    ],
  };
}
