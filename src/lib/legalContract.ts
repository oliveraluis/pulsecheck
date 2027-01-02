import { APP_CONFIG } from '../config/appConfig';
import { formatClientsQuota, SAAS_PLANS } from './saasPlans';
import type {
  ConsultoraTenant,
  LegalProviderProfile,
  TenantContractRecord,
} from '../types';

export const CONTRACT_VERSION = 'v1.0-PE';

export const DEFAULT_LEGAL_PROVIDER: LegalProviderProfile = {
  fullName: 'Luis Antonio Olivera Vasquez',
  businessType: 'Persona Natural con Negocio',
  dni: '77380599',
  ruc: '10773805992',
  address: 'Av. Miraflores Mz U Lt 24, Distrito de Casma, Provincia de Casma, Región Ancash, Perú',
  notificationEmail: APP_CONFIG.platformOwnerEmail || 'antoliveravasquez11@gmail.com',
  jurisdiction: 'República del Perú — Juzgados y Tribunales de Casma / Santa (Ancash)',
};

export interface ContractClause {
  number: string;
  title: string;
  paragraphs: string[];
}

export function normalizeLegalProvider(
  input?: Partial<LegalProviderProfile> | null
): LegalProviderProfile {
  return {
    fullName: (input?.fullName || DEFAULT_LEGAL_PROVIDER.fullName).trim(),
    businessType: (input?.businessType || DEFAULT_LEGAL_PROVIDER.businessType).trim(),
    dni: (input?.dni || DEFAULT_LEGAL_PROVIDER.dni).trim(),
    ruc: (input?.ruc || DEFAULT_LEGAL_PROVIDER.ruc).trim(),
    address: (input?.address || DEFAULT_LEGAL_PROVIDER.address).trim(),
    notificationEmail: (
      input?.notificationEmail || DEFAULT_LEGAL_PROVIDER.notificationEmail
    ).trim(),
    jurisdiction: (input?.jurisdiction || DEFAULT_LEGAL_PROVIDER.jurisdiction).trim(),
  };
}

export function generateContractCode(slug: string): string {
  const year = new Date().getFullYear();
  const prefix = slug
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4)
    .padEnd(3, 'K');
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `KAYPI-CTR-${year}-${prefix}${suffix}`;
}

export function createInitialTenantContract(
  slug: string,
  provider?: Partial<LegalProviderProfile> | null
): TenantContractRecord {
  return {
    contractCode: generateContractCode(slug),
    version: CONTRACT_VERSION,
    status: 'pendiente_firma',
    issuedAtIso: new Date().toISOString(),
    providerSnapshot: normalizeLegalProvider(provider),
  };
}

export function formatLimaDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return `${d.toLocaleString('es-PE', {
      timeZone: 'America/Lima',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })} (Hora Perú)`;
  } catch {
    return d.toLocaleString('es-PE');
  }
}

