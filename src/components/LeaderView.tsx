import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  Check,
  ChevronDown,
  Loader2,
  Lock,
  MessageSquareWarning,
  Mic,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { fetchTeamSummaryWithAI } from '../lib/aiClient';
import {
  canApproveAdjustment,
  inferRequesterRole,
  requesterRoleLabel,
  type ApproverContext,
} from '../lib/approvals';
import { formatIsoToDisplayDate } from '../lib/timesheetEngine';
import type { AdjustmentRequest, LeaveRequest, TeamMember, TeamSummaryResponse } from '../types';

interface LeaderViewProps {
  members: TeamMember[];
  adjustments: AdjustmentRequest[];
  leaves?: LeaveRequest[];
  approver: ApproverContext;
  onReview: (request: AdjustmentRequest, decision: 'aprobado' | 'observado', note: string) => Promise<void>;
  onReviewLeave?: (leave: LeaveRequest, decision: 'aprobado' | 'observado', note: string) => Promise<void>;
}

type TeamFilter = 'todos' | 'en_jornada' | 'sobrecarga';
type InboxTab = 'todos' | 'ajustes' | 'vacaciones';

const INITIAL_VISIBLE_MEMBERS = 5;

const PROGRESS_WIDTH_STEPS = [
  'w-0',
  'w-[5%]',
  'w-[10%]',
  'w-[15%]',
  'w-[20%]',
  'w-[25%]',
  'w-[30%]',
  'w-[35%]',
  'w-[40%]',
  'w-[45%]',
  'w-[50%]',
  'w-[55%]',
  'w-[60%]',
  'w-[65%]',
  'w-[70%]',
  'w-[75%]',
  'w-[80%]',
  'w-[85%]',
  'w-[90%]',
  'w-[95%]',
  'w-full',
] as const;

function progressWidthClass(pct: number): string {
  const clamped = Math.max(0, Math.min(100, Math.round(pct / 5) * 5));
  return PROGRESS_WIDTH_STEPS[clamped / 5] || 'w-0';
}

