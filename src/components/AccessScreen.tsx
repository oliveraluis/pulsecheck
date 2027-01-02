import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Moon,
  Shield,
  ShieldCheck,
  Smartphone,
  Sun,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import {
  bootstrapOwnerPrivateKey,
  canUsePlatformPasskey,
  fetchOwnerAuthStatus,
  getTrustedDevice,
  requestOwner2FAChallenge,
  requestServerLoginOtp,
  verifyExistingTrustedDeviceForLogin,
  verifyOwner2FA,
  verifyServerLoginOtp,
  type OwnerAuthStatus,
  type TrustedDeviceRecord,
} from '../lib/deviceAuth';
import { extractMembershipsFromEntry, resolveCrossDeviceUser } from '../lib/firestoreService';
import { lookupIdentifierHash } from '../lib/piiCrypto';
import { tenantSubdomainUrl } from '../lib/tenantSeed';
import {
  HR_ADMIN_EMAIL,
  LEADER_DEMO_EMAIL,
  LEADER2_DEMO_EMAIL,
  MASTER_ADMIN_EMAIL,
  PLATFORM_OWNER_EMAIL,
  type AccessIndexEntry,
  type AccessMembership,
  type ConsultoraTenant,
  type EmployeeRecord,
  type OtpChannel,
  type OtpSession,
  type PlatformSupportAccount,
  type TenantStaffAccount,
} from '../types';
import { KaypiLogoMark } from './KaypiLogoMark';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallButton } from './PWAInstallButton';

interface AccessScreenProps {
  darkMode: boolean;
  onToggleTheme: () => void;
  tenants: ConsultoraTenant[];
  activeTenant: ConsultoraTenant;
  onSelectTenant: (tenantId: string) => void;
  onResolvedRemoteUser?: (entry: AccessIndexEntry) => ConsultoraTenant;
  initialIdentifier?: string;
  directory: EmployeeRecord[];
  supportStaff?: PlatformSupportAccount[];
  signingInGoogle: boolean;
  googleError: string;
  onGoogleSignIn: () => void;
  onOtpAuthenticated: (session: OtpSession, ownerToken?: string) => void;
  onBackHome?: () => void;
}

type AccessStep = 'identify' | 'channel' | 'otp' | 'workspace_select' | 'owner_key' | 'owner_otp';

interface PendingIdentity {
  role: 'platform_support' | 'master' | 'hr' | 'leader1' | 'leader2' | 'staff_hr' | 'staff_leader' | 'employee';
  email: string;
  emailEnc?: string;
  emailMasked?: string;
  userKey: string;
  displayName: string;
  phone?: string;
  resolvedTenantId?: string;
  employee?: EmployeeRecord;
  staff?: TenantStaffAccount;
  supportAccount?: PlatformSupportAccount;
  remoteEntry?: AccessIndexEntry;
  memberships?: AccessMembership[];
  lockedToSingleTenant?: boolean;
}

