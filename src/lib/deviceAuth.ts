import { APP_CONFIG } from '../config/appConfig';

export interface TrustedDeviceRecord {
  credentialId: string;
  deviceLabel: string;
  linkedAtIso: string;
  rpId: string;
}

export interface PasskeyVerifyResult {
  ok: boolean;
  enrolledNow?: boolean;
  deviceLabel?: string;
  reason?: 'unsupported' | 'blocked' | 'cancelled' | 'network';
  message?: string;
}

export type ServerOtpRequestResult =
  | {
      ok: true;
      challengeId: string;
      deliveryMode: 'dev_preview' | 'email';
      expiresInSeconds: number;
      maskedDestination: string;
      previewCode?: string;
    }
  | {
      ok: false;
      error: string;
    };

export type ServerOtpVerifyResult =
  | {
      ok: true;
      verifiedAtIso: string;
    }
  | {
      ok: false;
      error: string;
      remainingAttempts?: number;
    };

export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return false;
  const ua = navigator.userAgent.toLowerCase();
  const isMobileUA = /android|iphone|ipad|ipod|mobile|tablet/.test(ua);
  const isNarrowTouch =
    window.matchMedia('(pointer: coarse)').matches && window.innerWidth <= 900;
  return isMobileUA || isNarrowTouch;
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Dispositivo confiable';
  const ua = navigator.userAgent;
  const lower = ua.toLowerCase();

  let os = 'Dispositivo';
  if (/iphone/.test(lower)) os = 'iPhone';
  else if (/ipad/.test(lower)) os = 'iPad';
  else if (/android/.test(lower)) os = 'Android';
  else if (/mac os x|macintosh/.test(lower)) os = 'Mac';
  else if (/windows/.test(lower)) os = 'Windows';
  else if (/linux/.test(lower)) os = 'Linux';

  let browser = 'Navegador';
  if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/crios|chrome/i.test(ua) && !/edg/i.test(ua)) browser = 'Chrome';
  else if (/fxios|firefox/i.test(ua)) browser = 'Firefox';
  else if (/safari/i.test(ua) && !/chrome|crios|android/i.test(ua)) browser = 'Safari';

  return `${os} · ${browser}`;
}

export function generateOtpCode(): string {
  const arr = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

function getEffectiveRpId(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const host = window.location.hostname.trim().toLowerCase();
  if (!host || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':')) {
    return undefined;
  }
  return host;
}

function sanitizeKeyPart(value: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9@._-]+/g, '_')
    .slice(0, 64);
}

function trustedDeviceStorageKey(tenantId: string, userKey: string): string {
  return `pulsecheck_trusted_device_v2_${sanitizeKeyPart(tenantId)}_${sanitizeKeyPart(userKey)}`;
}

