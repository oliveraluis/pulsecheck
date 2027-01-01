import React, { useState } from 'react';
import { Check } from 'lucide-react';
import {
  CORPORATIVO_BASE_SEATS,
  CORPORATIVO_DEFAULT_SEATS,
  CORPORATIVO_EXTRA_SEAT_USD,
  DEFAULT_USD_TO_PEN,
  SAAS_PLANS,
  SAAS_PLAN_ORDER,
  costPerConsultantUsd,
  formatClientsQuota,
  formatPenExactFromUsd,
  formatPenFromUsd,
  formatUsd,
  formatUsdExact,
  planEffectiveMonthlyUsd,
  planPriceUsd,
} from '../lib/saasPlans';
import type { BillingCycle, ConsultoraTenant } from '../types';

interface BackofficePlansTabProps {
  tenants: ConsultoraTenant[];
  exchangeRate: number;
}

export const BackofficePlansTab: React.FC<BackofficePlansTabProps> = ({
  tenants,
  exchangeRate,
}) => {
  const [cycle, setCycle] = useState<BillingCycle>('mensual');
  const [corpSeats, setCorpSeats] = useState<number>(CORPORATIVO_DEFAULT_SEATS);
  const rate = exchangeRate > 0 ? exchangeRate : DEFAULT_USD_TO_PEN;

  const extraSeats = Math.max(0, corpSeats - CORPORATIVO_BASE_SEATS);
  const corpMonthlyUsd = planEffectiveMonthlyUsd('corporativo', cycle, corpSeats);
  const corpUnitUsd = costPerConsultantUsd('corporativo', cycle, corpSeats);
  const corpTotalUsd = planPriceUsd('corporativo', cycle, corpSeats);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
            Escalera comercial de 5 planes SaaS
          </h2>
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
            Precios con IGV (18%) ya incluido · TC ref. S/ {rate.toFixed(2)} · RR.HH. y Gerente incluidos con tope por plan sin descontar cupo de consultores
          </p>
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg bg-[#EBECF0] dark:bg-[#1D2125] p-1 border border-[#DFE1E6] dark:border-[#38414A] self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setCycle('mensual')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition whitespace-nowrap shrink-0 ${
              cycle === 'mensual'
                ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#0052CC] dark:text-[#579DFF]'
                : 'text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF]'
            }`}
          >
            Pago mensual
          </button>
          <button
            type="button"
            onClick={() => setCycle('anual')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition whitespace-nowrap shrink-0 ${
              cycle === 'anual'
                ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#0052CC] dark:text-[#579DFF]'
                : 'text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF]'
            }`}
          >
            Anual (-20%)
          </button>
        </div>
      </div>

      {/* 5 Plan Columns */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4 items-stretch">
        {SAAS_PLAN_ORDER.map((planId) => {
          const plan = SAAS_PLANS[planId];
          const isCorp = planId === 'corporativo';
          const monthlyUsd = planEffectiveMonthlyUsd(planId, cycle, isCorp ? corpSeats : undefined);
          const totalUsd = planPriceUsd(planId, cycle, isCorp ? corpSeats : undefined);
          const unitUsd = costPerConsultantUsd(planId, cycle, isCorp ? corpSeats : undefined);
          const tenantCount = tenants.filter((t) => t.plan === planId).length;
          const isHighlight = planId === 'growth';

          return (
            <div
              key={planId}
              className={`rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border p-5 flex flex-col justify-between gap-5 ${
                isHighlight
                  ? 'border-[#0052CC] dark:border-[#579DFF]'
                  : 'border-[#DFE1E6] dark:border-[#38414A]'
              }`}
            >
              <div className="space-y-4">
                <div>
                  <p className="text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                    {plan.audience}
                  </p>
                  <h3 className="mt-1 text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                    {plan.label}
                  </h3>
                </div>

                <div className="pb-4 border-b border-[#DFE1E6] dark:border-[#38414A]">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-2xl font-semibold tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                      {formatUsd(monthlyUsd)}
                    </span>
                    <span className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                      {planId === 'freemium' ? 'USD · 30d' : '/ mes'}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[11px] tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                    {planId === 'freemium'
                      ? 'S/ 0 · Gancho comercial'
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
                      Base $449 + ${CORPORATIVO_EXTRA_SEAT_USD.toFixed(2)}/extra ({corpSeats} cons.)
                    </p>
                  )}
                </div>

                <ul className="space-y-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]">
                  {plan.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="h-3.5 w-3.5 text-[#00875A] dark:text-[#4BCE97] shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-3 border-t border-[#DFE1E6] dark:border-[#38414A] flex items-center justify-between gap-2 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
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
      <section className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1 max-w-md">
          <h3 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
            Estimador rápido · Plan Corporativo (251 a 1,000 consultores)
          </h3>
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
            Base $449/mes (250 incluidos) + ${CORPORATIVO_EXTRA_SEAT_USD.toFixed(2)} por consultor adicional · IGV 18% ya incluido.
          </p>
        </div>

        <div className="flex-1 max-w-sm space-y-1.5">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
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
          <div className="text-xl font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
            {formatUsdExact(corpMonthlyUsd)} <span className="text-xs font-normal text-[#5E6C84] dark:text-[#8C9BAB]">USD/mes</span>
          </div>
          <div className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
            ~{formatPenFromUsd(corpMonthlyUsd, rate)}/mes · {formatUsdExact(corpUnitUsd)}/cons.
            {cycle === 'anual' ? ` · ${formatUsd(corpTotalUsd)}/año` : ''}
          </div>
        </div>
      </section>

      {/* Concrete Comparison Matrix */}
      <section className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#DFE1E6] dark:border-[#38414A]">
          <h3 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
            Matriz exacta de cupos y costo por consultor
          </h3>
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
            Valores con IGV (18%) incluido aplicados en vivo en el alta de consultoras, pagos y límites operativos.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/60 dark:bg-[#1D2125]/60 font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                <th className="py-2.5 px-6 whitespace-nowrap">Concepto</th>
                {SAAS_PLAN_ORDER.map((id) => (
                  <th key={id} className="py-2.5 px-4 whitespace-nowrap text-right">
                    {SAAS_PLANS[id].label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFE1E6] dark:divide-[#38414A]">
              <tr>
                <td className="py-3 px-6 font-medium text-[#172B4D] dark:text-[#B6C2CF]">Consultores (sin RR.HH. / Gerente)</td>
                {SAAS_PLAN_ORDER.map((id) => (
                  <td key={id} className="py-3 px-4 text-right font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                    {id === 'corporativo' ? `251–500+ (${corpSeats})` : `Hasta ${SAAS_PLANS[id].maxConsultants}`}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-[#172B4D] dark:text-[#B6C2CF]">Clientes finales</td>
                {SAAS_PLAN_ORDER.map((id) => (
                  <td key={id} className="py-3 px-4 text-right font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                    {formatClientsQuota(SAAS_PLANS[id].maxClients)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-[#172B4D] dark:text-[#B6C2CF]">Usuarios de RR.HH. incluidos</td>
                {SAAS_PLAN_ORDER.map((id) => (
                  <td key={id} className="py-3 px-4 text-right font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                    {SAAS_PLANS[id].maxHrUsers}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-[#172B4D] dark:text-[#B6C2CF]">Gerentes de Servicio incluidos</td>
                {SAAS_PLAN_ORDER.map((id) => (
                  <td key={id} className="py-3 px-4 text-right font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                    {SAAS_PLANS[id].maxManagers}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-[#172B4D] dark:text-[#B6C2CF]">Precio mensual (IGV 18% incl.)</td>
                {SAAS_PLAN_ORDER.map((id) => {
                  const monthly = planEffectiveMonthlyUsd(id, cycle, id === 'corporativo' ? corpSeats : undefined);
                  return (
                    <td key={id} className="py-3 px-4 text-right font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                      {id === 'freemium' ? '$0 (S/ 0)' : `${formatUsd(monthly)} (~${formatPenFromUsd(monthly, rate)})`}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-[#172B4D] dark:text-[#B6C2CF]">Costo aprox. por consultor</td>
                {SAAS_PLAN_ORDER.map((id) => {
                  if (id === 'freemium') {
                    return (
                      <td key={id} className="py-3 px-4 text-right font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                        $0
                      </td>
                    );
                  }
                  const unit = costPerConsultantUsd(id, cycle, id === 'corporativo' ? corpSeats : undefined);
                  return (
                    <td key={id} className="py-3 px-4 text-right font-mono tabular-nums text-[#0052CC] dark:text-[#579DFF]">
                      ~{formatUsdExact(unit)} (~{formatPenExactFromUsd(unit, rate)})
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-[#172B4D] dark:text-[#B6C2CF]">Vigencia inicial</td>
                {SAAS_PLAN_ORDER.map((id) => (
                  <td key={id} className="py-3 px-4 text-right font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                    {SAAS_PLANS[id].trialDays > 0 ? `${SAAS_PLANS[id].trialDays} días` : 'Suscripción'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-[#172B4D] dark:text-[#B6C2CF]">Costo nube ref. / tenant / mes</td>
                {SAAS_PLAN_ORDER.map((id) => (
                  <td key={id} className="py-3 px-4 text-right font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                    ${SAAS_PLANS[id].estimatedCostPerTenantUsd.toFixed(2)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
