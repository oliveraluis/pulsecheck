import type {
  BillingCycle,
  ConsultoraTenant,
  CostSimulatorConfig,
  InfraPreset,
  PaymentMethod,
  PlanOverride,
  SaasPlan,
  TenantPayment,
} from '../types';

export interface SaasPlanSpec {
  id: SaasPlan;
  label: string;
  audience: string;
  monthlyFeeUsd: number;
  annualDiscountPct: number;
  trialDays: number;
  maxConsultants: number;
  maxClients: number;
  unlimitedClients?: boolean;
  maxHrUsers: number;
  maxManagers: number;
  includedConsultants?: number;
  extraConsultantUsd?: number;
  estimatedCostPerTenantUsd: number;
  highlights: string[];
}

export const DEFAULT_USD_TO_PEN = 3.5;
export const IGV_RATE_PERCENT = 18;
export const UNLIMITED_CLIENTS = 9999;
export const CORPORATIVO_BASE_SEATS = 250;
export const CORPORATIVO_EXTRA_SEAT_USD = 1.5;
export const CORPORATIVO_DEFAULT_SEATS = 500;

export function isUnlimitedClients(maxClients: number): boolean {
  return maxClients >= UNLIMITED_CLIENTS;
}

export function formatClientsQuota(maxClients: number): string {
  return isUnlimitedClients(maxClients) ? 'Ilimitados' : String(maxClients);
}

export const SAAS_PLANS: Record<SaasPlan, SaasPlanSpec> = {
  freemium: {
    id: 'freemium',
    label: 'Freemium (30 días)',
    audience: 'Para probar con un piloto real',
    monthlyFeeUsd: 0,
    annualDiscountPct: 0,
    trialDays: 30,
    maxConsultants: 15,
    maxClients: 1,
    unlimitedClients: false,
    maxHrUsers: 1,
    maxManagers: 1,
    estimatedCostPerTenantUsd: 0.45,
    highlights: [
      'Hasta 15 consultores (sin RR.HH. / Gerente)',
      '1 cliente final y 1 sede proveedor',
      '1 usuario RR.HH. + 1 Gerente de Servicio',
      '30 días de vigencia desde el alta',
    ],
  },
  starter: {
    id: 'starter',
    label: 'Starter',
    audience: 'Para consultoras boutique',
    monthlyFeeUsd: 79,
    annualDiscountPct: 20,
    trialDays: 0,
    maxConsultants: 30,
    maxClients: 3,
    unlimitedClients: false,
    maxHrUsers: 2,
    maxManagers: 1,
    estimatedCostPerTenantUsd: 1.8,
    highlights: [
      'Hasta 30 consultores activos',
      'Hasta 3 clientes finales',
      '2 usuarios RR.HH. + 1 Gerente de Servicio',
      'Exportación CSV y bitácora inmutable',
    ],
  },
  growth: {
    id: 'growth',
    label: 'Growth',
    audience: 'Para operaciones en expansión',
    monthlyFeeUsd: 199,
    annualDiscountPct: 20,
    trialDays: 0,
    maxConsultants: 100,
    maxClients: 10,
    unlimitedClients: false,
    maxHrUsers: 4,
    maxManagers: 2,
    estimatedCostPerTenantUsd: 5.5,
    highlights: [
      'Hasta 100 consultores activos',
      'Hasta 10 clientes finales',
      '4 usuarios RR.HH. + 2 Gerentes de Servicio',
      'Soporte prioritario y cifrado PII auditado',
    ],
  },
  enterprise: {
    id: 'enterprise',
    label: 'Scale / Enterprise',
    audience: 'Para consultoras multi-cliente',
    monthlyFeeUsd: 449,
    annualDiscountPct: 20,
    trialDays: 0,
    maxConsultants: 250,
    maxClients: UNLIMITED_CLIENTS,
    unlimitedClients: true,
    maxHrUsers: 10,
    maxManagers: 5,
    estimatedCostPerTenantUsd: 14.0,
    highlights: [
      'Hasta 250 consultores activos',
      'Clientes finales ilimitados',
      '10 usuarios RR.HH. + 5 Gerentes de Servicio',
      'Acompañamiento de despliegue y SLA dedicado',
    ],
  },
  corporativo: {
    id: 'corporativo',
    label: 'Corporativo (500+)',
    audience: 'Para grandes operaciones (251 a 500+)',
    monthlyFeeUsd: 449,
    annualDiscountPct: 20,
    trialDays: 0,
    maxConsultants: CORPORATIVO_DEFAULT_SEATS,
    maxClients: UNLIMITED_CLIENTS,
    unlimitedClients: true,
    maxHrUsers: 20,
    maxManagers: 10,
    includedConsultants: CORPORATIVO_BASE_SEATS,
    extraConsultantUsd: CORPORATIVO_EXTRA_SEAT_USD,
    estimatedCostPerTenantUsd: 28.0,
    highlights: [
      '251 a 500+ consultores ($449 + $1.50/extra)',
      'Clientes finales ilimitados',
      '20 usuarios RR.HH. + 10 Gerentes de Servicio',
      'Integración dedicada y soporte preferencial',
    ],
  },
};

