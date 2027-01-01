import React, { useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BellRing,
  KeyRound,
  Loader2,
  Mail,
  Moon,
  Shield,
  Smartphone,
  Sun,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { generateOtpCode } from '../lib/deviceAuth';
import { lookupIdentifierHash } from '../lib/piiCrypto';
import { tenantSubdomainUrl } from '../lib/tenantSeed';
import {
  HR_ADMIN_EMAIL,
  HR_DEMO_OTP,
  LEADER_DEMO_EMAIL,
  LEADER_DEMO_OTP,
  LEADER2_DEMO_EMAIL,
  LEADER2_DEMO_OTP,
  MASTER_ADMIN_EMAIL,
  MASTER_ADMIN_OTP,
  PLATFORM_OWNER_EMAIL,
  PLATFORM_OWNER_OTP,
  type ConsultoraTenant,
  type EmployeeRecord,
  type OtpChannel,
  type OtpSession,
} from '../types';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallButton } from './PWAInstallButton';

interface AccessScreenProps {
  darkMode: boolean;
  onToggleTheme: () => void;
  tenants: ConsultoraTenant[];
  activeTenant: ConsultoraTenant;
  onSelectTenant: (tenantId: string) => void;
  directory: EmployeeRecord[];
  signingInGoogle: boolean;
  googleError: string;
  onGoogleSignIn: () => void;
  onOtpAuthenticated: (session: OtpSession) => void;
  onBackHome?: () => void;
}

