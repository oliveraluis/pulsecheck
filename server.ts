import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const APP_ENV = (process.env.VITE_APP_ENV || 'development').trim();
const NORMALIZED_APP_ENV = APP_ENV.toLowerCase();
const IS_DEV_APP_ENV = NORMALIZED_APP_ENV === 'development' || NORMALIZED_APP_ENV === 'dev';
const rawServerAppName = (process.env.VITE_APP_NAME || 'Kaypi').trim();
const APP_NAME = rawServerAppName.toLowerCase() === 'pulsecheck' ? 'Kaypi' : rawServerAppName;
const TENANT_NAME = (process.env.VITE_TENANT_NAME || 'IDM Technology').trim();
const GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-helium').trim();
const RESEND_API_KEY = (process.env.RESEND_API_KEY || '').trim();
const rawOtpFromEmail = (process.env.OTP_FROM_EMAIL || 'Kaypi <onboarding@resend.dev>').trim();
const OTP_FROM_EMAIL = rawOtpFromEmail.replace(/^PulseCheck\b/i, 'Kaypi');
const rawOwnerEmail = (
  process.env.PLATFORM_OWNER_EMAIL ||
  process.env.VITE_PLATFORM_OWNER_EMAIL ||
  'owner@kaypi.pe'
)
  .trim()
  .toLowerCase();
const PLATFORM_OWNER_EMAIL =
  rawOwnerEmail === 'owner@pulsecheck.pe' ? 'owner@kaypi.pe' : rawOwnerEmail;
const SERVER_ADMIN_EMAILS = (
  process.env.ADMIN_EMAILS ||
  process.env.VITE_ADMIN_EMAILS ||
  'antoliveravasquez11@gmail.com'
)
  .split(',')
  .map((item) => item.trim().toLowerCase())
  .filter(Boolean);
const PLATFORM_OWNER_ALLOWED_EMAILS = Array.from(
  new Set([PLATFORM_OWNER_EMAIL, ...SERVER_ADMIN_EMAILS])
);
const PLATFORM_OWNER_BACKUP_EMAIL = (process.env.PLATFORM_OWNER_BACKUP_EMAIL || '')
  .trim()
  .toLowerCase();
const ENV_OWNER_MASTER_KEY = (process.env.PLATFORM_OWNER_MASTER_KEY || '').trim();
const ENV_OWNER_KEY_HASH = (process.env.PLATFORM_OWNER_KEY_HASH || '').trim();
const ENV_OWNER_BACKUP_KEY = (process.env.PLATFORM_OWNER_BACKUP_KEY || '').trim();
const ENV_OWNER_BACKUP_KEY_HASH = (process.env.PLATFORM_OWNER_BACKUP_KEY_HASH || '').trim();

// Server-side AES-256-GCM master key (never exposed to browser)
const rawPiiKey = (process.env.PII_ENCRYPTION_KEY || '').trim();
const PII_KEY_CONFIGURED = rawPiiKey.length >= 16;
const PII_KEY: Buffer = PII_KEY_CONFIGURED
  ? crypto.createHash('sha256').update(rawPiiKey).digest()
  : crypto.randomBytes(32);
const BLIND_INDEX_KEY: Buffer = crypto.createHmac('sha256', PII_KEY).update('pulsecheck-blind-index-v1').digest();

interface ScryptKeyRecord {
  salt: string;
  hash: string;
  createdAtIso?: string;
}

function buildScryptRecordFromEnv(hashEnv: string, plainEnv: string): ScryptKeyRecord | null {
  if (hashEnv.startsWith('scrypt:')) {
    const parts = hashEnv.split(':');
    if (parts.length === 3 && parts[1].length >= 16 && parts[2].length === 128) {
      return { salt: parts[1], hash: parts[2] };
    }
  }
  if (plainEnv.length >= 16) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(plainEnv, salt, 64).toString('hex');
    return { salt, hash };
  }
  return null;
}

// Hash env-provided owner primary & backup keys at boot so raw strings are never compared directly
const ENV_OWNER_KEY_RECORD: ScryptKeyRecord | null = buildScryptRecordFromEnv(
  ENV_OWNER_KEY_HASH,
  ENV_OWNER_MASTER_KEY
);
const ENV_OWNER_BACKUP_KEY_RECORD: ScryptKeyRecord | null = buildScryptRecordFromEnv(
  ENV_OWNER_BACKUP_KEY_HASH,
  ENV_OWNER_BACKUP_KEY
);

let claimedOwnerKeyRecord: ScryptKeyRecord | null = null;
let claimedOwnerBackupKeyRecord: ScryptKeyRecord | null = null;

function getOwnerKeySource(): 'env_hash' | 'env_key' | 'bootstrapped' | 'unconfigured' {
  if (ENV_OWNER_KEY_HASH.startsWith('scrypt:') && ENV_OWNER_KEY_RECORD) return 'env_hash';
  if (ENV_OWNER_MASTER_KEY.length >= 16 && ENV_OWNER_KEY_RECORD) return 'env_key';
  if (claimedOwnerKeyRecord) return 'bootstrapped';
  return 'unconfigured';
}

function hasBackupKeyConfigured(): boolean {
  return Boolean(ENV_OWNER_BACKUP_KEY_RECORD || claimedOwnerBackupKeyRecord);
}

function verifyScryptRecord(candidate: string, record: ScryptKeyRecord | null): boolean {
  const clean = String(candidate || '').trim();
  if (clean.length < 16 || clean.length > 256 || !record) return false;
  try {
    const derived = crypto.scryptSync(clean, record.salt, 64);
    const expected = Buffer.from(record.hash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function isAuthorizedPrimaryOwnerEmail(email: string): boolean {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean) return false;
  return PLATFORM_OWNER_ALLOWED_EMAILS.some((allowed) => timingSafeTextEqual(clean, allowed));
}

function verifyOwnerCredentials(
  email: string,
  candidateKey: string
): { matched: true; accountType: 'primary' | 'backup'; resolvedEmail: string } | { matched: false } {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return { matched: false };

  const primaryRecord = ENV_OWNER_KEY_RECORD || claimedOwnerKeyRecord;
  const backupRecord = ENV_OWNER_BACKUP_KEY_RECORD || claimedOwnerBackupKeyRecord;

  const isPrimaryEmail = isAuthorizedPrimaryOwnerEmail(cleanEmail);
  const isBackupEmail =
    Boolean(PLATFORM_OWNER_BACKUP_EMAIL) && timingSafeTextEqual(cleanEmail, PLATFORM_OWNER_BACKUP_EMAIL);

  const primaryKeyOk = verifyScryptRecord(candidateKey, primaryRecord);
  const backupKeyOk = verifyScryptRecord(candidateKey, backupRecord);

  // Backup account requires the backup recovery key (strict factor separation)
  if (isBackupEmail && backupKeyOk) {
    return { matched: true, accountType: 'backup', resolvedEmail: PLATFORM_OWNER_BACKUP_EMAIL };
  }
  // Primary account accepts primary key; if no separate backup email is set, also allows emergency backup key
  if (isPrimaryEmail && primaryKeyOk) {
    return { matched: true, accountType: 'primary', resolvedEmail: cleanEmail };
  }
  if (isPrimaryEmail && !PLATFORM_OWNER_BACKUP_EMAIL && backupKeyOk) {
    return { matched: true, accountType: 'backup', resolvedEmail: cleanEmail };
  }
  return { matched: false };
}

interface WebAuthnChallengeEntry {
  challenge: string;
  tenantId: string;
  userKey: string;
  action: 'check_in' | 'check_out' | 'login';
  mode: 'register' | 'assert';
  expiresAt: number;
}

interface CheckInOtpEntry {
  codeHash: string;
  tenantId: string;
  userKey: string;
  email: string;
  action: 'check_in' | 'check_out' | 'login';
  attempts: number;
  expiresAt: number;
}

interface OwnerOtpEntry {
  codeHash: string;
  email: string;
  accountType: 'primary' | 'backup';
  attempts: number;
  expiresAt: number;
}

interface OwnerSessionEntry {
  email: string;
  accountType: 'primary' | 'backup';
  expiresAt: number;
}

interface OwnerFailedAttemptEntry {
  count: number;
  resetAt: number;
}

const WEBAUTHN_TTL_MS = 60_000;
const OTP_TTL_MS = 90_000;
const OTP_COOLDOWN_MS = 12_000;
const OTP_MAX_ATTEMPTS = 5;
const OWNER_SESSION_TTL_MS = 4 * 60 * 60 * 1000;
const OWNER_KEY_WINDOW_MS = 15 * 60 * 1000;
const OWNER_KEY_MAX_FAILURES = 5;
const MAX_CHALLENGE_ENTRIES = 2000;
const MAX_ACCESS_INDEX_ENTRIES = 5000;
const MAX_TENANT_DIR_ENTRIES = 500;
const RESOLVE_WINDOW_MS = 60_000;
const RESOLVE_MAX_PER_WINDOW = 40;

interface ServerAccessMembership {
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  role: 'master' | 'rrhh' | 'lider_pm' | 'employee' | 'platform_support';
  status: 'pendiente_activacion' | 'activo' | 'inactivo';
  displayName: string;
  anonymizedId: string;
  employeeId?: string;
  emailEnc?: string;
  emailMasked: string;
  roleTitle?: string;
  project?: string;
  clientName?: string;
  defaultSite?: string;
  chapter?: string;
  chapterLead?: string;
  squad?: string;
  standardDailyHours?: number;
  onboarded?: boolean;
}

interface ServerAccessIndexEntry extends ServerAccessMembership {
  memberships?: ServerAccessMembership[];
  updatedAtIso: string;
}

const MAX_MEMBERSHIPS_PER_HASH = 10;

function extractServerMemberships(entry: ServerAccessIndexEntry | undefined): ServerAccessMembership[] {
  if (!entry) return [];
  if (Array.isArray(entry.memberships) && entry.memberships.length > 0) {
    return entry.memberships.slice(0, MAX_MEMBERSHIPS_PER_HASH);
  }
  const { memberships: _m, updatedAtIso: _u, ...single } = entry;
  return [single];
}

function mergeServerAccessEntry(
  existing: ServerAccessIndexEntry | undefined,
  incoming: ServerAccessMembership,
  nowIso: string
): ServerAccessIndexEntry {
  const prevList = extractServerMemberships(existing);
  const byTenant = new Map<string, ServerAccessMembership>();
  for (const m of prevList) {
    byTenant.set(m.tenantId, m);
  }
  const sameTenantPrev = byTenant.get(incoming.tenantId);
  // Avoid letting generic legacy "Recursos Humanos" overwrite a named staff/master account in the same tenant
  if (
    sameTenantPrev &&
    incoming.anonymizedId === 'RRHH-0001' &&
    sameTenantPrev.anonymizedId !== 'RRHH-0001'
  ) {
    return existing as ServerAccessIndexEntry;
  }
  byTenant.set(incoming.tenantId, incoming);
  const mergedList = Array.from(byTenant.values()).slice(0, MAX_MEMBERSHIPS_PER_HASH);
  const primary = mergedList.find((m) => m.status !== 'inactivo') || mergedList[0] || incoming;
  return {
    ...primary,
    memberships: mergedList,
    updatedAtIso: nowIso,
  };
}

interface ServerTenantDirectoryEntry {
  tenantId: string;
  slug: string;
  name: string;
  headquarters: string;
  status: 'activo' | 'prueba' | 'suspendido';
  domains: string[];
  updatedAtIso: string;
}

const webauthnChallenges = new Map<string, WebAuthnChallengeEntry>();
const checkInOtpStore = new Map<string, CheckInOtpEntry>();
const ownerOtpStore = new Map<string, OwnerOtpEntry>();
const ownerSessions = new Map<string, OwnerSessionEntry>();
const ownerKeyFailuresByIp = new Map<string, OwnerFailedAttemptEntry>();
const otpCooldownByUser = new Map<string, number>();
const serverAccessIndex = new Map<string, ServerAccessIndexEntry>();
const serverTenantDirectory = new Map<string, ServerTenantDirectoryEntry>();
const directoryResolveRateByIp = new Map<string, { count: number; resetAt: number }>();

function normalizeDirectorySlug(raw: string): string {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  for (const suffix of ['-qa', '-dev', '-staging']) {
    if (clean.endsWith(suffix) && clean.length > suffix.length + 1) {
      return clean.slice(0, -suffix.length);
    }
  }
  return clean;
}

function pruneExpiredAuthEntries(now: number): void {
  for (const [key, entry] of webauthnChallenges.entries()) {
    if (entry.expiresAt <= now) webauthnChallenges.delete(key);
  }
  for (const [key, entry] of checkInOtpStore.entries()) {
    if (entry.expiresAt <= now) checkInOtpStore.delete(key);
  }
  for (const [key, entry] of ownerOtpStore.entries()) {
    if (entry.expiresAt <= now) ownerOtpStore.delete(key);
  }
  for (const [key, entry] of ownerSessions.entries()) {
    if (entry.expiresAt <= now) ownerSessions.delete(key);
  }
  for (const [key, entry] of ownerKeyFailuresByIp.entries()) {
    if (entry.resetAt <= now) ownerKeyFailuresByIp.delete(key);
  }
  for (const [key, expiresAt] of otpCooldownByUser.entries()) {
    if (expiresAt <= now) otpCooldownByUser.delete(key);
  }
  for (const [key, entry] of directoryResolveRateByIp.entries()) {
    if (entry.resetAt <= now) directoryResolveRateByIp.delete(key);
  }
}

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function decodeBase64UrlToString(encoded: string): string {
  const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64').toString('utf8');
}

function computeOtpHash(challengeId: string, code: string): string {
  return crypto
    .createHmac('sha256', BLIND_INDEX_KEY)
    .update(`checkin-otp-v1:${challengeId}:${code}`)
    .digest('hex');
}

function isOriginAllowedForRequest(originHeader: string, reqHostHeader: string): boolean {
  try {
    const parsedOrigin = new URL(originHeader);
    const reqHost = reqHostHeader.split(',')[0].trim().toLowerCase();
    if (!reqHost) return false;
    const originHost = parsedOrigin.host.toLowerCase();
    if (originHost !== reqHost) return false;
    if (parsedOrigin.protocol === 'https:') return true;
    const isLocalhost =
      parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1';
    return parsedOrigin.protocol === 'http:' && isLocalhost;
  } catch {
    return false;
  }
}

async function sendCheckInOtpEmail(params: {
  to: string;
  userName: string;
  code: string;
  action: 'check_in' | 'check_out' | 'login' | 'owner_2fa';
}): Promise<{ ok: boolean; error?: string }> {
  if (!RESEND_API_KEY) {
    return { ok: false, error: 'RESEND_API_KEY no configurada.' };
  }
  const actionLabel =
    params.action === 'check_in'
      ? 'iniciar tu jornada'
      : params.action === 'check_out'
        ? 'finalizar tu jornada'
        : params.action === 'owner_2fa'
          ? 'autorizar el acceso 2FA al Backoffice Maestro'
          : 'iniciar sesión';
  const subtitle =
    params.action === 'owner_2fa'
      ? 'Acceso 2FA Super Admin'
      : params.action === 'login'
        ? 'Acceso corporativo seguro'
        : 'Verificación de asistencia';
  const safeName = escapeHtml(params.userName || 'Colaborador');
  const safeApp = escapeHtml(APP_NAME);
  const safeCode = escapeHtml(params.code);

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: OTP_FROM_EMAIL,
        to: [params.to],
        subject: `${APP_NAME} · Tu código de verificación (${params.code})`,
        text: `Hola ${params.userName || 'Colaborador'}, usa el código ${params.code} para ${actionLabel} en ${APP_NAME}. Expira en 90 segundos.`,
        html: `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:460px;margin:0 auto;padding:24px;color:#172B4D;">
          <p style="font-size:12px;color:#5E6C84;margin:0 0 8px;">${safeApp} · ${subtitle}</p>
          <h2 style="font-size:18px;margin:0 0 12px;">Hola, ${safeName}</h2>
          <p style="font-size:14px;line-height:1.5;margin:0 0 16px;">Ingresa este código de un solo uso para <strong>${actionLabel}</strong>:</p>
          <div style="font-family:monospace;font-size:28px;font-weight:700;letter-spacing:0.25em;background:#F4F5F7;border:1px solid #DFE1E6;border-radius:8px;padding:16px;text-align:center;color:#0052CC;">${safeCode}</div>
          <p style="font-size:12px;color:#5E6C84;margin:16px 0 0;">Este código expira en 90 segundos y es válido para un único intento. Si no solicitaste esta verificación, ignora este correo.</p>
        </div>`,
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      console.error('Resend OTP delivery failed:', response.status, detail.slice(0, 200));
      return { ok: false, error: 'El proveedor de correo rechazó el envío del código OTP.' };
    }
    return { ok: true };
  } catch (err) {
    console.error('Resend network error:', err instanceof Error ? err.message : String(err));
    return { ok: false, error: 'No se pudo conectar con el servicio de correo para enviar el OTP.' };
  }
}

