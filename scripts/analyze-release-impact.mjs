#!/usr/bin/env node
/**
 * Kaypi — Deterministic QA -> Producción Release Impact Analyzer
 *
 * Compares git history between the previous release tag and the target ref,
 * identifies changed architectural layers, impacted external providers
 * (Firebase, Render, Resend, Cloudflare, GitHub Secrets), ARD-XXX identifiers,
 * and Multi-ISO standards (ISO 27001, ISO 27701, ISO 9001, ISO 25010), and
 * writes a structured Markdown body ready for GitHub Issues or Step Summaries.
 */

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const args = {
    from: '',
    to: 'HEAD',
    version: '',
    env: 'production',
    out: '',
    json: '',
  };
  for (let i = 2; i < argv.length; i += 1) {
    const key = argv[i];
    const next = argv[i + 1];
    if (key === '--from' && next) {
      args.from = next;
      i += 1;
    } else if (key === '--to' && next) {
      args.to = next;
      i += 1;
    } else if (key === '--version' && next) {
      args.version = next;
      i += 1;
    } else if (key === '--env' && next) {
      args.env = next;
      i += 1;
    } else if (key === '--out' && next) {
      args.out = next;
      i += 1;
    } else if (key === '--json' && next) {
      args.json = next;
      i += 1;
    }
  }
  return args;
}

