import { APP_CONFIG } from '../config/appConfig';
import { normalizeLegalProvider } from './legalContract';
import { SAAS_PLAN_ORDER, formatClientsQuota, type SaasPlanSpec } from './saasPlans';
import type {
  ArdRecord,
  ConsultoraTenant,
  IsoControlRecord,
  IsoStandardCode,
  LegalProviderProfile,
  PlatformAuditEvent,
  ReleaseTicketRecord,
  SaasPlan,
  TenantPayment,
} from '../types';

export type ArdAudience = 'todos' | 'rrhh' | 'operaciones' | 'arquitectura';

export const TOGAF_ADM_PHASES: string[] = [
  'Fase A: Visión',
  'Fase B: Negocio',
  'Fase C: Datos',
  'Fase C: Aplicaciones',
  'Fase D: Tecnología',
  'Fase E: Oportunidades',
  'Fase F: Plan de Migración',
  'Fase G: Gobierno',
  'Fase H: Gestión de Cambios',
];

export interface ArdCaseItem {
  id: string;
  code: string; // Formal ARD-XXX identifier
  audience: Exclude<ArdAudience, 'todos'>;
  togafPhase: string;
  isoStandards: IsoStandardCode[];
  providers: string[];
  title: string;
  scenario: string;
  solution: string;
  hrBenefit: string;
  technicalBacking: string;
}

export interface IsoDossierMeta {
  shortLabel: string;
  fullName: string;
  focus: string;
  scope: string;
  policyStatement: string;
  certificationPath: string;
  externalPrerequisites: string[];
}

export const ISO_STANDARD_META: Record<IsoStandardCode, IsoDossierMeta> = {
  ISO_27001: {
    shortLabel: 'ISO/IEC 27001',
    fullName: 'ISO/IEC 27001:2022 — Seguridad de la Información (SGSI)',
    focus: 'RBAC, 2FA/Passkey, cifrado AES-256-GCM, bitácoras inmutables y 3 ambientes fijos aislados.',
    scope:
      'Plataforma SaaS multi-tenant Kaypi (Frontend PWA, API Express, Firestore Rules, flujos 2FA/OTP y pipelines DEV/QA/PROD).',
    policyStatement:
      'Kaypi garantiza la confidencialidad, integridad y disponibilidad de la información laboral y comercial mediante aislamiento multi-tenant estricto, cifrado AES-256-GCM en reposo, segregación de funciones Maker-Checker y separación física/lógica entre DEV, QA y Producción.',
    certificationPath:
      'Alineación técnico-documental al 100% (SGSI, SoA, Matriz de Riesgos y 3 ambientes fijos). Para certificación formal con ente acreditado, cargar los secretos productivos en GitHub Environments y completar 90 días de evidencias operativas + auditoría interna.',
    externalPrerequisites: [
      'Cargar secretos independientes de Firebase DEV, QA y PROD en los 3 GitHub Environments.',
      'Ejecutar una revisión trimestral de accesos (Director de Plataforma y Soporte) con acta firmada.',
      'Contratar auditoría de certificación Etapa 1 y Etapa 2 con organismo acreditado (ej. SGS, Bureau Veritas, AENOR o ICONTEC).',
    ],
  },
  ISO_9001: {
    shortLabel: 'ISO 9001',
    fullName: 'ISO 9001:2015 — Sistema de Gestión de la Calidad (SGC)',
    focus: 'Catálogo ARD controlado, política Grandfathering, onboarding estandarizado, pases QA→PROD y CAPA.',
    scope:
      'Ciclo de vida completo del servicio SaaS Kaypi: alta comercial de consultoras, onboarding RR.HH., soporte operativo, gestión de incidencias y liberación de versiones.',
    policyStatement:
      'Kaypi se compromete a entregar un servicio de control de asistencia confiable y de adopción inmediata, garantizando previsibilidad contractual (Grandfathering), control formal de cambios QA→PROD y mejora continua basada en análisis de causa raíz (CAPA).',
    certificationPath:
      'Alineación técnico-documental al 100% (Política de Calidad, procedimiento de cambios, catálogo ARD-001..ARD-014 y procedimiento CAPA con plantillas [INC]). Para certificar, mantener 3 meses de actas mensuales de revisión por la dirección.',
    externalPrerequisites: [
      'Ejecutar revisión mensual de tickets [INC] cerrados y registrar acciones correctivas (CAPA).',
      'Aplicar encuesta semestral de satisfacción a Gerentes y RR.HH. de consultoras activas.',
      'Realizar auditoría interna del SGC y Revisión por la Dirección antes de auditoría externa.',
    ],
  },
  ISO_25010: {
    shortLabel: 'ISO/IEC 25010',
    fullName: 'ISO/IEC 25010 — Calidad del Producto de Software',
    focus: 'Suite CI automatizada verify:iso, lint estático de reglas, PWA offline, usabilidad 1 botón y TypeScript estricto.',
    scope:
      'Arquitectura y código fuente del producto Kaypi: seguridad verificable, confiabilidad PWA, usabilidad de baja carga cognitiva, mantenibilidad y eficiencia de verificación.',
    policyStatement:
      'Cada versión de Kaypi supera compuertas automatizadas obligatorias (TypeScript estricto, ESLint de firestore.rules, suite npm run verify:iso y compilación de producción sin mocks) antes de promocionarse a DEV, QA o Producción.',
    certificationPath:
      'Alineación técnico-documental al 100% con evidencia verificable automáticamente en cada commit, PR y tag semántico mediante npm run verify:iso.',
    externalPrerequisites: [
      'Mantener el paso npm run verify:iso obligatorio (Branch Protection Rules) en develop y main.',
      'Registrar métricas mensuales de disponibilidad (/api/health) desde monitor externo (UptimeRobot o BetterStack).',
    ],
  },
  ISO_27701: {
    shortLabel: 'ISO/IEC 27701',
    fullName: 'ISO/IEC 27701 — Gestión de Privacidad (Ley N° 29733 Perú)',
    focus: 'Cero GPS, rol Encargado del Tratamiento (NDA OTP), enmascaramiento por defecto y portabilidad en 1 clic.',
    scope:
      'Tratamiento de datos personales de colaboradores y representantes legales en calidad de Encargado del Tratamiento por cuenta de cada consultora cliente.',
    policyStatement:
      'Kaypi aplica Privacidad por Diseño y por Defecto: minimiza datos eliminando rastreo GPS, cifra todo campo PII con AES-256-GCM, formaliza el rol de Encargado del Tratamiento con NDA firmado por OTP y garantiza la portabilidad y devolución de datos dentro de 30 días.',
    certificationPath:
      'Alineación técnico-software al 80% (4 de 5 controles cumplidos incluyendo exportación de portabilidad en 1 clic). El único control pendiente (PE-29733) es el trámite legal externo ante la ANPDP / MINJUSDH en Perú.',
    externalPrerequisites: [
      'Inscribir el Banco de Datos Personales y flujo transfronterizo ante la ANPDP (MINJUSDH Perú) usando el RUC 10773805992.',
      'Mantener actualizado el registro de consultoras que firmaron el Contrato SaaS + NDA.',
    ],
  },
};

export const ISO_STANDARD_ORDER: IsoStandardCode[] = [
  'ISO_27001',
  'ISO_9001',
  'ISO_25010',
  'ISO_27701',
];

export const EXTERNAL_PROVIDERS_LIST: string[] = [
  'Firebase (Firestore Rules & Auth)',
  'Render (Web Service & Env Vars)',
  'Resend (Correo OTP)',
  'Cloudflare (DNS & Worker)',
  'GitHub (Secrets & Environments)',
];