function membershipRoleLabel(role: AccessMembership['role']): string {
  switch (role) {
    case 'platform_support':
      return 'Soporte Kaypi';
    case 'master':
      return 'Admin Maestro';
    case 'rrhh':
      return 'Recursos Humanos';
    case 'lider_pm':
      return 'Líder / PM';
    default:
      return 'Colaborador';
  }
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
  onResolvedRemoteUser,
  initialIdentifier,
  directory,
  supportStaff = [],
  signingInGoogle,
  googleError,
  onGoogleSignIn,
  onOtpAuthenticated,
  onBackHome,
}) => {
  const [identifier, setIdentifier] = useState(initialIdentifier || '');
  const [step, setStep] = useState<AccessStep>('identify');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Pending tenant user identity
  const [pendingUser, setPendingUser] = useState<PendingIdentity | null>(null);
  const [channel, setChannel] = useState<OtpChannel>('email');
  const [trustedDeviceForPending, setTrustedDeviceForPending] = useState<TrustedDeviceRecord | null>(null);
  const [passkeyAvailable, setPasskeyAvailable] = useState(false);
  const [verifyingPasskey, setVerifyingPasskey] = useState(false);

  // Server-backed OTP state (Login & Owner 2FA)
  const [challengeId, setChallengeId] = useState('');
  const [otpDeliveryMode, setOtpDeliveryMode] = useState<'dev_preview' | 'email' | null>(null);
  const [maskedDestination, setMaskedDestination] = useState('');
  const [previewOtpCode, setPreviewOtpCode] = useState('');
  const [otpInput, setOtpInput] = useState('');

  // Platform Owner 2FA state (Private Key + OTP; NEVER stored in localStorage)
  const [ownerStatus, setOwnerStatus] = useState<OwnerAuthStatus | null>(null);
  const [loadingOwnerStatus, setLoadingOwnerStatus] = useState(false);
  const [ownerEmailInput, setOwnerEmailInput] = useState('');
  const [ownerPrivateKeyInput, setOwnerPrivateKeyInput] = useState('');
  const [bootstrappedKey, setBootstrappedKey] = useState<{
    privateKey: string;
    keyHash: string;
    backupKey: string;
    backupKeyHash: string;
    createdAtIso: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<'primary' | 'backup' | null>(null);
  const [showDevQuick, setShowDevQuick] = useState(false);

  const isDevQuickAllowed = APP_CONFIG.isDevelopment && APP_CONFIG.enableMocks;

  useEffect(() => {
    if (initialIdentifier) {
      setIdentifier(initialIdentifier);
    }
  }, [initialIdentifier]);

  useEffect(() => {
    let active = true;
    void canUsePlatformPasskey().then((ok) => {
      if (active) setPasskeyAvailable(ok);
    });
    return () => {
      active = false;
    };
  }, []);

  const buildSessionForPending = (target: PendingIdentity): OtpSession => {
    const effectiveTenantId = target.resolvedTenantId || activeTenant.id;
    const effectiveTenant = tenants.find((t) => t.id === effectiveTenantId) || activeTenant;

    if (target.role === 'platform_support') {
      const sup = target.supportAccount;
      return {
        kind: 'platform_support',
        tenantId: effectiveTenantId,
        email: target.email || sup?.email || sup?.emailMasked || '',
        emailEnc: target.emailEnc || sup?.emailEnc,
        displayName: `${sup?.fullName || target.displayName} (Soporte Kaypi)`,
        anonymizedId:
          target.remoteEntry?.anonymizedId || `SUP-${(sup?.id || '0001').slice(-4).toUpperCase()}`,
        isPlatformOwner: false,
        isPlatformSupport: true,
        isMasterAdmin: false,
        isAdmin: false,
        isLeader: false,
        needsOnboarding: false,
      };
    }

    if (target.role === 'master') {
      return {
        kind: 'master_otp',
        tenantId: effectiveTenantId,
        email: target.email || effectiveTenant.managerEmail,
        emailEnc: target.emailEnc,
        displayName: `${target.displayName || effectiveTenant.managerName} (Admin Maestro)`,
        anonymizedId:
          target.remoteEntry?.anonymizedId || `GER-${effectiveTenant.slug.toUpperCase().slice(0, 4)}`,
        isPlatformOwner: false,
        isMasterAdmin: true,
        isAdmin: true,
        isLeader: true,
        needsOnboarding: false,
      };
    }
    if (target.role === 'staff_hr') {
      const staff = target.staff;
      return {
        kind: 'hr_otp',
        tenantId: effectiveTenantId,
        email: staff?.email || target.email,
        emailEnc: target.emailEnc,
        displayName: `${staff?.fullName || target.displayName} (RR.HH.)`,
        anonymizedId:
          target.remoteEntry?.anonymizedId || `RRHH-${(staff?.id || '0001').slice(-4).toUpperCase()}`,
        isPlatformOwner: false,
        isMasterAdmin: false,
        isAdmin: true,
        isLeader: true,
        needsOnboarding: false,
      };
    }
    if (target.role === 'staff_leader') {
      const staff = target.staff;
      return {
        kind: 'leader_otp',
        tenantId: effectiveTenantId,
        email: staff?.email || target.email,
        emailEnc: target.emailEnc,
        displayName: `${staff?.fullName || target.displayName} (Líder / PM)`,
        anonymizedId:
          target.remoteEntry?.anonymizedId || `LID-${(staff?.id || '0001').slice(-4).toUpperCase()}`,
        isPlatformOwner: false,
        isMasterAdmin: false,
        isAdmin: false,
        isLeader: true,
        needsOnboarding: false,
      };
    }
    if (target.role === 'hr') {
      return {
        kind: 'hr_otp',
        tenantId: effectiveTenantId,
        email: target.email || effectiveTenant.hrEmail || HR_ADMIN_EMAIL,
        emailEnc: target.emailEnc,
        displayName: target.displayName || 'Recursos Humanos',
        anonymizedId: target.remoteEntry?.anonymizedId || 'RRHH-0001',
        isPlatformOwner: false,
        isMasterAdmin: false,
        isAdmin: true,
        isLeader: true,
        needsOnboarding: false,
      };
    }
    if (target.role === 'leader1') {
      return {
        kind: 'leader_otp',
        tenantId: effectiveTenantId,
        email: LEADER_DEMO_EMAIL,
        displayName: 'Diego Paredes (Líder Técnico)',
        anonymizedId: 'LID-0102',
        isPlatformOwner: false,
        isMasterAdmin: false,
        isAdmin: false,
        isLeader: true,
        needsOnboarding: false,
      };
    }
    if (target.role === 'leader2') {
      return {
        kind: 'leader_otp',
        tenantId: effectiveTenantId,
        email: LEADER2_DEMO_EMAIL,
        displayName: 'Camila Mendoza (Líder Técnico)',
        anonymizedId: 'LID-0205',
        isPlatformOwner: false,
        isMasterAdmin: false,
        isAdmin: false,
        isLeader: true,
        needsOnboarding: false,
      };
    }
    const emp = target.employee;
    const remote = target.remoteEntry;
    return {
      kind: 'employee_otp',
      tenantId: effectiveTenantId,
      email: emp?.email || target.email || remote?.emailMasked || '',
      emailEnc: emp?.emailEnc || target.emailEnc || remote?.emailEnc,
      displayName: emp?.fullName || target.displayName,
      employeeId: emp?.id || remote?.employeeId || `emp_${remote?.anonymizedId || 'remote'}`,
      anonymizedId: emp?.anonymizedId || remote?.anonymizedId || 'EMP-REMOTE',
      isPlatformOwner: false,
      isMasterAdmin: false,
      isAdmin: false,
      isLeader: false,
      needsOnboarding: emp ? !emp.onboarded : !remote?.onboarded,
      memberships: target.memberships,
    };
  };

  const buildSessionForMembership = (
    m: AccessMembership,
    allMemberships: AccessMembership[]
  ): OtpSession => {
    if (m.role === 'platform_support') {
      return {
        kind: 'platform_support',
        tenantId: activeTenant.id,
        email: m.emailMasked || '',
        emailEnc: m.emailEnc,
        displayName: m.displayName.includes('Soporte')
          ? m.displayName
          : `${m.displayName} (Soporte Kaypi)`,
        anonymizedId: m.anonymizedId || 'SUP-REMOTE',
        isPlatformOwner: false,
        isPlatformSupport: true,
        isMasterAdmin: false,
        isAdmin: false,
        isLeader: false,
        needsOnboarding: false,
        memberships: allMemberships,
      };
    }
    const isMaster = m.role === 'master';
    const isHr = m.role === 'rrhh';
    const isLeader = m.role === 'lider_pm';
    return {
      kind: isMaster
        ? 'master_otp'
        : isHr
          ? 'hr_otp'
          : isLeader
            ? 'leader_otp'
            : 'employee_otp',
      tenantId: m.tenantId,
      email: m.emailMasked || '',
      emailEnc: m.emailEnc,
      displayName:
        isMaster && !m.displayName.includes('Admin')
          ? `${m.displayName} (Admin Maestro)`
          : isHr && !m.displayName.includes('RR.HH.')
            ? `${m.displayName} (RR.HH.)`
            : isLeader && !m.displayName.includes('Líder')
              ? `${m.displayName} (Líder / PM)`
              : m.displayName,
      employeeId:
        m.role === 'employee'
          ? m.employeeId || `emp_${m.anonymizedId || 'remote'}`
          : undefined,
      anonymizedId: m.anonymizedId || 'EMP-REMOTE',
      isPlatformOwner: false,
      isMasterAdmin: isMaster,
      isAdmin: isMaster || isHr,
      isLeader: isMaster || isHr || isLeader,
      needsOnboarding: m.role === 'employee' ? !m.onboarded : false,
      memberships: allMemberships,
    };
  };

  const completeVerifiedLogin = (target: PendingIdentity) => {
    const activeMemberships = (target.memberships || []).filter((m) => m.status !== 'inactivo');
    if (activeMemberships.length > 1 && !target.lockedToSingleTenant) {
      setStep('workspace_select');
      return;
    }
    const baseSession = buildSessionForPending(target);
    onOtpAuthenticated({
      ...baseSession,
      memberships: activeMemberships.length > 1 ? activeMemberships : baseSession.memberships,
    });
  };

  const handleSelectVerifiedMembership = (membership: AccessMembership) => {
    const allMemberships = (pendingUser?.memberships || [membership]).filter(
      (m) => m.status !== 'inactivo'
    );
    const entry: AccessIndexEntry = {
      ...membership,
      memberships: allMemberships,
    };
    const hydrated = onResolvedRemoteUser ? onResolvedRemoteUser(entry) : activeTenant;
    const session = buildSessionForMembership(
      { ...membership, tenantId: hydrated.id || membership.tenantId },
      allMemberships
    );
    onOtpAuthenticated(session);
  };

  const dispatchServerOtpForUser = async (target: PendingIdentity, chosenChannel: OtpChannel) => {
    setBusy(true);
    setError('');
    setChannel(chosenChannel);
    const res = await requestServerLoginOtp({
      tenantId: target.resolvedTenantId || activeTenant.id,
      userKey: target.userKey,
      email: target.email,
      emailEnc: target.emailEnc,
      userName: target.displayName,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setChallengeId(res.challengeId);
    setOtpDeliveryMode(res.deliveryMode);
    setMaskedDestination(res.maskedDestination);
    setPreviewOtpCode(res.previewCode || '');
    setOtpInput('');
    setStep('otp');
  };

  const handleIdentifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const raw = identifier.trim().toLowerCase();
    if (raw.length < 4) {
      setError('Ingresa tu correo corporativo, DNI o número de teléfono.');
      return;
    }

    // 1. PulseCheck Platform Owner (Hardened 2FA: Primary or Backup Email + Private Key + Server OTP)
    if (raw === PLATFORM_OWNER_EMAIL.toLowerCase()) {
      await openOwner2FAFlow(raw);
      return;
    }

    let resolved: PendingIdentity | null = null;

    // 1b. Internal Kaypi Support Staff (plaintext local match)
    if (supportStaff.length > 0) {
      const supMatch = supportStaff.find(
        (s) => !s.email.includes('•') && s.email.trim().toLowerCase() === raw
      );
      if (supMatch) {
        if (supMatch.status === 'suspendido') {
          setError('Tu acceso de Soporte Kaypi está suspendido. Contacta al Admin Maestro.');
          return;
        }
        resolved = {
          role: 'platform_support',
          email: supMatch.email.trim().toLowerCase(),
          emailEnc: supMatch.emailEnc,
          emailMasked: supMatch.emailMasked || supMatch.email,
          userKey: supMatch.email.trim().toLowerCase(),
          displayName: supMatch.fullName,
          phone: supMatch.phone && !supMatch.phone.includes('•') ? supMatch.phone : undefined,
          resolvedTenantId: activeTenant.id,
          supportAccount: supMatch,
          lockedToSingleTenant: true,
        };
      }
    }

    // 2. Tenant Admin Maestro (Gerente de Servicio)
    if (
      raw === activeTenant.managerEmail.toLowerCase() ||
      (APP_CONFIG.enableMocks && raw === MASTER_ADMIN_EMAIL.toLowerCase())
    ) {
      resolved = {
        role: 'master',
        email: activeTenant.managerEmail.toLowerCase(),
        userKey: activeTenant.managerEmail.toLowerCase(),
        displayName: activeTenant.managerName,
        phone: activeTenant.managerPhone,
      };
    }

    // 3. Dynamically provisioned tenant staff (RR.HH. or Líder / PM created by Admin Maestro)
    if (!resolved && activeTenant.staffAccounts && activeTenant.staffAccounts.length > 0) {
      const staffMatch = activeTenant.staffAccounts.find(
        (s) => s.email.trim().toLowerCase() === raw
      );
      if (staffMatch) {
        if (staffMatch.status === 'inactivo') {
          setError('Tu cuenta de gestión está suspendida. Contacta al Admin Maestro de tu consultora.');
          return;
        }
        resolved = {
          role: staffMatch.role === 'rrhh' ? 'staff_hr' : 'staff_leader',
          email: staffMatch.email.toLowerCase(),
          userKey: staffMatch.email.toLowerCase(),
          displayName: staffMatch.fullName,
          phone: staffMatch.phone,
          staff: staffMatch,
        };
      }
    }

    // 4. Initial / Legacy HR Admin or DEV demo leaders
    if (
      !resolved &&
      ((activeTenant.hrEmail && raw === activeTenant.hrEmail.toLowerCase()) ||
        (APP_CONFIG.enableMocks && raw === HR_ADMIN_EMAIL.toLowerCase()))
    ) {
      const hrEmail = (activeTenant.hrEmail || HR_ADMIN_EMAIL).toLowerCase();
      resolved = {
        role: 'hr',
        email: hrEmail,
        userKey: hrEmail,
        displayName: 'Recursos Humanos',
      };
    }

    if (!resolved && APP_CONFIG.enableMocks && raw === LEADER_DEMO_EMAIL.toLowerCase()) {
      resolved = {
        role: 'leader1',
        email: LEADER_DEMO_EMAIL.toLowerCase(),
        userKey: LEADER_DEMO_EMAIL.toLowerCase(),
        displayName: 'Diego Paredes',
      };
    }

    if (!resolved && APP_CONFIG.enableMocks && raw === LEADER2_DEMO_EMAIL.toLowerCase()) {
      resolved = {
        role: 'leader2',
        email: LEADER2_DEMO_EMAIL.toLowerCase(),
        userKey: LEADER2_DEMO_EMAIL.toLowerCase(),
        displayName: 'Camila Mendoza',
      };
    }

    // 5. Blind-index lookup against local encrypted staff, HR, and collaborator directory
    if (!resolved) {
      setBusy(true);
      const cleanPhone = raw.replace(/\s+/g, '');
      const idHash = await lookupIdentifierHash(raw);

      // 5.0 Check encrypted Platform Support Staff by blind-index hash
      if (idHash && supportStaff.length > 0) {
        const hashedSupport = supportStaff.find(
          (s) => s.emailHash === idHash || s.phoneHash === idHash
        );
        if (hashedSupport) {
          setBusy(false);
          if (hashedSupport.status === 'suspendido') {
            setError('Tu acceso de Soporte Kaypi está suspendido. Contacta al Admin Maestro.');
            return;
          }
          resolved = {
            role: 'platform_support',
            email: raw.includes('@') ? raw : hashedSupport.emailMasked || hashedSupport.email,
            emailEnc: hashedSupport.emailEnc,
            emailMasked: hashedSupport.emailMasked || hashedSupport.email,
            userKey: raw.includes('@') ? raw : hashedSupport.id.toLowerCase(),
            displayName: hashedSupport.fullName,
            phone: hashedSupport.phone && !hashedSupport.phone.includes('•') ? hashedSupport.phone : undefined,
            resolvedTenantId: activeTenant.id,
            supportAccount: hashedSupport,
            lockedToSingleTenant: true,
          };
        }
      }

      // 5a. Check activeTenant encrypted staffAccounts by blind-index hash
      if (!resolved && idHash && activeTenant.staffAccounts && activeTenant.staffAccounts.length > 0) {
        const hashedStaff = activeTenant.staffAccounts.find(
          (s) => s.emailHash === idHash || s.phoneHash === idHash
        );
        if (hashedStaff) {
          setBusy(false);
          if (hashedStaff.status === 'inactivo') {
            setError('Tu cuenta de gestión está suspendida. Contacta al Admin Maestro de tu consultora.');
            return;
          }
          resolved = {
            role: hashedStaff.role === 'rrhh' ? 'staff_hr' : 'staff_leader',
            email: raw.includes('@') ? raw : hashedStaff.emailMasked || hashedStaff.email,
            emailEnc: hashedStaff.emailEnc,
            emailMasked: hashedStaff.emailMasked || hashedStaff.email,
            userKey: raw.includes('@') ? raw : hashedStaff.id.toLowerCase(),
            displayName: hashedStaff.fullName,
            phone: hashedStaff.phone && !hashedStaff.phone.includes('•') ? hashedStaff.phone : undefined,
            resolvedTenantId: activeTenant.id,
            staff: hashedStaff,
          };
        }
      }

      // 5b. Check activeTenant encrypted hrEmail by blind-index hash
      if (!resolved && idHash && activeTenant.hrEmailHash && activeTenant.hrEmailHash === idHash) {
        setBusy(false);
        resolved = {
          role: 'hr',
          email: raw.includes('@') ? raw : activeTenant.hrEmailMasked || activeTenant.hrEmail,
          emailEnc: activeTenant.hrEmailEnc,
          emailMasked: activeTenant.hrEmailMasked || activeTenant.hrEmail,
          userKey: raw.includes('@') ? raw : `hr_${activeTenant.id}`,
          displayName: 'Recursos Humanos',
          resolvedTenantId: activeTenant.id,
        };
      }

      // 5c. Check collaborator local directory (blind index + legacy fallback)
      const found = !resolved
        ? directory.find(
            (emp) =>
              (idHash &&
                (emp.emailHash === idHash || emp.dniHash === idHash || emp.phoneHash === idHash)) ||
              (!emp.email.includes('•') && emp.email.toLowerCase() === raw) ||
              (!emp.dni.includes('•') && emp.dni.toLowerCase() === raw) ||
              (!emp.phone.includes('•') && emp.phone.replace(/\s+/g, '') === cleanPhone)
          )
        : undefined;

      if (!resolved && found) {
        setBusy(false);
        if (found.status === 'inactivo') {
          setError('Tu cuenta se encuentra inactiva. Contacta a Recursos Humanos.');
          return;
        }
        const safeEmail = raw.includes('@') ? raw : found.emailMasked || found.email;
        resolved = {
          role: 'employee',
          email: safeEmail,
          emailEnc: found.emailEnc,
          emailMasked: found.emailMasked || found.email,
          userKey: raw.includes('@') ? raw : found.anonymizedId.toLowerCase(),
          displayName: found.fullName,
          phone: found.phone && !found.phone.includes('•') ? found.phone : undefined,
          resolvedTenantId: activeTenant.id,
          employee: found,
        };
      } else if (!resolved) {
        // 6. Cross-tenant local staff lookup (plaintext OR blind-index hash)
        const otherTenantStaff = tenants
          .filter((t) => t.id !== activeTenant.id)
          .map((t) => {
            if (t.managerEmail && !t.managerEmail.includes('•') && t.managerEmail.toLowerCase() === raw) {
              return { tenant: t, kind: 'master' as const };
            }
            const staff = (t.staffAccounts || []).find(
              (s) =>
                (idHash && (s.emailHash === idHash || s.phoneHash === idHash)) ||
                (!s.email.includes('•') && s.email.trim().toLowerCase() === raw)
            );
            if (staff) return { tenant: t, kind: 'staff' as const, staff };
            if (
              (idHash && t.hrEmailHash && t.hrEmailHash === idHash) ||
              (t.hrEmail && !t.hrEmail.includes('•') && t.hrEmail.toLowerCase() === raw)
            ) {
              return { tenant: t, kind: 'hr' as const };
            }
            return null;
          })
          .find(Boolean);

        if (otherTenantStaff) {
          setBusy(false);
          onSelectTenant(otherTenantStaff.tenant.id);
          if (otherTenantStaff.kind === 'master') {
            resolved = {
              role: 'master',
              email: otherTenantStaff.tenant.managerEmail.toLowerCase(),
              userKey: otherTenantStaff.tenant.managerEmail.toLowerCase(),
              displayName: otherTenantStaff.tenant.managerName,
              phone: otherTenantStaff.tenant.managerPhone,
              resolvedTenantId: otherTenantStaff.tenant.id,
            };
          } else if (otherTenantStaff.kind === 'staff' && otherTenantStaff.staff) {
            if (otherTenantStaff.staff.status === 'inactivo') {
              setError('Tu cuenta de gestión está suspendida. Contacta al Admin Maestro de tu consultora.');
              return;
            }
            resolved = {
              role: otherTenantStaff.staff.role === 'rrhh' ? 'staff_hr' : 'staff_leader',
              email: raw.includes('@') ? raw : otherTenantStaff.staff.emailMasked || otherTenantStaff.staff.email,
              emailEnc: otherTenantStaff.staff.emailEnc,
              emailMasked: otherTenantStaff.staff.emailMasked || otherTenantStaff.staff.email,
              userKey: raw.includes('@') ? raw : otherTenantStaff.staff.id.toLowerCase(),
              displayName: otherTenantStaff.staff.fullName,
              phone:
                otherTenantStaff.staff.phone && !otherTenantStaff.staff.phone.includes('•')
                  ? otherTenantStaff.staff.phone
                  : undefined,
              resolvedTenantId: otherTenantStaff.tenant.id,
              staff: otherTenantStaff.staff,
            };
          } else {
            const hrEmail = raw.includes('@')
              ? raw
              : otherTenantStaff.tenant.hrEmailMasked || otherTenantStaff.tenant.hrEmail;
            resolved = {
              role: 'hr',
              email: hrEmail,
              emailEnc: otherTenantStaff.tenant.hrEmailEnc,
              emailMasked: otherTenantStaff.tenant.hrEmailMasked || otherTenantStaff.tenant.hrEmail,
              userKey: raw.includes('@') ? raw : `hr_${otherTenantStaff.tenant.id}`,
              displayName: 'Recursos Humanos',
              resolvedTenantId: otherTenantStaff.tenant.id,
            };
          }
        } else {
          // 7. Cross-device zero-PII blind-index lookup (Firestore /accessIndex/{hash} + server cache)
          const remoteRes = await resolveCrossDeviceUser(raw);
          setBusy(false);

          if (remoteRes.rateLimited) {
            setError('Demasiados intentos de verificación. Espera un minuto e intenta nuevamente.');
            return;
          }

          if (!remoteRes.entry) {
            setError(
              'Este usuario no figura en el padrón. Solo Recursos Humanos o el Admin Maestro puede habilitar tu acceso.'
            );
            return;
          }

          const entry = remoteRes.entry;
          const allMemberships = extractMembershipsFromEntry(entry);
          const activeMemberships = allMemberships.filter((m) => m.status !== 'inactivo');

          if (activeMemberships.length === 0) {
            setError('Tu cuenta se encuentra inactiva. Contacta a Recursos Humanos o al Admin Maestro.');
            return;
          }

          // Check if user explicitly arrived on a specific tenant URL (?tenant= or subdomain)
          const hasExplicitTenantParam =
            typeof window !== 'undefined' &&
            (new URLSearchParams(window.location.search).has('tenant') ||
              (window.location.hostname.endsWith(`.${APP_CONFIG.saasBaseDomain}`) &&
                !window.location.hostname.startsWith('www.')));

          const matchedForCurrentTenant = hasExplicitTenantParam
            ? activeMemberships.find(
                (m) => m.tenantId === activeTenant.id || m.tenantSlug === activeTenant.slug
              )
            : undefined;

          const primaryMembership = matchedForCurrentTenant || activeMemberships[0];
          const multiChoicePending = activeMemberships.length > 1 && !matchedForCurrentTenant;

          // Only hydrate tenant eagerly when single membership or explicitly locked to current subdomain
          const hydratedTenant =
            !multiChoicePending && onResolvedRemoteUser
              ? onResolvedRemoteUser({ ...primaryMembership, memberships: activeMemberships })
              : activeTenant;

          const typedEmail = raw.includes('@') ? raw : '';
          const mappedRole: PendingIdentity['role'] =
            primaryMembership.role === 'platform_support'
              ? 'platform_support'
              : primaryMembership.role === 'master'
                ? 'master'
                : primaryMembership.role === 'rrhh'
                  ? 'staff_hr'
                  : primaryMembership.role === 'lider_pm'
                    ? 'staff_leader'
                    : 'employee';

          resolved = {
            role: mappedRole,
            email: typedEmail || primaryMembership.emailMasked || '',
            emailEnc: primaryMembership.emailEnc,
            emailMasked: primaryMembership.emailMasked,
            userKey: typedEmail || primaryMembership.anonymizedId.toLowerCase(),
            displayName: primaryMembership.displayName,
            resolvedTenantId:
              mappedRole === 'platform_support'
                ? activeTenant.id
                : multiChoicePending
                  ? primaryMembership.tenantId
                  : hydratedTenant.id || primaryMembership.tenantId,
            remoteEntry: { ...primaryMembership, memberships: activeMemberships },
            memberships: activeMemberships,
            lockedToSingleTenant:
              mappedRole === 'platform_support' ? true : Boolean(matchedForCurrentTenant),
          };
        }
      }
    }

    setPendingUser(resolved);
    const effectiveTenantId = resolved.resolvedTenantId || activeTenant.id;
    const linkedDevice = getTrustedDevice(effectiveTenantId, resolved.userKey);
    setTrustedDeviceForPending(linkedDevice);

    // If collaborator OR user already has a linked Face ID / Passkey device on this phone, let them choose Face ID or OTP
    if (resolved.role === 'employee' || (linkedDevice && passkeyAvailable)) {
      setStep('channel');
      return;
    }

    // Otherwise dispatch OTP directly to their corporate email
    await dispatchServerOtpForUser(resolved, 'email');
  };

  const handlePasskeyQuickLogin = async () => {
    if (!pendingUser) return;
    setVerifyingPasskey(true);
    setError('');
    const result = await verifyExistingTrustedDeviceForLogin({
      tenantId: pendingUser.resolvedTenantId || activeTenant.id,
      userKey: pendingUser.userKey,
    });
    setVerifyingPasskey(false);
    if (!result.ok) {
      setError(result.message || 'No se pudo validar con Face ID / Huella. Usa código OTP.');
      return;
    }
    completeVerifiedLogin(pendingUser);
  };

  const handleVerifyLoginOtp = async (candidate: string) => {
    if (!pendingUser) return;
    const clean = candidate.replace(/\D/g, '').slice(0, 6);
    if (clean.length < 6) {
      setError('Ingresa los 6 dígitos del código OTP.');
      return;
    }
    setBusy(true);
    setError('');
    const res = await verifyServerLoginOtp({ challengeId, code: clean });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setPreviewOtpCode('');
    completeVerifiedLogin(pendingUser);
  };

  // --- Platform Owner 2FA Handlers (Primary + Break-Glass Backup) ---
  const openOwner2FAFlow = async (prefillEmail?: string) => {
    setError('');
    setPendingUser(null);
    setOwnerEmailInput((prefillEmail || identifier).trim().toLowerCase());
    setOwnerPrivateKeyInput('');
    setBootstrappedKey(null);
    setChallengeId('');
    setPreviewOtpCode('');
    setOtpInput('');
    setStep('owner_key');
    setLoadingOwnerStatus(true);
    const st = await fetchOwnerAuthStatus();
    setOwnerStatus(st);
    setLoadingOwnerStatus(false);
  };

  const handleBootstrapOwnerKey = async () => {
    const targetEmail = ownerEmailInput.trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes('@')) {
      setError('Ingresa el correo del Director de Plataforma configurado en PLATFORM_OWNER_EMAIL antes de generar las llaves.');
      return;
    }
    setBusy(true);
    setError('');
    const res = await bootstrapOwnerPrivateKey(targetEmail);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setBootstrappedKey({
      privateKey: res.privateKey,
      keyHash: res.keyHash,
      backupKey: res.backupKey,
      backupKeyHash: res.backupKeyHash,
      createdAtIso: res.createdAtIso,
    });
    setOwnerPrivateKeyInput(res.privateKey);
    const st = await fetchOwnerAuthStatus();
    if (st) setOwnerStatus(st);
  };

  const handleCopyBootstrappedKey = async (kind: 'primary' | 'backup') => {
    if (!bootstrappedKey) return;
    const value = kind === 'primary' ? bootstrappedKey.privateKey : bootstrappedKey.backupKey;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(kind);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setError('No se pudo copiar al portapapeles. Usa los botones de descarga.');
    }
  };

  const triggerTextDownload = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadOwnerKeyFile = (kind: 'primary' | 'backup') => {
    if (!bootstrappedKey) return;
    const emailLabel = ownerEmailInput.trim().toLowerCase() || PLATFORM_OWNER_EMAIL;
    if (kind === 'primary') {
      const content = [
        '# Kaypi — Llave Privada Principal (CONFIDENCIAL · USO DIARIO)',
        `# Generada: ${bootstrappedKey.createdAtIso}`,
        `# Correo principal: ${emailLabel}`,
        '#',
        '# 1) Guarda PRIVATE_KEY en tu gestor de contraseñas (1Password / Bitwarden).',
        '# 2) Pega PLATFORM_OWNER_KEY_HASH (solo el hash scrypt) en Render Secrets.',
        '# 3) Borra este archivo de Descargas luego de resguardarlo.',
        '',
        `PLATFORM_OWNER_EMAIL=${emailLabel}`,
        `# Llave para ingresar al Backoffice (NO subir a Render si usas el hash):`,
        `PRIVATE_KEY=${bootstrappedKey.privateKey}`,
        `# Variable recomendada para Render Secrets:`,
        `PLATFORM_OWNER_KEY_HASH=${bootstrappedKey.keyHash}`,
        '',
      ].join('\n');
      triggerTextDownload(content, 'kaypi-owner-primary.key');
      return;
    }

    const backupContent = [
      '# Kaypi — Llave de Emergencia / Backup (CONFIDENCIAL · SOLO OFFLINE)',
      `# Generada: ${bootstrappedKey.createdAtIso}`,
      '#',
      '# 1) Guárdala SEPARADA de tu llave principal (USB cifrada, caja fuerte o copia impresa).',
      '# 2) Configura PLATFORM_OWNER_BACKUP_EMAIL (otro correo en otro proveedor) y PLATFORM_OWNER_BACKUP_KEY_HASH en Render Secrets.',
      '# 3) Al ingresar con esta llave de emergencia se revocan automáticamente todas las sesiones previas.',
      '# 4) Borra este archivo de Descargas luego de resguardarlo.',
      '',
      'PLATFORM_OWNER_BACKUP_EMAIL=tu_correo_de_respaldo@otroproveedor.com',
      '# Llave de emergencia para recuperar el Backoffice:',
      `BACKUP_RECOVERY_KEY=${bootstrappedKey.backupKey}`,
      '# Variable recomendada para Render Secrets:',
      `PLATFORM_OWNER_BACKUP_KEY_HASH=${bootstrappedKey.backupKeyHash}`,
      '',
    ].join('\n');
    triggerTextDownload(backupContent, 'kaypi-owner-backup.key');
  };

  const handleOwnerKeySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const targetEmail = ownerEmailInput.trim().toLowerCase();
    const key = ownerPrivateKeyInput.trim();
    if (!targetEmail || !targetEmail.includes('@')) {
      setError('Ingresa tu correo de Director de Plataforma (principal o de respaldo).');
      return;
    }
    if (key.length < 16) {
      setError('Ingresa tu llave privada completa (mínimo 16 caracteres).');
      return;
    }
    setBusy(true);
    const res = await requestOwner2FAChallenge({
      email: targetEmail,
      privateKey: key,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    // Immediately clear private key from component state once validated by server
    setOwnerPrivateKeyInput('');
    setBootstrappedKey(null);
    setChallengeId(res.challengeId);
    setOtpDeliveryMode(res.deliveryMode);
    setMaskedDestination(res.maskedDestination);
    setPreviewOtpCode(res.previewCode || '');
    setOtpInput('');
    setStep('owner_otp');
  };

  const handleVerifyOwnerOtp = async (candidate: string) => {
    const clean = candidate.replace(/\D/g, '').slice(0, 6);
    if (clean.length < 6) {
      setError('Ingresa los 6 dígitos del código 2FA.');
      return;
    }
    setBusy(true);
    setError('');
    const res = await verifyOwner2FA({ challengeId, code: clean });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setPreviewOtpCode('');
    const resolvedEmail = res.ownerEmail || ownerEmailInput.trim().toLowerCase() || PLATFORM_OWNER_EMAIL;
    onOtpAuthenticated(
      {
        kind: 'platform_owner',
        tenantId: activeTenant.id,
        email: resolvedEmail,
        displayName:
          res.accountType === 'backup'
            ? 'Director de Plataforma (Respaldo)'
            : 'Director de Plataforma',
        anonymizedId: 'PLATFORM-OWNER',
        isPlatformOwner: true,
        isMasterAdmin: true,
        isAdmin: true,
        isLeader: true,
        needsOnboarding: false,
      },
      res.ownerToken
    );
  };

  const handleDevOwnerQuickBypass = () => {
    if (!isDevQuickAllowed) return;
    onOtpAuthenticated({
      kind: 'platform_owner',
      tenantId: activeTenant.id,
      email: ownerEmailInput.trim().toLowerCase() || PLATFORM_OWNER_EMAIL,
      displayName: 'Director de Plataforma (DEV)',
      anonymizedId: 'PLATFORM-OWNER',
      isPlatformOwner: true,
      isMasterAdmin: true,
      isAdmin: true,
      isLeader: true,
      needsOnboarding: false,
    });
  };

  const resetToStart = () => {
    setStep('identify');
    setError('');
    setOtpInput('');
    setPreviewOtpCode('');
    setChallengeId('');
    setOwnerEmailInput('');
    setOwnerPrivateKeyInput('');
    setBootstrappedKey(null);
  };

  return (
    <div className="min-h-screen bg-[#F4F5F7] dark:bg-[#1D2125] flex flex-col">
      {/* DEV-Only OTP Preview Banner (server NEVER returns previewCode in QA / Production) */}
      {previewOtpCode && otpDeliveryMode === 'dev_preview' && (step === 'otp' || step === 'owner_otp') && (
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
                {step === 'owner_otp'
                  ? '2FA Director de Plataforma (vista previa DEV)'
                  : 'OTP de acceso (vista previa DEV)'}
              </p>
              <p className="font-mono text-lg font-semibold tracking-widest tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                {previewOtpCode}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setOtpInput(previewOtpCode);
              if (step === 'owner_otp') {
                void handleVerifyOwnerOtp(previewOtpCode);
              } else {
                void handleVerifyLoginOtp(previewOtpCode);
              }
            }}
            className="rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-3 py-1.5 text-xs font-medium text-white dark:text-[#1D2125] whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            Usar código
          </button>
        </div>
      )}

      <header className="w-full border-b border-[#E4E6EB] dark:border-[#2C333A] bg-[#FFFFFF] dark:bg-[#22272B]">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <KaypiLogoMark size="sm" />
            <span className="text-base font-bold tracking-tight text-[#172B4D] dark:text-[#F1F5F9]">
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
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#F1F5F9] hover:bg-[#F7F8FA] dark:hover:bg-[#2C333A] transition whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Inicio
              </button>
            )}
            <PWAInstallButton />
            <button
              type="button"
              onClick={onToggleTheme}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-[#DFE1E6] dark:border-[#38414A] text-[#5E6C84] dark:text-[#8C9BAB] hover:bg-[#F7F8FA] dark:hover:bg-[#2C333A] transition"
              aria-label="Cambiar tema claro u oscuro"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-7 sm:p-9 shadow-[0_8px_30px_rgba(23,43,77,0.04)] dark:shadow-none">
          <div className="text-center">
            {step === 'owner_key' || step === 'owner_otp' ? (
              <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#0052CC] dark:bg-[#579DFF]">
                <ShieldCheck className="h-5 w-5 text-white dark:text-[#1D2125]" />
              </span>
            ) : (
              <KaypiLogoMark size="lg" className="mx-auto" />
            )}
            <h1 className="mt-4 text-xl font-semibold tracking-tight text-[#172B4D] dark:text-[#F1F5F9] text-balance">
              {step === 'owner_key' || step === 'owner_otp'
                ? `Acceso Maestro ${APP_CONFIG.appName}`
                : step === 'workspace_select'
                  ? 'Elige tu consultora'
                  : (pendingUser?.memberships?.length || 0) > 1 && !pendingUser?.lockedToSingleTenant && step !== 'identify'
                    ? APP_CONFIG.appName
                    : activeTenant.name}
            </h1>
            <p className="mt-1 font-mono text-[11px] text-[#0052CC] dark:text-[#579DFF]">
              {step === 'owner_key' || step === 'owner_otp'
                ? '2FA Obligatorio · Llave Privada + Código'
                : step === 'workspace_select'
                  ? 'Identidad verificada'
                  : (pendingUser?.memberships?.length || 0) > 1 && !pendingUser?.lockedToSingleTenant && step !== 'identify'
                    ? 'Verificación segura'
                    : tenantSubdomainUrl(activeTenant.slug)}
            </p>
            <p className="mt-2 text-xs text-[#5E6C84] dark:text-[#9FADBC] leading-relaxed">
              {step === 'owner_key' || step === 'owner_otp'
                ? 'Consola protegida para gestionar consultoras y accesos maestros.'
                : step === 'workspace_select'
                  ? '¿Con qué consultora trabajarás hoy?'
                  : (pendingUser?.memberships?.length || 0) > 1 && !pendingUser?.lockedToSingleTenant && step !== 'identify'
                    ? 'Confirma tu identidad antes de mostrar tus espacios activos.'
                    : 'Ingresa con tu correo corporativo o DNI.'}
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

          {/* STEP 1: IDENTIFY */}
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
                  placeholder="Ej: usuario@consultora.pe o tu DNI"
                  className="mt-1.5 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3.5 py-2.5 text-sm text-[#172B4D] dark:text-[#B6C2CF] focus:bg-[#FFFFFF] dark:focus:bg-[#22272B] min-h-[46px]"
                />
              </div>

              {error && (
                <div className="rounded-md border border-[#DE350B]/40 bg-[#DE350B]/5 dark:bg-[#F87168]/10 px-3 py-2 text-xs text-[#DE350B] dark:text-[#F87168]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0052CC] dark:bg-[#579DFF] px-5 py-3 text-sm font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[48px] disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                {busy ? 'Verificando…' : 'Continuar'}
              </button>

              {isDevQuickAllowed && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowDevQuick((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0] transition"
                  >
                    {showDevQuick ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                    {showDevQuick ? 'Ocultar accesos de prueba' : 'Ver accesos rápidos de prueba (DEV)'}
                  </button>
                  {showDevQuick && (
                    <div className="mt-2 rounded-lg bg-[#F7F8FA] dark:bg-[#1D2125] border border-[#E4E6EB] dark:border-[#38414A] px-3 py-2.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] space-y-1">
                      <p>
                        Director de Plataforma 2FA:{' '}
                        <button
                          type="button"
                          onClick={() => setIdentifier(PLATFORM_OWNER_EMAIL)}
                          className="font-mono font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline"
                        >
                          {PLATFORM_OWNER_EMAIL}
                        </button>
                      </p>
                      <p>
                        Admin Maestro:{' '}
                        <button
                          type="button"
                          onClick={() => setIdentifier(activeTenant.managerEmail)}
                          className="font-mono font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline"
                        >
                          {activeTenant.managerEmail}
                        </button>
                      </p>
                      {activeTenant.hrEmail && (
                        <p>
                          RR.HH.:{' '}
                          <button
                            type="button"
                            onClick={() => setIdentifier(activeTenant.hrEmail)}
                            className="font-mono font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline"
                          >
                            {activeTenant.hrEmail}
                          </button>
                        </p>
                      )}
                      <p>
                        Líderes:{' '}
                        <button
                          type="button"
                          onClick={() => setIdentifier(LEADER_DEMO_EMAIL)}
                          className="font-mono font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline"
                        >
                          {LEADER_DEMO_EMAIL}
                        </button>{' '}
                        ·{' '}
                        <button
                          type="button"
                          onClick={() => setIdentifier(LEADER2_DEMO_EMAIL)}
                          className="font-mono font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline"
                        >
                          {LEADER2_DEMO_EMAIL}
                        </button>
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
                </div>
              )}

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-[#E4E6EB] dark:border-[#38414A]" />
                <span className="mx-3 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                  o continúa con Google
                </span>
                <div className="flex-grow border-t border-[#E4E6EB] dark:border-[#38414A]" />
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
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-4 py-2.5 text-sm font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#F7F8FA] dark:hover:bg-[#2C333A] transition min-h-[46px] disabled:opacity-50"
              >
                {signingInGoogle ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Shield className="h-4 w-4 text-[#0052CC] dark:text-[#579DFF]" />
                )}
                Continuar con Google
              </button>

              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => void openOwner2FAFlow()}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#0052CC] dark:hover:text-[#579DFF] transition-colors"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Acceso Backoffice (Director de Plataforma 2FA)
                </button>
              </div>
            </form>
          )}

          {/* STEP 2A: PLATFORM OWNER 2FA — FACTOR 1 (PRIMARY OR BACKUP KEY + ONE-TIME BOOTSTRAP) */}
          {step === 'owner_key' && (
            <div className="mt-6 space-y-4">
              <button
                type="button"
                onClick={resetToStart}
                className="inline-flex items-center gap-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Volver
              </button>

              {loadingOwnerStatus ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#0052CC] dark:text-[#579DFF]" />
                  Verificando configuración de llaves maestras…
                </div>
              ) : ownerStatus && !ownerStatus.configured && !bootstrappedKey ? (
                <div className="space-y-4">
                  <div className="rounded-lg border border-[#0052CC]/30 dark:border-[#579DFF]/40 bg-[#F4F5F7] dark:bg-[#1D2125] p-4 space-y-2">
                    <p className="text-xs font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                      Inicialización única de Llave Principal + Llave de Emergencia
                    </p>
                    <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
                      Este entorno aún no tiene configurada{' '}
                      <span className="font-mono text-[#172B4D] dark:text-[#B6C2CF]">
                        PLATFORM_OWNER_KEY_HASH
                      </span>
                      . Al inicializar se generan dos llaves independientes de 256 bits: una principal para uso diario y otra de respaldo offline por si pierdes acceso a tu cuenta principal.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="owner-bootstrap-email"
                      className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]"
                    >
                      Correo maestro configurado en Render (PLATFORM_OWNER_EMAIL)
                    </label>
                    <input
                      id="owner-bootstrap-email"
                      type="email"
                      required
                      value={ownerEmailInput}
                      onChange={(e) => {
                        setOwnerEmailInput(e.target.value);
                        setError('');
                      }}
                      placeholder="tu_correo@dominio.com"
                      className="mt-1.5 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3.5 py-2.5 text-sm text-[#172B4D] dark:text-[#B6C2CF] focus:bg-[#FFFFFF] dark:focus:bg-[#22272B] min-h-[46px]"
                    />
                  </div>

                  {error && (
                    <div className="rounded-md border border-[#DE350B]/40 bg-[#DE350B]/5 px-3 py-2 text-xs text-[#DE350B] dark:text-[#F87168]">
                      {error}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleBootstrapOwnerKey}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0052CC] dark:bg-[#579DFF] py-3 text-sm font-semibold text-white dark:text-[#1D2125] min-h-[48px] disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
                    Generar par de llaves (Principal + Respaldo)
                  </button>

                  {isDevQuickAllowed && (
                    <button
                      type="button"
                      onClick={handleDevOwnerQuickBypass}
                      className="w-full text-center text-xs text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#0052CC] dark:hover:text-[#579DFF] py-1"
                    >
                      Saltar 2FA (solo acceso rápido en DEV)
                    </button>
                  )}
                </div>
              ) : bootstrappedKey ? (
                <div className="space-y-4">
                  <div className="rounded-lg border border-[#FF991F]/50 bg-[#FF991F]/5 dark:bg-[#F5CD47]/10 p-4 space-y-3">
                    <p className="text-xs font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                      Guarda ambas llaves ahora (no volverán a mostrarse)
                    </p>

                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                        1. Llave Principal (uso diario — guardar en 1Password / Bitwarden)
                      </p>
                      <p className="font-mono text-[11px] break-all rounded-md bg-[#FFFFFF] dark:bg-[#1D2125] border border-[#DFE1E6] dark:border-[#38414A] p-2 text-[#172B4D] dark:text-[#B6C2CF] select-all">
                        {bootstrappedKey.privateKey}
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyBootstrappedKey('primary')}
                          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] min-h-[38px]"
                        >
                          {copiedKey === 'primary' ? (
                            <Check className="h-3.5 w-3.5 text-[#00875A]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copiedKey === 'primary' ? 'Copiada' : 'Copiar principal'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadOwnerKeyFile('primary')}
                          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] min-h-[38px]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Descargar .key
                        </button>
                      </div>
                    </div>

                    <div className="border-t border-[#DFE1E6] dark:border-[#38414A] pt-3 space-y-1.5">
                      <p className="text-[11px] font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                        2. Llave de Emergencia / Backup (guardar offline en bóveda o caja fuerte)
                      </p>
                      <p className="font-mono text-[11px] break-all rounded-md bg-[#FFFFFF] dark:bg-[#1D2125] border border-[#DFE1E6] dark:border-[#38414A] p-2 text-[#172B4D] dark:text-[#B6C2CF] select-all">
                        {bootstrappedKey.backupKey}
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyBootstrappedKey('backup')}
                          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] min-h-[38px]"
                        >
                          {copiedKey === 'backup' ? (
                            <Check className="h-3.5 w-3.5 text-[#00875A]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copiedKey === 'backup' ? 'Copiada' : 'Copiar respaldo'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadOwnerKeyFile('backup')}
                          className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] min-h-[38px]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Descargar backup
                        </button>
                      </div>
                    </div>

                    <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
                      En Render pega únicamente los hashes{' '}
                      <span className="font-mono text-[#172B4D] dark:text-[#B6C2CF]">
                        PLATFORM_OWNER_KEY_HASH
                      </span>{' '}
                      y{' '}
                      <span className="font-mono text-[#172B4D] dark:text-[#B6C2CF]">
                        PLATFORM_OWNER_BACKUP_KEY_HASH
                      </span>{' '}
                      incluidos dentro de cada archivo descargado.
                    </p>
                  </div>

                  {error && (
                    <div className="rounded-md border border-[#DE350B]/40 bg-[#DE350B]/5 px-3 py-2 text-xs text-[#DE350B] dark:text-[#F87168]">
                      {error}
                    </div>
                  )}

                  <form onSubmit={handleOwnerKeySubmit}>
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0052CC] dark:bg-[#579DFF] py-3 text-sm font-semibold text-white dark:text-[#1D2125] min-h-[48px] disabled:opacity-60"
                    >
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                      Ya las guardé · Enviar OTP (Paso 2/2)
                    </button>
                  </form>
                </div>
              ) : (
                <form onSubmit={handleOwnerKeySubmit} className="space-y-4">
                  <div>
                    <p className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                      Factor 1 de 2: Credencial Director de Plataforma
                    </p>
                    <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                      Ingresa tu correo maestro (principal o de respaldo) y su llave privada. Si usas la cuenta de respaldo, se revocarán automáticamente todas las sesiones previas.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="owner-email-input"
                      className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]"
                    >
                      Correo Director de Plataforma (principal o respaldo)
                    </label>
                    <input
                      id="owner-email-input"
                      type="email"
                      autoComplete="username"
                      required
                      value={ownerEmailInput}
                      onChange={(e) => {
                        setOwnerEmailInput(e.target.value);
                        setError('');
                      }}
                      placeholder="owner@kaypi.pe"
                      className="mt-1.5 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3.5 py-2.5 text-sm text-[#172B4D] dark:text-[#B6C2CF] focus:bg-[#FFFFFF] dark:focus:bg-[#22272B] min-h-[46px]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="owner-private-key"
                      className="block text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF]"
                    >
                      Llave privada maestra o de emergencia
                    </label>
                    <input
                      id="owner-private-key"
                      type="password"
                      autoComplete="off"
                      required
                      value={ownerPrivateKeyInput}
                      onChange={(e) => {
                        setOwnerPrivateKeyInput(e.target.value);
                        setError('');
                      }}
                      placeholder="pc_pk_... o pc_bk_..."
                      className="mt-1.5 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3.5 py-2.5 font-mono text-xs text-[#172B4D] dark:text-[#B6C2CF] focus:bg-[#FFFFFF] dark:focus:bg-[#22272B] min-h-[46px]"
                    />
                  </div>

                  {error && (
                    <div className="rounded-md border border-[#DE350B]/40 bg-[#DE350B]/5 px-3 py-2 text-xs text-[#DE350B] dark:text-[#F87168]">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy || ownerPrivateKeyInput.trim().length < 16 || !ownerEmailInput.includes('@')}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0052CC] dark:bg-[#579DFF] py-3 text-sm font-semibold text-white dark:text-[#1D2125] min-h-[48px] disabled:opacity-50"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
                    Validar llave y enviar OTP
                  </button>

                  {isDevQuickAllowed && (
                    <button
                      type="button"
                      onClick={handleDevOwnerQuickBypass}
                      className="w-full text-center text-xs text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#0052CC] dark:hover:text-[#579DFF] py-1"
                    >
                      Saltar 2FA (solo acceso rápido en DEV)
                    </button>
                  )}
                </form>
              )}
            </div>
          )}

          {/* STEP 2B: PLATFORM OWNER 2FA — FACTOR 2 (OTP) */}
          {step === 'owner_otp' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleVerifyOwnerOtp(otpInput);
              }}
              className="mt-6 space-y-4"
            >
              <button
                type="button"
                onClick={resetToStart}
                className="inline-flex items-center gap-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Cancelar
              </button>

              <div>
                <p className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                  Factor 2 de 2: Código OTP
                </p>
                <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                  {otpDeliveryMode === 'dev_preview'
                    ? `Entorno DEV: usa el código de 6 dígitos del aviso superior (${maskedDestination}).`
                    : `Enviamos un código único de 6 dígitos a ${maskedDestination}.`}
                </p>
              </div>

              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
                value={otpInput}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                  setOtpInput(digits);
                  setError('');
                  if (digits.length === 6) {
                    void handleVerifyOwnerOtp(digits);
                  }
                }}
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
                disabled={busy || otpInput.length < 6}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0052CC] dark:bg-[#579DFF] py-3 text-sm font-semibold text-white dark:text-[#1D2125] disabled:opacity-50 min-h-[48px]"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                Verificar 2FA e ingresar
              </button>
            </form>
          )}

          {/* STEP 2C: VERIFICATION METHOD (FACE ID / PASSKEY QUICK ACCESS OR OTP) */}
          {step === 'channel' && pendingUser && (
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
                  Hola, {pendingUser.displayName.split(' ')[0]}
                </p>
                <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                  {trustedDeviceForPending && passkeyAvailable
                    ? 'Reconocimos tu dispositivo confiable. Desbloquea con Face ID / Huella o usa un código OTP.'
                    : (pendingUser.employee && !pendingUser.employee.onboarded) ||
                        (pendingUser.remoteEntry &&
                          pendingUser.remoteEntry.role === 'employee' &&
                          !pendingUser.remoteEntry.onboarded)
                      ? 'Es tu primer ingreso. Recibe tu código OTP de verificación:'
                      : 'Elige cómo validar tu acceso:'}
                </p>
              </div>

              {error && (
                <div className="rounded-md border border-[#DE350B]/40 bg-[#DE350B]/5 dark:bg-[#F87168]/10 px-3 py-2 text-xs text-[#DE350B] dark:text-[#F87168]">
                  {error}
                </div>
              )}

              <div className="space-y-2.5">
                {trustedDeviceForPending && passkeyAvailable && (
                  <button
                    type="button"
                    disabled={verifyingPasskey || busy}
                    onClick={handlePasskeyQuickLogin}
                    className="w-full flex items-center gap-3 rounded-xl border border-[#0052CC] dark:border-[#579DFF] bg-[#0052CC] dark:bg-[#579DFF] p-3.5 text-left text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[56px] disabled:opacity-60"
                  >
                    {verifyingPasskey ? (
                      <Loader2 className="h-5 w-5 animate-spin shrink-0" />
                    ) : (
                      <Fingerprint className="h-5 w-5 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">
                        Ingresar con Face ID / Huella
                      </p>
                      <p className="text-xs opacity-85 truncate">
                        {trustedDeviceForPending.deviceLabel} · Desbloqueo nativo
                      </p>
                    </div>
                  </button>
                )}

                <button
                  type="button"
                  disabled={busy || verifyingPasskey}
                  onClick={() => void dispatchServerOtpForUser(pendingUser, 'email')}
                  className="w-full flex items-center gap-3 rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/60 dark:bg-[#1D2125] p-3.5 text-left hover:border-[#0052CC] dark:hover:border-[#579DFF] transition min-h-[54px] disabled:opacity-60"
                >
                  <Mail className="h-5 w-5 text-[#0052CC] dark:text-[#579DFF] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                      Código OTP al correo
                    </p>
                    <p className="text-xs font-mono text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                      {pendingUser.emailMasked ||
                        (pendingUser.email.includes('•') || pendingUser.email.includes('*')
                          ? pendingUser.email
                          : maskEmail(pendingUser.email))}
                    </p>
                  </div>
                </button>

                {pendingUser.phone && (
                  <button
                    type="button"
                    disabled={busy || verifyingPasskey}
                    onClick={() => void dispatchServerOtpForUser(pendingUser, 'sms')}
                    className="w-full flex items-center gap-3 rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/60 dark:bg-[#1D2125] p-3.5 text-left hover:border-[#0052CC] dark:hover:border-[#579DFF] transition min-h-[54px] disabled:opacity-60"
                  >
                    <Smartphone className="h-5 w-5 text-[#0052CC] dark:text-[#579DFF] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                        Código OTP (respaldo teléfono)
                      </p>
                      <p className="text-xs font-mono text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                        {maskPhone(pendingUser.phone)}
                      </p>
                    </div>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* STEP 3: SERVER-VERIFIED LOGIN OTP */}
          {step === 'otp' && pendingUser && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleVerifyLoginOtp(otpInput);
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
                  {pendingUser.role === 'master'
                    ? 'Verificación Admin Maestro'
                    : pendingUser.role === 'hr' || pendingUser.role === 'staff_hr'
                      ? 'Verificación Recursos Humanos'
                      : pendingUser.role === 'leader1' ||
                          pendingUser.role === 'leader2' ||
                          pendingUser.role === 'staff_leader'
                        ? 'Verificación Líder / PM'
                        : 'Ingresa tu código OTP'}
                </p>
                <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                  {otpDeliveryMode === 'dev_preview'
                    ? `Entorno DEV: usa el código mostrado en el aviso superior (${maskedDestination}).`
                    : `Enviamos un código de 6 dígitos a ${maskedDestination} (${channel === 'sms' ? 'respaldo correo' : 'correo corporativo'}).`}
                </p>
              </div>

              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
                value={otpInput}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                  setOtpInput(digits);
                  setError('');
                  if (digits.length === 6) {
                    void handleVerifyLoginOtp(digits);
                  }
                }}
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
                disabled={busy || otpInput.length < 6}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0052CC] dark:bg-[#579DFF] py-3 text-sm font-semibold text-white dark:text-[#1D2125] disabled:opacity-50 min-h-[48px]"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Verificar e ingresar
              </button>
            </form>
          )}

          {/* STEP 4: MULTI-CONSULTORA WORKSPACE PICKER (Shown ONLY AFTER identity verification) */}
          {step === 'workspace_select' && pendingUser?.memberships && (
            <div className="mt-6 space-y-3">
              {pendingUser.memberships
                .filter((m) => m.status !== 'inactivo')
                .map((m) => (
                  <button
                    key={`${m.tenantId}_${m.anonymizedId}`}
                    type="button"
                    onClick={() => handleSelectVerifiedMembership(m)}
                    className="w-full flex items-center justify-between gap-3 rounded-xl border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] hover:border-[#0052CC] dark:hover:border-[#579DFF] hover:bg-[#FFFFFF] dark:hover:bg-[#2C333A] px-4 py-3.5 text-left transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0052CC]/10 dark:bg-[#579DFF]/15 text-[#0052CC] dark:text-[#579DFF]">
                        <Building2 className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#172B4D] dark:text-[#F1F5F9] truncate">
                          {m.tenantName}
                        </p>
                        <p className="text-xs text-[#5E6C84] dark:text-[#9FADBC] truncate">
                          {membershipRoleLabel(m.role)} · {m.emailMasked}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-[#5E6C84] dark:text-[#8C9BAB] shrink-0" />
                  </button>
                ))}

              <button
                type="button"
                onClick={resetToStart}
                className="w-full pt-2 text-center text-xs text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#F1F5F9] transition"
              >
                Usar otra cuenta
              </button>
            </div>
          )}

          <p className="mt-6 text-center text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
            {APP_CONFIG.appName} — Tu equipo, siempre presente · Ley N° 29733
          </p>
        </div>
      </main>
      <OfflineIndicator />
    </div>
  );
};
