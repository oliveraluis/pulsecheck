import { APP_CONFIG, tenantStorageKey } from '../config/appConfig';

const PASSKEY_CRED_KEY = tenantStorageKey('device_cred_id');

export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return false;
  const ua = navigator.userAgent.toLowerCase();
  const isMobileUA = /android|iphone|ipad|ipod|mobile|tablet/.test(ua);
  const isNarrowTouch =
    window.matchMedia('(pointer: coarse)').matches && window.innerWidth <= 900;
  return isMobileUA || isNarrowTouch;
}

export function generateOtpCode(): string {
  const arr = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function randomChallenge(): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(32);
  const challenge = new Uint8Array(buffer);
  crypto.getRandomValues(challenge);
  return challenge;
}

export async function triggerNativeDeviceUnlock(userLabel: string): Promise<{
  ok: boolean;
  reason?: 'unsupported' | 'blocked' | 'cancelled';
  message?: string;
}> {
  if (
    typeof window === 'undefined' ||
    !('PublicKeyCredential' in window) ||
    !navigator.credentials
  ) {
    return {
      ok: false,
      reason: 'unsupported',
      message: 'Tu navegador no expone el desbloqueo nativo (WebAuthn).',
    };
  }

  try {
    const available =
      await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    if (!available) {
      return {
        ok: false,
        reason: 'unsupported',
        message: 'Este dispositivo no tiene bloqueo biométrico o PIN configurado para WebAuthn.',
      };
    }

    const storedId = window.localStorage.getItem(PASSKEY_CRED_KEY);

    if (storedId) {
      try {
        const assertion = await navigator.credentials.get({
          publicKey: {
            challenge: randomChallenge(),
            allowCredentials: [
              {
                id: base64ToBytes(storedId),
                type: 'public-key',
              },
            ],
            userVerification: 'required',
            timeout: 45000,
          },
        });
        if (assertion) return { ok: true };
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'SecurityError') {
          return {
            ok: false,
            reason: 'blocked',
            message: 'El entorno embebido restringe el prompt nativo del sistema.',
          };
        }
        if (name === 'NotAllowedError') {
          return {
            ok: false,
            reason: 'cancelled',
            message: 'Se canceló o agotó el tiempo de desbloqueo del teléfono.',
          };
        }
        // Stored credential might be stale; continue to re-register below
        window.localStorage.removeItem(PASSKEY_CRED_KEY);
      }
    }

    const userIdBuf = new ArrayBuffer(16);
    const userIdBytes = new Uint8Array(userIdBuf);
    crypto.getRandomValues(userIdBytes);

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: randomChallenge(),
        rp: {
          name: `${APP_CONFIG.appName} — ${APP_CONFIG.tenantName}`,
        },
        user: {
          id: userIdBytes,
          name: userLabel || 'colaborador',
          displayName: userLabel || `Colaborador ${APP_CONFIG.tenantName}`,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
        },
        timeout: 45000,
      },
    })) as PublicKeyCredential | null;

    if (credential && credential.rawId) {
      window.localStorage.setItem(PASSKEY_CRED_KEY, bytesToBase64(new Uint8Array(credential.rawId)));
      return { ok: true };
    }

    return { ok: false, reason: 'cancelled', message: 'No se completó la verificación.' };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'SecurityError') {
      return {
        ok: false,
        reason: 'blocked',
        message: 'La vista previa embebida bloquea WebAuthn; puedes continuar con código OTP.',
      };
    }
    if (name === 'NotAllowedError') {
      return {
        ok: false,
        reason: 'cancelled',
        message: 'Verificación cancelada o restringida por el navegador.',
      };
    }
    return {
      ok: false,
      reason: 'unsupported',
      message: 'No se pudo invocar el bloqueo nativo en este navegador.',
    };
  }
}
