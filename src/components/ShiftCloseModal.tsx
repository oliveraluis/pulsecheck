import React, { useEffect, useMemo, useState } from 'react';
import { Check, Clock, Minus, Plus, Trash2, X } from 'lucide-react';
import { parseVoiceWithAI } from '../lib/aiClient';
import { formatDuration } from '../lib/firestoreService';
import {
  calculateRoundedDayHours,
  DEFAULT_ACTIVITY_CATALOG,
  formatHoursEs,
  resolveCollaboratorProfile,
  scaleActivitiesToTotalHours,
} from '../lib/timesheetEngine';
import type {
  AttendanceRecord,
  DailyActivityEntry,
  EmployeeRecord,
  RecordType,
  TeamMember,
  TenantReportConfig,
} from '../types';
import { VoiceCaptureBar } from './VoiceCaptureBar';

export interface ShiftCloseConfirmPayload {
  roundedHours: number;
  overtimeHours: number;
  dailyActivities: DailyActivityEntry[];
  voiceTranscript?: string;
}

interface ShiftCloseModalProps {
  open: boolean;
  member: TeamMember | null;
  employee?: EmployeeRecord;
  activeRecord: AttendanceRecord | null;
  reportConfig: TenantReportConfig;
  onClose: () => void;
  onConfirm: (payload: ShiftCloseConfirmPayload) => void;
}

const EDITABLE_RECORD_TYPES: RecordType[] = ['Regular', 'Horas Extras', 'Feriado Laborado'];