export const SAAS_PLAN_ORDER: SaasPlan[] = [
  'freemium',
  'starter',
  'growth',
  'enterprise',
  'corporativo',
];

export const INFRA_PRESETS: Record<
  InfraPreset,
  { label: string; description: string; baseMonthlyUsd: number; includesFreeQuota: boolean }
> = {
  aistudio_free: {
    label: 'AI Studio + Firestore gratis (hoy)',
    description: 'Etapa piloto actual: 50k lecturas/día, 20k escrituras/día y 1 GiB sin costo.',
    baseMonthlyUsd: 0,
    includesFreeQuota: true,
  },
  render_starter: {
    label: 'Render Starter + Firestore Blaze',
    description: 'Servicio siempre activo ($7/mes) + pago por uso sobre la cuota gratuita.',
    baseMonthlyUsd: 7,
    includesFreeQuota: true,
  },
  render_standard: {
    label: 'Render Standard + Escala Pro',
    description: '1 CPU / 2 GB RAM ($25/mes) + workspace Pro ($25/mes) para tráfico comercial.',
    baseMonthlyUsd: 50,
    includesFreeQuota: true,
  },
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  transferencia: 'Transferencia bancaria',
  yape_plin: 'Yape / Plin',
  tarjeta: 'Tarjeta',
  otro: 'Otro',
};

export function resolveEffectivePlans(
  overrides?: Partial<Record<SaasPlan, PlanOverride>>
): Record<SaasPlan, SaasPlanSpec> {
  const result = {} as Record<SaasPlan, SaasPlanSpec>;
  for (const id of SAAS_PLAN_ORDER) {
    const base = SAAS_PLANS[id];
    const ov = overrides?.[id];
    if (!ov) {
      result[id] = base;
      continue;
    }
    const maxConsultants =
      typeof ov.maxConsultants === 'number' && ov.maxConsultants >= 1
        ? Math.round(ov.maxConsultants)
        : base.maxConsultants;
    const maxClients =
      typeof ov.maxClients === 'number' && ov.maxClients >= 1
        ? Math.round(ov.maxClients)
        : base.maxClients;
    const maxHrUsers =
      typeof ov.maxHrUsers === 'number' && ov.maxHrUsers >= 1
        ? Math.round(ov.maxHrUsers)
        : base.maxHrUsers;
    const maxManagers =
      typeof ov.maxManagers === 'number' && ov.maxManagers >= 1
        ? Math.round(ov.maxManagers)
        : base.maxManagers;
    const monthlyFeeUsd =
      typeof ov.monthlyFeeUsd === 'number' && ov.monthlyFeeUsd >= 0
        ? Number(ov.monthlyFeeUsd.toFixed(2))
        : base.monthlyFeeUsd;
    const annualDiscountPct =
      typeof ov.annualDiscountPct === 'number' && ov.annualDiscountPct >= 0 && ov.annualDiscountPct <= 60
        ? Math.round(ov.annualDiscountPct)
        : base.annualDiscountPct;
    const trialDays =
      typeof ov.trialDays === 'number' && ov.trialDays >= 0
        ? Math.round(ov.trialDays)
        : base.trialDays;
    const extraConsultantUsd =
      typeof ov.extraConsultantUsd === 'number' && ov.extraConsultantUsd >= 0
        ? Number(ov.extraConsultantUsd.toFixed(2))
        : base.extraConsultantUsd;
    const estimatedCostPerTenantUsd =
      typeof ov.estimatedCostPerTenantUsd === 'number' && ov.estimatedCostPerTenantUsd >= 0
        ? Number(ov.estimatedCostPerTenantUsd.toFixed(2))
        : base.estimatedCostPerTenantUsd;

    const highlights = [...base.highlights];
    if (id === 'corporativo') {
      highlights[0] = `251 a 500+ consultores ($${monthlyFeeUsd} + $${(extraConsultantUsd ?? CORPORATIVO_EXTRA_SEAT_USD).toFixed(2)}/extra)`;
    } else {
      highlights[0] = `Hasta ${maxConsultants} consultores activos`;
    }
    highlights[1] = isUnlimitedClients(maxClients)
      ? 'Clientes finales ilimitados'
      : `Hasta ${maxClients} ${maxClients === 1 ? 'cliente final' : 'clientes finales'}`;
    highlights[2] = `${maxHrUsers} ${maxHrUsers === 1 ? 'usuario' : 'usuarios'} RR.HH. + ${maxManagers} ${maxManagers === 1 ? 'Gerente' : 'Gerentes'}`;

    result[id] = {
      ...base,
      label: ov.label?.trim() || base.label,
      monthlyFeeUsd,
      annualDiscountPct,
      trialDays,
      maxConsultants,
      maxClients,
      unlimitedClients: isUnlimitedClients(maxClients),
      maxHrUsers,
      maxManagers,
      extraConsultantUsd,
      estimatedCostPerTenantUsd,
      highlights,
    };
  }
  return result;
}

