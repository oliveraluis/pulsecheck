import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Globe,
  Moon,
  Sun,
} from 'lucide-react';
import { APP_CONFIG, slugifyKey } from '../config/appConfig';
import {
  DEFAULT_USD_TO_PEN,
  SAAS_PLANS,
  SAAS_PLAN_ORDER,
  costPerConsultantUsd,
  formatClientsQuota,
  formatPenExactFromUsd,
  formatPenFromUsd,
  formatUsd,
  formatUsdExact,
  isUnlimitedClients,
  planEffectiveMonthlyUsd,
  planPriceUsd,
} from '../lib/saasPlans';
import { tenantSubdomainUrl } from '../lib/tenantSeed';
import type { BillingCycle, ConsultoraTenant, SaasPlan, TenantLead } from '../types';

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
  onOpenLogin: (tenantId?: string) => void;
  onSimulateUnknownSubdomain: (slug: string) => void;
  onSubmitLead: (input: NewLeadInput) => TenantLead;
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
  onSimulateUnknownSubdomain,
  onSubmitLead,
}) => {
  const rate = exchangeRate > 0 ? exchangeRate : DEFAULT_USD_TO_PEN;

  // Interactive simulator state for prospective consultoras
  const [simConsultants, setSimConsultants] = useState<number>(45);
  const [simClients, setSimClients] = useState<number>(4);
  const [simCycle, setSimCycle] = useState<BillingCycle>('mensual');
  const [simRate, setSimRate] = useState<number>(rate);

  const recommendedPlan = useMemo(
    () => recommendPlanForUsage(simConsultants, simClients),
    [simConsultants, simClients]
  );
  const recSpec = SAAS_PLANS[recommendedPlan];
  const recMonthlyUsd = planEffectiveMonthlyUsd(
    recommendedPlan,
    simCycle,
    recommendedPlan === 'corporativo' ? simConsultants : undefined
  );
  const recTotalUsd = planPriceUsd(
    recommendedPlan,
    simCycle,
    recommendedPlan === 'corporativo' ? simConsultants : undefined
  );
  const recUnitUsd = costPerConsultantUsd(
    recommendedPlan,
    simCycle,
    recommendedPlan === 'corporativo' ? simConsultants : undefined
  );

  // Lead form state
  const [companyName, setCompanyName] = useState('');
  const [slugInput, setSlugInput] = useState(initialRequestedSlug || '');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [leadPlan, setLeadPlan] = useState<SaasPlan>('freemium');
  const [leadNotes, setLeadNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [submittedLead, setSubmittedLead] = useState<TenantLead | null>(null);

  const cleanLeadSlug = useMemo(
    () => slugifyKey(slugInput || companyName).replace(/_/g, '-').slice(0, 28),
    [slugInput, companyName]
  );

  const slugTaken = useMemo(
    () => Boolean(cleanLeadSlug && tenants.some((t) => t.slug === cleanLeadSlug)),
    [cleanLeadSlug, tenants]
  );

  const handleApplySimulatorToForm = () => {
    setLeadPlan(recommendedPlan);
    setSubmittedLead(null);
    const el = document.getElementById('solicitar');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleLeadSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (companyName.trim().length < 2) {
      setFormError('Ingresa el nombre de tu consultora.');
      return;
    }
    if (!cleanLeadSlug) {
      setFormError('Define el subdominio que deseas usar.');
      return;
    }
    if (slugTaken) {
      setFormError(`El subdominio ${cleanLeadSlug}.${APP_CONFIG.saasBaseDomain} ya está en uso.`);
      return;
    }
    if (contactName.trim().length < 2) {
      setFormError('Ingresa el nombre del contacto principal.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim())) {
      setFormError('Ingresa un correo corporativo válido.');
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
    setCompanyName('');
    setSlugInput('');
    setContactName('');
    setContactEmail('');
    setContactPhone('');
    setLeadNotes('');
  };

  return (
    <div className="min-h-screen bg-[#F4F5F7] dark:bg-[#1D2125] text-[#172B4D] dark:text-[#B6C2CF] flex flex-col">
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF]/95 dark:bg-[#22272B]/95 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-5 h-16 flex items-center justify-between gap-8">
          <a
            href="#inicio"
            className="text-lg font-bold tracking-tight text-[#172B4D] dark:text-[#B6C2CF] whitespace-nowrap shrink-0"
          >
            {APP_CONFIG.appName}
          </a>

          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#5E6C84] dark:text-[#8C9BAB]"
          >
            <a
              href="#plataforma"
              className="hover:text-[#172B4D] dark:hover:text-[#B6C2CF] hover:underline underline-offset-4 transition whitespace-nowrap shrink-0"
            >
              Plataforma
            </a>
            <a
              href="#simulador"
              className="hover:text-[#172B4D] dark:hover:text-[#B6C2CF] hover:underline underline-offset-4 transition whitespace-nowrap shrink-0"
            >
              Simulador
            </a>
            <a
              href="#planes"
              className="hover:text-[#172B4D] dark:hover:text-[#B6C2CF] hover:underline underline-offset-4 transition whitespace-nowrap shrink-0"
            >
              Planes
            </a>
            <a
              href="#solicitar"
              className="hover:text-[#172B4D] dark:hover:text-[#B6C2CF] hover:underline underline-offset-4 transition whitespace-nowrap shrink-0"
            >
              Solicitar prueba
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-[#5E6C84] dark:text-[#8C9BAB] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition"
              aria-label="Cambiar tema claro u oscuro"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => onOpenLogin()}
              className="rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition whitespace-nowrap shrink-0 min-h-[38px]"
            >
              Iniciar sesión
            </button>
          </div>
        </div>
      </header>

      <main id="inicio" className="flex-1">
        {/* Hero Section */}
        <section className="mx-auto max-w-6xl px-5 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <div className="space-y-4">
                <p className="text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                  SaaS multi-consultora · Perú · Ley N° 29733
                </p>
                <h1 className="text-[clamp(2rem,3.6vw,3.15rem)] leading-[1.1] font-semibold tracking-tight text-[#172B4D] dark:text-[#B6C2CF] text-balance">
                  Control de asistencia para consultoras con subdominio propio y datos cifrados.
                </h1>
                <p className="text-[15px] sm:text-base leading-relaxed text-[#5E6C84] dark:text-[#8C9BAB] max-w-2xl">
                  Cada consultora opera en su dirección dedicada ({`tuempresa.${APP_CONFIG.saasBaseDomain}`}) con clientes aislados, aprobaciones con segregación de funciones y cero rastreo GPS crudo. Empieza con 30 días gratis para hasta 15 consultores.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <a
                  href="#solicitar"
                  className="inline-flex items-center gap-2 rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-5 py-2.5 text-sm font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition whitespace-nowrap shrink-0 min-h-[42px]"
                >
                  Probar 30 días gratis
                  <ArrowRight className="h-4 w-4" />
                </a>
                <a
                  href="#simulador"
                  className="text-sm font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
                >
                  Simular plan y costo
                </a>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                <span>15 consultores en prueba</span>
                <span aria-hidden="true">·</span>
                <span>1 cliente final incluido</span>
                <span aria-hidden="true">·</span>
                <span>RR.HH. y Gerente aparte</span>
                <span aria-hidden="true">·</span>
                <span>IGV (18%) incluido</span>
              </div>
            </div>

            {/* Right Column: Live Subdomain Directory Preview */}
            <div className="lg:col-span-5 rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-6 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                    Acceso directo por subdominio
                  </h2>
                  <p className="mt-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                    Un solo servidor atiende a todas las consultoras. Selecciona una consultora activa o prueba qué ocurre con un subdominio inexistente.
                  </p>
                </div>

                <div className="divide-y divide-[#DFE1E6] dark:divide-[#38414A]">
                  {tenants.slice(0, 4).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onOpenLogin(t.id)}
                      className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-[#F4F5F7]/70 dark:hover:bg-[#2C333A]/60 px-2 -mx-2 rounded-md transition"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF] truncate">
                          {t.name}
                        </div>
                        <div className="flex items-center gap-1.5 font-mono text-[11px] text-[#0052CC] dark:text-[#579DFF] truncate">
                          <Globe className="h-3 w-3 shrink-0" />
                          <span>{tenantSubdomainUrl(t.slug)}</span>
                        </div>
                      </div>
                      <span className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] whitespace-nowrap shrink-0">
                        Entrar
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-[#DFE1E6] dark:border-[#38414A] flex items-center justify-between gap-3 text-xs">
                <span className="text-[#5E6C84] dark:text-[#8C9BAB]">
                  ¿Qué pasa si no existe?
                </span>
                <button
                  type="button"
                  onClick={() => onSimulateUnknownSubdomain('noexiste')}
                  className="font-mono text-[11px] text-[#0052CC] dark:text-[#579DFF] hover:underline whitespace-nowrap shrink-0"
                >
                  Probar noexiste.{APP_CONFIG.saasBaseDomain}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities / Editorial Numbering */}
        <section
          id="plataforma"
          className="border-y border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B]"
        >
          <div className="mx-auto max-w-6xl px-5 py-16 space-y-10">
            <div className="max-w-2xl">
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#172B4D] dark:text-[#B6C2CF] text-balance">
                Diseñado para consultoras de TI que asignan personal a clientes exigentes.
              </h2>
              <p className="mt-2 text-sm text-[#5E6C84] dark:text-[#8C9BAB]">
                Sin crear un proyecto nuevo en Render por cada cliente: das de alta una consultora y su espacio queda listo al instante.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
              <div className="md:col-span-7 rounded-xl border border-[#DFE1E6] dark:border-[#38414A] p-6 space-y-2">
                <h3 className="text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                  01. Subdominios aislados sin redesplegar servidores
                </h3>
                <p className="text-sm leading-relaxed text-[#5E6C84] dark:text-[#8C9BAB]">
                  Con una única regla DNS comodín (*.{APP_CONFIG.saasBaseDomain}), la plataforma detecta qué consultora ingresa, carga su lista de clientes finales y aplica sus topes de plan en tiempo real.
                </p>
              </div>

              <div className="md:col-span-5 rounded-xl border border-[#DFE1E6] dark:border-[#38414A] p-6 space-y-2">
                <h3 className="text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                  02. Privacidad y cifrado AES-256-GCM
                </h3>
                <p className="text-sm leading-relaxed text-[#5E6C84] dark:text-[#8C9BAB]">
                  DNI, correos y teléfonos se cifran en servidor y se muestran enmascarados por defecto. Cada revelado queda auditado conforme a la Ley N° 29733.
                </p>
              </div>

              <div className="md:col-span-5 rounded-xl border border-[#DFE1E6] dark:border-[#38414A] p-6 space-y-2">
                <h3 className="text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                  03. Segregación de aprobaciones
                </h3>
                <p className="text-sm leading-relaxed text-[#5E6C84] dark:text-[#8C9BAB]">
                  Los líderes técnicos no pueden aprobar sus propios ajustes; requieren a otro líder o al Gerente de Servicio. RR.HH. solo se aprueba por el administrador maestro.
                </p>
              </div>

              <div className="md:col-span-7 rounded-xl border border-[#DFE1E6] dark:border-[#38414A] p-6 space-y-2">
                <h3 className="text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                  04. Alta masiva por Excel y verificación adaptable
                </h3>
                <p className="text-sm leading-relaxed text-[#5E6C84] dark:text-[#8C9BAB]">
                  Importa la nómina completa en segundos, activa a cada consultor con OTP corporativo en su primer ingreso y permite marcación con huella o desbloqueo del dispositivo sin instalar apps nativas.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Cost & Plan Simulator */}
        <section id="simulador" className="mx-auto max-w-6xl px-5 py-16 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="max-w-2xl">
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#172B4D] dark:text-[#B6C2CF] text-balance">
                Simulador de plan y costo mensual
              </h2>
              <p className="mt-2 text-sm text-[#5E6C84] dark:text-[#8C9BAB]">
                Ajusta cuántos consultores y clientes finales tienes. El cálculo muestra USD y soles (PEN) con IGV (18%) ya incluido.
              </p>
            </div>

            <div className="inline-flex items-center gap-1 rounded-lg bg-[#EBECF0] dark:bg-[#22272B] p-1 border border-[#DFE1E6] dark:border-[#38414A] self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setSimCycle('mensual')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition whitespace-nowrap shrink-0 ${
                  simCycle === 'mensual'
                    ? 'bg-[#FFFFFF] dark:bg-[#1D2125] text-[#0052CC] dark:text-[#579DFF]'
                    : 'text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF]'
                }`}
              >
                Mensual
              </button>
              <button
                type="button"
                onClick={() => setSimCycle('anual')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition whitespace-nowrap shrink-0 ${
                  simCycle === 'anual'
                    ? 'bg-[#FFFFFF] dark:bg-[#1D2125] text-[#0052CC] dark:text-[#579DFF]'
                    : 'text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF]'
                }`}
              >
                Anual (-20%)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Controls */}
            <div className="lg:col-span-7 rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-6 space-y-6">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="sim-consultants" className="font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                    Consultores activos (sin RR.HH. / Gerente)
                  </label>
                  <span className="font-mono text-base font-semibold tabular-nums text-[#0052CC] dark:text-[#579DFF]">
                    {simConsultants}
                  </span>
                </div>
                <input
                  id="sim-consultants"
                  type="range"
                  min={5}
                  max={600}
                  step={5}
                  value={simConsultants}
                  onChange={(e) => setSimConsultants(Number(e.target.value))}
                  className="w-full accent-[#0052CC]"
                />
                <div className="flex justify-between text-[11px] font-mono text-[#5E6C84] dark:text-[#8C9BAB]">
                  <span>5</span>
                  <span>15</span>
                  <span>100</span>
                  <span>250</span>
                  <span>500</span>
                  <span>600</span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="sim-clients" className="font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                    Clientes finales atendidos
                  </label>
                  <span className="font-mono text-base font-semibold tabular-nums text-[#0052CC] dark:text-[#579DFF]">
                    {simClients >= 20 ? '20+' : simClients}
                  </span>
                </div>
                <input
                  id="sim-clients"
                  type="range"
                  min={1}
                  max={25}
                  step={1}
                  value={simClients}
                  onChange={(e) => setSimClients(Number(e.target.value))}
                  className="w-full accent-[#0052CC]"
                />
                <div className="flex justify-between text-[11px] font-mono text-[#5E6C84] dark:text-[#8C9BAB]">
                  <span>1</span>
                  <span>3</span>
                  <span>10</span>
                  <span>Ilimitados (11+)</span>
                </div>
              </div>

              <div className="pt-4 border-t border-[#DFE1E6] dark:border-[#38414A] flex flex-wrap items-center justify-between gap-4">
                <div>
                  <label htmlFor="sim-rate" className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                    Tipo de cambio referencial (PEN por $1 USD)
                  </label>
                  <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                    Ref. actual: S/ {DEFAULT_USD_TO_PEN.toFixed(2)}
                  </p>
                </div>
                <input
                  id="sim-rate"
                  type="number"
                  step="0.01"
                  min="2"
                  max="6"
                  value={simRate}
                  onChange={(e) => setSimRate(Math.max(2, Number(e.target.value) || DEFAULT_USD_TO_PEN))}
                  className="w-28 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-sm font-mono tabular-nums text-right text-[#172B4D] dark:text-[#B6C2CF]"
                />
              </div>
            </div>

            {/* Recommendation Result */}
            <div className="lg:col-span-5 rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#0052CC] dark:border-[#579DFF] p-6 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-medium text-[#0052CC] dark:text-[#579DFF]">
                    Plan recomendado para tu operación
                  </p>
                  <h3 className="mt-1 text-2xl font-semibold tracking-tight text-[#172B4D] dark:text-[#B6C2CF]">
                    {recSpec.label}
                  </h3>
                </div>

                <div className="pb-4 border-b border-[#DFE1E6] dark:border-[#38414A]">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-4xl font-semibold tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                      {formatUsd(recMonthlyUsd)}
                    </span>
                    <span className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                      {recommendedPlan === 'freemium' ? 'USD · 30 días' : 'USD / mes · IGV incl.'}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-xs tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                    {recommendedPlan === 'freemium'
                      ? 'S/ 0 · Prueba real sin tarjeta'
                      : simCycle === 'anual'
                        ? `~${formatPenFromUsd(recMonthlyUsd, simRate)}/mes · Facturado ${formatUsd(recTotalUsd)}/año`
                        : `~${formatPenFromUsd(recMonthlyUsd, simRate)}/mes referencial`}
                  </p>
                </div>

                <div className="space-y-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#5E6C84] dark:text-[#8C9BAB]">Costo aprox. por consultor</span>
                    <span className="font-mono tabular-nums font-medium text-[#0052CC] dark:text-[#579DFF]">
                      {recommendedPlan === 'freemium'
                        ? '$0 (S/ 0)'
                        : `${formatUsdExact(recUnitUsd)} (~${formatPenExactFromUsd(recUnitUsd, simRate)})`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#5E6C84] dark:text-[#8C9BAB]">Cupo de consultores</span>
                    <span className="font-mono tabular-nums">
                      {recommendedPlan === 'corporativo'
                        ? `${simConsultants} (250 base + ${simConsultants - 250} extra)`
                        : `Hasta ${recSpec.maxConsultants}`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#5E6C84] dark:text-[#8C9BAB]">Clientes finales</span>
                    <span className="font-mono tabular-nums">
                      {formatClientsQuota(recSpec.maxClients)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#5E6C84] dark:text-[#8C9BAB]">Usuarios RR.HH. / Gerente incl.</span>
                    <span className="font-mono tabular-nums">
                      {recSpec.maxHrUsers} RR.HH. · {recSpec.maxManagers} {recSpec.maxManagers === 1 ? 'Ger.' : 'Gerentes'}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleApplySimulatorToForm}
                className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2.5 text-sm font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[42px]"
              >
                Solicitar este plan
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>

        {/* 5-Tier Pricing Overview */}
        <section
          id="planes"
          className="border-y border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B]"
        >
          <div className="mx-auto max-w-6xl px-5 py-16 space-y-8">
            <div>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#172B4D] dark:text-[#B6C2CF] text-balance">
                Planes transparentes en USD y soles
              </h2>
              <p className="mt-2 text-sm text-[#5E6C84] dark:text-[#8C9BAB]">
                Todos los precios ya incluyen IGV (18%). Puedes iniciar en Freemium 30 días y escalar cuando tu equipo crezca.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 items-stretch">
              {SAAS_PLAN_ORDER.map((planId) => {
                const p = SAAS_PLANS[planId];
                const isCorp = planId === 'corporativo';
                const monthly = planEffectiveMonthlyUsd(planId, simCycle, isCorp ? 500 : undefined);
                const unit = costPerConsultantUsd(planId, simCycle, isCorp ? 500 : undefined);
                const activeRec = planId === recommendedPlan;

                return (
                  <div
                    key={planId}
                    className={`rounded-xl border p-5 flex flex-col justify-between gap-4 ${
                      activeRec
                        ? 'border-[#0052CC] dark:border-[#579DFF] bg-[#F4F5F7]/50 dark:bg-[#1D2125]/50'
                        : 'border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B]'
                    }`}
                  >
                    <div className="space-y-3">
                      <div>
                        <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">{p.audience}</p>
                        <h3 className="mt-0.5 text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                          {p.label}
                        </h3>
                      </div>
                      <div className="pb-3 border-b border-[#DFE1E6] dark:border-[#38414A]">
                        <div className="font-mono text-2xl font-semibold tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                          {planId === 'freemium'
                            ? '$0'
                            : isCorp
                              ? '$449+'
                              : formatUsd(monthly)}
                        </div>
                        <p className="font-mono text-[11px] tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                          {planId === 'freemium'
                            ? '30 días gratis'
                            : isCorp
                              ? '+$1.50 / cons. extra'
                              : `~${formatPenFromUsd(monthly, simRate)} / mes`}
                        </p>
                        {planId !== 'freemium' && (
                          <p className="mt-1 font-mono text-[11px] tabular-nums text-[#0052CC] dark:text-[#579DFF]">
                            ~{formatUsdExact(unit)}/cons.
                          </p>
                        )}
                      </div>
                      <ul className="space-y-1.5 text-xs text-[#172B4D] dark:text-[#B6C2CF]">
                        <li className="flex items-start gap-1.5">
                          <Check className="h-3.5 w-3.5 text-[#00875A] dark:text-[#4BCE97] shrink-0 mt-0.5" />
                          <span>{isCorp ? '251 a 500+ cons.' : `Hasta ${p.maxConsultants} cons.`}</span>
                        </li>
                        <li className="flex items-start gap-1.5">
                          <Check className="h-3.5 w-3.5 text-[#00875A] dark:text-[#4BCE97] shrink-0 mt-0.5" />
                          <span>
                            {isUnlimitedClients(p.maxClients)
                              ? 'Clientes ilimitados'
                              : `${p.maxClients} ${p.maxClients === 1 ? 'cliente' : 'clientes'}`}
                          </span>
                        </li>
                        <li className="flex items-start gap-1.5">
                          <Check className="h-3.5 w-3.5 text-[#00875A] dark:text-[#4BCE97] shrink-0 mt-0.5" />
                          <span>{p.maxHrUsers} RR.HH. · {p.maxManagers} {p.maxManagers === 1 ? 'Ger.' : 'Gerentes'}</span>
                        </li>
                      </ul>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setLeadPlan(planId);
                        setSubmittedLead(null);
                        document.getElementById('solicitar')?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className="w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition"
                    >
                      Elegir {p.label.split(' ')[0]}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Lead Capture Form */}
        <section id="solicitar" className="mx-auto max-w-6xl px-5 py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-5 space-y-4">
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#172B4D] dark:text-[#B6C2CF] text-balance">
                Solicita tu subdominio y prueba de 30 días.
              </h2>
              <p className="text-sm leading-relaxed text-[#5E6C84] dark:text-[#8C9BAB]">
                Tu solicitud llega directamente al Backoffice de PulseCheck. Verificamos el subdominio solicitado y habilitamos tu acceso de Gerente de Servicio y RR.HH. sin despliegues adicionales.
              </p>
              <div className="pt-2 space-y-2 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                <p>· Prueba Freemium de 30 días con 15 consultores y 1 cliente final</p>
                <p>· Pagos locales por transferencia bancaria, Yape/Plin o tarjeta</p>
                <p>· Evidencia de pago gestionada directamente en Backoffice</p>
              </div>
            </div>

            <div className="lg:col-span-7 rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-6 sm:p-8">
              {submittedLead ? (
                <div className="space-y-4 py-4">
                  <CheckCircle2 className="h-7 w-7 text-[#00875A] dark:text-[#4BCE97]" />
                  <h3 className="text-lg font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                    Solicitud registrada para {submittedLead.companyName}
                  </h3>
                  <p className="text-sm text-[#5E6C84] dark:text-[#8C9BAB]">
                    Reservamos el interés por <span className="font-mono text-[#0052CC] dark:text-[#579DFF]">{submittedLead.requestedSlug}.{APP_CONFIG.saasBaseDomain}</span> (plan {SAAS_PLANS[submittedLead.recommendedPlan].label}). Ya puedes revisarla en la pestaña <strong>Solicitudes</strong> del Backoffice SaaS.
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setSubmittedLead(null)}
                      className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] px-4 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]"
                    >
                      Enviar otra solicitud
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenLogin()}
                      className="rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-xs font-semibold text-white dark:text-[#1D2125]"
                    >
                      Ir a iniciar sesión
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleLeadSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                        Nombre de la consultora *
                      </label>
                      <input
                        type="text"
                        required
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="Ej: Andina Tech Consulting"
                        className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                        Subdominio deseado *
                      </label>
                      <input
                        type="text"
                        value={slugInput}
                        onChange={(e) => setSlugInput(e.target.value)}
                        placeholder="ej: andina"
                        className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF]"
                      />
                      {cleanLeadSlug && (
                        <p
                          className={`mt-1 text-[11px] font-mono ${
                            slugTaken
                              ? 'text-[#DE350B] dark:text-[#F87168]'
                              : 'text-[#00875A] dark:text-[#4BCE97]'
                          }`}
                        >
                          {cleanLeadSlug}.{APP_CONFIG.saasBaseDomain} · {slugTaken ? 'Ya está registrado' : 'Disponible'}
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                        Nombre de contacto *
                      </label>
                      <input
                        type="text"
                        required
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="Gerente de Servicio o RR.HH."
                        className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                        Correo corporativo *
                      </label>
                      <input
                        type="email"
                        required
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="gerente@tuconsultora.pe"
                        className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                        Teléfono / WhatsApp
                      </label>
                      <input
                        type="text"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        placeholder="999 888 777"
                        className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                        Plan de interés
                      </label>
                      <select
                        value={leadPlan}
                        onChange={(e) => setLeadPlan(e.target.value as SaasPlan)}
                        className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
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
                    <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                      Comentarios o clientes principales (opcional)
                    </label>
                    <input
                      type="text"
                      value={leadNotes}
                      onChange={(e) => setLeadNotes(e.target.value)}
                      placeholder="Ej: Operamos con 2 bancos en Lima, queremos probar primero con 15 consultores"
                      className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
                    />
                  </div>

                  {formError && (
                    <p className="text-xs text-[#DE350B] dark:text-[#F87168]">{formError}</p>
                  )}

                  <div className="flex items-center justify-between gap-4 pt-2">
                    <span className="text-[11px] font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                      Est. {simConsultants} cons. · {simClients} {simClients === 1 ? 'cliente' : 'clientes'}
                    </span>
                    <button
                      type="submit"
                      className="rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-5 py-2.5 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition whitespace-nowrap shrink-0 min-h-[40px]"
                    >
                      Solicitar prueba 30 días
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B]">
        <div className="mx-auto max-w-6xl px-5 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
          <span>{APP_CONFIG.appName} · Control de asistencia multi-consultora · Ley N° 29733 (Perú)</span>
          <div className="flex items-center gap-4">
            <a href="#simulador" className="hover:underline">Simulador</a>
            <a href="#planes" className="hover:underline">Planes</a>
            <button
              type="button"
              onClick={() => onOpenLogin()}
              className="hover:underline text-[#172B4D] dark:text-[#B6C2CF] font-medium"
            >
              Acceso clientes / Backoffice
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