export const ShiftCloseModal: React.FC<ShiftCloseModalProps> = ({
  open,
  member,
  employee,
  activeRecord,
  reportConfig,
  onClose,
  onConfirm,
}) => {
  const [activities, setActivities] = useState<DailyActivityEntry[]>([]);
  const [voiceTranscript, setVoiceTranscript] = useState<string>('');
  const [voiceNote, setVoiceNote] = useState<string>('');
  const [voiceBusy, setVoiceBusy] = useState(false);

  const profile = useMemo(() => {
    if (!member) {
      return {
        chapter: 'Backend',
        chapterLead: 'Chapter Lead',
        squad: 'General',
        standardDailyHours: 8,
        defaultActivities: [] as DailyActivityEntry[],
      };
    }
    return resolveCollaboratorProfile(member, employee);
  }, [member, employee]);

  const exactDurationSeconds = useMemo(() => {
    if (!activeRecord) return 0;
    const startMs = new Date(activeRecord.checkInIso).getTime();
    return Math.max(0, Math.floor((Date.now() - startMs) / 1000));
  }, [activeRecord, open]);

  const calc = useMemo(
    () => calculateRoundedDayHours(exactDurationSeconds, profile.standardDailyHours, reportConfig),
    [exactDurationSeconds, profile.standardDailyHours, reportConfig]
  );

  useEffect(() => {
    if (!open || !member) return;
    const initial = scaleActivitiesToTotalHours(
      profile.defaultActivities,
      calc.roundedHours,
      profile.standardDailyHours,
      false
    );
    setActivities(initial);
    setVoiceTranscript('');
    setVoiceNote('');
  }, [open, member, profile, calc.roundedHours]);

  if (!open || !member || !activeRecord) return null;

  const catalog =
    reportConfig.activityCatalog.length > 0
      ? reportConfig.activityCatalog
      : DEFAULT_ACTIVITY_CATALOG;

  const totalHours = Number(
    activities.reduce((acc, item) => acc + Math.max(0, Number(item.hours) || 0), 0).toFixed(2)
  );
  const overtimeHours = Number(
    activities
      .filter((a) => a.recordType === 'Horas Extras' || a.recordType === 'Feriado Laborado')
      .reduce((acc, item) => acc + Math.max(0, Number(item.hours) || 0), 0)
      .toFixed(2)
  );
  const derivedOvertime = Math.max(
    overtimeHours,
    Math.max(0, Number((totalHours - profile.standardDailyHours).toFixed(2)))
  );

  const updateRow = (index: number, patch: Partial<DailyActivityEntry>) => {
    setActivities((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
  };

  const adjustHours = (index: number, delta: number) => {
    setActivities((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        const next = Math.max(0.5, Math.min(16, Number((row.hours + delta).toFixed(2))));
        return { ...row, hours: next };
      })
    );
  };

  const addRow = () => {
    const nextActivity =
      catalog.find((c) => !activities.some((a) => a.activity === c)) || catalog[0] || 'Desarrollo';
    setActivities((prev) => [
      ...prev,
      {
        activity: nextActivity,
        hours: 1,
        recordType: totalHours >= profile.standardDailyHours ? 'Horas Extras' : 'Regular',
        notes: nextActivity,
      },
    ]);
  };

  const removeRow = (index: number) => {
    setActivities((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== index) : prev));
  };

  const handleVoiceCaptured = async (payload: {
    audioBase64: string;
    mimeType: string;
    liveTranscript?: string;
  }) => {
    setVoiceBusy(true);
    setVoiceNote('');
    try {
      const result = await parseVoiceWithAI({
        kind: 'daily_activities',
        audioBase64: payload.audioBase64,
        mimeType: payload.mimeType,
        transcriptText: payload.liveTranscript,
        context: {
          standardDailyHours: profile.standardDailyHours,
          activityCatalog: catalog,
        },
      });
      if (result.data.activities && result.data.activities.length > 0) {
        setActivities(result.data.activities);
      }
      setVoiceTranscript(result.transcript || payload.liveTranscript || '');
      setVoiceNote(
        result.note ||
          `Actividades actualizadas por voz (${result.source === 'gemini' ? 'Gemini AI' : 'Respaldo local'}).`
      );
    } finally {
      setVoiceBusy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = activities
      .filter((a) => a.activity.trim().length > 0 && a.hours > 0)
      .map((a) => ({
        ...a,
        activity: a.activity.trim(),
        notes: a.notes.trim() || a.activity.trim(),
        hours: Math.max(0.25, Number(a.hours.toFixed(2))),
      }));

    if (cleaned.length === 0) return;

    const finalTotal = Number(cleaned.reduce((acc, a) => acc + a.hours, 0).toFixed(2));
    const finalOvertime = Number(
      Math.max(
        cleaned
          .filter((a) => a.recordType === 'Horas Extras' || a.recordType === 'Feriado Laborado')
          .reduce((acc, a) => acc + a.hours, 0),
        Math.max(0, finalTotal - profile.standardDailyHours)
      ).toFixed(2)
    );

    onConfirm({
      roundedHours: finalTotal,
      overtimeHours: finalOvertime,
      dailyActivities: cleaned,
      voiceTranscript: voiceTranscript || undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#091E42]/50 dark:bg-black/65 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Confirmar actividades y cierre de jornada"
    >
      <div className="w-full sm:max-w-xl rounded-t-2xl sm:rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[#DFE1E6] dark:border-[#38414A]">
          <div>
            <h2 className="text-base font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              Cerrar jornada y confirmar actividades
            </h2>
            <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
              {profile.chapter} · {profile.chapterLead} · {profile.squad}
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
          {/* Dual-precision summary strip */}
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] p-3.5">
            <div>
              <p className="text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                Horas para reporte RR.HH.
              </p>
              <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-[#0052CC] dark:text-[#579DFF]">
                {formatHoursEs(totalHours)} h
                {derivedOvertime > 0 && (
                  <span className="ml-1.5 text-xs font-medium text-[#FF991F] dark:text-[#F5CD47]">
                    (+{formatHoursEs(derivedOvertime)} h extra)
                  </span>
                )}
              </p>
              <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                Jornada base {profile.standardDailyHours} h · sin horas truncas
              </p>
            </div>
            <div className="border-l border-[#DFE1E6] dark:border-[#38414A] pl-3">
              <p className="text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB] flex items-center gap-1">
                <Clock className="h-3 w-3" />
                Tiempo exacto (Auditoría)
              </p>
              <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
                {formatDuration(exactDurationSeconds)}
              </p>
              <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                Entrada {activeRecord.checkInDisplay}
              </p>
            </div>
          </div>

          {/* Voice override bar */}
          <VoiceCaptureBar
            label="¿Cambió algo hoy? Díctalo por voz"
            hint='Ej: "6 horas desarrollo en API, 2 horas reuniones y 2 horas extra por pase"'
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

          {/* Pre-filled editable activities list */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                Detalle del día (prellenado con tu plantilla base)
              </p>
              <button
                type="button"
                onClick={addRow}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0052CC] dark:text-[#579DFF] hover:underline min-h-[36px] px-1"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar actividad
              </button>
            </div>

            <div className="space-y-2">
              {activities.map((entry, idx) => (
                <div
                  key={`${idx}-${entry.activity}`}
                  className="rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#1D2125] p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={catalog.includes(entry.activity) ? entry.activity : '__custom'}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val !== '__custom') {
                          updateRow(idx, {
                            activity: val,
                            notes: entry.notes === entry.activity || !entry.notes ? val : entry.notes,
                          });
                        }
                      }}
                      className="flex-1 min-w-[140px] rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#22272B] px-2.5 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] min-h-[40px]"
                    >
                      {catalog.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                      {!catalog.includes(entry.activity) && (
                        <option value="__custom">{entry.activity}</option>
                      )}
                    </select>

                    <select
                      value={entry.recordType}
                      onChange={(e) =>
                        updateRow(idx, { recordType: e.target.value as RecordType })
                      }
                      className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#22272B] px-2.5 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF] min-h-[40px]"
                    >
                      {EDITABLE_RECORD_TYPES.map((rt) => (
                        <option key={rt} value={rt}>
                          {rt}
                        </option>
                      ))}
                    </select>

                    <div className="inline-flex items-center rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#22272B]">
                      <button
                        type="button"
                        onClick={() => adjustHours(idx, -0.5)}
                        className="min-h-[40px] min-w-[36px] flex items-center justify-center text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF]"
                        aria-label="Restar 0.5 horas"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="px-2 font-mono text-xs font-semibold tabular-nums text-[#172B4D] dark:text-[#B6C2CF] min-w-[44px] text-center">
                        {formatHoursEs(entry.hours)} h
                      </span>
                      <button
                        type="button"
                        onClick={() => adjustHours(idx, 0.5)}
                        className="min-h-[40px] min-w-[36px] flex items-center justify-center text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#B6C2CF]"
                        aria-label="Sumar 0.5 horas"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {activities.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRow(idx)}
                        className="min-h-[40px] min-w-[36px] flex items-center justify-center rounded-md text-[#5E6C84] hover:text-[#DE350B] dark:text-[#8C9BAB] dark:hover:text-[#F87168]"
                        aria-label="Eliminar actividad"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    value={entry.notes}
                    onChange={(e) => updateRow(idx, { notes: e.target.value })}
                    maxLength={140}
                    placeholder="Observación o comentario (opcional)"
                    className="w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2.5 py-1.5 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
                  />
                </div>
              ))}
            </div>
          </div>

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
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-[#DE350B] dark:bg-[#F87168] px-5 py-2.5 text-sm font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[46px]"
            >
              <Check className="h-4 w-4" />
              Confirmar ({formatHoursEs(totalHours)} h) y validar salida
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