export const ARD_CATALOG: ArdCaseItem[] = [
  {
    id: 'multi_consultora_dni',
    code: 'ARD-001',
    audience: 'operaciones',
    togafPhase: 'Fase B: Negocio',
    isoStandards: ['ISO_27001', 'ISO_27701'],
    providers: ['Firebase (Firestore Rules & Auth)', 'Cloudflare (DNS & Worker)'],
    title: 'Colaborador con mismo DNI o teléfono en N consultoras',
    scenario:
      'Un consultor presta servicios a dos o más consultoras distintas que usan Kaypi, compartiendo su DNI o número celular personal.',
    solution:
      'Kaypi verifica primero su identidad con OTP o Passkey y luego muestra un selector limpio de consultora para elegir el espacio de trabajo antes de marcar jornada.',
    hrBenefit:
      'Cero bloqueos de ingreso ni registros cruzados entre empresas. Cada consultora mantiene su información 100 % aislada.',
    technicalBacking:
      'Índice ciego HMAC-SHA256 en /accessIndex con arreglo memberships[] por tenantId y aislamiento estricto por consultora en firestore.rules.',
  },
  {
    id: 'multi_dominio_correos',
    code: 'ARD-002',
    audience: 'operaciones',
    togafPhase: 'Fase B: Negocio',
    isoStandards: ['ISO_9001', 'ISO_25010'],
    providers: ['Firebase (Firestore Rules & Auth)', 'Resend (Correo OTP)'],
    title: 'Múltiples dominios de correo por consultora (.pe, .com.pe, cliente)',
    scenario:
      'Una consultora opera con idmtechnology.pe y también idmtechnology.com.pe, o asigna correos del cliente final a sus consultores.',
    solution:
      'Cada consultora admite múltiples dominios oficiales configurables en Backoffice y en el Onboarding de RR.HH. Si RR.HH. registra un correo externo, Kaypi muestra un aviso suave pero NO bloquea el alta.',
    hrBenefit:
      'Elimina tickets de soporte por dominios alternos; RR.HH. registra personal en segundos sin esperar cambios de TI.',
    technicalBacking:
      'Emparejamiento exacto de hash de correo en /accessIndex + normalizador multi-dominio domainMatchesConsultora() y validación no bloqueante checkEmailDomainAdvisory().',
  },
  {
    id: 'sin_gps_privacidad',
    code: 'ARD-003',
    audience: 'rrhh',
    togafPhase: 'Fase C: Aplicaciones',
    isoStandards: ['ISO_27701', 'ISO_27001'],
    providers: ['Render (Web Service & Env Vars)', 'Resend (Correo OTP)'],
    title: 'Control de asistencia sin GPS ni vigilancia invasiva',
    scenario:
      'Los consultores rechazan apps que rastrean su ubicación GPS en segundo plano, especialmente en esquemas remotos o híbridos.',
    solution:
      'Kaypi reemplaza el GPS por verificación de identidad en el dispositivo (Passkey / Face ID / Windows Hello o código OTP) + declaración simple de modalidad (Remoto, Oficina Cliente, Oficina Proveedor).',
    hrBenefit:
      'Adopción superior al 95 % desde la primera semana y total cumplimiento de privacidad laboral (Ley N° 29733).',
    technicalBacking:
      'WebAuthn / Passkeys locales + desafío OTP HMAC en servidor y registro inmutable del método de validación por jornada.',
  },
  {
    id: 'onboarding_simple_roles',
    code: 'ARD-004',
    audience: 'rrhh',
    togafPhase: 'Fase B: Negocio',
    isoStandards: ['ISO_9001', 'ISO_25010'],
    providers: ['Firebase (Firestore Rules & Auth)'],
    title: 'Onboarding guiado en 4 pasos para Colaboradores y para RR.HH.',
    scenario:
      'Los nuevos colaboradores y equipos de RR.HH. suelen abandonar plataformas densas con demasiadas configuraciones iniciales.',
    solution:
      'Tanto colaboradores como RR.HH. reciben un recorrido guiado de 4 pasos minimalistas: bienvenida, datos de empresa/dominios, clientes/sedes y primer alta lista.',
    hrBenefit:
      'Una consultora queda operando el mismo día sin capacitaciones largas ni manuales extensos.',
    technicalBacking:
      'Estado persistido por usuario y consultora (onboarded / hrOnboarded) con carga masiva Excel/CSV o alta individual inmediata.',
  },
  {
    id: 'jornada_un_boton',
    code: 'ARD-005',
    audience: 'rrhh',
    togafPhase: 'Fase C: Aplicaciones',
    isoStandards: ['ISO_25010'],
    providers: ['Render (Web Service & Env Vars)'],
    title: 'Marcado diario con baja carga cognitiva (reloj + modalidad + 1 botón)',
    scenario:
      'Las pantallas sobrecargadas de métricas distraen al colaborador y generan olvidos de entrada o salida.',
    solution:
      'La vista de colaborador prioriza tres elementos: reloj en vivo, selector de modalidad y un botón principal único (Iniciar / Finalizar jornada).',
    hrBenefit:
      'El consultor marca en menos de 5 segundos al día y reduce drásticamente las regularizaciones a fin de mes.',
    technicalBacking:
      'PWA instalable con soporte offline + cierre guiado de actividades diarias y redondeo automático configurable.',
  },
  {
    id: 'gobernanza_aprobaciones',
    code: 'ARD-006',
    audience: 'operaciones',
    togafPhase: 'Fase B: Negocio',
    isoStandards: ['ISO_27001', 'ISO_9001'],
    providers: ['Firebase (Firestore Rules & Auth)'],
    title: 'Regularizaciones, vacaciones y regla de cero auto-aprobación',
    scenario:
      'Cuando un consultor olvida marcar o solicita vacaciones/permisos, se requiere trazabilidad clara y evitar conflictos de interés si un líder pide su propio ajuste.',
    solution:
      'Todo ajuste o permiso pasa por flujo de aprobación: Líder aprueba a su equipo, RR.HH. aprueba a Líderes y nadie puede auto-aprobar sus propias solicitudes.',
    hrBenefit:
      'Auditoría laboral limpia para clientes finales y respaldo inmediato ante inspecciones o cierres de facturación.',
    technicalBacking:
      'Validación de rol solicitante (requesterRole) + registro de revisor y nota de decisión en colección inmutable /auditLogs.',
  },
  {
    id: 'planes_grandfathering',
    code: 'ARD-007',
    audience: 'operaciones',
    togafPhase: 'Fase A: Visión',
    isoStandards: ['ISO_9001'],
    providers: ['Firebase (Firestore Rules & Auth)'],
    title: 'Cambios de planes comerciales con trazabilidad y política grandfathering',
    scenario:
      'El Director de Plataforma necesita ajustar tarifas o límites por estrategia comercial sin afectar contratos ya firmados.',
    solution:
      'Los planes se editan desde el Backoffice con motivo obligatorio en bitácora y confirmación OTP/Passkey. Los nuevos precios aplican solo a nuevas consultoras y renovaciones.',
    hrBenefit:
      'Previsibilidad presupuestal garantizada para las consultoras actuales y gobierno comercial transparente.',
    technicalBacking:
      'Overrides en /platformConfig/global + eventos inmutables en /platformAuditLogs con diff Antes → Después.',
  },
  {
    id: 'pagos_calendario',
    code: 'ARD-008',
    audience: 'rrhh',
    togafPhase: 'Fase B: Negocio',
    isoStandards: ['ISO_9001', 'ISO_27001'],
    providers: ['Firebase (Firestore Rules & Auth)'],
    title: 'Control de pagos, comprobantes y vigencias con calendario exacto',
    scenario:
      'Cobros por transferencia, Yape/Plin o tarjeta necesitan fecha exacta de inicio y fin de cobertura, tipo de cambio y constancia verificable.',
    solution:
      'El módulo de pagos calcula automáticamente el período cubierto con selectores de fecha (DD/MM/AAAA – DD/MM/AAAA), adjunta comprobante y actualiza la vigencia al verificar.',
    hrBenefit:
      'Transparencia total en renovaciones mensuales o anuales y control inmediato de estados (Al día, Por vencer, Prueba).',
    technicalBacking:
      'Almacenamiento estructurado de periodStartIso / periodEndIso, monto USD/PEN con IGV incluido y verificación auditada.',
  },
  {
    id: 'seguridad_pii_ley29733',
    code: 'ARD-009',
    audience: 'arquitectura',
    togafPhase: 'Fase C: Datos',
    isoStandards: ['ISO_27001', 'ISO_27701'],
    providers: ['Firebase (Firestore Rules & Auth)', 'Render (Web Service & Env Vars)'],
    title: 'Cifrado PII AES-256-GCM y cumplimiento Ley N° 29733 (Perú)',
    scenario:
      'Datos personales sensibles (DNI, correo, teléfono, fecha de nacimiento) no deben exponerse en texto plano en la base de datos ni en pantallas administrativas.',
    solution:
      'Los campos sensibles se cifran con AES-256-GCM antes de persistir, se muestran enmascarados por defecto y las búsquedas usan índices ciegos HMAC-SHA256.',
    hrBenefit:
      'Tranquilidad legal para el área de Seguridad de la Información y RR.HH. de clientes corporativos (banca, seguros, telecom).',
    technicalBacking:
      'piiCrypto.ts (AES-256-GCM + SHA-256 blind index) + reglas estrictas en firestore.rules que bloquean texto plano.',
  },
  {
    id: 'backoffice_sin_firebase',
    code: 'ARD-010',
    audience: 'arquitectura',
    togafPhase: 'Fase C: Aplicaciones',
    isoStandards: ['ISO_9001', 'ISO_25010'],
    providers: ['Firebase (Firestore Rules & Auth)'],
    title: 'Autonomía total del Director de Plataforma sin entrar a Firebase',
    scenario:
      'Ajustar tipo de cambio, IGV, dominios de consultoras, planes, datos legales o equipo de soporte no debería requerir tocar la consola de base de datos.',
    solution:
      'Todo se administra desde el Backoffice de Kaypi: ficha editable de consultoras, catálogo de planes, pagos, equipo de soporte, parámetros globales, llaves 2FA y bitácora maestra.',
    hrBenefit:
      'Respuesta comercial y operativa en minutos frente a cualquier requerimiento de una consultora cliente.',
    technicalBacking:
      'Colecciones dedicadas /platformConfig/global, /platformStaff y /platformAuditLogs (inmutable: update/delete denegados).',
  },
  {
    id: 'soporte_maker_checker',
    code: 'ARD-011',
    audience: 'operaciones',
    togafPhase: 'Fase G: Gobierno',
    isoStandards: ['ISO_27001', 'ISO_9001'],
    providers: ['Firebase (Firestore Rules & Auth)', 'Resend (Correo OTP)'],
    title: 'Equipo de Soporte interno y segregación Maker-Checker en pagos',
    scenario:
      'El Director de Plataforma necesita delegar la revisión operativa de comprobantes a personal de soporte sin ceder el dictamen final ni la edición de cartera.',
    solution:
      'El rol platform_support opera en solo lectura sobre cartera/planes y marca comprobantes como "Revisado por Soporte" (previa confirmación OTP/Passkey); solo el Director de Plataforma emite el dictamen final (Aprobar / Rechazar).',
    hrBenefit:
      'Escalamiento operativo sin perder control financiero ni trazabilidad de quién revisó y quién aprobó cada pago.',
    technicalBacking:
      'Colección /platformStaff + estados de pago pendiente_verificacion → revisado_soporte → verificado/rechazado + CriticalActionAuthModal.',
  },
  {
    id: 'contrato_saas_nda_otp',
    code: 'ARD-012',
    audience: 'rrhh',
    togafPhase: 'Fase A: Visión',
    isoStandards: ['ISO_27701', 'ISO_9001'],
    providers: ['Firebase (Firestore Rules & Auth)', 'Resend (Correo OTP)'],
    title: 'Contrato de Prestación SaaS + Confidencialidad (NDA) con firma OTP',
    scenario:
      'Al trabajar con consultoras reales y datos de colaboradores destacados en clientes corporativos, es indispensable formalizar confidencialidad, SLA y Ley N° 29733.',
    solution:
      'Cada nueva consultora genera automáticamente un contrato SaaS + NDA parametrizado con los datos legales del titular Kaypi y solicita firma electrónica con código OTP al Gerente en su primer ingreso.',
    hrBenefit:
      'Respaldo jurídico inmediato desde el día 1 con huella digital SHA-256 descargable en HTML/PDF para el área legal del cliente.',
    technicalBacking:
      'legalContract.ts (cálculo SHA-256 del documento + snapshot del proveedor legal) + bloqueo de firma en primer ingreso de Gerente + portabilidad 1 clic.',
  },
  {
    id: 'promocion_qa_prod_cicd',
    code: 'ARD-013',
    audience: 'arquitectura',
    togafPhase: 'Fase D: Tecnología',
    isoStandards: ['ISO_27001', 'ISO_9001', 'ISO_25010'],
    providers: [
      'GitHub (Secrets & Environments)',
      'Firebase (Firestore Rules & Auth)',
      'Render (Web Service & Env Vars)',
      'Cloudflare (DNS & Worker)',
    ],
    title: '3 Ambientes Fijos (DEV develop, QA main manual, PROD v*.*.*) y deploy Firebase automático',
    scenario:
      'Sin ambientes fijos y aislados ni automatización, cambios en firestore.rules, variables de entorno o proveedores podrían olvidarse al pasar de QA a Producción.',
    solution:
      'Kaypi elimina previews efímeros y opera con 3 ambientes fijos: develop despliega DEV automáticamente, main despliega QA manualmente y cada tag v*.*.* abre GitHub Issue trazable, exige aprobación en production y despliega firestore.rules + Render Prod.',
    hrBenefit:
      'Cero caídas por olvidos de despliegue y evidencia auditable de cada cambio liberado a Producción.',
    technicalBacking:
      'scripts/analyze-release-impact.mjs + scripts/verify-iso-suite.mjs + deploy-dev.yml + deploy-qa-release.yml + deploy-prod-tag.yml + firebase.json.',
  },
  {
    id: 'gobierno_iso_togaf_notebooklm',
    code: 'ARD-014',
    audience: 'arquitectura',
    togafPhase: 'Fase H: Gestión de Cambios',
    isoStandards: ['ISO_27001', 'ISO_27701', 'ISO_9001', 'ISO_25010'],
    providers: ['Firebase (Firestore Rules & Auth)', 'GitHub (Secrets & Environments)'],
    title: 'Gobierno Multi-ISO Aislado (27001/9001/25010/27701) y base TOGAF para NotebookLM',
    scenario:
      'Certificar y homologar Kaypi frente a clientes corporativos exige dossiers independientes por cada norma ISO y una línea base arquitectónica TOGAF.',
    solution:
      'El Backoffice mantiene 4 vistas y dossiers ISO 100% aislados (con políticas, SoA, CAPA y evidencia verify:iso) persistidos en Firestore, además del paquete consolidado TOGAF ADM para Google NotebookLM.',
    hrBenefit:
      'Acelera homologaciones corporativas entregando exactamente el dossier de la norma solicitada por cada auditor o cliente.',
    technicalBacking:
      'Colecciones /isoControls y /releaseTickets (solo Director de Plataforma) + exportadores aislados por ISO + paquete TOGAF ADM.',
  },
];

