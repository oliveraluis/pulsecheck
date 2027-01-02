import React, { useMemo, useState } from 'react';
import {
  Building2,
  CalendarDays,
  Check,
  Download,
  FileCheck2,
  FileText,
  Globe,
  History,
  ListChecks,
  Plus,
  Save,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { buildLocalAuditReason } from '../lib/auditSummary';
import { buildTenantPortabilityPackage } from '../lib/governanceCatalog';
import { formatLimaDateTime } from '../lib/legalContract';
import {
  SAAS_PLANS,
  SAAS_PLAN_ORDER,
  UNLIMITED_CLIENTS,
  formatIsoDateShortEs,
  isUnlimitedClients,
  normalizeDomain,
  type SaasPlanSpec,
} from '../lib/saasPlans';
import { tenantSubdomainUrl } from '../lib/tenantSeed';
import type {
  ConsultoraTenant,
  PlatformAuditChange,
  PlatformAuditEvent,
  SaasPlan,
  TenantPayment,
  TenantStatus,
} from '../types';

interface ConsultoraDetailModalProps {
  tenant: ConsultoraTenant;
  usedConsultants: number;
  effectivePlans?: Record<SaasPlan, SaasPlanSpec>;
  auditLogs: PlatformAuditEvent[];
  tenantPayments?: TenantPayment[];
  readOnly?: boolean;
  onOpenContract?: () => void;
  onClose: () => void;
  onSave: (
    updated: ConsultoraTenant,
    reason: string,
    changes: PlatformAuditChange[]
  ) => Promise<void>;
}

export const ConsultoraDetailModal: React.FC<ConsultoraDetailModalProps> = ({
  tenant,
  usedConsultants,
  effectivePlans = SAAS_PLANS,
  auditLogs,
  tenantPayments = [],
  readOnly = false,
  onOpenContract,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState(tenant.name);
  const [ruc, setRuc] = useState(tenant.ruc || '');
  const [headquarters, setHeadquarters] = useState(tenant.headquarters || '');
  const [status, setStatus] = useState<TenantStatus>(tenant.status);

  const [domains, setDomains] = useState<string[]>(
    tenant.domains && tenant.domains.length > 0 ? [...tenant.domains] : []
  );
  const [newDomainInput, setNewDomainInput] = useState('');

  const [clients, setClients] = useState<string[]>(
    tenant.clients && tenant.clients.length > 0 ? [...tenant.clients] : []
  );
  const [newClientInput, setNewClientInput] = useState('');

  const [managerName, setManagerName] = useState(tenant.managerName || '');
  const [managerEmail, setManagerEmail] = useState(tenant.managerEmail || '');
  const [managerPhone, setManagerPhone] = useState(tenant.managerPhone || '');
  const [hrEmail, setHrEmail] = useState(tenant.hrEmail || '');

  const [plan, setPlan] = useState<SaasPlan>(tenant.plan);
  const [monthlyFeeUsd, setMonthlyFeeUsd] = useState<string>(String(tenant.monthlyFeeUsd ?? 0));
  const [maxConsultants, setMaxConsultants] = useState<string>(String(tenant.maxConsultants ?? 15));
  const [unlimitedClients, setUnlimitedClients] = useState<boolean>(
    isUnlimitedClients(tenant.maxClients)
  );
  const [maxClients, setMaxClients] = useState<string>(
    isUnlimitedClients(tenant.maxClients) ? '10' : String(tenant.maxClients ?? 1)
  );
  const [maxHrUsers, setMaxHrUsers] = useState<string>(String(tenant.maxHrUsers ?? 1));
  const [maxManagers, setMaxManagers] = useState<string>(String(tenant.maxManagers ?? 1));
  const [validityDate, setValidityDate] = useState<string>(() => {
    const iso = tenant.plan === 'freemium' ? tenant.trialEndsAtIso : tenant.nextBillingDateIso;
    return iso ? iso.slice(0, 10) : '';
  });

  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [activeSection, setActiveSection] = useState<'editar' | 'historial'>('editar');

  const tenantLogs = useMemo(
    () => auditLogs.filter((l) => l.targetId === tenant.id || l.targetLabel === tenant.name).slice(0, 15),
    [auditLogs, tenant.id, tenant.name]
  );

  const handleAddDomain = () => {
    const clean = normalizeDomain(newDomainInput);
    if (!clean || !clean.includes('.')) {
      setError('Ingresa un dominio válido, por ejemplo: idmtechnology.com.pe');
      return;
    }
    if (domains.includes(clean)) {
      setNewDomainInput('');
      return;
    }
    if (domains.length >= 10) {
      setError('Se admiten hasta 10 dominios corporativos por consultora.');
      return;
    }
    setError('');
    setDomains((prev) => [...prev, clean]);
    setNewDomainInput('');
  };

  const handleRemoveDomain = (domain: string) => {
    setDomains((prev) => prev.filter((d) => d !== domain));
  };

  const handleAddClient = () => {
    const clean = newClientInput.trim();
    if (!clean) return;
    if (clients.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setNewClientInput('');
      return;
    }
    setClients((prev) => [...prev, clean]);
    setNewClientInput('');
  };

  const handleRemoveClient = (client: string) => {
    setClients((prev) => prev.filter((c) => c !== client));
  };

  const handleApplyPlanPreset = (nextPlan: SaasPlan) => {
    setPlan(nextPlan);
    const spec = effectivePlans[nextPlan] || SAAS_PLANS[nextPlan];
    setMonthlyFeeUsd(String(spec.monthlyFeeUsd));
    setMaxConsultants(String(spec.maxConsultants));
    setUnlimitedClients(isUnlimitedClients(spec.maxClients));
    if (!isUnlimitedClients(spec.maxClients)) {
      setMaxClients(String(spec.maxClients));
    }
    setMaxHrUsers(String(spec.maxHrUsers));
    setMaxManagers(String(spec.maxManagers));
  };

  const pendingChanges = useMemo<PlatformAuditChange[]>(() => {
    const cleanName = name.trim();
    const parsedFee = Math.max(0, Number(monthlyFeeUsd) || 0);
    const parsedMaxCons = Math.max(1, Math.min(10000, Math.round(Number(maxConsultants) || 15)));
    const parsedMaxClients = unlimitedClients
      ? UNLIMITED_CLIENTS
      : Math.max(1, Math.min(10000, Math.round(Number(maxClients) || 1)));
    const parsedMaxHr = Math.max(1, Math.min(100, Math.round(Number(maxHrUsers) || 1)));
    const parsedMaxMgr = Math.max(1, Math.min(100, Math.round(Number(maxManagers) || 1)));
    const prevValidity = (
      tenant.plan === 'freemium' ? tenant.trialEndsAtIso : tenant.nextBillingDateIso
    )?.slice(0, 10) || '';

    const changes: PlatformAuditChange[] = [];
    const pushDiff = (field: string, before: string, after: string) => {
      if (before !== after) changes.push({ field, before, after });
    };

    pushDiff('Nombre', tenant.name, cleanName);
    pushDiff('RUC', tenant.ruc || '—', ruc.trim() || '—');
    pushDiff('Sede principal', tenant.headquarters || '—', headquarters.trim() || '—');
    pushDiff('Estado', tenant.status, status);
    pushDiff('Dominios', (tenant.domains || []).join(', '), domains.join(', '));
    pushDiff('Clientes', (tenant.clients || []).join(', ') || '—', clients.join(', ') || '—');
    pushDiff('Gerente', tenant.managerName || '—', managerName.trim() || '—');
    if (managerEmail.trim() && managerEmail.trim() !== tenant.managerEmail) {
      pushDiff('Correo gerente', tenant.managerEmailMasked || tenant.managerEmail || '—', managerEmail.trim());
    }
    if (hrEmail.trim() && hrEmail.trim() !== tenant.hrEmail) {
      pushDiff('Correo RR.HH.', tenant.hrEmailMasked || tenant.hrEmail || '—', hrEmail.trim());
    }
    pushDiff('Plan', tenant.plan, plan);
    pushDiff('Tarifa USD', `$${tenant.monthlyFeeUsd}`, `$${parsedFee}`);
    pushDiff('Cupo consultores', String(tenant.maxConsultants), String(parsedMaxCons));
    pushDiff(
      'Cupo clientes',
      isUnlimitedClients(tenant.maxClients) ? 'Ilimitados' : String(tenant.maxClients),
      isUnlimitedClients(parsedMaxClients) ? 'Ilimitados' : String(parsedMaxClients)
    );
    pushDiff('Cupo RR.HH.', String(tenant.maxHrUsers), String(parsedMaxHr));
    pushDiff('Cupo Gerentes', String(tenant.maxManagers), String(parsedMaxMgr));
    pushDiff('Vigencia', formatIsoDateShortEs(prevValidity) || '—', formatIsoDateShortEs(validityDate) || '—');

    return changes;
  }, [
    tenant,
    name,
    ruc,
    headquarters,
    status,
    domains,
    clients,
    managerName,
    managerEmail,
    hrEmail,
    plan,
    monthlyFeeUsd,
    maxConsultants,
    unlimitedClients,
    maxClients,
    maxHrUsers,
    maxManagers,
    validityDate,
  ]);

  const DRASTIC_FIELDS = useMemo(
    () =>
      new Set([
        'Estado',
        'Plan',
        'Tarifa USD',
        'Cupo consultores',
        'Cupo clientes',
        'Correo gerente',
        'Correo RR.HH.',
        'Vigencia',
      ]),
    []
  );

  const hasDrasticChanges = useMemo(
    () => pendingChanges.some((c) => DRASTIC_FIELDS.has(c.field)),
    [pendingChanges, DRASTIC_FIELDS]
  );

  const handleDraftReasonLocal = () => {
    if (pendingChanges.length === 0) {
      setError('Modifica al menos un campo primero para resumir el motivo del cambio.');
      return;
    }
    setError('');
    setReason(
      buildLocalAuditReason({
        targetLabel: tenant.name,
        category: 'consultora',
        changes: pendingChanges,
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    setError('');

    const cleanName = name.trim();
    if (cleanName.length < 2) {
      setError('Ingresa el nombre comercial de la consultora.');
      return;
    }
    if (domains.length === 0) {
      setError('Agrega al menos un dominio corporativo principal.');
      return;
    }
    if (pendingChanges.length === 0) {
      setError('No detectamos cambios por guardar.');
      return;
    }
    if (reason.trim().length < 4) {
      setError('Indica brevemente el motivo del cambio (o pulsa "Resumir cambios").');
      return;
    }

    const parsedFee = Math.max(0, Number(monthlyFeeUsd) || 0);
    const parsedMaxCons = Math.max(1, Math.min(10000, Math.round(Number(maxConsultants) || 15)));
    const parsedMaxClients = unlimitedClients
      ? UNLIMITED_CLIENTS
      : Math.max(1, Math.min(10000, Math.round(Number(maxClients) || 1)));
    const parsedMaxHr = Math.max(1, Math.min(100, Math.round(Number(maxHrUsers) || 1)));
    const parsedMaxMgr = Math.max(1, Math.min(100, Math.round(Number(maxManagers) || 1)));
    const nextValidityIso = validityDate ? `${validityDate}T23:59:59.000Z` : undefined;

    const updated: ConsultoraTenant = {
      ...tenant,
      name: cleanName,
      ruc: ruc.trim(),
      headquarters: headquarters.trim() || 'Oficina Principal',
      status,
      billingStatus:
        status === 'suspendido'
          ? 'suspendido'
          : plan === 'freemium'
            ? 'en_prueba'
            : 'al_dia',
      domains,
      clients,
      managerName: managerName.trim() || tenant.managerName,
      managerEmail: managerEmail.trim().toLowerCase() || tenant.managerEmail,
      managerPhone: managerPhone.trim() || tenant.managerPhone,
      hrEmail: hrEmail.trim().toLowerCase() || tenant.hrEmail,
      plan,
      monthlyFeeUsd: parsedFee,
      maxConsultants: parsedMaxCons,
      maxClients: parsedMaxClients,
      maxHrUsers: parsedMaxHr,
      maxManagers: parsedMaxMgr,
      ...(plan === 'freemium'
        ? { trialEndsAtIso: nextValidityIso || tenant.trialEndsAtIso }
        : { nextBillingDateIso: nextValidityIso || tenant.nextBillingDateIso }),
    };

    setSaving(true);
    try {
      await onSave(updated, reason.trim(), pendingChanges);
    } catch (err) {
      if (err instanceof Error && err.message === 'STEP_UP_CANCELLED') {
        return;
      }
      setError(err instanceof Error ? err.message : 'No se pudieron guardar los cambios.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#091E42]/55 dark:bg-black/75 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Detalle y edición de ${tenant.name}`}
    >
      <div className="w-full max-w-3xl rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E4E6EB] dark:border-[#38414A] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-mono text-[#0052CC] dark:text-[#579DFF]">
              <Globe className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{tenantSubdomainUrl(tenant.slug)}</span>
              <span className="text-[#5E6C84] dark:text-[#8C9BAB]">·</span>
              <span className="text-[#5E6C84] dark:text-[#8C9BAB]">
                {usedConsultants}/{tenant.maxConsultants} cons.
              </span>
            </div>
            <h2 className="mt-1 text-base font-semibold text-[#172B4D] dark:text-[#F1F5F9] truncate flex items-center gap-2">
              <span className="truncate">{tenant.name}</span>
              {readOnly && (
                <span className="rounded-md border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-2 py-0.5 text-[10px] font-medium text-[#5E6C84] dark:text-[#9FADBC] shrink-0">
                  Solo lectura (Soporte)
                </span>
              )}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#5E6C84] dark:text-[#8C9BAB] hover:bg-[#F7F8FA] dark:hover:bg-[#2C333A] transition shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-navigation + ISO 27701 1-Click Portability Export */}
        <div className="px-6 pt-3 pb-2 border-b border-[#E4E6EB] dark:border-[#38414A] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveSection('editar')}
              className={`pb-2 font-medium border-b-2 transition ${
                activeSection === 'editar'
                  ? 'border-[#0052CC] dark:border-[#579DFF] text-[#0052CC] dark:text-[#579DFF]'
                  : 'border-transparent text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0]'
              }`}
            >
              {readOnly ? 'Ficha de consultora' : 'Ficha y edición'}
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('historial')}
              className={`pb-2 font-medium border-b-2 transition inline-flex items-center gap-1.5 ${
                activeSection === 'historial'
                  ? 'border-[#0052CC] dark:border-[#579DFF] text-[#0052CC] dark:text-[#579DFF]'
                  : 'border-transparent text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0]'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              Historial auditado ({tenantLogs.length})
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              const json = buildTenantPortabilityPackage({
                tenant,
                payments: tenantPayments,
                auditLogs: tenantLogs,
                usedConsultants,
              });
              const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = `kaypi-portabilidad-${tenant.slug}-${new Date().toISOString().slice(0, 10)}.json`;
              document.body.appendChild(link);
              link.click();
              link.remove();
              window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}
            className="mb-1 inline-flex items-center gap-1.5 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-2.5 py-1.5 text-[11px] font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition"
            title="Descargar paquete portátil JSON para devolución de datos en 30 días (ISO/IEC 27701 7.3.6)"
          >
            <Download className="h-3.5 w-3.5 text-[#0052CC] dark:text-[#579DFF]" />
            Exportar portabilidad (ISO 27701)
          </button>
        </div>

        {activeSection === 'historial' ? (
          <div className="overflow-y-auto p-6 space-y-3">
            {tenantLogs.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                Aún no se registran modificaciones auditadas para esta consultora.
              </div>
            ) : (
              tenantLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA]/60 dark:bg-[#1D2125]/60 p-4 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                      {log.action}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                      {new Date(log.timestampIso).toLocaleString('es-PE')} · {log.actorEmail}
                    </span>
                  </div>
                  {log.reason && (
                    <p className="text-[#172B4D] dark:text-[#E2E8F0]">
                      Motivo: <span className="text-[#5E6C84] dark:text-[#9FADBC]">{log.reason}</span>
                    </p>
                  )}
                  {log.changes && log.changes.length > 0 && (
                    <div className="space-y-1 pt-1 border-t border-[#E4E6EB] dark:border-[#38414A]">
                      {log.changes.map((c, idx) => (
                        <div key={idx} className="font-mono text-[11px] text-[#5E6C84] dark:text-[#9FADBC]">
                          <strong className="font-sans font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                            {c.field}:
                          </strong>{' '}
                          {c.before} → <span className="text-[#0052CC] dark:text-[#579DFF]">{c.after}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-6">
            {/* Legal Contract SaaS + NDA Card */}
            {tenant.contract && (
              <div className="rounded-xl border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                      tenant.contract.status === 'firmado'
                        ? 'bg-[#00875A]/12 text-[#00875A] dark:text-[#4BCE97]'
                        : 'bg-[#FF991F]/15 text-[#B26A00] dark:text-[#F5CD47]'
                    }`}
                  >
                    {tenant.contract.status === 'firmado' ? (
                      <FileCheck2 className="h-4 w-4" />
                    ) : (
                      <FileText className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-[#172B4D] dark:text-[#F1F5F9]">
                        Contrato SaaS y NDA · {tenant.contract.contractCode}
                      </span>
                      <span
                        className={`text-[11px] font-medium ${
                          tenant.contract.status === 'firmado'
                            ? 'text-[#00875A] dark:text-[#4BCE97]'
                            : 'text-[#B26A00] dark:text-[#F5CD47]'
                        }`}
                      >
                        {tenant.contract.status === 'firmado'
                          ? 'Firmado con OTP'
                          : 'Pendiente de firma del Gerente'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                      {tenant.contract.status === 'firmado' && tenant.contract.signerName
                        ? `Firmado por ${tenant.contract.signerName} (${tenant.contract.signedAtIso ? formatLimaDateTime(tenant.contract.signedAtIso) : 'Verificado'})`
                        : 'Se solicitará firma electrónica al Gerente de Servicio al ingresar a su panel.'}
                    </p>
                  </div>
                </div>
                {onOpenContract && (
                  <button
                    type="button"
                    onClick={onOpenContract}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#0052CC]/35 dark:border-[#579DFF]/40 bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-1.5 text-xs font-medium text-[#0052CC] dark:text-[#579DFF] hover:bg-[#0052CC]/6 transition shrink-0"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Ver / Descargar contrato
                  </button>
                )}
              </div>
            )}

            <fieldset disabled={readOnly} className="space-y-6 disabled:opacity-90">
            {/* Block 1: Identity & Domains */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#5E6C84] dark:text-[#8C9BAB] flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-[#0052CC] dark:text-[#579DFF]" />
                Identidad y dominios de correo
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                    Nombre comercial *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                    RUC
                  </label>
                  <input
                    type="text"
                    value={ruc}
                    onChange={(e) => setRuc(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                    Estado
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TenantStatus)}
                    className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  >
                    <option value="activo">Activo</option>
                    <option value="prueba">En prueba</option>
                    <option value="suspendido">Suspendido</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                  Sede principal
                </label>
                <input
                  type="text"
                  value={headquarters}
                  onChange={(e) => setHeadquarters(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                />
              </div>

              {/* Multi-domain editor */}
              <div className="space-y-2 pt-1">
                <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                  Dominios corporativos principales (ej. idmtechnology.pe, idmtechnology.com.pe) *
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newDomainInput}
                    onChange={(e) => setNewDomainInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddDomain();
                      }
                    }}
                    placeholder="Agregar dominio (ej: idmtechnology.com.pe)"
                    className="flex-1 rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                  <button
                    type="button"
                    onClick={handleAddDomain}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#0052CC]/40 px-3 py-2 text-xs font-medium text-[#0052CC] dark:text-[#579DFF] hover:bg-[#0052CC]/8 transition"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Agregar
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {domains.map((dom) => (
                    <span
                      key={dom}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-2.5 py-1 text-xs font-mono text-[#172B4D] dark:text-[#E2E8F0]"
                    >
                      @{dom}
                      <button
                        type="button"
                        onClick={() => handleRemoveDomain(dom)}
                        aria-label={`Quitar dominio ${dom}`}
                        className="text-[#5E6C84] hover:text-[#DE350B] dark:hover:text-[#F87168]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                  Accesibilidad: si RR.HH. registra un correo con otro dominio distinto, el sistema muestra un aviso preventivo pero permite el alta sin bloquearlo.
                </p>
              </div>

              {/* Clients editor */}
              <div className="space-y-2 pt-1">
                <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                  Clientes finales asignados
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newClientInput}
                    onChange={(e) => setNewClientInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddClient();
                      }
                    }}
                    placeholder="Agregar cliente (ej: Prima AFP)"
                    className="flex-1 rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                  <button
                    type="button"
                    onClick={handleAddClient}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E4E6EB] dark:border-[#38414A] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#F7F8FA] dark:hover:bg-[#2C333A] transition"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Agregar
                  </button>
                </div>
                {clients.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {clients.map((cl) => (
                      <span
                        key={cl}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-2.5 py-1 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                      >
                        {cl}
                        <button
                          type="button"
                          onClick={() => handleRemoveClient(cl)}
                          aria-label={`Quitar cliente ${cl}`}
                          className="text-[#5E6C84] hover:text-[#DE350B] dark:hover:text-[#F87168]"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Block 2: Manager & HR Contacts */}
            <div className="space-y-3 pt-4 border-t border-[#E4E6EB] dark:border-[#38414A]">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#5E6C84] dark:text-[#8C9BAB] flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[#0052CC] dark:text-[#579DFF]" />
                Contacto titular y RR.HH.
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                    Gerente de Servicio
                  </label>
                  <input
                    type="text"
                    value={managerName}
                    onChange={(e) => setManagerName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                    Correo gerente
                  </label>
                  <input
                    type="email"
                    value={managerEmail}
                    onChange={(e) => setManagerEmail(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                    Teléfono gerente
                  </label>
                  <input
                    type="text"
                    value={managerPhone}
                    onChange={(e) => setManagerPhone(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                    Correo principal RR.HH.
                  </label>
                  <input
                    type="email"
                    value={hrEmail}
                    onChange={(e) => setHrEmail(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
              </div>
            </div>

            {/* Block 3: Plan, Quotas & Validity */}
            <div className="space-y-3 pt-4 border-t border-[#E4E6EB] dark:border-[#38414A]">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#5E6C84] dark:text-[#8C9BAB] flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5 text-[#0052CC] dark:text-[#579DFF]" />
                Plan contratado, cupos y vigencia
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                    Plan comercial
                  </label>
                  <select
                    value={plan}
                    onChange={(e) => handleApplyPlanPreset(e.target.value as SaasPlan)}
                    className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  >
                    {SAAS_PLAN_ORDER.map((id) => (
                      <option key={id} value={id}>
                        {(effectivePlans[id] || SAAS_PLANS[id]).label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                    Tarifa mensual (USD)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={monthlyFeeUsd}
                    onChange={(e) => setMonthlyFeeUsd(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                    {plan === 'freemium' ? 'Fin de prueba' : 'Próxima renovación'}
                  </label>
                  <input
                    type="date"
                    value={validityDate}
                    onChange={(e) => setValidityDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                    Máx. consultores
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={maxConsultants}
                    onChange={(e) => setMaxConsultants(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                    Máx. RR.HH. / Gerentes
                  </label>
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={maxHrUsers}
                      onChange={(e) => setMaxHrUsers(e.target.value)}
                      aria-label="Máximo usuarios RR.HH."
                      className="w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-2.5 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]"
                    />
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={maxManagers}
                      onChange={(e) => setMaxManagers(e.target.value)}
                      aria-label="Máximo gerentes"
                      className="w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-2.5 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                    Máx. clientes finales
                  </label>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={999}
                      disabled={unlimitedClients}
                      value={maxClients}
                      onChange={(e) => setMaxClients(e.target.value)}
                      className="w-20 rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-2.5 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0] disabled:opacity-50"
                    />
                    <label className="inline-flex items-center gap-1.5 text-xs text-[#5E6C84] dark:text-[#8C9BAB] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={unlimitedClients}
                        onChange={(e) => setUnlimitedClients(e.target.checked)}
                      />
                      Ilimitados
                    </label>
                  </div>
                </div>
              </div>
            </div>
            </fieldset>

            {/* Mandatory Audit Reason + Instant Local Summary (Admin Maestro only) */}
            {!readOnly ? (
              <>
                <div className="space-y-2 pt-4 border-t border-[#E4E6EB] dark:border-[#38414A]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                      Motivo del cambio (auditoría maestra) *
                    </label>
                    <button
                      type="button"
                      disabled={pendingChanges.length === 0}
                      onClick={handleDraftReasonLocal}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#0052CC]/30 bg-[#0052CC]/6 dark:bg-[#579DFF]/10 px-2.5 py-1 text-[11px] font-medium text-[#0052CC] dark:text-[#579DFF] hover:bg-[#0052CC]/12 disabled:opacity-45 transition"
                    >
                      <ListChecks className="h-3 w-3" />
                      {pendingChanges.length > 0
                        ? `Resumir cambios (${pendingChanges.length})`
                        : 'Resumir cambios'}
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Ej: Se agrega dominio idmtechnology.com.pe a solicitud de RR.HH. (o pulsa Resumir cambios)"
                    className="w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2.5 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                  {hasDrasticChanges && (
                    <div className="rounded-lg border border-[#0052CC]/25 bg-[#0052CC]/5 dark:bg-[#579DFF]/10 px-3 py-2 text-[11px] text-[#0052CC] dark:text-[#579DFF] flex items-center gap-2">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Cambio de alto impacto (plan, tarifa, estado, cupos o accesos): se pedirá confirmación con Passkey u OTP al guardar.
                      </span>
                    </div>
                  )}
                </div>

                {error && (
                  <p className="text-xs font-medium text-[#DE350B] dark:text-[#F87168]">{error}</p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl border border-[#E4E6EB] dark:border-[#38414A] px-4 py-2 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB] hover:bg-[#F7F8FA] dark:hover:bg-[#2C333A] transition"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0052CC] dark:bg-[#579DFF] px-5 py-2 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition disabled:opacity-50"
                  >
                    {saving ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
                    {saving ? 'Guardando…' : 'Guardar y auditar cambios'}
                  </button>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between gap-2 pt-4 border-t border-[#E4E6EB] dark:border-[#38414A]">
                <span className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                  La edición de consultoras está reservada al Admin Maestro.
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-[#E4E6EB] dark:border-[#38414A] px-4 py-2 text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#F7F8FA] dark:hover:bg-[#2C333A] transition"
                >
                  Cerrar
                </button>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
