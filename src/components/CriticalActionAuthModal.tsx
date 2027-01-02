import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Fingerprint,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  canUsePlatformPasskey,
  isEmbeddedIframe,
  requestServerLoginOtp,
  verifyOrEnrollTrustedDevice,
  verifyServerLoginOtp,
} from '../lib/deviceAuth';
import type { PlatformAuditChange } from '../types';

export interface CriticalActionDescriptor {
  title: string;
  subtitle: string;
  targetLabel: string;
  severity?: 'high' | 'medium';
  changes?: PlatformAuditChange[];
}

export interface StepUpVerificationMeta {
  method: 'passkey' | 'otp';
  label: string;
}

interface CriticalActionAuthModalProps {
  open: boolean;
  action: CriticalActionDescriptor | null;
  ownerEmail: string;
  onClose: () => void;
  onVerified: (meta: StepUpVerificationMeta) => Promise<void> | void;
}

export const CriticalActionAuthModal: React.FC<CriticalActionAuthModalProps> = ({
  open,
  action,
  ownerEmail,
  onClose,
  onVerified,
}) => {
  const [passkeySupported, setPasskeySupported] = useState<boolean | null>(null);
  const [method, setMethod] = useState<'passkey' | 'otp'>('passkey');
  const [verifyingPasskey, setVerifyingPasskey] = useState(false);

  const [challengeId, setChallengeId] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [maskedDestination, setMaskedDestination] = useState('');
  const [previewCode, setPreviewCode] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [requestingOtp, setRequestingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [executingAction, setExecutingAction] = useState(false);
  const [error, setError] = useState('');

  const inIframe = isEmbeddedIframe();
  const normalizedOwner = (ownerEmail || 'owner@kaypi.pe').trim().toLowerCase();

  useEffect(() => {
    if (!open) return;
    let active = true;
    setError('');
    setChallengeId('');
    setOtpCode('');
    setPreviewCode('');
    setMaskedDestination('');
    setSecondsLeft(0);
    setExecutingAction(false);

    void canUsePlatformPasskey().then((ok) => {
      if (!active) return;
      setPasskeySupported(ok);
      setMethod(ok ? 'passkey' : 'otp');
    });

    return () => {
      active = false;
    };
  }, [open, action]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [secondsLeft]);

  if (!open || !action) return null;

  const finalizeVerification = async (meta: StepUpVerificationMeta) => {
    setExecutingAction(true);
    setError('');
    try {
      await onVerified(meta);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Verificado, pero no se pudo completar la acción.'
      );
      setExecutingAction(false);
    }
  };

  const handlePasskeyConfirm = async () => {
    setError('');
    setVerifyingPasskey(true);
    const res = await verifyOrEnrollTrustedDevice({
      tenantId: 'kaypi_backoffice',
      userKey: normalizedOwner,
      userLabel: normalizedOwner,
      action: 'login',
    });
    setVerifyingPasskey(false);

    if (!res.ok) {
      setError(res.message || 'No se pudo completar la autenticación nativa. Puedes usar OTP.');
      if (res.reason === 'blocked' || res.reason === 'unsupported') {
        setPasskeySupported(false);
        setMethod('otp');
      }
      return;
    }

    await finalizeVerification({
      method: 'passkey',
      label: `Passkey nativa (${res.deviceLabel || 'Dispositivo confiable'})`,
    });
  };

  const handleRequestOtp = async () => {
    setError('');
    setRequestingOtp(true);
    const res = await requestServerLoginOtp({
      tenantId: 'kaypi_backoffice',
      userKey: normalizedOwner,
      email: normalizedOwner,
      userName: 'Administrador Maestro',
    });
    setRequestingOtp(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }
    setChallengeId(res.challengeId);
    setMaskedDestination(res.maskedDestination);
    setPreviewCode(res.previewCode || '');
    setSecondsLeft(res.expiresInSeconds);
    setOtpCode('');
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = otpCode.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) {
      setError('Ingresa el código de 6 dígitos.');
      return;
    }
    setError('');
    setVerifyingOtp(true);
    const res = await verifyServerLoginOtp({ challengeId, code: clean });
    setVerifyingOtp(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    await finalizeVerification({
      method: 'otp',
      label: `OTP verificado (${maskedDestination || 'correo maestro'})`,
    });
  };

  const isBusy = verifyingPasskey || requestingOtp || verifyingOtp || executingAction;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#091E42]/60 dark:bg-black/75 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Confirmación de seguridad para cambio crítico"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E4E6EB] dark:border-[#38414A] flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                action.severity === 'high'
                  ? 'bg-[#DE350B]/10 text-[#DE350B] dark:text-[#F87168]'
                  : 'bg-[#0052CC]/10 text-[#0052CC] dark:text-[#579DFF]'
              }`}
            >
              {action.severity === 'high' ? (
                <AlertTriangle className="h-4 w-4" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0052CC] dark:text-[#579DFF]">
                Confirmación de seguridad
              </p>
              <h2 className="mt-0.5 text-sm font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                {action.title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="Cancelar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5E6C84] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Action Summary */}
          <div className="rounded-xl bg-[#F7F8FA] dark:bg-[#1D2125] border border-[#E4E6EB] dark:border-[#38414A] p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                {action.targetLabel}
              </span>
              <span className="text-[10px] font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                Queda auditado
              </span>
            </div>
            <p className="text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">{action.subtitle}</p>

            {action.changes && action.changes.length > 0 && (
              <div className="pt-1.5 border-t border-[#E4E6EB] dark:border-[#38414A] flex flex-wrap gap-1.5">
                {action.changes.slice(0, 6).map((c, idx) => (
                  <span
                    key={`${c.field}_${idx}`}
                    className="inline-flex items-center gap-1 rounded-md border border-[#E4E6EB] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2 py-0.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]"
                  >
                    <strong className="text-[#172B4D] dark:text-[#E2E8F0] font-medium">
                      {c.field}:
                    </strong>
                    <span className="line-through opacity-75">{c.before}</span>
                    <span>→</span>
                    <span className="text-[#0052CC] dark:text-[#579DFF] font-medium">{c.after}</span>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Verification Method Selector */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#F0F2F5] dark:bg-[#1D2125] p-1 border border-[#E4E6EB] dark:border-[#38414A]">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setMethod('passkey');
                setError('');
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 px-2.5 text-xs font-medium transition ${
                method === 'passkey'
                  ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#0052CC] dark:text-[#579DFF] shadow-xs'
                  : 'text-[#5E6C84] dark:text-[#8C9BAB]'
              }`}
            >
              <Fingerprint className="h-3.5 w-3.5" />
              Biometría / Passkey
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setMethod('otp');
                setError('');
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 px-2.5 text-xs font-medium transition ${
                method === 'otp'
                  ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#0052CC] dark:text-[#579DFF] shadow-xs'
                  : 'text-[#5E6C84] dark:text-[#8C9BAB]'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              Código OTP
            </button>
          </div>

          {/* Passkey Pane */}
          {method === 'passkey' && (
            <div className="space-y-3 text-xs">
              <p className="text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
                Confirma esta operación usando el desbloqueo nativo de tu dispositivo (Face ID, Touch ID, huella o PIN de Windows Hello).
              </p>

              {(inIframe || passkeySupported === false) && (
                <div className="rounded-lg border border-[#FF991F]/40 bg-[#FF991F]/8 px-3 py-2 text-[11px] text-[#974F0C] dark:text-[#F5CD47]">
                  {inIframe
                    ? 'En vista previa embebida el navegador restringe Passkeys. Usa la pestaña "Código OTP" o ábrelo en una ventana independiente.'
                    : 'Este equipo no reporta biometría/Passkey activa. Puedes confirmar con Código OTP.'}
                </div>
              )}

              <button
                type="button"
                disabled={isBusy || inIframe || passkeySupported === false}
                onClick={() => void handlePasskeyConfirm()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0052CC] dark:bg-[#579DFF] px-4 py-3 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 disabled:opacity-45 transition min-h-[44px]"
              >
                {verifyingPasskey || executingAction ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Fingerprint className="h-4 w-4" />
                )}
                {executingAction
                  ? 'Aplicando cambio…'
                  : verifyingPasskey
                    ? 'Esperando verificación del dispositivo…'
                    : 'Autorizar con autenticación nativa'}
              </button>
            </div>
          )}

          {/* OTP Pane */}
          {method === 'otp' && (
            <div className="space-y-3 text-xs">
              {!challengeId ? (
                <>
                  <p className="text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
                    Enviaremos un código temporal de 6 dígitos a tu correo maestro (<span className="font-mono text-[#172B4D] dark:text-[#E2E8F0]">{normalizedOwner}</span>) para autorizar este cambio.
                  </p>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleRequestOtp()}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0052CC] dark:bg-[#579DFF] px-4 py-3 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 disabled:opacity-50 transition min-h-[44px]"
                  >
                    {requestingOtp ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Mail className="h-4 w-4" />
                    )}
                    {requestingOtp ? 'Generando código…' : 'Solicitar código OTP de 6 dígitos'}
                  </button>
                </>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-3">
                  <div className="rounded-xl bg-[#00875A]/6 dark:bg-[#4BCE97]/10 border border-[#00875A]/25 px-3.5 py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-[#00875A] dark:text-[#4BCE97]">
                        Código enviado a {maskedDestination}
                      </span>
                      <span className="font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                        {secondsLeft > 0 ? `${secondsLeft}s` : 'Expirado'}
                      </span>
                    </div>
                    {previewCode && (
                      <p className="text-[11px] text-[#172B4D] dark:text-[#E2E8F0]">
                        Código de prueba (entorno dev):{' '}
                        <strong className="font-mono tracking-widest text-[#0052CC] dark:text-[#579DFF]">
                          {previewCode}
                        </strong>
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                      Ingresa el código de 6 dígitos
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoFocus
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => {
                        setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                        setError('');
                      }}
                      placeholder="000000"
                      className="mt-1 w-full rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-4 py-2.5 text-center font-mono text-lg tracking-[0.35em] text-[#172B4D] dark:text-[#E2E8F0]"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRequestOtp()}
                      className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#0052CC] dark:hover:text-[#579DFF] underline"
                    >
                      Reenviar código
                    </button>
                    <button
                      type="submit"
                      disabled={isBusy || otpCode.length !== 6 || secondsLeft === 0}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0052CC] dark:bg-[#579DFF] px-5 py-2.5 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 disabled:opacity-45 transition min-h-[40px]"
                    >
                      {verifyingOtp || executingAction ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      {executingAction
                        ? 'Aplicando cambio…'
                        : verifyingOtp
                          ? 'Verificando…'
                          : 'Confirmar y aplicar'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {error && (
            <p className="text-xs font-medium text-[#DE350B] dark:text-[#F87168]">{error}</p>
          )}
        </div>
      </div>
    </div>
  );
};