export const DEFAULT_ARD_RECORDS: ArdRecord[] = ARD_CATALOG.map((item) => ({
  ...item,
  status: 'activo',
  isCustom: false,
  updatedBy: 'Sistema Kaypi',
  updatedAtIso: '2026-01-01T00:00:00.000Z',
}));

function parseArdCodeNumber(code: string): number {
  const match = /^ARD-(\d+)$/i.exec(code.trim());
  return match ? Number.parseInt(match[1], 10) : 99999;
}

export function mergeArdItemsWithDefaults(saved: ArdRecord[]): ArdRecord[] {
  const savedById = new Map<string, ArdRecord>();
  for (const item of saved) {
    savedById.set(item.id, item);
  }
  const merged: ArdRecord[] = DEFAULT_ARD_RECORDS.map((def) => {
    const override = savedById.get(def.id);
    if (!override) return def;
    return {
      ...def,
      ...override,
      code: def.code,
      status: override.status === 'archivado' ? 'archivado' : 'activo',
      isoStandards:
        Array.isArray(override.isoStandards) && override.isoStandards.length > 0
          ? override.isoStandards
          : def.isoStandards,
      providers:
        Array.isArray(override.providers) && override.providers.length > 0
          ? override.providers
          : def.providers,
    };
  });
  for (const item of saved) {
    if (!DEFAULT_ARD_RECORDS.some((d) => d.id === item.id)) {
      merged.push({
        ...item,
        status: item.status === 'archivado' ? 'archivado' : 'activo',
      });
    }
  }
  return merged.sort((a, b) => {
    const diff = parseArdCodeNumber(a.code) - parseArdCodeNumber(b.code);
    if (diff !== 0) return diff;
    return a.code.localeCompare(b.code);
  });
}

export function getNextArdCode(items: ArdRecord[]): string {
  let maxNum = ARD_CATALOG.length;
  for (const item of items) {
    const num = parseArdCodeNumber(item.code);
    if (Number.isFinite(num) && num < 99999 && num > maxNum) {
      maxNum = num;
    }
  }
  const next = maxNum + 1;
  return `ARD-${String(next).padStart(3, '0')}`;
}

export function buildArdGithubIssueMarkdown(item: ArdRecord): string {
  const isoList =
    item.isoStandards.length > 0
      ? item.isoStandards.map((s) => ISO_STANDARD_META[s].shortLabel).join(', ')
      : 'ISO 9001';
  const providersList =
    item.providers.length > 0
      ? item.providers.map((p) => `- [ ] **${p}** — Verificar cambios / reglas / configuración`).join('\n')
      : '- [ ] **Render (Web Service & Env Vars)** — Verificar despliegue saludable';

  return [
    `# [ARD] ${item.code} — ${item.title}`,
    '',
    `> **Requerimiento de Arquitectura (${APP_CONFIG.appName})** · Registrado por \`${item.updatedBy || 'Director de Plataforma'}\` · ${(item.updatedAtIso || new Date().toISOString()).slice(0, 10)}`,
    '',
    '## 1. Clasificación TOGAF e ISO',
    `- **Código ARD:** \`${item.code}\``,
    `- **Estado en catálogo:** \`${item.status}\``,
    `- **Audiencia principal:** \`${item.audience}\``,
    `- **Fase TOGAF ADM:** ${item.togafPhase}`,
    `- **Normas ISO vinculadas:** ${isoList}`,
    '',
    '## 2. Escenario Real (Problema / Necesidad)',
    item.scenario,
    '',
    '## 3. Cómo lo Resuelve Kaypi',
    item.solution,
    '',
    '## 4. Beneficio para RR.HH. / Negocio',
    item.hrBenefit,
    '',
    '## 5. Respaldo Técnico y de Arquitectura',
    item.technicalBacking,
    '',
    '## 6. Proveedores Externos Impactados',
    providersList,
    '',
    '## 7. Checklist de Promoción (DEV → QA → PROD)',
    `- [ ] Implementado y validado en \`develop\` (DEV) referenciando \`${item.code}\` en el commit/PR`,
    '- [ ] `npm run lint`, `npx eslint firestore.rules` y `npm run verify:iso` aprobados en CI',
    '- [ ] Validado manualmente en QA (`main`) antes de etiquetar `v*.*.*` hacia Producción',
    '',
  ].join('\n');
}

