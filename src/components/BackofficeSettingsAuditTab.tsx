import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  FileText,
  History,
  KeyRound,
  ListChecks,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sliders,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { buildLocalAuditReason } from '../lib/auditSummary';
import { normalizeLegalProvider } from '../lib/legalContract';
import type {
  LegalProviderProfile,
  PlatformAuditCategory,
  PlatformAuditChange,
  PlatformAuditEvent,
  PlatformConfigDoc,
  PlatformSupportAccount,
} from '../types';

interface BackofficeSettingsAuditTabProps {
  config: PlatformConfigDoc;
  auditLogs: PlatformAuditEvent[];
  supportStaff?: PlatformSupportAccount[];
  ownerConfigured?: boolean;
  onSaveConfig: (
    nextConfig: PlatformConfigDoc,
    reason: string,
    changes: PlatformAuditChange[]
  ) => Promise<void>;
  onAddSupportStaff?: (input: {
    fullName: string;
    email: string;
    roleLabel: string;
    phone?: string;
  }) => Promise<void>;
  onToggleSupportStatus?: (staffId: string) => Promise<void>;
  onOpenSecurityModal: () => void;
  onResyncDirectory: () => Promise<void>;
}

const CATEGORY_META: Record<
  PlatformAuditCategory,
  { label: string; colorClass: string }
> = {
  consultora: {
    label: 'Consultora',
    colorClass: 'text-[#0052CC] dark:text-[#579DFF] border-[#0052CC]/25 bg-[#0052CC]/5',
  },
  plan: {
    label: 'Plan comercial',
    colorClass: 'text-[#6554C0] dark:text-[#B8ACF6] border-[#6554C0]/25 bg-[#6554C0]/5',
  },
  pago: {
    label: 'Pago / Vigencia',
    colorClass: 'text-[#00875A] dark:text-[#4BCE97] border-[#00875A]/25 bg-[#00875A]/5',
  },
  contrato: {
    label: 'Contrato NDA',
    colorClass: 'text-[#006644] dark:text-[#4BCE97] border-[#00875A]/30 bg-[#E3FCEF]/60 dark:bg-[#1C3329]/50',
  },
  soporte: {
    label: 'Equipo Soporte',
    colorClass: 'text-[#0747A6] dark:text-[#85B8FF] border-[#0052CC]/30 bg-[#0052CC]/8',
  },
  configuracion: {
    label: 'Configuración',
    colorClass: 'text-[#FF991F] dark:text-[#F5CD47] border-[#FF991F]/30 bg-[#FF991F]/10',
  },
  acceso: {
    label: 'Accesos',
    colorClass: 'text-[#00A3BF] dark:text-[#6CC3E0] border-[#00A3BF]/25 bg-[#00A3BF]/5',
  },
  gobierno: {
    label: 'Gobierno ISO',
    colorClass: 'text-[#5243AA] dark:text-[#B8ACF6] border-[#6554C0]/30 bg-[#6554C0]/8',
  },
  release: {
    label: 'Pase QA → Prod',
    colorClass: 'text-[#0052CC] dark:text-[#579DFF] border-[#0052CC]/30 bg-[#0052CC]/8',
  },
};

