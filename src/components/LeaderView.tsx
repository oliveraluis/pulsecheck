import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Loader2,
  Lock,
  MessageSquareWarning,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { fetchTeamSummaryWithAI } from '../lib/aiClient';
import {
  canApproveAdjustment,
  inferRequesterRole,
  requesterRoleLabel,
  type ApproverContext,
} from '../lib/approvals';
import type { AdjustmentRequest, TeamMember, TeamSummaryResponse } from '../types';

interface LeaderViewProps {
  members: TeamMember[];
  adjustments: AdjustmentRequest[];
  approver: ApproverContext;
  onReview: (request: AdjustmentRequest, decision: 'aprobado' | 'observado', note: string) => Promise<void>;
}

export const LeaderView: React.FC<LeaderViewProps> = ({
  members,
  adjustments,
  approver,
  onReview,
}) => {
  const [aiSummary, setAiSummary] = useState<TeamSummaryResponse | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [observeTarget, setObserveTarget] = useState<string | null>(null);
  const [observeNote, setObserveNote] = useState('');

  const pendingRequests = useMemo(
    () => adjustments.filter((a) => a.status === 'pendiente'),
    [adjustments]
  );

  const metrics = useMemo(() => {
    const active = members.filter((m) => m.status === 'en_jornada').length;
    const finished = members.filter((m) => m.status === 'finalizado').length;
    const totalHours = members.reduce((sum, m) => sum + Number(m.weeklyHours || 0), 0);
    const over44 = members.filter((m) => m.weeklyHours > 44).length;
    return { active, finished, totalHours, over44 };
  }, [members]);

  const loadSummary = useCallback(async () => {
    if (members.length === 0) return;
    setLoadingAi(true);
    try {
      const res = await fetchTeamSummaryWithAI({
        members: members.map((m) => ({
          name: m.displayName,
          weeklyHours: m.weeklyHours,
          status: m.status,
          clientName: m.clientName,
          siteLabel: m.currentSiteLabel,
        })),
        pendingAdjustments: pendingRequests.length,
      });
      setAiSummary(res);
    } catch {
      // Keep UI functional with silent fallback message
      setAiSummary({
        summary: `${metrics.over44} consultores superaron las 44h esta semana. ${pendingRequests.length} solicitudes pendientes de revisión.`,
        highlights: ['Revisa la bandeja de aprobaciones antes del cierre semanal.'],
        source: 'local_fallback',
      });
    } finally {
      setLoadingAi(false);
    }
  }, [members, pendingRequests.length, metrics.over44]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleDecision = async (req: AdjustmentRequest, decision: 'aprobado' | 'observado') => {
    setBusyId(req.id);
    try {
      await onReview(
        req,
        decision,
        decision === 'observado' ? observeNote.trim() || 'Precisar sustento o evidencia del cliente.' : 'Aprobado conforme.'
      );
      setObserveTarget(null);
      setObserveNote('');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Compact AI Team Summary */}
      <section className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0052CC] dark:text-[#579DFF]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Resumen IA del Equipo</span>
              {aiSummary && (
                <>
                  <span aria-hidden="true" className="text-[#5E6C84] dark:text-[#8C9BAB]">·</span>
                  <span className="font-normal text-[#5E6C84] dark:text-[#8C9BAB]">
                    {aiSummary.source === 'gemini' ? 'Gemini AI' : 'Respaldo local'}
                  </span>
                </>
              )}
            </div>
            {loadingAi && !aiSummary ? (
              <div className="h-5 w-80 max-w-full rounded bg-[#F4F5F7] dark:bg-[#1D2125] animate-pulse" />
            ) : (
              <>
                <p className="text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                  {aiSummary?.summary || 'Agrega colaboradores o carga los datos demo para generar insights.'}
                </p>
                {aiSummary?.highlights && aiSummary.highlights.length > 0 && (
                  <ul className="pt-1 space-y-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                    {aiSummary.highlights.map((item, idx) => (
                      <li key={idx}>— {item}</li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
          <button
            type="button"
            disabled={loadingAi || members.length === 0}
            onClick={loadSummary}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition whitespace-nowrap shrink-0 self-start"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingAi ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        </div>
      </section>

      {/* Compact KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-4">
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">En jornada</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#00875A] dark:text-[#4BCE97]">
            {metrics.active}
          </p>
        </div>
        <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-4">
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Finalizados</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
            {metrics.finished}
          </p>
        </div>
        <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-4">
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Horas equipo (sem.)</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
            {metrics.totalHours.toFixed(1)}h
          </p>
        </div>
        <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-4">
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Pendientes</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#FF991F] dark:text-[#F5CD47]">
            {pendingRequests.length}
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Live Team Status + Clean Progress Bars vs 44h */}
        <section className="lg:col-span-7 rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#DFE1E6] dark:border-[#38414A]">
            <div>
              <h2 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                Estado en vivo de mi equipo
              </h2>
              <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                Progreso semanal respecto al umbral de 44h.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
              {members.length} consultores
            </span>
          </div>

          <div className="divide-y divide-[#DFE1E6] dark:divide-[#38414A]">
            {members.map((m) => {
              const pct = Math.min(100, Math.round((m.weeklyHours / 48) * 100));
              const isOver = m.weeklyHours > 44;
              return (
                <div key={m.id} className="px-6 py-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                        <span className="truncate">{m.displayName}</span>
                        <span className="text-xs font-normal text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                          · {m.roleTitle}
                        </span>
                      </div>
                      <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                        {m.clientName} · {m.currentSiteLabel} · Últ. entrada {m.lastCheckInDisplay || '—'}
                      </p>
                    </div>
                    <div className="flex items-center gap-4 shrink-0 text-xs">
                      <span
                        className={
                          m.status === 'en_jornada'
                            ? 'font-medium text-[#00875A] dark:text-[#4BCE97]'
                            : 'text-[#5E6C84] dark:text-[#8C9BAB]'
                        }
                      >
                        {m.status === 'en_jornada' ? 'En jornada' : m.status === 'finalizado' ? 'Finalizado' : 'Pendiente'}
                      </span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          isOver
                            ? 'text-[#DE350B] dark:text-[#F87168]'
                            : 'text-[#172B4D] dark:text-[#B6C2CF]'
                        }`}
                      >
                        {m.weeklyHours.toFixed(1)}h / 44h
                      </span>
                    </div>
                  </div>

                  {/* Clean horizontal progress bar */}
                  <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#EBECF0] dark:bg-[#2C333A] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isOver
                          ? 'bg-[#DE350B] dark:bg-[#F87168]'
                          : 'bg-[#0052CC] dark:bg-[#579DFF]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Approvals Inbox */}
        <section className="lg:col-span-5 rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#DFE1E6] dark:border-[#38414A]">
            <div>
              <h2 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                Bandeja de aprobaciones
              </h2>
              <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                Nadie se auto-aprueba. RR.HH. escala al Admin Maestro (Gerente de Servicio).
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
              {pendingRequests.length} pend.
            </span>
          </div>

          {adjustments.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <Check className="mx-auto h-6 w-6 text-[#00875A] dark:text-[#4BCE97]" />
              <p className="mt-2 text-sm text-[#5E6C84] dark:text-[#8C9BAB]">
                Sin solicitudes registradas.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#DFE1E6] dark:divide-[#38414A]">
              {adjustments.slice(0, 12).map((req) => {
                const isPending = req.status === 'pendiente';
                const isObserving = observeTarget === req.id;
                const reqRole = inferRequesterRole(req, members);
                const perm = canApproveAdjustment(req, approver, members);
                return (
                  <div key={req.id} className="px-6 py-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                          {req.memberName}{' '}
                          <span className="text-xs font-normal text-[#5E6C84] dark:text-[#8C9BAB]">
                            · {requesterRoleLabel(reqRole)}
                          </span>
                        </p>
                        <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                          {req.categoria} ·{' '}
                          <span className="font-mono tabular-nums">
                            {req.fecha} {req.horaAjustada}
                          </span>
                        </p>
                      </div>
                      <span
                        className={`text-xs font-medium shrink-0 ${
                          req.status === 'aprobado'
                            ? 'text-[#00875A] dark:text-[#4BCE97]'
                            : req.status === 'observado'
                              ? 'text-[#DE350B] dark:text-[#F87168]'
                              : 'text-[#FF991F] dark:text-[#F5CD47]'
                        }`}
                      >
                        {req.status === 'aprobado'
                          ? 'Aprobado'
                          : req.status === 'observado'
                            ? 'Observado'
                            : 'Pendiente'}
                      </span>
                    </div>

                    <p className="text-xs text-[#172B4D] dark:text-[#B6C2CF] leading-relaxed">
                      {req.motivo}
                    </p>
                    <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                      Motor: {req.aiSource === 'gemini' ? 'Gemini AI' : 'Respaldo local'} · ID{' '}
                      <span className="font-mono">{req.anonymizedId}</span>
                    </p>

                    {!isPending && (req.reviewNote || req.reviewedByName) && (
                      <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] pt-1">
                        {req.reviewedByName ? `Revisado por ${req.reviewedByName}` : 'Nota de revisión'}
                        {req.reviewNote ? ` · ${req.reviewNote}` : ''}
                      </p>
                    )}

                    {isPending && perm.allowed && (
                      <div className="pt-1 space-y-2">
                        {isObserving ? (
                          <div className="space-y-2">
                            <input
                              type="text"
                              value={observeNote}
                              onChange={(e) => setObserveNote(e.target.value)}
                              placeholder="Indica el motivo de observación…"
                              className="w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-1.5 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busyId === req.id}
                                onClick={() => handleDecision(req, 'observado')}
                                className="rounded-md bg-[#DE350B] dark:bg-[#F87168] px-3 py-1.5 text-xs font-medium text-white dark:text-[#1D2125] min-h-[36px]"
                              >
                                Confirmar observación
                              </button>
                              <button
                                type="button"
                                onClick={() => setObserveTarget(null)}
                                className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] hover:underline px-2 py-1"
                              >
                                Cancelar
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => handleDecision(req, 'aprobado')}
                              className="inline-flex items-center gap-1.5 rounded-md bg-[#00875A] dark:bg-[#4BCE97] px-3 py-1.5 text-xs font-medium text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[36px] disabled:opacity-50"
                            >
                              {busyId === req.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Check className="h-3.5 w-3.5" />
                              )}
                              Aprobar
                            </button>
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => setObserveTarget(req.id)}
                              className="inline-flex items-center gap-1.5 rounded-md border border-[#DFE1E6] dark:border-[#38414A] px-3 py-1.5 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition min-h-[36px]"
                            >
                              <MessageSquareWarning className="h-3.5 w-3.5 text-[#DE350B] dark:text-[#F87168]" />
                              Observar
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {isPending && !perm.allowed && (
                      <p className="inline-flex items-start gap-1.5 text-xs text-[#5E6C84] dark:text-[#8C9BAB] pt-0.5">
                        {perm.reason?.includes('auto-aprobar') || perm.reason?.includes('Admin Maestro') ? (
                          <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#FF991F] dark:text-[#F5CD47]" />
                        ) : (
                          <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        )}
                        <span>{perm.reason || 'Pendiente de un aprobador autorizado.'}</span>
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