export function getTrustedDevice(tenantId: string, userKey: string): TrustedDeviceRecord | null {
  if (typeof window === 'undefined' || !tenantId || !userKey) return null;
  try {
    const raw = window.localStorage.getItem(trustedDeviceStorageKey(tenantId, userKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TrustedDeviceRecord>;
    if (!parsed.credentialId || !parsed.deviceLabel || !parsed.linkedAtIso) return null;
    const currentRpId = getEffectiveRpId() || window.location.hostname;
    if (parsed.rpId && parsed.rpId !== currentRpId) {
      return null;
    }
    return {
      credentialId: parsed.credentialId,
      deviceLabel: parsed.deviceLabel,
      linkedAtIso: parsed.linkedAtIso,
      rpId: parsed.rpId || currentRpId,
    };
  } catch {
    return null;
  }
}

function saveTrustedDevice(tenantId: string, userKey: string, record: TrustedDeviceRecord): void {
  if (typeof window === 'undefined' || !tenantId || !userKey) return;
  try {
    window.localStorage.setItem(trustedDeviceStorageKey(tenantId, userKey), JSON.stringify(record));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearTrustedDevice(tenantId: string, userKey: string): void {
  if (typeof window === 'undefined' || !tenantId || !userKey) return;
  try {
    window.localStorage.removeItem(trustedDeviceStorageKey(tenantId, userKey));
  } catch {
    // Ignore storage errors
  }
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const normalized = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const binary = atob(normalized + '='.repeat(padLen));
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function canUsePlatformPasskey(): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    isEmbeddedIframe() ||
    !('PublicKeyCredential' in window) ||
    !navigator.credentials
  ) {
    return false;
  }
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

async function fetchWebAuthnChallenge(params: {
  tenantId: string;
  userKey: string;
  action: 'check_in' | 'check_out' | 'login';
  mode: 'register' | 'assert';
}): Promise<{ challengeId: string; challenge: string }> {
  const res = await fetch('/api/auth/webauthn/challenge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    challengeId?: string;
    challenge?: string;
    error?: string;
  };
  if (!res.ok || !data.challengeId || !data.challenge) {
    throw new Error(data.error || 'No se pudo iniciar el desafío biométrico en el servidor.');
  }
  return { challengeId: data.challengeId, challenge: data.challenge };
}

async function verifyWebAuthnWithServer(params: {
  challengeId: string;
  credentialId: string;
  clientDataJSON: string;
  deviceLabel: string;
}): Promise<{ verified: boolean; deviceLabel: string; error?: string }> {
  const res = await fetch('/api/auth/webauthn/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    verified?: boolean;
    deviceLabel?: string;
    error?: string;
  };
  if (!res.ok || !data.verified) {
    return {
      verified: false,
      deviceLabel: params.deviceLabel,
      error: data.error || 'El servidor no pudo validar la firma del dispositivo.',
    };
  }
  return {
    verified: true,
    deviceLabel: data.deviceLabel || params.deviceLabel,
  };
}

export async function verifyOrEnrollTrustedDevice(params: {
  tenantId: string;
  userKey: string;
  userLabel: string;
  action: 'check_in' | 'check_out' | 'login';
}): Promise<PasskeyVerifyResult> {
  if (typeof window === 'undefined' || !('PublicKeyCredential' in window) || !navigator.credentials) {
    return {
      ok: false,
      reason: 'unsupported',
      message: 'Tu navegador no soporta Passkeys nativas (WebAuthn). Puedes continuar con código OTP.',
    };
  }

  if (isEmbeddedIframe()) {
    return {
      ok: false,
      reason: 'blocked',
      message: 'En vista previa embebida el navegador restringe Passkeys. Ábrelo en Render/móvil o usa OTP.',
    };
  }

  const available = await canUsePlatformPasskey();
  if (!available) {
    return {
      ok: false,
      reason: 'unsupported',
      message: 'Este equipo no tiene Face ID, huella o PIN habilitado para Passkeys. Usa código OTP.',
    };
  }

  const rpId = getEffectiveRpId();
  const deviceLabel = detectDeviceLabel();
  const stored = getTrustedDevice(params.tenantId, params.userKey);

  // 1) Try asserting existing trusted-device credential
  if (stored) {
    try {
      const { challengeId, challenge } = await fetchWebAuthnChallenge({
        tenantId: params.tenantId,
        userKey: params.userKey,
        action: params.action,
        mode: 'assert',
      });

      const assertion = (await navigator.credentials.get({
        publicKey: {
          challenge: base64UrlToBytes(challenge),
          ...(rpId ? { rpId } : {}),
          allowCredentials: [
            {
              id: base64UrlToBytes(stored.credentialId),
              type: 'public-key',
              transports: ['internal'],
            },
          ],
          userVerification: 'required',
          timeout: 45000,
        },
      })) as PublicKeyCredential | null;

      if (!assertion) {
        return {
          ok: false,
          reason: 'cancelled',
          message: 'No se completó la verificación biométrica.',
        };
      }

      const clientDataB64Url = bytesToBase64Url(new Uint8Array(assertion.response.clientDataJSON));
      const serverCheck = await verifyWebAuthnWithServer({
        challengeId,
        credentialId: bytesToBase64Url(new Uint8Array(assertion.rawId)),
        clientDataJSON: clientDataB64Url,
        deviceLabel: stored.deviceLabel || deviceLabel,
      });

      if (!serverCheck.verified) {
        return {
          ok: false,
          reason: 'network',
          message: serverCheck.error || 'No se pudo validar tu dispositivo en el servidor.',
        };
      }

      return {
        ok: true,
        enrolledNow: false,
        deviceLabel: serverCheck.deviceLabel,
      };
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'SecurityError') {
        return {
          ok: false,
          reason: 'blocked',
          message: 'El navegador bloqueó el acceso a Passkey en este contexto. Usa código OTP.',
        };
      }
      if (name === 'NotAllowedError') {
        return {
          ok: false,
          reason: 'cancelled',
          message: 'Se canceló o expiró el desbloqueo del dispositivo.',
        };
      }
      // Stored passkey might have been removed from OS keychain — clear and re-enroll seamlessly
      clearTrustedDevice(params.tenantId, params.userKey);
    }
  }

  // 2) Enroll this device as trusted for this (tenantId, userKey)
  try {
    const { challengeId, challenge } = await fetchWebAuthnChallenge({
      tenantId: params.tenantId,
      userKey: params.userKey,
      action: params.action,
      mode: 'register',
    });

    const userIdBuf = new ArrayBuffer(16);
    const userIdBytes = new Uint8Array(userIdBuf);
    crypto.getRandomValues(userIdBytes);

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: base64UrlToBytes(challenge),
        rp: {
          name: APP_CONFIG.appName,
          ...(rpId ? { id: rpId } : {}),
        },
        user: {
          id: userIdBytes,
          name: params.userLabel || params.userKey || 'colaborador',
          displayName: params.userLabel || `Colaborador ${APP_CONFIG.appName}`,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 45000,
      },
    })) as PublicKeyCredential | null;

    if (!credential || !credential.rawId) {
      return {
        ok: false,
        reason: 'cancelled',
        message: 'No se completó la vinculación del dispositivo.',
      };
    }

    const credentialId = bytesToBase64Url(new Uint8Array(credential.rawId));
    const clientDataB64Url = bytesToBase64Url(new Uint8Array(credential.response.clientDataJSON));

    const serverCheck = await verifyWebAuthnWithServer({
      challengeId,
      credentialId,
      clientDataJSON: clientDataB64Url,
      deviceLabel,
    });

    if (!serverCheck.verified) {
      return {
        ok: false,
        reason: 'network',
        message: serverCheck.error || 'El servidor rechazó la vinculación biométrica.',
      };
    }

    saveTrustedDevice(params.tenantId, params.userKey, {
      credentialId,
      deviceLabel: serverCheck.deviceLabel,
      linkedAtIso: new Date().toISOString(),
      rpId: rpId || window.location.hostname,
    });

    return {
      ok: true,
      enrolledNow: true,
      deviceLabel: serverCheck.deviceLabel,
    };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'SecurityError') {
      return {
        ok: false,
        reason: 'blocked',
        message: 'La vista previa embebida bloquea Passkeys; usa código OTP o ábrelo en Render.',
      };
    }
    if (name === 'NotAllowedError') {
      return {
        ok: false,
        reason: 'cancelled',
        message: 'Verificación cancelada o agotó el tiempo en el dispositivo.',
      };
    }
    return {
      ok: false,
      reason: 'unsupported',
      message:
        err instanceof Error && err.message
          ? err.message
          : 'No se pudo invocar la biometría del dispositivo. Puedes usar OTP.',
    };
  }
}

