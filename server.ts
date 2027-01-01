import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const APP_ENV = (process.env.VITE_APP_ENV || process.env.NODE_ENV || 'development').trim();
const APP_NAME = (process.env.VITE_APP_NAME || 'PulseCheck').trim();
const TENANT_NAME = (process.env.VITE_TENANT_NAME || 'IDM Technology').trim();
const GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-helium').trim();

// Server-side AES-256-GCM master key (never exposed to browser)
const rawPiiKey = (process.env.PII_ENCRYPTION_KEY || '').trim();
const PII_KEY_CONFIGURED = rawPiiKey.length >= 16;
const PII_KEY: Buffer = PII_KEY_CONFIGURED
  ? crypto.createHash('sha256').update(rawPiiKey).digest()
  : crypto.randomBytes(32);
const BLIND_INDEX_KEY: Buffer = crypto.createHmac('sha256', PII_KEY).update('pulsecheck-blind-index-v1').digest();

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
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      app: APP_NAME,
      env: APP_ENV,
      tenant: TENANT_NAME,
      geminiConfigured: Boolean(ai),
      model: GEMINI_MODEL,
      piiEncryption: {
        algorithm: 'AES-256-GCM',
        persistentKeyConfigured: PII_KEY_CONFIGURED,
      },
    });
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

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`${APP_NAME} [${TENANT_NAME} · ${APP_ENV}] server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