export function buildContractClauses(
  tenant: ConsultoraTenant,
  providerInput?: Partial<LegalProviderProfile> | null,
  igvRatePercent = 18
): ContractClause[] {
  const provider = normalizeLegalProvider(providerInput);
  const planSpec = SAAS_PLANS[tenant.plan] || SAAS_PLANS.freemium;
  const clientsLabel = formatClientsQuota(tenant.maxClients);
  const feeLabel =
    tenant.monthlyFeeUsd === 0
      ? 'US$ 0.00 (Piloto Freemium de evaluación comercial)'
      : `US$ ${Number(tenant.monthlyFeeUsd).toFixed(2)} mensuales (incluye IGV ${igvRatePercent}% conforme al régimen tributario aplicable)`;

  return [
    {
      number: 'PRIMERA',
      title: 'Partes Contratantes y Naturaleza del Acuerdo',
      paragraphs: [
        `De una parte, ${provider.fullName}, identificado con DNI N° ${provider.dni} y RUC N° ${provider.ruc} (${provider.businessType}), con domicilio legal en ${provider.address}, correo de notificaciones ${provider.notificationEmail}, titular de la plataforma SaaS ${APP_CONFIG.appName}, en adelante EL PROVEEDOR.`,
        `De la otra parte, ${tenant.name}, identificada con RUC N° ${tenant.ruc || 'Por validar'}, con sede principal en ${tenant.headquarters || 'Perú'}, representada operativamente para la activación del servicio por ${tenant.managerName} (Gerente de Servicio), en adelante LA CONSULTORA.`,
        `El presente documento constituye el Contrato de Uso de Servicio de Software como Servicio (SaaS) y Acuerdo Bilateral de Confidencialidad (NDA), regulado por el Código Civil Peruano y la normativa vigente de la República del Perú.`,
      ],
    },
    {
      number: 'SEGUNDA',
      title: 'Objeto del Servicio SaaS, Plan Contratado y Cupos',
      paragraphs: [
        `EL PROVEEDOR otorga a LA CONSULTORA una licencia de uso temporal, no exclusiva e intransferible para acceder a la plataforma ${APP_CONFIG.appName} en modalidad nube (subdominio ${tenant.slug}.${APP_CONFIG.saasBaseDomain}), destinada al control de asistencia, registro diario de jornadas, aprobación de justificaciones, gestión de permisos y emisión de reportes operativos para sus consultores.`,
        `Condiciones iniciales del plan ${planSpec.label}: hasta ${tenant.maxConsultants} consultores activos, ${clientsLabel} clientes finales, ${tenant.maxHrUsers} usuarios de RR.HH. y ${tenant.maxManagers} Gerente(s) de Servicio. Tarifa pactada: ${feeLabel}.`,
        `Los ajustes comerciales generales de planes futuros no afectarán el periodo ya pagado y vigente de LA CONSULTORA; cualquier cambio de plan, ampliación de cupo o renovación se formalizará mediante comprobante verificado y quedará auditado en la bitácora del sistema.`,
      ],
    },
    {
      number: 'TERCERA',
      title: 'Verificación de Pagos y Emisión de Comprobante Tributario (SUNAT)',
      paragraphs: [
        `Todo pago realizado por transferencia bancaria, Yape/Plin u otro medio habilitado será revisado operativamente y quedará perfeccionado únicamente tras el dictamen final de validación emitido por el Administrador Maestro de EL PROVEEDOR.`,
        `Una vez aprobado el pago en dictamen final, EL PROVEEDOR activará o renovará la vigencia de la suscripción y emitirá el comprobante de pago electrónico correspondiente bajo el RUC N° ${provider.ruc}, de acuerdo con el régimen tributario vigente ante SUNAT.`,
      ],
    },
    {
      number: 'CUARTA',
      title: 'Acuerdo de Confidencialidad y Secreto Empresarial (NDA)',
      paragraphs: [
        `Ambas partes se obligan a guardar estricta reserva y confidencialidad sobre toda Información Confidencial a la que tengan acceso con motivo del servicio, incluyendo nóminas de consultores, asignaciones a clientes finales, tarifas comerciales, arquitectura técnica, reportes de horas, credenciales y procedimientos internos.`,
        `Ninguna parte podrá divulgar, copiar, ceder ni explotar la Información Confidencial de la otra parte en beneficio propio o de terceros, salvo mandato judicial o administrativo debidamente notificado. Esta obligación de confidencialidad permanecerá vigente durante toda la relación contractual y por un plazo adicional de tres (3) años posteriores a su término.`,
      ],
    },
    {
      number: 'QUINTA',
      title: 'Protección de Datos Personales (Ley N° 29733 y D.S. N° 003-2013-JUS)',
      paragraphs: [
        `Para efectos de la Ley N° 29733 (Ley de Protección de Datos Personales del Perú) y su Reglamento, LA CONSULTORA declara ser la Titular del Banco de Datos Personales de sus colaboradores, líderes y personal de RR.HH., asumiendo la responsabilidad de contar con la base legal, consentimientos e inscripciones que correspondan.`,
        `EL PROVEEDOR actúa estrictamente en calidad de Encargado de Tratamiento, procesando la información únicamente para prestar el servicio ${APP_CONFIG.appName}. EL PROVEEDOR aplica medidas técnicas de seguridad que incluyen cifrado AES-256-GCM para datos personales sensibles (DNI, correo y teléfono), índices ciegos HMAC-SHA256, autenticación por OTP/Passkey y bitácoras inmutables de auditoría.`,
      ],
    },
    {
      number: 'SEXTA',
      title: 'Independencia Laboral y Ausencia de Responsabilidad Solidaria',
      paragraphs: [
        `Las partes dejan expresa constancia de que el presente contrato es de naturaleza estrictamente comercial y tecnológica (licenciamiento SaaS). No genera relación laboral, societaria, de intermediación ni de tercerización entre EL PROVEEDOR y los trabajadores, consultores o clientes finales de LA CONSULTORA.`,
        `LA CONSULTORA es la única responsable por el cumplimiento de sus obligaciones laborales, tributarias, previsionales, cálculo de planillas, reconocimiento de horas extras y acuerdos de servicio frente a sus clientes finales. ${APP_CONFIG.appName} provee trazabilidad digital de apoyo, pero no sustituye la supervisión laboral de LA CONSULTORA.`,
      ],
    },
    {
      number: 'SÉTIMA',
      title: 'Disponibilidad (SLA), Respaldo, Portabilidad y Propiedad Intelectual',
      paragraphs: [
        `LA CONSULTORA conserva la propiedad íntegra de sus datos operativos y podrá exportarlos libremente en formato Excel/CSV en cualquier momento durante la vigencia del servicio. En caso de baja o suspensión, EL PROVEEDOR mantendrá un respaldo recuperable durante treinta (30) días calendario para facilitar su portabilidad, tras lo cual podrá proceder a su supresión segura.`,
        `Todo código fuente, diseño, marca ${APP_CONFIG.appName}, documentación y arquitectura son propiedad intelectual exclusiva de EL PROVEEDOR (${provider.fullName}), quedando prohibida su ingeniería inversa, redistribución o sublicenciamiento no autorizado.`,
      ],
    },
    {
      number: 'OCTAVA',
      title: 'Manifestación de Voluntad Electrónica, Integridad y Jurisdicción',
      paragraphs: [
        `Conforme a los artículos 141 y 141-A del Código Civil Peruano, las partes reconocen plena validez jurídica a la aceptación electrónica de este contrato efectuada mediante verificación de identidad por código temporal de un solo uso (OTP) enviado al correo del representante autorizado de LA CONSULTORA, vinculada a una huella criptográfica SHA-256 inalterable y sello de fecha y hora.`,
        `Para cualquier controversia derivada de la interpretación o ejecución del presente contrato, las partes se someten a las leyes de la República del Perú y a la competencia de los jueces y tribunales de ${provider.jurisdiction}, señalando como domicilios válidos los consignados en la cláusula primera.`,
      ],
    },
  ];
}

