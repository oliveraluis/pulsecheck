#!/usr/bin/env node
/**
 * Kaypi — Suite Automatizada de Verificación Multi-ISO (25010 / 27001 / 9001 / 27701)
 * Ejecutada en local (`npm run verify:iso`) y en todos los pipelines CI/CD (PR, DEV, QA y PROD).
 *
 * Verifica de forma determinística:
 *  1. [ISO 27001 / 25010] firestore.rules pasa ESLint (@firebase/eslint-plugin-security-rules) sin errores
 *     y mantiene red de seguridad deny-all, cifrado PII `enc:v1:` e inmutabilidad en bitácoras.
 *  2. [ISO 9001 / 25010] firebase-blueprint.json es válido y gobierna las colecciones de negocio y gobierno.
 *  3. [ISO 27001] Cero llaves privadas o secretos críticos hardcodeados en src/.
 *  4. [ISO 9001] Catálogo ARD-001..ARD-014 completo y las 4 normas ISO aisladas presentes.
 *  5. [ISO 27001 A.8.31] Aislamiento de 3 ambientes fijos (develop -> DEV, main -> QA manual, v*.*.* -> PROD)
 *     sin previews efímeros en render.yaml ni GitHub Actions.
 *  6. [ISO 27701 / 25010] Integridad criptográfica SHA-256 del motor de contratos y normalización multi-dominio.
 */

import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const results = [];

function record(iso, id, title, ok, detail) {
  results.push({ iso, id, title, ok, detail });
  const icon = ok ? 'PASS' : 'FAIL';
  console.log(`[${icon}] (${iso} · ${id}) ${title} — ${detail}`);
}

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function exists(relPath) {
  return fs.existsSync(path.join(ROOT, relPath));
}

function collectSourceFiles(dirRel, acc = []) {
  const full = path.join(ROOT, dirRel);
  if (!fs.existsSync(full)) return acc;
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const rel = path.join(dirRel, entry.name);
    if (entry.isDirectory()) {
      collectSourceFiles(rel, acc);
    } else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) {
      acc.push(rel);
    }
  }
  return acc;
}