function maskEmail(email: string): string {
  const [user, domain] = email.split('@');
  if (!domain) return email;
  const visible = user.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(2, user.length - 2))}@${domain}`;
}

function maskPhone(phone: string): string {
  const clean = phone.replace(/\s+/g, '');
  if (clean.length <= 4) return clean;
  return `${'*'.repeat(Math.max(3, clean.length - 4))}${clean.slice(-4)}`;
}

export const AccessScreen: React.FC<AccessScreenProps> = ({
  darkMode,
  onToggleTheme,
  tenants,
  activeTenant,
  onSelectTenant,
  directory,
  signingInGoogle,
  googleError,
  onGoogleSignIn,
  onOtpAuthenticated,
  onBackHome,
}) => {
  const [identifier, setIdentifier] = useState('');
  const [step, setStep] = useState<'identify' | 'channel' | 'otp'>('identify');
  const [error, setError] = useState('');
  const [matchedEmployee, setMatchedEmployee] = useState<EmployeeRecord | null>(null);
  const [flowRole, setFlowRole] = useState<'owner' | 'master' | 'hr' | 'leader1' | 'leader2' | 'employee'>('employee');
  const [channel, setChannel] = useState<OtpChannel>('email');
  const [expectedOtp, setExpectedOtp] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [showBanner, setShowBanner] = useState(false);

  const handleIdentifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const raw = identifier.trim().toLowerCase();
    if (raw.length < 4) {
      setError('Ingresa tu correo corporativo, DNI o número de teléfono.');
      return;
    }

    if (raw === PLATFORM_OWNER_EMAIL.toLowerCase()) {
      setFlowRole('owner');
      setMatchedEmployee(null);
      setChannel('email');
      setExpectedOtp(PLATFORM_OWNER_OTP);
      setOtpInput('');
      setShowBanner(true);
      setStep('otp');
      return;
    }

    if (raw === MASTER_ADMIN_EMAIL.toLowerCase() || raw === activeTenant.managerEmail.toLowerCase()) {
      setFlowRole('master');
      setMatchedEmployee(null);
      setChannel('email');
      setExpectedOtp(MASTER_ADMIN_OTP);
      setOtpInput('');
      setShowBanner(true);
      setStep('otp');
      return;
    }

    if (raw === HR_ADMIN_EMAIL.toLowerCase() || raw === activeTenant.hrEmail.toLowerCase()) {
      setFlowRole('hr');
      setMatchedEmployee(null);
      setChannel('email');
      setExpectedOtp(HR_DEMO_OTP);
      setOtpInput('');
      setShowBanner(true);
      setStep('otp');
      return;
    }

    if (raw === LEADER_DEMO_EMAIL.toLowerCase()) {
      setFlowRole('leader1');
      setMatchedEmployee(null);
      setChannel('email');
      setExpectedOtp(LEADER_DEMO_OTP);
      setOtpInput('');
      setShowBanner(true);
      setStep('otp');
      return;
    }

    if (raw === LEADER2_DEMO_EMAIL.toLowerCase()) {
      setFlowRole('leader2');
      setMatchedEmployee(null);
      setChannel('email');
      setExpectedOtp(LEADER2_DEMO_OTP);
      setOtpInput('');
      setShowBanner(true);
      setStep('otp');
      return;
    }

    const cleanPhone = raw.replace(/\s+/g, '');
    const idHash = await lookupIdentifierHash(raw);
    const found = directory.find(
      (emp) =>
        (idHash &&
          (emp.emailHash === idHash || emp.dniHash === idHash || emp.phoneHash === idHash)) ||
        emp.email.toLowerCase() === raw ||
        emp.dni.toLowerCase() === raw ||
        emp.phone.replace(/\s+/g, '') === cleanPhone
    );

    if (!found) {
      setError(
        'Este usuario no figura en el padrón. Solo Recursos Humanos o tu proveedor puede habilitar tu acceso.'
      );
      return;
    }

    if (found.status === 'inactivo') {
      setError('Tu cuenta se encuentra inactiva. Contacta a Recursos Humanos.');
      return;
    }

    setFlowRole('employee');
    setMatchedEmployee(found);
    setOtpInput('');
    setStep('channel');
  };

  const handleChooseChannel = (chosen: OtpChannel) => {
    setChannel(chosen);
    const code = generateOtpCode();
    setExpectedOtp(code);
    setOtpInput('');
    setError('');
    setShowBanner(true);
    setStep('otp');
  };

  const verifyOtp = (candidate: string) => {
    const clean = candidate.replace(/\D/g, '').slice(0, 6);
    if (clean.length < 6) {
      setError('Ingresa los 6 dígitos del código OTP.');
      return;
    }
    if (clean !== expectedOtp) {
      setError('Código OTP incorrecto. Verifica e intenta nuevamente.');
      return;
    }
    setShowBanner(false);
    setError('');

    if (flowRole === 'owner') {
      onOtpAuthenticated({
        kind: 'platform_owner',
        tenantId: activeTenant.id,
        email: PLATFORM_OWNER_EMAIL,
        displayName: 'Dueño SaaS (Backoffice)',
        anonymizedId: 'PLATFORM-OWNER',
        isPlatformOwner: true,
        isMasterAdmin: true,
        isAdmin: true,
        isLeader: true,
        needsOnboarding: false,
      });
      return;
    }

    if (flowRole === 'master') {
      onOtpAuthenticated({
        kind: 'master_otp',
        tenantId: activeTenant.id,
        email: activeTenant.managerEmail,
        displayName: `${activeTenant.managerName} (Admin Maestro)`,
        anonymizedId: `GER-${activeTenant.slug.toUpperCase().slice(0, 4)}`,
        isPlatformOwner: false,
        isMasterAdmin: true,
        isAdmin: true,
        isLeader: true,
        needsOnboarding: false,
      });
      return;
    }

    if (flowRole === 'hr') {
      onOtpAuthenticated({
        kind: 'hr_otp',
        tenantId: activeTenant.id,
        email: activeTenant.hrEmail,
        displayName: 'Recursos Humanos',
        anonymizedId: 'RRHH-0001',
        isPlatformOwner: false,
        isMasterAdmin: false,
        isAdmin: true,
        isLeader: true,
        needsOnboarding: false,
      });
      return;
    }

    if (flowRole === 'leader1') {
      onOtpAuthenticated({
        kind: 'leader_otp',
        tenantId: activeTenant.id,
        email: LEADER_DEMO_EMAIL,
        displayName: 'Diego Paredes (Líder Técnico)',
        anonymizedId: 'LID-0102',
        isPlatformOwner: false,
        isMasterAdmin: false,
        isAdmin: false,
        isLeader: true,
        needsOnboarding: false,
      });
      return;
    }

    if (flowRole === 'leader2') {
      onOtpAuthenticated({
        kind: 'leader_otp',
        tenantId: activeTenant.id,
        email: LEADER2_DEMO_EMAIL,
        displayName: 'Camila Mendoza (Líder Técnico)',
        anonymizedId: 'LID-0205',
        isPlatformOwner: false,
        isMasterAdmin: false,
        isAdmin: false,
        isLeader: true,
        needsOnboarding: false,
      });
      return;
    }

    if (matchedEmployee) {
      onOtpAuthenticated({
        kind: 'employee_otp',
        tenantId: activeTenant.id,
        email: matchedEmployee.email,
        displayName: matchedEmployee.fullName,
        employeeId: matchedEmployee.id,
        anonymizedId: matchedEmployee.anonymizedId,
        isPlatformOwner: false,
        isMasterAdmin: false,
        isAdmin: false,
        isLeader: false,
        needsOnboarding: !matchedEmployee.onboarded,
      });
    }
  };

  const handleOtpInputChange = (val: string) => {
    const digits = val.replace(/\D/g, '').slice(0, 6);
    setOtpInput(digits);
    setError('');
    if (digits.length === 6 && digits === expectedOtp) {
      verifyOtp(digits);
    }
  };

  const resetToStart = () => {
    setStep('identify');
    setShowBanner(false);
    setError('');
    setOtpInput('');
  };

  return (
    <div className="min-h-screen bg-[#F4F5F7] dark:bg-[#1D2125] flex flex-col">
      {/* Simulated push/email OTP banner */}
      {showBanner && step === 'otp' && (
        <div
          role="status"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-sm rounded-xl border border-[#0052CC]/30 dark:border-[#579DFF]/40 bg-[#FFFFFF] dark:bg-[#22272B] px-4 py-3 shadow-lg flex items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#0052CC]/10 dark:bg-[#579DFF]/15">
              <BellRing className="h-4 w-4 text-[#0052CC] dark:text-[#579DFF]" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                {flowRole === 'owner'
                  ? 'OTP Backoffice SaaS (simulado)'
                  : flowRole === 'master'
                    ? 'OTP Admin Maestro (simulado)'
                    : flowRole === 'hr'
                      ? 'OTP RR.HH. (simulado)'
                      : flowRole === 'leader1' || flowRole === 'leader2'
                        ? 'OTP Líder Técnico (simulado)'
                        : channel === 'email'
                          ? 'OTP enviado al correo (simulado)'
                          : 'OTP enviado por SMS (simulado)'}
              </p>
              <p className="font-mono text-lg font-semibold tracking-widest tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                {expectedOtp}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleOtpInputChange(expectedOtp)}
            className="rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-3 py-1.5 text-xs font-medium text-white dark:text-[#1D2125] whitespace-nowrap shrink-0"
          >
            Usar código
          </button>
        </div>
      )}

      <header className="w-full border-b border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B]">
        <div className="mx-auto max-w-6xl px-5 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#0052CC] dark:bg-[#579DFF]">
              <Activity className="h-4 w-4 text-white dark:text-[#1D2125]" />
            </span>
            <span className="text-base font-bold tracking-tight text-[#172B4D] dark:text-[#B6C2CF]">
              {APP_CONFIG.appName}
            </span>
            <span className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] hidden sm:inline">
              · {activeTenant.name}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onBackHome && (
              <button
                type="button"
                onClick={onBackHome}
                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Inicio
              </button>
            )}
            <PWAInstallButton />
            <button
              type="button"
              onClick={onToggleTheme}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md border border-[#DFE1E6] dark:border-[#38414A] text-[#5E6C84] dark:text-[#8C9BAB] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition"
              aria-label="Cambiar tema claro u oscuro"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-5">
        <div className="w-full max-w-md rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-7 sm:p-8">
          <div className="text-center">
            <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#0052CC] dark:bg-[#579DFF]">
              <Activity className="h-5 w-5 text-white dark:text-[#1D2125]" />
            </span>
            <h1 className="mt-4 text-xl font-semibold tracking-tight text-[#172B4D] dark:text-[#B6C2CF] text-balance">
              {activeTenant.name}
            </h1>
            <p className="mt-1 font-mono text-[11px] text-[#0052CC] dark:text-[#579DFF]">
              {tenantSubdomainUrl(activeTenant.slug)}
            </p>
            <p className="mt-1.5 text-xs text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
              Control de asistencia con PII cifrada (AES-256-GCM). Sin autoregistro.
            </p>
            {APP_CONFIG.enableMocks && tenants.length > 1 && step === 'identify' && (
              <div className="mt-3">
                <select
                  aria-label="Cambiar subdominio de consultora"
                  value={activeTenant.id}
                  onChange={(e) => onSelectTenant(e.target.value)}
                  className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-2.5 py-1.5 text-[11px] font-mono text-[#172B4D] dark:text-[#B6C2CF]"
                >
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>
                      {tenantSubdomainUrl(t.slug)} — {t.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {step === 'identify' && (
            <form onSubmit={handleIdentifySubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="login-identifier"
                  className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]"
                >
                  Correo corporativo, DNI o teléfono
                </label>
                <input
                  id="login-identifier"
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    setError('');
                  }}
                  placeholder="Ej: loliverv11@gmail.com o tu DNI"
                  className="mt-1.5 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3.5 py-2.5 text-sm text-[#172B4D] dark:text-[#B6C2CF] focus:bg-[#FFFFFF] dark:focus:bg-[#22272B]"
                />
              </div>

              {error && (
                <div className="rounded-md border border-[#DE350B]/40 bg-[#DE350B]/5 dark:bg-[#F87168]/10 px-3 py-2 text-xs text-[#DE350B] dark:text-[#F87168]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0052CC] dark:bg-[#579DFF] px-5 py-3 text-sm font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[46px]"
              >
                <KeyRound className="h-4 w-4" />
                Continuar con código OTP
              </button>

              {APP_CONFIG.enableMocks && (
                <div className="rounded-md bg-[#F4F5F7] dark:bg-[#1D2125] border border-[#DFE1E6] dark:border-[#38414A] px-3 py-2.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] space-y-1">
                  <p>
                    Backoffice SaaS:{' '}
                    <button
                      type="button"
                      onClick={() => setIdentifier(PLATFORM_OWNER_EMAIL)}
                      className="font-mono font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline"
                    >
                      {PLATFORM_OWNER_EMAIL}
                    </button>{' '}
                    · OTP <span className="font-mono font-semibold">{PLATFORM_OWNER_OTP}</span>
                  </p>
                  <p>
                    Gerente / Maestro:{' '}
                    <button
                      type="button"
                      onClick={() => setIdentifier(activeTenant.managerEmail)}
                      className="font-mono font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline"
                    >
                      {activeTenant.managerEmail}
                    </button>{' '}
                    · OTP <span className="font-mono font-semibold">{MASTER_ADMIN_OTP}</span>
                  </p>
                  <p>
                    RR.HH.:{' '}
                    <button
                      type="button"
                      onClick={() => setIdentifier(activeTenant.hrEmail)}
                      className="font-mono font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline"
                    >
                      {activeTenant.hrEmail}
                    </button>{' '}
                    · OTP <span className="font-mono font-semibold">{HR_DEMO_OTP}</span>
                  </p>
                  <p>
                    Líder 1 / 2:{' '}
                    <button
                      type="button"
                      onClick={() => setIdentifier(LEADER_DEMO_EMAIL)}
                      className="font-mono font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline"
                    >
                      {LEADER_DEMO_EMAIL}
                    </button>{' '}
                    <span className="font-mono">({LEADER_DEMO_OTP})</span> ·{' '}
                    <button
                      type="button"
                      onClick={() => setIdentifier(LEADER2_DEMO_EMAIL)}
                      className="font-mono font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline"
                    >
                      {LEADER2_DEMO_EMAIL}
                    </button>{' '}
                    <span className="font-mono">({LEADER2_DEMO_OTP})</span>
                  </p>
                  {directory.length > 0 && (
                    <p>
                      Colaborador:{' '}
                      <button
                        type="button"
                        onClick={() => setIdentifier(directory[0].email)}
                        className="font-mono font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline"
                      >
                        {directory[0].email}
                      </button>
                    </p>
                  )}
                </div>
              )}

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-[#DFE1E6] dark:border-[#38414A]" />
                <span className="mx-3 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                  o sincroniza con tu cuenta Google
                </span>
                <div className="flex-grow border-t border-[#DFE1E6] dark:border-[#38414A]" />
              </div>

              {googleError && (
                <div className="rounded-md border border-[#DE350B]/40 bg-[#DE350B]/5 px-3 py-2 text-xs text-[#DE350B] dark:text-[#F87168]">
                  {googleError}
                </div>
              )}

              <button
                type="button"
                disabled={signingInGoogle}
                onClick={onGoogleSignIn}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-4 py-2.5 text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition min-h-[44px] disabled:opacity-50"
              >
                {signingInGoogle ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Shield className="h-4 w-4 text-[#0052CC] dark:text-[#579DFF]" />
                )}
                Ingresar con Google (Firestore)
              </button>
            </form>
          )}

          {step === 'channel' && matchedEmployee && (
            <div className="mt-6 space-y-4">
              <button
                type="button"
                onClick={resetToStart}
                className="inline-flex items-center gap-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Cambiar usuario
              </button>

              <div>
                <p className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                  Hola, {matchedEmployee.fullName.split(' ')[0]}
                </p>
                <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                  {!matchedEmployee.onboarded
                    ? 'Es tu primer ingreso. Elige dónde deseas recibir tu código OTP de verificación:'
                    : 'Elige dónde recibir tu código OTP de acceso:'}
                </p>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => handleChooseChannel('email')}
                  className="w-full flex items-center gap-3 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/60 dark:bg-[#1D2125] p-3.5 text-left hover:border-[#0052CC] dark:hover:border-[#579DFF] transition"
                >
                  <Mail className="h-5 w-5 text-[#0052CC] dark:text-[#579DFF] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                      Correo electrónico
                    </p>
                    <p className="text-xs font-mono text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                      {maskEmail(matchedEmployee.email)}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleChooseChannel('sms')}
                  className="w-full flex items-center gap-3 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/60 dark:bg-[#1D2125] p-3.5 text-left hover:border-[#0052CC] dark:hover:border-[#579DFF] transition"
                >
                  <Smartphone className="h-5 w-5 text-[#0052CC] dark:text-[#579DFF] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                      SMS / Teléfono registrado
                    </p>
                    <p className="text-xs font-mono text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                      {maskPhone(matchedEmployee.phone)}
                    </p>
                  </div>
                </button>
              </div>
            </div>
          )}

          {step === 'otp' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                verifyOtp(otpInput);
              }}
              className="mt-6 space-y-4"
            >
              <button
                type="button"
                onClick={resetToStart}
                className="inline-flex items-center gap-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Volver
              </button>

              <div>
                <p className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                  {flowRole === 'owner'
                    ? 'Verificación Dueño de Plataforma SaaS'
                    : flowRole === 'master'
                      ? 'Verificación Gerente de Servicio'
                      : flowRole === 'hr'
                        ? 'Verificación Recursos Humanos'
                        : flowRole === 'leader1' || flowRole === 'leader2'
                          ? 'Verificación Líder Técnico'
                          : 'Ingresa tu código OTP'}
                </p>
                <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                  {flowRole === 'owner'
                    ? `Cuenta ${PLATFORM_OWNER_EMAIL} · Usa el código simulado ${PLATFORM_OWNER_OTP}.`
                    : flowRole === 'master'
                      ? `Cuenta ${activeTenant.managerEmail} · Usa el código simulado ${MASTER_ADMIN_OTP}.`
                      : flowRole === 'hr'
                        ? `Cuenta ${activeTenant.hrEmail} · Usa el código simulado ${HR_DEMO_OTP}.`
                        : flowRole === 'leader1'
                          ? `Cuenta ${LEADER_DEMO_EMAIL} · Usa el código simulado ${LEADER_DEMO_OTP}.`
                          : flowRole === 'leader2'
                            ? `Cuenta ${LEADER2_DEMO_EMAIL} · Usa el código simulado ${LEADER2_DEMO_OTP}.`
                            : `Enviado por ${channel === 'email' ? 'correo electrónico' : 'SMS'} (notificación demo superior).`}
                </p>
              </div>

              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
                value={otpInput}
                onChange={(e) => handleOtpInputChange(e.target.value)}
                placeholder="000000"
                className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-4 py-3 text-center font-mono text-2xl font-semibold tracking-[0.35em] tabular-nums text-[#172B4D] dark:text-[#B6C2CF] focus:bg-[#FFFFFF] dark:focus:bg-[#22272B]"
              />

              {error && (
                <div className="rounded-md border border-[#DE350B]/40 bg-[#DE350B]/5 dark:bg-[#F87168]/10 px-3 py-2 text-xs text-[#DE350B] dark:text-[#F87168]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={otpInput.length < 6}
                className="w-full rounded-lg bg-[#0052CC] dark:bg-[#579DFF] py-3 text-sm font-semibold text-white dark:text-[#1D2125] disabled:opacity-50 min-h-[46px]"
              >
                Verificar e ingresar
              </button>
            </form>
          )}

          <p className="mt-6 text-center text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
            Cumplimiento Ley N° 29733 · Biometría local · Sin rastreo GPS continuo
          </p>
        </div>
      </main>
      <OfflineIndicator />
    </div>
  );
};
