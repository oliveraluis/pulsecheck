import React, { useState } from 'react';
import { CheckCircle2, KeyRound, MapPin, ShieldCheck, Smartphone } from 'lucide-react';
import { isMobileDevice } from '../lib/deviceAuth';
import type { EmployeeRecord, PreferredVerification } from '../types';

interface OnboardingModalProps {
  employee: EmployeeRecord;
  siteOptions: string[];
  onComplete: (prefs: { defaultSite: string; preferredVerification: PreferredVerification }) => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  employee,
  siteOptions,
  onComplete,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [defaultSite, setDefaultSite] = useState(
    employee.defaultSite || siteOptions[0] || 'Remoto'
  );
  const [preferredVerification, setPreferredVerification] = useState<PreferredVerification>(
    employee.preferredVerification || (isMobileDevice() ? 'device' : 'otp')
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#091E42]/60 dark:bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Onboarding inicial de colaborador"
    >
      <div className="w-full max-w-md rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-6 sm:p-7">
        <div className="flex items-center justify-between text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
          <span className="font-semibold text-[#0052CC] dark:text-[#579DFF]">
            Bienvenida · Paso {step} de 3
          </span>
          <div className="flex items-center gap-1.5">
            {[1, 2, 3].map((n) => (
              <span
                key={n}
                className={`h-1.5 w-6 rounded-full ${
                  n <= step
                    ? 'bg-[#0052CC] dark:bg-[#579DFF]'
                    : 'bg-[#EBECF0] dark:bg-[#2C333A]'
                }`}
              />
            ))}
          </div>
        </div>

        {step === 1 && (
          <div className="mt-5 space-y-4">
            <h2 className="text-lg font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              ¡Hola, {employee.fullName.split(' ')[0]}!
            </h2>
            <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
              Confirma que tus datos cargados por Recursos Humanos sean correctos antes de comenzar.
            </p>
            <dl className="divide-y divide-[#DFE1E6] dark:divide-[#38414A] rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/50 dark:bg-[#1D2125] text-xs">
              <div className="flex justify-between px-3.5 py-2.5">
                <dt className="text-[#5E6C84] dark:text-[#8C9BAB]">DNI</dt>
                <dd className="font-mono font-medium text-[#172B4D] dark:text-[#B6C2CF]">{employee.dni}</dd>
              </div>
              <div className="flex justify-between px-3.5 py-2.5 gap-2">
                <dt className="text-[#5E6C84] dark:text-[#8C9BAB]">Correo</dt>
                <dd className="font-mono text-[#172B4D] dark:text-[#B6C2CF] truncate">{employee.email}</dd>
              </div>
              <div className="flex justify-between px-3.5 py-2.5">
                <dt className="text-[#5E6C84] dark:text-[#8C9BAB]">Teléfono</dt>
                <dd className="font-mono text-[#172B4D] dark:text-[#B6C2CF]">{employee.phone}</dd>
              </div>
              {employee.birthDate && (
                <div className="flex justify-between px-3.5 py-2.5">
                  <dt className="text-[#5E6C84] dark:text-[#8C9BAB]">F. Nacimiento</dt>
                  <dd className="font-mono text-[#172B4D] dark:text-[#B6C2CF]">{employee.birthDate}</dd>
                </div>
              )}
              <div className="flex justify-between px-3.5 py-2.5 gap-2">
                <dt className="text-[#5E6C84] dark:text-[#8C9BAB]">Cliente / Proyecto</dt>
                <dd className="font-medium text-[#172B4D] dark:text-[#B6C2CF] truncate">
                  {employee.clientName} · {employee.project}
                </dd>
              </div>
            </dl>
            <button
              type="button"
              onClick={() => setStep(2)}
              className="w-full rounded-lg bg-[#0052CC] dark:bg-[#579DFF] py-2.5 text-sm font-semibold text-white dark:text-[#1D2125] min-h-[44px]"
            >
              Mis datos son correctos
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="mt-5 space-y-4">
            <h2 className="text-lg font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              Tu modalidad habitual
            </h2>
            <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
              Podrás cambiarla antes de iniciar cada jornada. Nunca rastreamos coordenadas GPS continuas.
            </p>
            <div className="space-y-2">
              {siteOptions.map((site) => {
                const selected = defaultSite === site;
                return (
                  <button
                    key={site}
                    type="button"
                    onClick={() => setDefaultSite(site)}
                    className={`w-full flex items-center gap-3 rounded-lg border px-3.5 py-3 text-left text-sm transition ${
                      selected
                        ? 'border-[#0052CC] dark:border-[#579DFF] bg-[#0052CC]/8 dark:bg-[#579DFF]/15 text-[#0052CC] dark:text-[#579DFF] font-medium'
                        : 'border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/50 dark:bg-[#1D2125] text-[#172B4D] dark:text-[#B6C2CF]'
                    }`}
                  >
                    <MapPin className="h-4 w-4 shrink-0" />
                    <span className="truncate">{site}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="flex-1 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] py-2.5 text-sm font-medium text-[#5E6C84] dark:text-[#8C9BAB] min-h-[44px]"
              >
                Atrás
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="flex-1 rounded-lg bg-[#0052CC] dark:bg-[#579DFF] py-2.5 text-sm font-semibold text-white dark:text-[#1D2125] min-h-[44px]"
              >
                Continuar
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="mt-5 space-y-4">
            <h2 className="text-lg font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              Método de verificación preferido
            </h2>
            <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
              Así confirmarás cada entrada y salida de forma rápida y segura.
            </p>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => setPreferredVerification('device')}
                className={`w-full flex items-start gap-3 rounded-lg border p-3.5 text-left transition ${
                  preferredVerification === 'device'
                    ? 'border-[#0052CC] dark:border-[#579DFF] bg-[#0052CC]/8 dark:bg-[#579DFF]/15'
                    : 'border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/50 dark:bg-[#1D2125]'
                }`}
              >
                <Smartphone className="h-5 w-5 text-[#0052CC] dark:text-[#579DFF] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                    Passkey / Dispositivo confiable (recomendado en móvil)
                  </p>
                  <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                    Usa Face ID, huella o PIN local en 1 toque. Sin pedir permisos GPS.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPreferredVerification('otp')}
                className={`w-full flex items-start gap-3 rounded-lg border p-3.5 text-left transition ${
                  preferredVerification === 'otp'
                    ? 'border-[#0052CC] dark:border-[#579DFF] bg-[#0052CC]/8 dark:bg-[#579DFF]/15'
                    : 'border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/50 dark:bg-[#1D2125]'
                }`}
              >
                <KeyRound className="h-5 w-5 text-[#0052CC] dark:text-[#579DFF] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                    Código OTP (ideal en PC o respaldo)
                  </p>
                  <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                    Recibe un código de 6 dígitos validado en servidor al marcar desde cualquier navegador.
                  </p>
                </div>
              </button>
            </div>

            <p className="flex items-center gap-1.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#00875A] dark:text-[#4BCE97] shrink-0" />
              <span>Cumplimiento Ley N° 29733 · Solo etiquetas de negocio</span>
            </p>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="flex-1 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] py-2.5 text-sm font-medium text-[#5E6C84] dark:text-[#8C9BAB] min-h-[44px]"
              >
                Atrás
              </button>
              <button
                type="button"
                onClick={() => onComplete({ defaultSite, preferredVerification })}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#00875A] dark:bg-[#4BCE97] py-2.5 text-sm font-semibold text-white dark:text-[#1D2125] min-h-[44px]"
              >
                <CheckCircle2 className="h-4 w-4" />
                Empezar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
