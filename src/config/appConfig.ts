export type AppEnv = 'development' | 'qa' | 'production';

function readEnv(key: string, fallback = ''): string {
  const val = (import.meta.env?.[key] as string | undefined)?.trim();
  return val && val.length > 0 ? val : fallback;
}

function readCsvEnv(key: string, fallback: string[]): string[] {
  const raw = readEnv(key);
  if (!raw) return fallback;
  const items = raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  return items.length > 0 ? items : fallback;
}

function readBoolEnv(key: string, fallback: boolean): boolean {
  const raw = readEnv(key).toLowerCase();
  if (raw === 'true' || raw === '1' || raw === 'yes') return true;
  if (raw === 'false' || raw === '0' || raw === 'no') return false;
  return fallback;
}

function normalizeEnv(raw: string): AppEnv {
  const lower = raw.toLowerCase();
  if (lower === 'production' || lower === 'prod') return 'production';
  if (lower === 'qa' || lower === 'certification' || lower === 'cert' || lower === 'staging') return 'qa';
  return 'development';
}

export function slugifyKey(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'default';
}

const appEnv = normalizeEnv(readEnv('VITE_APP_ENV', 'development'));
const rawAppName = readEnv('VITE_APP_NAME', 'Kaypi');
const appName = rawAppName.toLowerCase() === 'pulsecheck' ? 'Kaypi' : rawAppName;
const rawSaasBaseDomain = readEnv('VITE_SAAS_BASE_DOMAIN', 'kaypi.pe').toLowerCase();
const saasBaseDomain = rawSaasBaseDomain === 'pulsecheck.pe' ? 'kaypi.pe' : rawSaasBaseDomain;
const rawSubdomainSuffix = (import.meta.env?.VITE_SUBDOMAIN_SUFFIX as string | undefined)?.trim().toLowerCase();
const subdomainSuffix =
  rawSubdomainSuffix !== undefined ? rawSubdomainSuffix : appEnv === 'qa' ? '-qa' : '';
const tenantName = readEnv('VITE_TENANT_NAME', 'IDM Technology');
const tenantId = slugifyKey(readEnv('VITE_TENANT_ID', tenantName));
const tenantDomain = readEnv('VITE_TENANT_DOMAIN', 'idmtechnology.pe').toLowerCase();
const headquartersLabel = readEnv('VITE_TENANT_HEADQUARTERS', `Oficina ${tenantName}`);
const clients = readCsvEnv('VITE_TENANT_CLIENTS', ['Prima AFP', 'Pacífico Seguros']);
const enableMocks = readBoolEnv('VITE_ENABLE_MOCKS', appEnv !== 'production');

const adminEmails = readCsvEnv('VITE_ADMIN_EMAILS', [
  'loliverv11@gmail.com',
  'antoliveravasquez11@gmail.com',
]).map((e) => e.toLowerCase());

const rawPlatformOwnerEmail = readEnv('VITE_PLATFORM_OWNER_EMAIL', `owner@${saasBaseDomain}`).toLowerCase();
const platformOwnerEmail =
  rawPlatformOwnerEmail === 'owner@pulsecheck.pe' ? `owner@${saasBaseDomain}` : rawPlatformOwnerEmail;
const platformOwnerOtp = readEnv('VITE_PLATFORM_OWNER_OTP', '990125');
const masterAdminEmail = readEnv('VITE_MASTER_ADMIN_EMAIL', `gerente@${tenantDomain}`).toLowerCase();
const masterAdminOtp = readEnv('VITE_MASTER_ADMIN_OTP', '330927');
const hrDemoEmail = readEnv('VITE_HR_DEMO_EMAIL', 'loliverv11@gmail.com').toLowerCase();
const hrDemoOtp = readEnv('VITE_HR_DEMO_OTP', '110125');
const leaderDemoEmail = readEnv('VITE_LEADER_DEMO_EMAIL', `lider@${tenantDomain}`).toLowerCase();
const leaderDemoOtp = readEnv('VITE_LEADER_DEMO_OTP', '220426');
const leader2DemoEmail = readEnv('VITE_LEADER2_DEMO_EMAIL', `lider2@${tenantDomain}`).toLowerCase();
const leader2DemoOtp = readEnv('VITE_LEADER2_DEMO_OTP', '440826');

const clientSiteLabels = clients.map((client) => `En Cliente: ${client}`);
const defaultSiteOptions = ['Remoto', headquartersLabel, ...clientSiteLabels];

export const APP_CONFIG = {
  appEnv,
  appName,
  saasBaseDomain,
  subdomainSuffix,
  tenantId,
  tenantName,
  tenantDomain,
  headquartersLabel,
  clients,
  defaultClient: clients[0] || 'Cliente Principal',
  secondaryClient: clients[1] || clients[0] || 'Cliente Principal',
  clientSiteLabels,
  defaultSiteOptions,
  enableMocks,
  adminEmails,
  platformOwnerEmail,
  platformOwnerOtp,
  masterAdminEmail,
  masterAdminOtp,
  hrDemoEmail,
  hrDemoOtp,
  leaderDemoEmail,
  leaderDemoOtp,
  leader2DemoEmail,
  leader2DemoOtp,
  isDevelopment: appEnv === 'development',
  isQa: appEnv === 'qa',
  isProduction: appEnv === 'production',
  envLabel:
    appEnv === 'production'
      ? 'PROD'
      : appEnv === 'qa'
        ? 'QA'
        : 'DEV',
} as const;

export function tenantStorageKey(name: string): string {
  return `pulsecheck_${APP_CONFIG.tenantId}_${APP_CONFIG.appEnv}_${name}_v1`;
}

export function getFirebaseClientConfig<T extends Record<string, string>>(fallback: T): T & {
  firestoreDatabaseId?: string;
} {
  const apiKey = readEnv('VITE_FIREBASE_API_KEY');
  const projectId = readEnv('VITE_FIREBASE_PROJECT_ID');
  if (apiKey && projectId) {
    return {
      ...fallback,
      apiKey,
      authDomain: readEnv('VITE_FIREBASE_AUTH_DOMAIN', `${projectId}.firebaseapp.com`),
      projectId,
      storageBucket: readEnv('VITE_FIREBASE_STORAGE_BUCKET', `${projectId}.firebasestorage.app`),
      messagingSenderId: readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID', ''),
      appId: readEnv('VITE_FIREBASE_APP_ID', ''),
      firestoreDatabaseId: readEnv('VITE_FIREBASE_DATABASE_ID', ''),
    };
  }
  return fallback;
}
