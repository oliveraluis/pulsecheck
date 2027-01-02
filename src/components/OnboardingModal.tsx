import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Fingerprint,
  KeyRound,
  Laptop,
  Loader2,
  MapPin,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import {
  canUsePlatformPasskey,
  isMobileDevice,
  verifyOrEnrollTrustedDevice,
} from '../lib/deviceAuth';
import type { EmployeeRecord, PreferredVerification } from '../types';
import { KaypiLogoMark } from './KaypiLogoMark';

export interface OnboardingCompletionPayload {
  defaultSite: string;
  preferredVerification: PreferredVerification;
  dataIssueNote?: string;
}

interface OnboardingModalProps {
  employee: EmployeeRecord;
  tenantId: string;
  tenantName: string;
  siteOptions: string[];
  onComplete: (prefs: OnboardingCompletionPayload) => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  employee,
  tenantId,
  tenantName,
  siteOptions,
  onComplete,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [defaultSite, setDefaultSite] = useState(
    employee.defaultSite || siteOptions[0] || 'Remoto'
  );
  const [preferredVerification, setPreferredVerification] = useState<PreferredVerification>(
    employee.preferredVerification || (isMobileDevice() ? 'device' : 'otp')
  );
  const [reportingIssue, setReportingIssue] = useState(false);
  const [dataIssueNote, setDataIssueNote] = useState('');

  // Optional instant Passkey enrollment on Step 4
  const [passkeySupported, setPasskeySupported] = useState(false);
  const [enrollingPasskey, setEnrollingPasskey] = useState(false);
  const [passkeyEnrolledLabel, setPasskeyEnrolledLabel] = useState('');
  const [passkeyFeedback, setPasskeyFeedback] = useState('');

  useEffect(() => {
    let active = true;
    void canUsePlatformPasskey().then((ok) => {
      if (active) setPasskeySupported(ok);
    });
    return () => {
      active = false;
    };
  }, []);

  const firstName = employee.fullName.split(' ')[0] || 'Hola';

