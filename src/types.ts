import { APP_CONFIG } from './config/appConfig';

export type UserRole = 'colaborador' | 'lider' | 'admin' | 'backoffice';

export type SaasPlan = 'freemium' | 'starter' | 'growth' | 'enterprise' | 'corporativo';
export type TenantStatus = 'activo' | 'prueba' | 'suspendido';
export type BillingStatus = 'en_prueba' | 'al_dia' | 'por_vencer' | 'vencido' | 'suspendido';
export type BillingCycle = 'mensual' | 'anual';
export type PaymentMethod = 'transferencia' | 'yape_plin' | 'tarjeta' | 'otro';
export type PaymentStatus = 'pendiente_verificacion' | 'verificado' | 'rechazado';

export interface ConsultoraTenant {
  id: string;
  slug: string;
  name: string;
  ruc: string;
  domains: string[];
  clients: string[];
  headquarters: string;
  plan: SaasPlan;
  maxConsultants: number;
  maxClients: number;
  maxHrUsers: number;
  maxManagers: number;
  monthlyFeeUsd: number;
  status: TenantStatus;
  billingStatus: BillingStatus;
  trialStartedAtIso?: string;
  trialEndsAtIso?: string;
  nextBillingDateIso?: string;
  managerName: string;
  managerEmail: string;
  managerPhone: string;
  managerEmailEnc?: string;
  managerPhoneEnc?: string;
  managerEmailMasked?: string;
  managerPhoneMasked?: string;
  hrEmail: string;
  createdAtIso: string;
  updatedAt?: unknown;
}

export interface TenantPayment {
  id: string;
  tenantId: string;
  tenantName: string;
  plan: SaasPlan;
  billingCycle: BillingCycle;
  periodLabel: string;
  consultantCount?: number;
  amountUsd: number;
  exchangeRate: number;
  amountPen: number;
  method: PaymentMethod;
  operationNumber: string;
  paidAtIso: string;
  notes: string;
  receiptDataUrl?: string;
  receiptFileName?: string;
  receiptSizeKb?: number;
  status: PaymentStatus;
  verifiedBy?: string;
  verifiedAtIso?: string;
  createdAtIso: string;
}

export type InfraPreset = 'aistudio_free' | 'render_starter' | 'render_standard';

export interface CostSimulatorConfig {
  exchangeRate: number;
  infraPreset: InfraPreset;
  freemiumCount: number;
  starterCount: number;
  growthCount: number;
  enterpriseCount: number;
  corporativoCount: number;
  corporativoAvgConsultants: number;
  devTeamMonthlyUsd: number;
  qaSupportMonthlyUsd: number;
  domainToolsMonthlyUsd: number;
  taxReservePercent: number;
}

export type LeadStatus = 'nuevo' | 'contactado' | 'convertido';

export interface TenantLead {
  id: string;
  companyName: string;
  requestedSlug: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  consultantsCount: number;
  clientsCount: number;
  recommendedPlan: SaasPlan;
  notes: string;
  status: LeadStatus;
  createdAtIso: string;
}

export type MemberStatus = 'en_jornada' | 'finalizado' | 'pendiente';

export type ValidationMethod =
  | 'PASSKEY_IOS'
  | 'WINDOWS_HELLO'
  | 'IP_OFICINA'
  | 'OTP_WEB'
  | 'DEVICE_UNLOCK';

export type AuditStatus = 'verificado' | 'ajustado_aprobado' | 'en_revision' | 'observado';

export type AdjustmentStatus = 'pendiente' | 'aprobado' | 'observado';

export type JustificationCategory =
  | 'Soporte / Pase a producción'
  | 'Reunión cliente'
  | 'Contingencia técnica'
  | 'Omisión de marcado'
  | 'Otro';

export type AiEngineSource = 'gemini' | 'local_fallback';

export type SiteType = 'proveedor' | 'cliente';

export type IntegrityStatus = 'INTEGRO' | 'AJUSTE_AUDITADO' | 'OBSERVADO';

export interface TeamMember {
  id: string;
  ownerUid: string;
  anonymizedId: string;
  displayName: string;
  roleTitle: string;
  project: string;
  clientName: string;
  weeklyHours: number;
  status: MemberStatus;
  currentSiteLabel: string;
  lastCheckInDisplay: string;
  isPrimaryDemoUser: boolean;
  updatedAt?: unknown;
}

