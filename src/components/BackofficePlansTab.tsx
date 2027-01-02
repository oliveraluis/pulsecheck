import React, { useMemo, useState } from 'react';
import { Check, History, ListChecks, Pencil, Save, ShieldAlert, X } from 'lucide-react';
import { buildLocalAuditReason } from '../lib/auditSummary';
import {
  CORPORATIVO_BASE_SEATS,
  CORPORATIVO_DEFAULT_SEATS,
  CORPORATIVO_EXTRA_SEAT_USD,
  DEFAULT_USD_TO_PEN,
  SAAS_PLANS,
  SAAS_PLAN_ORDER,
  UNLIMITED_CLIENTS,
  costPerConsultantUsd,
  formatClientsQuota,
  formatPenExactFromUsd,
  formatPenFromUsd,
  formatUsd,
  formatUsdExact,
  isUnlimitedClients,
  planEffectiveMonthlyUsd,
  planPriceUsd,
  type SaasPlanSpec,
} from '../lib/saasPlans';
import type {
  BillingCycle,
  ConsultoraTenant,
  PlanOverride,
  PlatformAuditChange,
  PlatformAuditEvent,
  SaasPlan,
} from '../types';

interface BackofficePlansTabProps {
  tenants: ConsultoraTenant[];
  exchangeRate: number;
  igvRatePercent?: number;
  effectivePlans?: Record<SaasPlan, SaasPlanSpec>;
  planAuditLogs?: PlatformAuditEvent[];
  readOnly?: boolean;
  onSavePlanOverride?: (
    planId: SaasPlan,
    override: PlanOverride,
    reason: string,
    changes: PlatformAuditChange[]
  ) => Promise<void>;
}