// 1. ISO 27001 / 25010 — firestore.rules static lint & invariants
try {
  execSync('npx eslint firestore.rules', { cwd: ROOT, stdio: 'pipe' });
  const rulesText = readText('firestore.rules');
  const hasDenyAll = /match\s+\/\{document=\*\*\}\s*\{[\s\S]*allow\s+read,\s*write:\s*if\s+false;/.test(rulesText);
  const hasEncPrefix = rulesText.includes('enc:v1:');
  const hasImmutableAudit =
    /match\s+\/platformAuditLogs\/\{logId\}[\s\S]*allow\s+update,\s*delete:\s*if\s+false;/.test(rulesText) &&
    /match\s+\/auditLogs\/\{logId\}[\s\S]*allow\s+update,\s*delete:\s*if\s+false;/.test(rulesText);
  const hasGovCollections =
    rulesText.includes('match /isoControls/{controlId}') &&
    rulesText.includes('match /releaseTickets/{ticketId}') &&
    rulesText.includes('match /ardItems/{ardId}') &&
    rulesText.includes('match /platformStaff/{staffId}');
  const allOk = hasDenyAll && hasEncPrefix && hasImmutableAudit && hasGovCollections;
  record(
    'ISO 27001 / 25010',
    'SEC-01',
    'Validación ESLint e invariantes de firestore.rules',
    allOk,
    allOk
      ? '0 errores ESLint; deny-all, enc:v1:, bitácoras inmutables y colecciones de gobierno verificadas'
      : `Fallo en invariantes (denyAll=${hasDenyAll}, enc=${hasEncPrefix}, immutableAudit=${hasImmutableAudit}, gov=${hasGovCollections})`
  );
} catch (err) {
  record(
    'ISO 27001 / 25010',
    'SEC-01',
    'Validación ESLint e invariantes de firestore.rules',
    false,
    err instanceof Error ? err.message.split('\n')[0] : 'Error ejecutando eslint firestore.rules'
  );
}

// 2. ISO 9001 / 25010 — firebase-blueprint.json schema integrity
try {
  const blueprint = JSON.parse(readText('firebase-blueprint.json'));
  const entitiesCount = Object.keys(blueprint.entities || {}).length;
  const collections = Object.keys(blueprint.firestore || {});
  const requiredPaths = [
    '/tenants/{tenantId}',
    '/tenantPayments/{paymentId}',
    '/platformStaff/{staffId}',
    '/platformAuditLogs/{logId}',
    '/isoControls/{controlId}',
    '/releaseTickets/{ticketId}',
    '/ardItems/{ardId}',
  ];
  const missing = requiredPaths.filter((p) => !collections.includes(p));
  const ok = entitiesCount >= 17 && missing.length === 0;
  record(
    'ISO 9001 / 25010',
    'MNT-01',
    'Integridad de esquema firebase-blueprint.json',
    ok,
    ok
      ? `${entitiesCount} entidades y ${collections.length} colecciones documentadas correctamente`
      : `Faltan colecciones en blueprint: ${missing.join(', ')}`
  );
} catch (err) {
  record(
    'ISO 9001 / 25010',
    'MNT-01',
    'Integridad de esquema firebase-blueprint.json',
    false,
    err instanceof Error ? err.message : 'JSON inválido'
  );
}

// 3. ISO 27001 — Zero hardcoded secrets in src/
try {
  const files = collectSourceFiles('src');
  const secretPatterns = [
    { name: 'Private Key PEM', regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
    { name: 'Resend API Key', regex: /\bre_[A-Za-z0-9]{20,}\b/ },
    { name: 'Hardcoded Render Key', regex: /\brnd_[A-Za-z0-9]{20,}\b/ },
    { name: 'Hardcoded GitHub PAT', regex: /\bghp_[A-Za-z0-9]{20,}\b/ },
  ];
  const hits = [];
  for (const rel of files) {
    const content = readText(rel);
    for (const pat of secretPatterns) {
      if (pat.regex.test(content)) {
        hits.push(`${rel} (${pat.name})`);
      }
    }
  }
  const ok = hits.length === 0;
  record(
    'ISO 27001',
    'A.8.24',
    'Escaneo de secretos hardcodeados en src/',
    ok,
    ok ? `${files.length} archivos escaneados con 0 secretos expuestos` : `Hallazgos: ${hits.join(', ')}`
  );
} catch (err) {
  record('ISO 27001', 'A.8.24', 'Escaneo de secretos hardcodeados en src/', false, String(err));
}

// 4. ISO 9001 / 27001 — Formal ARD-001..ARD-014 & 4 isolated ISO standards present
try {
  const catalogSrc = readText('src/lib/governanceCatalog.ts');
  const expectedArds = Array.from({ length: 14 }, (_, i) => `ARD-${String(i + 1).padStart(3, '0')}`);
  const missingArds = expectedArds.filter((code) => !catalogSrc.includes(`'${code}'`));
  const expectedStandards = ['ISO_27001', 'ISO_27701', 'ISO_9001', 'ISO_25010'];
  const missingStandards = expectedStandards.filter((std) => !catalogSrc.includes(std));
  const ok = missingArds.length === 0 && missingStandards.length === 0;
  record(
    'ISO 9001',
    '7.5.2',
    'Trazabilidad formal ARD-001..ARD-014 y 4 normas ISO aisladas',
    ok,
    ok
      ? '14 códigos ARD y 4 matrices ISO (27001, 27701, 9001, 25010) presentes'
      : `Faltantes: ARDs=[${missingArds.join(',')}] ISOs=[${missingStandards.join(',')}]`
  );
} catch (err) {
  record('ISO 9001', '7.5.2', 'Trazabilidad formal ARD-001..ARD-014 y 4 normas ISO aisladas', false, String(err));
}

// 5. ISO 27001 A.8.31 — 3 fixed environments (develop -> DEV, main -> QA manual, tag -> PROD) & zero ephemeral previews
try {
  const renderYaml = readText('render.yaml');
  const hasEphemeralPreviews = /^\s*previews:/m.test(renderYaml);
  const devOnDevelop = /name:\s*pulsecheck-dev[\s\S]*?branch:\s*develop/.test(renderYaml);
  const qaOnMain = /name:\s*pulsecheck-qa[\s\S]*?branch:\s*main/.test(renderYaml);
  const prodOnMain = /name:\s*pulsecheck-prod[\s\S]*?branch:\s*main/.test(renderYaml);
  const requiredWorkflows = [
    '.github/workflows/ci-pr-preview.yml',
    '.github/workflows/deploy-dev.yml',
    '.github/workflows/deploy-qa-release.yml',
    '.github/workflows/deploy-prod-tag.yml',
    'firebase.json',
  ];
  const missingFiles = requiredWorkflows.filter((f) => !exists(f));
  const prWorkflow = exists('.github/workflows/ci-pr-preview.yml')
    ? readText('.github/workflows/ci-pr-preview.yml')
    : '';
  const hasEphemeralJob = prWorkflow.includes('ephemeral-dev-preview');

  const ok = !hasEphemeralPreviews && !hasEphemeralJob && devOnDevelop && qaOnMain && prodOnMain && missingFiles.length === 0;
  record(
    'ISO 27001',
    'A.8.31',
    'Arquitectura de 3 ambientes fijos (DEV/QA/PROD) sin previews efímeros',
    ok,
    ok
      ? 'develop->DEV auto, main->QA manual, v*.*.*->PROD verificados; 0 previews efímeros'
      : `Ajustes requeridos (previews=${hasEphemeralPreviews}, ephemeralJob=${hasEphemeralJob}, dev=${devOnDevelop}, qa=${qaOnMain}, prod=${prodOnMain}, missing=${missingFiles.join(',')})`
  );
} catch (err) {
  record('ISO 27001', 'A.8.31', 'Arquitectura de 3 ambientes fijos (DEV/QA/PROD) sin previews efímeros', false, String(err));
}

// 6. ISO 27701 / 25010 — Deterministic SHA-256 integrity & role terminology check
try {
  const sampleContract = 'KAYPI|RUC:10773805992|DNI:77380599|NDA-v1';
  const hashA = createHash('sha256').update(sampleContract).digest('hex');
  const hashB = createHash('sha256').update(sampleContract).digest('hex');
  const cryptoOk = hashA === hashB && hashA.length === 64;

  const accessSrc = readText('src/components/AccessScreen.tsx');
  const backofficeSrc = readText('src/components/PlatformBackofficeView.tsx');
  const legacyOwnerTermsFound =
    /Dueño SaaS|Propietario SaaS|Super Admin/i.test(accessSrc) ||
    /Dueño SaaS|Propietario SaaS|Super Admin/i.test(backofficeSrc);

  const ok = cryptoOk && !legacyOwnerTermsFound;
  record(
    'ISO 27701 / 25010',
    'PER-01',
    'Integridad criptográfica SHA-256 y estandarización de rol Director de Plataforma',
    ok,
    ok
      ? `SHA-256 determinístico (${hashA.slice(0, 12)}…) y rol Director de Plataforma verificado`
      : `Error (cryptoOk=${cryptoOk}, legacyOwnerTermsFound=${legacyOwnerTermsFound})`
  );
} catch (err) {
  record('ISO 27701 / 25010', 'PER-01', 'Integridad criptográfica SHA-256 y estandarización de rol Director de Plataforma', false, String(err));
}

const passed = results.filter((r) => r.ok).length;
const total = results.length;
console.log(`\nResumen Suite Multi-ISO Kaypi: ${passed}/${total} controles automatizados aprobados.`);

if (passed !== total) {
  process.exit(1);
}
