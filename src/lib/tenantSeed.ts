import { APP_CONFIG, slugifyKey } from '../config/appConfig';
import type {
  AdjustmentRequest,
  AttendanceRecord,
  AuditLogEvent,
  ConsultoraTenant,
  EmployeeRecord,
  SaasPlan,
  SiteLocation,
  SiteType,
  TeamMember,
} from '../types';
import { formatDateLabel } from './firestoreService';
import { maskBirthDateLocal, maskDniLocal, maskEmailLocal, maskPhoneLocal } from './piiCrypto';
import { SAAS_PLANS } from './saasPlans';

export const SAAS_PLAN_DEFAULTS = SAAS_PLANS;

export interface TenantWorkspace {
  members: TeamMember[];
  attendance: AttendanceRecord[];
  adjustments: AdjustmentRequest[];
  sites: SiteLocation[];
  auditLogs: AuditLogEvent[];
  directory: EmployeeRecord[];
}

export function tenantSubdomainUrl(slug: string): string {
  const clean = slugifyKey(slug).replace(/_/g, '-');
  return `${clean}.${APP_CONFIG.saasBaseDomain}`;
}

export function resolveInitialTenantSlug(tenants: ConsultoraTenant[]): string {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('tenant')?.trim().toLowerCase();
    if (fromQuery) {
      const match = tenants.find((t) => t.slug === fromQuery || t.id === fromQuery);
      if (match) return match.id;
    }
    const host = window.location.hostname.toLowerCase();
    const parts = host.split('.');
    if (parts.length >= 3 && !host.includes('run.app') && !host.includes('localhost')) {
      const sub = parts[0];
      const match = tenants.find((t) => t.slug === sub);
      if (match) return match.id;
    }
  }
  return tenants[0]?.id || 'idm_technology';
}

const RESERVED_SUBDOMAINS = new Set(['www', 'app', 'admin', 'backoffice', 'api', 'mail']);

export type SubdomainResolution =
  | { kind: 'root' }
  | { kind: 'found'; tenant: ConsultoraTenant; slug: string }
  | { kind: 'not_found'; requestedSlug: string };

export function resolveSubdomainContext(tenants: ConsultoraTenant[]): SubdomainResolution {
  if (typeof window === 'undefined') return { kind: 'root' };

  const params = new URLSearchParams(window.location.search);
  const fromQuery = params.get('tenant')?.trim().toLowerCase();
  if (fromQuery) {
    const clean = slugifyKey(fromQuery).replace(/_/g, '-');
    const match = tenants.find((t) => t.slug === fromQuery || t.slug === clean || t.id === fromQuery);
    if (match) return { kind: 'found', tenant: match, slug: match.slug };
    return { kind: 'not_found', requestedSlug: fromQuery };
  }

  const host = window.location.hostname.toLowerCase();
  const parts = host.split('.');
  const isPlatformPreviewHost =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.run.app') ||
    host.endsWith('.web.app') ||
    host.endsWith('.firebaseapp.com');

  if (!isPlatformPreviewHost && parts.length >= 3) {
    const sub = parts[0];
    if (RESERVED_SUBDOMAINS.has(sub)) return { kind: 'root' };
    const match = tenants.find((t) => t.slug === sub);
    if (match) return { kind: 'found', tenant: match, slug: match.slug };
    return { kind: 'not_found', requestedSlug: sub };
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
      domains: [APP_CONFIG.tenantDomain],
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
      createdAtIso: trialStart,
    },
  ];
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
        roleTitle: 'Consultora Functional',
        project: 'Transformación Digital',
        clientName: primaryClient,
        defaultSite: 'Remoto',
        contractType: 'Planilla',
        startDate: '02/01/2026',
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
        onboarded: true,
        preferredVerification: 'device',
        status: 'activo',
      },
    ];

    return {
      sites,
      directory,
      attendance: [],
      members: [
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
        },
        {
          id: 'mem_LID-0102',
          ownerUid: `seed_${tenant.id}`,
          anonymizedId: 'LID-0102',
          displayName: 'Diego Paredes',
          roleTitle: 'Líder Técnico',
          project: 'Integración Core',
          clientName: primaryClient,
          weeklyHours: 41.0,
          status: 'en_jornada',
          currentSiteLabel: tenant.headquarters,
          lastCheckInDisplay: '08:50 AM',
          isPrimaryDemoUser: false,
        },
        {
          id: 'mem_LID-0205',
          ownerUid: `seed_${tenant.id}`,
          anonymizedId: 'LID-0205',
          displayName: 'Camila Mendoza',
          roleTitle: 'Líder Técnico',
          project: 'Plataforma Seguros',
          clientName: secondaryClient,
          weeklyHours: 42.5,
          status: 'en_jornada',
          currentSiteLabel: secondaryClientSite,
          lastCheckInDisplay: '08:52 AM',
          isPrimaryDemoUser: false,
        },
        {
          id: 'mem_EMP-234567',
          ownerUid: `seed_${tenant.id}`,
          anonymizedId: 'EMP-234567',
          displayName: 'Lucía Fernández Torres',
          roleTitle: 'Consultora Functional',
          project: 'Transformación Digital',
          clientName: primaryClient,
          weeklyHours: 46.5,
          status: 'en_jornada',
          currentSiteLabel: primaryClientSite,
          lastCheckInDisplay: '08:55 AM',
          isPrimaryDemoUser: false,
        },
        {
          id: 'mem_EMP-891234',
          ownerUid: `seed_${tenant.id}`,
          anonymizedId: 'EMP-891234',
          displayName: 'Mateo Salazar Vega',
          roleTitle: 'Data Engineer',
          project: 'Analítica de Riesgos',
          clientName: secondaryClient,
          weeklyHours: 38.0,
          status: 'en_jornada',
          currentSiteLabel: secondaryClientSite,
          lastCheckInDisplay: '09:04 AM',
          isPrimaryDemoUser: false,
        },
      ],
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
          memberName: 'Diego Paredes',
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
          validationMethod: 'OTP_WEB',
          integrityStatus: 'INTEGRO',
          detail: `Jornada iniciada en ${primaryClientSite}. Subdominio ${tenantSubdomainUrl(tenant.slug)}.`,
        },
      ],
    };
  }

  // Newly created or secondary SaaS consultora workspace
  return {
    sites,
    directory: [],
    attendance: [],
    members: [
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
      },
      {
        id: `mem_${tenant.id}_con1`,
        ownerUid: `seed_${tenant.id}`,
        anonymizedId: `CON-${tenant.slug.toUpperCase().slice(0, 3)}1`,
        displayName: 'Renato Campos',
        roleTitle: 'Arquitecto Cloud',
        project: 'Migración Digital',
        clientName: primaryClient,
        weeklyHours: 40.5,
        status: 'en_jornada',
        currentSiteLabel: primaryClientSite,
        lastCheckInDisplay: '09:02 AM',
        isPrimaryDemoUser: false,
      },
    ],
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