export async function requestServerCheckInOtp(params: {
  tenantId: string;
  userKey: string;
  email?: string;
  emailEnc?: string;
  userName?: string;
  action: 'check_in' | 'check_out';
}): Promise<ServerOtpRequestResult> {
  try {
    const res = await fetch('/api/auth/checkin-otp/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as {
      challengeId?: string;
      deliveryMode?: 'dev_preview' | 'email';
      expiresInSeconds?: number;
      maskedDestination?: string;
      previewCode?: string;
      error?: string;
    };
    if (!res.ok || !data.challengeId || !data.deliveryMode) {
      return {
        ok: false,
        error: data.error || 'No se pudo generar el código OTP.',
      };
    }
    return {
      ok: true,
      challengeId: data.challengeId,
      deliveryMode: data.deliveryMode,
      expiresInSeconds: data.expiresInSeconds || 90,
      maskedDestination: data.maskedDestination || 'tu correo corporativo',
      previewCode: data.previewCode,
    };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión al solicitar el código OTP.',
    };
  }
}

export async function verifyServerCheckInOtp(params: {
  challengeId: string;
  code: string;
}): Promise<ServerOtpVerifyResult> {
  try {
    const res = await fetch('/api/auth/checkin-otp/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as {
      verified?: boolean;
      verifiedAtIso?: string;
      error?: string;
      remainingAttempts?: number;
    };
    if (!res.ok || !data.verified) {
      return {
        ok: false,
        error: data.error || 'No se pudo verificar el código OTP.',
        remainingAttempts: data.remainingAttempts,
      };
    }
    return {
      ok: true,
      verifiedAtIso: data.verifiedAtIso || new Date().toISOString(),
    };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión al validar el código OTP.',
    };
  }
}

