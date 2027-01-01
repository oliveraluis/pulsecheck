import React, { useCallback, useEffect, useRef, useState } from 'react';
import { APP_CONFIG } from '../config/appConfig';
import {
  BellRing,
  CheckCircle2,
  Fingerprint,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import {
  canUsePlatformPasskey,
  clearTrustedDevice,
  getTrustedDevice,
  isMobileDevice,
  requestServerCheckInOtp,
  verifyOrEnrollTrustedDevice,
  verifyServerCheckInOtp,
  type TrustedDeviceRecord,
} from '../lib/deviceAuth';
import type { PreferredVerification, ValidationMethod } from '../types';

export interface CheckInVerificationMeta {
  deviceLabel?: string;
  enrolledNow?: boolean;
}

interface BiometricModalProps {
  open: boolean;
  action: 'check_in' | 'check_out';
  siteLabel: string;
  tenantId: string;
  userKey: string;
  userEmail: string;
  userEmailEnc?: string;
  userLabel: string;
  preferredVerification?: PreferredVerification;
  onConfirm: (usedMethod: ValidationMethod, meta?: CheckInVerificationMeta) => Promise<string>;
  onDeviceChange?: () => void;
  onClose: () => void;
}

type AuthMode = 'otp' | 'device';
type ModalPhase = 'ready' | 'verifying' | 'saving' | 'done' | 'error';

function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const BiometricModal: React.FC<BiometricModalProps> = ({
  open,
  action,
  siteLabel,
  tenantId,
  userKey,
  userEmail,
  userEmailEnc,
  userLabel,
  preferredVerification,
  onConfirm,
  onDeviceChange,
  onClose,
}) => {
  const [mode, setMode] = useState<AuthMode>(() => (isMobileDevice() ? 'device' : 'otp'));
  const [phase, setPhase] = useState<ModalPhase>('ready');
  const [resultMessage, setResultMessage] = useState('');
  const [inlineError, setInlineError] = useState('');
  const [verifiedDeviceLabel, setVerifiedDeviceLabel] = useState('');

  // Trusted device state
  const [trustedDevice, setTrustedDevice] = useState<TrustedDeviceRecord | null>(null);
  const [passkeySupported, setPasskeySupported] = useState<boolean>(false);

  // Server-backed OTP state
  const [otpChallengeId, setOtpChallengeId] = useState('');
  const [otpDeliveryMode, setOtpDeliveryMode] = useState<'dev_preview' | 'email' | null>(null);
  const [otpPreviewCode, setOtpPreviewCode] = useState('');
  const [otpMaskedDestination, setOtpMaskedDestination] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(90);
  const [requestingOtp, setRequestingOtp] = useState(false);

  const onConfirmRef = useRef(onConfirm);
  const onCloseRef = useRef(onClose);
  const onDeviceChangeRef = useRef(onDeviceChange);
  const actionRef = useRef(action);
  const submittedRef = useRef(false);
  const verifyingOtpRef = useRef(false);
  const otpInputRef = useRef<HTMLInputElement | null>(null);

  onConfirmRef.current = onConfirm;
  onCloseRef.current = onClose;
  onDeviceChangeRef.current = onDeviceChange;

  const finalizeRegistration = useCallback(
    async (usedMethod: ValidationMethod, meta?: CheckInVerificationMeta) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setOtpPreviewCode('');
      setPhase('saving');
      setInlineError('');
      try {
        const msg = await onConfirmRef.current(usedMethod, meta);
        setVerifiedDeviceLabel(meta?.deviceLabel || '');
        setResultMessage(msg);
        setPhase('done');
        window.setTimeout(() => {
          onCloseRef.current();
        }, 1400);
      } catch (err) {
        submittedRef.current = false;
        setResultMessage(err instanceof Error ? err.message : 'No se pudo completar el registro.');
        setPhase('error');
      }
    },
    []
  );

  const requestNewOtp = useCallback(async () => {
    setRequestingOtp(true);
    setInlineError('');
    setOtpInput('');
    setOtpPreviewCode('');

    const res = await requestServerCheckInOtp({
      tenantId,
      userKey,
      email: userEmail,
      emailEnc: userEmailEnc,
      userName: userLabel,
      action: actionRef.current,
    });

    setRequestingOtp(false);

    if (!res.ok) {
      setOtpChallengeId('');
      setOtpDeliveryMode(null);
      setOtpSecondsLeft(0);
      setInlineError(res.error);
      return;
    }

    setOtpChallengeId(res.challengeId);
    setOtpDeliveryMode(res.deliveryMode);
    setOtpMaskedDestination(res.maskedDestination);
    setOtpPreviewCode(res.deliveryMode === 'dev_preview' && res.previewCode ? res.previewCode : '');
    setOtpSecondsLeft(res.expiresInSeconds);
    window.setTimeout(() => otpInputRef.current?.focus(), 80);
  }, [tenantId, userKey, userEmail, userEmailEnc, userLabel]);

  const runDeviceUnlock = useCallback(async () => {
    setInlineError('');
    setPhase('verifying');
    const res = await verifyOrEnrollTrustedDevice({
      tenantId,
      userKey,
      userLabel,
      action: actionRef.current,
    });

    if (res.ok) {
      setTrustedDevice(getTrustedDevice(tenantId, userKey));
      onDeviceChangeRef.current?.();
      await finalizeRegistration('DEVICE_UNLOCK', {
        deviceLabel: res.deviceLabel,
        enrolledNow: res.enrolledNow,
      });
      return;
    }

    setPhase('ready');
    setTrustedDevice(getTrustedDevice(tenantId, userKey));
    setInlineError(res.message || 'No se pudo completar el desbloqueo del dispositivo.');
  }, [tenantId, userKey, userLabel, finalizeRegistration]);

  // Reset modal cleanly once per opening
  useEffect(() => {
    if (!open) {
      submittedRef.current = false;
      verifyingOtpRef.current = false;
      setOtpPreviewCode('');
      setInlineError('');
      return;
    }

    let cancelled = false;
    submittedRef.current = false;
    verifyingOtpRef.current = false;
    actionRef.current = action;
    setResultMessage('');
    setInlineError('');
    setVerifiedDeviceLabel('');
    setPhase('ready');
    setOtpInput('');
    setOtpPreviewCode('');
    setOtpChallengeId('');
    setOtpDeliveryMode(null);

    const existingDevice = getTrustedDevice(tenantId, userKey);
    setTrustedDevice(existingDevice);

    const initMode = async () => {
      const supported = await canUsePlatformPasskey();
      if (cancelled) return;
      setPasskeySupported(supported);

      const preferDevice =
        supported &&
        (isMobileDevice() || Boolean(existingDevice) || preferredVerification === 'device');

      if (preferDevice) {
        setMode('device');
      } else {
        setMode('otp');
        void requestNewOtp();
      }
    };

    void initMode();

    return () => {
      cancelled = true;
    };
  }, [open, action, tenantId, userKey, preferredVerification, requestNewOtp]);

  // OTP countdown timer
  useEffect(() => {
    if (!open || mode !== 'otp' || phase !== 'ready' || requestingOtp) return;
    if (otpSecondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setOtpSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, mode, phase, requestingOtp, otpSecondsLeft]);

  const verifyOtpCode = useCallback(
    async (candidate: string) => {
      const clean = candidate.replace(/\D/g, '').slice(0, 6);
      if (clean.length < 6) {
        setInlineError('Ingresa los 6 dígitos del código OTP.');
        return;
      }
      if (!otpChallengeId || otpSecondsLeft <= 0) {
        setInlineError('El código expiró. Pulsa “Reenviar código”.');
        return;
      }
      if (verifyingOtpRef.current || submittedRef.current) return;

      verifyingOtpRef.current = true;
      setPhase('verifying');
      setInlineError('');

      const res = await verifyServerCheckInOtp({
        challengeId: otpChallengeId,
        code: clean,
      });

      verifyingOtpRef.current = false;

      if (!res.ok) {
        setPhase('ready');
        setInlineError(res.error);
        return;
      }

      await finalizeRegistration('OTP_WEB');
    },
    [otpChallengeId, otpSecondsLeft, finalizeRegistration]
  );

  const handleOtpChange = (val: string) => {
    const digits = val.replace(/\D/g, '').slice(0, 6);
    setOtpInput(digits);
    setInlineError('');
    if (digits.length === 6 && otpChallengeId && otpSecondsLeft > 0) {
      void verifyOtpCode(digits);
    }
  };

  const switchMode = (nextMode: AuthMode) => {
    if (submittedRef.current || phase === 'saving' || phase === 'done') return;
    setMode(nextMode);
    setInlineError('');
    setPhase('ready');
    if (nextMode === 'otp') {
      void requestNewOtp();
    } else {
      setOtpPreviewCode('');
    }
  };

  const handleUnlinkDevice = () => {
    clearTrustedDevice(tenantId, userKey);
    setTrustedDevice(null);
    setInlineError('');
    onDeviceChangeRef.current?.();
  };

  if (!open) return null;

  const isCheckIn = actionRef.current === 'check_in';
  const showDevOtpBanner =
    mode === 'otp' &&
    phase === 'ready' &&
    otpDeliveryMode === 'dev_preview' &&
    Boolean(otpPreviewCode);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#091E42]/55 dark:bg-black/70 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Verificación de asistencia"
    >
      {/* DEV-only OTP preview notification banner (never returned by server in QA or Production) */}
      {showDevOtpBanner && (
        <div
          role="status"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-2rem)] max-w-sm rounded-xl border border-[#0052CC]/30 dark:border-[#579DFF]/40 bg-[#FFFFFF] dark:bg-[#22272B] px-4 py-3 shadow-lg flex items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#0052CC]/10 dark:bg-[#579DFF]/15">
              <BellRing className="h-4 w-4 text-[#0052CC] dark:text-[#579DFF]" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                Código OTP ({APP_CONFIG.appName} DEV)
              </p>
              <p className="font-mono text-lg font-semibold tracking-widest tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                {otpPreviewCode}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleOtpChange(otpPreviewCode)}
            className="rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-3 py-2 text-xs font-medium text-white dark:text-[#1D2125] hover:opacity-95 transition whitespace-nowrap shrink-0 min-h-[40px]"
          >
            Usar código
          </button>
        </div>
      )}

      {/* Mobile Bottom Sheet / Desktop Dialog */}
      <div className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border-t sm:border border-[#DFE1E6] dark:border-[#38414A] px-5 pt-3 pb-7 sm:p-6 relative shadow-xl">
        <div className="sm:hidden mx-auto mb-3 h-1 w-10 rounded-full bg-[#DFE1E6] dark:bg-[#38414A]" />

        {(phase === 'ready' || phase === 'error') && (
          <button
            type="button"
            onClick={() => onCloseRef.current()}
            aria-label="Cancelar"
            className="absolute right-3 top-3 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#5E6C84] dark:text-[#8C9BAB] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A]"
          >
            <X className="h-4 w-4" />
          </button>
        )}

        {phase === 'saving' ? (
          <div className="py-8 text-center">
            <Loader2 className="mx-auto h-9 w-9 animate-spin text-[#0052CC] dark:text-[#579DFF]" />
            <h3 className="mt-4 text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              Guardando registro…
            </h3>
            <p className="mt-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
              {isCheckIn ? 'Entrada segura' : 'Salida segura'} · {siteLabel}
            </p>
          </div>
        ) : phase === 'done' ? (
          <div className="py-6 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#00875A]/10 dark:bg-[#4BCE97]/15">
              <CheckCircle2 className="h-9 w-9 text-[#00875A] dark:text-[#4BCE97]" />
            </div>
            <h3 className="mt-4 text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              {isCheckIn ? 'Entrada confirmada' : 'Salida confirmada'}
            </h3>
            <p className="mt-1.5 text-sm font-medium text-[#00875A] dark:text-[#4BCE97]">
              {resultMessage}
            </p>
            <p className="mt-3 text-xs font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
              {mode === 'otp'
                ? 'OTP_WEB · VERIFICADO EN SERVIDOR'
                : `DEVICE_UNLOCK${verifiedDeviceLabel ? ` · ${verifiedDeviceLabel}` : ''}`}
            </p>
          </div>
        ) : phase === 'error' ? (
          <div className="py-4 text-center">
            <h3 className="text-base font-semibold text-[#DE350B] dark:text-[#F87168]">
              No se pudo registrar
            </h3>
            <p className="mt-2 text-sm text-[#5E6C84] dark:text-[#8C9BAB] break-words">
              {resultMessage}
            </p>
            <button
              type="button"
              onClick={() => onCloseRef.current()}
              className="mt-5 w-full rounded-lg bg-[#0052CC] dark:bg-[#579DFF] py-3 text-sm font-semibold text-white dark:text-[#1D2125] min-h-[48px]"
            >
              Cerrar
            </button>
          </div>
        ) : mode === 'otp' ? (
          /* Server-Backed OTP Flow */
          <div className="pt-1">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#0052CC]/10 dark:bg-[#579DFF]/15">
              {otpDeliveryMode === 'email' ? (
                <Mail className="h-6 w-6 text-[#0052CC] dark:text-[#579DFF]" />
              ) : (
                <KeyRound className="h-6 w-6 text-[#0052CC] dark:text-[#579DFF]" />
              )}
            </div>
            <h3 className="mt-4 text-center text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              Verifica con código OTP
            </h3>
            <p className="mt-1 text-center text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
              {isCheckIn ? 'Iniciar jornada' : 'Finalizar jornada'} · {siteLabel}
            </p>

            {requestingOtp ? (
              <div className="mt-6 py-6 text-center">
                <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#0052CC] dark:text-[#579DFF]" />
                <p className="mt-2 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                  Generando código seguro…
                </p>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void verifyOtpCode(otpInput);
                }}
                className="mt-5 space-y-3.5"
              >
                {otpDeliveryMode === 'email' && otpMaskedDestination && (
                  <p className="text-center text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                    Enviamos un código de 6 dígitos a{' '}
                    <span className="font-mono font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                      {otpMaskedDestination}
                    </span>
                  </p>
                )}

                <input
                  ref={otpInputRef}
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  disabled={phase === 'verifying'}
                  value={otpInput}
                  onChange={(e) => handleOtpChange(e.target.value)}
                  placeholder="000000"
                  className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-4 py-3 text-center font-mono text-2xl font-semibold tracking-[0.35em] tabular-nums text-[#172B4D] dark:text-[#B6C2CF] focus:bg-[#FFFFFF] dark:focus:bg-[#22272B]"
                />

                {inlineError && (
                  <p className="text-center text-xs text-[#DE350B] dark:text-[#F87168]">
                    {inlineError}
                  </p>
                )}

                <div className="flex items-center justify-between text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                  <span className="font-mono tabular-nums">
                    {otpSecondsLeft > 0
                      ? `Expira en ${formatCountdown(otpSecondsLeft)}`
                      : 'Código expirado'}
                  </span>
                  <button
                    type="button"
                    disabled={requestingOtp || phase === 'verifying'}
                    onClick={() => void requestNewOtp()}
                    className="inline-flex items-center gap-1 font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline min-h-[36px] disabled:opacity-50"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Reenviar código
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={otpInput.length < 6 || phase === 'verifying' || !otpChallengeId}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0052CC] dark:bg-[#579DFF] py-3 text-sm font-semibold text-white dark:text-[#1D2125] disabled:opacity-50 min-h-[48px]"
                >
                  {phase === 'verifying' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}
                  {phase === 'verifying' ? 'Validando código…' : 'Verificar y registrar'}
                </button>
              </form>
            )}

            <p className="mt-4 text-center text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
              {otpDeliveryMode === 'email'
                ? 'Validado en servidor · Sin permisos GPS'
                : 'Entorno DEV: código mostrado arriba para pruebas rápidas.'}
            </p>

            <div className="mt-3 pt-3 border-t border-[#DFE1E6] dark:border-[#38414A] text-center">
              <button
                type="button"
                onClick={() => switchMode('device')}
                className="inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline min-h-[44px] px-2"
              >
                <Fingerprint className="h-3.5 w-3.5" />
                {passkeySupported
                  ? 'Usar Face ID / Huella de este equipo'
                  : 'Probar Passkey del dispositivo'}
              </button>
            </div>
          </div>
        ) : (
          /* Mobile-First Passkey & Trusted Device Flow (Face ID / Huella / PIN, zero GPS) */
          <div className="pt-1 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0052CC]/10 dark:bg-[#579DFF]/15">
              {trustedDevice ? (
                <Fingerprint className="h-7 w-7 text-[#0052CC] dark:text-[#579DFF]" />
              ) : (
                <Smartphone className="h-7 w-7 text-[#0052CC] dark:text-[#579DFF]" />
              )}
            </div>

            <h3 className="mt-4 text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              {trustedDevice
                ? 'Confirmar con Face ID / Huella'
                : 'Vincular dispositivo confiable'}
            </h3>

            <p className="mt-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
              {isCheckIn ? 'Iniciar jornada' : 'Finalizar jornada'} · {siteLabel}
            </p>

            <p className="mt-2.5 text-xs text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
              {trustedDevice ? (
                <>
                  Equipo vinculado:{' '}
                  <span className="font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                    {trustedDevice.deviceLabel}
                  </span>
                  {' · '}Verificación local sin GPS.
                </>
              ) : (
                'Activa una sola vez la Passkey de tu teléfono (Face ID, huella o PIN) para marcar en 1 toque. Tu biometría nunca sale del dispositivo y no pedimos GPS.'
              )}
            </p>

            {inlineError && (
              <div className="mt-3.5 rounded-lg border border-[#FF991F]/40 bg-[#FF991F]/8 px-3.5 py-2.5 text-xs text-[#172B4D] dark:text-[#B6C2CF] text-left">
                <p>{inlineError}</p>
                <button
                  type="button"
                  onClick={() => switchMode('otp')}
                  className="mt-1.5 font-semibold text-[#0052CC] dark:text-[#579DFF] hover:underline"
                >
                  Continuar con código OTP →
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={phase === 'verifying'}
              onClick={() => void runDeviceUnlock()}
              className="mt-5 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0052CC] dark:bg-[#579DFF] py-3.5 text-sm font-semibold text-white dark:text-[#1D2125] disabled:opacity-60 min-h-[50px]"
            >
              {phase === 'verifying' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : trustedDevice ? (
                <Fingerprint className="h-5 w-5" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              {phase === 'verifying'
                ? 'Esperando confirmación…'
                : trustedDevice
                  ? isCheckIn
                    ? 'Confirmar entrada'
                    : 'Confirmar salida'
                  : 'Vincular y confirmar'}
            </button>

            <div className="mt-3 pt-3 border-t border-[#DFE1E6] dark:border-[#38414A] flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
              <button
                type="button"
                onClick={() => switchMode('otp')}
                className="text-xs font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline min-h-[44px] px-1"
              >
                Usar código OTP
              </button>

              {trustedDevice && (
                <button
                  type="button"
                  onClick={handleUnlinkDevice}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#DE350B] dark:hover:text-[#F87168] min-h-[44px] px-1"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Desvincular equipo
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
