import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Lock,
  Plus,
  Search,
  SlidersHorizontal,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import {
  downloadEmployeesTemplateExcel,
  parseEmployeesExcel,
  type ParsedEmployeeInput,
} from '../lib/excelImport';
import {
  decryptPiiBatch,
  maskDniLocal,
  maskEmailLocal,
  maskPhoneLocal,
  type DecryptedPiiItem,
} from '../lib/piiCrypto';
import { checkEmailDomainAdvisory } from '../lib/saasPlans';
import { getDefaultActivitiesForShift } from '../lib/timesheetEngine';
import type { DailyActivityEntry, EmployeeRecord } from '../types';

export interface CollaboratorTemplatePatch {
  anonymizedId: string;
  chapter: string;
  chapterLead: string;
  squad: string;
  standardDailyHours: number;
  defaultActivities: DailyActivityEntry[];
}

interface EmployeeDirectorySectionProps {
  employees: EmployeeRecord[];
  isAdminUser: boolean;
  decryptRole?: 'PLATFORM_OWNER' | 'ADMIN_MAESTRO' | 'ADMIN_RRHH';
  availableClients?: string[];
  availableSites?: string[];
  tenantDomains?: string[];
  openManualSignal?: number;
  planLabel?: string;
  maxConsultants?: number;
  currentConsultants?: number;
  trialExpired?: boolean;
  onImportEmployees: (rows: ParsedEmployeeInput[]) => Promise<void>;
  onUpdateCollaboratorTemplate?: (patch: CollaboratorTemplatePatch) => void;
  onAuditPiiReveal?: (count: number) => void;
}

type RosterFilter = 'todos' | 'activos' | 'pendientes';
const MOBILE_PAGE_SIZE = 5;