function csvEscape(value: string): string {
  const safe = (value || '').replace(/"/g, '""');
  return `"${safe}"`;
}

export const BackofficeSettingsAuditTab: React.FC<BackofficeSettingsAuditTabProps> = ({
  config,
  auditLogs,
  supportStaff = [],
  ownerConfigured,
  onSaveConfig,
  onAddSupportStaff,
  onToggleSupportStatus,
  onOpenSecurityModal,
  onResyncDirectory,
}) => {
  const initialLegal = normalizeLegalProvider(config.legalProvider);
  const [exchangeRate, setExchangeRate] = useState<number>(config.exchangeRate);
  const [igvRatePercent, setIgvRatePercent] = useState<number>(config.igvRatePercent);
  const [defaultTrialDays, setDefaultTrialDays] = useState<number>(config.defaultTrialDays);
  const [siteOptions, setSiteOptions] = useState<string[]>(config.defaultSiteOptions);
  const [siteInput, setSiteInput] = useState('');
  const [legalProvider, setLegalProvider] = useState<LegalProviderProfile>(initialLegal);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  // Support team form state
  const [supName, setSupName] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supRoleLabel, setSupRoleLabel] = useState('Soporte de Pagos');
  const [supPhone, setSupPhone] = useState('');
  const [supSaving, setSupSaving] = useState(false);
  const [supError, setSupError] = useState('');
  const [supSuccess, setSupSuccess] = useState('');

  const [resyncing, setResyncing] = useState(false);
  const [resyncDone, setResyncDone] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | PlatformAuditCategory>('all');

  const handleAddSite = () => {
    const clean = siteInput.trim();
    if (!clean) return;
    if (siteOptions.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setSiteInput('');
      return;
    }
    setSiteOptions((prev) => [...prev, clean].slice(0, 12));
    setSiteInput('');
  };

  const handleRemoveSite = (site: string) => {
    if (siteOptions.length <= 1) return;
    setSiteOptions((prev) => prev.filter((s) => s !== site));
  };

  const computedDiffs = useMemo<PlatformAuditChange[]>(() => {
    const diffs: PlatformAuditChange[] = [];
    const baseLegal = normalizeLegalProvider(config.legalProvider);
    if (Number(exchangeRate.toFixed(2)) !== Number(config.exchangeRate.toFixed(2))) {
      diffs.push({
        field: 'Tipo de cambio USD→PEN',
        before: `S/ ${config.exchangeRate.toFixed(2)}`,
        after: `S/ ${exchangeRate.toFixed(2)}`,
      });
    }
    if (Math.round(igvRatePercent) !== Math.round(config.igvRatePercent)) {
      diffs.push({
        field: 'IGV (%)',
        before: `${config.igvRatePercent}%`,
        after: `${igvRatePercent}%`,
      });
    }
    if (Math.round(defaultTrialDays) !== Math.round(config.defaultTrialDays)) {
      diffs.push({
        field: 'Días de prueba Freemium',
        before: `${config.defaultTrialDays} días`,
        after: `${defaultTrialDays} días`,
      });
    }
    if (siteOptions.join(' | ') !== config.defaultSiteOptions.join(' | ')) {
      diffs.push({
        field: 'Sedes predeterminadas',
        before: config.defaultSiteOptions.join(', '),
        after: siteOptions.join(', '),
      });
    }
    if (legalProvider.fullName.trim() !== baseLegal.fullName) {
      diffs.push({ field: 'Titular legal', before: baseLegal.fullName, after: legalProvider.fullName.trim() });
    }
    if (legalProvider.dni.trim() !== baseLegal.dni) {
      diffs.push({ field: 'DNI titular', before: baseLegal.dni, after: legalProvider.dni.trim() });
    }
    if (legalProvider.ruc.trim() !== baseLegal.ruc) {
      diffs.push({ field: 'RUC proveedor', before: baseLegal.ruc, after: legalProvider.ruc.trim() });
    }
    if (legalProvider.address.trim() !== baseLegal.address) {
      diffs.push({ field: 'Domicilio legal', before: baseLegal.address, after: legalProvider.address.trim() });
    }
    if (legalProvider.notificationEmail.trim().toLowerCase() !== baseLegal.notificationEmail) {
      diffs.push({
        field: 'Correo legal',
        before: baseLegal.notificationEmail,
        after: legalProvider.notificationEmail.trim().toLowerCase(),
      });
    }
    return diffs;
  }, [exchangeRate, igvRatePercent, defaultTrialDays, siteOptions, legalProvider, config]);

  const handleSubmitConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError('');
    setSavedNotice(false);

    if (computedDiffs.length === 0) {
      setSaveError('No hay cambios pendientes en los parámetros globales.');
      return;
    }
    if (exchangeRate < 1 || exchangeRate > 20) {
      setSaveError('El tipo de cambio debe estar entre 1.00 y 20.00.');
      return;
    }
    if (igvRatePercent < 0 || igvRatePercent > 40) {
      setSaveError('El porcentaje de IGV debe estar entre 0% y 40%.');
      return;
    }
    if (defaultTrialDays < 7 || defaultTrialDays > 90) {
      setSaveError('Los días de prueba deben estar entre 7 y 90.');
      return;
    }
    if (reason.trim().length < 5) {
      setSaveError('Indica un motivo del cambio (o pulsa "Resumir cambios").');
      return;
    }

    setSaving(true);
    try {
      const nextConfig: PlatformConfigDoc = {
        ...config,
        exchangeRate: Number(exchangeRate.toFixed(2)),
        igvRatePercent: Math.round(igvRatePercent),
        defaultTrialDays: Math.round(defaultTrialDays),
        defaultSiteOptions: siteOptions,
        legalProvider: normalizeLegalProvider(legalProvider),
        updatedAtIso: new Date().toISOString(),
      };
      await onSaveConfig(nextConfig, reason.trim(), computedDiffs);
      setReason('');
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      if (err instanceof Error && err.message === 'STEP_UP_CANCELLED') {
        return;
      }
      setSaveError(err instanceof Error ? err.message : 'No se pudo guardar la configuración.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddSupportStaff) return;
    setSupError('');
    setSupSuccess('');
    const cleanName = supName.trim();
    const cleanEmail = supEmail.trim().toLowerCase();
    if (cleanName.length < 3) {
      setSupError('Ingresa el nombre completo del integrante de Soporte.');
      return;
    }
    if (!cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      setSupError('Ingresa un correo electrónico corporativo válido.');
      return;
    }
    setSupSaving(true);
    try {
      await onAddSupportStaff({
        fullName: cleanName,
        email: cleanEmail,
        roleLabel: supRoleLabel.trim() || 'Soporte de Pagos',
        phone: supPhone.trim() || undefined,
      });
      setSupName('');
      setSupEmail('');
      setSupPhone('');
      setSupSuccess(`Operador ${cleanName} autorizado. Ya puede ingresar con su correo y código OTP.`);
      window.setTimeout(() => setSupSuccess(''), 4500);
    } catch (err) {
      if (err instanceof Error && err.message === 'STEP_UP_CANCELLED') {
        return;
      }
      setSupError(err instanceof Error ? err.message : 'No se pudo agregar el operador de soporte.');
    } finally {
      setSupSaving(false);
    }
  };

  const handleResync = async () => {
    setResyncing(true);
    setResyncDone(false);
    try {
      await onResyncDirectory();
      setResyncDone(true);
      window.setTimeout(() => setResyncDone(false), 3500);
    } finally {
      setResyncing(false);
    }
  };

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return auditLogs.filter((ev) => {
      if (categoryFilter !== 'all' && ev.category !== categoryFilter) return false;
      if (!q) return true;
      const hay = [
        ev.targetLabel,
        ev.action,
        ev.reason,
        ev.actorEmail,
        ...ev.changes.map((c) => `${c.field} ${c.before} ${c.after}`),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [auditLogs, categoryFilter, searchQuery]);

  const handleExportAuditCsv = () => {
    const header = ['Fecha', 'Categoria', 'Objetivo', 'Accion', 'Motivo', 'Actor', 'Cambios'];
    const rows = filteredLogs.map((ev) => [
      csvEscape(new Date(ev.timestampIso).toLocaleString('es-PE')),
      csvEscape(CATEGORY_META[ev.category]?.label || ev.category),
      csvEscape(ev.targetLabel),
      csvEscape(ev.action),
      csvEscape(ev.reason),
      csvEscape(ev.actorEmail),
      csvEscape(ev.changes.map((c) => `${c.field}: ${c.before} -> ${c.after}`).join(' | ')),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `kaypi-auditoria-maestra-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-6">
      {/* Top Grid: Global Parameters + Operational Maintenance */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <form
          onSubmit={handleSubmitConfig}
          className="lg:col-span-2 rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-[#0052CC] dark:text-[#579DFF]">
                <Sliders className="h-3.5 w-3.5" />
                <span>Parámetros globales</span>
              </div>
              <h2 className="mt-0.5 text-sm font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                Configuración Maestra sin entrar a Firebase
              </h2>
              <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                Ajusta tipo de cambio, IGV, días de prueba y sedes base directamente desde el Backoffice.
              </p>
            </div>
            {config.updatedAtIso && (
              <span className="text-[11px] font-mono text-[#5E6C84] dark:text-[#8C9BAB] whitespace-nowrap">
                Act. {new Date(config.updatedAtIso).toLocaleDateString('es-PE')}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                Tipo de cambio (USD → PEN)
              </label>
              <input
                type="number"
                step="0.01"
                min={1}
                max={20}
                value={exchangeRate}
                onChange={(e) => setExchangeRate(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]"
              />
              <p className="mt-1 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                Usado en Pagos, Planes y Calculadora.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                IGV incluido (%)
              </label>
              <input
                type="number"
                min={0}
                max={40}
                value={igvRatePercent}
                onChange={(e) => setIgvRatePercent(Number(e.target.value) || 0)}
                className="mt-1 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]"
              />
              <p className="mt-1 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                Perú: 18% incluido en tarifas.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                Días de prueba Freemium
              </label>
              <input
                type="number"
                min={7}
                max={90}
                value={defaultTrialDays}
                onChange={(e) => setDefaultTrialDays(Number(e.target.value) || 30)}
                className="mt-1 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]"
              />
              <p className="mt-1 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                Aplica a nuevas consultoras en piloto.
              </p>
            </div>
          </div>

          {/* Default site options */}
          <div>
            <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
              Sedes / modalidades sugeridas en onboarding
            </label>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {siteOptions.map((site) => (
                <span
                  key={site}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-2.5 py-1 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                >
                  <span>{site}</span>
                  {siteOptions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveSite(site)}
                      aria-label={`Quitar ${site}`}
                      className="text-[#5E6C84] hover:text-[#DE350B] transition"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <input
                type="text"
                value={siteInput}
                onChange={(e) => setSiteInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSite();
                  }
                }}
                placeholder="Agregar sede predeterminada (ej: Híbrido — Miraflores)"
                className="flex-1 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
              />
              <button
                type="button"
                onClick={handleAddSite}
                className="inline-flex items-center gap-1 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar
              </button>
            </div>
          </div>

          {/* Legal Provider Data (Used in Peruvian SaaS + NDA Contracts) */}
          <div className="pt-4 border-t border-[#E4E6EB] dark:border-[#38414A] space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
              <FileText className="h-3.5 w-3.5 text-[#0052CC] dark:text-[#579DFF]" />
              <span>Datos Legales del Proveedor (Contrato SaaS + NDA)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#5E6C84] dark:text-[#9FADBC]">
                  Titular / Razón Legal
                </label>
                <input
                  type="text"
                  value={legalProvider.fullName}
                  onChange={(e) => setLegalProvider((p) => ({ ...p, fullName: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#5E6C84] dark:text-[#9FADBC]">
                    DNI Titular
                  </label>
                  <input
                    type="text"
                    value={legalProvider.dni}
                    onChange={(e) => setLegalProvider((p) => ({ ...p, dni: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5E6C84] dark:text-[#9FADBC]">
                    RUC (11 dígitos)
                  </label>
                  <input
                    type="text"
                    value={legalProvider.ruc}
                    onChange={(e) => setLegalProvider((p) => ({ ...p, ruc: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#5E6C84] dark:text-[#9FADBC]">
                  Domicilio legal (Perú)
                </label>
                <input
                  type="text"
                  value={legalProvider.address}
                  onChange={(e) => setLegalProvider((p) => ({ ...p, address: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#5E6C84] dark:text-[#9FADBC]">
                  Correo oficial de notificaciones contractuales
                </label>
                <input
                  type="email"
                  value={legalProvider.notificationEmail}
                  onChange={(e) =>
                    setLegalProvider((p) => ({ ...p, notificationEmail: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#E2E8F0]"
                />
              </div>
            </div>
          </div>

          {/* Audit reason + Instant Local Summary */}
          <div className="pt-3 border-t border-[#E4E6EB] dark:border-[#38414A] space-y-3">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                  Motivo del cambio (requerido para bitácora maestra) *
                </label>
                <button
                  type="button"
                  disabled={computedDiffs.length === 0}
                  onClick={() => {
                    if (computedDiffs.length === 0) return;
                    setSaveError('');
                    setReason(
                      buildLocalAuditReason({
                        targetLabel: 'Parámetros globales Kaypi',
                        category: 'configuracion',
                        changes: computedDiffs,
                      })
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#0052CC]/30 bg-[#0052CC]/6 dark:bg-[#579DFF]/10 px-2.5 py-1 text-[11px] font-medium text-[#0052CC] dark:text-[#579DFF] hover:bg-[#0052CC]/12 disabled:opacity-45 transition"
                >
                  <ListChecks className="h-3 w-3" />
                  {computedDiffs.length > 0
                    ? `Resumir cambios (${computedDiffs.length})`
                    : 'Resumir cambios'}
                </button>
              </div>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ej: Actualización de tipo de cambio referencial SBS o datos legales (o pulsa Resumir cambios)"
                className="mt-1 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
              />
            </div>

            {saveError && (
              <p className="text-xs text-[#DE350B] dark:text-[#F87168]">{saveError}</p>
            )}
            {savedNotice && (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#00875A] dark:text-[#4BCE97]">
                <Check className="h-3.5 w-3.5" />
                Parámetros actualizados y registrados en la bitácora inmutable.
              </p>
            )}

            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                {computedDiffs.length > 0
                  ? `${computedDiffs.length} ${computedDiffs.length === 1 ? 'cambio listo' : 'cambios listos'} para guardar`
                  : 'Sin modificaciones pendientes'}
              </p>
              <button
                type="submit"
                disabled={saving || computedDiffs.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-xs font-semibold text-white dark:text-[#1D2125] disabled:opacity-45 hover:opacity-95 transition min-h-[38px]"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Settings className="h-3.5 w-3.5" />}
                {saving ? 'Guardando…' : 'Guardar configuración'}
              </button>
            </div>
          </div>
        </form>

        {/* Operational Actions Panel */}
        <aside className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-[#0052CC] dark:text-[#579DFF]">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Operación maestra</span>
              </div>
              <h3 className="mt-0.5 text-sm font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                Herramientas de control
              </h3>
              <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                Acciones rápidas de seguridad y sincronización en la nube.
              </p>
            </div>

            <div className="rounded-xl border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                  Llaves 2FA Director de Plataforma
                </span>
                <span
                  className={`text-[11px] font-medium ${
                    ownerConfigured
                      ? 'text-[#00875A] dark:text-[#4BCE97]'
                      : 'text-[#FF991F] dark:text-[#F5CD47]'
                  }`}
                >
                  {ownerConfigured ? 'Activa' : 'Pendiente'}
                </span>
              </div>
              <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
                Genera o rota tu llave principal y de respaldo offline para proteger el acceso maestro.
              </p>
              <button
                type="button"
                onClick={onOpenSecurityModal}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition"
              >
                <KeyRound className="h-3.5 w-3.5 text-[#0052CC] dark:text-[#579DFF]" />
                Gestionar llaves 2FA
              </button>
            </div>

            <div className="rounded-xl border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                  Índice de accesos multidispositivo
                </span>
                {resyncDone && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#00875A] dark:text-[#4BCE97]">
                    <Check className="h-3 w-3" />
                    Sincronizado
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
                Reconstruye los índices cifrados de correo, DNI, teléfono y dominios de todas las consultoras en Firestore.
              </p>
              <button
                type="button"
                disabled={resyncing}
                onClick={() => void handleResync()}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] disabled:opacity-50 transition"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-[#0052CC] dark:text-[#579DFF] ${resyncing ? 'animate-spin' : ''}`} />
                {resyncing ? 'Sincronizando…' : 'Re-sincronizar directorio ahora'}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[#E4E6EB] dark:border-[#38414A] px-3.5 py-2.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
            Toda edición de consultora, plan comercial, pago o configuración queda bloqueada contra borrado en{' '}
            <span className="font-mono text-[#172B4D] dark:text-[#E2E8F0]">/platformAuditLogs</span>.
          </div>
        </aside>
      </div>

      {/* Internal Kaypi Support Team Management */}
      {onAddSupportStaff && (
        <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-[#0052CC] dark:text-[#579DFF]">
                <Users className="h-3.5 w-3.5" />
                <span>Equipo interno de Kaypi</span>
              </div>
              <h2 className="mt-0.5 text-sm font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                Equipo de Soporte y Pre-revisión de Pagos ({supportStaff.length})
              </h2>
              <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                Los operadores de soporte ingresan con su correo autorizado + código OTP/Passkey. Pueden consultar consultoras y revisar pagos, pero <strong>solo tú emites el dictamen final</strong>.
              </p>
            </div>
          </div>

          <form
            onSubmit={handleAddSupportSubmit}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 rounded-xl border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] p-4"
          >
            <div>
              <label className="block text-[11px] font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                Nombre completo *
              </label>
              <input
                type="text"
                required
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
                placeholder="Ej: Ana Torres"
                className="mt-1 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                Correo autorizado *
              </label>
              <input
                type="email"
                required
                value={supEmail}
                onChange={(e) => setSupEmail(e.target.value)}
                placeholder="soporte@kaypi.pe"
                className="mt-1 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#E2E8F0]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                Cargo operativo
              </label>
              <input
                type="text"
                value={supRoleLabel}
                onChange={(e) => setSupRoleLabel(e.target.value)}
                placeholder="Soporte de Pagos"
                className="mt-1 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                Teléfono (opcional)
              </label>
              <input
                type="text"
                value={supPhone}
                onChange={(e) => setSupPhone(e.target.value)}
                placeholder="+51 999 000 000"
                className="mt-1 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#E2E8F0]"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={supSaving}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0052CC] dark:bg-[#579DFF] px-3.5 py-2 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition disabled:opacity-50 min-h-[34px]"
              >
                <UserPlus className="h-3.5 w-3.5" />
                {supSaving ? 'Autorizando…' : 'Autorizar soporte'}
              </button>
            </div>
          </form>

          {supError && <p className="text-xs text-[#DE350B] dark:text-[#F87168]">{supError}</p>}
          {supSuccess && (
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#00875A] dark:text-[#4BCE97]">
              <Check className="h-3.5 w-3.5" />
              {supSuccess}
            </p>
          )}

          {supportStaff.length === 0 ? (
            <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
              Aún no hay operadores de soporte registrados. Agrega el correo de un colaborador interno para delegar la revisión previa de comprobantes.
            </p>
          ) : (
            <div className="divide-y divide-[#E4E6EB] dark:divide-[#38414A] rounded-xl border border-[#E4E6EB] dark:border-[#38414A] overflow-hidden">
              {supportStaff.map((member) => (
                <div
                  key={member.id}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-[#FFFFFF] dark:bg-[#22272B]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-[#172B4D] dark:text-[#F1F5F9]">
                        {member.fullName}
                      </span>
                      <span className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                        · {member.roleLabel}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-[#5E6C84] dark:text-[#8C9BAB]">
                      {member.emailMasked || member.email}
                      {member.phoneMasked ? ` · ${member.phoneMasked}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`text-[11px] font-medium ${
                        member.status === 'activo'
                          ? 'text-[#00875A] dark:text-[#4BCE97]'
                          : 'text-[#DE350B] dark:text-[#F87168]'
                      }`}
                    >
                      {member.status === 'activo' ? 'Activo' : 'Suspendido'}
                    </span>
                    {onToggleSupportStatus && (
                      <button
                        type="button"
                        onClick={() => void onToggleSupportStatus(member.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] px-2.5 py-1 text-[11px] font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#F7F8FA] dark:hover:bg-[#2C333A] transition"
                      >
                        {member.status === 'activo' ? (
                          <>
                            <UserX className="h-3 w-3 text-[#DE350B] dark:text-[#F87168]" />
                            Suspender
                          </>
                        ) : (
                          <>
                            <UserCheck className="h-3 w-3 text-[#00875A] dark:text-[#4BCE97]" />
                            Reactivar
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Immutable Master Audit Log */}
      <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-[#E4E6EB] dark:border-[#38414A] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-[#0052CC] dark:text-[#579DFF]" />
              <h2 className="text-sm font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                Bitácora Maestra de Auditoría ({filteredLogs.length})
              </h2>
            </div>
            <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
              Registro cronológico inmutable de todos los cambios realizados en consultoras, planes, pagos, contratos, soporte y configuración.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#5E6C84] dark:text-[#8C9BAB] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar consultora, motivo o campo…"
                className="w-56 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] pl-8 pr-3 py-1.5 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | PlatformAuditCategory)}
              className="rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-2.5 py-1.5 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
            >
              <option value="all">Todas las categorías</option>
              <option value="consultora">Consultoras</option>
              <option value="plan">Planes comerciales</option>
              <option value="pago">Pagos / Vigencia</option>
              <option value="contrato">Contratos NDA</option>
              <option value="soporte">Equipo Soporte</option>
              <option value="configuracion">Configuración</option>
              <option value="acceso">Accesos</option>
            </select>

            <button
              type="button"
              onClick={handleExportAuditCsv}
              disabled={filteredLogs.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-1.5 text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] disabled:opacity-40 transition"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar CSV
            </button>
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
            Aún no hay eventos registrados con este filtro. Cada modificación desde el Backoffice se auditará automáticamente aquí.
          </div>
        ) : (
          <div className="divide-y divide-[#E4E6EB] dark:divide-[#38414A] max-h-[520px] overflow-y-auto">
            {filteredLogs.map((ev) => {
              const meta = CATEGORY_META[ev.category] || CATEGORY_META.configuracion;
              return (
                <div key={ev.id} className="px-5 sm:px-6 py-4 space-y-2 hover:bg-[#F7F8FA]/70 dark:hover:bg-[#1D2125]/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${meta.colorClass}`}
                      >
                        {meta.label}
                      </span>
                      <span className="text-xs font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                        {ev.targetLabel}
                      </span>
                      <span className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                        · {ev.action}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] font-mono text-[#5E6C84] dark:text-[#8C9BAB]">
                      <span>{ev.actorEmail}</span>
                      <span>·</span>
                      <span>{new Date(ev.timestampIso).toLocaleString('es-PE')}</span>
                    </div>
                  </div>

                  {ev.reason && (
                    <p className="text-xs text-[#172B4D] dark:text-[#B6C2CF]">
                      <span className="text-[#5E6C84] dark:text-[#8C9BAB]">Motivo:</span> {ev.reason}
                    </p>
                  )}

                  {ev.changes.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {ev.changes.map((c, idx) => (
                        <span
                          key={`${ev.id}_${idx}`}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-2 py-0.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]"
                        >
                          <strong className="text-[#172B4D] dark:text-[#E2E8F0] font-medium">{c.field}:</strong>
                          <span className="line-through opacity-75">{c.before}</span>
                          <span>→</span>
                          <span className="text-[#0052CC] dark:text-[#579DFF] font-medium">{c.after}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
