import React, { useMemo, useState } from 'react';
import { CalendarDays, Loader2, Send, X } from 'lucide-react';
import { parseVoiceWithAI } from '../lib/aiClient';
import {
  countBusinessDays,
  formatIsoToDisplayDate,
  resolveCollaboratorProfile,
  toIsoDateKey,
} from '../lib/timesheetEngine';
import type {
  AiEngineSource,
  EmployeeRecord,
  LeaveType,
  TeamMember,
  TenantReportConfig,
} from '../types';
import { VoiceCaptureBar } from './VoiceCaptureBar';

interface LeaveRequestModalProps {
  open: boolean;
  member: TeamMember | null;
  employee?: EmployeeRecord;
  reportConfig: TenantReportConfig;
  onClose: () => void;
  onSubmit: (payload: {
    type: LeaveType;
    startDate: string;
    endDate: string;
    businessDaysCount: number;
    reason: string;
    voiceTranscript?: string;
    aiSource: AiEngineSource;
  }) => Promise<void>;
}

const LEAVE_TYPES: LeaveType[] = ['Vacaciones', 'Permiso', 'Descanso Médico', 'Compensación'];

function addDaysIso(isoDate: string, days: number): string {
  const dt = new Date(`${isoDate}T12:00:00`);
  dt.setDate(dt.getDate() + days);
  return toIsoDateKey(dt);
}