export function calculatePlanMonthlyBaseUsd(
  plan: SaasPlan,
  consultants?: number,
  catalog: Record<SaasPlan, SaasPlanSpec> = SAAS_PLANS
): number {
  const spec = catalog[plan] || SAAS_PLANS[plan];
  if (spec.monthlyFeeUsd === 0) return 0;
  if (plan === 'corporativo') {
    const baseSeats = spec.includedConsultants ?? CORPORATIVO_BASE_SEATS;
    const extraRate = spec.extraConsultantUsd ?? CORPORATIVO_EXTRA_SEAT_USD;
    const seats = Math.max(baseSeats + 1, Math.round(consultants || CORPORATIVO_DEFAULT_SEATS));
    const extras = Math.max(0, seats - baseSeats);
    return Number((spec.monthlyFeeUsd + extras * extraRate).toFixed(2));
  }
  return spec.monthlyFeeUsd;
}

export function planEffectiveMonthlyUsd(
  plan: SaasPlan,
  cycle: BillingCycle,
  consultants?: number,
  catalog: Record<SaasPlan, SaasPlanSpec> = SAAS_PLANS
): number {
  const baseMonthly = calculatePlanMonthlyBaseUsd(plan, consultants, catalog);
  if (baseMonthly === 0) return 0;
  const spec = catalog[plan] || SAAS_PLANS[plan];
  if (cycle === 'anual') {
    return Number((baseMonthly * (1 - spec.annualDiscountPct / 100)).toFixed(2));
  }
  return baseMonthly;
}

export function planPriceUsd(
  plan: SaasPlan,
  cycle: BillingCycle,
  consultants?: number,
  catalog: Record<SaasPlan, SaasPlanSpec> = SAAS_PLANS
): number {
  const effectiveMonthly = planEffectiveMonthlyUsd(plan, cycle, consultants, catalog);
  if (effectiveMonthly === 0) return 0;
  if (cycle === 'anual') {
    return Math.round(effectiveMonthly * 12);
  }
  return effectiveMonthly;
}

export function costPerConsultantUsd(
  plan: SaasPlan,
  cycle: BillingCycle,
  consultants?: number,
  catalog: Record<SaasPlan, SaasPlanSpec> = SAAS_PLANS
): number {
  const spec = catalog[plan] || SAAS_PLANS[plan];
  const seats =
    plan === 'corporativo'
      ? Math.max((spec.includedConsultants ?? CORPORATIVO_BASE_SEATS) + 1, Math.round(consultants || CORPORATIVO_DEFAULT_SEATS))
      : spec.maxConsultants;
  if (seats <= 0) return 0;
  return planEffectiveMonthlyUsd(plan, cycle, seats, catalog) / seats;
}