export const LeaderView: React.FC<LeaderViewProps> = ({
  members,
  adjustments,
  leaves = [],
  approver,
  onReview,
  onReviewLeave,
}) => {
  const [aiSummary, setAiSummary] = useState<TeamSummaryResponse | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);
  const [mobileAiOpen, setMobileAiOpen] = useState(false);

  const [inboxTab, setInboxTab] = useState<InboxTab>('todos');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [observeTarget, setObserveTarget] = useState<string | null>(null);
  const [observeNote, setObserveNote] = useState('');

  const [teamSearch, setTeamSearch] = useState('');
  const [teamFilter, setTeamFilter] = useState<TeamFilter>('todos');
  const [visibleMembersCount, setVisibleMembersCount] = useState(INITIAL_VISIBLE_MEMBERS);

  const pendingRequests = useMemo(
    () => adjustments.filter((a) => a.status === 'pendiente'),
    [adjustments]
  );

  const pendingLeaves = useMemo(
    () => leaves.filter((l) => l.status === 'pendiente'),
    [leaves]
  );

  const totalPendingCount = pendingRequests.length + pendingLeaves.length;

  const metrics = useMemo(() => {
    const active = members.filter((m) => m.status === 'en_jornada').length;
    const finished = members.filter((m) => m.status === 'finalizado').length;
    const totalHours = members.reduce((sum, m) => sum + Number(m.weeklyHours || 0), 0);
    const over44 = members.filter((m) => m.weeklyHours > 44).length;
    return { active, finished, totalHours, over44 };
  }, [members]);

  const filteredMembers = useMemo(() => {
    const term = teamSearch.trim().toLowerCase();
    return members.filter((m) => {
      if (teamFilter === 'en_jornada' && m.status !== 'en_jornada') return false;
      if (teamFilter === 'sobrecarga' && m.weeklyHours <= 44) return false;
      if (!term) return true;
      return (
        m.displayName.toLowerCase().includes(term) ||
        m.clientName.toLowerCase().includes(term) ||
        m.currentSiteLabel.toLowerCase().includes(term) ||
        m.roleTitle.toLowerCase().includes(term)
      );
    });
  }, [members, teamSearch, teamFilter]);

  useEffect(() => {
    setVisibleMembersCount(INITIAL_VISIBLE_MEMBERS);
  }, [teamSearch, teamFilter]);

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
        decision === 'observado'
          ? observeNote.trim() || 'Precisar sustento o evidencia del cliente.'
          : 'Aprobado conforme.'
      );
      setObserveTarget(null);
      setObserveNote('');
    } finally {
      setBusyId(null);
    }
  };

  const handleLeaveDecision = async (leave: LeaveRequest, decision: 'aprobado' | 'observado') => {
    if (!onReviewLeave) return;
    setBusyId(leave.id);
    try {
      await onReviewLeave(
        leave,
        decision,
        decision === 'observado'
          ? observeNote.trim() || 'Coordinar fechas con el squad antes de aprobar.'
          : 'Aprobado por Chapter Lead.'
      );
      setObserveTarget(null);
      setObserveNote('');
    } finally {
      setBusyId(null);
    }
  };

  const visibleMembers = filteredMembers.slice(0, visibleMembersCount);
  const remainingMembersCount = Math.max(0, filteredMembers.length - visibleMembers.length);

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Desktop AI Summary (always visible on md+, collapsed toggle on mobile so Approvals stay first) */}
      <section className="hidden md:block rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-6">
        <div className="flex items-start justify-between gap-4">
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
            className="inline-flex items-center gap-1.5 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition whitespace-nowrap shrink-0 self-start min-h-[38px]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingAi ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        </div>
      </section>

      {/* Compact KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-3.5 sm:p-4">
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">En jornada</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#00875A] dark:text-[#4BCE97]">
            {metrics.active}
          </p>
        </div>
        <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-3.5 sm:p-4">
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Pendientes</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#FF991F] dark:text-[#F5CD47]">
            {totalPendingCount}
          </p>
        </div>
        <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-3.5 sm:p-4">
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Horas equipo (sem.)</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
            {metrics.totalHours.toFixed(1)}h
          </p>
        </div>
        <div className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] p-3.5 sm:p-4">
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">Finalizados</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#172B4D] dark:text-[#B6C2CF]">
            {metrics.finished}
          </p>
        </div>
      </section>

      {/* Main Grid: Approvals FIRST on mobile (order-1), Team Search SECOND on mobile (order-2); 2-col desktop preserves Team left + Approvals right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
        {/* Approvals Inbox — Priority #1 on Mobile */}
        <section className="order-1 lg:order-2 lg:col-span-5 rounded-2xl sm:rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] overflow-hidden">
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#DFE1E6] dark:border-[#38414A] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                  Bandeja de aprobaciones
                </h2>
                <p className="hidden sm:block text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                  Justificaciones y vacaciones/permisos del chapter. Nadie se auto-aprueba.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                {totalPendingCount} pend.
              </span>
            </div>

            <div className="grid grid-cols-3 rounded-lg bg-[#F4F5F7] dark:bg-[#1D2125] p-1 border border-[#DFE1E6] dark:border-[#38414A]">
              {(
                [
                  { id: 'todos', label: `Todos (${totalPendingCount})` },
                  { id: 'ajustes', label: `Ajustes (${pendingRequests.length})` },
                  { id: 'vacaciones', label: `Vacac. (${pendingLeaves.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInboxTab(tab.id)}
                  className={`px-2 py-1.5 text-[11px] font-medium rounded-md transition whitespace-nowrap min-h-[34px] ${
                    inboxTab === tab.id
                      ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#172B4D] dark:text-[#B6C2CF] shadow-xs'
                      : 'text-[#5E6C84] dark:text-[#8C9BAB]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {((inboxTab === 'todos' && adjustments.length === 0 && leaves.length === 0) ||
            (inboxTab === 'ajustes' && adjustments.length === 0) ||
            (inboxTab === 'vacaciones' && leaves.length === 0)) ? (
            <div className="px-5 py-8 text-center">
              <Check className="mx-auto h-6 w-6 text-[#00875A] dark:text-[#4BCE97]" />
              <p className="mt-2 text-sm text-[#5E6C84] dark:text-[#8C9BAB]">
                Sin solicitudes en esta bandeja.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#DFE1E6] dark:divide-[#38414A]">
              {/* Vacation & Leave Requests */}
              {(inboxTab === 'todos' || inboxTab === 'vacaciones') &&
                leaves.slice(0, 10).map((leave) => {
                  const isPending = leave.status === 'pendiente';
                  const isObserving = observeTarget === leave.id;
                  const perm = canApproveAdjustment(leave, approver, members);
                  return (
                    <div key={leave.id} className="px-4 sm:px-6 py-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF] truncate flex items-center gap-1.5">
                            <CalendarDays className="h-3.5 w-3.5 text-[#00875A] dark:text-[#4BCE97] shrink-0" />
                            <span className="truncate">{leave.memberName}</span>
                          </p>
                          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                            {leave.type} ·{' '}
                            <span className="font-mono tabular-nums">
                              {formatIsoToDisplayDate(leave.startDate)} → {formatIsoToDisplayDate(leave.endDate)}
                            </span>{' '}
                            ({leave.businessDaysCount}d háb.)
                          </p>
                          <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                            {leave.chapter} · {leave.squad}
                            {leave.voiceTranscript ? ' · Dictado por voz' : ''}
                          </p>
                        </div>
                        <span
                          className={`text-xs font-medium shrink-0 ${
                            leave.status === 'aprobado'
                              ? 'text-[#00875A] dark:text-[#4BCE97]'
                              : leave.status === 'observado'
                                ? 'text-[#DE350B] dark:text-[#F87168]'
                                : 'text-[#FF991F] dark:text-[#F5CD47]'
                          }`}
                        >
                          {leave.status === 'aprobado'
                            ? 'Aprobada'
                            : leave.status === 'observado'
                              ? 'Observada'
                              : 'Pendiente'}
                        </span>
                      </div>

                      <p className="text-xs text-[#172B4D] dark:text-[#B6C2CF] leading-relaxed flex items-start gap-1.5">
                        {leave.voiceTranscript && (
                          <Mic className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#0052CC] dark:text-[#579DFF]" />
                        )}
                        <span>{leave.reason}</span>
                      </p>

                      {!isPending && (leave.reviewNote || leave.reviewedByName) && (
                        <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] pt-0.5">
                          {leave.reviewedByName ? `Revisado por ${leave.reviewedByName}` : 'Nota de revisión'}
                          {leave.reviewNote ? ` · ${leave.reviewNote}` : ''}
                        </p>
                      )}

                      {isPending && perm.allowed && onReviewLeave && (
                        <div className="pt-1 space-y-2">
                          {isObserving ? (
                            <div className="space-y-2">
                              <input
                                type="text"
                                value={observeNote}
                                onChange={(e) => setObserveNote(e.target.value)}
                                placeholder="Indica el motivo de observación…"
                                className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2.5 text-xs text-[#172B4D] dark:text-[#B6C2CF] min-h-[44px]"
                              />
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={busyId === leave.id}
                                  onClick={() => handleLeaveDecision(leave, 'observado')}
                                  className="flex-1 sm:flex-none rounded-lg bg-[#DE350B] dark:bg-[#F87168] px-3.5 py-2 text-xs font-medium text-white dark:text-[#1D2125] min-h-[44px]"
                                >
                                  Confirmar observación
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setObserveTarget(null)}
                                  className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] hover:underline px-3 py-2 min-h-[44px]"
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busyId === leave.id}
                                onClick={() => handleLeaveDecision(leave, 'aprobado')}
                                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#00875A] dark:bg-[#4BCE97] px-3.5 py-2 text-xs font-medium text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[44px] sm:min-h-[38px] disabled:opacity-50"
                              >
                                {busyId === leave.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Check className="h-3.5 w-3.5" />
                                )}
                                Aprobar
                              </button>
                              <button
                                type="button"
                                disabled={busyId === leave.id}
                                onClick={() => setObserveTarget(leave.id)}
                                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] px-3.5 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition min-h-[44px] sm:min-h-[38px]"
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
                          <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#FF991F] dark:text-[#F5CD47]" />
                          <span>{perm.reason || 'Pendiente de un aprobador autorizado.'}</span>
                        </p>
                      )}
                    </div>
                  );
                })}

              {/* Attendance Adjustment Requests */}
              {(inboxTab === 'todos' || inboxTab === 'ajustes') &&
                adjustments.slice(0, 12).map((req) => {
                const isPending = req.status === 'pendiente';
                const isObserving = observeTarget === req.id;
                const reqRole = inferRequesterRole(req, members);
                const perm = canApproveAdjustment(req, approver, members);
                return (
                  <div key={req.id} className="px-4 sm:px-6 py-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF] truncate">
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
                    <p className="hidden sm:block text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                      Motor: {req.aiSource === 'gemini' ? 'Gemini AI' : 'Respaldo local'} · ID{' '}
                      <span className="font-mono">{req.anonymizedId}</span>
                    </p>

                    {!isPending && (req.reviewNote || req.reviewedByName) && (
                      <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] pt-0.5">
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
                              className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2.5 text-xs text-[#172B4D] dark:text-[#B6C2CF] min-h-[44px]"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busyId === req.id}
                                onClick={() => handleDecision(req, 'observado')}
                                className="flex-1 sm:flex-none rounded-lg bg-[#DE350B] dark:bg-[#F87168] px-3.5 py-2 text-xs font-medium text-white dark:text-[#1D2125] min-h-[44px]"
                              >
                                Confirmar observación
                              </button>
                              <button
                                type="button"
                                onClick={() => setObserveTarget(null)}
                                className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] hover:underline px-3 py-2 min-h-[44px]"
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
                              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#00875A] dark:bg-[#4BCE97] px-3.5 py-2 text-xs font-medium text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[44px] sm:min-h-[38px] disabled:opacity-50"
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
                              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] px-3.5 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition min-h-[44px] sm:min-h-[38px]"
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

        {/* Searchable Live Team Status — Scales cleanly to N consultants */}
        <section className="order-2 lg:order-1 lg:col-span-7 rounded-2xl sm:rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-[#DFE1E6] dark:border-[#38414A] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                  Estado de mi equipo
                </h2>
                <p className="hidden sm:block text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
                  Progreso semanal respecto al umbral de 44h.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                {filteredMembers.length}/{members.length} consultores
              </span>
            </div>

            {/* Instant Search + Filter bar */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-[#5E6C84] dark:text-[#8C9BAB] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={teamSearch}
                  onChange={(e) => setTeamSearch(e.target.value)}
                  placeholder="Buscar consultor, cliente o sede…"
                  className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] pl-9 pr-9 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF] min-h-[44px] sm:min-h-[38px] focus:bg-[#FFFFFF] dark:focus:bg-[#22272B]"
                />
                {teamSearch && (
                  <button
                    type="button"
                    onClick={() => setTeamSearch('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-[#5E6C84] dark:text-[#8C9BAB]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 sm:inline-flex items-center rounded-lg bg-[#F4F5F7] dark:bg-[#1D2125] p-1 border border-[#DFE1E6] dark:border-[#38414A]">
                {(
                  [
                    { id: 'todos', label: 'Todos' },
                    { id: 'en_jornada', label: 'En jornada' },
                    { id: 'sobrecarga', label: '>44h' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTeamFilter(tab.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap min-h-[36px] sm:min-h-[30px] ${
                      teamFilter === tab.id
                        ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#172B4D] dark:text-[#B6C2CF] shadow-xs'
                        : 'text-[#5E6C84] dark:text-[#8C9BAB]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {visibleMembers.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
              No se encontraron consultores con ese filtro.
            </div>
          ) : (
            <div className="divide-y divide-[#DFE1E6] dark:divide-[#38414A]">
              {visibleMembers.map((m) => {
                const pct = Math.min(100, Math.round((m.weeklyHours / 48) * 100));
                const isOver = m.weeklyHours > 44;
                return (
                  <div key={m.id} className="px-4 sm:px-6 py-3.5 sm:py-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                          <span className="truncate">{m.displayName}</span>
                          <span className="hidden sm:inline text-xs font-normal text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                            · {m.roleTitle}
                          </span>
                        </div>
                        <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5 truncate">
                          {m.clientName} · {m.currentSiteLabel}
                          {m.lastCheckInDisplay ? ` · ${m.lastCheckInDisplay}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 text-xs">
                        <span
                          className={
                            m.status === 'en_jornada'
                              ? 'font-medium text-[#00875A] dark:text-[#4BCE97]'
                              : 'text-[#5E6C84] dark:text-[#8C9BAB]'
                          }
                        >
                          {m.status === 'en_jornada'
                            ? 'En jornada'
                            : m.status === 'finalizado'
                              ? 'Finalizado'
                              : 'Pendiente'}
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

                    <div className="mt-2 h-1.5 w-full rounded-full bg-[#EBECF0] dark:bg-[#2C333A] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${progressWidthClass(pct)} ${
                          isOver
                            ? 'bg-[#DE350B] dark:bg-[#F87168]'
                            : 'bg-[#0052CC] dark:bg-[#579DFF]'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}

              {remainingMembersCount > 0 && (
                <button
                  type="button"
                  onClick={() => setVisibleMembersCount((c) => c + 10)}
                  className="w-full py-3 px-4 text-xs font-medium text-[#0052CC] dark:text-[#579DFF] flex items-center justify-center gap-1 min-h-[44px] hover:bg-[#F4F5F7]/60 dark:hover:bg-[#2C333A]/50 transition"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                  Ver {Math.min(remainingMembersCount, 10)} consultores más ({remainingMembersCount} restantes)
                </button>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Collapsible Mobile AI Summary (below Approvals & Team Search) */}
      <section className="md:hidden rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] overflow-hidden">
        <button
          type="button"
          onClick={() => setMobileAiOpen((prev) => !prev)}
          className="w-full flex items-center justify-between gap-2 px-4 py-3.5 text-left min-h-[48px]"
        >
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#0052CC] dark:text-[#579DFF]">
            <Sparkles className="h-3.5 w-3.5" />
            Resumen IA del equipo
          </span>
          <ChevronDown
            className={`h-4 w-4 text-[#5E6C84] dark:text-[#8C9BAB] transition-transform ${
              mobileAiOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
        {mobileAiOpen && (
          <div className="px-4 pb-4 pt-1 border-t border-[#DFE1E6] dark:border-[#38414A] space-y-2">
            <p className="text-xs text-[#172B4D] dark:text-[#B6C2CF] leading-relaxed">
              {aiSummary?.summary || 'Sin resumen disponible aún.'}
            </p>
            {aiSummary?.highlights && aiSummary.highlights.length > 0 && (
              <ul className="space-y-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                {aiSummary.highlights.map((item, idx) => (
                  <li key={idx}>— {item}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
