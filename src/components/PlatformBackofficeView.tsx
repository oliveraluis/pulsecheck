import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  Calculator,
  Eye,
  EyeOff,
  Globe,
  Inbox,
  Laptop,
  Layers,
  Lock,
  Plus,
  Receipt,
  ShieldCheck,
  X,
} from 'lucide-react';
import { APP_CONFIG, slugifyKey } from '../config/appConfig';
import {
  CORPORATIVO_BASE_SEATS,
  CORPORATIVO_DEFAULT_SEATS,
  CORPORATIVO_EXTRA_SEAT_USD,
  SAAS_PLANS,
  SAAS_PLAN_ORDER,
  calculatePlanMonthlyBaseUsd,
  formatClientsQuota,
  formatPenFromUsd,
  formatUsd,
  getTrialStatus,
  isUnlimitedClients,
} from '../lib/saasPlans';
import { tenantSubdomainUrl } from '../lib/tenantSeed';
import type {
  ConsultoraTenant,
  CostSimulatorConfig,
  LeadStatus,
  PaymentStatus,
  SaasPlan,
  TenantLead,
  TenantPayment,
  TenantStatus,
} from '../types';
import { BackofficeCostCalculatorTab } from './BackofficeCostCalculatorTab';
import { BackofficePaymentsTab, type NewPaymentInput } from './BackofficePaymentsTab';
import { BackofficePlansTab } from './BackofficePlansTab';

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
  activeTenantId: string;
  consultantCounts: Record<string, number>;
  onSimulatorChange: (next: CostSimulatorConfig) => void;
  onCreateTenant: (input: NewConsultoraInput) => Promise<void>;
  onEnterTenant: (tenantId: string) => void;
  onToggleTenantStatus: (tenantId: string, nextStatus: TenantStatus) => void;
  onExtendTrial?: (tenantId: string, extraDays: number) => void;
  onCreatePayment: (input: NewPaymentInput) => Promise<void>;
  onUpdatePaymentStatus: (paymentId: string, status: Exclude<PaymentStatus, 'pendiente_verificacion'>) => Promise<void>;
  onUpdateLeadStatus: (leadId: string, status: LeadStatus) => void;
}

