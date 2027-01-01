import type {
  AiEngineSource,
  ExecutiveSummaryResponse,
  ParsedJustificationData,
  TeamSummaryResponse,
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