function runGit(cmd) {
  try {
    return execSync(`git ${cmd}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

function detectPreviousTag(targetRef, currentVersion) {
  const rawTags = runGit('tag --list "v[0-9]*.[0-9]*.[0-9]*" --sort=-v:refname');
  if (!rawTags) return '';
  const tags = rawTags
    .split('\n')
    .map((t) => t.trim())
    .filter((t) => t && !t.includes('-qa') && !t.includes('-rc'));
  const normalizedVersion = currentVersion ? currentVersion.replace(/^refs\/tags\//, '') : '';
  const targetSha = runGit(`rev-parse "${targetRef}"`);

  for (const tag of tags) {
    if (normalizedVersion && tag === normalizedVersion) continue;
    const tagSha = runGit(`rev-parse "${tag}"`);
    if (tagSha && tagSha === targetSha) continue;
    return tag;
  }
  return '';
}

const ARD_CATALOG_INDEX = {
  'ARD-001': 'Colaborador con mismo DNI o teléfono en N consultoras',
  'ARD-002': 'Múltiples dominios de correo por consultora sin bloqueo de altas',
  'ARD-003': 'Control de asistencia sin GPS ni vigilancia invasiva (Passkey/OTP)',
  'ARD-004': 'Onboarding guiado en 4 pasos para Colaboradores y RR.HH.',
  'ARD-005': 'Marcado diario con baja carga cognitiva (reloj + modalidad + 1 botón)',
  'ARD-006': 'Regularizaciones, permisos y regla de cero auto-aprobación',
  'ARD-007': 'Planes comerciales editables con trazabilidad y política grandfathering',
  'ARD-008': 'Control de pagos, comprobantes y vigencias con calendario exacto',
  'ARD-009': 'Cifrado PII AES-256-GCM y cumplimiento Ley N° 29733 (Perú)',
  'ARD-010': 'Autonomía total del Administrador Maestro sin entrar a Firebase',
  'ARD-011': 'Equipo de Soporte interno y segregación Maker-Checker en pagos',
  'ARD-012': 'Contrato de Prestación SaaS + Confidencialidad (NDA) con firma OTP',
  'ARD-013': 'Promoción QA → Producción con GitHub Issues y deploy Firebase automático',
  'ARD-014': 'Gobierno Multi-ISO (27001/27701/9001/25010) y base TOGAF ADM',
};

const FILE_RULES = [
  {
    test: (f) => f === 'firestore.rules' || f === 'firebase.json',
    layer: 'Reglas de Seguridad Firestore',
    providers: ['Firebase (Firestore Rules Prod)'],
    ards: ['ARD-009', 'ARD-013'],
    isos: ['ISO/IEC 27001', 'ISO/IEC 27701'],
    action: 'Desplegar firestore.rules al proyecto Firebase Producción tras lint ESLint (0 errores).',
  },
  {
    test: (f) => f === 'firebase-blueprint.json' || f === 'src/lib/firestoreService.ts' || f === 'src/lib/firebase.ts',
    layer: 'Esquema y Servicios Firestore',
    providers: ['Firebase (Firestore & Auth)'],
    ards: ['ARD-009', 'ARD-010'],
    isos: ['ISO/IEC 27001', 'ISO/IEC 25010'],
    action: 'Verificar compatibilidad del esquema con documentos existentes en Firebase Producción.',
  },
  {
    test: (f) => f === '.env.example' || f === 'render.yaml',
    layer: 'Variables de Entorno e Infraestructura Render',
    providers: ['Render (Env Group Prod)', 'GitHub Secrets / Environments'],
    ards: ['ARD-013'],
    isos: ['ISO/IEC 27001', 'ISO 9001'],
    action: 'Comparar nuevas variables en .env.example / render.yaml y sincronizarlas en pulsecheck-prod-env.',
  },
  {
    test: (f) => f === 'server.ts',
    layer: 'Servidor API, Cifrado PII y Envío OTP',
    providers: ['Render (Web Service Prod)', 'Resend (Correo OTP)'],
    ards: ['ARD-003', 'ARD-009'],
    isos: ['ISO/IEC 27001', 'ISO/IEC 27701', 'ISO/IEC 25010'],
    action: 'Verificar /api/health en Producción y confirmar entrega de correo OTP vía Resend.',
  },
  {
    test: (f) => f.startsWith('infra/') || f === 'src/config/appConfig.ts' || f === 'src/lib/tenantSeed.ts',
    layer: 'Enrutamiento de Subdominios y Configuración Base',
    providers: ['Cloudflare (DNS & Worker)', 'Firebase (Authorized Domains)'],
    ards: ['ARD-001', 'ARD-002'],
    isos: ['ISO/IEC 27001', 'ISO/IEC 25010'],
    action: 'Validar subdominios de consultoras en Cloudflare Worker y Authorized Domains de Firebase Auth.',
  },
  {
    test: (f) => f.startsWith('.github/') || f.startsWith('scripts/'),
    layer: 'Pipelines CI/CD y Automatización de Releases',
    providers: ['GitHub Actions / Secrets'],
    ards: ['ARD-013'],
    isos: ['ISO 9001', 'ISO/IEC 27001'],
    action: 'Confirmar secretos y aprobadores del entorno production en GitHub Settings → Environments.',
  },
  {
    test: (f) => f.includes('legalContract') || f.includes('ContractModal'),
    layer: 'Contrato SaaS y Confidencialidad (NDA)',
    providers: ['Resend (Correo OTP)'],
    ards: ['ARD-012'],
    isos: ['ISO/IEC 27701', 'ISO 9001'],
    action: 'Validar generación del texto contractual y firma OTP de gerente en nueva consultora.',
  },
  {
    test: (f) => f.includes('BackofficePayments') || f.includes('CriticalActionAuth'),
    layer: 'Pagos, Comprobantes y Maker-Checker (OTP/Passkey)',
    providers: ['Firebase (Firestore & Auth)', 'Resend (Correo OTP)'],
    ards: ['ARD-008', 'ARD-011'],
    isos: ['ISO/IEC 27001', 'ISO 9001'],
    action: 'Validar pre-revisión por Soporte y dictamen final del Admin Maestro con paso OTP/Passkey.',
  },
  {
    test: (f) => f.includes('BackofficePlans') || f.includes('saasPlans'),
    layer: 'Planes Comerciales y Límites (Grandfathering)',
    providers: ['Firebase (Firestore & Auth)'],
    ards: ['ARD-002', 'ARD-007'],
    isos: ['ISO 9001'],
    action: 'Confirmar que cambios de plan respetan consultoras vigentes y registran motivo en auditoría.',
  },
  {
    test: (f) => f.includes('BackofficeArd') || f.includes('governanceCatalog') || f.startsWith('docs/'),
    layer: 'Gobierno ARD, Matriz Multi-ISO y Base TOGAF',
    providers: ['GitHub Issues / Releases'],
    ards: ['ARD-014'],
    isos: ['ISO/IEC 27001', 'ISO/IEC 27701', 'ISO 9001', 'ISO/IEC 25010'],
    action: 'Actualizar evidencia ISO en Backoffice y exportar paquete actualizado para NotebookLM si aplica.',
  },
  {
    test: (f) =>
      f.includes('CollaboratorView') ||
      f.includes('LeaderView') ||
      f.includes('AdminView') ||
      f.includes('OnboardingModal') ||
      f.includes('AccessScreen') ||
      f.includes('approvals'),
    layer: 'Experiencia Operativa (Colaborador, Líder y RR.HH.)',
    providers: ['Render (Web Service Prod)'],
    ards: ['ARD-003', 'ARD-004', 'ARD-005', 'ARD-006'],
    isos: ['ISO/IEC 25010', 'ISO/IEC 27701'],
    action: 'Ejecutar smoke test móvil (PWA, marcado 1 botón, onboarding y aprobaciones sin auto-aprobación).',
  },
  {
    test: (f) => f === 'package.json' || f === 'package-lock.json',
    layer: 'Dependencias y Scripts de Compilación',
    providers: ['Render (Web Service Prod)', 'GitHub Actions / Secrets'],
    ards: ['ARD-013', 'ARD-014'],
    isos: ['ISO/IEC 25010', 'ISO/IEC 27001'],
    action: 'Confirmar instalación limpia (npm ci / npm install) y compilación sin vulnerabilidades críticas.',
  },
];

function main() {
  const args = parseArgs(process.argv);
  const pkgPath = path.resolve(process.cwd(), 'package.json');
  const pkgVersion = fs.existsSync(pkgPath)
    ? JSON.parse(fs.readFileSync(pkgPath, 'utf8')).version || '1.0.0'
    : '1.0.0';

  const releaseVersion = args.version || `v${pkgVersion}`;
  const targetSha = runGit(`rev-parse "${args.to}"`) || 'unknown';
  const shortSha = targetSha.slice(0, 8);
  const prevTag = args.from || detectPreviousTag(args.to, releaseVersion);

  const rangeExpr = prevTag ? `${prevTag}..${args.to}` : args.to;

  let changedFiles = [];
  if (prevTag) {
    const diffOut = runGit(`diff --name-only "${prevTag}" "${args.to}"`);
    changedFiles = diffOut ? diffOut.split('\n').map((s) => s.trim()).filter(Boolean) : [];
  } else {
    const lsOut = runGit(`diff-tree --no-commit-id --name-only -r "${args.to}"`);
    changedFiles = lsOut ? lsOut.split('\n').map((s) => s.trim()).filter(Boolean) : [];
    if (changedFiles.length === 0) {
      const tracked = runGit('ls-files');
      changedFiles = tracked ? tracked.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 80) : [];
    }
  }

  const commitLogRaw = prevTag
    ? runGit(`log "${rangeExpr}" --pretty=format:"%h|%ad|%s" --date=short -n 30`)
    : runGit(`log "${args.to}" --pretty=format:"%h|%ad|%s" --date=short -n 15`);

  const commits = commitLogRaw
    ? commitLogRaw
        .split('\n')
        .map((line) => {
          const [hash, date, ...msgParts] = line.split('|');
          return { hash: hash || '', date: date || '', subject: msgParts.join('|') || '' };
        })
        .filter((c) => c.hash)
    : [];

  const layersHit = new Map();
  const providersSet = new Set();
  const ardSet = new Set();
  const isoSet = new Set();
  const providerActions = new Map();

  for (const file of changedFiles) {
    for (const rule of FILE_RULES) {
      if (rule.test(file)) {
        if (!layersHit.has(rule.layer)) layersHit.set(rule.layer, []);
        layersHit.get(rule.layer).push(file);
        for (const p of rule.providers) {
          providersSet.add(p);
          if (!providerActions.has(p)) providerActions.set(p, new Set());
          providerActions.get(p).add(rule.action);
        }
        for (const ard of rule.ards) ardSet.add(ard);
        for (const iso of rule.isos) isoSet.add(iso);
      }
    }
  }

  // Extract explicit ARD-XXX mentions from commit subjects
  const ardRegex = /\bARD-\d{3}\b/gi;
  for (const c of commits) {
    const matches = c.subject.match(ardRegex);
    if (matches) {
      for (const m of matches) ardSet.add(m.toUpperCase());
    }
  }

  if (ardSet.size === 0) ardSet.add('ARD-013');
  if (isoSet.size === 0) isoSet.add('ISO 9001');
  if (providersSet.size === 0) providersSet.add('Render (Web Service Prod)');

  const firebaseRulesChanged = changedFiles.includes('firestore.rules') || changedFiles.includes('firebase.json');
  const firebaseSchemaChanged = changedFiles.includes('firebase-blueprint.json');
  const envVarsChanged = changedFiles.includes('.env.example') || changedFiles.includes('render.yaml');
  const cloudflareChanged = changedFiles.some((f) => f.startsWith('infra/'));

  const sortedArds = Array.from(ardSet).sort();
  const sortedProviders = Array.from(providersSet).sort();
  const sortedIsos = Array.from(isoSet).sort();
  const nowIso = new Date().toISOString();

  const mdLines = [
    `# Pase a ${args.env === 'production' ? 'Producción' : 'QA'} — \`${releaseVersion}\``,
    '',
    `> Trazabilidad automatizada generada por **Kaypi Release Governance** · ${nowIso.slice(0, 19).replace('T', ' ')} UTC`,
    '',
    '## 1. Resumen del Release',
    '',
    '| Campo | Valor |',
    '| :--- | :--- |',
    `| **Versión objetivo** | \`${releaseVersion}\` |`,
    `| **Commit SHA exacto** | \`${targetSha}\` (\`${shortSha}\`) |`,
    `| **Versión base comparada** | ${prevTag ? `\`${prevTag}\`` : '_Primer pase registrado (sin tag previo)_'} |`,
    `| **Entorno destino** | \`${args.env}\` |`,
    `| **Archivos modificados** | ${changedFiles.length} |`,
    `| **¿Cambió \`firestore.rules\`?** | ${firebaseRulesChanged ? '**SÍ — Requiere deploy automático en Firebase Prod**' : 'No'} |`,
    `| **¿Cambió \`firebase-blueprint.json\`?** | ${firebaseSchemaChanged ? '**SÍ — Revisar esquema / índices**' : 'No'} |`,
    `| **¿Cambiaron variables / \`render.yaml\`?** | ${envVarsChanged ? '**SÍ — Sincronizar Env Group en Render**' : 'No'} |`,
    `| **¿Cambió enrutamiento Cloudflare?** | ${cloudflareChanged ? '**SÍ — Revisar Worker / DNS**' : 'No'} |`,
    '',
    '## 2. Identificadores ARD Impactados',
    '',
    ...sortedArds.map((id) => `- \`${id}\` — ${ARD_CATALOG_INDEX[id] || 'Requerimiento arquitectónico registrado'}`),
    '',
    '## 3. Normas ISO Relacionadas (Verificación de Cumplimiento)',
    '',
    ...sortedIsos.map((iso) => `- [ ] **${iso}** — Confirmar evidencia vigente y controles sin regresión`),
    '',
    '## 4. Proveedores Externos que Requieren Acción o Validación',
    '',
    ...sortedProviders.map((prov) => {
      const actions = Array.from(providerActions.get(prov) || ['Validar despliegue saludable en entorno objetivo.']);
      return [
        `### ${prov}`,
        ...actions.map((act) => `- [ ] ${act}`),
        '',
      ].join('\n');
    }),
    '## 5. Capas Técnicas Modificadas',
    '',
    ...(layersHit.size > 0
      ? Array.from(layersHit.entries()).map(([layer, files]) => {
          const preview = files.slice(0, 8).map((f) => `\`${f}\``).join(', ');
          const extra = files.length > 8 ? ` *(+${files.length - 8} más)*` : '';
          return `- **${layer}** (${files.length}): ${preview}${extra}`;
        })
      : ['- Sin cambios de código en capas críticas detectados frente al tag previo.']),
    '',
    '## 6. Commits Incluidos en el Pase',
    '',
    ...(commits.length > 0
      ? commits.map((c) => `- \`${c.hash}\` (${c.date}) — ${c.subject}`)
      : ['- Commit inicial / snapshot sin historial previo disponible.']),
    '',
    '## 7. Protocolo de Rollback Rápido',
    '',
    prevTag
      ? `1. En GitHub Actions ejecuta **Deploy Production (Semantic Tags v*.*.*)** vía \`workflow_dispatch\` indicando \`tag: ${prevTag}\`.\n2. El pipeline volverá a desplegar el commit exacto y las \`firestore.rules\` del tag \`${prevTag}\` en Firebase Producción y Render Producción.\n3. Registra la incidencia con etiqueta \`rollback\` y actualiza el estado del ticket en el Backoffice Kaypi.`
      : '1. Si ocurre una anomalía crítica, revierte el servicio en Render Production al despliegue anterior saludable y restaura la versión previa de `firestore.rules` desde Firebase Console.\n2. Documenta la no conformidad (ISO 9001) en GitHub Issues y en el Backoffice Kaypi.',
    '',
  ];

  const markdown = mdLines.join('\n');

  if (args.out) {
    fs.writeFileSync(args.out, markdown, 'utf8');
  } else {
    process.stdout.write(markdown);
  }

  const summaryJson = {
    releaseVersion,
    targetSha,
    shortSha,
    previousTag: prevTag,
    env: args.env,
    changedFilesCount: changedFiles.length,
    firebaseRulesChanged,
    firebaseSchemaChanged,
    envVarsChanged,
    cloudflareChanged,
    ardIds: sortedArds,
    impactedProviders: sortedProviders,
    isoStandards: sortedIsos,
    generatedAtIso: nowIso,
  };

  if (args.json) {
    fs.writeFileSync(args.json, JSON.stringify(summaryJson, null, 2), 'utf8');
  }
}

main();
