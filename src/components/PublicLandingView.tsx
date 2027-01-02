import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Moon,
  Sun,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { resolveCrossDeviceTenant, resolveCrossDeviceUser } from '../lib/firestoreService';
import {
  DEFAULT_USD_TO_PEN,
  SAAS_PLANS,
  SAAS_PLAN_ORDER,
  costPerConsultantUsd,
  domainMatchesConsultora,
  formatClientsQuota,
  formatPenFromUsd,
  formatUsd,
  formatUsdExact,
  isUnlimitedClients,
  planEffectiveMonthlyUsd,
  planPriceUsd,
} from '../lib/saasPlans';
import {
  sanitizeSubdomainSlug,
  stripEnvSuffixFromSlug,
  tenantEntryDisplayUrl,
  tenantSubdomainUrl,
} from '../lib/tenantSeed';
import type {
  AccessIndexEntry,
  BillingCycle,
  ConsultoraTenant,
  SaasPlan,
  TenantDirectoryEntry,
  TenantLead,
} from '../types';
import { KaypiLogoMark } from './KaypiLogoMark';

export interface NewLeadInput {
  companyName: string;
  requestedSlug: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  consultantsCount: number;
  clientsCount: number;
  recommendedPlan: SaasPlan;
  notes: string;
}

interface PublicLandingViewProps {
  darkMode: boolean;
  onToggleTheme: () => void;
  tenants: ConsultoraTenant[];
  exchangeRate: number;
  initialRequestedSlug?: string;
  onOpenLogin: (tenantId?: string, initialIdentifier?: string) => void;
  onResolvedRemoteTenant?: (remote: TenantDirectoryEntry) => void;
  onResolvedRemoteUser?: (entry: AccessIndexEntry, typedIdentifier: string) => void;
  onSimulateUnknownSubdomain: (slug: string) => void;
  onSubmitLead: (input: NewLeadInput) => TenantLead;
}

const CONSULTANT_SCALE: readonly number[] = [
  5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
  17, 18, 20, 21, 23, 24, 26, 27, 29, 30,
  35, 40, 45, 50, 60, 70, 80, 85, 95, 100,
  115, 130, 145, 160, 175, 190, 205, 220, 235, 250,
  285, 320, 355, 390, 425, 460, 495, 530, 565, 600,
];

const CLIENT_SLIDER_MIN = 1;
const CLIENT_SLIDER_MAX = 20;