export const BackofficePlansTab: React.FC<BackofficePlansTabProps> = ({
  tenants,
  exchangeRate,
  igvRatePercent = 18,
  effectivePlans = SAAS_PLANS,
  planAuditLogs = [],
  readOnly = false,
  onSavePlanOverride,
}) => {
  const [cycle, setCycle] = useState<BillingCycle>('mensual');
  const [corpSeats, setCorpSeats] = useState<number>(CORPORATIVO_DEFAULT_SEATS);
  const rate = exchangeRate > 0 ? exchangeRate : DEFAULT_USD_TO_PEN;

  // Plan editor state
  const [editingPlanId, setEditingPlanId] = useState<SaasPlan | null>(null);
  const [editFeeUsd, setEditFeeUsd] = useState('');
  const [editDiscountPct, setEditDiscountPct] = useState('');
  const [editMaxConsultants, setEditMaxConsultants] = useState('');
  const [editUnlimitedClients, setEditUnlimitedClients] = useState(false);
  const [editMaxClients, setEditMaxClients] = useState('');
  const [editMaxHr, setEditMaxHr] = useState('');
  const [editMaxManagers, setEditMaxManagers] = useState('');
  const [editTrialDays, setEditTrialDays] = useState('');
  const [editExtraSeatUsd, setEditExtraSeatUsd] = useState('');
  const [editReason, setEditReason] = useState('');
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const corpSpec = effectivePlans.corporativo || SAAS_PLANS.corporativo;
  const corpExtraRate = corpSpec.extraConsultantUsd ?? CORPORATIVO_EXTRA_SEAT_USD;
  const extraSeats = Math.max(0, corpSeats - CORPORATIVO_BASE_SEATS);
  const corpMonthlyUsd = planEffectiveMonthlyUsd('corporativo', cycle, corpSeats, effectivePlans);
  const corpUnitUsd = costPerConsultantUsd('corporativo', cycle, corpSeats, effectivePlans);
  const corpTotalUsd = planPriceUsd('corporativo', cycle, corpSeats, effectivePlans);

  const planLogs = useMemo(
    () => planAuditLogs.filter((l) => l.category === 'plan'),
    [planAuditLogs]
  );

  const openEditor = (planId: SaasPlan) => {
    const spec = effectivePlans[planId] || SAAS_PLANS[planId];
    setEditingPlanId(planId);
    setEditFeeUsd(String(spec.monthlyFeeUsd));
    setEditDiscountPct(String(spec.annualDiscountPct));
    setEditMaxConsultants(String(spec.maxConsultants));
    setEditUnlimitedClients(isUnlimitedClients(spec.maxClients));
    setEditMaxClients(isUnlimitedClients(spec.maxClients) ? '10' : String(spec.maxClients));
    setEditMaxHr(String(spec.maxHrUsers));
    setEditMaxManagers(String(spec.maxManagers));
    setEditTrialDays(String(spec.trialDays));
    setEditExtraSeatUsd(String(spec.extraConsultantUsd ?? CORPORATIVO_EXTRA_SEAT_USD));
    setEditReason('');
    setEditError('');
  };

  const pendingPlanChanges = useMemo<PlatformAuditChange[]>(() => {
    if (!editingPlanId) return [];
    const prevSpec = effectivePlans[editingPlanId] || SAAS_PLANS[editingPlanId];
    const nextFee = Math.max(0, Number(editFeeUsd) || 0);
    const nextDiscount = Math.max(0, Math.min(60, Math.round(Number(editDiscountPct) || 0)));
    const nextMaxCons = Math.max(
      1,
      Math.min(10000, Math.round(Number(editMaxConsultants) || prevSpec.maxConsultants))
    );
    const nextMaxClients = editUnlimitedClients
      ? UNLIMITED_CLIENTS
      : Math.max(1, Math.min(10000, Math.round(Number(editMaxClients) || 1)));
    const nextMaxHr = Math.max(1, Math.min(100, Math.round(Number(editMaxHr) || 1)));
    const nextMaxMgr = Math.max(1, Math.min(100, Math.round(Number(editMaxManagers) || 1)));
    const nextTrialDays = Math.max(0, Math.min(365, Math.round(Number(editTrialDays) || 0)));
    const nextExtraUsd =
      editingPlanId === 'corporativo'
        ? Math.max(0, Number(editExtraSeatUsd) || CORPORATIVO_EXTRA_SEAT_USD)
        : undefined;

    const changes: PlatformAuditChange[] = [];
    const diff = (field: string, before: string, after: string) => {
      if (before !== after) changes.push({ field, before, after });
    };

    diff('Precio mensual USD', `$${prevSpec.monthlyFeeUsd}`, `$${nextFee}`);
    diff('Descuento anual', `${prevSpec.annualDiscountPct}%`, `${nextDiscount}%`);
    diff('Tope consultores', String(prevSpec.maxConsultants), String(nextMaxCons));
    diff('Tope clientes', formatClientsQuota(prevSpec.maxClients), formatClientsQuota(nextMaxClients));
    diff('Tope RR.HH.', String(prevSpec.maxHrUsers), String(nextMaxHr));
    diff('Tope Gerentes', String(prevSpec.maxManagers), String(nextMaxMgr));
    if (editingPlanId === 'freemium') {
      diff('Días de prueba', `${prevSpec.trialDays}d`, `${nextTrialDays}d`);
    }
    if (editingPlanId === 'corporativo' && typeof nextExtraUsd === 'number') {
      diff(
        'Tarifa consultor extra',
        `$${(prevSpec.extraConsultantUsd ?? CORPORATIVO_EXTRA_SEAT_USD).toFixed(2)}`,
        `$${nextExtraUsd.toFixed(2)}`
      );
    }
    return changes;
  }, [
    editingPlanId,
    effectivePlans,
    editFeeUsd,
    editDiscountPct,
    editMaxConsultants,
    editUnlimitedClients,
    editMaxClients,
    editMaxHr,
    editMaxManagers,
    editTrialDays,
    editExtraSeatUsd,
  ]);

  const handleDraftPlanReason = () => {
    if (!editingPlanId || pendingPlanChanges.length === 0) return;
    const spec = effectivePlans[editingPlanId] || SAAS_PLANS[editingPlanId];
    setEditError('');
    setEditReason(
      buildLocalAuditReason({
        targetLabel: `Plan ${spec.label}`,
        category: 'plan',
        changes: pendingPlanChanges,
      })
    );
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlanId || !onSavePlanOverride || readOnly) return;
    setEditError('');

    if (pendingPlanChanges.length === 0) {
      setEditError('No hay cambios respecto a la configuración actual del plan.');
      return;
    }

    if (editReason.trim().length < 5) {
      setEditError('Indica el motivo comercial del cambio (o pulsa "Resumir cambios").');
      return;
    }

    const prevSpec = effectivePlans[editingPlanId] || SAAS_PLANS[editingPlanId];
    const nextFee = Math.max(0, Number(editFeeUsd) || 0);
    const nextDiscount = Math.max(0, Math.min(60, Math.round(Number(editDiscountPct) || 0)));
    const nextMaxCons = Math.max(
      1,
      Math.min(10000, Math.round(Number(editMaxConsultants) || prevSpec.maxConsultants))
    );
    const nextMaxClients = editUnlimitedClients
      ? UNLIMITED_CLIENTS
      : Math.max(1, Math.min(10000, Math.round(Number(editMaxClients) || 1)));
    const nextMaxHr = Math.max(1, Math.min(100, Math.round(Number(editMaxHr) || 1)));
    const nextMaxMgr = Math.max(1, Math.min(100, Math.round(Number(editMaxManagers) || 1)));
    const nextTrialDays = Math.max(0, Math.min(365, Math.round(Number(editTrialDays) || 0)));
    const nextExtraUsd =
      editingPlanId === 'corporativo'
        ? Math.max(0, Number(editExtraSeatUsd) || CORPORATIVO_EXTRA_SEAT_USD)
        : undefined;

    setSavingEdit(true);
    try {
      await onSavePlanOverride(
        editingPlanId,
        {
          monthlyFeeUsd: nextFee,
          annualDiscountPct: nextDiscount,
          maxConsultants: nextMaxCons,
          maxClients: nextMaxClients,
          maxHrUsers: nextMaxHr,
          maxManagers: nextMaxMgr,
          trialDays: nextTrialDays,
          ...(typeof nextExtraUsd === 'number' ? { extraConsultantUsd: nextExtraUsd } : {}),
        },
        editReason.trim(),
        pendingPlanChanges
      );
      setEditingPlanId(null);
    } catch (err) {
      if (err instanceof Error && err.message === 'STEP_UP_CANCELLED') {
        return;
      }
      setEditError(err instanceof Error ? err.message : 'No se pudo guardar la modificación.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
            Escalera comercial de 5 planes SaaS
          </h2>
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
            Precios con IGV ({igvRatePercent}%) incluido · TC ref. S/ {rate.toFixed(2)} · Los ajustes comerciales aplican solo a nuevas consultoras y renovaciones futuras.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 rounded-xl bg-[#F0F2F5] dark:bg-[#1D2125] p-1 border border-[#E4E6EB] dark:border-[#38414A] self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setCycle('mensual')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition whitespace-nowrap shrink-0 ${
              cycle === 'mensual'
                ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#0052CC] dark:text-[#579DFF] shadow-xs'
                : 'text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0]'
            }`}
          >
            Pago mensual
          </button>
          <button
            type="button"
            onClick={() => setCycle('anual')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition whitespace-nowrap shrink-0 ${
              cycle === 'anual'
                ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#0052CC] dark:text-[#579DFF] shadow-xs'
                : 'text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0]'
            }`}
          >
            Anual (-20%)
          </button>
        </div>
      </div>

      {/* Inline Plan Editor Panel */}
      {!readOnly && editingPlanId && onSavePlanOverride && (
        <form
          onSubmit={handleSaveEdit}
          className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#0052CC]/40 dark:border-[#579DFF]/40 p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#172B4D] dark:text-[#F1F5F9]">
                Editar plan comercial · {(effectivePlans[editingPlanId] || SAAS_PLANS[editingPlanId]).label}
              </h3>
              <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                Respeto a contratos actuales: solo afectará a nuevas consultoras y próximas renovaciones. Todo cambio queda auditado.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditingPlanId(null)}
              aria-label="Cerrar editor de plan"
              className="p-1.5 rounded-lg text-[#5E6C84] hover:bg-[#F7F8FA] dark:hover:bg-[#2C333A]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                Precio mensual (USD)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={editFeeUsd}
                onChange={(e) => setEditFeeUsd(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                Descuento anual (%)
              </label>
              <input
                type="number"
                min={0}
                max={60}
                value={editDiscountPct}
                onChange={(e) => setEditDiscountPct(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                Tope consultores
              </label>
              <input
                type="number"
                min={1}
                max={10000}
                value={editMaxConsultants}
                onChange={(e) => setEditMaxConsultants(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                Tope clientes finales
              </label>
              <div className="mt-1 flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={999}
                  disabled={editUnlimitedClients}
                  value={editMaxClients}
                  onChange={(e) => setEditMaxClients(e.target.value)}
                  className="w-20 rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-2.5 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0] disabled:opacity-50"
                />
                <label className="inline-flex items-center gap-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editUnlimitedClients}
                    onChange={(e) => setEditUnlimitedClients(e.target.checked)}
                  />
                  Ilim.
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                Tope usuarios RR.HH.
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={editMaxHr}
                onChange={(e) => setEditMaxHr(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                Tope Gerentes
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={editMaxManagers}
                onChange={(e) => setEditMaxManagers(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]"
              />
            </div>

            {editingPlanId === 'freemium' && (
              <div>
                <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                  Días de prueba
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={editTrialDays}
                  onChange={(e) => setEditTrialDays(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]"
                />
              </div>
            )}

            {editingPlanId === 'corporativo' && (
              <div>
                <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                  USD por consultor extra
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.10"
                  value={editExtraSeatUsd}
                  onChange={(e) => setEditExtraSeatUsd(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]"
                />
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                Motivo comercial del cambio (obligatorio para trazabilidad) *
              </label>
              <button
                type="button"
                disabled={pendingPlanChanges.length === 0}
                onClick={handleDraftPlanReason}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#0052CC]/30 bg-[#0052CC]/6 dark:bg-[#579DFF]/10 px-2.5 py-1 text-[11px] font-medium text-[#0052CC] dark:text-[#579DFF] hover:bg-[#0052CC]/12 disabled:opacity-45 transition"
              >
                <ListChecks className="h-3 w-3" />
                {pendingPlanChanges.length > 0
                  ? `Resumir cambios (${pendingPlanChanges.length})`
                  : 'Resumir cambios'}
              </button>
            </div>
            <input
              type="text"
              required
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder="Ej: Ajuste de tarifa Q2 por ampliación de cupo (o pulsa Resumir cambios)"
              className="w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
            />
            <div className="rounded-lg border border-[#0052CC]/25 bg-[#0052CC]/5 dark:bg-[#579DFF]/10 px-3 py-2 text-[11px] text-[#0052CC] dark:text-[#579DFF] flex items-center gap-2">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              <span>
                Cambio comercial crítico: al aplicar se solicitará confirmación con Passkey nativa o código OTP.
              </span>
            </div>
          </div>

          {editError && (
            <p className="text-xs font-medium text-[#DE350B] dark:text-[#F87168]">{editError}</p>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingPlanId(null)}
              className="rounded-xl border border-[#E4E6EB] dark:border-[#38414A] px-3.5 py-2 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-xs font-semibold text-white dark:text-[#1D2125] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {savingEdit ? 'Guardando…' : 'Aplicar y registrar en historial'}
            </button>
          </div>
        </form>
      )}

      {/* 5 Plan Columns */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 items-stretch">
        {SAAS_PLAN_ORDER.map((planId) => {
          const plan = effectivePlans[planId] || SAAS_PLANS[planId];
          const isCorp = planId === 'corporativo';
          const monthlyUsd = planEffectiveMonthlyUsd(
            planId,
            cycle,
            isCorp ? corpSeats : undefined,
            effectivePlans
          );
          const totalUsd = planPriceUsd(
            planId,
            cycle,
            isCorp ? corpSeats : undefined,
            effectivePlans
          );
          const unitUsd = costPerConsultantUsd(
            planId,
            cycle,
            isCorp ? corpSeats : undefined,
            effectivePlans
          );
          const tenantCount = tenants.filter((t) => t.plan === planId).length;
          const isHighlight = planId === 'growth';

          return (
            <div
              key={planId}
              className={`rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border p-5 flex flex-col justify-between gap-5 ${
                isHighlight
                  ? 'border-[#0052CC] dark:border-[#579DFF]'
                  : 'border-[#E4E6EB] dark:border-[#38414A]'
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                      {plan.audience}
                    </p>
                    <h3 className="mt-1 text-base font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                      {plan.label}
                    </h3>
                  </div>
                  {!readOnly && onSavePlanOverride && (
                    <button
                      type="button"
                      onClick={() => openEditor(planId)}
                      title={`Editar ${plan.label}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E4E6EB] dark:border-[#38414A] px-2 py-1 text-[11px] font-medium text-[#5E6C84] dark:text-[#9FADBC] hover:text-[#0052CC] dark:hover:text-[#579DFF] hover:border-[#0052CC]/40 transition shrink-0"
                    >
                      <Pencil className="h-3 w-3" />
                      Editar
                    </button>
                  )}
                </div>

                <div className="pb-4 border-b border-[#E4E6EB] dark:border-[#38414A]">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-2xl font-semibold tabular-nums text-[#172B4D] dark:text-[#F1F5F9]">
                      {formatUsd(monthlyUsd)}
                    </span>
                    <span className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                      {planId === 'freemium' ? `USD · ${plan.trialDays}d` : '/ mes'}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[11px] tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                    {planId === 'freemium'
                      ? 'S/ 0 · Piloto comercial'
                      : cycle === 'anual'
                        ? `~${formatPenFromUsd(monthlyUsd, rate)}/mes · ${formatUsd(totalUsd)}/año`
                        : `~${formatPenFromUsd(monthlyUsd, rate)}/mes · IGV incl.`}
                  </p>
                  {planId !== 'freemium' && (
                    <p className="mt-1 font-mono text-[11px] tabular-nums text-[#0052CC] dark:text-[#579DFF]">
                      ~{formatUsdExact(unitUsd)} / cons. (~{formatPenExactFromUsd(unitUsd, rate)})
                    </p>
                  )}
                  {isCorp && (
                    <p className="mt-1 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                      Base ${plan.monthlyFeeUsd} + ${corpExtraRate.toFixed(2)}/extra ({corpSeats} cons.)
                    </p>
                  )}
                </div>

                <ul className="space-y-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]">
                  {plan.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="h-3.5 w-3.5 text-[#00875A] dark:text-[#4BCE97] shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-3 border-t border-[#E4E6EB] dark:border-[#38414A] flex items-center justify-between gap-2 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                <span className="font-mono tabular-nums whitespace-nowrap">
                  {tenantCount} {tenantCount === 1 ? 'consultora' : 'consultoras'}
                </span>
                <span className="font-mono tabular-nums whitespace-nowrap">
                  Nube ~${plan.estimatedCostPerTenantUsd.toFixed(2)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Interactive Corporativo (500+) Seat Estimator */}
      <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1 max-w-md">
          <h3 className="text-sm font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
            Estimador rápido · Plan Corporativo (251 a 1,000 consultores)
          </h3>
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
            Base ${corpSpec.monthlyFeeUsd}/mes (250 incluidos) + ${corpExtraRate.toFixed(2)} por consultor adicional · IGV {igvRatePercent}% incluido.
          </p>
        </div>

        <div className="flex-1 max-w-sm space-y-1.5">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]">
            <span>Consultores contratados</span>
            <span className="font-semibold text-[#0052CC] dark:text-[#579DFF]">
              {corpSeats} ({extraSeats} extras)
            </span>
          </div>
          <input
            type="range"
            min={251}
            max={1000}
            step={5}
            value={corpSeats}
            onChange={(e) => setCorpSeats(Number(e.target.value))}
            aria-label="Consultores en plan Corporativo"
            className="w-full accent-[#0052CC]"
          />
          <div className="flex justify-between text-[10px] font-mono text-[#5E6C84] dark:text-[#8C9BAB]">
            <span>251</span>
            <span>500</span>
            <span>750</span>
            <span>1,000</span>
          </div>
        </div>

        <div className="text-left lg:text-right font-mono tabular-nums shrink-0">
          <div className="text-xl font-semibold text-[#172B4D] dark:text-[#F1F5F9]">
            {formatUsdExact(corpMonthlyUsd)}{' '}
            <span className="text-xs font-normal text-[#5E6C84] dark:text-[#8C9BAB]">USD/mes</span>
          </div>
          <div className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
            ~{formatPenFromUsd(corpMonthlyUsd, rate)}/mes · {formatUsdExact(corpUnitUsd)}/cons.
            {cycle === 'anual' ? ` · ${formatUsd(corpTotalUsd)}/año` : ''}
          </div>
        </div>
      </section>

      {/* Concrete Comparison Matrix */}
      <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E6EB] dark:border-[#38414A]">
          <h3 className="text-sm font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
            Matriz exacta de cupos y costo por consultor
          </h3>
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
            Valores vigentes aplicados al dar de alta nuevas consultoras y en próximas renovaciones.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125]/60 font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                <th className="py-2.5 px-6 whitespace-nowrap">Concepto</th>
                {SAAS_PLAN_ORDER.map((id) => (
                  <th key={id} className="py-2.5 px-4 whitespace-nowrap text-right">
                    {(effectivePlans[id] || SAAS_PLANS[id]).label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E6EB] dark:divide-[#38414A]">
              <tr>
                <td className="py-3 px-6 font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                  Consultores (sin RR.HH. / Gerente)
                </td>
                {SAAS_PLAN_ORDER.map((id) => (
                  <td key={id} className="py-3 px-4 text-right font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]">
                    {id === 'corporativo'
                      ? `251–500+ (${corpSeats})`
                      : `Hasta ${(effectivePlans[id] || SAAS_PLANS[id]).maxConsultants}`}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                  Clientes finales
                </td>
                {SAAS_PLAN_ORDER.map((id) => (
                  <td key={id} className="py-3 px-4 text-right font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]">
                    {formatClientsQuota((effectivePlans[id] || SAAS_PLANS[id]).maxClients)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                  Usuarios de RR.HH. incluidos
                </td>
                {SAAS_PLAN_ORDER.map((id) => (
                  <td key={id} className="py-3 px-4 text-right font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]">
                    {(effectivePlans[id] || SAAS_PLANS[id]).maxHrUsers}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                  Gerentes de Servicio incluidos
                </td>
                {SAAS_PLAN_ORDER.map((id) => (
                  <td key={id} className="py-3 px-4 text-right font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]">
                    {(effectivePlans[id] || SAAS_PLANS[id]).maxManagers}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                  Precio mensual (IGV {igvRatePercent}% incl.)
                </td>
                {SAAS_PLAN_ORDER.map((id) => {
                  const monthly = planEffectiveMonthlyUsd(
                    id,
                    cycle,
                    id === 'corporativo' ? corpSeats : undefined,
                    effectivePlans
                  );
                  return (
                    <td key={id} className="py-3 px-4 text-right font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]">
                      {id === 'freemium'
                        ? '$0 (S/ 0)'
                        : `${formatUsd(monthly)} (~${formatPenFromUsd(monthly, rate)})`}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                  Costo aprox. por consultor
                </td>
                {SAAS_PLAN_ORDER.map((id) => {
                  if (id === 'freemium') {
                    return (
                      <td key={id} className="py-3 px-4 text-right font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                        $0
                      </td>
                    );
                  }
                  const unit = costPerConsultantUsd(
                    id,
                    cycle,
                    id === 'corporativo' ? corpSeats : undefined,
                    effectivePlans
                  );
                  return (
                    <td key={id} className="py-3 px-4 text-right font-mono tabular-nums text-[#0052CC] dark:text-[#579DFF]">
                      ~{formatUsdExact(unit)} (~{formatPenExactFromUsd(unit, rate)})
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                  Vigencia inicial
                </td>
                {SAAS_PLAN_ORDER.map((id) => {
                  const spec = effectivePlans[id] || SAAS_PLANS[id];
                  return (
                    <td key={id} className="py-3 px-4 text-right font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                      {spec.trialDays > 0 ? `${spec.trialDays} días` : 'Suscripción'}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Immutable Commercial Plan Change History */}
      <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E6EB] dark:border-[#38414A] flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#172B4D] dark:text-[#E2E8F0] flex items-center gap-1.5">
              <History className="h-4 w-4 text-[#0052CC] dark:text-[#579DFF]" />
              Trazabilidad de cambios en planes comerciales
            </h3>
            <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
              Registro inmutable de cada ajuste de precio o cupo con motivo y autor.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
            {planLogs.length} {planLogs.length === 1 ? 'cambio' : 'cambios'}
          </span>
        </div>

        {planLogs.length === 0 ? (
          <div className="px-6 py-8 text-center text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
            Aún no se han registrado modificaciones en los planes comerciales. Pulsa “Editar” en cualquier plan para registrar un ajuste auditado.
          </div>
        ) : (
          <div className="divide-y divide-[#E4E6EB] dark:divide-[#38414A]">
            {planLogs.slice(0, 15).map((log) => (
              <div key={log.id} className="px-6 py-4 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                    {log.targetLabel} · {log.action}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                    {new Date(log.timestampIso).toLocaleString('es-PE')} · {log.actorEmail}
                  </span>
                </div>
                <p className="text-[#172B4D] dark:text-[#E2E8F0]">
                  Motivo: <span className="text-[#5E6C84] dark:text-[#9FADBC]">{log.reason}</span>
                </p>
                {log.changes && log.changes.length > 0 && (
                  <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 font-mono text-[11px] text-[#5E6C84] dark:text-[#9FADBC]">
                    {log.changes.map((c, idx) => (
                      <span key={idx}>
                        <strong className="font-sans font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                          {c.field}:
                        </strong>{' '}
                        {c.before} → <span className="text-[#0052CC] dark:text-[#579DFF]">{c.after}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