  const handleEnrollPasskeyNow = async () => {
    setEnrollingPasskey(true);
    setPasskeyFeedback('');
    const userKey = (employee.email || employee.anonymizedId).trim().toLowerCase();
    const res = await verifyOrEnrollTrustedDevice({
      tenantId,
      userKey,
      userLabel: employee.fullName,
      action: 'login',
    });
    setEnrollingPasskey(false);
    if (res.ok) {
      setPasskeyEnrolledLabel(res.deviceLabel || 'Este dispositivo');
      setPreferredVerification('device');
    } else {
      setPasskeyFeedback(res.message || 'No se pudo vincular ahora; podrás hacerlo al marcar.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#091E42]/55 dark:bg-black/75 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Bienvenida a Kaypi"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-6 sm:p-8 shadow-[0_20px_50px_rgba(9,30,66,0.16)] dark:shadow-none">
        {/* Progress bar */}
        <div className="flex items-center justify-between text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
          <span className="font-medium">Paso {step} de 4</span>
          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4].map((n) => (
              <span
                key={n}
                className={`h-1.5 w-7 rounded-full transition-colors ${
                  n <= step
                    ? 'bg-[#0052CC] dark:bg-[#579DFF]'
                    : 'bg-[#EBECF0] dark:bg-[#2C333A]'
                }`}
              />
            ))}
          </div>
        </div>

        {/* STEP 1: CALM WELCOME */}
        {step === 1 && (
          <div className="mt-6 space-y-6">
            <div className="space-y-3">
              <KaypiLogoMark size="lg" />
              <div>
                <p className="text-xs font-medium text-[#0052CC] dark:text-[#579DFF]">
                  {tenantName} · {APP_CONFIG.appName}
                </p>
                <h2 className="mt-1 text-2xl font-semibold tracking-tight text-[#172B4D] dark:text-[#F1F5F9]">
                  ¡Hola, {firstName}!
                </h2>
              </div>
              <p className="text-sm leading-relaxed text-[#5E6C84] dark:text-[#9FADBC]">
                Te damos la bienvenida a {APP_CONFIG.appName}. En menos de un minuto dejaremos tu espacio listo para marcar tu jornada cada día.
              </p>
            </div>

            <div className="rounded-xl bg-[#F7F8FA] dark:bg-[#1D2125] border border-[#E4E6EB] dark:border-[#38414A] p-4 space-y-2.5 text-xs text-[#5E6C84] dark:text-[#9FADBC]">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-[#00875A] dark:text-[#4BCE97] shrink-0 mt-0.5" />
                <span>Marca entrada y salida en un toque desde tu celular o laptop.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="h-4 w-4 text-[#00875A] dark:text-[#4BCE97] shrink-0 mt-0.5" />
                <span>Respetamos tu privacidad: nunca rastreamos tu ubicación GPS.</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setStep(2)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0052CC] dark:bg-[#579DFF] py-3 text-sm font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[48px]"
            >
              Comenzar configuración
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* STEP 2: CONFIRM DATA + OPTIONAL HR CORRECTION NOTE */}
        {step === 2 && (
          <div className="mt-6 space-y-5">
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold tracking-tight text-[#172B4D] dark:text-[#F1F5F9]">
                Confirma tus datos
              </h2>
              <p className="text-xs text-[#5E6C84] dark:text-[#9FADBC] leading-relaxed">
                Verifica que la información registrada por {tenantName} sea correcta.
              </p>
            </div>

            <dl className="divide-y divide-[#EBECF0] dark:divide-[#2C333A] rounded-xl border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] text-xs">
              <div className="flex justify-between px-4 py-3 gap-3">
                <dt className="text-[#5E6C84] dark:text-[#8C9BAB]">Nombre</dt>
                <dd className="font-medium text-[#172B4D] dark:text-[#F1F5F9] text-right truncate">
                  {employee.fullName}
                </dd>
              </div>
              <div className="flex justify-between px-4 py-3 gap-3">
                <dt className="text-[#5E6C84] dark:text-[#8C9BAB]">DNI</dt>
                <dd className="font-mono font-medium text-[#172B4D] dark:text-[#F1F5F9]">
                  {employee.dniMasked || employee.dni || '—'}
                </dd>
              </div>
              <div className="flex justify-between px-4 py-3 gap-3">
                <dt className="text-[#5E6C84] dark:text-[#8C9BAB]">Correo</dt>
                <dd className="font-mono text-[#172B4D] dark:text-[#F1F5F9] truncate">
                  {employee.emailMasked || employee.email || '—'}
                </dd>
              </div>
              {(employee.phoneMasked || employee.phone) && (
                <div className="flex justify-between px-4 py-3 gap-3">
                  <dt className="text-[#5E6C84] dark:text-[#8C9BAB]">Teléfono</dt>
                  <dd className="font-mono text-[#172B4D] dark:text-[#F1F5F9]">
                    {employee.phoneMasked || employee.phone}
                  </dd>
                </div>
              )}
              <div className="flex justify-between px-4 py-3 gap-3">
                <dt className="text-[#5E6C84] dark:text-[#8C9BAB]">Cliente / Proyecto</dt>
                <dd className="font-medium text-[#172B4D] dark:text-[#F1F5F9] text-right truncate">
                  {employee.clientName}
                  {employee.project ? ` · ${employee.project}` : ''}
                </dd>
              </div>
            </dl>

            <div>
              <button
                type="button"
                onClick={() => setReportingIssue((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5E6C84] dark:text-[#9FADBC] hover:text-[#0052CC] dark:hover:text-[#579DFF] transition"
              >
                <AlertCircle className="h-3.5 w-3.5" />
                {reportingIssue
                  ? 'Cancelar aviso a RR.HH.'
                  : '¿Hay algún dato por corregir? Avisar a RR.HH.'}
              </button>

              {reportingIssue && (
                <div className="mt-2.5">
                  <input
                    type="text"
                    value={dataIssueNote}
                    onChange={(e) => setDataIssueNote(e.target.value)}
                    placeholder="Ej: Mi teléfono terminó en 4512 o mi cliente actual es otro"
                    className="w-full rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-3.5 py-2.5 text-xs text-[#172B4D] dark:text-[#F1F5F9] min-h-[42px]"
                  />
                  <p className="mt-1 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                    Lo enviaremos a RR.HH. al finalizar; igualmente podrás usar tu cuenta hoy.
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="rounded-xl border border-[#DFE1E6] dark:border-[#38414A] px-4 py-3 text-sm font-medium text-[#5E6C84] dark:text-[#9FADBC] min-h-[46px]"
              >
                Atrás
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="flex-1 rounded-xl bg-[#0052CC] dark:bg-[#579DFF] py-3 text-sm font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[46px]"
              >
                {dataIssueNote.trim() ? 'Enviar aviso y seguir' : 'Todo está correcto'}
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: DEFAULT WORK SITE / MODALITY */}
        {step === 3 && (
          <div className="mt-6 space-y-5">
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold tracking-tight text-[#172B4D] dark:text-[#F1F5F9]">
                Tu modalidad habitual
              </h2>
              <p className="text-xs text-[#5E6C84] dark:text-[#9FADBC] leading-relaxed">
                La dejaremos preseleccionada cada mañana. Podrás cambiarla en un toque cuando lo necesites.
              </p>
            </div>

            <div className="space-y-2">
              {siteOptions.map((site) => {
                const selected = defaultSite === site;
                const Icon = site.toLowerCase().includes('remoto')
                  ? Laptop
                  : site.toLowerCase().includes('cliente')
                    ? MapPin
                    : Building2;
                return (
                  <button
                    key={site}
                    type="button"
                    onClick={() => setDefaultSite(site)}
                    className={`w-full flex items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-left text-sm transition ${
                      selected
                        ? 'border-[#0052CC] dark:border-[#579DFF] bg-[#0052CC]/6 dark:bg-[#579DFF]/12 text-[#0052CC] dark:text-[#579DFF] font-medium'
                        : 'border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] text-[#172B4D] dark:text-[#E2E8F0] hover:border-[#C1C7D0] dark:hover:border-[#4B5563]'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{site}</span>
                    </span>
                    {selected && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="rounded-xl border border-[#DFE1E6] dark:border-[#38414A] px-4 py-3 text-sm font-medium text-[#5E6C84] dark:text-[#9FADBC] min-h-[46px]"
              >
                Atrás
              </button>
              <button
                type="button"
                onClick={() => setStep(4)}
                className="flex-1 rounded-xl bg-[#0052CC] dark:bg-[#579DFF] py-3 text-sm font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[46px]"
              >
                Continuar
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: PREFERRED VERIFICATION + OPTIONAL INSTANT PASSKEY */}
        {step === 4 && (
          <div className="mt-6 space-y-5">
            <div className="space-y-1.5">
              <h2 className="text-xl font-semibold tracking-tight text-[#172B4D] dark:text-[#F1F5F9]">
                Cómo prefieres confirmar tu jornada
              </h2>
              <p className="text-xs text-[#5E6C84] dark:text-[#9FADBC] leading-relaxed">
                Elige el método que te resulte más cómodo para marcar cada día.
              </p>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => setPreferredVerification('device')}
                className={`w-full flex items-start gap-3 rounded-xl border p-4 text-left transition ${
                  preferredVerification === 'device'
                    ? 'border-[#0052CC] dark:border-[#579DFF] bg-[#0052CC]/6 dark:bg-[#579DFF]/12'
                    : 'border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125]'
                }`}
              >
                <Smartphone className="h-5 w-5 text-[#0052CC] dark:text-[#579DFF] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-[#172B4D] dark:text-[#F1F5F9]">
                    Desbloqueo de tu dispositivo
                  </p>
                  <p className="text-xs text-[#5E6C84] dark:text-[#9FADBC]">
                    Huella, Face ID o PIN local en un toque. Ideal si marcas desde tu celular.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPreferredVerification('otp')}
                className={`w-full flex items-start gap-3 rounded-xl border p-4 text-left transition ${
                  preferredVerification === 'otp'
                    ? 'border-[#0052CC] dark:border-[#579DFF] bg-[#0052CC]/6 dark:bg-[#579DFF]/12'
                    : 'border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125]'
                }`}
              >
                <KeyRound className="h-5 w-5 text-[#0052CC] dark:text-[#579DFF] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-[#172B4D] dark:text-[#F1F5F9]">
                    Código de 6 dígitos por correo
                  </p>
                  <p className="text-xs text-[#5E6C84] dark:text-[#9FADBC]">
                    Práctico si trabajas desde computadora o cambias de equipo con frecuencia.
                  </p>
                </div>
              </button>
            </div>

            {preferredVerification === 'device' && passkeySupported && (
              <div className="rounded-xl border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] p-3.5 space-y-2">
                {passkeyEnrolledLabel ? (
                  <p className="flex items-center gap-2 text-xs font-medium text-[#00875A] dark:text-[#4BCE97]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    Dispositivo vinculado: {passkeyEnrolledLabel}
                  </p>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-[#5E6C84] dark:text-[#9FADBC]">
                      ¿Quieres vincular este equipo ahora?
                    </span>
                    <button
                      type="button"
                      disabled={enrollingPasskey}
                      onClick={() => void handleEnrollPasskeyNow()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#0052CC] dark:border-[#579DFF] px-3 py-1.5 text-xs font-medium text-[#0052CC] dark:text-[#579DFF] hover:bg-[#0052CC]/5 transition whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      {enrollingPasskey ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Fingerprint className="h-3.5 w-3.5" />
                      )}
                      Vincular
                    </button>
                  </div>
                )}
                {passkeyFeedback && (
                  <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">{passkeyFeedback}</p>
                )}
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="rounded-xl border border-[#DFE1E6] dark:border-[#38414A] px-4 py-3 text-sm font-medium text-[#5E6C84] dark:text-[#9FADBC] min-h-[46px]"
              >
                Atrás
              </button>
              <button
                type="button"
                onClick={() =>
                  onComplete({
                    defaultSite,
                    preferredVerification,
                    dataIssueNote: dataIssueNote.trim() || undefined,
                  })
                }
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#00875A] dark:bg-[#4BCE97] py-3 text-sm font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[46px]"
              >
                <CheckCircle2 className="h-4 w-4" />
                Entrar a {APP_CONFIG.appName}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