function findNearestConsultantIndex(value: number): number {
  let bestIdx = 0;
  let bestDiff = Math.abs(CONSULTANT_SCALE[0] - value);
  for (let i = 1; i < CONSULTANT_SCALE.length; i++) {
    const diff = Math.abs(CONSULTANT_SCALE[i] - value);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function recommendPlanForUsage(consultants: number, clients: number): SaasPlan {
  if (consultants <= 15 && clients <= 1) return 'freemium';
  if (consultants <= 30 && clients <= 3) return 'starter';
  if (consultants <= 100 && clients <= 10) return 'growth';
  if (consultants <= 250) return 'enterprise';
  return 'corporativo';
}

export const PublicLandingView: React.FC<PublicLandingViewProps> = ({
  darkMode,
  onToggleTheme,
  tenants,
  exchangeRate,
  initialRequestedSlug,
  onOpenLogin,
  onResolvedRemoteTenant,
  onResolvedRemoteUser,
  onSimulateUnknownSubdomain,
  onSubmitLead,
}) => {
  // Single clear workspace entry state
  const [workspaceInput, setWorkspaceInput] = useState('');
  const [workspaceError, setWorkspaceError] = useState('');
  const [resolvingWorkspace, setResolvingWorkspace] = useState(false);
  const [showDevSpaces, setShowDevSpaces] = useState(false);

  // Unified calm pricing estimator + progressive disclosure comparison
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('anual');
  const [simConsultants, setSimConsultants] = useState<number>(30);
  const [simClients, setSimClients] = useState<number>(3);
  const [showAllPlans, setShowAllPlans] = useState<boolean>(false);

  const effectiveRate = exchangeRate > 0 ? exchangeRate : DEFAULT_USD_TO_PEN;

  // Trial request form state
  const [companyName, setCompanyName] = useState('');
  const [slugInput, setSlugInput] = useState(initialRequestedSlug || '');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [leadPlan, setLeadPlan] = useState<SaasPlan>('freemium');
  const [leadNotes, setLeadNotes] = useState('');
  const [submittedLead, setSubmittedLead] = useState<TenantLead | null>(null);
  const [formError, setFormError] = useState('');

  const activeTenants = useMemo(
    () => tenants.filter((t) => t.status !== 'suspendido'),
    [tenants]
  );

  const recommendedPlanId = useMemo(
    () => recommendPlanForUsage(simConsultants, simClients),
    [simConsultants, simClients]
  );
  const recommendedPlan = SAAS_PLANS[recommendedPlanId];

  const simMonthlyUsd = useMemo(
    () => planEffectiveMonthlyUsd(recommendedPlanId, billingCycle, simConsultants),
    [recommendedPlanId, billingCycle, simConsultants]
  );
  const simBilledUsd = useMemo(
    () => planPriceUsd(recommendedPlanId, billingCycle, simConsultants),
    [recommendedPlanId, billingCycle, simConsultants]
  );
  const simAnnualSavingsUsd = useMemo(() => {
    const monthlyBase = planEffectiveMonthlyUsd(recommendedPlanId, 'mensual', simConsultants);
    const annualEffective = planEffectiveMonthlyUsd(recommendedPlanId, 'anual', simConsultants);
    return Math.max(0, (monthlyBase - annualEffective) * 12);
  }, [recommendedPlanId, simConsultants]);

  const simCostPerUserUsd = useMemo(
    () => costPerConsultantUsd(recommendedPlanId, billingCycle, simConsultants),
    [recommendedPlanId, billingCycle, simConsultants]
  );

  const consultantSliderIndex = useMemo(
    () => findNearestConsultantIndex(simConsultants),
    [simConsultants]
  );

  const cleanLeadSlug = sanitizeSubdomainSlug(slugInput || companyName);
  const slugTaken = useMemo(() => {
    if (!cleanLeadSlug) return false;
    return tenants.some((t) => t.slug === cleanLeadSlug);
  }, [tenants, cleanLeadSlug]);

  const handleWorkspaceLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setWorkspaceError('');
    const raw = workspaceInput.trim();
    if (!raw) {
      setWorkspaceError('Ingresa tu correo corporativo, DNI o el nombre de tu empresa.');
      return;
    }

    const lower = raw.toLowerCase();
    const looksLikeEmailOrDni = lower.includes('@') || /^\d{6,12}$/.test(lower);

    // 1. Cross-device user lookup (email or DNI)
    if (looksLikeEmailOrDni) {
      if (lower.includes('@')) {
        const directManagerOrHr = tenants.find(
          (t) =>
            t.managerEmail.toLowerCase() === lower ||
            (t.hrEmail && t.hrEmail.toLowerCase() === lower) ||
            (t.staffAccounts || []).some((s) => s.email.toLowerCase() === lower)
        );
        if (directManagerOrHr) {
          if (directManagerOrHr.status === 'suspendido') {
            setWorkspaceError(`El espacio de ${directManagerOrHr.name} se encuentra suspendido.`);
            return;
          }
          onOpenLogin(directManagerOrHr.id, raw);
          return;
        }
      }

      setResolvingWorkspace(true);
      try {
        const remoteLookup = await resolveCrossDeviceUser(raw);
        if (remoteLookup.rateLimited) {
          setWorkspaceError('Demasiados intentos en pocos segundos. Espera un momento e intenta de nuevo.');
          return;
        }
        if (remoteLookup.entry) {
          if (onResolvedRemoteUser) {
            onResolvedRemoteUser(remoteLookup.entry, raw);
            return;
          }
          onOpenLogin(remoteLookup.entry.tenantId, raw);
          return;
        }
      } finally {
        setResolvingWorkspace(false);
      }

      // Domain fallback for emails
      if (lower.includes('@')) {
        const emailDomain = lower.split('@')[1] || '';
        const domainMatch = tenants.find((t) =>
          domainMatchesConsultora(emailDomain, t.domains || [])
        );
        if (domainMatch) {
          onOpenLogin(domainMatch.id, raw);
          return;
        }
      }

      setWorkspaceError(
        'No encontramos ese correo o DNI registrado todavía. Si ya eres parte de un equipo, solicita a RR.HH. que te habilite.'
      );
      return;
    }

    // 2. Subdomain / company name lookup
    const firstSegment = lower
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .split('.')[0];
    const clean = sanitizeSubdomainSlug(firstSegment);
    const cleanWithoutEnvSuffix = stripEnvSuffixFromSlug(clean);

    const found = tenants.find(
      (t) =>
        t.slug === clean ||
        t.slug === cleanWithoutEnvSuffix ||
        `${t.slug}${APP_CONFIG.subdomainSuffix}` === clean ||
        t.name.toLowerCase().includes(lower)
    );
    if (found) {
      if (found.status === 'suspendido') {
        setWorkspaceError(`El portal ${found.name} está suspendido temporalmente.`);
        return;
      }
      onOpenLogin(found.id);
      return;
    }

    setResolvingWorkspace(true);
    try {
      const remoteTenant = await resolveCrossDeviceTenant(cleanWithoutEnvSuffix || clean);
      if (remoteTenant) {
        if (remoteTenant.status === 'suspendido') {
          setWorkspaceError(`El portal ${remoteTenant.name} está suspendido temporalmente.`);
          return;
        }
        if (onResolvedRemoteTenant) {
          onResolvedRemoteTenant(remoteTenant);
          return;
        }
        onOpenLogin(remoteTenant.tenantId);
        return;
      }
    } finally {
      setResolvingWorkspace(false);
    }

    onSimulateUnknownSubdomain(cleanWithoutEnvSuffix || clean || raw);
  };

  const handleLeadSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!companyName.trim() || !contactName.trim() || !contactEmail.trim()) {
      setFormError('Completa el nombre de tu empresa, tu nombre y tu correo corporativo.');
      return;
    }
    if (!cleanLeadSlug || cleanLeadSlug.length < 2) {
      setFormError('Elige un nombre corto para tu portal (mínimo 2 letras).');
      return;
    }
    if (slugTaken) {
      setFormError(`"${cleanLeadSlug}" ya está en uso. Prueba con otra variación.`);
      return;
    }

    const created = onSubmitLead({
      companyName: companyName.trim(),
      requestedSlug: cleanLeadSlug,
      contactName: contactName.trim(),
      contactEmail: contactEmail.trim().toLowerCase(),
      contactPhone: contactPhone.trim(),
      consultantsCount: simConsultants,
      clientsCount: simClients,
      recommendedPlan: leadPlan,
      notes: leadNotes.trim(),
    });
    setSubmittedLead(created);
  };

  const scrollToTrialWithPlan = (plan: SaasPlan) => {
    setLeadPlan(plan);
    setSubmittedLead(null);
    document.getElementById('solicitar')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#1D2125] text-[#172B4D] dark:text-[#B6C2CF] flex flex-col">
      {/* Calm 3-zone header: Brand | 3 links | Theme + Single Primary Action */}
      <header className="sticky top-0 z-30 border-b border-[#E4E6EB] dark:border-[#2C333A] bg-[#F7F8FA]/95 dark:bg-[#1D2125]/95 backdrop-blur">
        <div className="mx-auto max-w-5xl px-5 sm:px-6 h-16 flex items-center justify-between gap-6">
          <a href="#" className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <KaypiLogoMark size="md" />
            <span className="text-lg font-bold tracking-tight text-[#172B4D] dark:text-[#E2E8F0]">
              {APP_CONFIG.appName}
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
            <a
              href="#como-funciona"
              className="hover:text-[#172B4D] dark:hover:text-[#E2E8F0] transition whitespace-nowrap"
            >
              Cómo funciona
            </a>
            <a
              href="#planes"
              className="hover:text-[#172B4D] dark:hover:text-[#E2E8F0] transition whitespace-nowrap"
            >
              Planes
            </a>
            <a
              href="#solicitar"
              className="hover:text-[#172B4D] dark:hover:text-[#E2E8F0] transition whitespace-nowrap"
            >
              Probar gratis
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              className="h-9 w-9 flex items-center justify-center rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0] transition"
              aria-label="Cambiar tema claro u oscuro"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => onOpenLogin()}
              className="rounded-lg bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-sm font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition whitespace-nowrap shrink-0"
            >
              Ingresar
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* HERO: Single focal message on left + Single calm workspace entry card on right */}
        <section className="mx-auto max-w-5xl px-5 sm:px-6 pt-14 pb-20 sm:pt-20 sm:pb-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
            <div className="lg:col-span-6 space-y-6">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0052CC] dark:text-[#579DFF]">
                {APP_CONFIG.appName} · Gestión humana y asistencia
              </p>

              <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-[1.08] text-[#172B4D] dark:text-[#F1F5F9] text-balance">
                Tu equipo, siempre presente.
              </h1>

              <p className="text-base sm:text-lg leading-relaxed text-[#5E6C84] dark:text-[#9FADBC] max-w-lg">
                Asistencia diaria sin fricción, aprobaciones claras y reportes listos para tu consultora. Sin planillas sueltas y respetando la privacidad de cada persona.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="#solicitar"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0052CC] dark:bg-[#579DFF] px-5 py-3 text-sm font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition whitespace-nowrap"
                >
                  Probar 30 días gratis
                  <ArrowRight className="h-4 w-4" />
                </a>
                <a
                  href="#planes"
                  className="inline-flex items-center rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-5 py-3 text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition whitespace-nowrap"
                >
                  Calcular precio
                </a>
              </div>

              <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] pt-1">
                Hasta 15 personas gratis por 30 días · Sin tarjeta · Cumplimiento Ley N° 29733
              </p>
            </div>

            {/* Right: Focused Entry Card (Hick's Law — 1 input, 1 primary CTA) */}
            <div className="lg:col-span-6">
              <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-6 sm:p-8 shadow-[0_8px_30px_rgba(23,43,77,0.04)] dark:shadow-none space-y-5">
                <div className="space-y-1.5">
                  <h2 className="text-lg font-semibold tracking-tight text-[#172B4D] dark:text-[#F1F5F9]">
                    ¿Ya tienes cuenta en {APP_CONFIG.appName}?
                  </h2>
                  <p className="text-sm text-[#5E6C84] dark:text-[#9FADBC] leading-relaxed">
                    Escribe tu correo corporativo, tu DNI o el nombre de tu empresa y te llevamos directo a tu espacio.
                  </p>
                </div>

                <form onSubmit={handleWorkspaceLookup} className="space-y-4">
                  <div>
                    <label
                      htmlFor="kaypi-workspace-entry"
                      className="block text-xs font-medium text-[#5E6C84] dark:text-[#9FADBC] mb-1.5"
                    >
                      Correo, DNI o empresa
                    </label>
                    <input
                      id="kaypi-workspace-entry"
                      type="text"
                      value={workspaceInput}
                      onChange={(e) => {
                        setWorkspaceInput(e.target.value);
                        setWorkspaceError('');
                      }}
                      placeholder="Ej: nombre@tuempresa.pe o tu DNI"
                      className="w-full rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-4 py-3 text-sm text-[#172B4D] dark:text-[#E2E8F0] placeholder:text-[#8993A4] dark:placeholder:text-[#6B778C] focus:bg-[#FFFFFF] dark:focus:bg-[#1D2125] focus:border-[#0052CC] dark:focus:border-[#579DFF] focus:outline-none transition min-h-[48px]"
                    />
                  </div>

                  {workspaceError && (
                    <p className="text-xs text-[#DE350B] dark:text-[#F87168] leading-relaxed">
                      {workspaceError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={resolvingWorkspace}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0052CC] dark:bg-[#579DFF] px-5 py-3 text-sm font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[48px] disabled:opacity-60"
                  >
                    {resolvingWorkspace ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Buscando tu espacio…
                      </>
                    ) : (
                      <>
                        Entrar a mi espacio
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </form>

                <div className="pt-3 border-t border-[#EBECF0] dark:border-[#2C333A] flex items-center justify-between gap-3 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                  <span>¿Administras la plataforma?</span>
                  <button
                    type="button"
                    onClick={() => onOpenLogin()}
                    className="font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline whitespace-nowrap"
                  >
                    Ir al acceso general
                  </button>
                </div>
              </div>

              {/* Progressive disclosure for DEV/QA quick spaces — completely hidden by default */}
              {!APP_CONFIG.isProduction && activeTenants.length > 0 && (
                <div className="mt-4 px-1">
                  <button
                    type="button"
                    onClick={() => setShowDevSpaces((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-xs text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0] transition"
                  >
                    {showDevSpaces ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                    {showDevSpaces
                      ? 'Ocultar espacios de prueba'
                      : `Ver espacios de prueba (${APP_CONFIG.envLabel})`}
                  </button>

                  {showDevSpaces && (
                    <div className="mt-2.5 rounded-xl border border-[#E4E6EB] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] divide-y divide-[#EBECF0] dark:divide-[#2C333A]">
                      {activeTenants.map((tenant) => (
                        <button
                          key={tenant.id}
                          type="button"
                          onClick={() => onOpenLogin(tenant.id)}
                          className="w-full px-4 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-[#F7F8FA] dark:hover:bg-[#2C333A] transition first:rounded-t-xl last:rounded-b-xl"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0] truncate">
                              {tenant.name}
                            </p>
                            <p className="font-mono text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                              {tenantEntryDisplayUrl(tenant.slug)}
                            </p>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 text-[#5E6C84] dark:text-[#8C9BAB] shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* SECTION 2: 3 Calm Editorial Pillars (Zero technical jargon, generous breathing room) */}
        <section
          id="como-funciona"
          className="border-t border-[#E4E6EB] dark:border-[#2C333A] bg-[#FFFFFF] dark:bg-[#22272B]"
        >
          <div className="mx-auto max-w-5xl px-5 sm:px-6 py-20 sm:py-24">
            <div className="max-w-xl">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0052CC] dark:text-[#579DFF]">
                Cómo funciona
              </p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-[#172B4D] dark:text-[#F1F5F9] text-balance">
                Menos fricción para tu equipo, más orden para tu operación.
              </h2>
            </div>

            <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-10">
              <div className="space-y-3">
                <span className="font-mono text-xs font-semibold text-[#0052CC] dark:text-[#579DFF]">
                  01.
                </span>
                <h3 className="text-base font-semibold text-[#172B4D] dark:text-[#F1F5F9]">
                  Un espacio propio por empresa
                </h3>
                <p className="text-sm leading-relaxed text-[#5E6C84] dark:text-[#9FADBC]">
                  Cada consultora trabaja en su portal privado con sus sedes, clientes, horarios y responsables totalmente independientes.
                </p>
              </div>

              <div className="space-y-3">
                <span className="font-mono text-xs font-semibold text-[#0052CC] dark:text-[#579DFF]">
                  02.
                </span>
                <h3 className="text-base font-semibold text-[#172B4D] dark:text-[#F1F5F9]">
                  Marcación rápida y respetuosa
                </h3>
                <p className="text-sm leading-relaxed text-[#5E6C84] dark:text-[#9FADBC]">
                  Cada persona marca entrada y salida en segundos desde su celular o laptop, con desbloqueo del dispositivo y sin seguimiento GPS invasivo.
                </p>
              </div>

              <div className="space-y-3">
                <span className="font-mono text-xs font-semibold text-[#0052CC] dark:text-[#579DFF]">
                  03.
                </span>
                <h3 className="text-base font-semibold text-[#172B4D] dark:text-[#F1F5F9]">
                  Reportes listos sin planillas
                </h3>
                <p className="text-sm leading-relaxed text-[#5E6C84] dark:text-[#9FADBC]">
                  Los líderes aprueban solicitudes en un clic y Recursos Humanos exporta el consolidado mensual en Excel listo para facturar.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3: Unified Pricing — Calm interactive estimator + expandable full comparison */}
        <section id="planes" className="border-t border-[#E4E6EB] dark:border-[#2C333A]">
          <div className="mx-auto max-w-5xl px-5 sm:px-6 py-20 sm:py-24 space-y-10">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
              <div className="max-w-lg space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0052CC] dark:text-[#579DFF]">
                  Planes transparentes
                </p>
                <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#172B4D] dark:text-[#F1F5F9]">
                  Paga solo por el tamaño de tu equipo.
                </h2>
                <p className="text-sm text-[#5E6C84] dark:text-[#9FADBC]">
                  Todos los precios incluyen IGV. Comienza gratis por 30 días y escala cuando lo necesites.
                </p>
              </div>

              <div className="inline-flex rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] p-1 self-start sm:self-auto shrink-0">
                <button
                  type="button"
                  onClick={() => setBillingCycle('mensual')}
                  className={`rounded-lg px-4 py-2 text-xs font-medium transition whitespace-nowrap ${
                    billingCycle === 'mensual'
                      ? 'bg-[#0052CC] dark:bg-[#579DFF] text-white dark:text-[#1D2125]'
                      : 'text-[#5E6C84] dark:text-[#9FADBC]'
                  }`}
                >
                  Mensual
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('anual')}
                  className={`rounded-lg px-4 py-2 text-xs font-medium transition whitespace-nowrap ${
                    billingCycle === 'anual'
                      ? 'bg-[#0052CC] dark:bg-[#579DFF] text-white dark:text-[#1D2125]'
                      : 'text-[#5E6C84] dark:text-[#9FADBC]'
                  }`}
                >
                  Anual · -20%
                </button>
              </div>
            </div>

            {/* Single Focused Estimator Card */}
            <div className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
              <div className="lg:col-span-7 space-y-7">
                <div className="space-y-3">
                  <div className="flex items-baseline justify-between gap-4">
                    <label
                      htmlFor="kaypi-sim-consultants"
                      className="text-sm font-medium text-[#172B4D] dark:text-[#E2E8F0]"
                    >
                      Personas en tu equipo
                    </label>
                    <span className="font-mono text-2xl font-bold tabular-nums text-[#0052CC] dark:text-[#579DFF]">
                      {simConsultants}
                    </span>
                  </div>
                  <input
                    id="kaypi-sim-consultants"
                    type="range"
                    min={0}
                    max={CONSULTANT_SCALE.length - 1}
                    step={1}
                    value={consultantSliderIndex}
                    onChange={(e) => {
                      const idx = Number(e.target.value);
                      const next = CONSULTANT_SCALE[idx] ?? 5;
                      setSimConsultants(next);
                      setLeadPlan(recommendPlanForUsage(next, simClients));
                    }}
                    className="w-full accent-[#0052CC] dark:accent-[#579DFF] cursor-pointer"
                  />
                  <div className="flex justify-between text-[11px] font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                    <span>5</span>
                    <span>30</span>
                    <span>100</span>
                    <span>250</span>
                    <span>600</span>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-baseline justify-between gap-4">
                    <label
                      htmlFor="kaypi-sim-clients"
                      className="text-sm font-medium text-[#172B4D] dark:text-[#E2E8F0]"
                    >
                      Clientes donde asignan personal
                    </label>
                    <span className="font-mono text-2xl font-bold tabular-nums text-[#0052CC] dark:text-[#579DFF]">
                      {simClients >= CLIENT_SLIDER_MAX ? '20+' : simClients}
                    </span>
                  </div>
                  <input
                    id="kaypi-sim-clients"
                    type="range"
                    min={CLIENT_SLIDER_MIN}
                    max={CLIENT_SLIDER_MAX}
                    step={1}
                    value={Math.min(CLIENT_SLIDER_MAX, simClients)}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setSimClients(next);
                      setLeadPlan(recommendPlanForUsage(simConsultants, next));
                    }}
                    className="w-full accent-[#0052CC] dark:accent-[#579DFF] cursor-pointer"
                  />
                  <div className="flex justify-between text-[11px] font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                    <span>1 cliente</span>
                    <span>10 clientes</span>
                    <span>Ilimitados</span>
                  </div>
                </div>

                <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                  Administradores y RR.HH. no consumen cupo de colaboradores. Referencia TC S/ {effectiveRate.toFixed(2)}.
                </p>
              </div>

              <div className="lg:col-span-5 rounded-xl bg-[#F7F8FA] dark:bg-[#1D2125] border border-[#E4E6EB] dark:border-[#38414A] p-6 space-y-5">
                <div>
                  <p className="text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                    Plan recomendado
                  </p>
                  <h3 className="mt-1 text-xl font-bold text-[#172B4D] dark:text-[#F1F5F9]">
                    {recommendedPlan.label}
                  </h3>
                </div>

                <div className="space-y-1">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-4xl font-bold tabular-nums text-[#172B4D] dark:text-[#F1F5F9]">
                      {formatUsd(simMonthlyUsd)}
                    </span>
                    <span className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">/ mes</span>
                  </div>
                  <p className="font-mono text-xs tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                    {recommendedPlanId === 'freemium'
                      ? 'Gratis durante 30 días'
                      : `Aprox. ${formatPenFromUsd(simMonthlyUsd, effectiveRate)} / mes · ${formatUsdExact(simCostPerUserUsd)} por persona`}
                  </p>
                  {billingCycle === 'anual' && simAnnualSavingsUsd > 0 && (
                    <p className="text-xs font-medium text-[#00875A] dark:text-[#4BCE97] pt-1">
                      Ahorras {formatUsd(simAnnualSavingsUsd)} al año (total {formatUsd(simBilledUsd)}/año)
                    </p>
                  )}
                </div>

                <ul className="space-y-2 text-xs text-[#172B4D] dark:text-[#B6C2CF] pt-1">
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#00875A] dark:text-[#4BCE97] shrink-0" />
                    <span>
                      {recommendedPlanId === 'corporativo'
                        ? `Hasta ${Math.max(500, simConsultants)} colaboradores`
                        : `Hasta ${recommendedPlan.maxConsultants} colaboradores`}
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#00875A] dark:text-[#4BCE97] shrink-0" />
                    <span>{formatClientsQuota(recommendedPlan.maxClients)}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#00875A] dark:text-[#4BCE97] shrink-0" />
                    <span>
                      {recommendedPlan.maxHrUsers} RR.HH. · {recommendedPlan.maxManagers}{' '}
                      {recommendedPlan.maxManagers === 1 ? 'Gerente' : 'Gerentes'}
                    </span>
                  </li>
                </ul>

                <button
                  type="button"
                  onClick={() => scrollToTrialWithPlan(recommendedPlanId)}
                  className="w-full rounded-xl bg-[#0052CC] dark:bg-[#579DFF] py-3 text-sm font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition"
                >
                  Comenzar con {recommendedPlan.label.split(' ')[0]}
                </button>
              </div>
            </div>

            {/* Progressive Disclosure: All 5 plans comparison only when user asks */}
            <div className="space-y-5">
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setShowAllPlans((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline"
                >
                  {showAllPlans ? 'Ocultar todos los planes' : 'Comparar los 5 planes disponibles'}
                  {showAllPlans ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>
              </div>

              {showAllPlans && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                  {SAAS_PLAN_ORDER.map((planId) => {
                    const p = SAAS_PLANS[planId];
                    const isRecommended = planId === recommendedPlanId;
                    const monthly = planEffectiveMonthlyUsd(planId, billingCycle, p.maxConsultants);
                    const isCorp = planId === 'corporativo';

                    return (
                      <div
                        key={planId}
                        className={`rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border p-5 flex flex-col justify-between gap-5 ${
                          isRecommended
                            ? 'border-[#0052CC] dark:border-[#579DFF]'
                            : 'border-[#E4E6EB] dark:border-[#38414A]'
                        }`}
                      >
                        <div className="space-y-3">
                          <h3 className="text-sm font-semibold text-[#172B4D] dark:text-[#F1F5F9]">
                            {p.label.split(' ')[0]}
                          </h3>
                          <div>
                            <div className="flex items-baseline gap-1">
                              <span className="font-mono text-2xl font-bold tabular-nums text-[#172B4D] dark:text-[#F1F5F9]">
                                {formatUsd(monthly)}
                              </span>
                              <span className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                                /mes
                              </span>
                            </div>
                            <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                              {planId === 'freemium'
                                ? '30 días gratis'
                                : isCorp
                                  ? '+$1.50 / extra'
                                  : `~${formatPenFromUsd(monthly, effectiveRate)}`}
                            </p>
                          </div>

                          <ul className="space-y-1.5 text-xs text-[#5E6C84] dark:text-[#9FADBC]">
                            <li>{isCorp ? '251 a 500+ personas' : `Hasta ${p.maxConsultants} personas`}</li>
                            <li>
                              {isUnlimitedClients(p.maxClients)
                                ? 'Clientes ilimitados'
                                : `${p.maxClients} ${p.maxClients === 1 ? 'cliente' : 'clientes'}`}
                            </li>
                            <li>
                              {p.maxHrUsers} RR.HH. · {p.maxManagers}{' '}
                              {p.maxManagers === 1 ? 'Ger.' : 'Gerentes'}
                            </li>
                          </ul>
                        </div>

                        <button
                          type="button"
                          onClick={() => scrollToTrialWithPlan(planId)}
                          className={`w-full rounded-lg py-2 text-xs font-medium transition ${
                            isRecommended
                              ? 'bg-[#0052CC] dark:bg-[#579DFF] text-white dark:text-[#1D2125]'
                              : 'border border-[#DFE1E6] dark:border-[#38414A] text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#F7F8FA] dark:hover:bg-[#2C333A]'
                          }`}
                        >
                          Elegir
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* SECTION 4: Calm Trial Request Form */}
        <section
          id="solicitar"
          className="border-t border-[#E4E6EB] dark:border-[#2C333A] bg-[#FFFFFF] dark:bg-[#22272B]"
        >
          <div className="mx-auto max-w-3xl px-5 sm:px-6 py-20 sm:py-24">
            <div className="text-center max-w-lg mx-auto space-y-2 mb-10">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0052CC] dark:text-[#579DFF]">
                Comienza hoy
              </p>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#172B4D] dark:text-[#F1F5F9]">
                Solicita tu espacio de prueba por 30 días.
              </h2>
              <p className="text-sm text-[#5E6C84] dark:text-[#9FADBC]">
                Activamos el portal de tu consultora y te enviamos tus credenciales de acceso.
              </p>
            </div>

            <div className="rounded-2xl bg-[#F7F8FA] dark:bg-[#1D2125] border border-[#E4E6EB] dark:border-[#38414A] p-6 sm:p-8">
              {submittedLead ? (
                <div className="text-center space-y-4 py-6 max-w-md mx-auto">
                  <CheckCircle2 className="h-9 w-9 text-[#00875A] dark:text-[#4BCE97] mx-auto" />
                  <h3 className="text-lg font-semibold text-[#172B4D] dark:text-[#F1F5F9]">
                    Solicitud recibida para {submittedLead.companyName}
                  </h3>
                  <p className="text-sm text-[#5E6C84] dark:text-[#9FADBC] leading-relaxed">
                    Reservamos{' '}
                    <span className="font-mono text-[#0052CC] dark:text-[#579DFF]">
                      {tenantSubdomainUrl(submittedLead.requestedSlug)}
                    </span>{' '}
                    en el plan {SAAS_PLANS[submittedLead.recommendedPlan].label}. Pronto te contactaremos a{' '}
                    <span className="font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                      {submittedLead.contactEmail}
                    </span>
                    .
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setSubmittedLead(null)}
                      className="rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-4 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]"
                    >
                      Enviar otra solicitud
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenLogin()}
                      className="rounded-lg bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-xs font-semibold text-white dark:text-[#1D2125]"
                    >
                      Ir a iniciar sesión
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleLeadSubmit} className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1.5">
                        Nombre de tu empresa *
                      </label>
                      <input
                        type="text"
                        required
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="Ej: Andina Consulting"
                        className="w-full rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3.5 py-2.5 text-sm text-[#172B4D] dark:text-[#E2E8F0] min-h-[44px]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1.5">
                        Dirección deseada *
                      </label>
                      <input
                        type="text"
                        value={slugInput}
                        onChange={(e) => setSlugInput(e.target.value)}
                        placeholder="ej: andina"
                        className="w-full rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3.5 py-2.5 text-sm font-mono text-[#172B4D] dark:text-[#E2E8F0] min-h-[44px]"
                      />
                      {cleanLeadSlug && (
                        <p
                          className={`mt-1 text-[11px] font-mono ${
                            slugTaken
                              ? 'text-[#DE350B] dark:text-[#F87168]'
                              : 'text-[#00875A] dark:text-[#4BCE97]'
                          }`}
                        >
                          {cleanLeadSlug}.{APP_CONFIG.saasBaseDomain} ·{' '}
                          {slugTaken ? 'No disponible' : 'Disponible'}
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1.5">
                        Tu nombre *
                      </label>
                      <input
                        type="text"
                        required
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="Nombre y apellido"
                        className="w-full rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3.5 py-2.5 text-sm text-[#172B4D] dark:text-[#E2E8F0] min-h-[44px]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1.5">
                        Correo corporativo *
                      </label>
                      <input
                        type="email"
                        required
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="nombre@tuempresa.pe"
                        className="w-full rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3.5 py-2.5 text-sm text-[#172B4D] dark:text-[#E2E8F0] min-h-[44px]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1.5">
                        WhatsApp o teléfono
                      </label>
                      <input
                        type="text"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        placeholder="999 888 777"
                        className="w-full rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3.5 py-2.5 text-sm font-mono text-[#172B4D] dark:text-[#E2E8F0] min-h-[44px]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1.5">
                        Plan de interés
                      </label>
                      <select
                        value={leadPlan}
                        onChange={(e) => setLeadPlan(e.target.value as SaasPlan)}
                        className="w-full rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3.5 py-2.5 text-sm text-[#172B4D] dark:text-[#E2E8F0] min-h-[44px]"
                      >
                        {SAAS_PLAN_ORDER.map((id) => (
                          <option key={id} value={id}>
                            {SAAS_PLANS[id].label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1.5">
                      Notas adicionales (opcional)
                    </label>
                    <input
                      type="text"
                      value={leadNotes}
                      onChange={(e) => setLeadNotes(e.target.value)}
                      placeholder="Ej: Queremos empezar con 15 personas en Lima"
                      className="w-full rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3.5 py-2.5 text-sm text-[#172B4D] dark:text-[#E2E8F0] min-h-[44px]"
                    />
                  </div>

                  {formError && (
                    <p className="text-xs text-[#DE350B] dark:text-[#F87168]">{formError}</p>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
                    <span className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                      Referencia: {simConsultants} personas · {simClients}{' '}
                      {simClients === 1 ? 'cliente' : 'clientes'}
                    </span>
                    <button
                      type="submit"
                      className="rounded-xl bg-[#0052CC] dark:bg-[#579DFF] px-6 py-3 text-sm font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition whitespace-nowrap"
                    >
                      Solicitar prueba gratuita
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E4E6EB] dark:border-[#2C333A] bg-[#F7F8FA] dark:bg-[#1D2125]">
        <div className="mx-auto max-w-5xl px-5 sm:px-6 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
          <span>
            {APP_CONFIG.appName} — Tu equipo, siempre presente · Ley N° 29733 (Perú)
          </span>
          <div className="flex items-center gap-5">
            <a href="#como-funciona" className="hover:text-[#172B4D] dark:hover:text-[#E2E8F0] transition">
              Cómo funciona
            </a>
            <a href="#planes" className="hover:text-[#172B4D] dark:hover:text-[#E2E8F0] transition">
              Planes
            </a>
            <button
              type="button"
              onClick={() => onOpenLogin()}
              className="font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:underline"
            >
              Ingresar
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