function encryptField(plaintext: string): string {
  const clean = String(plaintext || '').trim();
  if (!clean) return '';
  if (clean.startsWith('enc:v1:')) return clean;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', PII_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

function decryptField(value: string): string {
  const clean = String(value || '').trim();
  if (!clean) return '';
  if (!clean.startsWith('enc:v1:')) return clean;
  const parts = clean.split(':');
  if (parts.length !== 5) return '';
  try {
    const iv = Buffer.from(parts[2], 'base64');
    const tag = Buffer.from(parts[3], 'base64');
    const data = Buffer.from(parts[4], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', PII_KEY, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '[clave-rotada]';
  }
}

function hashBlindIndex(value: string): string {
  const normalized = String(value || '').trim().toLowerCase().replace(/\s+/g, '');
  if (!normalized) return '';
  return crypto.createHmac('sha256', BLIND_INDEX_KEY).update(normalized).digest('hex').slice(0, 32);
}

function maskDni(dni: string): string {
  const clean = String(dni || '').trim();
  if (clean.length <= 3) return '•••';
  return `${'•'.repeat(Math.max(4, clean.length - 3))}${clean.slice(-3)}`;
}

function maskPhone(phone: string): string {
  const clean = String(phone || '').replace(/\s+/g, '');
  if (clean.length <= 4) return '••••';
  return `${'•'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

function maskEmail(email: string): string {
  const clean = String(email || '').trim().toLowerCase();
  const [user, domain] = clean.split('@');
  if (!domain) return '•••@•••';
  const visible = user.slice(0, 2);
  return `${visible}${'•'.repeat(Math.max(3, user.length - 2))}@${domain}`;
}

function maskBirthDate(birthDate: string): string {
  const clean = String(birthDate || '').trim();
  if (!clean) return '—';
  const yearMatch = clean.match(/(\d{4})$/);
  return yearMatch ? `••/••/${yearMatch[1]}` : '••/••/••••';
}

const VALID_CATEGORIES = [
  'Soporte / Pase a producción',
  'Reunión cliente',
  'Contingencia técnica',
  'Omisión de marcado',
  'Otro',
] as const;

type JustificationCategory = (typeof VALID_CATEGORIES)[number];

interface ParsedJustification {
  fecha: string;
  horaAjustada: string;
  motivo: string;
  categoria: JustificationCategory;
}

const geminiApiKey = process.env.GEMINI_API_KEY?.trim() || '';
const ai =
  geminiApiKey && geminiApiKey !== 'MY_GEMINI_API_KEY'
    ? new GoogleGenAI({
        apiKey: geminiApiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      })
    : null;

// Audio transcription (gemini-3.5-transcribe) requires v1beta
const audioAi =
  geminiApiKey && geminiApiKey !== 'MY_GEMINI_API_KEY'
    ? new GoogleGenAI({
        apiKey: geminiApiKey,
        apiVersion: 'v1beta',
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      })
    : null;

const VALID_RECORD_TYPES = [
  'Regular',
  'Horas Extras',
  'Feriado',
  'Feriado Laborado',
  'Vacaciones',
  'Permiso',
  'Descanso Médico',
] as const;

const VALID_LEAVE_TYPES = ['Vacaciones', 'Permiso', 'Descanso Médico', 'Compensación'] as const;

type LeaveTypeServer = (typeof VALID_LEAVE_TYPES)[number];

interface ParsedActivityServer {
  activity: string;
  hours: number;
  recordType: (typeof VALID_RECORD_TYPES)[number];
  notes: string;
}

interface ParsedDailyActivitiesServer {
  activities: ParsedActivityServer[];
  totalHours: number;
  summaryNote: string;
}

interface ParsedLeaveServer {
  type: LeaveTypeServer;
  startDate: string;
  endDate: string;
  reason: string;
}

const SPANISH_MONTH_INDEX: Record<string, number> = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
};

function toIsoYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function localParseDailyActivities(
  rawText: string,
  standardDailyHours: number,
  catalog: string[]
): ParsedDailyActivitiesServer {
  const text = rawText.trim();
  const shift = Math.max(4, Math.min(12, Number(standardDailyHours) || 8));
  const safeCatalog = catalog.length > 0 ? catalog : ['Desarrollo', 'Reuniones', 'Análisis', 'QA / Pruebas', 'Soporte / Pase a producción', 'Documentación', 'Gestión'];

  const activities: ParsedActivityServer[] = [];
  // Match patterns like "6 horas de desarrollo", "1.5 de reuniones", "2,5 horas extra por pase"
  const regex = /(\d+(?:[.,]\d+)?)\s*(?:h(?:oras?|rs?)?)?\s*(?:de\s+|en\s+|por\s+)?([a-zA-ZáéíóúñÁÉÍÓÚÑ\s\/\-]{3,48}?)(?=(?:\s*(?:,|y\s+\d|\.\s|$|\d+(?:[.,]\d+)?\s*(?:h|hora))))/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const hrs = Number(match[1].replace(',', '.'));
    if (Number.isNaN(hrs) || hrs <= 0 || hrs > 20) continue;
    const rawPhrase = match[2].trim();
    const lower = rawPhrase.toLowerCase();
    const isExtra = /(extra|pase|producci[oó]n|soporte|guardia|adicional)/i.test(lower);
    let activity = safeCatalog[0] || 'Desarrollo';
    if (/reuni|daily|planning|refin|comit|sync/i.test(lower)) activity = 'Reuniones';
    else if (/qa|prueba|test|bug/i.test(lower)) activity = 'QA / Pruebas';
    else if (/an[aá]lisis|dise[ñn]o|arquitect/i.test(lower)) activity = 'Análisis';
    else if (/doc|manual|especif/i.test(lower)) activity = 'Documentación';
    else if (/gesti[oó]n|coord|seguimiento/i.test(lower)) activity = 'Gestión';
    else if (/pase|producci[oó]n|soporte|deploy|incid/i.test(lower)) activity = 'Soporte / Pase a producción';
    else if (/desarroll|cod|api|backend|frontend|bugfix|feature/i.test(lower)) activity = 'Desarrollo';

    const cleanNote = rawPhrase.replace(/^extra(?:s)?\s*(?:por|de|en)?\s*/i, '').trim();
    activities.push({
      activity,
      hours: Math.round(hrs * 2) / 2,
      recordType: isExtra ? 'Horas Extras' : 'Regular',
      notes: cleanNote.length >= 2 ? cleanNote.charAt(0).toUpperCase() + cleanNote.slice(1) : activity,
    });
  }

  if (activities.length === 0) {
    const meetings = 0.5;
    const dev = Math.max(0.5, Number((shift - meetings).toFixed(2)));
    activities.push(
      { activity: 'Desarrollo', hours: dev, recordType: 'Regular', notes: text.slice(0, 120) || 'Desarrollo' },
      { activity: 'Reuniones', hours: meetings, recordType: 'Regular', notes: 'Reuniones' }
    );
  }

  const totalHours = Number(activities.reduce((sum, a) => sum + a.hours, 0).toFixed(2));
  return {
    activities: activities.slice(0, 8),
    totalHours,
    summaryNote: text.slice(0, 200),
  };
}

function localParseLeaveRequest(rawText: string): ParsedLeaveServer {
  const text = rawText.trim();
  const lower = text.toLowerCase();
  const now = new Date();
  const year = now.getFullYear();

  let type: LeaveTypeServer = 'Vacaciones';
  if (/(descanso\s*m[eé]dico|m[eé]dico|salud|cl[ií]nica|enferm|cita\s*m[eé]dica)/i.test(lower)) {
    type = 'Descanso Médico';
  } else if (/(compens|d[ií]a\s*libre|recuper)/i.test(lower)) {
    type = 'Compensación';
  } else if (/(permiso|tr[aá]mite|personal|licencia)/i.test(lower)) {
    type = 'Permiso';
  }

  let startDate = toIsoYmd(new Date(now.getTime() + 86400000));
  let endDate = startDate;

  // Pattern: "del 12 al 16 de octubre"
  const spanMonthMatch = lower.match(
    /(?:del|desde\s+el)?\s*(\d{1,2})\s*(?:al|hasta\s+el)\s*(\d{1,2})\s*(?:de\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)?/i
  );
  if (spanMonthMatch) {
    const d1 = Math.max(1, Math.min(31, Number(spanMonthMatch[1])));
    const d2 = Math.max(d1, Math.min(31, Number(spanMonthMatch[2])));
    const monthNum = spanMonthMatch[3]
      ? SPANISH_MONTH_INDEX[spanMonthMatch[3].toLowerCase()] || now.getMonth() + 1
      : now.getMonth() + 1;
    startDate = `${year}-${String(monthNum).padStart(2, '0')}-${String(d1).padStart(2, '0')}`;
    endDate = `${year}-${String(monthNum).padStart(2, '0')}-${String(d2).padStart(2, '0')}`;
  } else {
    // Pattern: explicit dd/mm/yyyy
    const explicitDates = Array.from(text.matchAll(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/g));
    if (explicitDates.length >= 1) {
      const toIsoFromMatch = (m: RegExpMatchArray) => {
        const d = m[1].padStart(2, '0');
        const mo = m[2].padStart(2, '0');
        const y = m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : String(year);
        return `${y}-${mo}-${d}`;
      };
      startDate = toIsoFromMatch(explicitDates[0]);
      endDate = explicitDates.length >= 2 ? toIsoFromMatch(explicitDates[1]) : startDate;
    } else {
      const singleDayMonth = lower.match(
        /\b(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\b/i
      );
      if (singleDayMonth) {
        const d = Math.max(1, Math.min(31, Number(singleDayMonth[1])));
        const mo = SPANISH_MONTH_INDEX[singleDayMonth[2].toLowerCase()] || now.getMonth() + 1;
        startDate = `${year}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        endDate = startDate;
      } else if (lower.includes('mañana')) {
        startDate = toIsoYmd(new Date(now.getTime() + 86400000));
        endDate = startDate;
      }
    }
  }

  return {
    type,
    startDate,
    endDate: endDate < startDate ? startDate : endDate,
    reason: text.slice(0, 240) || `Solicitud de ${type.toLowerCase()}.`,
  };
}

