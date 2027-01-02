import React, { useMemo, useState } from 'react';
import {
  Archive,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  GitBranch,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Server,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import {
  DEFAULT_ARD_RECORDS,
  EXTERNAL_PROVIDERS_LIST,
  ISO_STANDARD_META,
  ISO_STANDARD_ORDER,
  THREE_ENV_TUTORIAL,
  TOGAF_ADM_PHASES,
  buildArdGithubIssueMarkdown,
  buildNotebookLmTogafBundle,
  buildReleaseGithubIssueMarkdown,
  buildSingleIsoDossierMarkdown,
  getNextArdCode,
  type ArdAudience,
  type FixedEnvTutorialSpec,
} from '../lib/governanceCatalog';
import { SAAS_PLAN_ORDER, formatClientsQuota, type SaasPlanSpec } from '../lib/saasPlans';
import type {
  ArdAudienceRole,
  ArdItemStatus,
  ArdRecord,
  IsoControlRecord,
  IsoControlStatus,
  IsoStandardCode,
  LegalProviderProfile,
  ReleaseTicketEnv,
  ReleaseTicketRecord,
  ReleaseTicketStatus,
  SaasPlan,
} from '../types';

interface BackofficeArdTabProps {
  effectivePlans: Record<SaasPlan, SaasPlanSpec>;
  exchangeRate: number;
  igvRatePercent: number;
  tenantsCount: number;
  legalProvider?: LegalProviderProfile;
  isoControls: IsoControlRecord[];
  releaseTickets: ReleaseTicketRecord[];
  ardItems?: ArdRecord[];
  actorEmail?: string;
  readOnly?: boolean;
  onSaveIsoControl?: (updated: IsoControlRecord, previousStatus: IsoControlStatus) => Promise<void>;
  onSaveReleaseTicket?: (ticket: ReleaseTicketRecord, isNew: boolean) => Promise<void>;
  onSaveArdItem?: (item: ArdRecord, mode: 'create' | 'edit' | 'archive' | 'restore') => Promise<void>;
}

type GovernanceSubTab = 'ard' | 'iso' | 'releases' | 'envs';

const ENV_CHECKLIST_STORAGE_KEY = 'kaypi_three_env_checklist_v1';

const AUDIENCE_LABELS: Record<ArdAudience, string> = {
  todos: 'Todo el ARD',
  rrhh: 'Presentación RR.HH.',
  operaciones: 'Operaciones',
  arquitectura: 'Arquitectura y CI/CD',
};

const ISO_STATUS_META: Record<
  IsoControlStatus,
  { label: string; className: string }
> = {
  cumple: {
    label: 'Cumple',
    className:
      'bg-[#E3FCEF] text-[#006644] dark:bg-[#1C3329] dark:text-[#4BCE97] border border-[#00875A]/25',
  },
  en_progreso: {
    label: 'En progreso',
    className:
      'bg-[#FFFAE6] text-[#974F0C] dark:bg-[#332E1B] dark:text-[#F5CD47] border border-[#FF991F]/30',
  },
  pendiente: {
    label: 'Pendiente',
    className:
      'bg-[#F4F5F7] text-[#5E6C84] dark:bg-[#2C333A] dark:text-[#9FADBC] border border-[#DFE1E6] dark:border-[#38414A]',
  },
};

const RELEASE_STATUS_META: Record<
  ReleaseTicketStatus,
  { label: string; className: string }
> = {
  en_qa: {
    label: 'En QA',
    className:
      'bg-[#DEEBFF] text-[#0747A6] dark:bg-[#1C2B41] dark:text-[#85B8FF] border border-[#0052CC]/25',
  },
  aprobado_prod: {
    label: 'Aprobado Prod',
    className:
      'bg-[#FFFAE6] text-[#974F0C] dark:bg-[#332E1B] dark:text-[#F5CD47] border border-[#FF991F]/30',
  },
  desplegado_prod: {
    label: 'Desplegado Prod',
    className:
      'bg-[#E3FCEF] text-[#006644] dark:bg-[#1C3329] dark:text-[#4BCE97] border border-[#00875A]/25',
  },
  rollback: {
    label: 'Rollback',
    className:
      'bg-[#FFEBE6] text-[#BF2600] dark:bg-[#42221F] dark:text-[#F87168] border border-[#DE350B]/25',
  },
};

function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function isSafeHttpsUrl(value?: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function loadEnvChecklist(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(ENV_CHECKLIST_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export const BackofficeArdTab: React.FC<BackofficeArdTabProps> = ({
  effectivePlans,
  exchangeRate,
  igvRatePercent,
  tenantsCount,
  legalProvider,
  isoControls,
  releaseTickets,
  ardItems = DEFAULT_ARD_RECORDS,
  actorEmail = 'admin',
  readOnly = false,
  onSaveIsoControl,
  onSaveReleaseTicket,
  onSaveArdItem,
}) => {
  const [subTab, setSubTab] = useState<GovernanceSubTab>('iso');

  const effectiveArds = useMemo(
    () => (ardItems && ardItems.length > 0 ? ardItems : DEFAULT_ARD_RECORDS),
    [ardItems]
  );
  const activeArds = useMemo(
    () => effectiveArds.filter((a) => a.status !== 'archivado'),
    [effectiveArds]
  );
  const archivedArds = useMemo(
    () => effectiveArds.filter((a) => a.status === 'archivado'),
    [effectiveArds]
  );

  // ARD sub-view state
  const [audience, setAudience] = useState<ArdAudience>('todos');
  const [ardStatusTab, setArdStatusTab] = useState<ArdItemStatus>('activo');
  const [search, setSearch] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({
    multi_consultora_dni: true,
    promocion_qa_prod_cicd: true,
    gobierno_iso_togaf_notebooklm: true,
  });

  // ARD Create / Edit form state (100% autonomous — zero AI dependency)
  const [showArdForm, setShowArdForm] = useState(false);
  const [editingArdId, setEditingArdId] = useState<string | null>(null);
  const [ardCode, setArdCode] = useState('');
  const [ardTitle, setArdTitle] = useState('');
  const [ardAudience, setArdAudience] = useState<ArdAudienceRole>('operaciones');
  const [ardTogafPhase, setArdTogafPhase] = useState<string>(TOGAF_ADM_PHASES[1]);
  const [ardIsoStandards, setArdIsoStandards] = useState<IsoStandardCode[]>(['ISO_9001']);
  const [ardProviders, setArdProviders] = useState<string[]>(['Firebase (Firestore Rules & Auth)']);
  const [ardScenario, setArdScenario] = useState('');
  const [ardSolution, setArdSolution] = useState('');
  const [ardHrBenefit, setArdHrBenefit] = useState('');
  const [ardTechnicalBacking, setArdTechnicalBacking] = useState('');
  const [savingArd, setSavingArd] = useState(false);
  const [ardFormError, setArdFormError] = useState('');
  const [copiedArdId, setCopiedArdId] = useState<string | null>(null);
  const [archivingArdId, setArchivingArdId] = useState<string | null>(null);

  // Isolated ISO sub-view state (always 100% isolated per ISO standard)
  const [selectedIso, setSelectedIso] = useState<IsoStandardCode>('ISO_27001');
  const [isoStatusFilter, setIsoStatusFilter] = useState<'all' | IsoControlStatus>('all');
  const [editingControlId, setEditingControlId] = useState<string | null>(null);
  const [draftStatus, setDraftStatus] = useState<IsoControlStatus>('cumple');
  const [draftEvidence, setDraftEvidence] = useState('');
  const [savingIsoId, setSavingIsoId] = useState<string | null>(null);

  // Release tickets sub-view state
  const [showNewRelease, setShowNewRelease] = useState(false);
  const [relVersion, setRelVersion] = useState('v1.1.0');
  const [relTitle, setRelTitle] = useState('');
  const [relEnv, setRelEnv] = useState<ReleaseTicketEnv>('production');
  const [relStatus, setRelStatus] = useState<ReleaseTicketStatus>('en_qa');
  const [relArds, setRelArds] = useState<string[]>(['ARD-013']);
  const [relProviders, setRelProviders] = useState<string[]>([
    'Firebase (Firestore Rules & Auth)',
    'Render (Web Service & Env Vars)',
  ]);
  const [relFirebaseRules, setRelFirebaseRules] = useState(true);
  const [relEnvVars, setRelEnvVars] = useState(false);
  const [relIssueUrl, setRelIssueUrl] = useState('');
  const [relSummary, setRelSummary] = useState('');
  const [relRollback, setRelRollback] = useState(
    'Re-ejecutar workflow deploy-prod-tag.yml indicando el tag estable anterior.'
  );
  const [savingRelease, setSavingRelease] = useState(false);
  const [releaseError, setReleaseError] = useState('');
  const [copiedTicketId, setCopiedTicketId] = useState<string | null>(null);

  // 3-Environment interactive tutorial state
  const [selectedEnvId, setSelectedEnvId] =
    useState<FixedEnvTutorialSpec['id']>('development');
  const [envChecklist, setEnvChecklist] = useState<Record<string, boolean>>(() =>
    loadEnvChecklist()
  );
  const [copiedValueKey, setCopiedValueKey] = useState<string | null>(null);

  // ISO summary scores per standard
  const isoScores = useMemo(() => {
    return ISO_STANDARD_ORDER.map((std) => {
      const list = isoControls.filter((c) => c.standard === std);
      const compliant = list.filter((c) => c.status === 'cumple').length;
      const inProgress = list.filter((c) => c.status === 'en_progreso').length;
      const pending = list.filter((c) => c.status === 'pendiente').length;
      const pct = list.length > 0 ? Math.round((compliant / list.length) * 100) : 0;
      return {
        standard: std,
        label: ISO_STANDARD_META[std].shortLabel,
        total: list.length,
        compliant,
        inProgress,
        pending,
        pct,
      };
    });
  }, [isoControls]);

  const activeIsoScore = useMemo(
    () => isoScores.find((s) => s.standard === selectedIso) || isoScores[0],
    [isoScores, selectedIso]
  );

  const activeIsoMeta = ISO_STANDARD_META[selectedIso];

  const isolatedIsoControls = useMemo(() => {
    return isoControls.filter((c) => {
      if (c.standard !== selectedIso) return false;
      if (isoStatusFilter !== 'all' && c.status !== isoStatusFilter) return false;
      return true;
    });
  }, [isoControls, selectedIso, isoStatusFilter]);

  const filteredCases = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = ardStatusTab === 'archivado' ? archivedArds : activeArds;
    return base.filter((item) => {
      if (audience !== 'todos' && item.audience !== audience) return false;
      if (!q) return true;
      return `${item.code} ${item.title} ${item.togafPhase} ${item.scenario} ${item.solution} ${item.hrBenefit} ${item.technicalBacking} ${item.providers.join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [activeArds, archivedArds, ardStatusTab, audience, search]);

  const activeEnvSpec = useMemo(
    () => THREE_ENV_TUTORIAL.find((e) => e.id === selectedEnvId) || THREE_ENV_TUTORIAL[0],
    [selectedEnvId]
  );

  const totalEnvSteps = useMemo(
    () => THREE_ENV_TUTORIAL.reduce((acc, e) => acc + e.steps.length, 0),
    []
  );
  const completedEnvSteps = useMemo(
    () =>
      THREE_ENV_TUTORIAL.reduce(
        (acc, e) => acc + e.steps.filter((s) => envChecklist[s.id]).length,
        0
      ),
    [envChecklist]
  );

  const toggleEnvStep = (stepId: string) => {
    setEnvChecklist((prev) => {
      const next = { ...prev, [stepId]: !prev[stepId] };
      try {
        window.localStorage.setItem(ENV_CHECKLIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const handleCopySnippet = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedValueKey(key);
      window.setTimeout(
        () => setCopiedValueKey((prev) => (prev === key ? null : prev)),
        2000
      );
    } catch {
      // Clipboard blocked in sandbox — no alert
    }
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const expandAll = (open: boolean) => {
    const next: Record<string, boolean> = {};
    for (const c of effectiveArds) next[c.id] = open;
    setExpandedIds(next);
  };

  const openCreateArdForm = () => {
    setEditingArdId(null);
    setArdCode(getNextArdCode(effectiveArds));
    setArdTitle('');
    setArdAudience('operaciones');
    setArdTogafPhase(TOGAF_ADM_PHASES[1]);
    setArdIsoStandards(['ISO_9001']);
    setArdProviders(['Firebase (Firestore Rules & Auth)']);
    setArdScenario('');
    setArdSolution('');
    setArdHrBenefit('');
    setArdTechnicalBacking('');
    setArdFormError('');
    setShowArdForm(true);
  };

  const openEditArdForm = (item: ArdRecord) => {
    setEditingArdId(item.id);
    setArdCode(item.code);
    setArdTitle(item.title);
    setArdAudience(item.audience);
    setArdTogafPhase(item.togafPhase);
    setArdIsoStandards(item.isoStandards.length > 0 ? [...item.isoStandards] : ['ISO_9001']);
    setArdProviders(
      item.providers.length > 0 ? [...item.providers] : ['Firebase (Firestore Rules & Auth)']
    );
    setArdScenario(item.scenario);
    setArdSolution(item.solution);
    setArdHrBenefit(item.hrBenefit);
    setArdTechnicalBacking(item.technicalBacking);
    setArdFormError('');
    setShowArdForm(true);
  };

  const handleSaveArdSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveArdItem || readOnly) return;
    setArdFormError('');

    const normalizedCode = ardCode.trim().toUpperCase();
    if (!/^ARD-[0-9]{3,4}$/.test(normalizedCode)) {
      setArdFormError('El código debe tener formato ARD-015 (prefijo ARD- seguido de 3 o 4 dígitos).');
      return;
    }
    if (!editingArdId && effectiveArds.some((a) => a.code.toUpperCase() === normalizedCode)) {
      setArdFormError(`El código ${normalizedCode} ya existe en el catálogo (activo o archivado).`);
      return;
    }
    const cleanTitle = ardTitle.trim();
    if (cleanTitle.length < 4) {
      setArdFormError('Ingresa un título descriptivo (mínimo 4 caracteres).');
      return;
    }
    if (ardScenario.trim().length < 8 || ardSolution.trim().length < 8) {
      setArdFormError('Completa el escenario real y cómo lo resuelve Kaypi (mínimo 8 caracteres).');
      return;
    }
    if (ardHrBenefit.trim().length < 6 || ardTechnicalBacking.trim().length < 6) {
      setArdFormError('Completa el beneficio para RR.HH. y el respaldo técnico.');
      return;
    }
    if (ardIsoStandards.length === 0) {
      setArdFormError('Selecciona al menos una norma ISO vinculada.');
      return;
    }
    if (ardProviders.length === 0) {
      setArdFormError('Selecciona al menos un proveedor impactado.');
      return;
    }

    const existing = editingArdId ? effectiveArds.find((a) => a.id === editingArdId) : undefined;
    const nowIso = new Date().toISOString();
    const record: ArdRecord = {
      id: existing ? existing.id : `ard_${normalizedCode.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Date.now().toString(36)}`,
      code: existing ? existing.code : normalizedCode,
      audience: ardAudience,
      togafPhase: ardTogafPhase,
      isoStandards: ardIsoStandards,
      providers: ardProviders,
      title: cleanTitle.slice(0, 180),
      scenario: ardScenario.trim().slice(0, 800),
      solution: ardSolution.trim().slice(0, 800),
      hrBenefit: ardHrBenefit.trim().slice(0, 600),
      technicalBacking: ardTechnicalBacking.trim().slice(0, 600),
      status: existing ? existing.status : 'activo',
      isCustom: existing ? existing.isCustom : true,
      updatedBy: actorEmail,
      updatedAtIso: nowIso,
    };

    setSavingArd(true);
    try {
      await onSaveArdItem(record, existing ? 'edit' : 'create');
      setExpandedIds((prev) => ({ ...prev, [record.id]: true }));
      setShowArdForm(false);
      setEditingArdId(null);
    } catch (err) {
      setArdFormError(err instanceof Error ? err.message : 'No se pudo guardar el ARD.');
    } finally {
      setSavingArd(false);
    }
  };

  const handleToggleArdArchive = async (item: ArdRecord) => {
    if (!onSaveArdItem || readOnly) return;
    const nextStatus: ArdItemStatus = item.status === 'archivado' ? 'activo' : 'archivado';
    setArchivingArdId(item.id);
    try {
      await onSaveArdItem(
        {
          ...item,
          status: nextStatus,
          updatedBy: actorEmail,
          updatedAtIso: new Date().toISOString(),
        },
        nextStatus === 'archivado' ? 'archive' : 'restore'
      );
    } finally {
      setArchivingArdId(null);
    }
  };

  const handleCopyArdIssueMarkdown = async (item: ArdRecord) => {
    const md = buildArdGithubIssueMarkdown(item);
    try {
      await navigator.clipboard.writeText(md);
      setCopiedArdId(item.id);
      window.setTimeout(() => setCopiedArdId((prev) => (prev === item.id ? null : prev)), 2500);
    } catch {
      downloadTextFile(`github-issue-${item.code}.md`, md, 'text/markdown;charset=utf-8');
    }
  };

  const handleDownloadSingleIsoDossier = (std: IsoStandardCode) => {
    const md = buildSingleIsoDossierMarkdown(std, {
      legalProvider,
      isoControls,
      releaseTickets,
      tenantsCount,
      ardItems: effectiveArds,
    });
    const slug = std.toLowerCase().replace(/_/g, '-');
    downloadTextFile(
      `kaypi-dossier-${slug}-${new Date().toISOString().slice(0, 10)}.md`,
      md,
      'text/markdown;charset=utf-8'
    );
  };

  const handleDownloadNotebookLmBundle = () => {
    const md = buildNotebookLmTogafBundle({
      effectivePlans,
      exchangeRate,
      igvRatePercent,
      tenantsCount,
      legalProvider,
      isoControls,
      releaseTickets,
      ardItems: effectiveArds,
    });
    downloadTextFile(
      `kaypi-ard-iso-togaf-notebooklm-${new Date().toISOString().slice(0, 10)}.md`,
      md,
      'text/markdown;charset=utf-8'
    );
  };

  const handleDownloadPrintableHtml = () => {
    const today = new Date().toLocaleDateString('es-PE');
    const plansRows = SAAS_PLAN_ORDER.map((id) => {
      const p = effectivePlans[id];
      const price =
        p.monthlyFeeUsd === 0
          ? `Gratis (${p.trialDays || 30} días)`
          : id === 'corporativo'
            ? `$${p.monthlyFeeUsd} + $${(p.extraConsultantUsd ?? 1.5).toFixed(2)}/extra`
            : `$${p.monthlyFeeUsd}/mes`;
      return `<tr><td><strong>${p.label}</strong></td><td>${price}</td><td>${p.maxConsultants}</td><td>${formatClientsQuota(p.maxClients)}</td><td>${p.maxHrUsers} RR.HH. / ${p.maxManagers} Ger.</td></tr>`;
    }).join('');

    const isoRows = isoScores
      .map(
        (s) =>
          `<tr><td><strong>${s.label}</strong></td><td>${s.pct}% (${s.compliant}/${s.total})</td><td>${s.pending} pendiente</td><td>${ISO_STANDARD_META[s.standard].focus}</td></tr>`
      )
      .join('');

    const caseCards = activeArds
      .map(
        (c) => `
        <article class="card">
          <div class="meta"><span class="code">${c.code}</span><span class="tag">${c.togafPhase} · ${c.isoStandards.map((s) => ISO_STANDARD_META[s].shortLabel).join(', ')}</span></div>
          <h3>${c.title}</h3>
          <p><strong>Escenario:</strong> ${c.scenario}</p>
          <p><strong>Cómo lo resuelve Kaypi:</strong> ${c.solution}</p>
          <p><strong>Beneficio para RR.HH.:</strong> ${c.hrBenefit}</p>
          <p class="tech"><strong>Respaldo técnico:</strong> ${c.technicalBacking}</p>
        </article>`
      )
      .join('');

    const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>Kaypi — ARD Comercial, Multi-ISO y Gobierno (${today})</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #172B4D; margin: 0; padding: 32px; background: #fff; line-height: 1.5; }
  .wrap { max-width: 920px; margin: 0 auto; }
  header { border-bottom: 2px solid #0052CC; padding-bottom: 16px; margin-bottom: 24px; }
  h1 { margin: 0; font-size: 24px; color: #172B4D; }
  .sub { color: #5E6C84; font-size: 13px; margin-top: 4px; }
  h2 { font-size: 16px; color: #0052CC; margin-top: 28px; border-bottom: 1px solid #E4E6EB; padding-bottom: 6px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 10px; }
  th, td { border: 1px solid #DFE1E6; padding: 8px 10px; text-align: left; }
  th { background: #F4F5F7; color: #172B4D; }
  .card { border: 1px solid #DFE1E6; border-radius: 10px; padding: 14px 16px; margin-bottom: 12px; page-break-inside: avoid; }
  .card h3 { margin: 6px 0 8px; font-size: 14px; }
  .card p { margin: 4px 0; font-size: 12.5px; }
  .tech { color: #5E6C84; font-size: 11.5px; }
  .meta { display: flex; gap: 8px; font-size: 11px; }
  .code { font-family: monospace; font-weight: 700; color: #0052CC; }
  .tag { color: #5E6C84; }
  @media print { body { padding: 12px; } }
</style>
</head>
<body>
  <div class="wrap">
    <header>
      <h1>${APP_CONFIG.appName} — Arquitectura (ARD), Cumplimiento Multi-ISO y Gobierno</h1>
      <div class="sub">Tu equipo, siempre presente · Documento ejecutivo y técnico para RR.HH. · Fecha: ${today} · TC ref: S/ ${exchangeRate.toFixed(2)} · IGV: ${igvRatePercent}%</div>
    </header>
    <h2>1. Postura de Cumplimiento Multi-ISO (Normas Aisladas)</h2>
    <table>
      <thead><tr><th>Norma</th><th>Cobertura</th><th>Pendiente</th><th>Enfoque</th></tr></thead>
      <tbody>${isoRows}</tbody>
    </table>
    <h2>2. Planes Comerciales Vigentes (Política Grandfathering)</h2>
    <table>
      <thead><tr><th>Plan</th><th>Tarifa (IGV incl.)</th><th>Consultores</th><th>Clientes</th><th>Equipo gestión</th></tr></thead>
      <tbody>${plansRows}</tbody>
    </table>
    <h2>3. Catálogo ARD Formal (${activeArds.length} Casuísticas Activas Trazables)</h2>
    ${caseCards}
  </div>
</body>
</html>`;

    downloadTextFile(
      `kaypi-ard-presentacion-rrhh-${new Date().toISOString().slice(0, 10)}.html`,
      html,
      'text/html;charset=utf-8'
    );
  };

  const startEditControl = (control: IsoControlRecord) => {
    setEditingControlId(control.id);
    setDraftStatus(control.status);
    setDraftEvidence(control.evidenceNote);
  };

  const handleSaveIsoEdit = async (control: IsoControlRecord) => {
    if (!onSaveIsoControl || readOnly) return;
    setSavingIsoId(control.id);
    try {
      await onSaveIsoControl(
        {
          ...control,
          status: draftStatus,
          evidenceNote: draftEvidence.trim(),
          updatedBy: actorEmail,
          updatedAtIso: new Date().toISOString(),
        },
        control.status
      );
      setEditingControlId(null);
    } finally {
      setSavingIsoId(null);
    }
  };

  const toggleSelection = (list: string[], value: string, setter: (next: string[]) => void) => {
    if (list.includes(value)) {
      setter(list.filter((item) => item !== value));
    } else {
      setter([...list, value]);
    }
  };

  const handleCreateRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveReleaseTicket || readOnly) return;
    setReleaseError('');
    const version = relVersion.trim();
    const title = relTitle.trim();
    if (version.length < 2) {
      setReleaseError('Ingresa una versión SemVer válida (ej. v1.2.0).');
      return;
    }
    if (title.length < 4) {
      setReleaseError('Ingresa un título claro para el pase (mínimo 4 caracteres).');
      return;
    }
    if (relIssueUrl.trim() && !isSafeHttpsUrl(relIssueUrl)) {
      setReleaseError('La URL del GitHub Issue debe iniciar con https://.');
      return;
    }

    const nowIso = new Date().toISOString();
    const newTicket: ReleaseTicketRecord = {
      id: `rel_${Date.now().toString(36)}`,
      releaseVersion: version.slice(0, 30),
      title: title.slice(0, 160),
      targetEnv: relEnv,
      status: relStatus,
      ardIds: relArds.length > 0 ? relArds : ['ARD-013'],
      impactedProviders:
        relProviders.length > 0 ? relProviders : ['Render (Web Service & Env Vars)'],
      firebaseRulesChanged: relFirebaseRules,
      envVarsChanged: relEnvVars,
      ...(relIssueUrl.trim() ? { githubIssueUrl: relIssueUrl.trim().slice(0, 240) } : {}),
      summary: relSummary.trim().slice(0, 600),
      rollbackPlan: relRollback.trim().slice(0, 300),
      createdBy: actorEmail,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };

    setSavingRelease(true);
    try {
      await onSaveReleaseTicket(newTicket, true);
      setRelTitle('');
      setRelIssueUrl('');
      setRelSummary('');
      setShowNewRelease(false);
    } catch (err) {
      setReleaseError(err instanceof Error ? err.message : 'No se pudo registrar el pase.');
    } finally {
      setSavingRelease(false);
    }
  };

  const handleUpdateTicketStatus = async (
    ticket: ReleaseTicketRecord,
    nextStatus: ReleaseTicketStatus
  ) => {
    if (!onSaveReleaseTicket || readOnly || ticket.status === nextStatus) return;
    await onSaveReleaseTicket(
      {
        ...ticket,
        status: nextStatus,
        updatedAtIso: new Date().toISOString(),
      },
      false
    );
  };

  const handleCopyIssueMarkdown = async (ticket: ReleaseTicketRecord) => {
    const md = buildReleaseGithubIssueMarkdown(ticket, effectiveArds);
    try {
      await navigator.clipboard.writeText(md);
      setCopiedTicketId(ticket.id);
      window.setTimeout(() => setCopiedTicketId((prev) => (prev === ticket.id ? null : prev)), 2500);
    } catch {
      downloadTextFile(`github-issue-${ticket.releaseVersion}.md`, md, 'text/markdown;charset=utf-8');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & NotebookLM / Commercial Exports */}
      <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-[#0052CC] dark:text-[#579DFF]">
            <BookOpen className="h-4 w-4" />
            <span>Gobierno Director de Plataforma · 4 ISO Aisladas · 3 Ambientes Fijos</span>
          </div>
          <h2 className="mt-1 text-base sm:text-lg font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
            Arquitectura ARD, Normas ISO Aisladas y Ambientes DEV / QA / PROD
          </h2>
          <p className="mt-0.5 text-xs text-[#5E6C84] dark:text-[#8C9BAB] max-w-2xl">
            Cada norma ISO cuenta con su propio espacio y dossier de certificación independiente, respaldado por{' '}
            <span className="font-mono">npm run verify:iso</span> y 3 ambientes fijos sin previews efímeros.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadNotebookLmBundle}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0052CC] dark:bg-[#579DFF] px-3.5 py-2 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[38px]"
          >
            <Download className="h-3.5 w-3.5" />
            Paquete NotebookLM + TOGAF (.md)
          </button>
          <button
            type="button"
            onClick={handleDownloadPrintableHtml}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3.5 py-2 text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition min-h-[38px]"
          >
            <FileText className="h-3.5 w-3.5" />
            ARD Comercial (HTML/PDF)
          </button>
        </div>
      </section>

      {/* Multi-ISO Live Score Strip (4 flat isolated KPI cards) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {isoScores.map((item) => {
          const isSelected = subTab === 'iso' && selectedIso === item.standard;
          const is100 = item.pct === 100;
          return (
            <button
              key={item.standard}
              type="button"
              onClick={() => {
                setSubTab('iso');
                setSelectedIso(item.standard);
                setIsoStatusFilter('all');
                setEditingControlId(null);
              }}
              className={`text-left rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border p-4 transition ${
                isSelected
                  ? 'border-[#0052CC] dark:border-[#579DFF]'
                  : 'border-[#E4E6EB] dark:border-[#38414A] hover:border-[#B3BAC5] dark:hover:border-[#596773]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">{item.label}</p>
                {is100 && (
                  <span className="text-[11px] font-semibold text-[#00875A] dark:text-[#4BCE97]">
                    Listo
                  </span>
                )}
              </div>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#172B4D] dark:text-[#E2E8F0]">
                {item.pct}%
              </p>
              <p className="mt-0.5 text-[11px] font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB]">
                {item.compliant}/{item.total} cumplen
                {item.pending > 0 ? ` · ${item.pending} externo` : ' · Dossier aislado'}
              </p>
            </button>
          );
        })}
      </section>

      {/* Sub-navigation: Normas ISO Aisladas / Guía 3 Ambientes / Pases QA -> Prod / Catálogo ARD */}
      <nav
        aria-label="Vistas de Gobierno y Arquitectura"
        className="flex items-center gap-1 rounded-xl bg-[#F0F2F5] dark:bg-[#1D2125] p-1 border border-[#E4E6EB] dark:border-[#38414A] overflow-x-auto"
      >
        {(
          [
            { id: 'iso', label: 'Normas ISO Aisladas (4)', icon: ShieldCheck },
            {
              id: 'envs',
              label: `Guía 3 Ambientes (${completedEnvSteps}/${totalEnvSteps})`,
              icon: Server,
            },
            {
              id: 'releases',
              label: `Pases QA → Prod (${releaseTickets.length})`,
              icon: GitBranch,
            },
            { id: 'ard', label: `Catálogo ARD (${activeArds.length})`, icon: Layers },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition whitespace-nowrap shrink-0 min-h-[36px] ${
                active
                  ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#0052CC] dark:text-[#579DFF] shadow-[0_1px_2px_rgba(9,30,66,0.06)]'
                  : 'text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* SUB-TAB 1: 100% ISOLATED ISO STANDARDS WORKSPACE */}
      {subTab === 'iso' && (
        <div className="space-y-4">
          {/* Isolated 4-way ISO selector + filter */}
          <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 rounded-xl bg-[#F0F2F5] dark:bg-[#1D2125] p-1 border border-[#E4E6EB] dark:border-[#38414A] overflow-x-auto">
              {ISO_STANDARD_ORDER.map((std) => {
                const score = isoScores.find((s) => s.standard === std);
                const active = selectedIso === std;
                return (
                  <button
                    key={std}
                    type="button"
                    onClick={() => {
                      setSelectedIso(std);
                      setEditingControlId(null);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition whitespace-nowrap ${
                      active
                        ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#0052CC] dark:text-[#579DFF] shadow-[0_1px_2px_rgba(9,30,66,0.06)]'
                        : 'text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0]'
                    }`}
                  >
                    {ISO_STANDARD_META[std].shortLabel} ({score?.pct ?? 0}%)
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <select
                value={isoStatusFilter}
                onChange={(e) => setIsoStatusFilter(e.target.value as 'all' | IsoControlStatus)}
                aria-label="Filtrar por estado de cumplimiento ISO"
                className="rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-1.5 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
              >
                <option value="all">Todos los estados</option>
                <option value="cumple">Cumple</option>
                <option value="en_progreso">En progreso</option>
                <option value="pendiente">Pendiente</option>
              </select>
              {readOnly && (
                <span className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                  Solo lectura (Soporte)
                </span>
              )}
            </div>
          </section>

          {/* Isolated Standard Executive Header + Standalone Dossier Download */}
          <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div className="space-y-1.5 max-w-3xl">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-[#0052CC] dark:text-[#579DFF]">
                    {activeIsoMeta.shortLabel}
                  </span>
                  <span className="text-[#5E6C84] dark:text-[#8C9BAB]">
                    · Alineación técnico-documental:{' '}
                    <strong className="font-mono tabular-nums text-[#172B4D] dark:text-[#E2E8F0]">
                      {activeIsoScore.pct}% ({activeIsoScore.compliant}/{activeIsoScore.total})
                    </strong>
                  </span>
                </div>
                <h3 className="text-sm sm:text-base font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                  {activeIsoMeta.fullName}
                </h3>
                <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
                  {activeIsoMeta.policyStatement}
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleDownloadSingleIsoDossier(selectedIso)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0052CC] dark:bg-[#579DFF] px-3.5 py-2 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition whitespace-nowrap shrink-0 min-h-[38px]"
              >
                <Download className="h-3.5 w-3.5" />
                Descargar Dossier {activeIsoMeta.shortLabel} (.md)
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[#E4E6EB] dark:border-[#38414A] text-xs">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5E6C84] dark:text-[#8C9BAB]">
                  Alcance y ruta de certificación
                </p>
                <p className="mt-1 text-[#172B4D] dark:text-[#B6C2CF] leading-relaxed">
                  {activeIsoMeta.certificationPath}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5E6C84] dark:text-[#8C9BAB]">
                  Requisitos externos para auditoría certificadora
                </p>
                <ul className="mt-1 space-y-1 text-[#5E6C84] dark:text-[#8C9BAB]">
                  {activeIsoMeta.externalPrerequisites.map((req) => (
                    <li key={req} className="leading-relaxed">
                      · {req}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          {/* Controls list exclusively for selected ISO */}
          <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] divide-y divide-[#E4E6EB] dark:divide-[#38414A] overflow-hidden">
            {isolatedIsoControls.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                No hay controles en {activeIsoMeta.shortLabel} con el filtro seleccionado.
              </div>
            ) : (
              isolatedIsoControls.map((control) => {
                const isEditing = editingControlId === control.id;
                const statusMeta = ISO_STATUS_META[control.status];
                return (
                  <div key={control.id} className="px-5 py-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-semibold text-[#0052CC] dark:text-[#579DFF]">
                            {control.code}
                          </span>
                          <span className="text-[#5E6C84] dark:text-[#8C9BAB]">
                            · {control.domain}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                          {control.title}
                        </p>
                        <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
                          {control.evidenceNote}
                        </p>
                        <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                          <span className="font-mono text-[#172B4D] dark:text-[#B6C2CF]">
                            {control.ardIds.join(' · ')}
                          </span>{' '}
                          · Actualizado: {control.updatedAtIso.slice(0, 10)} ({control.updatedBy})
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`inline-flex items-center rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${statusMeta.className}`}
                        >
                          {statusMeta.label}
                        </span>
                        {!readOnly && onSaveIsoControl && !isEditing && (
                          <button
                            type="button"
                            onClick={() => startEditControl(control)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-2.5 py-1 text-[11px] font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition"
                          >
                            <Pencil className="h-3 w-3" />
                            Actualizar
                          </button>
                        )}
                      </div>
                    </div>

                    {isEditing && !readOnly && (
                      <div className="rounded-xl border border-[#0052CC]/30 dark:border-[#579DFF]/40 bg-[#F7F8FA] dark:bg-[#1D2125] p-3.5 space-y-3 text-xs">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1">
                              Estado de cumplimiento
                            </label>
                            <select
                              value={draftStatus}
                              onChange={(e) => setDraftStatus(e.target.value as IsoControlStatus)}
                              className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2.5 py-1.5 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                            >
                              <option value="cumple">Cumple</option>
                              <option value="en_progreso">En progreso</option>
                              <option value="pendiente">Pendiente</option>
                            </select>
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1">
                              Evidencia auditable / observación
                            </label>
                            <input
                              type="text"
                              value={draftEvidence}
                              onChange={(e) => setDraftEvidence(e.target.value)}
                              maxLength={400}
                              placeholder="Ej. Certificado o enlace a evidencia / ticket GitHub…"
                              className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2.5 py-1.5 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingControlId(null)}
                            className="rounded-lg border border-[#DFE1E6] dark:border-[#38414A] px-3 py-1.5 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={savingIsoId === control.id}
                            onClick={() => void handleSaveIsoEdit(control)}
                            className="rounded-lg bg-[#0052CC] dark:bg-[#579DFF] px-3.5 py-1.5 text-xs font-semibold text-white dark:text-[#1D2125] disabled:opacity-60"
                          >
                            {savingIsoId === control.id ? 'Guardando…' : 'Guardar evidencia'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </section>
        </div>
      )}

      {/* SUB-TAB 2: INTERACTIVE 3-ENVIRONMENT TUTORIAL (DEV / QA / PROD) */}
      {subTab === 'envs' && (
        <div className="space-y-4">
          <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                  Tutorial Gradual en 3 Etapas: DEV hoy (tu Firebase actual) → QA → PROD
                </h3>
                <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] max-w-2xl leading-relaxed">
                  Empieza configurando <strong>Etapa 1 (DEV en develop)</strong> con tu Firebase y Render actuales. Cuando armes QA y PROD, los workflows ya están listos y no bloquean tus pruebas. Guía completa en{' '}
                  <span className="font-mono text-[#172B4D] dark:text-[#E2E8F0]">docs/QA_AND_RELEASE_GUIDE.md</span>.
                </p>
              </div>
              <div className="text-left md:text-right shrink-0">
                <p className="font-mono text-lg font-semibold tabular-nums text-[#0052CC] dark:text-[#579DFF]">
                  {completedEnvSteps}/{totalEnvSteps}
                </p>
                <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">pasos completados</p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t border-[#E4E6EB] dark:border-[#38414A] text-xs">
              <div>
                <p className="font-semibold text-[#0052CC] dark:text-[#579DFF]">Etapa 1 · Hoy (DEV)</p>
                <p className="mt-0.5 text-[#5E6C84] dark:text-[#8C9BAB]">
                  Tu Firebase actual (<span className="font-mono">gen-lang-client-0386581224</span>) + base nombrada en rama <span className="font-mono">develop</span>.
                </p>
              </div>
              <div>
                <p className="font-semibold text-[#172B4D] dark:text-[#E2E8F0]">Etapa 2 · Gradual (QA)</p>
                <p className="mt-0.5 text-[#5E6C84] dark:text-[#8C9BAB]">
                  Rama <span className="font-mono">main</span> manual; tolera secretos QA pendientes mostrando aviso sin romper CI.
                </p>
              </div>
              <div>
                <p className="font-semibold text-[#172B4D] dark:text-[#E2E8F0]">Etapa 3 · Clientes (PROD)</p>
                <p className="mt-0.5 text-[#5E6C84] dark:text-[#8C9BAB]">
                  Tags inmutables <span className="font-mono">v*.*.*</span> con Firebase PROD aislado y aprobador Director de Plataforma.
                </p>
              </div>
            </div>
          </section>

          {/* 3-Environment Selector */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {THREE_ENV_TUTORIAL.map((env) => {
              const active = env.id === selectedEnvId;
              const doneInEnv = env.steps.filter((s) => envChecklist[s.id]).length;
              return (
                <button
                  key={env.id}
                  type="button"
                  onClick={() => setSelectedEnvId(env.id)}
                  className={`text-left rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border p-4 transition ${
                    active
                      ? 'border-[#0052CC] dark:border-[#579DFF]'
                      : 'border-[#E4E6EB] dark:border-[#38414A] hover:border-[#B3BAC5] dark:hover:border-[#596773]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                      {env.label}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[#0052CC] dark:text-[#579DFF]">
                      {doneInEnv}/{env.steps.length}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                    {env.shortTag} · <span className="font-mono">{env.githubEnvironment}</span>
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                    {env.workflowFile}
                  </p>
                </button>
              );
            })}
          </section>

          {/* Selected Environment Specification & Checklist */}
          <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-5 space-y-5">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono font-semibold text-[#0052CC] dark:text-[#579DFF]">
                  {activeEnvSpec.branchOrTag}
                </span>
                <span className="text-[#5E6C84] dark:text-[#8C9BAB]">
                  · Servicio Render: <span className="font-mono">{activeEnvSpec.renderService}</span> · Env Group:{' '}
                  <span className="font-mono">{activeEnvSpec.renderEnvGroup}</span>
                </span>
              </div>
              <p className="text-xs text-[#172B4D] dark:text-[#E2E8F0] leading-relaxed">
                {activeEnvSpec.summary}
              </p>
              <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                <strong className="text-[#172B4D] dark:text-[#B6C2CF]">Disparo:</strong> {activeEnvSpec.triggerMode} ·{' '}
                <strong className="text-[#172B4D] dark:text-[#B6C2CF]">Compuerta:</strong> {activeEnvSpec.approvalRule}
              </p>
            </div>

            {/* Interactive Steps Checklist */}
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5E6C84] dark:text-[#8C9BAB]">
                Checklist de configuración — {activeEnvSpec.label}
              </p>
              <div className="divide-y divide-[#E4E6EB] dark:divide-[#38414A] rounded-xl border border-[#E4E6EB] dark:border-[#38414A] overflow-hidden">
                {activeEnvSpec.steps.map((step) => {
                  const checked = !!envChecklist[step.id];
                  return (
                    <label
                      key={step.id}
                      className="flex items-start gap-3 px-4 py-3 bg-[#FFFFFF] dark:bg-[#22272B] hover:bg-[#F7F8FA] dark:hover:bg-[#1D2125]/60 cursor-pointer transition"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleEnvStep(step.id)}
                        className="mt-0.5 rounded border-[#DFE1E6] text-[#0052CC]"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <p
                          className={`text-xs font-semibold ${
                            checked
                              ? 'line-through text-[#5E6C84] dark:text-[#8C9BAB]'
                              : 'text-[#172B4D] dark:text-[#E2E8F0]'
                          }`}
                        >
                          {step.title}
                        </p>
                        <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
                          {step.detail}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Secrets & Variables Table */}
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5E6C84] dark:text-[#8C9BAB]">
                Secretos y variables exactos para Environment <span className="font-mono">{activeEnvSpec.githubEnvironment}</span>
              </p>
              <div className="overflow-x-auto rounded-xl border border-[#E4E6EB] dark:border-[#38414A]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F7F8FA] dark:bg-[#1D2125] text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] border-b border-[#E4E6EB] dark:border-[#38414A]">
                    <tr>
                      <th className="px-3.5 py-2.5 font-medium">Tipo</th>
                      <th className="px-3.5 py-2.5 font-medium">Nombre</th>
                      <th className="px-3.5 py-2.5 font-medium">Uso</th>
                      <th className="px-3.5 py-2.5 font-medium text-right">Copiar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E6EB] dark:divide-[#38414A]">
                    {activeEnvSpec.secrets.map((row) => {
                      const copyKey = `${activeEnvSpec.id}_${row.name}`;
                      const copied = copiedValueKey === copyKey;
                      return (
                        <tr key={row.name} className="bg-[#FFFFFF] dark:bg-[#22272B]">
                          <td className="px-3.5 py-2.5 whitespace-nowrap text-[#5E6C84] dark:text-[#8C9BAB]">
                            {row.kind}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono font-medium text-[#172B4D] dark:text-[#E2E8F0] whitespace-nowrap">
                            {row.name}
                          </td>
                          <td className="px-3.5 py-2.5 text-[#5E6C84] dark:text-[#8C9BAB]">
                            {row.description}{' '}
                            <span className="font-mono text-[11px] text-[#172B4D] dark:text-[#B6C2CF]">
                              ({row.example})
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => void handleCopySnippet(copyKey, row.name)}
                              className="inline-flex items-center gap-1 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-2 py-1 text-[11px] font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition"
                            >
                              {copied ? (
                                <Check className="h-3 w-3 text-[#00875A]" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              {copied ? 'Copiado' : 'Copiar'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Copyable Git Commands */}
            <div className="space-y-2">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#5E6C84] dark:text-[#8C9BAB]">
                <Terminal className="h-3.5 w-3.5" />
                Comandos Git listos para copiar
              </p>
              <div className="space-y-2">
                {activeEnvSpec.gitCommands.map((cmd, idx) => {
                  const copyKey = `cmd_${activeEnvSpec.id}_${idx}`;
                  const copied = copiedValueKey === copyKey;
                  return (
                    <div
                      key={cmd.label}
                      className="rounded-xl border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
                          {cmd.label}
                        </p>
                        <p className="font-mono text-xs text-[#172B4D] dark:text-[#E2E8F0] break-all">
                          {cmd.command}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopySnippet(copyKey, cmd.command)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2.5 py-1.5 text-[11px] font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition whitespace-nowrap shrink-0"
                      >
                        {copied ? <Check className="h-3 w-3 text-[#00875A]" /> : <Copy className="h-3 w-3" />}
                        {copied ? 'Copiado' : 'Copiar comando'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* SUB-TAB 3: QA -> PRODUCTION RELEASE TRACKER & GITHUB ISSUES */}
      {subTab === 'releases' && (
        <div className="space-y-4">
          <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                Pases QA (main) → Producción (Tag v*.*.*) y Deploy Automático Firebase
              </h3>
              <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] max-w-2xl leading-relaxed">
                Cada tag semántico <span className="font-mono">v*.*.*</span> desde <span className="font-mono">main</span> ejecuta{' '}
                <span className="font-mono">verify:iso</span>, abre un <strong>GitHub Issue</strong> con proveedores impactados y códigos{' '}
                <span className="font-mono">ARD-XXX</span>, y tras tu aprobación en <span className="font-mono">production</span> despliega{' '}
                <span className="font-mono">firestore.rules</span> en Firebase Producción y el SHA exacto en Render.
              </p>
            </div>
            {!readOnly && onSaveReleaseTicket && (
              <button
                type="button"
                onClick={() => {
                  setReleaseError('');
                  setShowNewRelease((prev) => !prev);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0052CC] dark:bg-[#579DFF] px-3.5 py-2 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition whitespace-nowrap shrink-0 min-h-[38px]"
              >
                {showNewRelease ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                {showNewRelease ? 'Cerrar formulario' : 'Registrar pase QA → Prod'}
              </button>
            )}
          </section>

          {!readOnly && showNewRelease && (
            <form
              onSubmit={handleCreateRelease}
              className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#0052CC]/35 dark:border-[#579DFF]/40 p-5 space-y-4 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1">
                    Versión / Tag *
                  </label>
                  <input
                    type="text"
                    required
                    value={relVersion}
                    onChange={(e) => setRelVersion(e.target.value)}
                    placeholder="v1.0.0"
                    className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 font-mono text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1">
                    Título del pase *
                  </label>
                  <input
                    type="text"
                    required
                    value={relTitle}
                    onChange={(e) => setRelTitle(e.target.value)}
                    placeholder="Ej. 3 Ambientes Fijos, 4 Normas ISO Aisladas y Portabilidad"
                    className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1">
                    Estado inicial
                  </label>
                  <select
                    value={relStatus}
                    onChange={(e) => setRelStatus(e.target.value as ReleaseTicketStatus)}
                    className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  >
                    <option value="en_qa">En QA</option>
                    <option value="aprobado_prod">Aprobado Prod</option>
                    <option value="desplegado_prod">Desplegado Prod</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1">
                    Entorno destino
                  </label>
                  <select
                    value={relEnv}
                    onChange={(e) => setRelEnv(e.target.value as ReleaseTicketEnv)}
                    className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  >
                    <option value="production">Producción (Tag v*.*.*)</option>
                    <option value="qa">QA (Rama main manual)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1">
                    Enlace a GitHub Issue (opcional)
                  </label>
                  <input
                    type="url"
                    value={relIssueUrl}
                    onChange={(e) => setRelIssueUrl(e.target.value)}
                    placeholder="https://github.com/tu-org/kaypi/issues/14"
                    className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-[#172B4D] dark:text-[#E2E8F0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={relFirebaseRules}
                    onChange={(e) => setRelFirebaseRules(e.target.checked)}
                    className="rounded border-[#DFE1E6]"
                  />
                  Modifica <span className="font-mono">firestore.rules</span> (requiere deploy en Firebase Prod)
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-[#172B4D] dark:text-[#E2E8F0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={relEnvVars}
                    onChange={(e) => setRelEnvVars(e.target.checked)}
                    className="rounded border-[#DFE1E6]"
                  />
                  Modifica variables de entorno / <span className="font-mono">render.yaml</span>
                </label>
              </div>

              <div>
                <p className="font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1.5">
                  Identificadores ARD incluidos ({activeArds.length} activos)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeArds.map((ard) => {
                    const active = relArds.includes(ard.code);
                    return (
                      <button
                        key={ard.code}
                        type="button"
                        onClick={() => toggleSelection(relArds, ard.code, setRelArds)}
                        title={ard.title}
                        className={`rounded-md px-2 py-1 font-mono text-[11px] border transition ${
                          active
                            ? 'bg-[#0052CC] text-white border-[#0052CC] dark:bg-[#579DFF] dark:text-[#1D2125] dark:border-[#579DFF]'
                            : 'bg-[#F7F8FA] dark:bg-[#1D2125] text-[#5E6C84] dark:text-[#8C9BAB] border-[#DFE1E6] dark:border-[#38414A]'
                        }`}
                      >
                        {ard.code}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1.5">
                  Proveedores externos impactados
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {EXTERNAL_PROVIDERS_LIST.map((prov) => {
                    const active = relProviders.includes(prov);
                    return (
                      <button
                        key={prov}
                        type="button"
                        onClick={() => toggleSelection(relProviders, prov, setRelProviders)}
                        className={`rounded-md px-2.5 py-1 text-[11px] border transition ${
                          active
                            ? 'bg-[#0052CC] text-white border-[#0052CC] dark:bg-[#579DFF] dark:text-[#1D2125] dark:border-[#579DFF]'
                            : 'bg-[#F7F8FA] dark:bg-[#1D2125] text-[#5E6C84] dark:text-[#8C9BAB] border-[#DFE1E6] dark:border-[#38414A]'
                        }`}
                      >
                        {prov}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1">
                    Resumen de cambios
                  </label>
                  <textarea
                    rows={2}
                    value={relSummary}
                    onChange={(e) => setRelSummary(e.target.value)}
                    maxLength={600}
                    placeholder="Detalle concreto de lo que pasa de QA a Producción…"
                    className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1">
                    Plan de rollback
                  </label>
                  <textarea
                    rows={2}
                    value={relRollback}
                    onChange={(e) => setRelRollback(e.target.value)}
                    maxLength={300}
                    className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
              </div>

              {releaseError && (
                <p className="text-xs font-medium text-[#DE350B] dark:text-[#F87168]">{releaseError}</p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewRelease(false)}
                  className="rounded-lg border border-[#DFE1E6] dark:border-[#38414A] px-3.5 py-2 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingRelease}
                  className="rounded-lg bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-xs font-semibold text-white dark:text-[#1D2125] disabled:opacity-60"
                >
                  {savingRelease ? 'Registrando…' : 'Guardar pase'}
                </button>
              </div>
            </form>
          )}

          {/* Release Tickets List */}
          <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] divide-y divide-[#E4E6EB] dark:divide-[#38414A] overflow-hidden">
            {releaseTickets.length === 0 ? (
              <div className="p-6 text-center space-y-1.5">
                <p className="text-sm font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                  Aún no hay pases registrados en el Backoffice
                </p>
                <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] max-w-md mx-auto">
                  Registra aquí tu próximo pase <span className="font-mono">v1.0.0</span> para generar la plantilla del GitHub Issue con ARD y proveedores, o publica un tag desde <span className="font-mono">main</span> para que GitHub Actions cree el Issue automáticamente.
                </p>
              </div>
            ) : (
              releaseTickets.map((ticket) => {
                const statusMeta = RELEASE_STATUS_META[ticket.status];
                const copied = copiedTicketId === ticket.id;
                return (
                  <article key={ticket.id} className="p-5 space-y-3">
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[#0052CC] dark:text-[#579DFF]">
                            {ticket.releaseVersion}
                          </span>
                          <h4 className="text-sm font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                            {ticket.title}
                          </h4>
                          <span className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                            · {ticket.targetEnv === 'production' ? 'Producción' : 'QA'} ·{' '}
                            {ticket.updatedAtIso.slice(0, 10)}
                          </span>
                        </div>
                        {ticket.summary && (
                          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
                            {ticket.summary}
                          </p>
                        )}
                        <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                          <strong className="text-[#172B4D] dark:text-[#B6C2CF]">ARD:</strong>{' '}
                          <span className="font-mono">{ticket.ardIds.join(' · ')}</span> ·{' '}
                          <strong className="text-[#172B4D] dark:text-[#B6C2CF]">Proveedores:</strong>{' '}
                          {ticket.impactedProviders.join(' · ')}
                        </p>
                        <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                          Reglas Firebase:{' '}
                          <strong className="text-[#172B4D] dark:text-[#E2E8F0]">
                            {ticket.firebaseRulesChanged ? 'Sí (deploy automático Prod)' : 'Sin cambios'}
                          </strong>{' '}
                          · Variables de entorno:{' '}
                          <strong className="text-[#172B4D] dark:text-[#E2E8F0]">
                            {ticket.envVarsChanged ? 'Sincronizar Render Env' : 'Sin cambios'}
                          </strong>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {!readOnly && onSaveReleaseTicket ? (
                          <select
                            value={ticket.status}
                            aria-label={`Estado del pase ${ticket.releaseVersion}`}
                            onChange={(e) =>
                              void handleUpdateTicketStatus(
                                ticket,
                                e.target.value as ReleaseTicketStatus
                              )
                            }
                            className={`rounded-md px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${statusMeta.className}`}
                          >
                            <option value="en_qa">En QA</option>
                            <option value="aprobado_prod">Aprobado Prod</option>
                            <option value="desplegado_prod">Desplegado Prod</option>
                            <option value="rollback">Rollback</option>
                          </select>
                        ) : (
                          <span
                            className={`inline-flex items-center rounded-md px-2.5 py-1 text-[11px] font-semibold ${statusMeta.className}`}
                          >
                            {statusMeta.label}
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleCopyIssueMarkdown(ticket)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-2.5 py-1 text-[11px] font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition"
                        >
                          {copied ? <Check className="h-3 w-3 text-[#00875A]" /> : <Copy className="h-3 w-3" />}
                          {copied ? 'Issue copiado' : 'Copiar Issue (.md)'}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            downloadTextFile(
                              `github-issue-${ticket.releaseVersion}.md`,
                              buildReleaseGithubIssueMarkdown(ticket, effectiveArds),
                              'text/markdown;charset=utf-8'
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-2.5 py-1 text-[11px] font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition"
                        >
                          <Download className="h-3 w-3" />
                          .md
                        </button>

                        {isSafeHttpsUrl(ticket.githubIssueUrl) && (
                          <a
                            href={ticket.githubIssueUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#0052CC]/30 bg-[#0052CC]/5 px-2.5 py-1 text-[11px] font-medium text-[#0052CC] dark:text-[#579DFF] hover:bg-[#0052CC]/10 transition"
                          >
                            <ExternalLink className="h-3 w-3" />
                            GitHub Issue
                          </a>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </section>
        </div>
      )}

      {/* SUB-TAB 4: AUTONOMOUS FORMAL ARD CATALOG (CREATE / EDIT / ARCHIVE / GITHUB ISSUE) */}
      {subTab === 'ard' && (
        <div className="space-y-4">
          <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                Catálogo ARD Vivo — Gestión Autónoma en Firestore
              </h3>
              <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] max-w-2xl leading-relaxed">
                Crea, edita o archiva requerimientos de arquitectura directamente desde tu Backoffice sin depender de IA. Cada ARD genera su código correlativo (ej.{' '}
                <span className="font-mono text-[#172B4D] dark:text-[#E2E8F0]">{getNextArdCode(effectiveArds)}</span>), su plantilla de GitHub Issue{' '}
                <span className="font-mono">[ARD]</span> y se refleja automáticamente en los dossiers ISO y el paquete NotebookLM + TOGAF.
              </p>
            </div>
            {!readOnly && onSaveArdItem && (
              <button
                type="button"
                onClick={() => {
                  if (showArdForm) {
                    setShowArdForm(false);
                    setEditingArdId(null);
                  } else {
                    openCreateArdForm();
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0052CC] dark:bg-[#579DFF] px-3.5 py-2 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition whitespace-nowrap shrink-0 min-h-[38px]"
              >
                {showArdForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                {showArdForm ? 'Cerrar formulario' : 'Nuevo ARD'}
              </button>
            )}
          </section>

          {!readOnly && showArdForm && (
            <form
              onSubmit={handleSaveArdSubmit}
              className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#0052CC]/35 dark:border-[#579DFF]/40 p-5 space-y-4 text-xs"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E4E6EB] dark:border-[#38414A]">
                <p className="text-sm font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                  {editingArdId ? `Editar ${ardCode}` : `Registrar nuevo requerimiento (${ardCode})`}
                </p>
                <span className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                  Auditado en /platformAuditLogs · Persistido en /ardItems
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1">
                    Código ARD *
                  </label>
                  <input
                    type="text"
                    required
                    readOnly={!!editingArdId}
                    value={ardCode}
                    onChange={(e) => setArdCode(e.target.value.toUpperCase())}
                    placeholder="ARD-015"
                    className={`w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] px-3 py-2 font-mono text-xs text-[#172B4D] dark:text-[#E2E8F0] ${
                      editingArdId
                        ? 'bg-[#EBECF0] dark:bg-[#2C333A] cursor-not-allowed'
                        : 'bg-[#F7F8FA] dark:bg-[#1D2125]'
                    }`}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1">
                    Título del requerimiento *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={180}
                    value={ardTitle}
                    onChange={(e) => setArdTitle(e.target.value)}
                    placeholder="Ej. Integración de planilla mensual en formato SUNAT / PLAME"
                    className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1">
                    Audiencia principal
                  </label>
                  <select
                    value={ardAudience}
                    onChange={(e) => setArdAudience(e.target.value as ArdAudienceRole)}
                    className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  >
                    <option value="rrhh">Presentación RR.HH.</option>
                    <option value="operaciones">Operaciones</option>
                    <option value="arquitectura">Arquitectura y CI/CD</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1">
                    Fase TOGAF ADM *
                  </label>
                  <select
                    value={ardTogafPhase}
                    onChange={(e) => setArdTogafPhase(e.target.value)}
                    className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  >
                    {TOGAF_ADM_PHASES.map((phase) => (
                      <option key={phase} value={phase}>
                        {phase}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="lg:col-span-2">
                  <p className="font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1.5">
                    Normas ISO vinculadas *
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {ISO_STANDARD_ORDER.map((std) => {
                      const active = ardIsoStandards.includes(std);
                      return (
                        <button
                          key={std}
                          type="button"
                          onClick={() =>
                            setArdIsoStandards((prev) =>
                              prev.includes(std) ? prev.filter((s) => s !== std) : [...prev, std]
                            )
                          }
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium border transition ${
                            active
                              ? 'bg-[#0052CC] text-white border-[#0052CC] dark:bg-[#579DFF] dark:text-[#1D2125] dark:border-[#579DFF]'
                              : 'bg-[#F7F8FA] dark:bg-[#1D2125] text-[#5E6C84] dark:text-[#8C9BAB] border-[#DFE1E6] dark:border-[#38414A]'
                          }`}
                        >
                          {ISO_STANDARD_META[std].shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div>
                <p className="font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1.5">
                  Proveedores externos impactados *
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {EXTERNAL_PROVIDERS_LIST.map((prov) => {
                    const active = ardProviders.includes(prov);
                    return (
                      <button
                        key={prov}
                        type="button"
                        onClick={() => toggleSelection(ardProviders, prov, setArdProviders)}
                        className={`rounded-md px-2.5 py-1 text-[11px] border transition ${
                          active
                            ? 'bg-[#0052CC] text-white border-[#0052CC] dark:bg-[#579DFF] dark:text-[#1D2125] dark:border-[#579DFF]'
                            : 'bg-[#F7F8FA] dark:bg-[#1D2125] text-[#5E6C84] dark:text-[#8C9BAB] border-[#DFE1E6] dark:border-[#38414A]'
                        }`}
                      >
                        {prov}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1">
                    Escenario real (problema o necesidad) *
                  </label>
                  <textarea
                    rows={2}
                    required
                    maxLength={800}
                    value={ardScenario}
                    onChange={(e) => setArdScenario(e.target.value)}
                    placeholder="Describe la situación concreta que enfrenta una consultora o el equipo…"
                    className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1">
                    Cómo lo resuelve Kaypi *
                  </label>
                  <textarea
                    rows={2}
                    required
                    maxLength={800}
                    value={ardSolution}
                    onChange={(e) => setArdSolution(e.target.value)}
                    placeholder="Explica la solución funcional y flujo en la plataforma…"
                    className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1">
                    Argumento clave / beneficio para RR.HH. *
                  </label>
                  <textarea
                    rows={2}
                    required
                    maxLength={600}
                    value={ardHrBenefit}
                    onChange={(e) => setArdHrBenefit(e.target.value)}
                    placeholder="Impacto directo para Gerencia, RR.HH. o clientes finales…"
                    className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#172B4D] dark:text-[#B6C2CF] mb-1">
                    Respaldo técnico y de arquitectura *
                  </label>
                  <textarea
                    rows={2}
                    required
                    maxLength={600}
                    value={ardTechnicalBacking}
                    onChange={(e) => setArdTechnicalBacking(e.target.value)}
                    placeholder="Colecciones Firestore, endpoints, reglas, pipelines o componentes involucrados…"
                    className="w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                  />
                </div>
              </div>

              {ardFormError && (
                <p className="text-xs font-medium text-[#DE350B] dark:text-[#F87168]">{ardFormError}</p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowArdForm(false);
                    setEditingArdId(null);
                  }}
                  className="rounded-lg border border-[#DFE1E6] dark:border-[#38414A] px-3.5 py-2 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingArd}
                  className="rounded-lg bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2 text-xs font-semibold text-white dark:text-[#1D2125] disabled:opacity-60"
                >
                  {savingArd
                    ? 'Guardando…'
                    : editingArdId
                      ? 'Actualizar ARD'
                      : 'Guardar ARD'}
                </button>
              </div>
            </form>
          )}

          {/* Filters row: Activos/Archivados + Audience + Search + Expand */}
          <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-xl bg-[#F0F2F5] dark:bg-[#1D2125] p-1 border border-[#E4E6EB] dark:border-[#38414A]">
                <button
                  type="button"
                  onClick={() => setArdStatusTab('activo')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition whitespace-nowrap ${
                    ardStatusTab === 'activo'
                      ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#0052CC] dark:text-[#579DFF] shadow-[0_1px_2px_rgba(9,30,66,0.06)]'
                      : 'text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0]'
                  }`}
                >
                  Activos ({activeArds.length})
                </button>
                <button
                  type="button"
                  onClick={() => setArdStatusTab('archivado')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition whitespace-nowrap ${
                    ardStatusTab === 'archivado'
                      ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#0052CC] dark:text-[#579DFF] shadow-[0_1px_2px_rgba(9,30,66,0.06)]'
                      : 'text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0]'
                  }`}
                >
                  Archivados ({archivedArds.length})
                </button>
              </div>

              <div className="flex items-center gap-1 rounded-xl bg-[#F0F2F5] dark:bg-[#1D2125] p-1 border border-[#E4E6EB] dark:border-[#38414A] overflow-x-auto">
                {(['todos', 'rrhh', 'operaciones', 'arquitectura'] as ArdAudience[]).map((key) => {
                  const active = audience === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setAudience(key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition whitespace-nowrap ${
                        active
                          ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#0052CC] dark:text-[#579DFF] shadow-[0_1px_2px_rgba(9,30,66,0.06)]'
                          : 'text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0]'
                      }`}
                    >
                      {AUDIENCE_LABELS[key]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:flex-initial">
                <Search className="h-3.5 w-3.5 text-[#5E6C84] dark:text-[#8C9BAB] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar ARD-015, NDA, GPS, TOGAF…"
                  className="w-full sm:w-60 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] pl-8 pr-3 py-1.5 text-xs text-[#172B4D] dark:text-[#E2E8F0]"
                />
              </div>
              <button
                type="button"
                onClick={() => expandAll(true)}
                className="rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2.5 py-1.5 text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0] whitespace-nowrap"
              >
                Abrir todo
              </button>
              <button
                type="button"
                onClick={() => expandAll(false)}
                className="rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2.5 py-1.5 text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0] whitespace-nowrap"
              >
                Contraer
              </button>
            </div>
          </section>

          <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] divide-y divide-[#E4E6EB] dark:divide-[#38414A] overflow-hidden">
            {filteredCases.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
                {ardStatusTab === 'archivado'
                  ? 'No hay registros ARD archivados.'
                  : 'No hay registros ARD que coincidan con el filtro actual.'}
              </div>
            ) : (
              filteredCases.map((item) => {
                const isOpen = !!expandedIds[item.id];
                const isArchived = item.status === 'archivado';
                const copied = copiedArdId === item.id;
                return (
                  <article key={item.id}>
                    <button
                      type="button"
                      onClick={() => toggleExpand(item.id)}
                      className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#F7F8FA]/80 dark:hover:bg-[#1D2125]/60 transition"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span className="font-mono text-xs font-semibold text-[#0052CC] dark:text-[#579DFF]">
                            {item.code}
                          </span>
                          <h3 className="text-sm font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                            {item.title}
                          </h3>
                          {isArchived && (
                            <span className="text-[11px] font-medium text-[#974F0C] dark:text-[#F5CD47]">
                              · Archivado
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                          {item.togafPhase} ·{' '}
                          {item.isoStandards.map((s) => ISO_STANDARD_META[s].shortLabel).join(' · ')}
                        </p>
                      </div>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 text-[#5E6C84] dark:text-[#8C9BAB] shrink-0" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[#5E6C84] dark:text-[#8C9BAB] shrink-0" />
                      )}
                    </button>

                    {isOpen && (
                      <div className="px-5 pb-5 pt-3 bg-[#F7F8FA]/50 dark:bg-[#1D2125]/40 border-t border-[#E4E6EB] dark:border-[#38414A] space-y-4 text-xs">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                          <div className="space-y-3">
                            <div>
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5E6C84] dark:text-[#8C9BAB]">
                                Escenario real
                              </p>
                              <p className="mt-1 text-[#172B4D] dark:text-[#B6C2CF] leading-relaxed">
                                {item.scenario}
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0052CC] dark:text-[#579DFF]">
                                Cómo lo resuelve Kaypi
                              </p>
                              <p className="mt-1 text-[#172B4D] dark:text-[#E2E8F0] leading-relaxed">
                                {item.solution}
                              </p>
                            </div>
                          </div>

                          <div className="space-y-3">
                            <div>
                              <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#00875A] dark:text-[#4BCE97]">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Argumento clave para RR.HH.
                              </p>
                              <p className="mt-1 text-[#172B4D] dark:text-[#E2E8F0] leading-relaxed">
                                {item.hrBenefit}
                              </p>
                            </div>

                            <div>
                              <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#5E6C84] dark:text-[#8C9BAB]">
                                <FileCode2 className="h-3.5 w-3.5" />
                                Respaldo de arquitectura y proveedores
                              </p>
                              <p className="mt-1 text-[#5E6C84] dark:text-[#8C9BAB] leading-relaxed">
                                {item.technicalBacking}
                              </p>
                              <p className="mt-1.5 text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                                <strong className="text-[#172B4D] dark:text-[#B6C2CF]">Proveedores:</strong>{' '}
                                {item.providers.join(' · ')}
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Actions Bar: GitHub Issue [ARD] + Edit + Logical Archive/Restore */}
                        <div className="pt-3 border-t border-[#E4E6EB] dark:border-[#38414A] flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                            Actualizado: {(item.updatedAtIso || '2026-01-01').slice(0, 10)} ·{' '}
                            {item.updatedBy || 'Sistema Kaypi'}
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleCopyArdIssueMarkdown(item)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2.5 py-1.5 text-[11px] font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition"
                            >
                              {copied ? <Check className="h-3 w-3 text-[#00875A]" /> : <Copy className="h-3 w-3" />}
                              {copied ? 'Issue [ARD] copiado' : 'Copiar Issue [ARD] (.md)'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                downloadTextFile(
                                  `github-issue-${item.code}.md`,
                                  buildArdGithubIssueMarkdown(item),
                                  'text/markdown;charset=utf-8'
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2.5 py-1.5 text-[11px] font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition"
                            >
                              <Download className="h-3 w-3" />
                              .md
                            </button>
                            {!readOnly && onSaveArdItem && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditArdForm(item)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2.5 py-1.5 text-[11px] font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition"
                                >
                                  <Pencil className="h-3 w-3" />
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  disabled={archivingArdId === item.id}
                                  onClick={() => void handleToggleArdArchive(item)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2.5 py-1.5 text-[11px] font-medium text-[#5E6C84] dark:text-[#8C9BAB] hover:text-[#172B4D] dark:hover:text-[#E2E8F0] transition disabled:opacity-60"
                                >
                                  {isArchived ? (
                                    <RotateCcw className="h-3 w-3" />
                                  ) : (
                                    <Archive className="h-3 w-3" />
                                  )}
                                  {archivingArdId === item.id
                                    ? 'Actualizando…'
                                    : isArchived
                                      ? 'Restaurar'
                                      : 'Archivar'}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </section>
        </div>
      )}

      {/* Live Governance Snapshot Footer */}
      <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 text-[#5E6C84] dark:text-[#8C9BAB]">
          <ShieldCheck className="h-4 w-4 text-[#0052CC] dark:text-[#579DFF] shrink-0" />
          <span>
            Paquete sincronizado con tus planes vigentes, TC S/ {exchangeRate.toFixed(2)}, IGV {igvRatePercent}%, {tenantsCount}{' '}
            {tenantsCount === 1 ? 'consultora' : 'consultoras'}, {activeArds.length} ARD activos y 4 normas ISO aisladas ({isoControls.length} controles).
          </span>
        </div>
        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#172B4D] dark:text-[#E2E8F0] shrink-0">
          <Building2 className="h-3.5 w-3.5 text-[#0052CC] dark:text-[#579DFF]" />
          <span>Dossiers ISO y TOGAF listos</span>
        </div>
      </section>
    </div>
  );
};