export interface AttendanceRecord {
  id: string;
  ownerUid: string;
  anonymizedId: string;
  memberId: string;
  memberName: string;
  clientName: string;
  dateLabel: string;
  checkInIso: string;
  checkInDisplay: string;
  checkOutIso: string;
  checkOutDisplay: string;
  durationSeconds: number;
  siteLabel: string;
  validationMethod: ValidationMethod;
  auditStatus: AuditStatus;
  adjustmentNote: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type RequesterGovernanceRole = 'colaborador' | 'lider' | 'rrhh' | 'master_admin';

export interface AdjustmentRequest {
  id: string;
  ownerUid: string;
  anonymizedId: string;
  memberName: string;
  attendanceId: string;
  rawText: string;
  fecha: string;
  horaAjustada: string;
  motivo: string;
  categoria: JustificationCategory;
  aiSource: AiEngineSource;
  status: AdjustmentStatus;
  reviewNote: string;
  reviewedByRole: string;
  requesterRole?: RequesterGovernanceRole;
  reviewedByName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SiteLocation {
  id: string;
  ownerUid: string;
  name: string;
  type: SiteType;
  city: string;
  radiusMeters: number;
  active: boolean;
  createdAt?: unknown;
}

export interface AuditLogEvent {
  id: string;
  ownerUid: string;
  timestampIso: string;
  anonymizedUserId: string;
  actorRole: 'COLABORADOR' | 'LIDER_PM' | 'ADMIN_RRHH';
  action: string;
  validationMethod: string;
  integrityStatus: IntegrityStatus;
  detail: string;
  createdAt?: unknown;
}

export interface ParsedJustificationData {
  fecha: string;
  horaAjustada: string;
  motivo: string;
  categoria: JustificationCategory;
}

export interface TeamSummaryResponse {
  summary: string;
  highlights: string[];
  source: AiEngineSource;
  note?: string;
}

export interface ExecutiveSummaryResponse {
  summary: string;
  recommendations: string[];
  source: AiEngineSource;
  note?: string;
}

export interface ToastMessage {
  id: string;
  kind: 'success' | 'info' | 'warning' | 'error';
  text: string;
}

export const JUSTIFICATION_CATEGORIES: JustificationCategory[] = [
  'Soporte / Pase a producción',
  'Reunión cliente',
  'Contingencia técnica',
  'Omisión de marcado',
  'Otro',
];

export const ADMIN_EMAILS: string[] = [...APP_CONFIG.adminEmails];

export const PLATFORM_OWNER_EMAIL: string = APP_CONFIG.platformOwnerEmail;
export const PLATFORM_OWNER_OTP: string = APP_CONFIG.platformOwnerOtp;

export const MASTER_ADMIN_EMAIL: string = APP_CONFIG.masterAdminEmail;
export const MASTER_ADMIN_OTP: string = APP_CONFIG.masterAdminOtp;

export const HR_ADMIN_EMAIL: string = APP_CONFIG.hrDemoEmail;
export const HR_DEMO_OTP: string = APP_CONFIG.hrDemoOtp;

export const LEADER_DEMO_EMAIL: string = APP_CONFIG.leaderDemoEmail;
export const LEADER_DEMO_OTP: string = APP_CONFIG.leaderDemoOtp;

export const LEADER2_DEMO_EMAIL: string = APP_CONFIG.leader2DemoEmail;
export const LEADER2_DEMO_OTP: string = APP_CONFIG.leader2DemoOtp;

export type OtpChannel = 'email' | 'sms';
export type PreferredVerification = 'otp' | 'device';
export type EmployeeStatus = 'pendiente_activacion' | 'activo' | 'inactivo';

export interface EmployeeRecord {
  id: string;
  ownerUid: string;
  tenantId?: string;
  anonymizedId: string;
  dni: string;
  fullName: string;
  email: string;
  phone: string;
  birthDate: string;
  dniEnc?: string;
  emailEnc?: string;
  phoneEnc?: string;
  birthDateEnc?: string;
  dniMasked?: string;
  emailMasked?: string;
  phoneMasked?: string;
  birthDateMasked?: string;
  dniHash?: string;
  emailHash?: string;
  phoneHash?: string;
  piiEncrypted?: boolean;
  roleTitle: string;
  project: string;
  clientName: string;
  defaultSite: string;
  contractType: string;
  startDate: string;
  onboarded: boolean;
  preferredVerification: PreferredVerification;
  status: EmployeeStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OtpSession {
  kind: 'platform_owner' | 'master_otp' | 'hr_otp' | 'leader_otp' | 'employee_otp';
  tenantId: string;
  email: string;
  displayName: string;
  employeeId?: string;
  anonymizedId: string;
  isPlatformOwner: boolean;
  isMasterAdmin: boolean;
  isAdmin: boolean;
  isLeader: boolean;
  needsOnboarding: boolean;
}

