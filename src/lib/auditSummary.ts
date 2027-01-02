import { maskEmailLocal, maskPhoneLocal } from './piiCrypto';
import type { PlatformAuditChange } from '../types';

function safeDisplayValue(field: string, value: string): string {
  const clean = String(value || '').trim();
  if (!clean) return '—';
  if (/correo|email/i.test(field) && clean.includes('@') && !clean.includes('•')) {
    return maskEmailLocal(clean);
  }
  if (/tel[eé]fono|celular|phone/i.test(field) && /\d{6,}/.test(clean)) {
    return maskPhoneLocal(clean);
  }
  return clean.length > 42 ? `${clean.slice(0, 39)}…` : clean;
}

/**
 * Generates an instant, deterministic Spanish audit reason locally (zero external APIs).
 */
export function buildLocalAuditReason(params: {
  targetLabel: string;
  category: 'consultora' | 'plan' | 'configuracion';
  changes: PlatformAuditChange[];
}): string {
  const valid = params.changes.filter((c) => c.field && c.before !== c.after);
  if (valid.length === 0) return '';

  const prefix =
    params.category === 'plan'
      ? `Ajuste comercial en ${params.targetLabel}`
      : params.category === 'configuracion'
        ? `Actualización de ${params.targetLabel}`
        : `Actualización de ${params.targetLabel}`;

  const parts = valid.slice(0, 4).map((c) => {
    const before = safeDisplayValue(c.field, c.before);
    const after = safeDisplayValue(c.field, c.after);
    return `${c.field} (${before} → ${after})`;
  });

  const extra = valid.length > 4 ? ` y ${valid.length - 4} campos adicionales` : '';
  const sentence = `${prefix}: ${parts.join(', ')}${extra}.`;
  return sentence.length > 260 ? `${sentence.slice(0, 257)}…` : sentence;
}
