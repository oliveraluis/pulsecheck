import React, { useCallback, useEffect, useRef, useState } from 'react';
import { APP_CONFIG } from '../config/appConfig';
import {
  BellRing,
  CheckCircle2,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import {
  generateOtpCode,
  isMobileDevice,
  triggerNativeDeviceUnlock,
} from '../lib/deviceAuth';
import type { ValidationMethod } from '../types';

interface BiometricModalProps {
  open: boolean;
  action: 'check_in' | 'check_out';
  siteLabel: string;
  userLabel: string;
  onConfirm: (usedMethod: ValidationMethod) => Promise<string>;
  onClose: () => void;
}

type AuthMode = 'otp' | 'device';
type ModalPhase = 'ready' | 'verifying' | 'saving' | 'done' | 'error';

export const BiometricModal: React.FC<BiometricModalProps> = ({
  open,
  action,
  siteLabel,
  userLabel,
  onConfirm,
  onClose,
}) => {
  const [mode, setMode] = useState<AuthMode>(() => (isMobileDevice() ? 'device' : 'otp'));
  const [phase, setPhase] = useState<ModalPhase>('ready');
  const [resultMessage, setResultMessage] = useState('');
  const [inlineError, setInlineError] = useState('');

  // OTP state
  const [otpCode, setOtpCode] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(60);
  const [showOtpBanner, setShowOtpBanner] = useState(false);

  const onConfirmRef = useRef(onConfirm);
  const onCloseRef = useRef(onClose);
  const actionRef = useRef(action);
  const submittedRef = useRef(false);
  const otpInputRef = useRef<HTMLInputElement | null>(null);

  onConfirmRef.current = onConfirm;
  onCloseRef.current = onClose;

  const issueNewOtp = useCallback(() => {
    const code = generateOtpCode();
    setOtpCode(code);
    setOtpInput('');
    setOtpSecondsLeft(60);
    setInlineError('');
    setShowOtpBanner(true);
    window.setTimeout(() => otpInputRef.current?.focus(), 60);
  }, []);

  const finalizeRegistration = useCallback(async (usedMethod: ValidationMethod) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setShowOtpBanner(false);
    setPhase('saving');
    setInlineError('');
    try {
      const msg = await onConfirmRef.current(usedMethod);
      setResultMessage(msg);
      setPhase('done');
      window.setTimeout(() => {
        onCloseRef.current();
      }, 1300);
    } catch (err) {
      submittedRef.current = false;
      setResultMessage(err instanceof Error ? err.message : 'No se pudo completar el registro.');
      setPhase('error');
    }
  }, []);

  const runDeviceUnlock = useCallback(async () => {
    setInlineError('');
    setPhase('verifying');
    const res = await triggerNativeDeviceUnlock(userLabel);
    if (res.ok) {
      await finalizeRegistration('DEVICE_UNLOCK');
      return;
    }
    setPhase('ready');
    setInlineError(res.message || 'No se pudo abrir el desbloqueo del dispositivo.');
  }, [userLabel, finalizeRegistration]);

  // Reset modal state cleanly once per opening
  useEffect(() => {
    if (!open) {
      submittedRef.current = false;
      setShowOtpBanner(false);
      setInlineError('');
      return;
    }

    submittedRef.current = false;
    actionRef.current = action;
    setResultMessage('');
    setInlineError('');
    setPhase('ready');

    const detectedMode: AuthMode = isMobileDevice() ? 'device' : 'otp';
    setMode(detectedMode);

    if (detectedMode === 'otp') {
      issueNewOtp();
    }
  }, [open, action, issueNewOtp]);

  // OTP countdown timer
  useEffect(() => {
    if (!open || mode !== 'otp' || phase !== 'ready') return;
    if (otpSecondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setOtpSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, mode, phase, otpSecondsLeft]);

  const handleOtpSubmit = useCallback(
    (candidate: string) => {
      const clean = candidate.replace(/\D/g, '').slice(0, 6);
      if (clean.length < 6) {
        setInlineError('Ingresa los 6 dígitos de la notificación.');
        return;
      }
      if (otpSecondsLeft <= 0) {
        setInlineError('El código expiró. Pulsa “Reenviar código”.');
        return;
      }
      if (clean !== otpCode) {
        setInlineError('El código no coincide. Verifica la notificación superior.');
        return;
      }
      void finalizeRegistration('OTP_WEB');
    },
    [otpCode, otpSecondsLeft, finalizeRegistration]
  );

  const handleOtpChange = (val: string) => {
    const digits = val.replace(/\D/g, '').slice(0, 6);
    setOtpInput(digits);
    setInlineError('');
    if (digits.length === 6 && otpSecondsLeft > 0 && digits === otpCode) {
      void finalizeRegistration('OTP_WEB');
    }
  };

  const switchMode = (nextMode: AuthMode) => {
    if (submittedRef.current || phase === 'saving' || phase === 'done') return;
    setMode(nextMode);
    setInlineError('');
    setPhase('ready');
    if (nextMode === 'otp') {
      issueNewOtp();
    } else {
      setShowOtpBanner(false);
    }
  };

  if (!open) return null;

  const isCheckIn = actionRef.current === 'check_in';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#091E42]/50 dark:bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Verificación de asistencia"
    >
      {/* Simulated push/SMS OTP notification banner (top-center) */}
      {showOtpBanner && mode === 'otp' && phase === 'ready' && (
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
                Notificación {APP_CONFIG.appName} ({APP_CONFIG.tenantName}) · Código OTP
              </p>
              <p className="font-mono text-lg font-semibold tracking-widest tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                {otpCode}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleOtpChange(otpCode)}
            className="rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-3 py-1.5 text-xs font-medium text-white dark:text-[#1D2125] hover:opacity-95 transition whitespace-nowrap shrink-0"
          >
            Usar código
          </button>
        </div>
      )}

      <div className="w-full max-w-sm rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-6 relative">
        {(phase === 'ready' || phase === 'error') && (
          <button
            type="button"
            onClick={() => onCloseRef.current()}
            aria-label="Cancelar"
            className="absolute right-4 top-4 p-1.5 rounded-md text-[#5E6C84] dark:text-[#8C9BAB] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A]"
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
              {mode === 'otp' ? 'OTP_WEB' : 'DEVICE_UNLOCK'} · INTEGRIDAD VERIFICADA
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
              className="mt-5 w-full rounded-md bg-[#0052CC] dark:bg-[#579DFF] py-2.5 text-sm font-medium text-white dark:text-[#1D2125]"
            >
              Cerrar
            </button>
          </div>
        ) : mode === 'otp' ? (
          /* Web OTP Flow */
          <div className="pt-1">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#0052CC]/10 dark:bg-[#579DFF]/15">
              <KeyRound className="h-6 w-6 text-[#0052CC] dark:text-[#579DFF]" />
            </div>
            <h3 className="mt-4 text-center text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              Verifica con código OTP
            </h3>
            <p className="mt-1 text-center text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
              {isCheckIn ? 'Iniciar jornada' : 'Finalizar jornada'} · {siteLabel}
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleOtpSubmit(otpInput);
              }}
              className="mt-5 space-y-3"
            >
              <input
                ref={otpInputRef}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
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
                    ? `Expira en 00:${String(otpSecondsLeft).padStart(2, '0')}`
                    : 'Código expirado'}
                </span>
                <button
                  type="button"
                  onClick={issueNewOtp}
                  className="inline-flex items-center gap-1 font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline"
                >
                  <RefreshCw className="h-3 w-3" />
                  Reenviar código
                </button>
              </div>

              <button
                type="submit"
                disabled={otpInput.length < 6}
                className="w-full rounded-lg bg-[#0052CC] dark:bg-[#579DFF] py-2.5 text-sm font-semibold text-white dark:text-[#1D2125] disabled:opacity-50 min-h-[44px]"
              >
                Verificar y registrar
              </button>
            </form>

            <p className="mt-4 text-center text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
              Notificación OTP demo mostrada en pantalla.
            </p>
            <div className="mt-3 pt-3 border-t border-[#DFE1E6] dark:border-[#38414A] text-center">
              <button
                type="button"
                onClick={() => switchMode('device')}
                className="text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF] hover:underline"
              >
                ¿En teléfono? Usar desbloqueo del dispositivo
              </button>
            </div>
          </div>
        ) : (
          /* Mobile Native Device Unlock Flow (Biometrics or PIN/Passcode configured by default) */
          <div className="pt-1 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0052CC]/10 dark:bg-[#579DFF]/15">
              <Smartphone className="h-7 w-7 text-[#0052CC] dark:text-[#579DFF]" />
            </div>
            <h3 className="mt-4 text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              Desbloqueo del teléfono
            </h3>
            <p className="mt-1.5 text-xs text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
              Usa el método configurado por defecto en tu equipo (huella, Face ID, patrón o código PIN) para confirmar tu{' '}
              {isCheckIn ? 'entrada' : 'salida'}.
            </p>

            {inlineError && (
              <p className="mt-3 rounded-md border border-[#FF991F]/40 bg-[#FF991F]/5 px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]">
                {inlineError}
              </p>
            )}

            <button
              type="button"
              disabled={phase === 'verifying'}
              onClick={runDeviceUnlock}
              className="mt-5 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0052CC] dark:bg-[#579DFF] py-3 text-sm font-semibold text-white dark:text-[#1D2125] disabled:opacity-60 min-h-[46px]"
            >
              {phase === 'verifying' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              {phase === 'verifying' ? 'Esperando confirmación…' : 'Confirmar con mi teléfono'}
            </button>

            <div className="mt-3 pt-3 border-t border-[#DFE1E6] dark:border-[#38414A] flex items-center justify-center gap-4">
              <button
                type="button"
                onClick={() => switchMode('otp')}
                className="text-xs font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline"
              >
                Usar código OTP
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