export const DEFAULT_ISO_CONTROLS: IsoControlRecord[] = [
  // ISO/IEC 27001:2022 — 100% Técnico-Documental (5/5)
  {
    id: 'iso27001_a5_15',
    standard: 'ISO_27001',
    code: 'A.5.15',
    domain: 'Control de acceso y RBAC',
    title: 'Segregación de funciones (Director de Plataforma, Soporte Maker-Checker, Gerente, RR.HH., Líder y Colaborador)',
    status: 'cumple',
    evidenceNote: 'Implementado en firestore.rules, CriticalActionAuthModal y flujo de 2 niveles en pagos (revisado_soporte → verificado).',
    ardIds: ['ARD-006', 'ARD-011'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'iso27001_a8_5',
    standard: 'ISO_27001',
    code: 'A.8.5',
    domain: 'Autenticación segura',
    title: 'Autenticación multifactor (Llave Maestra 256-bit + OTP correo + Passkey WebAuthn)',
    status: 'cumple',
    evidenceNote: 'Validación server-side en /api/auth/owner/* y /api/otp/* con HMAC, scrypt y expiración corta.',
    ardIds: ['ARD-003', 'ARD-011'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'iso27001_a8_24',
    standard: 'ISO_27001',
    code: 'A.8.24',
    domain: 'Uso de criptografía',
    title: 'Cifrado AES-256-GCM en reposo para PII e índices ciegos HMAC-SHA256 sin texto plano',
    status: 'cumple',
    evidenceNote: 'Reglas de Firestore rechazan campos PII sin prefijo enc:v1: y npm run verify:iso audita 0 secretos en src/.',
    ardIds: ['ARD-009'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'iso27001_a8_15',
    standard: 'ISO_27001',
    code: 'A.8.15',
    domain: 'Registros de auditoría',
    title: 'Bitácoras estrictamente inmutables (append-only) para operación y Backoffice',
    status: 'cumple',
    evidenceNote: 'Colecciones /auditLogs y /platformAuditLogs prohíben update y delete en firestore.rules (verificado en CI).',
    ardIds: ['ARD-007', 'ARD-010'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'iso27001_a8_31',
    standard: 'ISO_27001',
    code: 'A.8.31',
    domain: 'Separación de entornos',
    title: '3 Ambientes Fijos aislados (DEV develop auto, QA main manual, PROD v*.*.*) sin previews efímeros + SGSI/SoA',
    status: 'cumple',
    evidenceNote: 'Pipelines deploy-dev.yml, deploy-qa-release.yml y deploy-prod-tag.yml + render.yaml sin previews + Guía 3 Ambientes listos para pegar secretos Firebase.',
    ardIds: ['ARD-013'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },

  // ISO 9001:2015 — 100% Técnico-Documental (5/5)
  {
    id: 'iso9001_8_2_3',
    standard: 'ISO_9001',
    code: '8.2.3',
    domain: 'Requisitos comerciales',
    title: 'Política Grandfathering en cambios de planes y límites con motivo obligatorio en bitácora',
    status: 'cumple',
    evidenceNote: 'BackofficePlansTab respeta consultoras vigentes y exige motivo auditado + confirmación OTP/Passkey.',
    ardIds: ['ARD-007'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'iso9001_8_5_6',
    standard: 'ISO_9001',
    code: '8.5.6',
    domain: 'Control de cambios',
    title: 'Promoción controlada DEV → QA manual → PROD con detección automática de proveedores y GitHub Issue',
    status: 'cumple',
    evidenceNote: 'Pipeline deploy-prod-tag.yml + analyze-release-impact.mjs + panel de Pases en Backoffice.',
    ardIds: ['ARD-013'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'iso9001_7_5_2',
    standard: 'ISO_9001',
    code: '7.5.2',
    domain: 'Información documentada',
    title: 'Catálogo ARD controlado con identificadores únicos ARD-001 a ARD-014 trazables a GitHub',
    status: 'cumple',
    evidenceNote: 'Plantillas de PR/Issues exigen código ARD-XXX, Política de Calidad publicada y verificada por verify:iso.',
    ardIds: ['ARD-014'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'iso9001_8_5_1',
    standard: 'ISO_9001',
    code: '8.5.1',
    domain: 'Estandarización del servicio',
    title: 'Onboarding estandarizado en 4 pasos para RR.HH., Gerentes y Colaboradores',
    status: 'cumple',
    evidenceNote: 'HrOnboardingModal y OnboardingModal reducen la puesta en marcha de nuevas consultoras al mismo día.',
    ardIds: ['ARD-004'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'iso9001_10_2',
    standard: 'ISO_9001',
    code: '10.2',
    domain: 'No conformidades y CAPA',
    title: 'Procedimiento formal de incidencias [INC], análisis de causa raíz y acciones correctivas (CAPA)',
    status: 'cumple',
    evidenceNote: 'Plantilla GitHub [INC] + procedimiento CAPA documentado en Dossier ISO 9001 aislado y bitácora /platformAuditLogs.',
    ardIds: ['ARD-013', 'ARD-014'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },

  // ISO/IEC 25010 — 100% Técnico-Documental (5/5)
  {
    id: 'iso25010_sec_01',
    standard: 'ISO_25010',
    code: 'SEC-01',
    domain: 'Seguridad verificable',
    title: 'Validación estática obligatoria de firestore.rules con @firebase/eslint-plugin-security-rules en CI',
    status: 'cumple',
    evidenceNote: 'Ejecutado en PR, deploy-dev.yml, deploy-qa-release.yml, deploy-prod-tag.yml y npm run verify:iso (0 errores).',
    ardIds: ['ARD-009', 'ARD-013'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'iso25010_usa_01',
    standard: 'ISO_25010',
    code: 'USA-01',
    domain: 'Usabilidad y accesibilidad',
    title: 'Interfaz de baja carga cognitiva (marcado 1 botón, tolerancia multi-dominio, modo claro/oscuro)',
    status: 'cumple',
    evidenceNote: 'Diseño mobile-first para colaboradores y desktop-first para RR.HH. / Backoffice con contraste WCAG AA.',
    ardIds: ['ARD-002', 'ARD-005'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'iso25010_rel_01',
    standard: 'ISO_25010',
    code: 'REL-01',
    domain: 'Confiabilidad y resiliencia',
    title: 'Aplicación Web Progresiva (PWA) instalable con detección offline y verificación /api/health',
    status: 'cumple',
    evidenceNote: 'vite-plugin-pwa + OfflineIndicator + healthchecks automáticos post-deploy en DEV, QA y PROD.',
    ardIds: ['ARD-005'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'iso25010_mnt_01',
    standard: 'ISO_25010',
    code: 'MNT-01',
    domain: 'Mantenibilidad',
    title: 'Tipado estricto TypeScript (tsc --noEmit) y esquema firebase-blueprint.json verificado en cada PR',
    status: 'cumple',
    evidenceNote: 'Compilación Vite + TypeScript estricto + validación de esquema JSON obligatorios en todos los workflows.',
    ardIds: ['ARD-013', 'ARD-014'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'iso25010_per_01',
    standard: 'ISO_25010',
    code: 'PER-01',
    domain: 'Verificación automatizada CI',
    title: 'Suite automatizada npm run verify:iso (reglas, esquema, secretos, ARD, 3 ambientes y SHA-256)',
    status: 'cumple',
    evidenceNote: 'scripts/verify-iso-suite.mjs integrado como compuerta obligatoria en PR, DEV, QA y PROD (6/6 controles automáticos).',
    ardIds: ['ARD-013', 'ARD-014'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },

  // ISO/IEC 27701 (Privacidad / Ley N° 29733 Perú) — 80% Técnico-Software (4/5; solo trámite legal externo pendiente)
  {
    id: 'iso27701_7_4_1',
    standard: 'ISO_27701',
    code: '7.4.1',
    domain: 'Minimización de datos',
    title: 'Cero recolección de coordenadas GPS crudas ni biometría en servidor (Passkey local)',
    status: 'cumple',
    evidenceNote: 'Asistencia basada en modalidad declarada + WebAuthn local sin almacenar huellas ni ubicaciones.',
    ardIds: ['ARD-003', 'ARD-009'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'iso27701_7_2_6',
    standard: 'ISO_27701',
    code: '7.2.6',
    domain: 'Contratos con encargados',
    title: 'Contrato SaaS + Confidencialidad (NDA) con rol Encargado del Tratamiento (Ley N° 29733)',
    status: 'cumple',
    evidenceNote: 'Generación automática por consultora con firma OTP del Gerente y hash SHA-256 verificable.',
    ardIds: ['ARD-012'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'iso27701_7_4_4',
    standard: 'ISO_27701',
    code: '7.4.4',
    domain: 'Privacidad por defecto',
    title: 'Enmascaramiento por defecto de DNI, correo y teléfono en tablas administrativas y de soporte',
    status: 'cumple',
    evidenceNote: 'Visualización enmascarada aplicada en employeeDirectory, consultoras y platformStaff.',
    ardIds: ['ARD-009', 'ARD-011'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'iso27701_7_3_6',
    standard: 'ISO_27701',
    code: '7.3.6',
    domain: 'Portabilidad y baja',
    title: 'Devolución de datos en 30 días calendario y exportación portátil JSON en 1 clic por consultora',
    status: 'cumple',
    evidenceNote: 'Cláusula contractual en Contrato SaaS+NDA + botón Exportar portabilidad (ISO 27701) activo en ficha de consultora.',
    ardIds: ['ARD-012'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'iso27701_anpdp_pe',
    standard: 'ISO_27701',
    code: 'PE-29733',
    domain: 'Registro regulatorio Perú (Externo)',
    title: 'Inscripción de Banco de Datos Personales y flujo transfronterizo ante ANPDP (MINJUSDH)',
    status: 'pendiente',
    evidenceNote: 'Trámite legal externo fuera del software ante el Ministerio de Justicia (MINJUSDH) con RUC 10773805992.',
    ardIds: ['ARD-009', 'ARD-012'],
    updatedBy: 'Sistema Kaypi',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
];

export interface EnvTutorialSecretRow {
  kind: 'Secret' | 'Variable' | 'Render Env';
  name: string;
  description: string;
  example: string;
}

export interface FixedEnvTutorialSpec {
  id: 'development' | 'qa' | 'production';
  label: string;
  shortTag: string;
  branchOrTag: string;
  triggerMode: string;
  workflowFile: string;
  renderService: string;
  renderEnvGroup: string;
  githubEnvironment: string;
  approvalRule: string;
  summary: string;
  steps: { id: string; title: string; detail: string }[];
  secrets: EnvTutorialSecretRow[];
  gitCommands: { label: string; command: string }[];
}

export const THREE_ENV_TUTORIAL: FixedEnvTutorialSpec[] = [
  {
    id: 'development',
    label: 'Etapa 1 (Hoy): DEV (develop)',
    shortTag: 'Automático · Tu Firebase actual',
    branchOrTag: 'Rama fija develop',
    triggerMode: 'Despliegue automático en cada push a develop',
    workflowFile: '.github/workflows/deploy-dev.yml',
    renderService: 'pulsecheck-dev',
    renderEnvGroup: 'pulsecheck-dev-env',
    githubEnvironment: 'development',
    approvalRule: 'Sin aprobador manual (validación automática CI + verify:iso)',
    summary:
      'Empieza aquí hoy: tu proyecto Firebase actual (gen-lang-client-0386581224) y su base nombrada operan como DEV fijo conectado a la rama develop y a tu servicio Render. Cada push a develop valida lint + reglas + verify:iso y despliega automáticamente sin afectar a futuros QA/PROD.',
    steps: [
      {
        id: 'dev_firebase',
        title: '1. Conectar tu proyecto Firebase actual como DEV',
        detail:
          'Usa tu proyecto Firebase actual (gen-lang-client-0386581224) con su base nombrada ai-studio-pulsecheck-2c87d010-e3b6-49f7-9e06-cecf606319ea y descarga la clave JSON en Cuentas de Servicio.',
      },
      {
        id: 'dev_github_env',
        title: '2. Crear GitHub Environment "development" y pegar secretos DEV',
        detail:
          'En GitHub → Settings → Environments crea "development" (sin aprobadores) y carga FIREBASE_PROJECT_ID_DEV, FIREBASE_DATABASE_ID_DEV, FIREBASE_SERVICE_ACCOUNT_DEV y RENDER_DEV_SERVICE_ID.',
      },
      {
        id: 'dev_render',
        title: '3. Cambiar tu servicio Render actual a rama develop',
        detail:
          'En Render cambia la rama a develop, deja Auto-Deploy = No (lo dispara GitHub Actions tras pasar verify:iso) y mantén tus variables VITE_FIREBASE_* actuales en pulsecheck-dev-env.',
      },
      {
        id: 'dev_branch',
        title: '4. Crear la rama fija develop y hacer tu primer push',
        detail:
          'Crea develop desde main una sola vez; a partir de ese momento todo push a develop desplegará tu DEV automáticamente con firestore.rules sincronizadas.',
      },
    ],
    secrets: [
      {
        kind: 'Secret',
        name: 'FIREBASE_PROJECT_ID_DEV',
        description: 'ID de tu proyecto Firebase actual operando como DEV',
        example: 'gen-lang-client-0386581224',
      },
      {
        kind: 'Secret',
        name: 'FIREBASE_DATABASE_ID_DEV',
        description: 'ID de tu base Firestore nombrada actual (obligatorio al no ser default)',
        example: 'ai-studio-pulsecheck-2c87d010-e3b6-49f7-9e06-cecf606319ea',
      },
      {
        kind: 'Secret',
        name: 'FIREBASE_SERVICE_ACCOUNT_DEV',
        description: 'JSON completo de cuenta de servicio Firebase DEV (para deploy de firestore.rules)',
        example: '{"type":"service_account","project_id":"gen-lang-client-0386581224",...}',
      },
      {
        kind: 'Secret',
        name: 'RENDER_API_KEY',
        description: 'API Key personal de Render (puedes guardarla en Repository Secrets)',
        example: 'rnd_xxxxxxxxxxxxxxxx',
      },
      {
        kind: 'Secret',
        name: 'RENDER_DEV_SERVICE_ID',
        description: 'Service ID de tu servicio Render actual apuntado a develop',
        example: 'srv-xxxxxxxxxxxx',
      },
      {
        kind: 'Variable',
        name: 'DEV_BASE_URL',
        description: 'URL pública para healthcheck /api/health tras desplegar DEV',
        example: 'https://dev.kaypi.pe',
      },
      {
        kind: 'Render Env',
        name: 'VITE_FIREBASE_* + PII_ENCRYPTION_KEY',
        description: 'Tus credenciales web Firebase actuales y llave AES-256 en Render DEV',
        example: 'VITE_APP_ENV=development · VITE_ENABLE_MOCKS=true',
      },
    ],
    gitCommands: [
      {
        label: 'Crear rama fija develop desde main (solo primera vez)',
        command: 'git checkout main && git pull origin main && git checkout -b develop && git push -u origin develop',
      },
      {
        label: 'Validar localmente y desplegar a tu DEV actual',
        command: 'npm run lint && npx eslint firestore.rules && npm run verify:iso && git push origin develop',
      },
    ],
  },
  {
    id: 'qa',
    label: 'Etapa 2 (Gradual): QA (main)',
    shortTag: 'Manual · Opcional hoy',
    branchOrTag: 'Rama fija main',
    triggerMode: 'Despliegue manual vía GitHub Actions (workflow_dispatch)',
    workflowFile: '.github/workflows/deploy-qa-release.yml',
    renderService: 'pulsecheck-qa',
    renderEnvGroup: 'pulsecheck-qa-env',
    githubEnvironment: 'qa',
    approvalRule: 'Disparo manual del Director de Plataforma (tolera secretos QA pendientes sin fallar)',
    summary:
      'Arma QA poco a poco cuando estés listo. Mientras no cargues los secretos de QA, puedes abrir PRs develop → main y correr Deploy QA en modo validación sin errores: ejecutará build, reglas, verify:iso y el análisis de impacto, omitiendo el deploy con un aviso claro hasta que crees tu Firebase QA y Render QA.',
    steps: [
      {
        id: 'qa_firebase',
        title: '1. Crear tu nuevo proyecto Firebase QA separado de DEV',
        detail:
          'Cuando inicies la Etapa 2, crea kaypi-qa en Firebase Console, activa Firestore + Google Auth y genera su JSON de Cuenta de Servicio.',
      },
      {
        id: 'qa_github_env',
        title: '2. Crear GitHub Environment "qa" y pegar secretos QA',
        detail:
          'En GitHub → Settings → Environments crea "qa" y guarda FIREBASE_PROJECT_ID_QA, FIREBASE_SERVICE_ACCOUNT_QA, FIREBASE_DATABASE_ID_QA (solo si usas base nombrada) y RENDER_QA_SERVICE_ID.',
      },
      {
        id: 'qa_render',
        title: '3. Crear servicio Render pulsecheck-qa apuntando a main',
        detail:
          'Configura branch = main, Auto-Deploy = No, VITE_ENABLE_MOCKS = false y carga RESEND_API_KEY + PLATFORM_OWNER_KEY_HASH + VITE_FIREBASE_* de QA en pulsecheck-qa-env.',
      },
      {
        id: 'qa_run',
        title: '4. Fusionar PR develop → main y disparar QA manual',
        detail:
          'Ve a GitHub → Actions → Deploy QA (Manual on main) → Run workflow. Verifica login 2FA, NDA OTP y pagos en qa.kaypi.pe.',
      },
    ],
    secrets: [
      {
        kind: 'Secret',
        name: 'FIREBASE_PROJECT_ID_QA',
        description: 'ID de tu nuevo proyecto Firebase QA (cuando lo crees)',
        example: 'kaypi-qa',
      },
      {
        kind: 'Secret',
        name: 'FIREBASE_SERVICE_ACCOUNT_QA',
        description: 'JSON completo de cuenta de servicio Firebase QA',
        example: '{"type":"service_account","project_id":"kaypi-qa",...}',
      },
      {
        kind: 'Secret',
        name: 'FIREBASE_DATABASE_ID_QA',
        description: 'Opcional: solo si tu proyecto QA usa base nombrada (vacío = default)',
        example: '(default)',
      },
      {
        kind: 'Secret',
        name: 'RENDER_QA_SERVICE_ID',
        description: 'Service ID del servicio pulsecheck-qa en Render (tolera ausencia en Etapa 1)',
        example: 'srv-xxxxxxxxxxxx',
      },
      {
        kind: 'Variable',
        name: 'QA_BASE_URL',
        description: 'URL de QA para verificar /api/health',
        example: 'https://qa.kaypi.pe',
      },
      {
        kind: 'Render Env',
        name: 'RESEND_API_KEY + PLATFORM_OWNER_*',
        description: 'Correo OTP real y llaves 2FA del Director de Plataforma en pulsecheck-qa-env',
        example: 'VITE_APP_ENV=qa · VITE_ENABLE_MOCKS=false',
      },
    ],
    gitCommands: [
      {
        label: 'Integrar develop en main (o usar Pull Request en GitHub)',
        command: 'git checkout main && git pull origin main && git merge develop && git push origin main',
      },
      {
        label: 'Ver resumen de impacto QA antes de desplegar',
        command: 'node scripts/analyze-release-impact.mjs --to HEAD --version main --env qa',
      },
    ],
  },
  {
    id: 'production',
    label: 'Etapa 3: PROD (v*.*.*)',
    shortTag: 'Tag + Aprobación',
    branchOrTag: 'Tags inmutables v*.*.* desde main',
    triggerMode: 'Al publicar tag v*.*.* + aprobación obligatoria en Environment production',
    workflowFile: '.github/workflows/deploy-prod-tag.yml',
    renderService: 'pulsecheck-prod',
    renderEnvGroup: 'pulsecheck-prod-env',
    githubEnvironment: 'production',
    approvalRule: 'Required Reviewer obligatorio: Director de Plataforma + regla de tag v*.*.*',
    summary:
      'Ambiente productivo inmutable para tus consultoras clientes. Al subir un tag v1.0.0 desde main, GitHub valida todas las compuertas ISO, abre automáticamente un GitHub Issue [PROD] con los proveedores impactados y espera tu clic de aprobación para desplegar Firebase Prod + Render Prod.',
    steps: [
      {
        id: 'prod_firebase',
        title: '1. Crear proyecto Firebase PROD independiente',
        detail:
          'Crea kaypi-prod totalmente aislado de DEV y QA, autoriza el dominio kaypi.pe en Firebase Auth y descarga el JSON de Cuenta de Servicio.',
      },
      {
        id: 'prod_github_env',
        title: '2. Crear GitHub Environment "production" con Aprobador',
        detail:
          'Activa Required Reviewers (tu usuario), restringe Deployment tags a v*.*.* y carga FIREBASE_PROJECT_ID_PROD, FIREBASE_SERVICE_ACCOUNT_PROD y RENDER_PROD_SERVICE_ID.',
      },
      {
        id: 'prod_render',
        title: '3. Configurar Render pulsecheck-prod + Cloudflare DNS',
        detail:
          'Carga pulsecheck-prod-env con credenciales Firebase PROD, PII_ENCRYPTION_KEY única de PROD, Resend PROD y llaves 2FA (Principal + Respaldo offline).',
      },
      {
        id: 'prod_tag',
        title: '4. Publicar tag v1.0.0 y aprobar el pase en GitHub',
        detail:
          'Ejecuta git tag -a v1.0.0, haz push del tag, revisa el GitHub Issue [PROD] generado y aprueba el despliegue en Actions.',
      },
    ],
    secrets: [
      {
        kind: 'Secret',
        name: 'FIREBASE_PROJECT_ID_PROD',
        description: 'ID del proyecto Firebase exclusivo de Producción',
        example: 'kaypi-prod',
      },
      {
        kind: 'Secret',
        name: 'FIREBASE_SERVICE_ACCOUNT_PROD',
        description: 'JSON de cuenta de servicio Firebase PROD (despliega firestore.rules automáticamente)',
        example: '{"type":"service_account","project_id":"kaypi-prod",...}',
      },
      {
        kind: 'Secret',
        name: 'FIREBASE_DATABASE_ID_PROD',
        description: 'Opcional si usas base nombrada en PROD (dejar vacío para default)',
        example: '(default)',
      },
      {
        kind: 'Secret',
        name: 'RENDER_PROD_SERVICE_ID',
        description: 'Service ID del servicio pulsecheck-prod en Render',
        example: 'srv-xxxxxxxxxxxx',
      },
      {
        kind: 'Variable',
        name: 'PROD_BASE_URL',
        description: 'Dominio productivo para verificar /api/health',
        example: 'https://kaypi.pe',
      },
      {
        kind: 'Render Env',
        name: 'PLATFORM_OWNER_BACKUP_* + PII_ENCRYPTION_KEY',
        description: 'Llave de emergencia offline, Resend productivo y cifrado AES-256 exclusivo de PROD',
        example: 'VITE_APP_ENV=production · VITE_ENABLE_MOCKS=false',
      },
    ],
    gitCommands: [
      {
        label: 'Crear y publicar primer tag productivo v1.0.0 desde main',
        command: 'git checkout main && git pull origin main && git tag -a v1.0.0 -m "Kaypi v1.0.0" && git push origin v1.0.0',
      },
      {
        label: 'Ejecutar suite completa pre-producción localmente',
        command: 'npm run lint && npx eslint firestore.rules && npm run verify:iso && npm run build',
      },
    ],
  },
];

export function mergeIsoControlsWithDefaults(saved: IsoControlRecord[]): IsoControlRecord[] {
  const savedById = new Map<string, IsoControlRecord>();
  for (const item of saved) {
    savedById.set(item.id, item);
  }
  const merged = DEFAULT_ISO_CONTROLS.map((def) => {
    const override = savedById.get(def.id);
    if (!override) return def;
    // Preserve newer baseline status upgrades if user never manually customized evidenceNote
    const isLegacySystemSeed = override.updatedBy === 'Sistema Kaypi';
    if (isLegacySystemSeed) return def;
    return {
      ...def,
      status: override.status,
      evidenceNote: override.evidenceNote ?? def.evidenceNote,
      ardIds: override.ardIds && override.ardIds.length > 0 ? override.ardIds : def.ardIds,
      updatedBy: override.updatedBy || def.updatedBy,
      updatedAtIso: override.updatedAtIso || def.updatedAtIso,
    };
  });
  for (const item of saved) {
    if (!DEFAULT_ISO_CONTROLS.some((d) => d.id === item.id)) {
      merged.push(item);
    }
  }
  return merged;
}

export function buildSingleIsoDossierMarkdown(
  standard: IsoStandardCode,
  params: {
    legalProvider?: LegalProviderProfile;
    isoControls: IsoControlRecord[];
    releaseTickets: ReleaseTicketRecord[];
    tenantsCount: number;
    ardItems?: ArdRecord[];
  }
): string {
  const today = new Date().toLocaleDateString('es-PE');
  const provider = normalizeLegalProvider(params.legalProvider);
  const meta = ISO_STANDARD_META[standard];
  const controls = params.isoControls.filter((c) => c.standard === standard);
  const compliant = controls.filter((c) => c.status === 'cumple').length;
  const pct = controls.length > 0 ? Math.round((compliant / controls.length) * 100) : 0;

  const activeArds = (params.ardItems ?? DEFAULT_ARD_RECORDS).filter((a) => a.status !== 'archivado');
  const relatedArds = activeArds.filter((a) => a.isoStandards.includes(standard));

  const controlRows = controls
    .map(
      (c) =>
        `| \`${c.code}\` | ${c.domain} | ${c.title} | **${c.status.toUpperCase()}** | ${c.ardIds.map((id) => `\`${id}\``).join(', ')} | ${c.evidenceNote.replace(/\|/g, '/')} |`
    )
    .join('\n');

  const ardRows = relatedArds
    .map(
      (a) =>
        `- **${a.code}** (${a.togafPhase}): ${a.title} — _${a.technicalBacking}_`
    )
    .join('\n');

  const standardSpecificAppendix: Record<IsoStandardCode, string[]> = {
    ISO_27001: [
      '## 4. Declaración de Aplicabilidad (SoA) y Matriz de Riesgos Base',
      '| Riesgo Identificado | Activo | Nivel Inicial | Controles Kaypi Aplicados | Nivel Residual |',
      '| :--- | :--- | :---: | :--- | :---: |',
      '| Exposición de PII en base de datos | `/employeeDirectory`, `/accessIndex` | Alto | Cifrado AES-256-GCM (`enc:v1:`), blind index HMAC-SHA256 y reglas `firestore.rules` | Bajo |',
      '| Acceso no autorizado al Backoffice | Consola Director de Plataforma | Crítico | 2FA obligatorio (Llave 256-bit `scrypt` + OTP HMAC) + cuenta respaldo revocable | Bajo |',
      '| Fraude o error humano en pagos | `/tenantPayments` | Alto | Segregación Maker-Checker (`platform_support` revisa con OTP; solo Director aprueba) | Bajo |',
      '| Contaminación de datos entre ambientes | Firebase / Render | Alto | 3 ambientes fijos aislados (`develop`→DEV, `main`→QA manual, `v*.*.*`→PROD) sin previews efímeros | Bajo |',
      '| Alteración de registros históricos | `/auditLogs`, `/platformAuditLogs` | Medio | Inmutabilidad estricta (`allow update, delete: if false`) validada por CI | Bajo |',
    ],
    ISO_9001: [
      '## 4. Procedimiento de Control de Cambios y Gestión de No Conformidades (CAPA)',
      '1. **Control de cambios (Cláusula 8.5.6):** Todo requerimiento se identifica con `ARD-XXX`, pasa por `develop` (DEV), PR hacia `main` (QA manual) y tag inmutable `v*.*.*` hacia PROD con GitHub Issue trazable.',
      '2. **Política comercial Grandfathering (Cláusula 8.2.3):** Ninguna consultora vigente sufre aumentos sorpresa; los cambios de planes exigen motivo obligatorio registrado en `/platformAuditLogs`.',
      '3. **Procedimiento CAPA (Cláusula 10.2):**',
      '   - **Detección:** Apertura de GitHub Issue usando plantilla `[INC]` vinculada al código `ARD-XXX`.',
      '   - **Contención:** Rollback inmediato al tag `v*.*.*` previo o parche prioritario.',
      '   - **Causa raíz (5 Porqués):** Documentada en el Issue antes del cierre.',
      '   - **Acción correctiva y verificación:** Regla/prueba agregada a `scripts/verify-iso-suite.mjs` para impedir recurrencia.',
    ],
    ISO_25010: [
      '## 4. Evidencia Automatizada de Calidad de Software (`npm run verify:iso`)',
      'Cada commit en PR, DEV, QA y PROD ejecuta la suite determinística `scripts/verify-iso-suite.mjs` más `npm run lint`, `npx eslint firestore.rules` y `npm run build`:',
      '- **Seguridad (`SEC-01`):** 0 errores en `@firebase/eslint-plugin-security-rules`, red deny-all, `enc:v1:` e inmutabilidad de auditoría.',
      '- **Mantenibilidad (`MNT-01`):** Validación estricta de `firebase-blueprint.json` y tipado TypeScript `tsc --noEmit`.',
      '- **Confiabilidad (`REL-01`):** PWA instalable (`vite-plugin-pwa`) + verificación automática de `/api/health`.',
      '- **Usabilidad (`USA-01`):** Marcado en 1 botón, tolerancia multi-dominio y tema claro/oscuro accesible.',
      '- **Eficiencia CI (`PER-01`):** Verificación criptográfica SHA-256, escaneo de 0 secretos en `src/` y 0 previews efímeros.',
    ],
    ISO_27701: [
      '## 4. Matriz de Privacidad (Ley N° 29733 Perú) y Portabilidad en 30 Días',
      '- **Rol legal de Kaypi:** Encargado del Tratamiento por cuenta de cada consultora (Responsable del Tratamiento).',
      '- **Categorías de PII tratadas:** Nombres, DNI, correo corporativo, teléfono y fecha de nacimiento — todos cifrados en reposo con AES-256-GCM y enmascarados en UI.',
      '- **Datos expresamente excluidos:** Coordenadas GPS, fotos biométricas y seguimiento fuera de jornada laboral.',
      '- **Portabilidad y baja (`7.3.6`):** Disponible en 1 clic desde el Backoffice (**Exportar portabilidad ISO 27701 .json**) y exportación Excel RR.HH., garantizando devolución dentro de 30 días calendario.',
      '- **Trámite regulatorio pendiente (`PE-29733`):** Inscripción formal del Banco de Datos Personales ante la ANPDP (MINJUSDH Perú) bajo RUC `10773805992`.',
    ],
  };

  return [
    `# ${APP_CONFIG.appName} — Dossier Aislado de Certificación: ${meta.fullName}`,
    `> **Documento independiente (100% aislado de otras normas)** · Fecha: ${today}`,
    `> **Titular Legal:** ${provider.fullName} · RUC \`${provider.ruc}\` · DNI \`${provider.dni}\` · ${provider.address} (${provider.jurisdiction})`,
    `> **Responsable de Gobierno:** Director de Plataforma · **Consultoras activas:** ${params.tenantsCount}`,
    '',
    '---',
    '',
    '## 1. Alcance y Política Formal',
    `- **Norma evaluada:** ${meta.fullName}`,
    `- **Madurez técnico-documental actual:** **${pct}% (${compliant}/${controls.length} controles en estado CUMPLE)**`,
    `- **Alcance del sistema:** ${meta.scope}`,
    `- **Declaración de política:** ${meta.policyStatement}`,
    '',
    '---',
    '',
    `## 2. Matriz Exclusiva de Controles ${meta.shortLabel}`,
    '',
    '| Código | Dominio | Control | Estado | ARD | Evidencia Verificable |',
    '| :--- | :--- | :--- | :---: | :--- | :--- |',
    controlRows,
    '',
    '---',
    '',
    `## 3. Requerimientos de Arquitectura (ARD) Vinculados a ${meta.shortLabel}`,
    '',
    ardRows,
    '',
    '---',
    '',
    ...standardSpecificAppendix[standard],
    '',
    '---',
    '',
    '## 5. Ruta hacia Certificación Externa y Requisitos Fuera del Software',
    meta.certificationPath,
    '',
    ...meta.externalPrerequisites.map((p) => `- [ ] ${p}`),
    '',
  ].join('\n');
}

export function buildTenantPortabilityPackage(params: {
  tenant: ConsultoraTenant;
  payments: TenantPayment[];
  auditLogs: PlatformAuditEvent[];
  usedConsultants: number;
}): string {
  const { tenant, payments, auditLogs, usedConsultants } = params;
  const payload = {
    schema: 'kaypi-iso27701-portability-v1',
    standard: 'ISO/IEC 27701 (7.3.6) · Ley N° 29733 Perú',
    exportedAtIso: new Date().toISOString(),
    retentionNotice:
      'Paquete oficial de portabilidad de datos de la consultora. Garantía contractual de devolución dentro de 30 días calendario tras la baja del servicio.',
    consultora: {
      id: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      ruc: tenant.ruc || null,
      headquarters: tenant.headquarters || null,
      plan: tenant.plan,
      status: tenant.status,
      billingStatus: tenant.billingStatus,
      monthlyFeeUsd: tenant.monthlyFeeUsd,
      quotas: {
        usedConsultants,
        maxConsultants: tenant.maxConsultants,
        maxClients: tenant.maxClients,
        maxHrUsers: tenant.maxHrUsers,
        maxManagers: tenant.maxManagers,
      },
      domains: tenant.domains || [],
      clients: tenant.clients || [],
      manager: {
        name: tenant.managerName,
        emailMasked: tenant.managerEmailMasked || tenant.managerEmail,
      },
      contractNda: tenant.contract
        ? {
            contractCode: tenant.contract.contractCode,
            version: tenant.contract.version,
            status: tenant.contract.status,
            documentHash: tenant.contract.documentHash || null,
            signedAtIso: tenant.contract.signedAtIso || null,
            signerName: tenant.contract.signerName || null,
            signerRole: tenant.contract.signerRole || null,
          }
        : null,
    },
    paymentsHistory: payments.map((p) => ({
      id: p.id,
      periodLabel: p.periodLabel,
      periodStartIso: p.periodStartIso || null,
      periodEndIso: p.periodEndIso || null,
      amountUsd: p.amountUsd,
      amountPen: p.amountPen,
      method: p.method,
      status: p.status,
      operationNumber: p.operationNumber,
      createdAtIso: p.createdAtIso,
      verifiedAtIso: p.verifiedAtIso || null,
    })),
    platformAuditTrail: auditLogs.map((ev) => ({
      id: ev.id,
      timestampIso: ev.timestampIso,
      action: ev.action,
      actorEmail: ev.actorEmail,
      reason: ev.reason,
      changes: ev.changes || [],
    })),
  };

  return JSON.stringify(payload, null, 2);
}

export function buildReleaseGithubIssueMarkdown(
  ticket: ReleaseTicketRecord,
  ardItems?: ArdRecord[]
): string {
  const catalog = ardItems ?? DEFAULT_ARD_RECORDS;
  const ardLines =
    ticket.ardIds.length > 0
      ? ticket.ardIds.map((id) => {
          const found = catalog.find((c) => c.code === id);
          return `- \`${id}\` — ${found ? found.title : 'Requerimiento registrado'}`;
        })
      : ['- `ARD-013` — Promoción QA → Producción'];

  const providerLines =
    ticket.impactedProviders.length > 0
      ? ticket.impactedProviders.map((p) => `- [ ] **${p}** — Validar cambios / configuración en entorno destino`)
      : ['- [ ] **Render (Web Service & Env Vars)** — Validar despliegue saludable'];

  return [
    `# [${ticket.targetEnv === 'production' ? 'PROD' : 'QA'}] Pase ${ticket.releaseVersion} — ${ticket.title}`,
    '',
    `> Generado desde el Backoffice de Gobierno **${APP_CONFIG.appName}** · ${ticket.updatedAtIso.slice(0, 10)}`,
    '',
    '## 1. Identificación del Pase',
    `- **Versión objetivo:** \`${ticket.releaseVersion}\``,
    `- **Entorno destino:** \`${ticket.targetEnv}\``,
    `- **Estado en Backoffice:** \`${ticket.status}\``,
    `- **¿Modifica \`firestore.rules\`?:** ${ticket.firebaseRulesChanged ? '**SÍ (requiere lint ESLint + deploy automático Firebase Prod)**' : 'No'}`,
    `- **¿Modifica variables de entorno / \`render.yaml\`?:** ${ticket.envVarsChanged ? '**SÍ (sincronizar Env Group en Render)**' : 'No'}`,
    '',
    '## 2. Resumen Funcional y Técnico',
    ticket.summary || 'Pase planificado desde QA hacia Producción.',
    '',
    '## 3. Identificadores ARD Trazados',
    ...ardLines,
    '',
    '## 4. Proveedores Externos a Verificar / Modificar',
    ...providerLines,
    '',
    '## 5. Verificación Multi-ISO Pre-Pase',
    '- [ ] **ISO/IEC 27001:** `npx eslint firestore.rules` sin errores y secretos Prod aislados de QA',
    '- [ ] **ISO/IEC 27701:** Cero PII en texto plano, NDA OTP y portabilidad verificados',
    '- [ ] **ISO 9001:** Aprobación QA documentada y política Grandfathering intacta',
    '- [ ] **ISO/IEC 25010:** `npm run lint` + `npm run verify:iso` + `npm run build` (`VITE_ENABLE_MOCKS=false`) exitosos',
    '',
    '## 6. Plan de Rollback',
    ticket.rollbackPlan || 'Re-ejecutar workflow deploy-prod-tag.yml indicando el tag estable anterior.',
    '',
  ].join('\n');
}

export function buildNotebookLmTogafBundle(params: {
  effectivePlans: Record<SaasPlan, SaasPlanSpec>;
  exchangeRate: number;
  igvRatePercent: number;
  tenantsCount: number;
  legalProvider?: LegalProviderProfile;
  isoControls: IsoControlRecord[];
  releaseTickets: ReleaseTicketRecord[];
  ardItems?: ArdRecord[];
}): string {
  const today = new Date().toLocaleDateString('es-PE');
  const provider = normalizeLegalProvider(params.legalProvider);
  const activeArds = (params.ardItems ?? DEFAULT_ARD_RECORDS).filter((a) => a.status !== 'archivado');
  const lastArdCode = activeArds.length > 0 ? activeArds[activeArds.length - 1].code : 'ARD-014';

  const plansTable = SAAS_PLAN_ORDER.map((id) => {
    const p = params.effectivePlans[id];
    const price =
      p.monthlyFeeUsd === 0
        ? `Gratis (${p.trialDays || 30} días)`
        : id === 'corporativo'
          ? `$${p.monthlyFeeUsd} + $${(p.extraConsultantUsd ?? 1.5).toFixed(2)}/extra`
          : `$${p.monthlyFeeUsd}/mes`;
    return `| ${p.label} | ${price} (IGV ${params.igvRatePercent}% incl.) | ${p.maxConsultants} | ${formatClientsQuota(p.maxClients)} | ${p.maxHrUsers} RR.HH. / ${p.maxManagers} Ger. |`;
  }).join('\n');

  const isoSummaryTable = ISO_STANDARD_ORDER.map((std) => {
    const list = params.isoControls.filter((c) => c.standard === std);
    const done = list.filter((c) => c.status === 'cumple').length;
    const inProg = list.filter((c) => c.status === 'en_progreso').length;
    const pending = list.filter((c) => c.status === 'pendiente').length;
    const pct = list.length > 0 ? Math.round((done / list.length) * 100) : 0;
    return `| ${ISO_STANDARD_META[std].shortLabel} | ${pct}% (${done}/${list.length}) | ${inProg} | ${pending} | ${ISO_STANDARD_META[std].focus} |`;
  }).join('\n');

  const isoDetailBlocks = ISO_STANDARD_ORDER.map((std) => {
    const rows = params.isoControls
      .filter((c) => c.standard === std)
      .map(
        (c) =>
          `| \`${c.code}\` | ${c.domain} | ${c.title} | **${c.status.toUpperCase()}** | ${c.ardIds.map((a) => `\`${a}\``).join(', ')} | ${c.evidenceNote.replace(/\|/g, '/')} |`
      )
      .join('\n');
    return [
      `### ${ISO_STANDARD_META[std].fullName}`,
      `> ${ISO_STANDARD_META[std].policyStatement}`,
      '| Código | Dominio | Control | Estado | ARD | Evidencia |',
      '| :--- | :--- | :--- | :--- | :--- | :--- |',
      rows,
      '',
    ].join('\n');
  }).join('\n');

  const ardCatalogBlocks = activeArds
    .map(
      (c) =>
        `### ${c.code} — ${c.title}\n` +
        `- **Fase TOGAF ADM:** ${c.togafPhase}\n` +
        `- **Normas ISO vinculadas:** ${c.isoStandards.map((s) => ISO_STANDARD_META[s].shortLabel).join(', ')}\n` +
        `- **Proveedores impactados:** ${c.providers.join(', ')}\n` +
        `- **Escenario real:** ${c.scenario}\n` +
        `- **Solución Kaypi:** ${c.solution}\n` +
        `- **Valor para RR.HH.:** ${c.hrBenefit}\n` +
        `- **Respaldo de arquitectura:** ${c.technicalBacking}\n`
    )
    .join('\n');

  const releaseRows =
    params.releaseTickets.length > 0
      ? params.releaseTickets
          .slice(0, 20)
          .map(
            (r) =>
              `| \`${r.releaseVersion}\` | ${r.title.replace(/\|/g, '/')} | ${r.targetEnv} | ${r.status} | ${r.ardIds.join(', ')} | ${r.impactedProviders.join(', ')} | ${r.firebaseRulesChanged ? 'Sí' : 'No'} |`
          )
          .join('\n')
      : '| _Sin pases registrados aún_ | — | — | — | — | — | — |';

  return [
    `# ${APP_CONFIG.appName} — Paquete Maestro ARD, Multi-ISO Aislado y Línea Base TOGAF ADM (NotebookLM Ready)`,
    `> **Propósito de este documento:** Fuente única de verdad estructurada en Markdown para análisis, evolución arquitectónica TOGAF y preparación de auditorías ISO dentro de **Google NotebookLM**.`,
    `> **Fecha de exportación:** ${today} · **Titular legal:** ${provider.fullName} (RUC ${provider.ruc}, DNI ${provider.dni}) · **Consultoras en cartera:** ${params.tenantsCount}`,
    '',
    '---',
    '',
    '## 1. Línea Base TOGAF ADM — Arquitectura Empresarial Kaypi',
    '',
    '### Fase Preliminar: Principios de Arquitectura',
    '1. **Privacidad por Diseño (Ley N° 29733 / ISO 27701):** Cero rastreo GPS, cero biometría en servidor, PII cifrada con AES-256-GCM y portabilidad en 1 clic.',
    '2. **Aislamiento Multi-Tenant Estricto (ISO 27001):** Ninguna consultora puede leer ni enumerar datos de otra; las reglas de seguridad de Firestore se validan estáticamente con ESLint antes de cada pase.',
    '3. **Segregación de Funciones Maker-Checker:** Ningún rol se auto-aprueba; Soporte revisa pagos y el Director de Plataforma emite el dictamen final con confirmación OTP/Passkey.',
    '4. **Baja Carga Cognitiva (ISO 25010):** Marcado diario en 1 botón, onboarding en 4 pasos y suite CI automatizada `npm run verify:iso`.',
    '5. **3 Ambientes Fijos sin Previews Efímeros (ISO 27001 A.8.31 / ISO 9001):** `develop` → DEV (auto), `main` → QA (manual), tags inmutables `v*.*.*` → PROD con aprobación explícita.',
    '',
    '### Fase A: Visión de Arquitectura y Actores',
    `- **Modelo de negocio:** SaaS B2B2E para consultoras de TI y servicios profesionales destacadas en múltiples clientes finales.`,
    `- **Titular / Proveedor SaaS:** ${provider.fullName} (${provider.businessType}), RUC ${provider.ruc}, domicilio en ${provider.address} (${provider.jurisdiction}).`,
    '- **Actores clave:**',
    '  - **Director de Plataforma (`platform_owner`):** Gobierno global, alta de consultoras, planes, dictamen final de pagos, catálogo ARD vivo, matrices ISO aisladas y pases QA→PROD.',
    '  - **Soporte Interno (`platform_support`):** Consulta de cartera/planes y pre-revisión de comprobantes con OTP/Passkey.',
    '  - **Gerente de Consultora (`master`):** Firma Contrato SaaS + NDA con OTP, crea equipo de gestión (RR.HH. y Líderes).',
    '  - **RR.HH. (`rrhh`):** Alta de colaboradores (individual o Excel), configuración de clientes/sedes, reportes y aprobaciones de líderes.',
    '  - **Líder / PM (`lider_pm`):** Seguimiento operativo de equipo y aprobación de ajustes/permisos de sus colaboradores.',
    '  - **Colaborador (`employee`):** Marcado diario sin GPS (Passkey/OTP), registro de actividades y solicitudes.',
    '',
    '### Fase B: Arquitectura de Negocio (Flujos Críticos)',
    '- **Onboarding comercial:** Lead → Alta Consultora → Generación automática de Contrato SaaS+NDA → Firma electrónica OTP del Gerente → Onboarding RR.HH. (4 pasos) → Alta Colaboradores.',
    '- **Ciclo financiero:** Registro de pago con calendario exacto (`periodStartIso`–`periodEndIso`) → Pre-revisión Soporte (OTP) → Dictamen final Director de Plataforma (OTP/Passkey) → Actualización automática de vigencia.',
    '- **Operación diaria:** Acceso multi-consultora (`ARD-001`) → Marcado 1 botón (`ARD-005`) → Cierre de actividades → Aprobaciones sin auto-aprobación (`ARD-006`).',
    '',
    '### Fase C: Arquitectura de Sistemas de Información (Datos y Aplicaciones)',
    '- **Aplicación Web SPA + PWA:** React + TypeScript + Tailwind CSS + Vite + `vite-plugin-pwa`.',
    '- **API Servidor Express (`server.ts`):** Cifrado/descifrado PII AES-256-GCM, emisión y validación OTP por Resend, verificación de llave maestra 2FA y `/api/health`.',
    '- **Modelo de Datos Firestore (17 colecciones gobernadas por `firebase-blueprint.json` y `firestore.rules`):**',
    '  - Operación: `/teamMembers`, `/attendance`, `/adjustments`, `/sites`, `/auditLogs` (inmutable), `/employeeDirectory` (PII cifrada).',
    '  - Multi-tenant y acceso: `/tenants`, `/tenantPayments`, `/tenantDirectory`, `/accessIndex` (HMAC-SHA256).',
    '  - Gobierno Maestro: `/platformConfig`, `/platformAuditLogs` (inmutable), `/platformStaff`, `/isoControls`, `/releaseTickets`, `/ardItems`, `/appMeta`.',
    '',
    '### Fase D: Arquitectura Tecnológica — 3 Ambientes Fijos (Sin Previews Efímeros)',
    '| Proveedor | DEV (`develop` · Auto) | QA (`main` · Manual) | Producción (Tag `v*.*.*`) | Acción en Pase QA→PROD |',
    '| :--- | :--- | :--- | :--- | :--- |',
    '| **Firebase (Firestore & Auth)** | Proyecto DEV (`development`) | Proyecto QA (`qa`) | Proyecto PROD (`production`) | Deploy automático de `firestore.rules` vía GitHub Actions |',
    '| **Render (Web Service)** | `pulsecheck-dev` | `pulsecheck-qa` | `pulsecheck-prod` | Deploy por `commitId` exacto + verificación `/api/health` |',
    '| **Resend (Email OTP)** | `dev_preview` | Correo real QA | Correo real PROD | Verificar `RESEND_API_KEY` y `OTP_FROM_EMAIL` |',
    '| **Cloudflare (DNS & Worker)** | `dev.kaypi.pe` | `qa.kaypi.pe` | `kaypi.pe` / `*.kaypi.pe` | Sincronizar Worker si cambia `infra/cloudflare-subdomain-router.js` |',
    '| **GitHub Actions & Issues** | `deploy-dev.yml` | `deploy-qa-release.yml` | `deploy-prod-tag.yml` | Issue `[PROD] Pase a Producción vX.Y.Z` + aprobador Director de Plataforma |',
    '',
    '### Fases E–H: Gobierno, Certificación y Gestión de Cambios',
    '- ISO/IEC 27001, ISO 9001 e ISO/IEC 25010 están alineadas al 100% técnico-documental y disponibles como dossiers independientes en el Backoffice.',
    '- ISO/IEC 27701 cuenta con 4/5 controles implementados (incluyendo portabilidad en 1 clic); resta únicamente el trámite legal externo `PE-29733` ante la ANPDP (MINJUSDH Perú).',
    '',
    '---',
    '',
    `## 2. Catálogo Formal ARD Activo (\`ARD-001\` a \`${lastArdCode}\` · ${activeArds.length} registros)`,
    '',
    ardCatalogBlocks,
    '---',
    '',
    '## 3. Matriz de Cumplimiento Multi-ISO (Estado Vivo)',
    '',
    '| Norma | Cobertura actual | En progreso | Pendiente | Enfoque en Kaypi |',
    '| :--- | :--- | :---: | :---: | :--- |',
    isoSummaryTable,
    '',
    isoDetailBlocks,
    '---',
    '',
    '## 4. Catálogo Comercial Vigente (Grandfathering activo)',
    `Tipo de cambio referencial: S/ ${params.exchangeRate.toFixed(2)} · IGV incluido: ${params.igvRatePercent}%`,
    '',
    '| Plan | Tarifa mensual | Consultores | Clientes | Gestión |',
    '| :--- | :--- | :---: | :---: | :--- |',
    plansTable,
    '',
    '---',
    '',
    '## 5. Registro de Pases QA → Producción',
    '',
    '| Versión | Título | Entorno | Estado | ARD IDs | Proveedores | ¿Reglas Firebase? |',
    '| :--- | :--- | :--- | :--- | :--- | :--- | :---: |',
    releaseRows,
    '',
    '---',
    '',
    '## 6. Prompts Sugeridos para Google NotebookLM',
    `1. *"Con base en las Fases A–D de TOGAF ADM y el catálogo ARD-001..${lastArdCode}, diseña el plan de auditoría interna de 90 días previo a certificar ISO/IEC 27001 e ISO 9001."* `,
    '2. *"Genera un resumen ejecutivo para un Comité de Seguridad de un banco cliente demostrando nuestra postura en ISO 27001, ISO 25010 y Ley N° 29733."* ',
    '3. *"Propón un diagrama de arquitectura TOGAF Fase D comparando nuestros 3 ambientes fijos DEV, QA y PROD."* ',
    '',
  ].join('\n');
}