export function buildCanonicalContractText(
  tenant: ConsultoraTenant,
  contract: TenantContractRecord,
  igvRatePercent = 18
): string {
  const provider = normalizeLegalProvider(contract.providerSnapshot);
  const clauses = buildContractClauses(tenant, provider, igvRatePercent);
  const header = [
    `CONTRATO DE USO DE SERVICIO SAAS Y ACUERDO DE CONFIDENCIALIDAD (NDA) — ${APP_CONFIG.appName.toUpperCase()}`,
    `Código: ${contract.contractCode} | Versión: ${contract.version}`,
    `Emisión: ${contract.issuedAtIso}`,
    `Proveedor: ${provider.fullName} | DNI: ${provider.dni} | RUC: ${provider.ruc} | Domicilio: ${provider.address}`,
    `Consultora: ${tenant.name} | RUC: ${tenant.ruc || 'Por validar'} | Subdominio: ${tenant.slug}.${APP_CONFIG.saasBaseDomain}`,
    '---',
  ];
  const body = clauses.flatMap((c) => [
    `CLÁUSULA ${c.number}: ${c.title}`,
    ...c.paragraphs,
    '',
  ]);
  return [...header, ...body].join('\n');
}

export async function computeContractSha256(canonicalText: string): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalText);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hex fingerprint only if subtle crypto is unavailable
  let h1 = 0xdeadbeef ^ bytes.length;
  let h2 = 0x41c6ce57 ^ bytes.length;
  for (let i = 0; i < bytes.length; i += 1) {
    h1 = Math.imul(h1 ^ bytes[i], 2654435761);
    h2 = Math.imul(h2 ^ bytes[i], 1597334677);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function downloadContractHtmlFile(
  tenant: ConsultoraTenant,
  contract: TenantContractRecord,
  igvRatePercent = 18
): void {
  const provider = normalizeLegalProvider(contract.providerSnapshot);
  const clauses = buildContractClauses(tenant, provider, igvRatePercent);
  const isSigned = contract.status === 'firmado';

  const clausesHtml = clauses
    .map(
      (c) => `
      <section style="margin-bottom:18px;">
        <h2 style="font-size:13px;font-weight:700;color:#172B4D;margin:0 0 6px 0;text-transform:uppercase;letter-spacing:0.03em;">
          CLÁUSULA ${escapeHtml(c.number)} — ${escapeHtml(c.title)}
        </h2>
        ${c.paragraphs
          .map(
            (p) =>
              `<p style="font-size:12.5px;line-height:1.62;color:#253858;margin:0 0 7px 0;text-align:justify;">${escapeHtml(p)}</p>`
          )
          .join('')}
      </section>`
    )
    .join('');

  const signatureBlock = isSigned
    ? `
    <section style="margin-top:26px;border:1.5px solid #00875A;border-radius:10px;padding:16px 18px;background:#F3FBF7;">
      <h3 style="margin:0 0 10px 0;font-size:13px;font-weight:700;color:#006644;text-transform:uppercase;">
        Anexo — Constancia de Firma Electrónica Verificada
      </h3>
      <table style="width:100%;border-collapse:collapse;font-size:12px;color:#172B4D;">
        <tr><td style="padding:4px 0;color:#5E6C84;width:210px;">Estado legal:</td><td style="padding:4px 0;font-weight:600;color:#006644;">FIRMADO ELECTRÓNICAMENTE</td></tr>
        <tr><td style="padding:4px 0;color:#5E6C84;">Representante firmante:</td><td style="padding:4px 0;font-weight:600;">${escapeHtml(contract.signerName || tenant.managerName)} (${escapeHtml(contract.signerRole || 'Gerente de Servicio')})</td></tr>
        <tr><td style="padding:4px 0;color:#5E6C84;">DNI del firmante:</td><td style="padding:4px 0;font-family:monospace;">${escapeHtml(contract.signerDniMasked || 'Verificado')}</td></tr>
        <tr><td style="padding:4px 0;color:#5E6C84;">Correo verificado:</td><td style="padding:4px 0;font-family:monospace;">${escapeHtml(contract.signerEmailMasked || tenant.managerEmailMasked || 'Verificado')}</td></tr>
        <tr><td style="padding:4px 0;color:#5E6C84;">Fecha y hora de firma:</td><td style="padding:4px 0;font-family:monospace;">${escapeHtml(formatLimaDateTime(contract.signedAtIso))}</td></tr>
        <tr><td style="padding:4px 0;color:#5E6C84;">Método de autenticación:</td><td style="padding:4px 0;">${escapeHtml(contract.authMethod || 'Código OTP de 6 dígitos verificado en servidor')}</td></tr>
        <tr><td style="padding:4px 0;color:#5E6C84;vertical-align:top;">Huella de integridad SHA-256:</td><td style="padding:4px 0;font-family:monospace;font-size:11px;word-break:break-all;">${escapeHtml(contract.documentHash || '—')}</td></tr>
      </table>
    </section>`
    : `
    <section style="margin-top:26px;border:1px dashed #FF991F;border-radius:10px;padding:14px 18px;background:#FFFBF2;">
      <p style="margin:0;font-size:12px;color:#974F0C;font-weight:600;">
        DOCUMENTO PENDIENTE DE FIRMA ELECTRÓNICA — Se solicitará la aceptación y verificación con código OTP al Gerente de Servicio de ${escapeHtml(tenant.name)} al ingresar a ${escapeHtml(APP_CONFIG.appName)}.
      </p>
    </section>`;

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Contrato SaaS y NDA — ${escapeHtml(tenant.name)} (${escapeHtml(contract.contractCode)})</title>
  <style>
    @media print {
      .no-print { display: none !important; }
      body { background: #fff !important; padding: 0 !important; }
      .sheet { box-shadow: none !important; border: none !important; margin: 0 !important; max-width: 100% !important; }
    }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #F7F8FA; color: #172B4D; margin: 0; padding: 28px 16px; }
    .sheet { max-width: 820px; margin: 0 auto; background: #FFFFFF; border: 1px solid #DFE1E6; border-radius: 12px; padding: 36px 42px; box-shadow: 0 8px 24px rgba(9,30,66,0.06); }
  </style>
</head>
<body>
  <div class="no-print" style="max-width:820px;margin:0 auto 14px auto;display:flex;justify-content:flex-end;">
    <button onclick="window.print()" style="background:#0052CC;color:#fff;border:none;border-radius:8px;padding:9px 16px;font-size:12px;font-weight:600;cursor:pointer;">
      Imprimir / Guardar como PDF
    </button>
  </div>
  <article class="sheet">
    <header style="border-bottom:2px solid #0052CC;padding-bottom:14px;margin-bottom:22px;display:flex;justify-content:space-between;align-items:flex-start;gap:16px;">
      <div>
        <div style="font-size:11px;font-weight:700;color:#0052CC;letter-spacing:0.06em;text-transform:uppercase;">${escapeHtml(APP_CONFIG.appName)} · Acuerdo Marco B2B (Perú)</div>
        <h1 style="font-size:18px;font-weight:700;margin:4px 0 0 0;color:#172B4D;">Contrato de Uso de Servicio SaaS y Acuerdo de Confidencialidad (NDA)</h1>
      </div>
      <div style="text-align:right;font-family:monospace;font-size:11px;color:#5E6C84;white-space:nowrap;">
        <div><strong>${escapeHtml(contract.contractCode)}</strong></div>
        <div>Versión ${escapeHtml(contract.version)}</div>
        <div>Emisión: ${escapeHtml(formatLimaDateTime(contract.issuedAtIso))}</div>
      </div>
    </header>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:22px;font-size:12px;background:#F7F8FA;border:1px solid #E4E6EB;border-radius:8px;padding:14px 16px;">
      <div>
        <div style="font-size:10.5px;font-weight:700;color:#5E6C84;text-transform:uppercase;margin-bottom:4px;">EL PROVEEDOR</div>
        <div style="font-weight:600;">${escapeHtml(provider.fullName)}</div>
        <div>${escapeHtml(provider.businessType)}</div>
        <div style="font-family:monospace;">DNI: ${escapeHtml(provider.dni)} · RUC: ${escapeHtml(provider.ruc)}</div>
        <div style="color:#5E6C84;margin-top:2px;">${escapeHtml(provider.address)}</div>
      </div>
      <div>
        <div style="font-size:10.5px;font-weight:700;color:#5E6C84;text-transform:uppercase;margin-bottom:4px;">LA CONSULTORA (CLIENTE)</div>
        <div style="font-weight:600;">${escapeHtml(tenant.name)}</div>
        <div style="font-family:monospace;">RUC: ${escapeHtml(tenant.ruc || 'Por validar')}</div>
        <div>Representante: ${escapeHtml(tenant.managerName)}</div>
        <div style="color:#5E6C84;margin-top:2px;">${escapeHtml(tenant.headquarters || 'Perú')} · ${escapeHtml(tenant.slug)}.${escapeHtml(APP_CONFIG.saasBaseDomain)}</div>
      </div>
    </div>

    ${clausesHtml}
    ${signatureBlock}

    <footer style="margin-top:28px;padding-top:12px;border-top:1px solid #E4E6EB;font-size:11px;color:#5E6C84;display:flex;justify-content:space-between;">
      <span>${escapeHtml(APP_CONFIG.appName)} · ${escapeHtml(provider.fullName)} (RUC ${escapeHtml(provider.ruc)})</span>
      <span>Emitido en la República del Perú</span>
    </footer>
  </article>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `contrato-kaypi-${tenant.slug}-${contract.contractCode.toLowerCase()}.html`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
