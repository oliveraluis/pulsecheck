import React, { useState } from 'react';
import { Loader2, Send, Sparkles, X } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { parseJustificationWithAI, parseVoiceWithAI } from '../lib/aiClient';
import {
  JUSTIFICATION_CATEGORIES,
  type AiEngineSource,
  type AttendanceRecord,
  type JustificationCategory,
  type ParsedJustificationData,
} from '../types';
import { VoiceCaptureBar } from './VoiceCaptureBar';

interface JustificationModalProps {
  open: boolean;
  attendanceRecords: AttendanceRecord[];
  onClose: () => void;
  onSubmit: (payload: {
    rawText: string;
    fecha: string;
    horaAjustada: string;
    motivo: string;
    categoria: JustificationCategory;
    aiSource: AiEngineSource;
    attendanceId?: string;
  }) => Promise<void>;
}

const EXAMPLE_PROMPTS = [
  `Ayer salí a las 7:30 pm por pase a producción con el cliente ${APP_CONFIG.defaultClient}.`,
  `Hoy ingresé 9:40 am por reunión presencial en sede de ${APP_CONFIG.secondaryClient}.`,
];

export const JustificationModal: React.FC<JustificationModalProps> = ({
  open,
  attendanceRecords,
  onClose,
  onSubmit,
}) => {
  const [rawText, setRawText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [aiSource, setAiSource] = useState<AiEngineSource>('gemini');
  const [engineNote, setEngineNote] = useState('');
  const [selectedAttendanceId, setSelectedAttendanceId] = useState<string>('');
  const [preview, setPreview] = useState<ParsedJustificationData | null>(null);

  if (!open) return null;

  const handleAnalyze = async () => {
    const trimmed = rawText.trim();
    if (trimmed.length < 4) {
      setError('Escribe al menos una breve explicación para analizar.');
      return;
    }
    setError('');
    setAnalyzing(true);
    try {
      const result = await parseJustificationWithAI(trimmed);
      setPreview(result.data);
      setAiSource(result.source);
      setEngineNote(result.note || '');
      if (!selectedAttendanceId && attendanceRecords.length > 0) {
        setSelectedAttendanceId(attendanceRecords[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al procesar con IA.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleVoiceCaptured = async (payload: {
    audioBase64: string;
    mimeType: string;
    liveTranscript?: string;
  }) => {
    setError('');
    setAnalyzing(true);
    try {
      const result = await parseVoiceWithAI({
        kind: 'justification',
        audioBase64: payload.audioBase64,
        mimeType: payload.mimeType,
        transcriptText: payload.liveTranscript,
      });
      if (result.transcript) {
        setRawText(result.transcript);
      }
      setPreview(result.data);
      setAiSource(result.source);
      setEngineNote(result.note || '');
      if (!selectedAttendanceId && attendanceRecords.length > 0) {
        setSelectedAttendanceId(attendanceRecords[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo procesar el audio.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview) return;
    setError('');
    setSubmitting(true);
    try {
      await onSubmit({
        rawText: rawText.trim(),
        fecha: preview.fecha,
        horaAjustada: preview.horaAjustada,
        motivo: preview.motivo,
        categoria: preview.categoria,
        aiSource,
        attendanceId: selectedAttendanceId || undefined,
      });
      setRawText('');
      setPreview(null);
      setEngineNote('');
      setSelectedAttendanceId('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar la solicitud.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#091E42]/50 dark:bg-black/65 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Justificar o ajustar asistencia con IA"
    >
      <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DFE1E6] dark:border-[#38414A]">
          <div>
            <h2 className="text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              Justificar / Ajustar con IA
            </h2>
            <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
              Dicta por voz o escribe lo ocurrido en lenguaje natural y revisa los campos.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md text-[#5E6C84] dark:text-[#8C9BAB] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A]"
            aria-label="Cerrar modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <VoiceCaptureBar
            label="Dictar justificación por voz"
            hint='Ej: "Ayer salí a las 7:30 pm por pase a producción con el cliente"'
            busy={analyzing}
            onAudioCaptured={handleVoiceCaptured}
          />

          <div>
            <label
              htmlFor="ai-raw-text"
              className="block text-xs font-semibold text-[#172B4D] dark:text-[#B6C2CF]"
            >
              Tu mensaje
            </label>
            <textarea
              id="ai-raw-text"
              rows={3}
              maxLength={600}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Ej: Ayer salí a las 7:30 pm por pase a producción con el cliente"
              className="mt-1.5 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2.5 text-sm text-[#172B4D] dark:text-[#B6C2CF] placeholder:text-[#5E6C84]/70 dark:placeholder:text-[#8C9BAB]/60 focus:bg-[#FFFFFF] dark:focus:bg-[#22272B]"
            />
            <div className="mt-2 flex flex-wrap gap-2">
              {EXAMPLE_PROMPTS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setRawText(sample)}
                  className="text-left text-xs text-[#0052CC] dark:text-[#579DFF] hover:underline"
                >
                  Usar ejemplo: “{sample.slice(0, 42)}…”
                </button>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between">
              <span className="text-xs font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                {rawText.length}/600
              </span>
              <button
                type="button"
                onClick={handleAnalyze}
                disabled={analyzing || rawText.trim().length < 4}
                className="inline-flex items-center gap-2 rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-sm font-medium text-white dark:text-[#1D2125] disabled:opacity-50 hover:opacity-95 transition min-h-[40px]"
              >
                {analyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {analyzing ? 'Extrayendo…' : 'Extraer datos con IA'}
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-md border border-[#DE350B]/40 bg-[#DE350B]/5 dark:bg-[#F87168]/10 px-3 py-2 text-xs text-[#DE350B] dark:text-[#F87168]">
              {error}
            </div>
          )}

          {preview && (
            <form onSubmit={handleSend} className="pt-4 border-t border-[#DFE1E6] dark:border-[#38414A] space-y-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                  Vista previa lista para aprobación
                </span>
                <span className="text-[#5E6C84] dark:text-[#8C9BAB]">
                  Motor: {aiSource === 'gemini' ? 'Gemini AI' : 'Respaldo local'}
                </span>
              </div>
              {engineNote && (
                <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                  {engineNote}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                    Fecha
                  </label>
                  <input
                    type="text"
                    required
                    value={preview.fecha}
                    onChange={(e) => setPreview({ ...preview, fecha: e.target.value })}
                    className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-3 py-2 text-sm font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                    Hora ajustada (24h)
                  </label>
                  <input
                    type="text"
                    required
                    value={preview.horaAjustada}
                    onChange={(e) => setPreview({ ...preview, horaAjustada: e.target.value })}
                    className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-3 py-2 text-sm font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                    Categoría
                  </label>
                  <select
                    value={preview.categoria}
                    onChange={(e) =>
                      setPreview({ ...preview, categoria: e.target.value as JustificationCategory })
                    }
                    className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-3 py-2 text-sm text-[#172B4D] dark:text-[#B6C2CF]"
                  >
                    {JUSTIFICATION_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                    Vincular a registro (opcional)
                  </label>
                  <select
                    value={selectedAttendanceId}
                    onChange={(e) => setSelectedAttendanceId(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-3 py-2 text-sm text-[#172B4D] dark:text-[#B6C2CF]"
                  >
                    <option value="">Sin vincular</option>
                    {attendanceRecords.slice(0, 6).map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.dateLabel} · {r.checkInDisplay}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                  Motivo estructurado
                </label>
                <textarea
                  rows={2}
                  required
                  maxLength={280}
                  value={preview.motivo}
                  onChange={(e) => setPreview({ ...preview, motivo: e.target.value })}
                  className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-3 py-2 text-sm text-[#172B4D] dark:text-[#B6C2CF]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] px-4 py-2 text-sm font-medium text-[#5E6C84] dark:text-[#8C9BAB] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] min-h-[44px]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-md bg-[#00875A] dark:bg-[#4BCE97] px-4 py-2 text-sm font-medium text-white dark:text-[#1D2125] disabled:opacity-50 hover:opacity-95 transition min-h-[44px]"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  Enviar a aprobación
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