function formatDateLocal(date: Date): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}/${m}/${y}`;
}

function localParseJustification(rawText: string): ParsedJustification {
  const text = rawText.trim();
  const lower = text.toLowerCase();
  const now = new Date();

  let targetDate = new Date(now);
  if (lower.includes('anteayer') || lower.includes('antes de ayer')) {
    targetDate.setDate(now.getDate() - 2);
  } else if (lower.includes('ayer')) {
    targetDate.setDate(now.getDate() - 1);
  }

  let fecha = formatDateLocal(targetDate);
  const explicitDate = text.match(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/);
  if (explicitDate) {
    const day = explicitDate[1].padStart(2, '0');
    const month = explicitDate[2].padStart(2, '0');
    const year = explicitDate[3]
      ? explicitDate[3].length === 2
        ? `20${explicitDate[3]}`
        : explicitDate[3]
      : String(now.getFullYear());
    fecha = `${day}/${month}/${year}`;
  }

  let horaAjustada = '18:30';
  const timeMatch = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|hrs?|h)?\b/i);
  if (timeMatch) {
    let hour = Number(timeMatch[1]);
    const min = Number(timeMatch[2] || '0');
    const meridiem = (timeMatch[3] || '').toLowerCase();
    if (hour >= 0 && hour <= 23 && min >= 0 && min <= 59) {
      if ((meridiem.startsWith('p') || lower.includes('noche') || lower.includes('tarde')) && hour < 12 && !meridiem.startsWith('a')) {
        hour += 12;
      } else if (meridiem.startsWith('a') && hour === 12) {
        hour = 0;
      }
      horaAjustada = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    }
  }

  let categoria: JustificationCategory = 'Otro';
  if (/(pase|producci[oó]n|deploy|release|despliegue|soporte|incidencia|guardia)/i.test(text)) {
    categoria = 'Soporte / Pase a producción';
  } else if (/(reuni[oó]n|cliente|comit[eé]|sesi[oó]n|banco|presentaci[oó]n|workshop)/i.test(text)) {
    categoria = 'Reunión cliente';
  } else if (/(falla|internet|vpn|luz|sistema|ca[ií]da|error|contingencia|red)/i.test(text)) {
    categoria = 'Contingencia técnica';
  } else if (/(olvid|no marqu|marqu[eé] tarde|omit|sal[ií] sin marcar|entr[eé] sin)/i.test(text)) {
    categoria = 'Omisión de marcado';
  }

  const motivo = text.length > 260 ? `${text.slice(0, 257)}...` : text;

  return {
    fecha,
    horaAjustada,
    motivo,
    categoria,
  };
}

function normalizeJustification(raw: Partial<ParsedJustification>, fallbackText: string): ParsedJustification {
  const local = localParseJustification(fallbackText);
  const category = VALID_CATEGORIES.includes(raw.categoria as JustificationCategory)
    ? (raw.categoria as JustificationCategory)
    : local.categoria;

  return {
    fecha: typeof raw.fecha === 'string' && raw.fecha.trim().length >= 4 ? raw.fecha.trim().slice(0, 40) : local.fecha,
    horaAjustada:
      typeof raw.horaAjustada === 'string' && raw.horaAjustada.trim().length >= 4
        ? raw.horaAjustada.trim().slice(0, 20)
        : local.horaAjustada,
    motivo: typeof raw.motivo === 'string' && raw.motivo.trim().length >= 3 ? raw.motivo.trim().slice(0, 280) : local.motivo,
    categoria: category,
  };
}

function buildLocalTeamSummary(payload: {
  members: Array<{ name: string; weeklyHours: number; status: string; clientName: string; siteLabel: string }>;
  pendingAdjustments: number;
}): { summary: string; highlights: string[] } {
  const overLimit = payload.members.filter((m) => m.weeklyHours > 44);
  const activeCount = payload.members.filter((m) => m.status === 'en_jornada').length;
  const avgHours =
    payload.members.length > 0
      ? payload.members.reduce((sum, m) => sum + Number(m.weeklyHours || 0), 0) / payload.members.length
      : 0;

  const summaryParts: string[] = [];
  if (overLimit.length > 0) {
    summaryParts.push(
      `${overLimit.length} ${overLimit.length === 1 ? 'consultor superó' : 'consultores superaron'} las 44h semanales`
    );
  } else {
    summaryParts.push('Todos los consultores se mantienen dentro del límite de 44h semanales');
  }
  summaryParts.push(
    `${payload.pendingAdjustments} ${payload.pendingAdjustments === 1 ? 'solicitud pendiente' : 'solicitudes pendientes'} de revisión`
  );

  const highlights: string[] = [
    `${activeCount} de ${payload.members.length} colaboradores se encuentran en jornada activa (promedio semanal: ${avgHours.toFixed(1)} h).`,
  ];
  if (overLimit.length > 0) {
    highlights.push(
      `Atención de sobrecarga: ${overLimit.map((m) => `${m.name} (${m.weeklyHours.toFixed(1)} h)`).join(', ')}.`
    );
  }
  if (payload.pendingAdjustments > 0) {
    highlights.push('Prioriza la bandeja de aprobaciones antes del cierre semanal para mantener el log de facturación al día.');
  } else {
    highlights.push('No hay justificaciones pendientes; el equipo tiene su trazabilidad conciliada.');
  }

  return {
    summary: `${summaryParts.join('. ')}.`,
    highlights,
  };
}

function buildLocalExecutiveSummary(payload: {
  clients: Array<{ clientName: string; hours: number; consultants: number }>;
  totalHours: number;
  auditCount: number;
  pendingAdjustments: number;
}): { summary: string; recommendations: string[] } {
  const sorted = [...payload.clients].sort((a, b) => b.hours - a.hours);
  const top = sorted[0];
  const summary = top
    ? `Total consolidado: ${payload.totalHours.toFixed(1)} h facturables en ${payload.clients.length} cuentas activas. El mayor volumen corresponde a ${top.clientName} (${top.hours.toFixed(1)} h, ${payload.totalHours > 0 ? Math.round((top.hours / payload.totalHours) * 100) : 0}% del total).`
    : 'Aún no hay horas registradas para consolidar por cliente.';

  const recommendations: string[] = [
    `Trazabilidad auditada: ${payload.auditCount} eventos inmutables verificados bajo Ley N° 29733.`,
  ];
  if (payload.pendingAdjustments > 0) {
    recommendations.push(
      `Cerrar las ${payload.pendingAdjustments} solicitudes de ajuste pendientes antes de emitir la factura mensual.`
    );
  } else {
    recommendations.push('Base horaria conciliada y lista para exportación directa a facturación (CSV).');
  }
  if (top) {
    recommendations.push(
      `Validar el balance de carga en ${top.clientName} (${top.consultants} ${top.consultants === 1 ? 'consultor asignado' : 'consultores asignados'}).`
    );
  }
  return { summary, recommendations };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    const releaseRef = (
      process.env.APP_RELEASE_TAG ||
      process.env.RENDER_GIT_COMMIT ||
      process.env.GITHUB_SHA ||
      'local'
    )
      .trim()
      .slice(0, 24);
    const otpDeliveryMode =
      IS_DEV_APP_ENV && !RESEND_API_KEY
        ? 'dev_preview'
        : RESEND_API_KEY
          ? 'email_resend'
          : 'email_unconfigured';
    res.json({
      ok: true,
      app: APP_NAME,
      env: APP_ENV,
      releaseRef,
      tenant: TENANT_NAME,
      geminiConfigured: Boolean(ai),
      model: GEMINI_MODEL,
      otpDeliveryMode,
      ownerKeyConfigured: getOwnerKeySource() !== 'unconfigured',
      piiEncryption: {
        algorithm: 'AES-256-GCM',
        persistentKeyConfigured: PII_KEY_CONFIGURED,
      },
    });
  });

  // Server-side WebAuthn challenge issuance for trusted-device Passkey check-in/check-out/login
  app.post('/api/auth/webauthn/challenge', (req, res) => {
    const now = Date.now();
    pruneExpiredAuthEntries(now);

    const tenantId = typeof req.body?.tenantId === 'string' ? req.body.tenantId.trim().slice(0, 60) : '';
    const userKey = typeof req.body?.userKey === 'string' ? req.body.userKey.trim().toLowerCase().slice(0, 120) : '';
    const rawAction = req.body?.action;
    const action: 'check_in' | 'check_out' | 'login' =
      rawAction === 'check_out' ? 'check_out' : rawAction === 'login' ? 'login' : 'check_in';
    const mode = req.body?.mode === 'assert' ? 'assert' : 'register';

    if (!tenantId || !userKey) {
      res.status(400).json({ error: 'Se requiere tenantId y userKey para generar el desafío.' });
      return;
    }
    if (webauthnChallenges.size >= MAX_CHALLENGE_ENTRIES) {
      res.status(429).json({ error: 'Demasiadas solicitudes activas. Intenta nuevamente en unos segundos.' });
      return;
    }

    const challengeId = crypto.randomBytes(16).toString('hex');
    const challenge = crypto.randomBytes(32).toString('base64url');
    webauthnChallenges.set(challengeId, {
      challenge,
      tenantId,
      userKey,
      action,
      mode,
      expiresAt: now + WEBAUTHN_TTL_MS,
    });

    res.json({
      challengeId,
      challenge,
      expiresInSeconds: Math.floor(WEBAUTHN_TTL_MS / 1000),
    });
  });

  // Server-side WebAuthn clientDataJSON verification (single-use challenge + origin + type)
  app.post('/api/auth/webauthn/verify', (req, res) => {
    const now = Date.now();
    pruneExpiredAuthEntries(now);

    const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId.trim().slice(0, 64) : '';
    const credentialId = typeof req.body?.credentialId === 'string' ? req.body.credentialId.trim().slice(0, 512) : '';
    const clientDataJSON = typeof req.body?.clientDataJSON === 'string' ? req.body.clientDataJSON.trim().slice(0, 4096) : '';
    const deviceLabel = typeof req.body?.deviceLabel === 'string' ? req.body.deviceLabel.trim().slice(0, 80) : 'Dispositivo confiable';

    if (!challengeId || !credentialId || !clientDataJSON) {
      res.status(400).json({ error: 'Datos de verificación WebAuthn incompletos.' });
      return;
    }

    const stored = webauthnChallenges.get(challengeId);
    webauthnChallenges.delete(challengeId); // Single-use challenge

    if (!stored || stored.expiresAt <= now) {
      res.status(400).json({ error: 'El desafío de verificación expiró. Intenta nuevamente.' });
      return;
    }

    let parsedClientData: { type?: string; challenge?: string; origin?: string };
    try {
      const decoded = decodeBase64UrlToString(clientDataJSON);
      parsedClientData = JSON.parse(decoded) as { type?: string; challenge?: string; origin?: string };
    } catch {
      res.status(400).json({ error: 'Respuesta biométrica inválida.' });
      return;
    }

    const expectedType = stored.mode === 'register' ? 'webauthn.create' : 'webauthn.get';
    if (parsedClientData.type !== expectedType) {
      res.status(400).json({ error: 'Tipo de ceremonia WebAuthn no coincide.' });
      return;
    }

    if (
      typeof parsedClientData.challenge !== 'string' ||
      !timingSafeTextEqual(parsedClientData.challenge, stored.challenge)
    ) {
      res.status(400).json({ error: 'Desafío WebAuthn inválido.' });
      return;
    }

    const reqHost = req.get('x-forwarded-host') || req.get('host') || '';
    if (
      typeof parsedClientData.origin !== 'string' ||
      !isOriginAllowedForRequest(parsedClientData.origin, reqHost)
    ) {
      res.status(403).json({ error: 'El origen de la verificación biométrica no coincide con el dominio activo.' });
      return;
    }

    const verifiedAtIso = new Date().toISOString();
    const verificationToken = crypto
      .createHmac('sha256', BLIND_INDEX_KEY)
      .update(`webauthn-ok:${stored.tenantId}:${stored.userKey}:${credentialId}:${verifiedAtIso}`)
      .digest('hex')
      .slice(0, 32);

    res.json({
      verified: true,
      verificationToken,
      deviceLabel,
      verifiedAtIso,
    });
  });

  // Server-side Dual-Mode Check-In OTP Request (DEV preview vs QA/Prod Resend email)
  app.post('/api/auth/checkin-otp/request', async (req, res) => {
    const now = Date.now();
    pruneExpiredAuthEntries(now);

    const tenantId = typeof req.body?.tenantId === 'string' ? req.body.tenantId.trim().slice(0, 60) : '';
    const userKey = typeof req.body?.userKey === 'string' ? req.body.userKey.trim().toLowerCase().slice(0, 120) : '';
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 120) : '';
    const rawEmailEnc = typeof req.body?.emailEnc === 'string' ? req.body.emailEnc.trim().slice(0, 400) : '';
    const userName = typeof req.body?.userName === 'string' ? req.body.userName.trim().slice(0, 80) : 'Colaborador';
    const action = req.body?.action === 'check_out' ? 'check_out' : 'check_in';

    if (!tenantId || !userKey) {
      res.status(400).json({ error: 'Se requiere sesión válida para solicitar un código OTP.' });
      return;
    }

    const cooldownKey = `${tenantId}:${userKey}`;
    const cooldownUntil = otpCooldownByUser.get(cooldownKey) || 0;
    if (cooldownUntil > now) {
      const waitSec = Math.ceil((cooldownUntil - now) / 1000);
      res.status(429).json({ error: `Espera ${waitSec}s antes de solicitar un nuevo código.` });
      return;
    }

    if (checkInOtpStore.size >= MAX_CHALLENGE_ENTRIES) {
      res.status(429).json({ error: 'Servicio temporalmente saturado. Intenta en unos segundos.' });
      return;
    }

    const decryptedEncEmail = rawEmailEnc.startsWith('enc:v1:') ? decryptField(rawEmailEnc).trim().toLowerCase() : '';
    const candidateEmail =
      (rawEmail && !rawEmail.includes('•') && !rawEmail.includes('*') ? rawEmail : '') ||
      (decryptedEncEmail && decryptedEncEmail !== '[clave-rotada]' ? decryptedEncEmail : '') ||
      (userKey.includes('@') && !userKey.includes('•') ? userKey : '');
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidateEmail);
    const maskedDestination = validEmail ? maskEmail(candidateEmail) : 'tu correo corporativo';

    const challengeId = crypto.randomBytes(16).toString('hex');
    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = computeOtpHash(challengeId, code);

    checkInOtpStore.set(challengeId, {
      codeHash,
      tenantId,
      userKey,
      email: candidateEmail,
      action,
      attempts: 0,
      expiresAt: now + OTP_TTL_MS,
    });
    otpCooldownByUser.set(cooldownKey, now + OTP_COOLDOWN_MS);

    // DEV without Resend key -> on-screen preview banner for rapid mobile testing
    if (IS_DEV_APP_ENV && !RESEND_API_KEY) {
      res.json({
        challengeId,
        deliveryMode: 'dev_preview',
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
        maskedDestination,
        previewCode: code,
      });
      return;
    }

    // QA / Production (or DEV with Resend configured) -> real email delivery, NEVER return previewCode
    if (!RESEND_API_KEY) {
      checkInOtpStore.delete(challengeId);
      otpCooldownByUser.delete(cooldownKey);
      res.status(503).json({
        error:
          'El envío de OTP por correo aún no está configurado en este entorno (falta RESEND_API_KEY en Render). Usa Passkey del dispositivo o solicita habilitar el correo.',
      });
      return;
    }

    if (!validEmail) {
      checkInOtpStore.delete(challengeId);
      otpCooldownByUser.delete(cooldownKey);
      res.status(400).json({
        error: 'Tu perfil no tiene un correo electrónico válido para recibir el código OTP.',
      });
      return;
    }

    const emailResult = await sendCheckInOtpEmail({
      to: candidateEmail,
      userName,
      code,
      action,
    });

    if (!emailResult.ok) {
      checkInOtpStore.delete(challengeId);
      otpCooldownByUser.delete(cooldownKey);
      res.status(502).json({
        error: emailResult.error || 'No se pudo enviar el código OTP por correo.',
      });
      return;
    }

    res.json({
      challengeId,
      deliveryMode: 'email',
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      maskedDestination,
    });
  });

  // Server-side Check-In OTP Verification (HMAC + timingSafeEqual, max 5 attempts, single-use)
  app.post('/api/auth/checkin-otp/verify', (req, res) => {
    const now = Date.now();
    pruneExpiredAuthEntries(now);

    const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId.trim().slice(0, 64) : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.replace(/\D/g, '').slice(0, 6) : '';

    if (!challengeId || code.length !== 6) {
      res.status(400).json({ error: 'Ingresa un código OTP válido de 6 dígitos.' });
      return;
    }

    const entry = checkInOtpStore.get(challengeId);
    if (!entry || entry.expiresAt <= now) {
      checkInOtpStore.delete(challengeId);
      res.status(400).json({ error: 'El código expiró. Pulsa “Reenviar código”.' });
      return;
    }

    entry.attempts += 1;
    const expectedHash = computeOtpHash(challengeId, code);
    const matched = timingSafeTextEqual(entry.codeHash, expectedHash);

    if (!matched) {
      if (entry.attempts >= OTP_MAX_ATTEMPTS) {
        checkInOtpStore.delete(challengeId);
        res.status(429).json({
          error: 'Se agotaron los intentos para este código. Solicita uno nuevo.',
          remainingAttempts: 0,
        });
        return;
      }
      res.status(400).json({
        error: 'El código no coincide. Verifica e intenta nuevamente.',
        remainingAttempts: OTP_MAX_ATTEMPTS - entry.attempts,
      });
      return;
    }

    checkInOtpStore.delete(challengeId); // Single-use OTP
    res.json({
      verified: true,
      verifiedAtIso: new Date().toISOString(),
    });
  });

  // Server-side Login OTP Request (for Tenant Admin Maestro, RR.HH., Líderes, Colaboradores)
  app.post('/api/auth/login-otp/request', async (req, res) => {
    const now = Date.now();
    pruneExpiredAuthEntries(now);

    const tenantId = typeof req.body?.tenantId === 'string' ? req.body.tenantId.trim().slice(0, 60) : '';
    const userKey = typeof req.body?.userKey === 'string' ? req.body.userKey.trim().toLowerCase().slice(0, 120) : '';
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 120) : '';
    const rawEmailEnc = typeof req.body?.emailEnc === 'string' ? req.body.emailEnc.trim().slice(0, 400) : '';
    const userName = typeof req.body?.userName === 'string' ? req.body.userName.trim().slice(0, 80) : 'Usuario';

    if (!tenantId || !userKey) {
      res.status(400).json({ error: 'Identificador de usuario incompleto.' });
      return;
    }

    const cooldownKey = `login:${tenantId}:${userKey}`;
    const cooldownUntil = otpCooldownByUser.get(cooldownKey) || 0;
    if (cooldownUntil > now) {
      const waitSec = Math.ceil((cooldownUntil - now) / 1000);
      res.status(429).json({ error: `Espera ${waitSec}s antes de solicitar un nuevo código.` });
      return;
    }

    if (checkInOtpStore.size >= MAX_CHALLENGE_ENTRIES) {
      res.status(429).json({ error: 'Servicio temporalmente saturado. Intenta en unos segundos.' });
      return;
    }

    const decryptedEncEmail = rawEmailEnc.startsWith('enc:v1:') ? decryptField(rawEmailEnc).trim().toLowerCase() : '';
    const candidateEmail =
      (rawEmail && !rawEmail.includes('•') && !rawEmail.includes('*') ? rawEmail : '') ||
      (decryptedEncEmail && decryptedEncEmail !== '[clave-rotada]' ? decryptedEncEmail : '') ||
      (userKey.includes('@') && !userKey.includes('•') ? userKey : '');
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidateEmail);
    const maskedDestination = validEmail ? maskEmail(candidateEmail) : 'tu correo corporativo';

    const challengeId = crypto.randomBytes(16).toString('hex');
    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = computeOtpHash(challengeId, code);

    checkInOtpStore.set(challengeId, {
      codeHash,
      tenantId,
      userKey,
      email: candidateEmail,
      action: 'login',
      attempts: 0,
      expiresAt: now + OTP_TTL_MS,
    });
    otpCooldownByUser.set(cooldownKey, now + OTP_COOLDOWN_MS);

    if (IS_DEV_APP_ENV && !RESEND_API_KEY) {
      res.json({
        challengeId,
        deliveryMode: 'dev_preview',
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
        maskedDestination,
        previewCode: code,
      });
      return;
    }

    if (!RESEND_API_KEY) {
      checkInOtpStore.delete(challengeId);
      otpCooldownByUser.delete(cooldownKey);
      res.status(503).json({
        error:
          'El envío de OTP por correo aún no está configurado en este entorno (falta RESEND_API_KEY en Render).',
      });
      return;
    }

    if (!validEmail) {
      checkInOtpStore.delete(challengeId);
      otpCooldownByUser.delete(cooldownKey);
      res.status(400).json({
        error: 'Esta cuenta no tiene un correo electrónico válido para recibir el código OTP.',
      });
      return;
    }

    const emailResult = await sendCheckInOtpEmail({
      to: candidateEmail,
      userName,
      code,
      action: 'login',
    });

    if (!emailResult.ok) {
      checkInOtpStore.delete(challengeId);
      otpCooldownByUser.delete(cooldownKey);
      res.status(502).json({
        error: emailResult.error || 'No se pudo enviar el código OTP por correo.',
      });
      return;
    }

    res.json({
      challengeId,
      deliveryMode: 'email',
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      maskedDestination,
    });
  });

  app.post('/api/auth/login-otp/verify', (req, res) => {
    const now = Date.now();
    pruneExpiredAuthEntries(now);

    const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId.trim().slice(0, 64) : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.replace(/\D/g, '').slice(0, 6) : '';

    if (!challengeId || code.length !== 6) {
      res.status(400).json({ error: 'Ingresa un código OTP válido de 6 dígitos.' });
      return;
    }

    const entry = checkInOtpStore.get(challengeId);
    if (!entry || entry.action !== 'login' || entry.expiresAt <= now) {
      checkInOtpStore.delete(challengeId);
      res.status(400).json({ error: 'El código expiró. Solicita uno nuevo.' });
      return;
    }

    entry.attempts += 1;
    const expectedHash = computeOtpHash(challengeId, code);
    const matched = timingSafeTextEqual(entry.codeHash, expectedHash);

    if (!matched) {
      if (entry.attempts >= OTP_MAX_ATTEMPTS) {
        checkInOtpStore.delete(challengeId);
        res.status(429).json({
          error: 'Se agotaron los intentos para este código. Solicita uno nuevo.',
          remainingAttempts: 0,
        });
        return;
      }
      res.status(400).json({
        error: 'Código OTP incorrecto. Verifica e intenta nuevamente.',
        remainingAttempts: OTP_MAX_ATTEMPTS - entry.attempts,
      });
      return;
    }

    checkInOtpStore.delete(challengeId);
    res.json({
      verified: true,
      verifiedAtIso: new Date().toISOString(),
    });
  });

  // Platform Owner (PulseCheck Super Admin) 2FA Status
  app.get('/api/auth/owner/status', (_req, res) => {
    const source = getOwnerKeySource();
    const otpDeliveryMode =
      IS_DEV_APP_ENV && !RESEND_API_KEY
        ? 'dev_preview'
        : RESEND_API_KEY
          ? 'email_resend'
          : 'email_unconfigured';
    res.json({
      configured: source !== 'unconfigured',
      source,
      backupConfigured: hasBackupKeyConfigured(),
      backupEmailConfigured: Boolean(PLATFORM_OWNER_BACKUP_EMAIL),
      env: APP_ENV,
      isDev: IS_DEV_APP_ENV,
      otpDeliveryMode,
      maskedOwnerEmail: maskEmail(PLATFORM_OWNER_EMAIL),
    });
  });

  // One-Time Primary + Backup Private Key Bootstrap (locks permanently once claimed; overridden by Render Secret)
  app.post('/api/auth/owner/bootstrap', (req, res) => {
    const source = getOwnerKeySource();
    if (source !== 'unconfigured') {
      res.status(409).json({
        error: 'La llave privada maestra ya fue generada o configurada en el servidor.',
      });
      return;
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 120) : '';
    const isPrimary = isAuthorizedPrimaryOwnerEmail(email);
    const isBackup =
      Boolean(email) &&
      Boolean(PLATFORM_OWNER_BACKUP_EMAIL) &&
      timingSafeTextEqual(email, PLATFORM_OWNER_BACKUP_EMAIL);

    if (!isPrimary && !isBackup) {
      res.status(403).json({ error: 'Solo el correo maestro autorizado puede inicializar las llaves privadas.' });
      return;
    }

    const createdAtIso = new Date().toISOString();

    const privateKey = `pc_pk_${crypto.randomBytes(32).toString('hex')}`;
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(privateKey, salt, 64).toString('hex');

    const backupKey = `pc_bk_${crypto.randomBytes(32).toString('hex')}`;
    const backupSalt = crypto.randomBytes(16).toString('hex');
    const backupHash = crypto.scryptSync(backupKey, backupSalt, 64).toString('hex');

    claimedOwnerKeyRecord = { salt, hash, createdAtIso };
    claimedOwnerBackupKeyRecord = { salt: backupSalt, hash: backupHash, createdAtIso };

    res.json({
      privateKey,
      keyHash: `scrypt:${salt}:${hash}`,
      backupKey,
      backupKeyHash: `scrypt:${backupSalt}:${backupHash}`,
      createdAtIso,
      ownerEmail: email,
      backupEmailConfigured: Boolean(PLATFORM_OWNER_BACKUP_EMAIL),
    });
  });

  // Platform Owner 2FA Factor 1: Verify Primary OR Break-Glass Backup Key -> Dispatch Factor 2 OTP
  app.post('/api/auth/owner/challenge', async (req, res) => {
    const now = Date.now();
    pruneExpiredAuthEntries(now);

    const clientIp = req.ip || 'unknown';
    const failures = ownerKeyFailuresByIp.get(clientIp);
    if (failures && failures.count >= OWNER_KEY_MAX_FAILURES && failures.resetAt > now) {
      const waitMin = Math.ceil((failures.resetAt - now) / 60000);
      res.status(429).json({
        error: `Demasiados intentos fallidos con la llave privada. Intenta nuevamente en ${waitMin} min.`,
      });
      return;
    }

    const source = getOwnerKeySource();
    if (source === 'unconfigured' && !hasBackupKeyConfigured()) {
      res.status(412).json({
        error: 'Aún no se ha inicializado la llave privada maestra del entorno.',
      });
      return;
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 120) : '';
    const privateKey = typeof req.body?.privateKey === 'string' ? req.body.privateKey.trim().slice(0, 256) : '';

    const verification = verifyOwnerCredentials(email, privateKey);
    if (!verification.matched) {
      const currentCount = failures && failures.resetAt > now ? failures.count + 1 : 1;
      ownerKeyFailuresByIp.set(clientIp, {
        count: currentCount,
        resetAt: failures && failures.resetAt > now ? failures.resetAt : now + OWNER_KEY_WINDOW_MS,
      });
      res.status(401).json({
        error: 'Credenciales de propietario inválidas. Verifica el correo y tu llave privada o de emergencia.',
      });
      return;
    }

    ownerKeyFailuresByIp.delete(clientIp);

    const targetEmail = verification.resolvedEmail;
    const cooldownKey = `owner:${targetEmail}`;
    const cooldownUntil = otpCooldownByUser.get(cooldownKey) || 0;
    if (cooldownUntil > now) {
      const waitSec = Math.ceil((cooldownUntil - now) / 1000);
      res.status(429).json({ error: `Espera ${waitSec}s antes de solicitar un nuevo código 2FA.` });
      return;
    }

    const challengeId = crypto.randomBytes(16).toString('hex');
    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = computeOtpHash(challengeId, code);
    const maskedDestination = maskEmail(targetEmail);

    ownerOtpStore.set(challengeId, {
      codeHash,
      email: targetEmail,
      accountType: verification.accountType,
      attempts: 0,
      expiresAt: now + OTP_TTL_MS,
    });
    otpCooldownByUser.set(cooldownKey, now + OTP_COOLDOWN_MS);

    if (IS_DEV_APP_ENV && !RESEND_API_KEY) {
      res.json({
        challengeId,
        deliveryMode: 'dev_preview',
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
        maskedDestination,
        previewCode: code,
      });
      return;
    }

    if (!RESEND_API_KEY) {
      ownerOtpStore.delete(challengeId);
      otpCooldownByUser.delete(cooldownKey);
      res.status(503).json({
        error:
          'Falta RESEND_API_KEY en Render para enviar el segundo factor OTP por correo en QA/Producción.',
      });
      return;
    }

    const emailResult = await sendCheckInOtpEmail({
      to: targetEmail,
      userName:
        verification.accountType === 'backup'
          ? 'Super Admin Kaypi (Respaldo)'
          : 'Super Admin Kaypi',
      code,
      action: 'owner_2fa',
    });

    if (!emailResult.ok) {
      ownerOtpStore.delete(challengeId);
      otpCooldownByUser.delete(cooldownKey);
      res.status(502).json({
        error: emailResult.error || 'No se pudo enviar el código 2FA por correo.',
      });
      return;
    }

    res.json({
      challengeId,
      deliveryMode: 'email',
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      maskedDestination,
    });
  });

  // Platform Owner 2FA Factor 2: Verify OTP -> Issue ephemeral in-memory session token
  // Backup break-glass login automatically revokes all previous active owner sessions
  app.post('/api/auth/owner/verify', (req, res) => {
    const now = Date.now();
    pruneExpiredAuthEntries(now);

    const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId.trim().slice(0, 64) : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.replace(/\D/g, '').slice(0, 6) : '';

    if (!challengeId || code.length !== 6) {
      res.status(400).json({ error: 'Ingresa el código 2FA de 6 dígitos.' });
      return;
    }

    const entry = ownerOtpStore.get(challengeId);
    if (!entry || entry.expiresAt <= now) {
      ownerOtpStore.delete(challengeId);
      res.status(400).json({ error: 'El código 2FA expiró. Vuelve a validar tu llave privada.' });
      return;
    }

    entry.attempts += 1;
    const expectedHash = computeOtpHash(challengeId, code);
    const matched = timingSafeTextEqual(entry.codeHash, expectedHash);

    if (!matched) {
      if (entry.attempts >= OTP_MAX_ATTEMPTS) {
        ownerOtpStore.delete(challengeId);
        res.status(429).json({
          error: 'Se agotaron los intentos para este código 2FA.',
          remainingAttempts: 0,
        });
        return;
      }
      res.status(400).json({
        error: 'Código 2FA incorrecto.',
        remainingAttempts: OTP_MAX_ATTEMPTS - entry.attempts,
      });
      return;
    }

    ownerOtpStore.delete(challengeId);

    let revokedPreviousSessions = 0;
    if (entry.accountType === 'backup') {
      revokedPreviousSessions = ownerSessions.size;
      ownerSessions.clear();
    }

    const ownerToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = now + OWNER_SESSION_TTL_MS;
    ownerSessions.set(ownerToken, {
      email: entry.email,
      accountType: entry.accountType,
      expiresAt,
    });

    res.json({
      verified: true,
      ownerToken,
      ownerEmail: entry.email,
      accountType: entry.accountType,
      revokedPreviousSessions,
      expiresAtIso: new Date(expiresAt).toISOString(),
    });
  });

  app.post('/api/auth/owner/logout', (req, res) => {
    const authHeader = req.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (token) {
      ownerSessions.delete(token);
    }
    res.json({ ok: true });
  });

  // Emergency Kill Switch: revoke all other active Platform Owner sessions
  app.post('/api/auth/owner/revoke-all', (req, res) => {
    const now = Date.now();
    pruneExpiredAuthEntries(now);

    const authHeader = req.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const current = token ? ownerSessions.get(token) : undefined;
    if (!current || current.expiresAt <= now) {
      res.status(401).json({ error: 'Sesión de propietario inválida o expirada.' });
      return;
    }

    let revoked = 0;
    for (const key of ownerSessions.keys()) {
      if (key !== token) {
        ownerSessions.delete(key);
        revoked += 1;
      }
    }
    res.json({ ok: true, revokedSessions: revoked });
  });

  // Server-side PII Encryption (AES-256-GCM + HMAC-SHA256 blind indexes for lookup)
  app.post('/api/crypto/encrypt-pii', (req, res) => {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items.slice(0, 60) : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'Se requiere al menos un registro para cifrar.' });
      return;
    }
    const encrypted = rawItems.map((item: Record<string, unknown>) => {
      const dni = String(item?.dni || '').trim().slice(0, 20);
      const email = String(item?.email || '').trim().toLowerCase().slice(0, 120);
      const phone = String(item?.phone || '').trim().slice(0, 30);
      const birthDate = String(item?.birthDate || '').trim().slice(0, 20);
      return {
        dniEnc: encryptField(dni),
        emailEnc: encryptField(email),
        phoneEnc: encryptField(phone),
        birthDateEnc: encryptField(birthDate),
        dniMasked: maskDni(dni),
        emailMasked: maskEmail(email),
        phoneMasked: maskPhone(phone),
        birthDateMasked: maskBirthDate(birthDate),
        dniHash: hashBlindIndex(dni),
        emailHash: hashBlindIndex(email),
        phoneHash: hashBlindIndex(phone),
        algorithm: 'AES-256-GCM',
      };
    });
    res.json({
      items: encrypted,
      algorithm: 'AES-256-GCM',
      persistentKeyConfigured: PII_KEY_CONFIGURED,
    });
  });

  // Server-side blind index generation for login lookup without storing plaintext PII
  app.post('/api/crypto/lookup-hash', (req, res) => {
    const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
    if (identifier.length < 4 || identifier.length > 120) {
      res.status(400).json({ error: 'Identificador inválido.' });
      return;
    }
    res.json({
      hash: hashBlindIndex(identifier),
    });
  });

  // Zero-PII cross-device blind-index directory sync (mirrors authorized tenant staff & collaborators)
  app.post('/api/auth/directory/sync', (req, res) => {
    const rawAccess = Array.isArray(req.body?.accessEntries) ? req.body.accessEntries.slice(0, 150) : [];
    const rawTenants = Array.isArray(req.body?.tenants) ? req.body.tenants.slice(0, 40) : [];
    const nowIso = new Date().toISOString();

    const validRoles = new Set(['master', 'rrhh', 'lider_pm', 'employee', 'platform_support']);
    const validStatuses = new Set(['pendiente_activacion', 'activo', 'inactivo']);
    const validTenantStatuses = new Set(['activo', 'prueba', 'suspendido']);

    const syncedHashMap = new Map<string, ServerAccessIndexEntry>();
    const syncedTenantMap = new Map<string, ServerTenantDirectoryEntry>();

    for (const rawT of rawTenants) {
      const slug = normalizeDirectorySlug(String(rawT?.slug || ''));
      const tenantId = String(rawT?.tenantId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
      const name = String(rawT?.name || '').trim().slice(0, 120);
      if (!slug || slug.length < 2 || !tenantId || name.length < 2) continue;
      const status = validTenantStatuses.has(String(rawT?.status || ''))
        ? (String(rawT.status) as ServerTenantDirectoryEntry['status'])
        : 'activo';
      const domains = Array.isArray(rawT?.domains)
        ? rawT.domains.slice(0, 10).map((d: unknown) => String(d || '').trim().toLowerCase().slice(0, 80)).filter(Boolean)
        : [];
      const tenantEntry: ServerTenantDirectoryEntry = {
        tenantId,
        slug,
        name,
        headquarters: String(rawT?.headquarters || 'Oficina Principal').trim().slice(0, 120),
        status,
        domains,
        updatedAtIso: nowIso,
      };
      if (serverTenantDirectory.size >= MAX_TENANT_DIR_ENTRIES && !serverTenantDirectory.has(slug)) {
        const oldestKey = serverTenantDirectory.keys().next().value;
        if (oldestKey) serverTenantDirectory.delete(oldestKey);
      }
      serverTenantDirectory.set(slug, tenantEntry);
      syncedTenantMap.set(slug, tenantEntry);
    }

    for (const item of rawAccess) {
      const tenantId = String(item?.tenantId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
      const tenantSlug = normalizeDirectorySlug(String(item?.tenantSlug || ''));
      const tenantName = String(item?.tenantName || '').trim().slice(0, 120);
      const displayName = String(item?.displayName || '').trim().slice(0, 120);
      const anonymizedId = String(item?.anonymizedId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
      const role = validRoles.has(String(item?.role || ''))
        ? (String(item.role) as ServerAccessIndexEntry['role'])
        : 'employee';
      const status = validStatuses.has(String(item?.status || ''))
        ? (String(item.status) as ServerAccessIndexEntry['status'])
        : 'activo';

      if (!tenantId || !tenantSlug || tenantName.length < 2 || displayName.length < 2 || anonymizedId.length < 3) {
        continue;
      }

      const rawEmailPlain = typeof item?.emailPlain === 'string' ? item.emailPlain.trim().toLowerCase().slice(0, 120) : '';
      const validPlainEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmailPlain) && !rawEmailPlain.includes('•');
      const incomingEnc = typeof item?.emailEnc === 'string' && item.emailEnc.startsWith('enc:v1:') ? item.emailEnc.slice(0, 400) : '';
      const decryptedFromEnc = incomingEnc ? decryptField(incomingEnc).trim().toLowerCase() : '';
      const validDecryptedEmail =
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(decryptedFromEnc) && decryptedFromEnc !== '[clave-rotada]';

      const emailEnc = incomingEnc || (validPlainEmail ? encryptField(rawEmailPlain) : '');
      const emailMasked =
        (typeof item?.emailMasked === 'string' && item.emailMasked.trim() ? item.emailMasked.trim().slice(0, 120) : '') ||
        (validPlainEmail
          ? maskEmail(rawEmailPlain)
          : validDecryptedEmail
            ? maskEmail(decryptedFromEnc)
            : 'tu correo corporativo');

      const membership: ServerAccessMembership = {
        tenantId,
        tenantSlug,
        tenantName,
        role,
        status,
        displayName,
        anonymizedId,
        ...(typeof item?.employeeId === 'string' && item.employeeId.trim()
          ? { employeeId: item.employeeId.trim().slice(0, 80) }
          : {}),
        ...(emailEnc ? { emailEnc } : {}),
        emailMasked,
        ...(typeof item?.roleTitle === 'string' && item.roleTitle.trim() ? { roleTitle: item.roleTitle.trim().slice(0, 80) } : {}),
        ...(typeof item?.project === 'string' && item.project.trim() ? { project: item.project.trim().slice(0, 100) } : {}),
        ...(typeof item?.clientName === 'string' && item.clientName.trim() ? { clientName: item.clientName.trim().slice(0, 100) } : {}),
        ...(typeof item?.defaultSite === 'string' && item.defaultSite.trim() ? { defaultSite: item.defaultSite.trim().slice(0, 120) } : {}),
        ...(typeof item?.chapter === 'string' && item.chapter.trim() ? { chapter: item.chapter.trim().slice(0, 80) } : {}),
        ...(typeof item?.chapterLead === 'string' && item.chapterLead.trim() ? { chapterLead: item.chapterLead.trim().slice(0, 100) } : {}),
        ...(typeof item?.squad === 'string' && item.squad.trim() ? { squad: item.squad.trim().slice(0, 100) } : {}),
        ...(typeof item?.standardDailyHours === 'number' && item.standardDailyHours >= 1 && item.standardDailyHours <= 24
          ? { standardDailyHours: item.standardDailyHours }
          : {}),
        ...(typeof item?.onboarded === 'boolean' ? { onboarded: item.onboarded } : {}),
      };

      const hashSet = new Set<string>();
      if (Array.isArray(item?.hashes)) {
        for (const h of item.hashes) {
          const cleanH = String(h || '').trim().toLowerCase();
          if (/^[a-f0-9]{32}$/.test(cleanH)) hashSet.add(cleanH);
        }
      }
      if (Array.isArray(item?.identifiers)) {
        for (const ident of item.identifiers) {
          const cleanIdent = String(ident || '').trim();
          if (cleanIdent.length >= 4 && !cleanIdent.includes('•') && !cleanIdent.includes('*')) {
            const hashed = hashBlindIndex(cleanIdent);
            if (hashed) hashSet.add(hashed);
          }
        }
      }
      if (validPlainEmail) {
        const emailHashed = hashBlindIndex(rawEmailPlain);
        if (emailHashed) hashSet.add(emailHashed);
      } else if (validDecryptedEmail) {
        const emailHashed = hashBlindIndex(decryptedFromEnc);
        if (emailHashed) hashSet.add(emailHashed);
      }

      for (const h of hashSet) {
        const baseExisting = syncedHashMap.get(h) || serverAccessIndex.get(h);
        const merged = mergeServerAccessEntry(baseExisting, membership, nowIso);
        if (serverAccessIndex.size >= MAX_ACCESS_INDEX_ENTRIES && !serverAccessIndex.has(h)) {
          const oldestKey = serverAccessIndex.keys().next().value;
          if (oldestKey) serverAccessIndex.delete(oldestKey);
        }
        serverAccessIndex.set(h, merged);
        syncedHashMap.set(h, merged);
      }
    }

    const syncedHashes = Array.from(syncedHashMap.entries()).map(([hash, entry]) => ({ hash, entry }));
    const syncedTenants = Array.from(syncedTenantMap.values());

    res.json({
      ok: true,
      syncedHashes,
      syncedTenants,
      persistentKeyConfigured: PII_KEY_CONFIGURED,
    });
  });

  // Zero-PII rate-limited cross-device login identifier resolution
  app.post('/api/auth/directory/resolve', (req, res) => {
    const now = Date.now();
    pruneExpiredAuthEntries(now);

    const clientIp = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
    const rate = directoryResolveRateByIp.get(clientIp);
    if (rate && rate.resetAt > now && rate.count >= RESOLVE_MAX_PER_WINDOW) {
      res.status(429).json({ error: 'Demasiados intentos de búsqueda. Espera un minuto.' });
      return;
    }
    directoryResolveRateByIp.set(clientIp, {
      count: rate && rate.resetAt > now ? rate.count + 1 : 1,
      resetAt: rate && rate.resetAt > now ? rate.resetAt : now + RESOLVE_WINDOW_MS,
    });

    const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim() : '';
    if (identifier.length < 4 || identifier.length > 120) {
      res.status(400).json({ error: 'Identificador inválido.' });
      return;
    }

    const hash = hashBlindIndex(identifier);
    const entry = hash ? serverAccessIndex.get(hash) : undefined;

    res.json({
      found: Boolean(entry),
      hash,
      ...(entry ? { entry } : {}),
    });
  });

  // Non-PII consultora portal lookup by exact slug (strips -qa/-dev/-staging suffixes)
  app.get('/api/auth/tenant-directory/:slug', (req, res) => {
    const cleanSlug = normalizeDirectorySlug(req.params.slug || '');
    if (!cleanSlug || cleanSlug.length < 2) {
      res.status(400).json({ found: false, error: 'Subdominio inválido.' });
      return;
    }
    const tenant = serverTenantDirectory.get(cleanSlug);
    res.json({
      found: Boolean(tenant),
      normalizedSlug: cleanSlug,
      ...(tenant ? { tenant } : {}),
    });
  });

  // Server-side authorized decryption (audit event must be logged by caller)
  app.post('/api/crypto/decrypt-pii', (req, res) => {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items.slice(0, 60) : [];
    const roleHeader = typeof req.body?.actorRole === 'string' ? req.body.actorRole.trim().toUpperCase() : '';
    const allowedRoles = new Set(['PLATFORM_OWNER', 'ADMIN_MAESTRO', 'ADMIN_RRHH']);
    if (!allowedRoles.has(roleHeader)) {
      res.status(403).json({ error: 'Solo RR.HH., Gerente de Servicio o Super Admin pueden descifrar datos personales.' });
      return;
    }
    const decrypted = rawItems.map((item: Record<string, unknown>) => ({
      id: String(item?.id || '').slice(0, 80),
      dni: decryptField(String(item?.dniEnc || '')),
      email: decryptField(String(item?.emailEnc || '')),
      phone: decryptField(String(item?.phoneEnc || '')),
      birthDate: decryptField(String(item?.birthDateEnc || '')),
    }));
    res.json({ items: decrypted });
  });

  app.post('/api/ai/parse-justification', async (req, res) => {
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (rawText.length < 4 || rawText.length > 600) {
      res.status(400).json({ error: 'Describe la justificación entre 4 y 600 caracteres.' });
      return;
    }

    if (!ai) {
      res.json({
        data: localParseJustification(rawText),
        source: 'local_fallback',
        note: 'Clave de Gemini no configurada; se aplicó extracción estructurada local.',
      });
      return;
    }

    try {
      const todayIso = formatDateLocal(new Date());
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: `Fecha de referencia de hoy: ${todayIso}.\nTexto del colaborador: "${rawText}"`,
        system_instruction:
          `Eres un asistente de RR.HH. para la consultora tecnológica ${TENANT_NAME} en Perú. Extrae de forma precisa los campos estructurados en español para una solicitud de ajuste de asistencia. Usa formato dd/mm/yyyy para fecha y HH:mm (24h) para horaAjustada. Si el texto dice "ayer", resta 1 día a la fecha de referencia.`,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              fecha: { type: 'string', description: 'Fecha en formato dd/mm/yyyy' },
              horaAjustada: { type: 'string', description: 'Hora en formato HH:mm (24 horas)' },
              motivo: { type: 'string', description: 'Resumen claro y profesional del motivo' },
              categoria: {
                type: 'string',
                enum: [...VALID_CATEGORIES],
                description: 'Categoría de la justificación',
              },
            },
            required: ['fecha', 'horaAjustada', 'motivo', 'categoria'],
          },
        },
      });

      const outputText = interaction.output_text?.trim();
      if (!outputText) {
        throw new Error('Respuesta vacía del modelo');
      }
      const parsed = JSON.parse(outputText) as Partial<ParsedJustification>;
      res.json({
        data: normalizeJustification(parsed, rawText),
        source: 'gemini',
      });
    } catch (error) {
      console.error('Error Gemini parse-justification:', error instanceof Error ? error.message : String(error));
      res.json({
        data: localParseJustification(rawText),
        source: 'local_fallback',
        note: 'No se pudo contactar a Gemini temporalmente; se usó respaldo estructurado local.',
      });
    }
  });

  app.post('/api/ai/team-summary', async (req, res) => {
    const members = Array.isArray(req.body?.members) ? req.body.members.slice(0, 30) : [];
    const pendingAdjustments = Number(req.body?.pendingAdjustments || 0);
    const sanitized = members.map((m: Record<string, unknown>) => ({
      name: String(m?.name || '').slice(0, 80),
      weeklyHours: Number(m?.weeklyHours || 0),
      status: String(m?.status || '').slice(0, 30),
      clientName: String(m?.clientName || '').slice(0, 80),
      siteLabel: String(m?.siteLabel || '').slice(0, 80),
    }));

    if (!ai) {
      res.json({
        ...buildLocalTeamSummary({ members: sanitized, pendingAdjustments }),
        source: 'local_fallback',
        note: 'Resumen generado con motor analítico local.',
      });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: JSON.stringify({ members: sanitized, pendingAdjustments }),
        system_instruction:
          `Eres un asesor operativo para un Líder / PM de ${TENANT_NAME}. A partir del JSON del equipo, devuelve un resumen ejecutivo breve en español (máximo 2 oraciones, sin markdown) y 2 a 3 puntos accionables cortos enfocados en jornada >44h, modalidad y aprobaciones pendientes.`,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              highlights: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['summary', 'highlights'],
          },
        },
      });

      const outputText = interaction.output_text?.trim();
      if (!outputText) {
        throw new Error('Respuesta vacía del modelo');
      }
      const parsed = JSON.parse(outputText) as { summary?: string; highlights?: string[] };
      res.json({
        summary: String(parsed.summary || '').slice(0, 360),
        highlights: Array.isArray(parsed.highlights)
          ? parsed.highlights.slice(0, 4).map((h) => String(h).slice(0, 220))
          : [],
        source: 'gemini',
      });
    } catch (error) {
      console.error('Error Gemini team-summary:', error instanceof Error ? error.message : String(error));
      res.json({
        ...buildLocalTeamSummary({ members: sanitized, pendingAdjustments }),
        source: 'local_fallback',
        note: 'No se pudo contactar a Gemini; se usó análisis local.',
      });
    }
  });

  app.post('/api/ai/executive-summary', async (req, res) => {
    const clients = Array.isArray(req.body?.clients) ? req.body.clients.slice(0, 20) : [];
    const totalHours = Number(req.body?.totalHours || 0);
    const auditCount = Number(req.body?.auditCount || 0);
    const pendingAdjustments = Number(req.body?.pendingAdjustments || 0);
    const sanitizedClients = clients.map((c: Record<string, unknown>) => ({
      clientName: String(c?.clientName || '').slice(0, 80),
      hours: Number(c?.hours || 0),
      consultants: Number(c?.consultants || 0),
    }));

    if (!ai) {
      res.json({
        ...buildLocalExecutiveSummary({
          clients: sanitizedClients,
          totalHours,
          auditCount,
          pendingAdjustments,
        }),
        source: 'local_fallback',
        note: 'Resumen ejecutivo generado localmente.',
      });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: JSON.stringify({
          clients: sanitizedClients,
          totalHours,
          auditCount,
          pendingAdjustments,
        }),
        system_instruction:
          `Eres un director de RR.HH. y facturación en la consultora ${TENANT_NAME}. Redacta un mini resumen ejecutivo en español listo para facturación por cliente (máximo 2 oraciones, sin markdown) y 2 a 3 recomendaciones concisas considerando cumplimiento Ley N° 29733.`,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              recommendations: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['summary', 'recommendations'],
          },
        },
      });

      const outputText = interaction.output_text?.trim();
      if (!outputText) {
        throw new Error('Respuesta vacía del modelo');
      }
      const parsed = JSON.parse(outputText) as { summary?: string; recommendations?: string[] };
      res.json({
        summary: String(parsed.summary || '').slice(0, 380),
        recommendations: Array.isArray(parsed.recommendations)
          ? parsed.recommendations.slice(0, 4).map((r) => String(r).slice(0, 220))
          : [],
        source: 'gemini',
      });
    } catch (error) {
      console.error('Error Gemini executive-summary:', error instanceof Error ? error.message : String(error));
      res.json({
        ...buildLocalExecutiveSummary({
          clients: sanitizedClients,
          totalHours,
          auditCount,
          pendingAdjustments,
        }),
        source: 'local_fallback',
        note: 'No se pudo contactar a Gemini; se usó análisis ejecutivo local.',
      });
    }
  });

  app.post('/api/ai/draft-audit-reason', async (req, res) => {
    const rawTarget = typeof req.body?.targetLabel === 'string' ? req.body.targetLabel.trim().slice(0, 120) : '';
    const rawCategory = typeof req.body?.category === 'string' ? req.body.category.trim().slice(0, 40) : 'consultora';
    const rawChanges = Array.isArray(req.body?.changes) ? req.body.changes.slice(0, 15) : [];

    const sanitizeDiffValue = (field: string, value: string): string => {
      const clean = String(value || '').trim().slice(0, 140);
      if (/correo|email/i.test(field) && clean.includes('@') && !clean.includes('•')) {
        return maskEmail(clean);
      }
      if (/tel[eé]fono|celular|phone/i.test(field) && /\d{6,}/.test(clean)) {
        return maskPhone(clean);
      }
      return clean;
    };

    const changes = rawChanges
      .map((item: Record<string, unknown>) => {
        const field = String(item?.field || '').trim().slice(0, 60);
        const before = sanitizeDiffValue(field, String(item?.before ?? ''));
        const after = sanitizeDiffValue(field, String(item?.after ?? ''));
        return { field, before, after };
      })
      .filter((c: { field: string; before: string; after: string }) => c.field.length > 0 && c.before !== c.after);

    if (changes.length === 0) {
      res.status(400).json({ error: 'Realiza al menos un cambio antes de redactar el motivo con IA.' });
      return;
    }

    if (!ai) {
      res.status(503).json({
        error: 'El asistente IA no está disponible porque falta configurar GEMINI_API_KEY en el servidor.',
      });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: JSON.stringify({
          entidad: rawTarget || 'Consultora',
          categoria: rawCategory,
          cambios: changes,
        }),
        system_instruction:
          `Eres un asistente de auditoría y backoffice para la plataforma ${APP_NAME}. A partir de la lista de cambios (campo, valor anterior y valor nuevo), redacta UN solo texto breve, claro y profesional en español (máximo 180 caracteres, una sola oración, sin comillas ni viñetas) que sirva como "Motivo del cambio" para la bitácora maestra de auditoría. Menciona los cambios clave de forma natural y concreta.`,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reason: {
                type: 'string',
                description: 'Texto breve en español (máx. 180 caracteres) resumiendo el motivo del cambio para auditoría.',
              },
            },
            required: ['reason'],
          },
        },
      });

      const outputText = interaction.output_text?.trim();
      if (!outputText) {
        throw new Error('Respuesta vacía del modelo');
      }
      const parsed = JSON.parse(outputText) as { reason?: string };
      const reason = String(parsed.reason || '').replace(/^["'«]+|["'»]+$/g, '').trim().slice(0, 220);
      if (!reason) {
        throw new Error('No se recibió texto redactado');
      }
      res.json({ reason, source: 'gemini' });
    } catch (error) {
      console.error('Error Gemini draft-audit-reason:', error instanceof Error ? error.message : String(error));
      res.status(502).json({
        error: 'No se pudo generar el borrador con IA en este momento. Puedes escribir el motivo manualmente.',
      });
    }
  });

  // Unified AI Voice Dictation & Structured Parsing across 3 flows (daily_activities, leave_request, justification)
  app.post('/api/ai/voice-parse', express.json({ limit: '4mb' }), async (req, res) => {
    const rawKind = String(req.body?.kind || 'daily_activities').trim();
    const kind: 'daily_activities' | 'leave_request' | 'justification' =
      rawKind === 'leave_request'
        ? 'leave_request'
        : rawKind === 'justification'
          ? 'justification'
          : 'daily_activities';

    const audioBase64 =
      typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
    const rawMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim().toLowerCase() : 'audio/webm';
    const cleanMime = rawMime.split(';')[0].trim();
    const allowedMimes = new Set(['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/ogg']);
    const safeMime = allowedMimes.has(cleanMime) ? cleanMime : 'audio/webm';

    let transcript =
      typeof req.body?.transcriptText === 'string' ? req.body.transcriptText.trim().slice(0, 800) : '';

    const standardDailyHours = Math.max(
      4,
      Math.min(12, Number(req.body?.context?.standardDailyHours || 8))
    );
    const activityCatalog: string[] = Array.isArray(req.body?.context?.activityCatalog)
      ? req.body.context.activityCatalog
          .slice(0, 15)
          .map((item: unknown) => String(item || '').trim().slice(0, 40))
          .filter(Boolean)
      : ['Desarrollo', 'Reuniones', 'Análisis', 'QA / Pruebas', 'Soporte / Pase a producción', 'Documentación', 'Gestión'];

    if (!audioBase64 && transcript.length < 3) {
      res.status(400).json({ error: 'Graba un audio breve o escribe lo que deseas dictar.' });
      return;
    }

    let usedGemini = false;
    let note: string | undefined;

    // Step 1: Server-side transcription with gemini-3.5-transcribe (v1beta) if audio payload was sent
    if (audioBase64) {
      if (audioBase64.length > 3_500_000) {
        res.status(413).json({ error: 'El audio es demasiado extenso. Intenta un dictado de hasta 30 segundos.' });
        return;
      }
      if (audioAi) {
        try {
          const transcription = await audioAi.interactions.create({
            model: 'gemini-3.5-transcribe',
            input: [
              {
                type: 'audio',
                data: audioBase64,
                mime_type: safeMime,
              },
              {
                type: 'text',
                text: 'Transcribe fielmente en español (Perú) este dictado laboral. Devuelve únicamente el texto transcrito sin comentarios adicionales.',
              },
            ],
            store: false,
          });
          const transcribedText = transcription.output_text?.trim();
          if (transcribedText) {
            transcript = transcribedText.slice(0, 800);
            usedGemini = true;
          }
        } catch (err) {
          console.error('Gemini audio transcribe error:', err instanceof Error ? err.message : String(err));
          if (!transcript) {
            res.status(502).json({
              error: 'No se pudo transcribir el audio temporalmente. Puedes escribir tu mensaje o reintentar el dictado.',
            });
            return;
          }
        }
      } else if (!transcript) {
        res.status(503).json({
          error: 'La transcripción de audio en servidor requiere GEMINI_API_KEY. Escribe el texto para procesarlo al instante.',
        });
        return;
      }
    }

    const todayIso = toIsoYmd(new Date());
    const todayDisplay = formatDateLocal(new Date());

    // Step 2: Structured JSON extraction via Gemini (with deterministic Spanish local fallback)
    if (kind === 'justification') {
      if (ai) {
        try {
          const interaction = await ai.interactions.create({
            model: GEMINI_MODEL,
            input: `Fecha de referencia hoy: ${todayDisplay}.\nDictado del colaborador: "${transcript}"`,
            system_instruction: `Eres un asistente de RR.HH. en Perú para ${TENANT_NAME}. Extrae fecha (dd/mm/yyyy), horaAjustada (HH:mm 24h), motivo profesional y categoría.`,
            store: false,
            generation_config: { thinking_level: 'low' },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  fecha: { type: 'string' },
                  horaAjustada: { type: 'string' },
                  motivo: { type: 'string' },
                  categoria: { type: 'string', enum: [...VALID_CATEGORIES] },
                },
                required: ['fecha', 'horaAjustada', 'motivo', 'categoria'],
              },
            },
          });
          const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as Partial<ParsedJustification>;
          res.json({
            transcript,
            data: normalizeJustification(parsed, transcript),
            source: 'gemini',
          });
          return;
        } catch (err) {
          console.error('Gemini voice justification error:', err instanceof Error ? err.message : String(err));
          note = 'Se usó respaldo local para estructurar el dictado.';
        }
      }
      res.json({
        transcript,
        data: localParseJustification(transcript),
        source: usedGemini ? 'gemini' : 'local_fallback',
        note,
      });
      return;
    }

    if (kind === 'leave_request') {
      if (ai) {
        try {
          const interaction = await ai.interactions.create({
            model: GEMINI_MODEL,
            input: `Fecha de hoy: ${todayIso}.\nSolicitud dictada: "${transcript}"`,
            system_instruction:
              `Eres un asistente de RR.HH. para consultoras TI en Perú. Extrae de la solicitud de vacaciones o permiso: tipo ("Vacaciones", "Permiso", "Descanso Médico" o "Compensación"), startDate (YYYY-MM-DD), endDate (YYYY-MM-DD) y un motivo breve profesional en español.`,
            store: false,
            generation_config: { thinking_level: 'low' },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  type: { type: 'string', enum: [...VALID_LEAVE_TYPES] },
                  startDate: { type: 'string', description: 'YYYY-MM-DD' },
                  endDate: { type: 'string', description: 'YYYY-MM-DD' },
                  reason: { type: 'string' },
                },
                required: ['type', 'startDate', 'endDate', 'reason'],
              },
            },
          });
          const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as Partial<ParsedLeaveServer>;
          const fallback = localParseLeaveRequest(transcript);
          const safeType: LeaveTypeServer = VALID_LEAVE_TYPES.includes(parsed.type as LeaveTypeServer)
            ? (parsed.type as LeaveTypeServer)
            : fallback.type;
          const safeStart =
            typeof parsed.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.startDate)
              ? parsed.startDate
              : fallback.startDate;
          const safeEnd =
            typeof parsed.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.endDate) && parsed.endDate >= safeStart
              ? parsed.endDate
              : safeStart;
          res.json({
            transcript,
            data: {
              type: safeType,
              startDate: safeStart,
              endDate: safeEnd,
              reason:
                typeof parsed.reason === 'string' && parsed.reason.trim().length >= 3
                  ? parsed.reason.trim().slice(0, 260)
                  : fallback.reason,
            },
            source: 'gemini',
          });
          return;
        } catch (err) {
          console.error('Gemini voice leave_request error:', err instanceof Error ? err.message : String(err));
          note = 'Se usó respaldo local para interpretar las fechas del permiso.';
        }
      }
      res.json({
        transcript,
        data: localParseLeaveRequest(transcript),
        source: usedGemini ? 'gemini' : 'local_fallback',
        note,
      });
      return;
    }

    // kind === 'daily_activities'
    if (ai) {
      try {
        const interaction = await ai.interactions.create({
          model: GEMINI_MODEL,
          input: `Jornada estándar del colaborador: ${standardDailyHours} horas.\nCatálogo de actividades: ${activityCatalog.join(', ')}.\nDictado del colaborador al cerrar jornada: "${transcript}"`,
          system_instruction:
            `Eres un asistente de timesheet para consultoras TI en Perú. Convierte el dictado del colaborador en una lista limpia de actividades diarias redondeadas en múltiplos de 0.5 horas. Clasifica las horas dentro de la jornada estándar como "Regular" y cualquier excedente o soporte fuera de horario como "Horas Extras". Usa actividades del catálogo cuando encajen.`,
          store: false,
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                activities: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      activity: { type: 'string' },
                      hours: { type: 'number' },
                      recordType: { type: 'string', enum: ['Regular', 'Horas Extras', 'Feriado Laborado'] },
                      notes: { type: 'string' },
                    },
                    required: ['activity', 'hours', 'recordType', 'notes'],
                  },
                },
                summaryNote: { type: 'string' },
              },
              required: ['activities', 'summaryNote'],
            },
          },
        });
        const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
          activities?: Array<Partial<ParsedActivityServer>>;
          summaryNote?: string;
        };
        const cleaned: ParsedActivityServer[] = Array.isArray(parsed.activities)
          ? parsed.activities
              .slice(0, 8)
              .map((item) => ({
                activity: String(item.activity || activityCatalog[0] || 'Desarrollo').trim().slice(0, 50),
                hours: Math.max(0.5, Math.min(20, Math.round(Number(item.hours || 0) * 2) / 2)),
                recordType: (
                  item.recordType === 'Horas Extras' || item.recordType === 'Feriado Laborado'
                    ? item.recordType
                    : 'Regular'
                ) as ParsedActivityServer['recordType'],
                notes: String(item.notes || item.activity || '').trim().slice(0, 160),
              }))
              .filter((a) => a.hours > 0)
          : [];
        if (cleaned.length > 0) {
          const totalHours = Number(cleaned.reduce((s, a) => s + a.hours, 0).toFixed(2));
          res.json({
            transcript,
            data: {
              activities: cleaned,
              totalHours,
              summaryNote: String(parsed.summaryNote || transcript).slice(0, 220),
            },
            source: 'gemini',
          });
          return;
        }
      } catch (err) {
        console.error('Gemini voice daily_activities error:', err instanceof Error ? err.message : String(err));
        note = 'Se aplicó extracción local al dictado de actividades.';
      }
    }

    res.json({
      transcript,
      data: localParseDailyActivities(transcript, standardDailyHours, activityCatalog),
      source: usedGemini ? 'gemini' : 'local_fallback',
      note,
    });
  });

  const httpServer = http.createServer(app);

  if (!isProduction) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      plugins: hmrDisabled
        ? [
            {
              name: 'disable-vite-client-ws-when-hmr-off',
              enforce: 'post',
              transform(code: string, id: string) {
                if (id.includes('vite/dist/client/client.mjs') || id.endsWith('/@vite/client')) {
                  return code.replace(
                    'transport.connect(createHMRHandler(handleMessage));',
                    '/* HMR disabled: skip WebSocket connection */'
                  );
                }
                return null;
              },
            },
          ]
        : [],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`${APP_NAME} [${TENANT_NAME} · ${APP_ENV}] server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