export async function verifyExistingTrustedDeviceForLogin(params: {
  tenantId: string;
  userKey: string;
}): Promise<PasskeyVerifyResult> {
  const stored = getTrustedDevice(params.tenantId, params.userKey);
  if (!stored) {
    return {
      ok: false,
      reason: 'unsupported',
      message: 'Este dispositivo aún no está vinculado a tu cuenta. Ingresa con OTP primero.',
    };
  }
  const available = await canUsePlatformPasskey();
  if (!available) {
    return {
      ok: false,
      reason: 'unsupported',
      message: 'La biometría nativa no está disponible en este navegador. Continúa con código OTP.',
    };
  }
  const rpId = getEffectiveRpId();
  try {
    const { challengeId, challenge } = await fetchWebAuthnChallenge({
      tenantId: params.tenantId,
      userKey: params.userKey,
      action: 'login',
      mode: 'assert',
    });

    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: base64UrlToBytes(challenge),
        ...(rpId ? { rpId } : {}),
        allowCredentials: [
          {
            id: base64UrlToBytes(stored.credentialId),
            type: 'public-key',
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 45000,
      },
    })) as PublicKeyCredential | null;

    if (!assertion) {
      return { ok: false, reason: 'cancelled', message: 'Desbloqueo cancelado.' };
    }

    const clientDataB64Url = bytesToBase64Url(new Uint8Array(assertion.response.clientDataJSON));
    const serverCheck = await verifyWebAuthnWithServer({
      challengeId,
      credentialId: bytesToBase64Url(new Uint8Array(assertion.rawId)),
      clientDataJSON: clientDataB64Url,
      deviceLabel: stored.deviceLabel,
    });

    if (!serverCheck.verified) {
      return {
        ok: false,
        reason: 'network',
        message: serverCheck.error || 'El servidor no pudo validar tu dispositivo.',
      };
    }

    return { ok: true, enrolledNow: false, deviceLabel: serverCheck.deviceLabel };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError') {
      return { ok: false, reason: 'cancelled', message: 'Se canceló el Face ID o desbloqueo.' };
    }
    return {
      ok: false,
      reason: 'blocked',
      message: 'No se pudo completar el desbloqueo biométrico. Usa código OTP.',
    };
  }
}

export async function requestServerLoginOtp(params: {
  tenantId: string;
  userKey: string;
  email?: string;
  emailEnc?: string;
  userName?: string;
}): Promise<ServerOtpRequestResult> {
  try {
    const res = await fetch('/api/auth/login-otp/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as {
      challengeId?: string;
      deliveryMode?: 'dev_preview' | 'email';
      expiresInSeconds?: number;
      maskedDestination?: string;
      previewCode?: string;
      error?: string;
    };
    if (!res.ok || !data.challengeId || !data.deliveryMode) {
      return { ok: false, error: data.error || 'No se pudo generar el código OTP.' };
    }
    return {
      ok: true,
      challengeId: data.challengeId,
      deliveryMode: data.deliveryMode,
      expiresInSeconds: data.expiresInSeconds || 90,
      maskedDestination: data.maskedDestination || 'tu correo corporativo',
      previewCode: data.previewCode,
    };
  } catch {
    return { ok: false, error: 'Error de conexión al solicitar el código OTP.' };
  }
}

export async function verifyServerLoginOtp(params: {
  challengeId: string;
  code: string;
}): Promise<ServerOtpVerifyResult> {
  try {
    const res = await fetch('/api/auth/login-otp/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as {
      verified?: boolean;
      verifiedAtIso?: string;
      error?: string;
      remainingAttempts?: number;
    };
    if (!res.ok || !data.verified) {
      return {
        ok: false,
        error: data.error || 'No se pudo verificar el código OTP.',
        remainingAttempts: data.remainingAttempts,
      };
    }
    return { ok: true, verifiedAtIso: data.verifiedAtIso || new Date().toISOString() };
  } catch {
    return { ok: false, error: 'Error de conexión al validar el código OTP.' };
  }
}

export interface OwnerAuthStatus {
  configured: boolean;
  source: 'env_hash' | 'env_key' | 'bootstrapped' | 'unconfigured';
  backupConfigured?: boolean;
  backupEmailConfigured?: boolean;
  env: string;
  isDev: boolean;
  otpDeliveryMode: 'dev_preview' | 'email_resend' | 'email_unconfigured';
  maskedOwnerEmail: string;
}