export const EmployeeDirectorySection: React.FC<EmployeeDirectorySectionProps> = ({
  employees,
  isAdminUser,
  decryptRole = 'ADMIN_RRHH',
  availableClients,
  availableSites,
  tenantDomains = [],
  openManualSignal = 0,
  planLabel,
  maxConsultants,
  currentConsultants,
  trialExpired = false,
  onImportEmployees,
  onUpdateCollaboratorTemplate,
  onAuditPiiReveal,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [previewRows, setPreviewRows] = useState<ParsedEmployeeInput[]>([]);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [piiRevealed, setPiiRevealed] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, DecryptedPiiItem>>({});
  const [revealError, setRevealError] = useState('');

  // Search & pagination for N consultants (mobile & desktop)
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<RosterFilter>('todos');
  const [mobileVisibleCount, setMobileVisibleCount] = useState(MOBILE_PAGE_SIZE);

  const clientChoices = availableClients && availableClients.length > 0 ? availableClients : APP_CONFIG.clients;
  const siteChoices = availableSites && availableSites.length > 0 ? availableSites : APP_CONFIG.defaultSiteOptions;

  const [showManual, setShowManual] = useState(false);
  const [showOptionalManualFields, setShowOptionalManualFields] = useState(false);
  const [dni, setDni] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [roleTitle, setRoleTitle] = useState('Consultor');
  const [clientName, setClientName] = useState<string>(clientChoices[0] || APP_CONFIG.defaultClient);
  const [project, setProject] = useState('Los Ardiles');
  const [chapter, setChapter] = useState('Backend');
  const [chapterLead, setChapterLead] = useState('Wilber Carrasco');
  const [standardDailyHours, setStandardDailyHours] = useState<number>(8);
  const [defaultSite, setDefaultSite] = useState('Remoto');
  const [contractType, setContractType] = useState('Planilla');
  const [startDate, setStartDate] = useState('');
  const [manualError, setManualError] = useState('');

  useEffect(() => {
    if (openManualSignal > 0 && isAdminUser) {
      setShowManual(true);
    }
  }, [openManualSignal, isAdminUser]);

  const emailDomainAdvisory = useMemo(
    () => checkEmailDomainAdvisory(email, tenantDomains),
    [email, tenantDomains]
  );

  // Inline template editor state (desktop RR.HH.)
  const [editingTemplateEmp, setEditingTemplateEmp] = useState<EmployeeRecord | null>(null);
  const [tplChapter, setTplChapter] = useState('');
  const [tplLead, setTplLead] = useState('');
  const [tplSquad, setTplSquad] = useState('');
  const [tplShiftHours, setTplShiftHours] = useState<number>(8);
  const [tplPrimaryActivity, setTplPrimaryActivity] = useState('Desarrollo');
  const [tplPrimaryHours, setTplPrimaryHours] = useState<number>(7.5);
  const [tplSecondaryActivity, setTplSecondaryActivity] = useState('Reuniones');
  const [tplSecondaryHours, setTplSecondaryHours] = useState<number>(0.5);

  const openTemplateEditor = (emp: EmployeeRecord) => {
    const hours = emp.standardDailyHours || 8;
    const defaults =
      emp.defaultActivities && emp.defaultActivities.length > 0
        ? emp.defaultActivities
        : getDefaultActivitiesForShift(hours);
    setEditingTemplateEmp(emp);
    setTplChapter(emp.chapter || 'Backend');
    setTplLead(emp.chapterLead || 'Wilber Carrasco');
    setTplSquad(emp.squad || emp.project || 'Los Ardiles');
    setTplShiftHours(hours);
    setTplPrimaryActivity(defaults[0]?.activity || 'Desarrollo');
    setTplPrimaryHours(defaults[0]?.hours ?? Math.max(0.5, hours - 0.5));
    setTplSecondaryActivity(defaults[1]?.activity || 'Reuniones');
    setTplSecondaryHours(defaults[1]?.hours ?? 0.5);
  };

  const handleSaveTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTemplateEmp || !onUpdateCollaboratorTemplate) return;
    const activities: DailyActivityEntry[] = [];
    if (tplPrimaryActivity.trim() && tplPrimaryHours > 0) {
      activities.push({
        activity: tplPrimaryActivity.trim(),
        hours: Number(tplPrimaryHours),
        recordType: 'Regular',
        notes: tplPrimaryActivity.trim(),
      });
    }
    if (tplSecondaryActivity.trim() && tplSecondaryHours > 0) {
      activities.push({
        activity: tplSecondaryActivity.trim(),
        hours: Number(tplSecondaryHours),
        recordType: 'Regular',
        notes: tplSecondaryActivity.trim(),
      });
    }
    onUpdateCollaboratorTemplate({
      anonymizedId: editingTemplateEmp.anonymizedId,
      chapter: tplChapter.trim() || 'Backend',
      chapterLead: tplLead.trim() || 'Chapter Lead',
      squad: tplSquad.trim() || editingTemplateEmp.project || 'General',
      standardDailyHours: tplShiftHours,
      defaultActivities:
        activities.length > 0 ? activities : getDefaultActivitiesForShift(tplShiftHours),
    });
    setEditingTemplateEmp(null);
  };

  useEffect(() => {
    setMobileVisibleCount(MOBILE_PAGE_SIZE);
  }, [searchQuery, statusFilter]);

  const filteredEmployees = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    return employees.filter((emp) => {
      if (statusFilter === 'activos' && !emp.onboarded) return false;
      if (statusFilter === 'pendientes' && emp.onboarded) return false;
      if (!term) return true;

      const dec = decryptedMap[emp.id];
      const searchable = [
        emp.fullName,
        emp.clientName,
        emp.defaultSite,
        emp.roleTitle,
        emp.dni,
        emp.dniMasked,
        emp.email,
        emp.emailMasked,
        dec?.dni,
        dec?.email,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return searchable.includes(term);
    });
  }, [employees, searchQuery, statusFilter, decryptedMap]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseErrors([]);
    try {
      const result = await parseEmployeesExcel(file);
      setPreviewRows(result.valid);
      setParseErrors(result.errors);
    } catch {
      setParseErrors(['No se pudo leer el archivo. Usa formato .xlsx, .xls o .csv.']);
      setPreviewRows([]);
    } finally {
      e.target.value = '';
    }
  };

  const effectiveUsed = typeof currentConsultants === 'number' ? currentConsultants : employees.length;
  const remainingSeats =
    typeof maxConsultants === 'number' ? Math.max(0, maxConsultants - effectiveUsed) : null;

  const handleConfirmImport = async () => {
    if (previewRows.length === 0) return;
    if (trialExpired) {
      setParseErrors(['La prueba gratuita de 30 días ha vencido. Activa un plan para importar nuevos consultores.']);
      return;
    }
    const existingDnis = new Set(employees.map((e) => e.dni.trim()));
    const netNewCount = previewRows.filter((r) => !existingDnis.has(r.dni.trim())).length;
    if (remainingSeats !== null && netNewCount > remainingSeats) {
      setParseErrors([
        `Tu plan${planLabel ? ` ${planLabel}` : ''} tiene ${remainingSeats} cupo(s) disponible(s) y estás intentando agregar ${netNewCount} consultores nuevos.`,
      ]);
      return;
    }
    setImporting(true);
    try {
      await onImportEmployees(previewRows);
      setPreviewRows([]);
      setParseErrors([]);
    } catch (err) {
      setParseErrors([err instanceof Error ? err.message : 'No se pudo completar la importación.']);
    } finally {
      setImporting(false);
    }
  };

  const handleAddManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualError('');
    if (trialExpired) {
      setManualError('La prueba gratuita de 30 días ha vencido. Activa un plan para registrar consultores.');
      return;
    }
    const isExisting = employees.some((emp) => emp.dni.trim() === dni.trim());
    if (!isExisting && remainingSeats !== null && remainingSeats <= 0) {
      setManualError(
        `Límite alcanzado (${effectiveUsed}/${maxConsultants} consultores). Actualiza tu plan para agregar más.`
      );
      return;
    }
    if (dni.trim().length < 6 || fullName.trim().length < 2 || !email.includes('@') || phone.trim().length < 6) {
      setManualError('Completa DNI, nombre completo, correo válido y teléfono.');
      return;
    }
    setImporting(true);
    try {
      await onImportEmployees([
        {
          dni: dni.trim(),
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          birthDate: birthDate.trim(),
          roleTitle: roleTitle.trim() || 'Consultor',
          clientName: clientName.trim() || APP_CONFIG.defaultClient,
          project: project.trim() || 'Asignación General',
          chapter: chapter.trim() || 'Backend',
          chapterLead: chapterLead.trim() || 'Wilber Carrasco',
          squad: project.trim() || 'Asignación General',
          standardDailyHours,
          defaultActivities: getDefaultActivitiesForShift(standardDailyHours),
          defaultSite: defaultSite.trim() || 'Remoto',
          contractType: contractType.trim() || 'Planilla',
          startDate: startDate.trim(),
        },
      ]);
      setDni('');
      setFullName('');
      setEmail('');
      setPhone('');
      setBirthDate('');
      setStartDate('');
      setShowManual(false);
      setShowOptionalManualFields(false);
    } catch (err) {
      setManualError(err instanceof Error ? err.message : 'No se pudo registrar.');
    } finally {
      setImporting(false);
    }
  };

  const handleToggleReveal = async () => {
    setRevealError('');
    if (piiRevealed) {
      setPiiRevealed(false);
      setDecryptedMap({});
      return;
    }
    const encryptedItems = employees.filter((e) => e.dniEnc || e.emailEnc || e.phoneEnc);
    if (encryptedItems.length > 0) {
      setRevealing(true);
      try {
        const res = await decryptPiiBatch(
          encryptedItems.map((e) => ({
            id: e.id,
            dniEnc: e.dniEnc,
            emailEnc: e.emailEnc,
            phoneEnc: e.phoneEnc,
            birthDateEnc: e.birthDateEnc,
          })),
          decryptRole
        );
        const nextMap: Record<string, DecryptedPiiItem> = {};
        for (const item of res) nextMap[item.id] = item;
        setDecryptedMap(nextMap);
      } catch (err) {
        setRevealError(err instanceof Error ? err.message : 'No se pudo descifrar.');
        setRevealing(false);
        return;
      } finally {
        setRevealing(false);
      }
    }
    setPiiRevealed(true);
    onAuditPiiReveal?.(employees.length);
  };

  const mobileEmployees = filteredEmployees.slice(0, mobileVisibleCount);
  const mobileRemaining = Math.max(0, filteredEmployees.length - mobileEmployees.length);

  return (
    <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] overflow-hidden">
      {/* Header + Actions (Excel template & import strictly hidden on mobile < md) */}
      <div className="px-4 sm:px-6 py-4 border-b border-[#E4E6EB] dark:border-[#38414A] space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 text-[#00875A] dark:text-[#4BCE97] shrink-0" />
              <h2 className="text-sm font-semibold text-[#172B4D] dark:text-[#E2E8F0]">
                <span className="md:hidden">Directorio de colaboradores</span>
                <span className="hidden md:inline">Padrón de colaboradores</span>
              </h2>
            </div>
            <p className="hidden md:block text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
              Datos personales protegidos y enmascarados por defecto.
              {typeof maxConsultants === 'number' && (
                <>
                  {' · '}
                  <span className="font-mono tabular-nums font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                    {effectiveUsed}/{maxConsultants} consultores
                  </span>
                </>
              )}
            </p>
          </div>

          {isAdminUser && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowManual((p) => !p)}
                className="flex-1 md:flex-none inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0052CC] dark:bg-[#579DFF] md:bg-transparent md:dark:bg-transparent md:border md:border-[#E4E6EB] md:dark:border-[#38414A] px-3.5 py-2 text-xs font-semibold md:font-medium text-white dark:text-[#1D2125] md:text-[#172B4D] md:dark:text-[#E2E8F0] md:hover:bg-[#F7F8FA] md:dark:hover:bg-[#2C333A] transition min-h-[44px] md:min-h-[38px] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                {showManual ? 'Cerrar alta' : 'Alta manual'}
              </button>

              <button
                type="button"
                disabled={revealing || employees.length === 0}
                onClick={handleToggleReveal}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition min-h-[44px] md:min-h-[38px] disabled:opacity-50 whitespace-nowrap"
              >
                {piiRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {revealing ? 'Cargando…' : piiRevealed ? 'Ocultar datos' : 'Ver datos'}
              </button>

              {/* Desktop-only bulk Excel operations */}
              <button
                type="button"
                onClick={downloadEmployeesTemplateExcel}
                className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition min-h-[38px] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Plantilla Excel
              </button>

              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="hidden md:inline-flex items-center gap-1.5 rounded-lg bg-[#0052CC] dark:bg-[#579DFF] px-3 py-2 text-xs font-medium text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[38px] whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" />
                Importar Excel
              </button>
            </div>
          )}
        </div>

        {/* Instant Search + Filter bar (mobile & desktop for N consultants) */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-[#5E6C84] dark:text-[#8C9BAB] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por nombre, cliente, DNI o correo…"
              className="w-full rounded-xl border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] pl-9 pr-9 py-2 text-xs text-[#172B4D] dark:text-[#E2E8F0] min-h-[44px] sm:min-h-[38px] focus:bg-[#FFFFFF] dark:focus:bg-[#22272B]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-[#5E6C84] dark:text-[#8C9BAB]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2">
            <div className="flex-1 sm:flex-none grid grid-cols-3 sm:inline-flex items-center rounded-lg bg-[#F4F5F7] dark:bg-[#1D2125] p-1 border border-[#DFE1E6] dark:border-[#38414A]">
              {(
                [
                  { id: 'todos', label: 'Todos' },
                  { id: 'activos', label: 'Activos' },
                  { id: 'pendientes', label: 'Pend.' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap min-h-[36px] sm:min-h-[30px] ${
                    statusFilter === tab.id
                      ? 'bg-[#FFFFFF] dark:bg-[#22272B] text-[#172B4D] dark:text-[#B6C2CF] shadow-xs'
                      : 'text-[#5E6C84] dark:text-[#8C9BAB]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="hidden sm:inline text-xs font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB] whitespace-nowrap">
              {filteredEmployees.length}/{employees.length}
            </span>
          </div>
        </div>
      </div>

      {/* Desktop-only preview of parsed Excel rows */}
      {(previewRows.length > 0 || parseErrors.length > 0) && (
        <div className="hidden md:block px-6 py-4 bg-[#F4F5F7]/70 dark:bg-[#1D2125]/70 border-b border-[#DFE1E6] dark:border-[#38414A] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              <FileSpreadsheet className="h-4 w-4 text-[#00875A] dark:text-[#4BCE97]" />
              <span>Vista previa: {previewRows.length} registros listos para importar</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPreviewRows([]);
                  setParseErrors([]);
                }}
                className="inline-flex items-center gap-1 text-xs text-[#5E6C84] dark:text-[#8C9BAB] hover:underline px-2 py-1"
              >
                <X className="h-3.5 w-3.5" />
                Descartar
              </button>
              {previewRows.length > 0 && (
                <button
                  type="button"
                  disabled={importing}
                  onClick={handleConfirmImport}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#00875A] dark:bg-[#4BCE97] px-3 py-1.5 text-xs font-medium text-white dark:text-[#1D2125] disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  {importing ? 'Importando…' : 'Confirmar importación'}
                </button>
              )}
            </div>
          </div>

          {parseErrors.length > 0 && (
            <div className="rounded-md border border-[#FF991F]/40 bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs text-[#DE350B] dark:text-[#F87168] space-y-0.5">
              {parseErrors.slice(0, 5).map((err, i) => (
                <p key={i}>{err}</p>
              ))}
            </div>
          )}

          {previewRows.length > 0 && (
            <div className="overflow-x-auto rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#DFE1E6] dark:border-[#38414A] text-[#5E6C84] dark:text-[#8C9BAB]">
                  <tr>
                    <th className="py-2 px-3">DNI</th>
                    <th className="py-2 px-3">Nombre</th>
                    <th className="py-2 px-3">Email</th>
                    <th className="py-2 px-3">Teléfono</th>
                    <th className="py-2 px-3">Cliente · Sede</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DFE1E6] dark:divide-[#38414A]">
                  {previewRows.slice(0, 6).map((r, i) => (
                    <tr key={i}>
                      <td className="py-2 px-3 font-mono">{r.dni}</td>
                      <td className="py-2 px-3 font-medium text-[#172B4D] dark:text-[#B6C2CF]">{r.fullName}</td>
                      <td className="py-2 px-3 font-mono text-[#5E6C84] dark:text-[#8C9BAB]">{r.email}</td>
                      <td className="py-2 px-3 font-mono">{r.phone}</td>
                      <td className="py-2 px-3 text-[#5E6C84] dark:text-[#8C9BAB]">
                        {r.clientName} · {r.defaultSite}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Manual registration form (ergonomic on mobile + full on desktop) */}
      {showManual && isAdminUser && (
        <form
          onSubmit={handleAddManual}
          className="px-4 sm:px-6 py-4 bg-[#F4F5F7]/70 dark:bg-[#1D2125]/70 border-b border-[#DFE1E6] dark:border-[#38414A] space-y-3"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              Alta manual de consultor
            </p>
            <span className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
              Campos * obligatorios
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            <input
              type="text"
              inputMode="numeric"
              required
              placeholder="DNI *"
              value={dni}
              onChange={(e) => setDni(e.target.value)}
              className="rounded-lg sm:rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2.5 sm:py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF] min-h-[44px] sm:min-h-[38px]"
            />
            <input
              type="text"
              required
              placeholder="Nombre completo *"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="rounded-lg sm:rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2.5 sm:py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF] min-h-[44px] sm:min-h-[38px]"
            />
            <input
              type="email"
              required
              placeholder="Correo electrónico *"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-lg sm:rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2.5 sm:py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF] min-h-[44px] sm:min-h-[38px]"
            />
            <input
              type="tel"
              required
              placeholder="Teléfono / Celular *"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="rounded-lg sm:rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2.5 sm:py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF] min-h-[44px] sm:min-h-[38px]"
            />
            <input
              type="text"
              list="tenant-clients-list"
              placeholder="Cliente"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              className="rounded-lg sm:rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2.5 sm:py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF] min-h-[44px] sm:min-h-[38px]"
            />
            <datalist id="tenant-clients-list">
              {clientChoices.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <select
              value={defaultSite}
              onChange={(e) => setDefaultSite(e.target.value)}
              className="rounded-lg sm:rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2.5 sm:py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF] min-h-[44px] sm:min-h-[38px]"
            >
              {siteChoices.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>

            {/* Optional fields: always visible on md+, collapsible on mobile */}
            <div className="sm:hidden">
              <button
                type="button"
                onClick={() => setShowOptionalManualFields((p) => !p)}
                className="text-xs font-medium text-[#0052CC] dark:text-[#579DFF] inline-flex items-center gap-1 py-1"
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${showOptionalManualFields ? 'rotate-180' : ''}`}
                />
                {showOptionalManualFields ? 'Ocultar campos opcionales' : 'Agregar cargo, proyecto o contrato (opcional)'}
              </button>
            </div>

            <input
              type="text"
              placeholder="Cargo"
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
              className={`${showOptionalManualFields ? 'block' : 'hidden sm:block'} rounded-lg sm:rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2.5 sm:py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF] min-h-[44px] sm:min-h-[38px]`}
            />
            <input
              type="text"
              placeholder="Squad / Proyecto"
              value={project}
              onChange={(e) => setProject(e.target.value)}
              className={`${showOptionalManualFields ? 'block' : 'hidden sm:block'} rounded-lg sm:rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2.5 sm:py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF] min-h-[44px] sm:min-h-[38px]`}
            />
            <input
              type="text"
              placeholder="Chapter / Equipo (ej. Backend)"
              value={chapter}
              onChange={(e) => setChapter(e.target.value)}
              className={`${showOptionalManualFields ? 'block' : 'hidden sm:block'} rounded-lg sm:rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2.5 sm:py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF] min-h-[44px] sm:min-h-[38px]`}
            />
            <input
              type="text"
              placeholder="Chapter Lead / Gestor"
              value={chapterLead}
              onChange={(e) => setChapterLead(e.target.value)}
              className={`${showOptionalManualFields ? 'block' : 'hidden sm:block'} rounded-lg sm:rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2.5 sm:py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF] min-h-[44px] sm:min-h-[38px]`}
            />
            <select
              value={standardDailyHours}
              onChange={(e) => setStandardDailyHours(Number(e.target.value) || 8)}
              className={`${showOptionalManualFields ? 'block' : 'hidden sm:block'} rounded-lg sm:rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2.5 sm:py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF] min-h-[44px] sm:min-h-[38px]`}
            >
              <option value={8}>Jornada estándar: 8 h / día</option>
              <option value={9}>Jornada estándar: 9 h / día</option>
              <option value={6}>Jornada parcial: 6 h / día</option>
            </select>
            <input
              type="text"
              placeholder="Fecha de nacimiento (dd/mm/aaaa)"
              value={birthDate}
              onChange={(e) => setBirthDate(e.target.value)}
              className={`${showOptionalManualFields ? 'block' : 'hidden sm:block'} rounded-lg sm:rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2.5 sm:py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF] min-h-[44px] sm:min-h-[38px]`}
            />
            <select
              value={contractType}
              onChange={(e) => setContractType(e.target.value)}
              className={`${showOptionalManualFields ? 'block' : 'hidden sm:block'} rounded-lg sm:rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2.5 sm:py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF] min-h-[44px] sm:min-h-[38px]`}
            >
              <option value="Planilla">Planilla</option>
              <option value="Locación de Servicios">Locación de Servicios</option>
              <option value="Freelance">Freelance</option>
            </select>
            <input
              type="text"
              placeholder="Fecha ingreso (dd/mm/aaaa)"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className={`${showOptionalManualFields ? 'block' : 'hidden sm:block'} rounded-lg sm:rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2.5 sm:py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF] min-h-[44px] sm:min-h-[38px]`}
            />

            <button
              type="submit"
              disabled={importing}
              className="rounded-lg sm:rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-4 py-2.5 sm:py-2 text-xs font-semibold text-white dark:text-[#1D2125] disabled:opacity-50 min-h-[48px] sm:min-h-[38px]"
            >
              {importing ? 'Guardando…' : 'Registrar colaborador'}
            </button>
          </div>

          {emailDomainAdvisory.mismatch && (
            <div className="rounded-lg border border-[#FF991F]/40 bg-[#FF991F]/8 px-3 py-2 text-[11px] text-[#974F0C] dark:text-[#F5CD47] flex items-start gap-2">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{emailDomainAdvisory.message}</span>
            </div>
          )}

          {manualError && (
            <p className="text-xs text-[#DE350B] dark:text-[#F87168]">{manualError}</p>
          )}
        </form>
      )}

      {revealError && (
        <div className="px-4 sm:px-6 py-2.5 bg-[#DE350B]/5 border-b border-[#DE350B]/20 text-xs text-[#DE350B] dark:text-[#F87168]">
          {revealError}
        </div>
      )}

      {/* Mobile Compact Card List (no table, paginated 5-by-5 for N consultants) */}
      <div className="md:hidden divide-y divide-[#DFE1E6] dark:divide-[#38414A]">
        {filteredEmployees.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-[#5E6C84] dark:text-[#8C9BAB]">
            <Users className="mx-auto h-5 w-5 mb-1.5" />
            {employees.length === 0
              ? 'Aún no hay consultores registrados. Usa “Alta manual” arriba.'
              : 'No se encontraron consultores con esa búsqueda.'}
          </div>
        ) : (
          <>
            {mobileEmployees.map((emp) => {
              const dec = decryptedMap[emp.id];
              const shownDni = piiRevealed
                ? dec?.dni || emp.dni
                : emp.dniMasked || maskDniLocal(emp.dni);
              const shownEmail = piiRevealed
                ? dec?.email || emp.email
                : emp.emailMasked || maskEmailLocal(emp.email);
              const shownPhone = piiRevealed
                ? dec?.phone || emp.phone
                : emp.phoneMasked || maskPhoneLocal(emp.phone);

              return (
                <div key={emp.id} className="px-4 py-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-[#172B4D] dark:text-[#B6C2CF] truncate">
                      {emp.fullName}
                    </p>
                    <span
                      className={`text-xs font-medium shrink-0 ${
                        emp.onboarded
                          ? 'text-[#00875A] dark:text-[#4BCE97]'
                          : 'text-[#FF991F] dark:text-[#F5CD47]'
                      }`}
                    >
                      {emp.onboarded ? 'Activo' : 'Pendiente'}
                    </span>
                  </div>
                  <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                    {emp.clientName} · {emp.defaultSite}
                  </p>
                  <p className="font-mono text-[11px] tabular-nums text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                    DNI {shownDni} · {shownPhone} · {shownEmail}
                  </p>
                </div>
              );
            })}

            {mobileRemaining > 0 && (
              <button
                type="button"
                onClick={() => setMobileVisibleCount((c) => c + 10)}
                className="w-full py-3 px-4 text-xs font-medium text-[#0052CC] dark:text-[#579DFF] flex items-center justify-center gap-1 min-h-[44px] hover:bg-[#F4F5F7]/60 dark:hover:bg-[#2C333A]/50 transition"
              >
                <ChevronDown className="h-3.5 w-3.5" />
                Ver {Math.min(mobileRemaining, 10)} consultores más ({mobileRemaining} restantes)
              </button>
            )}
          </>
        )}
      </div>

      {/* Desktop Inline Template Editor (Chapter, Lead, Squad, 8h/9h & default activities) */}
      {editingTemplateEmp && isAdminUser && onUpdateCollaboratorTemplate && (
        <form
          onSubmit={handleSaveTemplate}
          className="hidden md:block px-6 py-4 bg-[#F4F5F7] dark:bg-[#1D2125] border-b border-[#DFE1E6] dark:border-[#38414A] space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
                Plantilla de reporte y actividades — {editingTemplateEmp.fullName}
              </p>
              <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                Prellena el cierre de jornada en 1 toque y los reportes mensuales de RR.HH.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditingTemplateEmp(null)}
              className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] hover:underline"
            >
              Cerrar
            </button>
          </div>
          <div className="grid grid-cols-4 gap-2.5">
            <div>
              <label className="block text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">Chapter / Equipo</label>
              <input
                type="text"
                value={tplChapter}
                onChange={(e) => setTplChapter(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2.5 py-1.5 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">Chapter Lead / Gestor</label>
              <input
                type="text"
                value={tplLead}
                onChange={(e) => setTplLead(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2.5 py-1.5 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">Squad / Proyecto</label>
              <input
                type="text"
                value={tplSquad}
                onChange={(e) => setTplSquad(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2.5 py-1.5 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">Jornada diaria</label>
              <select
                value={tplShiftHours}
                onChange={(e) => {
                  const next = Number(e.target.value) || 8;
                  setTplShiftHours(next);
                  setTplPrimaryHours(Math.max(0.5, Number((next - tplSecondaryHours).toFixed(2))));
                }}
                className="mt-1 w-full rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2.5 py-1.5 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF]"
              >
                <option value={8}>8 h / día</option>
                <option value={9}>9 h / día</option>
                <option value={6}>6 h / día</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-5 gap-2.5 items-end">
            <div className="col-span-2">
              <label className="block text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">Actividad principal (horas)</label>
              <div className="mt-1 flex gap-1.5">
                <input
                  type="text"
                  value={tplPrimaryActivity}
                  onChange={(e) => setTplPrimaryActivity(e.target.value)}
                  className="flex-1 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2.5 py-1.5 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
                />
                <input
                  type="number"
                  step={0.5}
                  min={0.5}
                  max={12}
                  value={tplPrimaryHours}
                  onChange={(e) => setTplPrimaryHours(Number(e.target.value) || 0)}
                  className="w-18 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2 py-1.5 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF]"
                />
              </div>
            </div>
            <div className="col-span-2">
              <label className="block text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">Actividad secundaria (horas)</label>
              <div className="mt-1 flex gap-1.5">
                <input
                  type="text"
                  value={tplSecondaryActivity}
                  onChange={(e) => setTplSecondaryActivity(e.target.value)}
                  className="flex-1 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2.5 py-1.5 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
                />
                <input
                  type="number"
                  step={0.5}
                  min={0}
                  max={8}
                  value={tplSecondaryHours}
                  onChange={(e) => setTplSecondaryHours(Number(e.target.value) || 0)}
                  className="w-18 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-2 py-1.5 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF]"
                />
              </div>
            </div>
            <button
              type="submit"
              className="rounded-md bg-[#00875A] dark:bg-[#4BCE97] px-3 py-1.5 text-xs font-semibold text-white dark:text-[#1D2125] min-h-[34px]"
            >
              Guardar plantilla
            </button>
          </div>
        </form>
      )}

      {/* Desktop Full Roster Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/60 dark:bg-[#1D2125]/60 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
              <th className="py-2.5 px-5 whitespace-nowrap">DNI</th>
              <th className="py-2.5 px-4 whitespace-nowrap">Colaborador / Email</th>
              <th className="py-2.5 px-4 whitespace-nowrap">Chapter / Jornada</th>
              <th className="py-2.5 px-4 whitespace-nowrap">Teléfono</th>
              <th className="py-2.5 px-4 whitespace-nowrap">Cliente / Sede</th>
              <th className="py-2.5 px-5 whitespace-nowrap text-right">Estado / Plantilla</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DFE1E6] dark:divide-[#38414A] text-xs">
            {filteredEmployees.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-[#5E6C84] dark:text-[#8C9BAB]">
                  <Users className="mx-auto h-5 w-5 mb-1.5" />
                  {employees.length === 0
                    ? 'Aún no hay colaboradores en el padrón. Importa un Excel o agrega uno manualmente.'
                    : 'No se encontraron colaboradores con ese filtro.'}
                </td>
              </tr>
            ) : (
              filteredEmployees.map((emp) => {
                const dec = decryptedMap[emp.id];
                const shownDni = piiRevealed
                  ? dec?.dni || emp.dni
                  : emp.dniMasked || maskDniLocal(emp.dni);
                const shownEmail = piiRevealed
                  ? dec?.email || emp.email
                  : emp.emailMasked || maskEmailLocal(emp.email);
                const shownPhone = piiRevealed
                  ? dec?.phone || emp.phone
                  : emp.phoneMasked || maskPhoneLocal(emp.phone);
                return (
                  <tr key={emp.id} className="hover:bg-[#F4F5F7]/50 dark:hover:bg-[#2C333A]/50">
                    <td className="py-3 px-5 font-mono tabular-nums text-[#172B4D] dark:text-[#B6C2CF] whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        {emp.piiEncrypted && <Lock className="h-3 w-3 text-[#00875A] dark:text-[#4BCE97]" />}
                        {shownDni}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#172B4D] dark:text-[#B6C2CF]">{emp.fullName}</div>
                      <div className="font-mono text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                        {shownEmail} · {emp.contractType || 'Planilla'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-[#5E6C84] dark:text-[#8C9BAB]">
                      <div className="text-[#172B4D] dark:text-[#B6C2CF] font-medium">
                        {emp.chapter || 'Backend'} · <span className="font-mono tabular-nums">{emp.standardDailyHours || 8}h</span>
                      </div>
                      <div className="text-[11px]">
                        {emp.chapterLead || 'Wilber Carrasco'} · {emp.squad || emp.project}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB] whitespace-nowrap">
                      {shownPhone}
                    </td>
                    <td className="py-3 px-4 text-[#5E6C84] dark:text-[#8C9BAB]">
                      {emp.clientName} · {emp.defaultSite}
                    </td>
                    <td className="py-3 px-5 text-right font-medium whitespace-nowrap">
                      <div className="inline-flex items-center gap-2.5">
                        <span
                          className={
                            emp.onboarded
                              ? 'text-[#00875A] dark:text-[#4BCE97]'
                              : 'text-[#FF991F] dark:text-[#F5CD47]'
                          }
                        >
                          {emp.onboarded ? 'Activo' : 'Pendiente'}
                        </span>
                        {isAdminUser && onUpdateCollaboratorTemplate && (
                          <button
                            type="button"
                            onClick={() => openTemplateEditor(emp)}
                            className="inline-flex items-center gap-1 rounded border border-[#DFE1E6] dark:border-[#38414A] px-2 py-1 text-[11px] text-[#0052CC] dark:text-[#579DFF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A]"
                          >
                            <SlidersHorizontal className="h-3 w-3" />
                            Plantilla
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