export const LeaveRequestModal: React.FC<LeaveRequestModalProps> = ({
  open,
  member,
  employee,
  reportConfig,
  onClose,
  onSubmit,
}) => {
  const defaultStart = useMemo(() => addDaysIso(toIsoDateKey(new Date()), 2), []);
  const defaultEnd = useMemo(() => addDaysIso(defaultStart, 4), [defaultStart]);

  const [type, setType] = useState<LeaveType>('Vacaciones');
  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(defaultEnd);
  const [reason, setReason] = useState('');
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceNote, setVoiceNote] = useState('');
  const [aiSource, setAiSource] = useState<AiEngineSource>('local_fallback');
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const profile = useMemo(() => {
    if (!member) return null;
    return resolveCollaboratorProfile(member, employee);
  }, [member, employee]);

  const dayStats = useMemo(
    () => countBusinessDays(startDate, endDate, reportConfig),
    [startDate, endDate, reportConfig]
  );

  if (!open || !member || !profile) return null;

  const handleVoiceCaptured = async (payload: {
    audioBase64: string;
    mimeType: string;
    liveTranscript?: string;
  }) => {
    setError('');
    setVoiceBusy(true);
    setVoiceNote('');
    try {
      const result = await parseVoiceWithAI({
        kind: 'leave_request',
        audioBase64: payload.audioBase64,
        mimeType: payload.mimeType,
        transcriptText: payload.liveTranscript,
      });
      setType(result.data.type);
      setStartDate(result.data.startDate);
      setEndDate(result.data.endDate);
      setReason(result.data.reason);
      setAiSource(result.source);
      setVoiceTranscript(result.transcript || payload.liveTranscript || '');
      setVoiceNote(
        result.note ||
          `Solicitud interpretada por voz (${result.source === 'gemini' ? 'Gemini AI' : 'Respaldo local'}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo procesar el dictado por voz.');
    } finally {
      setVoiceBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!startDate || !endDate || endDate < startDate) {
      setError('La fecha de fin debe ser igual o posterior a la fecha de inicio.');
      return;
    }
    if (dayStats.businessDays <= 0) {
      setError('El rango elegido solo contiene fines de semana o feriados oficiales.');
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        type,
        startDate,
        endDate,
        businessDaysCount: dayStats.businessDays,
        reason: reason.trim() || `${type} programado`,
        voiceTranscript: voiceTranscript || undefined,
        aiSource,
      });
      setReason('');
      setVoiceTranscript('');
      setVoiceNote('');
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
      aria-label="Solicitar vacaciones o permiso"
    >
      <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[#DFE1E6] dark:border-[#38414A]">
          <div>
            <h2 className="text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              Vacaciones y permisos
            </h2>
            <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
              Aprobador: {profile.chapterLead} ({profile.chapter})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-md text-[#5E6C84] dark:text-[#8C9BAB] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A]"
            aria-label="Cerrar modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
          <VoiceCaptureBar
            label="Solicita por voz con IA"
            hint='Ej: "Pido vacaciones del 12 al 16 de octubre por viaje familiar"'
            busy={voiceBusy}
            onAudioCaptured={handleVoiceCaptured}
          />

          {voiceTranscript && (
            <div className="rounded-lg border border-[#0052CC]/25 bg-[#0052CC]/5 dark:bg-[#579DFF]/10 px-3 py-2 text-xs">
              <p className="text-[#172B4D] dark:text-[#B6C2CF]">“{voiceTranscript}”</p>
              {voiceNote && (
                <p className="mt-0.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">{voiceNote}</p>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
              Tipo de solicitud
            </label>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {LEAVE_TYPES.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setType(item)}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium min-h-[44px] transition ${
                    type === item
                      ? 'border-[#0052CC] dark:border-[#579DFF] bg-[#0052CC]/8 dark:bg-[#579DFF]/15 text-[#0052CC] dark:text-[#579DFF]'
                      : 'border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] text-[#5E6C84] dark:text-[#8C9BAB]'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                Fecha inicio
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => {
                  const next = e.target.value;
                  setStartDate(next);
                  if (endDate < next) setEndDate(next);
                }}
                className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-3 py-2 text-sm font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF] min-h-[44px]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                Fecha fin
              </label>
              <input
                type="date"
                required
                min={startDate}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-3 py-2 text-sm font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF] min-h-[44px]"
              />
            </div>
          </div>

          {/* Automatic business-day & holiday exclusion preview */}
          <div className="rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3.5 py-3 text-xs space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                <CalendarDays className="h-3.5 w-3.5 text-[#0052CC] dark:text-[#579DFF]" />
                Días hábiles a registrar en reporte
              </span>
              <span className="font-mono text-sm font-semibold tabular-nums text-[#0052CC] dark:text-[#579DFF]">
                {dayStats.businessDays} {dayStats.businessDays === 1 ? 'día hábil' : 'días hábiles'}
              </span>
            </div>
            <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
              Al aprobarse, se autocompletará en el reporte mensual de RR.HH. y en el calendario.
            </p>
            {dayStats.skippedHolidays.length > 0 && (
              <p className="text-[11px] text-[#00875A] dark:text-[#4BCE97]">
                Feriados excluidos automáticamente:{' '}
                {dayStats.skippedHolidays
                  .map((h) => `${formatIsoToDisplayDate(h.date)} (${h.name})`)
                  .join(', ')}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
              Motivo o comentario
            </label>
            <textarea
              rows={2}
              maxLength={240}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ej: Vacaciones coordinadas con el squad"
              className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] px-3 py-2 text-sm text-[#172B4D] dark:text-[#B6C2CF]"
            />
          </div>

          {error && (
            <div className="rounded-md border border-[#DE350B]/40 bg-[#DE350B]/5 dark:bg-[#F87168]/10 px-3 py-2 text-xs text-[#DE350B] dark:text-[#F87168]">
              {error}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2 border-t border-[#DFE1E6] dark:border-[#38414A]">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto rounded-lg border border-[#DFE1E6] dark:border-[#38414A] px-4 py-2.5 text-sm font-medium text-[#5E6C84] dark:text-[#8C9BAB] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] min-h-[46px]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || dayStats.businessDays <= 0}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-[#00875A] dark:bg-[#4BCE97] px-5 py-2.5 text-sm font-semibold text-white dark:text-[#1D2125] disabled:opacity-50 hover:opacity-95 transition min-h-[46px]"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Enviar a {profile.chapterLead.split(' ')[0]}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