type BackofficeTab = 'consultoras' | 'solicitudes' | 'planes' | 'pagos' | 'costos';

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
  activeTenantId,
  consultantCounts,
  onSimulatorChange,
  onCreateTenant,
  onEnterTenant,
  onToggleTenantStatus,
  onExtendTrial,
  onCreatePayment,
  onUpdatePaymentStatus,
  onUpdateLeadStatus,
}) => {
  const [tab, setTab] = useState<BackofficeTab>('consultoras');
  const [paymentTargetTenantId, setPaymentTargetTenantId] = useState<string | undefined>(undefined);
  const [showCreate, setShowCreate] = useState(false);
  const [revealManagers, setRevealManagers] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [convertingLeadId, setConvertingLeadId] = useState<string | null>(null);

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

  const exchangeRate = simulatorConfig.exchangeRate;

  const stats = useMemo(() => {
    const active = tenants.filter((t) => t.status === 'activo').length;
    const trial = tenants.filter((t) => t.plan === 'freemium' && t.status !== 'suspendido').length;
    const mrr = tenants
      .filter((t) => t.status !== 'suspendido')
      .reduce((sum, t) => sum + Number(t.monthlyFeeUsd || 0), 0);
    const pendingPayments = payments.filter((p) => p.status === 'pendiente_verificacion').length;
    const totalSeats = tenants.reduce((sum, t) => sum + Number(t.maxConsultants || 0), 0);
    const usedSeats = Object.values(consultantCounts).reduce((sum, n) => sum + n, 0);
    return { active, trial, mrr, pendingPayments, totalSeats, usedSeats };
  }, [tenants, payments, consultantCounts]);

  const effectiveSlug = useMemo(
    () => slugifyKey(slug || name).replace(/_/g, '-').slice(0, 28),
    [slug, name]
  );

  const selectedPlanSpec = SAAS_PLANS[plan];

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

    const parsedDomains = domainsInput
      .split(',')
      .map((d) => d.trim().toLowerCase())
      .filter(Boolean);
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
    const effectiveMonthlyFee = calculatePlanMonthlyBaseUsd(plan, effectiveMaxConsultants);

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
      <section className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0052CC] dark:text-[#579DFF]">
            <ShieldCheck className="h-4 w-4" />
            <span>Backoffice SaaS · Dueño de Plataforma</span>
          </div>
          <h1 className="mt-1 text-lg sm:text-xl font-semibold tracking-tight text-[#172B4D] dark:text-[#B6C2CF]">
            Operación multi-consultora, pagos y costos
          </h1>
          <p className="mt-0.5 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
            Subdominios aislados (*.{APP_CONFIG.saasBaseDomain}) · 5 planes con IGV (18%) incluido · Freemium 30 días (15 cons., 1 cli., 1 RR.HH., 1 Ger.) · TC ref. S/ {exchangeRate.toFixed(2)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setTab('consultoras');
            setShowCreate((prev) => !prev);
          }}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2.5 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition whitespace-nowrap shrink-0 self-start lg:self-auto min-h-[40px]"
        >
          {showCreate && tab === 'consultoras' ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {showCreate && tab === 'consultoras' ? 'Cerrar formulario' : 'Nueva consultora'}
        </button>
      </section>

      {/* Mobile hint: Backoffice SaaS is desktop-first */}
      <section className="md:hidden rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-4 flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F4F5F7] dark:bg-[#1D2125]">
          <Laptop className="h-4 w-4 text-[#0052CC] dark:text-[#579DFF]" />
        </span>
        <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
          El Backoffice SaaS (pagos, comprobantes y calculadora de costos) está diseñado para operarse cómodamente desde laptop o escritorio.
        </p>
      </section>

      {/* Section Tabs */}
      <nav
        aria-label="Secciones del Backoffice SaaS"
        className="flex items-center gap-1 rounded-lg bg-[#EBECF0] dark:bg-[#1D2125] p-1 border border-[#DFE1E6] dark:border-[#38414A] overflow-x-auto"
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
                stats.pendingPayments > 0
                  ? `Pagos y comprobantes (${stats.pendingPayments})`
                  : 'Pagos y comprobantes',
              icon: Receipt,
            },
            { id: 'costos', label: 'Calculadora de costos', icon: Calculator },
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
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium transition whitespace-nowrap shrink-0 min-h-[36px] ${
                active
                  ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#0052CC] dark:text-[#579DFF]'
                  : 'text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF]'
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
            <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-4">
              <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Consultoras</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                {tenants.length}
              </p>
              <p className="mt-0.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                {stats.active} pagas · {stats.trial} en Freemium
              </p>
            </div>

            <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-4">
              <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">MRR recurrente</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#00875A] dark:text-[#4BCE97]">
                {formatUsd(stats.mrr)}
              </p>
              <p className="mt-0.5 text-[11px] font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                ~{formatPenFromUsd(stats.mrr, exchangeRate)} / mes
              </p>
            </div>

            <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-4">
              <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Pagos por verificar</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                {stats.pendingPayments}
              </p>
              <p className="mt-0.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                {payments.length} comprobantes totales
              </p>
            </div>

            <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-4">
              <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Consultores / Cupo</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                {stats.usedSeats}
                <span className="text-sm font-normal text-[#5E6C84] dark:text-[#8C9BAB]">
                  /{stats.totalSeats}
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">Sin contar RR.HH. / Gerente</p>
            </div>
          </section>

          {/* Create Tenant Form */}
          {showCreate && (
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
                      const p = SAAS_PLANS[id];
                      const clientLabel = isUnlimitedClients(p.maxClients) ? 'ilimitados' : `${p.maxClients} cli.`;
                      const priceLabel =
                        id === 'freemium'
                          ? 'Gratis 30d'
                          : id === 'corporativo'
                            ? '$449 + $1.50/extra'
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
                      {formatUsd(calculatePlanMonthlyBaseUsd('corporativo', corpSeats))}/mes ($449 + {Math.max(0, corpSeats - CORPORATIVO_BASE_SEATS)} × ${CORPORATIVO_EXTRA_SEAT_USD.toFixed(2)} · IGV incl.)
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
                    const isCurrent = t.id === activeTenantId;
                    const used = consultantCounts[t.id] || 0;
                    const pct = Math.min(100, Math.round((used / Math.max(1, t.maxConsultants)) * 100));
                    const trial = getTrialStatus(t);
                    const planSpec = SAAS_PLANS[t.plan] || SAAS_PLANS.freemium;

                    return (
                      <tr key={t.id} className="hover:bg-[#F4F5F7]/50 dark:hover:bg-[#2C333A]/50">
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-2 font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                            <Building2 className="h-3.5 w-3.5 text-[#0052CC] dark:text-[#579DFF] shrink-0" />
                            <span>{t.name}</span>
                            {isCurrent && (
                              <span className="text-[11px] font-normal text-[#0052CC] dark:text-[#579DFF]">
                                · Activa
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                            <Globe className="h-3 w-3 shrink-0" />
                            <span>{tenantSubdomainUrl(t.slug)}</span>
                            <span>· RUC {t.ruc}</span>
                          </div>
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
                            +{t.maxHrUsers} RR.HH. · +{t.maxManagers} Ger.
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

                        <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => openPaymentForTenant(t.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#DFE1E6] dark:border-[#38414A] px-2.5 py-1.5 text-[11px] font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition"
                          >
                            Pago
                          </button>
                          <button
                            type="button"
                            onClick={() => onEnterTenant(t.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#DFE1E6] dark:border-[#38414A] px-2.5 py-1.5 text-[11px] font-medium text-[#0052CC] dark:text-[#579DFF] hover:bg-[#0052CC]/5 transition"
                          >
                            Abrir
                            <ArrowUpRight className="h-3 w-3" />
                          </button>
                          {t.plan === 'freemium' && onExtendTrial && (
                            <button
                              type="button"
                              onClick={() => onExtendTrial(t.id, 15)}
                              className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF] hover:underline"
                            >
                              +15d
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onToggleTenantStatus(
                                t.id,
                                t.status === 'suspendido' ? 'activo' : 'suspendido'
                              )
                            }
                            className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF] hover:underline"
                          >
                            {t.status === 'suspendido' ? 'Reactivar' : 'Suspender'}
                          </button>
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
                      <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-2">
                        {lead.status === 'nuevo' && (
                          <button
                            type="button"
                            onClick={() => onUpdateLeadStatus(lead.id, 'contactado')}
                            className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] hover:underline"
                          >
                            Contactado
                          </button>
                        )}
                        {lead.status !== 'convertido' && (
                          <button
                            type="button"
                            onClick={() => startLeadConversion(lead)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#0052CC]/40 px-2.5 py-1 text-[11px] font-medium text-[#0052CC] dark:text-[#579DFF] hover:bg-[#0052CC]/5 transition"
                          >
                            Dar de alta
                          </button>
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
        <BackofficePlansTab tenants={tenants} exchangeRate={exchangeRate} />
      )}

      {/* TAB 3: PAGOS Y COMPROBANTES */}
      {tab === 'pagos' && (
        <BackofficePaymentsTab
          tenants={tenants}
          payments={payments}
          exchangeRate={exchangeRate}
          defaultTenantId={paymentTargetTenantId}
          onCreatePayment={onCreatePayment}
          onUpdatePaymentStatus={onUpdatePaymentStatus}
        />
      )}

      {/* TAB 4: CALCULADORA DE COSTOS */}
      {tab === 'costos' && (
        <BackofficeCostCalculatorTab
          config={simulatorConfig}
          onChange={onSimulatorChange}
        />
      )}
    </div>
  );
};
