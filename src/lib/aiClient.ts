import type {
  AiEngineSource,
  ExecutiveSummaryResponse,
  ParsedDailyActivitiesData,
  ParsedJustificationData,
  ParsedLeaveRequestData,
  TeamSummaryResponse,
  VoiceParseKind,
} from '../types';

export async function parseJustificationWithAI(text: string): Promise<{
  data: ParsedJustificationData;
  source: AiEngineSource;
  note?: string;
}> {
  const response = await fetch('/api/ai/parse-justification', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });

  if (!response.ok) {
    const errPayload = await response.json().catch(() => ({}));
    throw new Error(errPayload.error || 'No se pudo procesar la justificación.');
  }
  return response.json();
}

export async function parseVoiceWithAI<K extends VoiceParseKind>(payload: {
  kind: K;
  audioBase64?: string;
  mimeType?: string;
  transcriptText?: string;
  context?: {
    standardDailyHours?: number;
    activityCatalog?: string[];
  };
}): Promise<{
  transcript: string;
  data: K extends 'daily_activities'
    ? ParsedDailyActivitiesData
    : K extends 'leave_request'
      ? ParsedLeaveRequestData
      : ParsedJustificationData;
  source: AiEngineSource;
  note?: string;
}> {
  const response = await fetch('/api/ai/voice-parse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errPayload = await response.json().catch(() => ({}));
    throw new Error(errPayload.error || 'No se pudo procesar el dictado por voz.');
  }
  return response.json();
}

export async function fetchTeamSummaryWithAI(payload: {
  members: Array<{
    name: string;
    weeklyHours: number;
    status: string;
    clientName: string;
    siteLabel: string;
  }>;
  pendingAdjustments: number;
}): Promise<TeamSummaryResponse> {
  const response = await fetch('/api/ai/team-summary', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error('No se pudo generar el resumen del equipo.');
  }
  return response.json();
}

export async function fetchExecutiveSummaryWithAI(payload: {
  clients: Array<{ clientName: string; hours: number; consultants: number }>;
  totalHours: number;
  auditCount: number;
  pendingAdjustments: number;
}): Promise<ExecutiveSummaryResponse> {
  const response = await fetch('/api/ai/executive-summary', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error('No se pudo generar el resumen ejecutivo.');
  }
  return response.json();
}

export async function draftAuditReasonWithAI(payload: {
  targetLabel: string;
  category: 'consultora' | 'plan' | 'pago' | 'configuracion' | 'acceso';
  changes: Array<{ field: string; before: string; after: string }>;
}): Promise<{ reason: string; source: AiEngineSource }> {
  const response = await fetch('/api/ai/draft-audit-reason', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await response.json().catch(() => ({}))) as {
    reason?: string;
    source?: AiEngineSource;
    error?: string;
  };
  if (!response.ok || !data.reason) {
    throw new Error(data.error || 'No se pudo redactar el motivo con IA.');
  }
  return {
    reason: data.reason,
    source: data.source || 'gemini',
  };
}


