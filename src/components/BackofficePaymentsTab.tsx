import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FileImage,
  Plus,
  Receipt,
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
  formatPenFromUsd,
  formatUsdExact,
  planPriceUsd,
} from '../lib/saasPlans';
import type {
  BillingCycle,
  ConsultoraTenant,
  PaymentMethod,
  PaymentStatus,
  SaasPlan,
  TenantPayment,
} from '../types';

export interface NewPaymentInput {
  tenantId: string;
  plan: SaasPlan;
  billingCycle: BillingCycle;
  periodLabel: string;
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
  defaultTenantId?: string;
  onCreatePayment: (input: NewPaymentInput) => Promise<void>;
  onUpdatePaymentStatus: (paymentId: string, status: Exclude<PaymentStatus, 'pendiente_verificacion'>) => Promise<void>;
}

export const BackofficePaymentsTab: React.FC<BackofficePaymentsTabProps> = ({
  tenants,
  payments,
  exchangeRate,
  defaultTenantId,
  onCreatePayment,
  onUpdatePaymentStatus,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [showForm, setShowForm] = useState(Boolean(defaultTenantId));
  const [filter, setFilter] = useState<'todos' | PaymentStatus>('todos');
  const [previewPayment, setPreviewPayment] = useState<TenantPayment | null>(null);

  const [tenantId, setTenantId] = useState<string>(defaultTenantId || tenants[0]?.id || '');
  const [plan, setPlan] = useState<SaasPlan>('starter');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('mensual');
  const [corpSeats, setCorpSeats] = useState<number>(CORPORATIVO_DEFAULT_SEATS);
  const [periodLabel, setPeriodLabel] = useState<string>(() =>
    new Date().toLocaleDateString('es-PE', { month: 'long', year: 'numeric' })
  );
  const [amountUsd, setAmountUsd] = useState<string>(String(SAAS_PLANS.starter.monthlyFeeUsd));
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
    const suggested = planPriceUsd(
      nextPlan,
      nextCycle,
      nextPlan === 'corporativo' ? nextSeats : undefined
    );
    setAmountUsd(String(suggested));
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
    if (operationNumber.trim().length < 2) {
      setFormError('Ingresa el número de operación o referencia.');
      return;
    }

    setSaving(true);
    try {
      await onCreatePayment({
        tenantId,
        plan,
        billingCycle,
        periodLabel: periodLabel.trim() || 'Periodo actual',
        consultantCount:
          plan === 'corporativo'
            ? Math.max(CORPORATIVO_BASE_SEATS + 1, corpSeats)
            : SAAS_PLANS[plan].maxConsultants,
        amountUsd: parsedUsd,
        exchangeRate,
        method,
        operationNumber: operationNumber.trim(),
        notes: notes.trim(),
        receiptDataUrl: receiptDataUrl || undefined,
        receiptFileName: receiptFileName || undefined,
        receiptSizeKb: receiptSizeKb || undefined,
        verifyImmediately,
      });
      setOperationNumber('');
      setNotes('');
      setReceiptDataUrl('');
      setReceiptFileName('');
      setReceiptSizeKb(0);
      setVerifyImmediately(false);
      setShowForm(false);
    } catch (err) {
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
    const withReceipt = payments.filter((p) => isSafeReceiptDataUrl(p.receiptDataUrl)).length;
    return { verifiedUsd, pendingCount, withReceipt };
  }, [payments]);

  const filtered = useMemo(() => {
    if (filter === 'todos') return payments;
    return payments.filter((p) => p.status === filter);
  }, [payments, filter]);

  const parsedAmountPreview = Number(amountUsd) || 0;

  return (
    <div className="space-y-6">
      {/* Compact Payment Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Por verificar</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#FF991F] dark:text-[#F5CD47]">
            {stats.pendingCount}
          </p>
          <p className="mt-0.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
            Pendientes de revisión manual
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
        <div className="inline-flex items-center gap-1 rounded-lg bg-[#EBECF0] dark:bg-[#1D2125] p-1 border border-[#DFE1E6] dark:border-[#38414A]">
          {(
            [
              { id: 'todos', label: 'Todos' },
              { id: 'pendiente_verificacion', label: 'Por verificar' },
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

            <div>
              <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                Período cubierto
              </label>
              <input
                type="text"
                value={periodLabel}
                onChange={(e) => setPeriodLabel(e.target.value)}
                placeholder="Ej: Enero 2027"
                className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                Notas internas
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej: Factura emitida, titular de cuenta verificada…"
                className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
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

          <label className="flex items-center gap-2 text-xs text-[#172B4D] dark:text-[#B6C2CF] cursor-pointer">
            <input
              type="checkbox"
              checked={verifyImmediately}
              onChange={(e) => setVerifyImmediately(e.target.checked)}
              className="rounded border-[#DFE1E6] dark:border-[#38414A]"
            />
            Marcar como verificado de inmediato y activar/renovar el plan de la consultora
          </label>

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
                      <td className="py-3.5 px-4 font-medium whitespace-nowrap">
                        <span
                          className={
                            p.status === 'verificado'
                              ? 'text-[#00875A] dark:text-[#4BCE97]'
                              : p.status === 'pendiente_verificacion'
                                ? 'text-[#FF991F] dark:text-[#F5CD47]'
                                : 'text-[#DE350B] dark:text-[#F87168]'
                          }
                        >
                          {p.status === 'verificado'
                            ? 'Verificado'
                            : p.status === 'pendiente_verificacion'
                              ? 'Por verificar'
                              : 'Rechazado'}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-2">
                        {p.status !== 'verificado' && (
                          <button
                            type="button"
                            onClick={() => void onUpdatePaymentStatus(p.id, 'verificado')}
                            className="inline-flex items-center gap-1 rounded-md border border-[#00875A]/40 px-2.5 py-1 text-[11px] font-medium text-[#00875A] dark:text-[#4BCE97] hover:bg-[#00875A]/5 transition"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Verificar
                          </button>
                        )}
                        {p.status === 'pendiente_verificacion' && (
                          <button
                            type="button"
                            onClick={() => void onUpdatePaymentStatus(p.id, 'rechazado')}
                            className="inline-flex items-center gap-1 text-[11px] text-[#DE350B] dark:text-[#F87168] hover:underline"
                          >
                            <XCircle className="h-3 w-3" />
                            Rechazar
                          </button>
                        )}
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
              {previewPayment.status !== 'verificado' && (
                <button
                  type="button"
                  onClick={() => {
                    void onUpdatePaymentStatus(previewPayment.id, 'verificado');
                    setPreviewPayment(null);
                  }}
                  className="rounded-md bg-[#00875A] px-3.5 py-2 text-xs font-semibold text-white"
                >
                  Aprobar y activar plan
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
    </div>
  );
};