export function todayIsoDateLocal(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function computeCoverageEndDate(startIso: string, cycle: BillingCycle): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((startIso || '').trim());
  const base = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date();
  const next = new Date(base.getTime());
  if (cycle === 'anual') {
    next.setFullYear(next.getFullYear() + 1);
    next.setDate(next.getDate() - 1);
  } else {
    next.setMonth(next.getMonth() + 1);
    next.setDate(next.getDate() - 1);
  }
  const y = next.getFullYear();
  const m = String(next.getMonth() + 1).padStart(2, '0');
  const day = String(next.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatIsoDateShortEs(isoDate?: string): string {
  if (!isoDate) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatPeriodRangeLabel(startIso?: string, endIso?: string): string {
  const s = formatIsoDateShortEs(startIso);
  const e = formatIsoDateShortEs(endIso);
  if (s && e) return `${s} – ${e}`;
  if (s) return `Desde ${s}`;
  return '';
}

export function normalizeDomain(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^@+/, '')
    .replace(/\/.*$/, '')
    .replace(/\s+/g, '');
}

export function parseDomainsInput(raw: string): string[] {
  const parts = raw
    .split(/[,;\n\s]+/)
    .map(normalizeDomain)
    .filter((d) => d.includes('.') && d.length >= 3 && d.length <= 80);
  return Array.from(new Set(parts)).slice(0, 10);
}

export function extractEmailDomain(email: string): string {
  const clean = email.trim().toLowerCase();
  const idx = clean.lastIndexOf('@');
  if (idx < 0) return '';
  return clean.slice(idx + 1).trim();
}

export function domainMatchesConsultora(emailDomain: string, consultoraDomains: string[]): boolean {
  const clean = normalizeDomain(emailDomain);
  if (!clean) return false;
  return consultoraDomains.some((d) => {
    const norm = normalizeDomain(d);
    if (!norm) return false;
    return clean === norm || clean.endsWith(`.${norm}`);
  });
}

export function checkEmailDomainAdvisory(
  email: string,
  consultoraDomains: string[]
): { mismatch: boolean; domain: string; message: string } {
  const clean = email.trim().toLowerCase();
  if (!clean.includes('@')) return { mismatch: false, domain: '', message: '' };
  const domain = extractEmailDomain(clean);
  if (!domain || !domain.includes('.') || consultoraDomains.length === 0) {
    return { mismatch: false, domain, message: '' };
  }
  if (domainMatchesConsultora(domain, consultoraDomains)) {
    return { mismatch: false, domain, message: '' };
  }
  return {
    mismatch: true,
    domain,
    message: `Aviso: @${domain} no está en los dominios principales (${consultoraDomains.join(', ')}). Puedes registrarlo igual; su acceso quedará habilitado.`,
  };
}

export function formatUsd(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}

export function formatUsdExact(value: number): string {
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatPenFromUsd(valueUsd: number, rate: number): string {
  const pen = valueUsd * (rate > 0 ? rate : DEFAULT_USD_TO_PEN);
  return `S/ ${Math.round(pen).toLocaleString('es-PE')}`;
}

export function formatPenExactFromUsd(valueUsd: number, rate: number): string {
  const pen = valueUsd * (rate > 0 ? rate : DEFAULT_USD_TO_PEN);
  return `S/ ${pen.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function getTrialStatus(tenant: ConsultoraTenant): {
  isFreemium: boolean;
  daysLeft: number | null;
  expired: boolean;
  expiringSoon: boolean;
  label: string;
} {
  if (tenant.plan !== 'freemium') {
    if (tenant.status === 'suspendido') {
      return { isFreemium: false, daysLeft: null, expired: false, expiringSoon: false, label: 'Suspendido' };
    }
    if (tenant.nextBillingDateIso) {
      const diffMs = new Date(tenant.nextBillingDateIso).getTime() - Date.now();
      const days = Math.ceil(diffMs / 86400000);
      if (days < 0) {
        return { isFreemium: false, daysLeft: 0, expired: true, expiringSoon: false, label: 'Renovación vencida' };
      }
      if (days <= 7) {
        return { isFreemium: false, daysLeft: days, expired: false, expiringSoon: true, label: `Renueva en ${days}d` };
      }
      return { isFreemium: false, daysLeft: days, expired: false, expiringSoon: false, label: `Al día (${days}d)` };
    }
    return { isFreemium: false, daysLeft: null, expired: false, expiringSoon: false, label: 'Al día' };
  }

  const endIso = tenant.trialEndsAtIso;
  if (!endIso) {
    return { isFreemium: true, daysLeft: 30, expired: false, expiringSoon: false, label: '30d restantes' };
  }
  const diffMs = new Date(endIso).getTime() - Date.now();
  const daysLeft = Math.ceil(diffMs / 86400000);
  if (daysLeft <= 0) {
    return { isFreemium: true, daysLeft: 0, expired: true, expiringSoon: false, label: 'Prueba vencida' };
  }
  return {
    isFreemium: true,
    daysLeft,
    expired: false,
    expiringSoon: daysLeft <= 7,
    label: `${daysLeft}d de prueba`,
  };
}

export interface CostSimulationResult {
  mrrUsd: number;
  mrrPen: number;
  netRevenueBeforeIgvUsd: number;
  igvIncludedMonthlyUsd: number;
  corporativoUnitMonthlyUsd: number;
  totalTenants: number;
  paidTenants: number;
  totalConsultants: number;
  estDailyReads: number;
  estDailyWrites: number;
  exceedsFreeFirestore: boolean;
  firestoreOverageMonthlyUsd: number;
  infraMonthlyUsd: number;
  teamAndOpsMonthlyUsd: number;
  taxReserveMonthlyUsd: number;
  totalCostMonthlyUsd: number;
  netMarginMonthlyUsd: number;
  netMarginMonthlyPen: number;
  avgPaidTicketUsd: number;
  breakEvenPaidTenants: number;
  freeSubsidyPerPaidTenantUsd: number;
}

export function DEFAULT_SIMULATOR_CONFIG(): CostSimulatorConfig {
  return {
    exchangeRate: DEFAULT_USD_TO_PEN,
    infraPreset: 'render_starter',
    freemiumCount: 4,
    starterCount: 3,
    growthCount: 2,
    enterpriseCount: 1,
    corporativoCount: 0,
    corporativoAvgConsultants: 350,
    devTeamMonthlyUsd: 0,
    qaSupportMonthlyUsd: 0,
    domainToolsMonthlyUsd: 15,
    taxReservePercent: IGV_RATE_PERCENT,
  };
}

export function calculateCostSimulation(config: CostSimulatorConfig): CostSimulationResult {
  const rate = config.exchangeRate > 0 ? config.exchangeRate : DEFAULT_USD_TO_PEN;
  const f = Math.max(0, Math.floor(config.freemiumCount));
  const s = Math.max(0, Math.floor(config.starterCount));
  const g = Math.max(0, Math.floor(config.growthCount));
  const e = Math.max(0, Math.floor(config.enterpriseCount));
  const c = Math.max(0, Math.floor(config.corporativoCount || 0));
  const corpSeats = Math.max(
    CORPORATIVO_BASE_SEATS + 1,
    Math.round(config.corporativoAvgConsultants || 350)
  );
  const corporativoUnitMonthlyUsd = calculatePlanMonthlyBaseUsd('corporativo', corpSeats);

  // Prices shown already INCLUDE IGV (18% in Peru)
  const mrrUsd =
    s * SAAS_PLANS.starter.monthlyFeeUsd +
    g * SAAS_PLANS.growth.monthlyFeeUsd +
    e * SAAS_PLANS.enterprise.monthlyFeeUsd +
    c * corporativoUnitMonthlyUsd;
  const mrrPen = mrrUsd * rate;

  const totalTenants = f + s + g + e + c;
  const paidTenants = s + g + e + c;

  // Conservative active usage estimates (~70-75% seat utilization)
  const totalConsultants = Math.round(f * 11 + s * 22 + g * 72 + e * 175 + c * corpSeats * 0.8);
  const estDailyReads = totalConsultants * 48 + totalTenants * 180;
  const estDailyWrites = totalConsultants * 12 + totalTenants * 30;

  const freeReadsPerDay = 50000;
  const freeWritesPerDay = 20000;
  const exceedsFreeFirestore = estDailyReads > freeReadsPerDay || estDailyWrites > freeWritesPerDay;

  const extraReadsMonthly = Math.max(0, estDailyReads - freeReadsPerDay) * 30;
  const extraWritesMonthly = Math.max(0, estDailyWrites - freeWritesPerDay) * 30;
  const firestoreOverageMonthlyUsd =
    (extraReadsMonthly / 100000) * 0.06 + (extraWritesMonthly / 100000) * 0.18;

  const baseInfra = INFRA_PRESETS[config.infraPreset].baseMonthlyUsd;
  const infraMonthlyUsd = baseInfra + firestoreOverageMonthlyUsd;

  const teamAndOpsMonthlyUsd =
    Math.max(0, config.devTeamMonthlyUsd) +
    Math.max(0, config.qaSupportMonthlyUsd) +
    Math.max(0, config.domainToolsMonthlyUsd);

  // Accurate IGV extraction from IGV-included gross revenue: IGV = gross * r / (1 + r)
  const igvPct = Math.max(0, Math.min(40, config.taxReservePercent)) / 100;
  const netRevenueBeforeIgvUsd = mrrUsd / (1 + igvPct);
  const igvIncludedMonthlyUsd = mrrUsd - netRevenueBeforeIgvUsd;
  const taxReserveMonthlyUsd = igvIncludedMonthlyUsd;

  const totalCostMonthlyUsd = infraMonthlyUsd + teamAndOpsMonthlyUsd + igvIncludedMonthlyUsd;
  const netMarginMonthlyUsd = mrrUsd - totalCostMonthlyUsd;
  const netMarginMonthlyPen = netMarginMonthlyUsd * rate;

  const avgPaidTicketUsd = paidTenants > 0 ? mrrUsd / paidTenants : SAAS_PLANS.starter.monthlyFeeUsd;
  const contributionPerPaidTenant = Math.max(1, avgPaidTicketUsd / (1 + igvPct));
  const breakEvenPaidTenants = Math.ceil(
    (infraMonthlyUsd + teamAndOpsMonthlyUsd) / contributionPerPaidTenant
  );

  const freemiumMonthlyCost = f * SAAS_PLANS.freemium.estimatedCostPerTenantUsd;
  const freeSubsidyPerPaidTenantUsd =
    paidTenants > 0 ? freemiumMonthlyCost / paidTenants : freemiumMonthlyCost;

  return {
    mrrUsd,
    mrrPen,
    netRevenueBeforeIgvUsd,
    igvIncludedMonthlyUsd,
    corporativoUnitMonthlyUsd,
    totalTenants,
    paidTenants,
    totalConsultants,
    estDailyReads,
    estDailyWrites,
    exceedsFreeFirestore,
    firestoreOverageMonthlyUsd,
    infraMonthlyUsd,
    teamAndOpsMonthlyUsd,
    taxReserveMonthlyUsd,
    totalCostMonthlyUsd,
    netMarginMonthlyUsd,
    netMarginMonthlyPen,
    avgPaidTicketUsd,
    breakEvenPaidTenants,
    freeSubsidyPerPaidTenantUsd,
  };
}

export function createDefaultPayments(): TenantPayment[] {
  const now = Date.now();
  return [
    {
      id: 'pay_idm_initial',
      tenantId: 'idm_technology',
      tenantName: 'IDM Technology',
      plan: 'enterprise',
      billingCycle: 'mensual',
      periodLabel: new Date(now).toLocaleDateString('es-PE', { month: 'long', year: 'numeric' }),
      consultantCount: SAAS_PLANS.enterprise.maxConsultants,
      amountUsd: 449,
      exchangeRate: DEFAULT_USD_TO_PEN,
      amountPen: Number((449 * DEFAULT_USD_TO_PEN).toFixed(2)),
      method: 'transferencia',
      operationNumber: 'BCP-00482913',
      paidAtIso: new Date(now - 86400000 * 5).toISOString(),
      notes: 'Pago inicial demo Scale / Enterprise (IGV incluido · Prima AFP y Pacífico Seguros).',
      status: 'verificado',
      verifiedBy: 'Backoffice SaaS',
      verifiedAtIso: new Date(now - 86400000 * 4).toISOString(),
      createdAtIso: new Date(now - 86400000 * 5).toISOString(),
    },
  ];
}