export async function fetchOwnerAuthStatus(): Promise<OwnerAuthStatus | null> {
  try {
    const res = await fetch('/api/auth/owner/status');
    if (!res.ok) return null;
    return (await res.json()) as OwnerAuthStatus;
  } catch {
    return null;
  }
}

export type OwnerBootstrapResult =
  | {
      ok: true;
      privateKey: string;
      keyHash: string;
      backupKey: string;
      backupKeyHash: string;
      createdAtIso: string;
      ownerEmail: string;
      backupEmailConfigured: boolean;
    }
  | { ok: false; error: string };

export async function bootstrapOwnerPrivateKey(email: string): Promise<OwnerBootstrapResult> {
  try {
    const res = await fetch('/api/auth/owner/bootstrap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      privateKey?: string;
      keyHash?: string;
      backupKey?: string;
      backupKeyHash?: string;
      createdAtIso?: string;
      ownerEmail?: string;
      backupEmailConfigured?: boolean;
      error?: string;
    };
    if (!res.ok || !data.privateKey || !data.keyHash || !data.backupKey || !data.backupKeyHash) {
      return { ok: false, error: data.error || 'No se pudo inicializar las llaves privadas.' };
    }
    return {
      ok: true,
      privateKey: data.privateKey,
      keyHash: data.keyHash,
      backupKey: data.backupKey,
      backupKeyHash: data.backupKeyHash,
      createdAtIso: data.createdAtIso || new Date().toISOString(),
      ownerEmail: data.ownerEmail || email,
      backupEmailConfigured: Boolean(data.backupEmailConfigured),
    };
  } catch {
    return { ok: false, error: 'Error de conexión al generar las llaves privadas.' };
  }
}

export async function requestOwner2FAChallenge(params: {
  email: string;
  privateKey: string;
}): Promise<ServerOtpRequestResult> {
  try {
    const res = await fetch('/api/auth/owner/challenge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as {
      challengeId?: string;
      deliveryMode?: 'dev_preview' | 'email';
      expiresInSeconds?: number;
      maskedDestination?: string;
      previewCode?: string;
      error?: string;
    };
    if (!res.ok || !data.challengeId || !data.deliveryMode) {
      return { ok: false, error: data.error || 'No se pudo validar la llave privada maestra.' };
    }
    return {
      ok: true,
      challengeId: data.challengeId,
      deliveryMode: data.deliveryMode,
      expiresInSeconds: data.expiresInSeconds || 90,
      maskedDestination: data.maskedDestination || 'tu correo maestro',
      previewCode: data.previewCode,
    };
  } catch {
    return { ok: false, error: 'Error de conexión al validar la llave privada.' };
  }
}

export type Owner2FAVerifyResult =
  | {
      ok: true;
      ownerToken: string;
      ownerEmail: string;
      accountType: 'primary' | 'backup';
      revokedPreviousSessions: number;
      expiresAtIso: string;
    }
  | { ok: false; error: string; remainingAttempts?: number };

export async function verifyOwner2FA(params: {
  challengeId: string;
  code: string;
}): Promise<Owner2FAVerifyResult> {
  try {
    const res = await fetch('/api/auth/owner/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as {
      verified?: boolean;
      ownerToken?: string;
      ownerEmail?: string;
      accountType?: 'primary' | 'backup';
      revokedPreviousSessions?: number;
      expiresAtIso?: string;
      error?: string;
      remainingAttempts?: number;
    };
    if (!res.ok || !data.verified || !data.ownerToken) {
      return {
        ok: false,
        error: data.error || 'No se pudo validar el código 2FA.',
        remainingAttempts: data.remainingAttempts,
      };
    }
    return {
      ok: true,
      ownerToken: data.ownerToken,
      ownerEmail: data.ownerEmail || '',
      accountType: data.accountType === 'backup' ? 'backup' : 'primary',
      revokedPreviousSessions: data.revokedPreviousSessions || 0,
      expiresAtIso: data.expiresAtIso || new Date().toISOString(),
    };
  } catch {
    return { ok: false, error: 'Error de conexión al validar el código 2FA.' };
  }
}

export async function revokeAllOwnerSessions(
  ownerToken: string
): Promise<{ ok: boolean; revokedSessions?: number; error?: string }> {
  try {
    const res = await fetch('/api/auth/owner/revoke-all', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
      },
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      revokedSessions?: number;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'No se pudieron revocar las sesiones.' };
    }
    return { ok: true, revokedSessions: data.revokedSessions || 0 };
  } catch {
    return { ok: false, error: 'Error de conexión al revocar sesiones.' };
  }
}
