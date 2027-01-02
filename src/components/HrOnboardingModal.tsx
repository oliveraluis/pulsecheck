import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  FileSpreadsheet,
  Globe,
  MapPin,
  Plus,
  ShieldCheck,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { downloadEmployeesTemplateExcel } from '../lib/excelImport';
import { isUnlimitedClients, normalizeDomain } from '../lib/saasPlans';
import type { ConsultoraTenant } from '../types';

export type HrOnboardingFinishAction = 'manual_employee' | 'excel_template' | 'dashboard';

interface HrOnboardingModalProps {
  tenant: ConsultoraTenant;
  userDisplayName: string;
  userRoleLabel: string;
  defaultSites: string[];
  onComplete: (
    updates: {
      name: string;
      headquarters: string;
      domains: string[];
      clients: string[];
    },
    nextAction: HrOnboardingFinishAction
  ) => Promise<void>;
  onSkip: () => void;
}

export const HrOnboardingModal: React.FC<HrOnboardingModalProps> = ({
  tenant,
  userDisplayName,
  userRoleLabel,
  defaultSites,
  onComplete,
  onSkip,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [companyName, setCompanyName] = useState(tenant.name);
  const [headquarters, setHeadquarters] = useState(tenant.headquarters || '');
  const [domains, setDomains] = useState<string[]>(
    tenant.domains && tenant.domains.length > 0 ? [...tenant.domains] : []
  );
  const [domainInput, setDomainInput] = useState('');

  const [clients, setClients] = useState<string[]>(
    tenant.clients && tenant.clients.length > 0 ? [...tenant.clients] : []
  );
  const [clientInput, setClientInput] = useState('');
  const [clientError, setClientError] = useState('');
  const [saving, setSaving] = useState(false);

  const firstName = (userDisplayName || 'Equipo').trim().split(/\s+/)[0];
  const unlimitedClients = isUnlimitedClients(tenant.maxClients);

  const handleAddDomain = () => {
    const clean = normalizeDomain(domainInput);
    if (!clean || !clean.includes('.')) return;
    if (!domains.includes(clean)) {
      setDomains((prev) => [...prev, clean].slice(0, 10));
    }
    setDomainInput('');
  };

  const handleRemoveDomain = (dom: string) => {
    if (domains.length <= 1) return;
    setDomains((prev) => prev.filter((d) => d !== dom));
  };

  const handleAddClient = () => {
    setClientError('');
    const clean = clientInput.trim();
    if (!clean) return;
    if (clients.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setClientInput('');
      return;
    }
    if (!unlimitedClients && clients.length >= tenant.maxClients) {
      setClientError(
        `Tu plan actual permite hasta ${tenant.maxClients} ${
          tenant.maxClients === 1 ? 'cliente final' : 'clientes finales'
        }.`
      );
      return;
    }
    setClients((prev) => [...prev, clean]);
    setClientInput('');
  };

  const handleRemoveClient = (cli: string) => {
    if (clients.length <= 1) return;
    setClients((prev) => prev.filter((c) => c !== cli));
  };

  const finishWithAction = async (action: HrOnboardingFinishAction) => {
    setSaving(true);
    try {
      if (action === 'excel_template') {
        downloadEmployeesTemplateExcel();
      }
      await onComplete(
        {
          name: companyName.trim() || tenant.name,
          headquarters: headquarters.trim() || tenant.headquarters,
          domains: domains.length > 0 ? domains : tenant.domains,
          clients: clients.length > 0 ? clients : tenant.clients,
        },
        action
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Bienvenida y configuración inicial de RR.HH."
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Top Progress Bar */}
        <div className="px-6 pt-5 pb-4 border-b border-[#E4E6EB] dark:border-[#38414A] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {[1, 2, 3, 4].map((num) => (
              <span
                key={num}
                className={`h-1.5 rounded-full transition-all ${
                  num === step
                    ? 'w-7 bg-[#0052CC] dark:bg-[#579DFF]'
                    : num < step
                      ? 'w-4 bg-[#00875A] dark:bg-[#4BCE97]'
                      : 'w-4 bg-[#E4E6EB] dark:bg-[#38414A]'
                }`}
              />
            ))}
            <span className="ml-1 text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
              Paso {step} de 4
            </span>
          </div>

          <button
            type="button"
            onClick={onSkip}
            className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0] transition"
          >
            Configurar luego
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {step === 1 && (
            <div className="space-y-5">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0052CC]/10 dark:bg-[#579DFF]/15 text-[#0052CC] dark:text-[#579DFF]">
                <Sparkles className="h-5 w-5" />
              </div>

              <div>
                <p className="text-xs font-medium text-[#0052CC] dark:text-[#579DFF]">
                  {APP_CONFIG.appName} · {userRoleLabel}
                </p>
                <h2 className="mt-1 text-xl font-semibold tracking-tight text-[#172B4D] dark:text-[#E2E8F0]">
                  Hola, {firstName}. Preparamos {tenant.name} en 2 minutos.
                </h2>
                <p className="mt-2 text-sm text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
                  Dejemos listos los dominios de correo y clientes de tu consultora para que tu equipo pueda registrar su jornada sin fricción.
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="rounded-xl bg-[#F7F8FA] dark:bg-[#1D2125] border border-[#E4E6EB] dark:border-[#38414A] p-3.5 flex items-start gap-3">
                  <ShieldCheck className="h-4 w-4 text-[#00875A] dark:text-[#4BCE97] shrink-0 mt-0.5" />
                  <div className="text-xs">
                    <p className="font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                      Sin GPS invasivo · Ley N° 29733
                    </p>
                    <p className="text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                      Tus consultores marcan en 1 botón con código OTP o llave de su dispositivo.
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-[#F7F8FA] dark:bg-[#1D2125] border border-[#E4E6EB] dark:border-[#38414A] p-3.5 flex items-start gap-3">
                  <Globe className="h-4 w-4 text-[#0052CC] dark:text-[#579DFF] shrink-0 mt-0.5" />
                  <div className="text-xs">
                    <p className="font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                      Múltiples dominios sin bloqueos
                    </p>
                    <p className="text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                      Puedes registrar correos corporativos (.pe, .com.pe) o correos asignados por el cliente.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-medium text-[#0052CC] dark:text-[#579DFF]">
                  Datos de tu consultora
                </p>
                <h2 className="mt-1 text-lg font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                  Confirma nombre, sede y dominios de correo
                </h2>
                <p className="mt-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                  Agrega todos los dominios que usa tu equipo (por ejemplo <span className="font-mono">empresa.pe</span> y <span className="font-mono">empresa.com.pe</span>).
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                    Nombre comercial
                  </label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3.5 py-2.5 text-sm text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                    Oficina / Sede principal
                  </label>
                  <input
                    type="text"
                    value={headquarters}
                    onChange={(e) => setHeadquarters(e.target.value)}
                    placeholder="Ej: Oficina Central — San Isidro"
                    className="mt-1 w-full rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3.5 py-2.5 text-sm text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                    Dominios corporativos habilitados
                  </label>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {domains.map((dom) => (
                      <span
                        key={dom}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#0052CC]/25 bg-[#0052CC]/5 dark:bg-[#579DFF]/10 px-2.5 py-1 font-mono text-xs text-[#0052CC] dark:text-[#579DFF]"
                      >
                        <span>@{dom}</span>
                        {domains.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveDomain(dom)}
                            aria-label={`Quitar dominio ${dom}`}
                            className="hover:text-[#DE350B] transition"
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
                      value={domainInput}
                      onChange={(e) => setDomainInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddDomain();
                        }
                      }}
                      placeholder="Ej: idmtechnology.com.pe"
                      className="flex-1 rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3.5 py-2 text-xs font-mono text-[#172B4D] dark:text-[#E2E8F0]"
                    />
                    <button
                      type="button"
                      onClick={handleAddDomain}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Agregar
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                    Si luego registras un correo fuera de esta lista, Kaypi te avisará suavemente pero nunca bloqueará el alta.
                  </p>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-medium text-[#0052CC] dark:text-[#579DFF]">
                  Clientes y sedes
                </p>
                <h2 className="mt-1 text-lg font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                  ¿En qué clientes destaca tu equipo?
                </h2>
                <p className="mt-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                  {unlimitedClients
                    ? 'Tu plan incluye clientes ilimitados.'
                    : `Tu plan actual incluye hasta ${tenant.maxClients} ${
                        tenant.maxClients === 1 ? 'cliente final' : 'clientes finales'
                      }.`}
                </p>
              </div>

              <div>
                <div className="flex flex-wrap gap-1.5">
                  {clients.map((cli) => (
                    <span
                      key={cli}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-1.5 text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]"
                    >
                      <Building2 className="h-3 w-3 text-[#0052CC] dark:text-[#579DFF]" />
                      <span>{cli}</span>
                      {clients.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveClient(cli)}
                          aria-label={`Quitar cliente ${cli}`}
                          className="text-[#5E6C84] hover:text-[#DE350B] transition"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <input
                    type="text"
                    value={clientInput}
                    onChange={(e) => {
                      setClientInput(e.target.value);
                      setClientError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddClient();
                      }
                    }}
                    placeholder="Agregar cliente final (ej: BCP, Interbank…)"
                    className="flex-1 rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3.5 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                  <button
                    type="button"
                    onClick={handleAddClient}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Agregar
                  </button>
                </div>

                {clientError && (
                  <p className="mt-1.5 text-xs text-[#DE350B] dark:text-[#F87168]">{clientError}</p>
                )}
              </div>

              <div className="rounded-xl bg-[#F7F8FA] dark:bg-[#1D2125] border border-[#E4E6EB] dark:border-[#38414A] p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                  <MapPin className="h-3.5 w-3.5 text-[#0052CC] dark:text-[#579DFF]" />
                  <span>Modalidades / sedes listas para marcar</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {defaultSites.slice(0, 6).map((s) => (
                    <span
                      key={s}
                      className="rounded-md border border-[#E4E6EB] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2 py-1 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#00875A]/12 dark:bg-[#4BCE97]/15 text-[#00875A] dark:text-[#4BCE97]">
                <Check className="h-5 w-5" />
              </div>

              <div>
                <p className="text-xs font-medium text-[#00875A] dark:text-[#4BCE97]">
                  Espacio configurado
                </p>
                <h2 className="mt-1 text-xl font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                  ¡{companyName || tenant.name} está listo!
                </h2>
                <p className="mt-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                  Elige cómo prefieres empezar con tu equipo hoy:
                </p>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void finishWithAction('manual_employee')}
                  className="w-full rounded-xl bg-[#0052CC] dark:bg-[#579DFF] p-4 text-left text-white dark:text-[#1D2125] hover:opacity-95 disabled:opacity-50 transition flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <UserPlus className="h-5 w-5 shrink-0" />
                    <div>
                      <p className="text-sm font-semibold">Registrar mi primer colaborador</p>
                      <p className="text-xs opacity-85 mt-0.5">
                        Abre el alta rápida con DNI, correo y cliente asignado.
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </button>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void finishWithAction('excel_template')}
                  className="w-full rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] p-3.5 text-left hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] disabled:opacity-50 transition flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <FileSpreadsheet className="h-4 w-4 text-[#00875A] dark:text-[#4BCE97] shrink-0" />
                    <div>
                      <p className="text-xs font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                        Descargar plantilla Excel para carga masiva
                      </p>
                      <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                        Ideal si tienes más de 5 consultores por importar.
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-[#5E6C84] shrink-0" />
                </button>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void finishWithAction('dashboard')}
                  className="w-full rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-4 py-2.5 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0] transition"
                >
                  Ir directo al panel de gestión
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer navigation for steps 1-3 */}
        {step < 4 && (
          <div className="px-6 py-4 border-t border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA]/60 dark:bg-[#1D2125]/60 flex items-center justify-between gap-3">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep((prev) => (prev - 1) as 1 | 2 | 3 | 4)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3.5 py-2 text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition min-h-[38px]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Atrás
              </button>
            ) : (
              <span />
            )}

            <button
              type="button"
              onClick={() => setStep((prev) => (prev + 1) as 1 | 2 | 3 | 4)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[38px]"
            >
              {step === 1 ? 'Comenzar' : 'Continuar'}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
