import React, { useMemo } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import {
  DEFAULT_SIMULATOR_CONFIG,
  INFRA_PRESETS,
  SAAS_PLANS,
  calculateCostSimulation,
  formatPenFromUsd,
  formatUsd,
  formatUsdExact,
} from '../lib/saasPlans';
import type { CostSimulatorConfig, InfraPreset } from '../types';

interface BackofficeCostCalculatorTabProps {
  config: CostSimulatorConfig;
  onChange: (next: CostSimulatorConfig) => void;
}

export const BackofficeCostCalculatorTab: React.FC<BackofficeCostCalculatorTabProps> = ({
  config,
  onChange,
}) => {
  const result = useMemo(() => calculateCostSimulation(config), [config]);

  const update = <K extends keyof CostSimulatorConfig>(key: K, value: CostSimulatorConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const applyTeamScenario = (scenario: 'solo' | 'dos_personas' | 'equipo') => {
    if (scenario === 'solo') {
      onChange({
        ...config,
        infraPreset: 'aistudio_free',
        devTeamMonthlyUsd: 0,
        qaSupportMonthlyUsd: 0,
        domainToolsMonthlyUsd: 15,
      });
    } else if (scenario === 'dos_personas') {
      onChange({
        ...config,
        infraPreset: 'render_starter',
        devTeamMonthlyUsd: 1200,
        qaSupportMonthlyUsd: 300,
        domainToolsMonthlyUsd: 40,
      });
    } else {
      onChange({
        ...config,
        infraPreset: 'render_standard',
        devTeamMonthlyUsd: 3200,
        qaSupportMonthlyUsd: 1200,
        domainToolsMonthlyUsd: 120,
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Presets */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
            Calculadora de costos, nube y punto de equilibrio
          </h2>
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
            Proyección con cuotas reales de Firestore (50k lecturas / 20k escrituras gratis al día) y tarifas Render · Referencia en USD y soles PEN.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => applyTeamScenario('solo')}
            className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-1.5 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A]"
          >
            Solo hoy
          </button>
          <button
            type="button"
            onClick={() => applyTeamScenario('dos_personas')}
            className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-1.5 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A]"
          >
            +1 Dev parcial
          </button>
          <button
            type="button"
            onClick={() => applyTeamScenario('equipo')}
            className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-1.5 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A]"
          >
            Equipo completo
          </button>
          <button
            type="button"
            onClick={() => onChange(DEFAULT_SIMULATOR_CONFIG())}
            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF]"
            title="Restablecer valores"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Top Financial Output Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-4">
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">MRR bruto (IGV incl.)</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
            {formatUsd(result.mrrUsd)}
          </p>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
            ~{formatPenFromUsd(result.mrrUsd, config.exchangeRate)} · Neto {formatUsd(result.netRevenueBeforeIgvUsd)}
          </p>
        </div>

        <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-4">
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Costo total mensual</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
            {formatUsd(result.totalCostMonthlyUsd)}
          </p>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
            Nube {formatUsdExact(result.infraMonthlyUsd)} · Equipo {formatUsd(result.teamAndOpsMonthlyUsd)}
          </p>
        </div>

        <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-4">
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Margen neto proyectado</p>
          <p
            className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
              result.netMarginMonthlyUsd >= 0
                ? 'text-[#00875A] dark:text-[#4BCE97]'
                : 'text-[#DE350B] dark:text-[#F87168]'
            }`}
          >
            {result.netMarginMonthlyUsd >= 0 ? '+' : '-'}
            {formatUsd(Math.abs(result.netMarginMonthlyUsd))}
          </p>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
            ~{formatPenFromUsd(result.netMarginMonthlyUsd, config.exchangeRate)} / mes
          </p>
        </div>

        <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-4">
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Punto de equilibrio</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#0052CC] dark:text-[#579DFF]">
            {result.breakEvenPaidTenants}
            <span className="text-xs font-normal text-[#5E6C84] dark:text-[#8C9BAB]"> pagas</span>
          </p>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
            Ticket prom. {formatUsd(result.avgPaidTicketUsd)} · Hoy tienes {result.paidTenants}
          </p>
        </div>
      </div>

      {/* Free Firestore Quota Alert */}
      {result.exceedsFreeFirestore && (
        <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#FF991F]/60 px-5 py-3.5 flex items-start gap-3 text-xs text-[#172B4D] dark:text-[#B6C2CF]">
          <AlertTriangle className="h-4 w-4 text-[#FF991F] dark:text-[#F5CD47] shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Se supera la cuota diaria gratuita de Firestore:</span>{' '}
            con {result.totalConsultants} consultores activos estimamos{' '}
            <span className="font-mono tabular-nums">
              {result.estDailyReads.toLocaleString('es-PE')} lecturas/día
            </span>{' '}
            y{' '}
            <span className="font-mono tabular-nums">
              {result.estDailyWrites.toLocaleString('es-PE')} escrituras/día
            </span>
            . Excedente estimado en plan Blaze:{' '}
            <span className="font-mono tabular-nums font-semibold">
              {formatUsdExact(result.firestoreOverageMonthlyUsd)}/mes
            </span>{' '}
            (~{formatPenFromUsd(result.firestoreOverageMonthlyUsd, config.exchangeRate)}).
          </div>
        </div>
      )}

      {/* Inputs + Breakdown Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-6 space-y-5">
          <h3 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
            1. Consultoras simuladas por plan
          </h3>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {(
              [
                { key: 'freemiumCount', label: 'Freemium ($0)', value: config.freemiumCount },
                { key: 'starterCount', label: `Starter ($${SAAS_PLANS.starter.monthlyFeeUsd})`, value: config.starterCount },
                { key: 'growthCount', label: `Growth ($${SAAS_PLANS.growth.monthlyFeeUsd})`, value: config.growthCount },
                { key: 'enterpriseCount', label: `Scale / Ent. ($${SAAS_PLANS.enterprise.monthlyFeeUsd})`, value: config.enterpriseCount },
                { key: 'corporativoCount', label: `Corp. (${formatUsd(result.corporativoUnitMonthlyUsd)}/c u.)`, value: config.corporativoCount || 0 },
              ] as const
            ).map((field) => (
              <div key={field.key}>
                <label className="block text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                  {field.label}
                </label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  value={field.value}
                  onChange={(e) => update(field.key, Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-sm font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]"
                />
              </div>
            ))}

            <div>
              <label className="block text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                Prom. cons. / Corp.
              </label>
              <input
                type="number"
                min={251}
                max={2000}
                step={10}
                value={config.corporativoAvgConsultants || 350}
                onChange={(e) =>
                  update('corporativoAvgConsultants', Math.max(251, Math.min(2000, Number(e.target.value) || 350)))
                }
                className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-sm font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-[#DFE1E6] dark:border-[#38414A] space-y-3">
            <h3 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              2. Infraestructura y tipo de cambio
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                  Perfil de hosting y base de datos
                </label>
                <select
                  value={config.infraPreset}
                  onChange={(e) => update('infraPreset', e.target.value as InfraPreset)}
                  className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
                >
                  {(Object.keys(INFRA_PRESETS) as InfraPreset[]).map((key) => (
                    <option key={key} value={key}>
                      {INFRA_PRESETS[key].label} (${INFRA_PRESETS[key].baseMonthlyUsd}/mes)
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                  {INFRA_PRESETS[config.infraPreset].description}
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                  Tipo de cambio (S/ por $1)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  max="10"
                  value={config.exchangeRate}
                  onChange={(e) => update('exchangeRate', Math.max(1, Number(e.target.value) || 3.5))}
                  className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]"
                />
                <p className="mt-1 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                  Ref. SUNAT: S/ 3.50
                </p>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-[#DFE1E6] dark:border-[#38414A] space-y-3">
            <h3 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              3. Futuro equipo de desarrollo y operación (USD/mes)
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                  Desarrolladores
                </label>
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={config.devTeamMonthlyUsd}
                  onChange={(e) => update('devTeamMonthlyUsd', Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                  QA / Soporte
                </label>
                <input
                  type="number"
                  min={0}
                  step={50}
                  value={config.qaSupportMonthlyUsd}
                  onChange={(e) => update('qaSupportMonthlyUsd', Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                  Dominio / SaaS
                </label>
                <input
                  type="number"
                  min={0}
                  step={5}
                  value={config.domainToolsMonthlyUsd}
                  onChange={(e) => update('domainToolsMonthlyUsd', Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                  IGV incluido (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={config.taxReservePercent}
                  onChange={(e) => update('taxReservePercent', Math.max(0, Math.min(40, Number(e.target.value) || 0)))}
                  className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Breakdown Table */}
        <div className="lg:col-span-5 rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
            Desglose mensual estimado
          </h3>

          <div className="divide-y divide-[#DFE1E6] dark:divide-[#38414A] text-xs">
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-[#5E6C84] dark:text-[#8C9BAB]">Consultores activos estimados</span>
              <span className="font-mono tabular-nums font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                {result.totalConsultants} usuarios
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-[#5E6C84] dark:text-[#8C9BAB]">Tráfico Firestore proyectado</span>
              <span className="font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                {result.estDailyReads.toLocaleString('es-PE')} L / {result.estDailyWrites.toLocaleString('es-PE')} E día
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-[#5E6C84] dark:text-[#8C9BAB]">Hosting base + excedente Firestore</span>
              <span className="font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                {formatUsdExact(result.infraMonthlyUsd)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-[#5E6C84] dark:text-[#8C9BAB]">Equipo desarrollo + QA/Soporte + dominio</span>
              <span className="font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                {formatUsdExact(result.teamAndOpsMonthlyUsd)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-[#5E6C84] dark:text-[#8C9BAB]">
                Ingreso bruto (IGV {config.taxReservePercent}% incl.)
              </span>
              <span className="font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                {formatUsdExact(result.mrrUsd)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-[#5E6C84] dark:text-[#8C9BAB]">
                IGV contenido (bruto × {config.taxReservePercent}/{100 + config.taxReservePercent})
              </span>
              <span className="font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                -{formatUsdExact(result.igvIncludedMonthlyUsd)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-[#5E6C84] dark:text-[#8C9BAB]">Ingreso neto antes de costos</span>
              <span className="font-mono tabular-nums font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                {formatUsdExact(result.netRevenueBeforeIgvUsd)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-[#5E6C84] dark:text-[#8C9BAB]">Subsidio Freemium por cliente pago</span>
              <span className="font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                {formatUsdExact(result.freeSubsidyPerPaidTenantUsd)}
              </span>
            </div>
            <div className="pt-3 flex items-center justify-between gap-2 font-semibold">
              <span className="text-[#172B4D] dark:text-[#B6C2CF]">Resultado neto mensual</span>
              <div className="text-right font-mono tabular-nums">
                <div
                  className={
                    result.netMarginMonthlyUsd >= 0
                      ? 'text-[#00875A] dark:text-[#4BCE97]'
                      : 'text-[#DE350B] dark:text-[#F87168]'
                  }
                >
                  {formatUsdExact(result.netMarginMonthlyUsd)} USD
                </div>
                <div className="text-[11px] font-normal text-[#5E6C84] dark:text-[#8C9BAB]">
                  ~{formatPenFromUsd(result.netMarginMonthlyUsd, config.exchangeRate)} PEN
                </div>
              </div>
            </div>
          </div>

          <p className="pt-2 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
            Cálculo exacto para Perú: al incluir IGV (18%) en tus tarifas, el impuesto contenido se extrae como bruto × 18 / 118 (~15.25%) sin duplicar descuentos. Con 2–3 consultoras Growth ($199) o 1 Scale / Enterprise ($449) cubres Render + dominio y empiezas a financiar soporte o desarrollo parcial.
          </p>
        </div>
      </div>
    </div>
  );
};
