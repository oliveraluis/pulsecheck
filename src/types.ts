import { APP_CONFIG } from './config/appConfig';

export type UserRole = 'colaborador' | 'lider' | 'admin' | 'backoffice';

export type SaasPlan = 'freemium' | 'starter' | 'growth' | 'enterprise' | 'corporativo';
export type TenantStatus = 'activo' | 'prueba' | 'suspendido';
export type BillingStatus = 'en_prueba' | 'al_dia' | 'por_vencer' | 'vencido' | 'suspendido';
export type BillingCycle = 'mensual' | 'anual';
export type PaymentMethod = 'transferencia' | 'yape_plin' | 'tarjeta' | 'otro';
export type PaymentStatus = 'pendiente_verificacion' | 'verificado' | 'rechazado';

export type TenantStaffRole = 'rrhh' | 'lider';

export interface TenantStaffAccount {
  id: string;
  role: TenantStaffRole;
  fullName: string;
  email: string;
  phone?: string;
  status: 'activo' | 'inactivo';
  createdBy: string;
  createdAtIso: string;
}

export type RecordType =
  | 'Regular'
  | 'Horas Extras'
  | 'Feriado'
  | 'Feriado Laborado'
  | 'Vacaciones'
  | 'Permiso'
  | 'Descanso Médico';

export interface DailyActivityEntry {
  activity: string;
  hours: number;
  recordType: RecordType;
  notes: string;
}

export interface HolidayItem {
  date: string; // YYYY-MM-DD
  name: string;
  scope: 'peru_oficial' | 'consultora';
}

export interface TenantReportColumnLabels {
  chapter: string;
  chapterLead: string;
  squad: string;
  recordType: string;
  duration: string;
  activity: string;
  notes: string;
}

export interface TenantReportConfig {
  roundingToleranceMinutes: number;
  overtimeStepHours: number;
  lunchBreakMinutes: number;
  columnLabels: TenantReportColumnLabels;
  activityCatalog: string[];
  customHolidays: HolidayItem[];
}

export type LeaveType = 'Vacaciones' | 'Permiso' | 'Descanso Médico' | 'Compensación';
export type LeaveStatus = 'pendiente' | 'aprobado' | 'observado';

export interface LeaveRequest {
  id: string;
  ownerUid: string;
  anonymizedId: string;
  memberId: string;
  memberName: string;
  chapter: string;
  chapterLead: string;
  squad: string;
  type: LeaveType;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  businessDaysCount: number;
  reason: string;
  voiceTranscript?: string;
  aiSource: AiEngineSource;
  status: LeaveStatus;
  reviewNote: string;
  reviewedByRole: string;
  reviewedByName?: string;
  requesterRole?: RequesterGovernanceRole;
  createdAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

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
  staffAccounts?: TenantStaffAccount[];
  reportConfig?: TenantReportConfig;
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
  chapter?: string;
  chapterLead?: string;
  squad?: string;
  standardDailyHours?: number;
  defaultActivities?: DailyActivityEntry[];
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
  roundedHours?: number;
  overtimeHours?: number;
  dailyActivities?: DailyActivityEntry[];
  voiceTranscript?: string;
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

export type VoiceParseKind = 'daily_activities' | 'leave_request' | 'justification';

export interface ParsedDailyActivitiesData {
  activities: DailyActivityEntry[];
  totalHours: number;
  summaryNote: string;
}

export interface ParsedLeaveRequestData {
  type: LeaveType;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  reason: string;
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
  chapter?: string;
  chapterLead?: string;
  squad?: string;
  standardDailyHours?: number;
  defaultActivities?: DailyActivityEntry[];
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
  emailEnc?: string;
  displayName: string;
  employeeId?: string;
  anonymizedId: string;
  isPlatformOwner: boolean;
  isMasterAdmin: boolean;
  isAdmin: boolean;
  isLeader: boolean;
  needsOnboarding: boolean;
}

export type AccessIndexRole = 'master' | 'rrhh' | 'lider_pm' | 'employee';

export interface AccessIndexEntry {
  ownerUid?: string;
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  role: AccessIndexRole;
  status: EmployeeStatus;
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
  updatedAt?: unknown;
}

export interface TenantDirectoryEntry {
  ownerUid?: string;
  tenantId: string;
  slug: string;
  name: string;
  headquarters: string;
  status: TenantStatus;
  domains: string[];
  updatedAt?: unknown;
}


