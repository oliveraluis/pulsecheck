import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileImage,
  Plus,
  Receipt,
  ShieldCheck,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  isSafeReceiptDataUrl,
  validateAndCompressReceipt,
} from '../lib/receiptImage';
import {
  CORPORATIVO_BASE_SEATS,
  CORPORATIVO_DEFAULT_SEATS,
  CORPORATIVO_EXTRA_SEAT_USD,
  PAYMENT_METHOD_LABELS,
  SAAS_PLANS,
  SAAS_PLAN_ORDER,
  computeCoverageEndDate,
  formatPenFromUsd,
  formatPeriodRangeLabel,
  formatUsdExact,
  planPriceUsd,
  todayIsoDateLocal,
  type SaasPlanSpec,
} from '../lib/saasPlans';
import type {
  BillingCycle,
  ConsultoraTenant,
  PaymentMethod,
  PaymentReviewOutcome,
  PaymentStatus,
  SaasPlan,
  TenantPayment,
} from '../types';

export interface NewPaymentInput {
  tenantId: string;
  plan: SaasPlan;
  billingCycle: BillingCycle;
  periodLabel: string;
  periodStartIso?: string;
  periodEndIso?: string;
  consultantCount?: number;
  amountUsd: number;
  exchangeRate: number;
  method: PaymentMethod;
  operationNumber: string;
  notes: string;
  receiptDataUrl?: string;
  receiptFileName?: string;
  receiptSizeKb?: number;
  verifyImmediately: boolean;
}

interface BackofficePaymentsTabProps {
  tenants: ConsultoraTenant[];
  payments: TenantPayment[];
  exchangeRate: number;
  effectivePlans?: Record<SaasPlan, SaasPlanSpec>;
  defaultTenantId?: string;
  isSupportMode?: boolean;
  onCreatePayment: (input: NewPaymentInput) => Promise<void>;
  onReviewPayment?: (
    paymentId: string,
    outcome: PaymentReviewOutcome,
    reviewNote: string
  ) => Promise<void>;
  onUpdatePaymentStatus: (paymentId: string, status: 'verificado' | 'rechazado') => Promise<void>;
}

export const BackofficePaymentsTab: React.FC<BackofficePaymentsTabProps> = ({
  tenants,
  payments,
  exchangeRate,
  effectivePlans = SAAS_PLANS,
  defaultTenantId,
  isSupportMode = false,
  onCreatePayment,
  onReviewPayment,
  onUpdatePaymentStatus,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [showForm, setShowForm] = useState(Boolean(defaultTenantId));
  const [filter, setFilter] = useState<'todos' | PaymentStatus>('todos');
  const [previewPayment, setPreviewPayment] = useState<TenantPayment | null>(null);

  // Support review modal state
  const [reviewingPayment, setReviewingPayment] = useState<TenantPayment | null>(null);
  const [reviewOutcome, setReviewOutcome] = useState<PaymentReviewOutcome>('conforme');
  const [reviewNote, setReviewNote] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState('');

  const [tenantId, setTenantId] = useState<string>(defaultTenantId || tenants[0]?.id || '');
  const [plan, setPlan] = useState<SaasPlan>('starter');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('mensual');
  const [corpSeats, setCorpSeats] = useState<number>(CORPORATIVO_DEFAULT_SEATS);
  const [periodStartIso, setPeriodStartIso] = useState<string>(() => todayIsoDateLocal());
  const [periodEndIso, setPeriodEndIso] = useState<string>(() =>
    computeCoverageEndDate(todayIsoDateLocal(), 'mensual')
  );
  const [amountUsd, setAmountUsd] = useState<string>(String(effectivePlans.starter.monthlyFeeUsd));
  const [method, setMethod] = useState<PaymentMethod>('transferencia');
  const [operationNumber, setOperationNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [verifyImmediately, setVerifyImmediately] = useState(false);

  const [receiptDataUrl, setReceiptDataUrl] = useState('');
  const [receiptFileName, setReceiptFileName] = useState('');
  const [receiptSizeKb, setReceiptSizeKb] = useState(0);
  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const handlePlanOrCycleChange = (
    nextPlan: SaasPlan,
    nextCycle: BillingCycle,
    nextSeats = corpSeats
  ) => {
    setPlan(nextPlan);
    setBillingCycle(nextCycle);
    setPeriodEndIso(computeCoverageEndDate(periodStartIso, nextCycle));
    const suggested = planPriceUsd(
      nextPlan,
      nextCycle,
      nextPlan === 'corporativo' ? nextSeats : undefined,
      effectivePlans
    );
    setAmountUsd(String(suggested));
  };

  const handleStartDateChange = (nextStart: string) => {
    setPeriodStartIso(nextStart);
    if (nextStart) {
      setPeriodEndIso(computeCoverageEndDate(nextStart, billingCycle));
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setCompressing(true);
    try {
      const result = await validateAndCompressReceipt(file);
      setReceiptDataUrl(result.dataUrl);
      setReceiptFileName(result.fileName);
      setReceiptSizeKb(result.sizeKb);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo procesar la captura.');
      setReceiptDataUrl('');
      setReceiptFileName('');
      setReceiptSizeKb(0);
    } finally {
      setCompressing(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const parsedUsd = Number(amountUsd);
    if (!tenantId) {
      setFormError('Selecciona una consultora.');
      return;
    }
    if (Number.isNaN(parsedUsd) || parsedUsd < 0) {
      setFormError('Ingresa un monto válido en USD.');
      return;
    }
    if (!periodStartIso || !periodEndIso) {
      setFormError('Selecciona las fechas de inicio y fin del período cubierto.');
      return;
    }
    if (periodEndIso < periodStartIso) {
      setFormError('La fecha de fin del período debe ser igual o posterior a la fecha de inicio.');
      return;
    }
    if (operationNumber.trim().length < 2) {
      setFormError('Ingresa el número de operación o referencia.');
      return;
    }

    const formattedRange = formatPeriodRangeLabel(periodStartIso, periodEndIso) || 'Periodo actual';

    setSaving(true);
    try {
      await onCreatePayment({
        tenantId,
        plan,
        billingCycle,
        periodLabel: formattedRange,
        periodStartIso,
        periodEndIso,
        consultantCount:
          plan === 'corporativo'
            ? Math.max(CORPORATIVO_BASE_SEATS + 1, corpSeats)
            : effectivePlans[plan].maxConsultants,
        amountUsd: parsedUsd,
        exchangeRate,
        method,
        operationNumber: operationNumber.trim(),
        notes: notes.trim(),
        receiptDataUrl: receiptDataUrl || undefined,
        receiptFileName: receiptFileName || undefined,
        receiptSizeKb: receiptSizeKb || undefined,
        verifyImmediately: isSupportMode ? false : verifyImmediately,
      });
      setOperationNumber('');
      setNotes('');
      setReceiptDataUrl('');
      setReceiptFileName('');
      setReceiptSizeKb(0);
      setVerifyImmediately(false);
      setShowForm(false);
    } catch (err) {
      if (err instanceof Error && err.message === 'STEP_UP_CANCELLED') {
        return;
      }
      setFormError(err instanceof Error ? err.message : 'No se pudo registrar el pago.');
    } finally {
      setSaving(false);
    }
  };

  const stats = useMemo(() => {
    const verifiedUsd = payments
      .filter((p) => p.status === 'verificado')
      .reduce((sum, p) => sum + Number(p.amountUsd || 0), 0);
    const pendingCount = payments.filter((p) => p.status === 'pendiente_verificacion').length;
    const reviewedCount = payments.filter((p) => p.status === 'revisado_soporte').length;
    const withReceipt = payments.filter((p) => isSafeReceiptDataUrl(p.receiptDataUrl)).length;
    return { verifiedUsd, pendingCount, reviewedCount, withReceipt };
  }, [payments]);

  const handleOpenSupportReview = (p: TenantPayment) => {
    setReviewingPayment(p);
    setReviewOutcome(p.reviewOutcome || 'conforme');
    setReviewNote(p.reviewNote || '');
    setReviewError('');
  };

  const handleSubmitSupportReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingPayment || !onReviewPayment) return;
    if (reviewNote.trim().length < 6) {
      setReviewError('Escribe una nota breve de revisión (mínimo 6 caracteres) para el Admin Maestro.');
      return;
    }
    setReviewBusy(true);
    setReviewError('');
    try {
      await onReviewPayment(reviewingPayment.id, reviewOutcome, reviewNote.trim());
      setReviewingPayment(null);
      setReviewNote('');
    } catch (err) {
      if (err instanceof Error && err.message === 'STEP_UP_CANCELLED') {
        return;
      }
      setReviewError(err instanceof Error ? err.message : 'No se pudo registrar la revisión.');
    } finally {
      setReviewBusy(false);
    }
  };

  const filtered = useMemo(() => {
    if (filter === 'todos') return payments;
    return payments.filter((p) => p.status === filter);
  }, [payments, filter]);

  const parsedAmountPreview = Number(amountUsd) || 0;

  return (
    <div className="space-y-6">
      {isSupportMode && (
        <div className="rounded-xl border border-[#0052CC]/25 dark:border-[#579DFF]/35 bg-[#0052CC]/5 dark:bg-[#579DFF]/10 px-4 py-3 flex items-start gap-3">
          <ShieldCheck className="h-4 w-4 text-[#0052CC] dark:text-[#579DFF] shrink-0 mt-0.5" />
          <p className="text-xs text-[#172B4D] dark:text-[#E2E8F0] leading-relaxed">
            <strong>Flujo de doble validación (Soporte → Admin Maestro):</strong> puedes registrar pagos pendientes y marcar comprobantes como <strong>Revisado por Soporte</strong> (con confirmación OTP/Passkey). El dictamen final de activación o rechazo lo emite únicamente el Admin Maestro.
          </p>
        </div>
      )}

      {/* Compact Payment Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-4">
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Cobros verificados</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#00875A] dark:text-[#4BCE97]">
            {formatUsdExact(stats.verifiedUsd)}
          </p>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
            ~{formatPenFromUsd(stats.verifiedUsd, exchangeRate)} (TC S/ {exchangeRate.toFixed(2)})
          </p>
        </div>

        <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-4">
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Por revisar</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#FF991F] dark:text-[#F5CD47]">
            {stats.pendingCount}
          </p>
          <p className="mt-0.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
            Pendientes de revisión inicial
          </p>
        </div>

        <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-4">
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Revisados por Soporte</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#0052CC] dark:text-[#579DFF]">
            {stats.reviewedCount}
          </p>
          <p className="mt-0.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
            Listos para dictamen final Maestro
          </p>
        </div>

        <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-4">
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Con evidencia adjunta</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
            {stats.withReceipt}
            <span className="text-sm font-normal text-[#5E6C84] dark:text-[#8C9BAB]">
              /{payments.length}
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
            Capturas validadas y comprimidas
          </p>
        </div>
      </div>

      {/* Register Payment Button / Form */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#EBECF0] dark:bg-[#1D2125] p-1 border border-[#DFE1E6] dark:border-[#38414A]">
          {(
            [
              { id: 'todos', label: 'Todos' },
              { id: 'pendiente_verificacion', label: 'Por revisar' },
              {
                id: 'revisado_soporte',
                label:
                  stats.reviewedCount > 0
                    ? `Revisados por Soporte (${stats.reviewedCount})`
                    : 'Revisados por Soporte',
              },
              { id: 'verificado', label: 'Verificados' },
              { id: 'rechazado', label: 'Rechazados' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition whitespace-nowrap shrink-0 ${
                filter === item.id
                  ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#0052CC] dark:text-[#579DFF]'
                  : 'text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setShowForm((p) => !p)}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition whitespace-nowrap shrink-0 min-h-[38px]"
        >
          {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {showForm ? 'Cerrar formulario' : 'Registrar pago'}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#0052CC]/30 dark:border-[#579DFF]/40 p-6 space-y-5"
        >
          <div>
            <h3 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              Registrar pago y evidencia de comprobante
            </h3>
            <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
              Al verificar un pago, la consultora se activa o renueva automáticamente con los cupos del plan seleccionado.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                Consultora *
              </label>
              <select
                value={tenantId}
                onChange={(e) => setTenantId(e.target.value)}
                required
                className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
              >
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({SAAS_PLANS[t.plan].label})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                Plan contratado *
              </label>
              <select
                value={plan}
                onChange={(e) => handlePlanOrCycleChange(e.target.value as SaasPlan, billingCycle)}
                className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
              >
                {SAAS_PLAN_ORDER.filter((p) => p !== 'freemium').map((p) => (
                  <option key={p} value={p}>
                    {SAAS_PLANS[p].label} — {p === 'corporativo' ? '$449 + $1.50/extra' : `$${SAAS_PLANS[p].monthlyFeeUsd}/mes`} (IGV incl.)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                Ciclo de facturación
              </label>
              <select
                value={billingCycle}
                onChange={(e) => handlePlanOrCycleChange(plan, e.target.value as BillingCycle)}
                className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
              >
                <option value="mensual">Mensual (30 días)</option>
                <option value="anual">Anual — 20% dto. (365 días)</option>
              </select>
            </div>

            {plan === 'corporativo' && (
              <div>
                <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                  Consultores contratados (251–5,000)
                </label>
                <input
                  type="number"
                  min={251}
                  max={5000}
                  step={1}
                  value={corpSeats}
                  onChange={(e) => {
                    const next = Math.max(251, Math.min(5000, Number(e.target.value) || 251));
                    setCorpSeats(next);
                    handlePlanOrCycleChange('corporativo', billingCycle, next);
                  }}
                  className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]"
                />
                <p className="mt-1 text-[11px] font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                  $449 + {Math.max(0, corpSeats - CORPORATIVO_BASE_SEATS)} × ${CORPORATIVO_EXTRA_SEAT_USD.toFixed(2)}
                </p>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                Monto en USD (IGV 18% incl.) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={amountUsd}
                onChange={(e) => setAmountUsd(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]"
              />
              <p className="mt-1 text-[11px] font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                Ref. {formatPenFromUsd(parsedAmountPreview, exchangeRate)} · TC S/ {exchangeRate.toFixed(2)} · IGV incl.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                Método de pago
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
              >
                {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                N° de operación / referencia *
              </label>
              <input
                type="text"
                required
                value={operationNumber}
                onChange={(e) => setOperationNumber(e.target.value)}
                placeholder="Ej: BCP-00928172"
                className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF]"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-2">
              <label className="flex items-center gap-1.5 text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                <CalendarDays className="h-3.5 w-3.5 text-[#0052CC] dark:text-[#579DFF]" />
                Período cubierto (inicio y fin) *
              </label>
              <div className="mt-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <span className="block text-[10px] text-[#5E6C84] dark:text-[#8C9BAB] mb-0.5">
                    Desde
                  </span>
                  <input
                    type="date"
                    required
                    value={periodStartIso}
                    onChange={(e) => handleStartDateChange(e.target.value)}
                    className="w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0] min-h-[38px]"
                  />
                </div>
                <div>
                  <span className="block text-[10px] text-[#5E6C84] dark:text-[#8C9BAB] mb-0.5">
                    Hasta
                  </span>
                  <input
                    type="date"
                    required
                    min={periodStartIso}
                    value={periodEndIso}
                    onChange={(e) => setPeriodEndIso(e.target.value)}
                    className="w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0] min-h-[38px]"
                  />
                </div>
              </div>
              {periodStartIso && periodEndIso && (
                <p className="mt-1 text-[11px] font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                  Vigencia formateada: {formatPeriodRangeLabel(periodStartIso, periodEndIso)}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                Notas internas
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej: Factura emitida, cuenta verificada…"
                className="mt-1 sm:mt-[22px] w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0] min-h-[38px]"
              />
            </div>
          </div>

          {/* Receipt Upload Area */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
              Captura de pantalla del comprobante (PNG, JPG o WebP · máx. 5 MB)
            </label>
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileSelected}
                className="hidden"
              />
              <button
                type="button"
                disabled={compressing}
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 rounded-md border border-dashed border-[#0052CC]/50 dark:border-[#579DFF]/50 bg-[#F4F5F7] dark:bg-[#1D2125] px-4 py-3 text-xs font-medium text-[#0052CC] dark:text-[#579DFF] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition min-h-[44px]"
              >
                <Upload className="h-4 w-4" />
                {compressing
                  ? 'Validando y comprimiendo…'
                  : receiptDataUrl
                    ? 'Cambiar captura'
                    : 'Subir captura del pago'}
              </button>

              {isSafeReceiptDataUrl(receiptDataUrl) && (
                <div className="flex items-center gap-3 text-xs text-[#172B4D] dark:text-[#B6C2CF]">
                  <img
                    src={receiptDataUrl}
                    alt="Vista previa del comprobante"
                    className="h-12 w-12 rounded-md object-cover border border-[#DFE1E6] dark:border-[#38414A]"
                  />
                  <div>
                    <div className="font-medium truncate max-w-[200px]">{receiptFileName}</div>
                    <div className="text-[11px] font-mono text-[#5E6C84] dark:text-[#8C9BAB]">
                      {receiptSizeKb} KB comprimida
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setReceiptDataUrl('');
                      setReceiptFileName('');
                      setReceiptSizeKb(0);
                    }}
                    className="text-[#DE350B] dark:text-[#F87168] hover:underline"
                  >
                    Quitar
                  </button>
                </div>
              )}
            </div>
          </div>

          {!isSupportMode ? (
            <label className="flex items-center gap-2 text-xs text-[#172B4D] dark:text-[#B6C2CF] cursor-pointer">
              <input
                type="checkbox"
                checked={verifyImmediately}
                onChange={(e) => setVerifyImmediately(e.target.checked)}
                className="rounded border-[#DFE1E6] dark:border-[#38414A]"
              />
              Marcar como verificado de inmediato y activar/renovar el plan de la consultora
            </label>
          ) : (
            <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
              El pago se guardará como <strong>Por revisar</strong> para que luego puedas emitir tu revisión y el Admin Maestro dé el dictamen final.
            </p>
          )}

          {formError && (
            <p className="text-xs text-[#DE350B] dark:text-[#F87168]">{formError}</p>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] px-4 py-2 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || compressing}
              className="rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-xs font-semibold text-white dark:text-[#1D2125] disabled:opacity-50"
            >
              {saving ? 'Guardando…' : 'Guardar pago'}
            </button>
          </div>
        </form>
      )}

      {/* Payments Table */}
      <section className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/60 dark:bg-[#1D2125]/60 font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                <th className="py-2.5 px-5 whitespace-nowrap">Consultora / Plan</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Método / Operación</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Monto (USD / PEN)</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Comprobante</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Estado</th>
                <th className="py-2.5 px-5 whitespace-nowrap text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFE1E6] dark:divide-[#38414A]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#5E6C84] dark:text-[#8C9BAB]">
                    <Receipt className="mx-auto h-5 w-5 mb-2" />
                    <p>No hay pagos registrados con este filtro.</p>
                    <button
                      type="button"
                      onClick={() => setShowForm(true)}
                      className="mt-2 text-[#0052CC] dark:text-[#579DFF] font-medium hover:underline"
                    >
                      Registrar primer pago
                    </button>
                  </td>
                </tr>
              ) : (
                filtered.map((p) => {
                  const hasReceipt = isSafeReceiptDataUrl(p.receiptDataUrl);
                  return (
                    <tr key={p.id} className="hover:bg-[#F4F5F7]/50 dark:hover:bg-[#2C333A]/50">
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                          {p.tenantName}
                        </div>
                        <div className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                          {SAAS_PLANS[p.plan].label}
                          {p.plan === 'corporativo' && p.consultantCount ? ` (${p.consultantCount} cons.)` : ''}
                          {' · '}
                          {p.billingCycle === 'anual' ? 'Anual' : 'Mensual'} · {p.periodLabel}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-[#172B4D] dark:text-[#B6C2CF]">
                          {PAYMENT_METHOD_LABELS[p.method]}
                        </div>
                        <div className="font-mono text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                          {p.operationNumber}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        <div className="font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                          {formatUsdExact(p.amountUsd)}
                        </div>
                        <div className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                          ~{formatPenFromUsd(p.amountUsd, p.exchangeRate || exchangeRate)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {hasReceipt ? (
                          <button
                            type="button"
                            onClick={() => setPreviewPayment(p)}
                            className="inline-flex items-center gap-1 text-[#0052CC] dark:text-[#579DFF] font-medium hover:underline"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Ver captura
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#5E6C84] dark:text-[#8C9BAB]">
                            <FileImage className="h-3.5 w-3.5" />
                            Sin archivo
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-medium">
                        <div className="whitespace-nowrap">
                          <span
                            className={
                              p.status === 'verificado'
                                ? 'text-[#00875A] dark:text-[#4BCE97]'
                                : p.status === 'revisado_soporte'
                                  ? 'text-[#0052CC] dark:text-[#579DFF]'
                                  : p.status === 'pendiente_verificacion'
                                    ? 'text-[#FF991F] dark:text-[#F5CD47]'
                                    : 'text-[#DE350B] dark:text-[#F87168]'
                            }
                          >
                            {p.status === 'verificado'
                              ? 'Verificado (Final)'
                              : p.status === 'revisado_soporte'
                                ? p.reviewOutcome === 'observado'
                                  ? 'Revisado · Con observación'
                                  : 'Revisado · Conforme'
                                : p.status === 'pendiente_verificacion'
                                  ? 'Por revisar'
                                  : 'Rechazado'}
                          </span>
                        </div>
                        {p.reviewedBy && (
                          <p className="mt-0.5 text-[10px] font-normal text-[#5E6C84] dark:text-[#8C9BAB] max-w-[230px] truncate" title={p.reviewNote || ''}>
                            Soporte ({p.reviewedBy}): {p.reviewNote || 'Revisado'}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-5 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {isSupportMode ? (
                            <>
                              {(p.status === 'pendiente_verificacion' || p.status === 'revisado_soporte') &&
                                onReviewPayment && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenSupportReview(p)}
                                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#0052CC]/35 dark:border-[#579DFF]/40 px-2.5 py-1.5 text-[11px] font-medium text-[#0052CC] dark:text-[#579DFF] hover:bg-[#0052CC]/8 transition min-h-[30px]"
                                  >
                                    <ClipboardCheck className="h-3.5 w-3.5 shrink-0" />
                                    {p.status === 'revisado_soporte' ? 'Actualizar revisión' : 'Revisar pago'}
                                  </button>
                                )}
                              {p.status === 'verificado' && (
                                <span className="text-[11px] text-[#00875A] dark:text-[#4BCE97] font-mono">
                                  Dictamen aprobado
                                </span>
                              )}
                              {p.status === 'rechazado' && (
                                <span className="text-[11px] text-[#DE350B] dark:text-[#F87168] font-mono">
                                  Dictamen rechazado
                                </span>
                              )}
                            </>
                          ) : (
                            <>
                              {p.status !== 'verificado' && (
                                <button
                                  type="button"
                                  onClick={() => void onUpdatePaymentStatus(p.id, 'verificado')}
                                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#00875A]/40 px-2.5 py-1.5 text-[11px] font-medium text-[#00875A] dark:text-[#4BCE97] hover:bg-[#00875A]/8 transition min-h-[30px]"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                  {p.status === 'revisado_soporte' ? 'Dictamen: Aprobar' : 'Verificar'}
                                </button>
                              )}
                              {(p.status === 'pendiente_verificacion' || p.status === 'revisado_soporte') && (
                                <button
                                  type="button"
                                  onClick={() => void onUpdatePaymentStatus(p.id, 'rechazado')}
                                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#DE350B]/30 px-2.5 py-1.5 text-[11px] font-medium text-[#DE350B] dark:text-[#F87168] hover:bg-[#DE350B]/8 transition min-h-[30px]"
                                >
                                  <XCircle className="h-3.5 w-3.5 shrink-0" />
                                  Rechazar
                                </button>
                              )}
                              {p.status === 'verificado' && (
                                <span className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] font-mono tabular-nums">
                                  {p.verifiedAtIso
                                    ? formatPeriodRangeLabel(p.verifiedAtIso.slice(0, 10)).replace(/^Desde\s+/, '')
                                    : 'Confirmado'}
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Receipt Preview Modal */}
      {previewPayment && isSafeReceiptDataUrl(previewPayment.receiptDataUrl) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Comprobante de pago"
        >
          <div className="w-full max-w-2xl rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#DFE1E6] dark:border-[#38414A]">
              <div>
                <h3 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                  Comprobante · {previewPayment.tenantName}
                </h3>
                <p className="text-[11px] font-mono text-[#5E6C84] dark:text-[#8C9BAB]">
                  {previewPayment.operationNumber} · {formatUsdExact(previewPayment.amountUsd)} · {previewPayment.receiptFileName || 'captura.jpg'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPayment(null)}
                className="p-1.5 rounded-md text-[#5E6C84] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A]"
                aria-label="Cerrar vista previa"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4 bg-[#F4F5F7] dark:bg-[#1D2125] flex items-center justify-center max-h-[70vh] overflow-auto">
              <img
                src={previewPayment.receiptDataUrl}
                alt={`Comprobante de pago ${previewPayment.operationNumber}`}
                className="max-h-[64vh] w-auto rounded-md object-contain"
              />
            </div>
            <div className="px-5 py-3 flex items-center justify-end gap-2 border-t border-[#DFE1E6] dark:border-[#38414A]">
              {!isSupportMode && previewPayment.status !== 'verificado' && (
                <button
                  type="button"
                  onClick={() => {
                    void onUpdatePaymentStatus(previewPayment.id, 'verificado');
                    setPreviewPayment(null);
                  }}
                  className="rounded-md bg-[#00875A] px-3.5 py-2 text-xs font-semibold text-white"
                >
                  Dictamen final: Aprobar y activar plan
                </button>
              )}
              {isSupportMode &&
                (previewPayment.status === 'pendiente_verificacion' ||
                  previewPayment.status === 'revisado_soporte') &&
                onReviewPayment && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = previewPayment;
                      setPreviewPayment(null);
                      handleOpenSupportReview(target);
                    }}
                    className="rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-3.5 py-2 text-xs font-semibold text-white dark:text-[#1D2125]"
                  >
                    Emitir revisión de Soporte
                  </button>
                )}
              <button
                type="button"
                onClick={() => setPreviewPayment(null)}
                className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] px-3.5 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Support Payment Review Modal (Maker step — requires OTP/Passkey step-up) */}
      {reviewingPayment && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Revisión de pago por Soporte"
        >
          <form
            onSubmit={handleSubmitSupportReview}
            className="w-full max-w-lg rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#172B4D] dark:text-[#F1F5F9]">
                  Revisión de pago · {reviewingPayment.tenantName}
                </h3>
                <p className="mt-0.5 text-[11px] font-mono text-[#5E6C84] dark:text-[#8C9BAB]">
                  Op. {reviewingPayment.operationNumber} · {formatUsdExact(reviewingPayment.amountUsd)} · {reviewingPayment.periodLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewingPayment(null)}
                className="p-1 rounded-md text-[#5E6C84] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setReviewOutcome('conforme')}
                className={`rounded-xl border p-3 text-left transition ${
                  reviewOutcome === 'conforme'
                    ? 'border-[#00875A] bg-[#E3FCEF]/60 dark:bg-[#1C3329]/50'
                    : 'border-[#E4E6EB] dark:border-[#38414A]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#006644] dark:text-[#4BCE97]">
                  <CheckCircle2 className="h-4 w-4" />
                  Conforme
                </div>
                <p className="mt-1 text-[11px] text-[#5E6C84] dark:text-[#9FADBC]">
                  Monto, operación y voucher coinciden. Listo para aprobación final.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setReviewOutcome('observado')}
                className={`rounded-xl border p-3 text-left transition ${
                  reviewOutcome === 'observado'
                    ? 'border-[#FF991F] bg-[#FFF7E6] dark:bg-[#332B1A]/60'
                    : 'border-[#E4E6EB] dark:border-[#38414A]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#B26A00] dark:text-[#F5CD47]">
                  <AlertTriangle className="h-4 w-4" />
                  Con observación
                </div>
                <p className="mt-1 text-[11px] text-[#5E6C84] dark:text-[#9FADBC]">
                  Diferencia de monto, voucher ilegible o requiere validación extra.
                </p>
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                Nota de revisión para el Admin Maestro *
              </label>
              <textarea
                rows={3}
                required
                value={reviewNote}
                onChange={(e) => {
                  setReviewNote(e.target.value);
                  setReviewError('');
                }}
                placeholder="Ej: Comprobante BCP verificado por $99.00 USD, operación coincide con abono en cuenta."
                className="mt-1 w-full rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#F1F5F9]"
              />
            </div>

            <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
              Al continuar se solicitará confirmación mediante <strong>código OTP o Passkey</strong>. Este paso registra tu revisión sin activar todavía el plan de la consultora.
            </p>

            {reviewError && (
              <p className="text-xs text-[#DE350B] dark:text-[#F87168] font-medium">{reviewError}</p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => setReviewingPayment(null)}
                className="rounded-lg border border-[#DFE1E6] dark:border-[#38414A] px-3.5 py-2 text-xs font-medium text-[#5E6C84] dark:text-[#9FADBC]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={reviewBusy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-xs font-semibold text-white dark:text-[#1D2125] disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {reviewBusy ? 'Confirmando…' : 'Confirmar revisión (OTP / Passkey)'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
