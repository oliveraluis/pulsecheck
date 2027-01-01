import React, { useRef, useState } from 'react';
import {
  Check,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Lock,
  Plus,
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
  maskBirthDateLocal,
  maskDniLocal,
  maskEmailLocal,
  maskPhoneLocal,
  type DecryptedPiiItem,
} from '../lib/piiCrypto';
import type { EmployeeRecord } from '../types';

interface EmployeeDirectorySectionProps {
  employees: EmployeeRecord[];
  isAdminUser: boolean;
  decryptRole?: 'PLATFORM_OWNER' | 'ADMIN_MAESTRO' | 'ADMIN_RRHH';
  availableClients?: string[];
  availableSites?: string[];
  planLabel?: string;
  maxConsultants?: number;
  currentConsultants?: number;
  trialExpired?: boolean;
  onImportEmployees: (rows: ParsedEmployeeInput[]) => Promise<void>;
  onAuditPiiReveal?: (count: number) => void;
}

export const EmployeeDirectorySection: React.FC<EmployeeDirectorySectionProps> = ({
  employees,
  isAdminUser,
  decryptRole = 'ADMIN_RRHH',
  availableClients,
  availableSites,
  planLabel,
  maxConsultants,
  currentConsultants,
  trialExpired = false,
  onImportEmployees,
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

  const clientChoices = availableClients && availableClients.length > 0 ? availableClients : APP_CONFIG.clients;
  const siteChoices = availableSites && availableSites.length > 0 ? availableSites : APP_CONFIG.defaultSiteOptions;

  const [showManual, setShowManual] = useState(false);
  const [dni, setDni] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [roleTitle, setRoleTitle] = useState('Consultor');
  const [clientName, setClientName] = useState<string>(APP_CONFIG.defaultClient);
  const [project, setProject] = useState('Transformación Digital');
  const [defaultSite, setDefaultSite] = useState('Remoto');
  const [contractType, setContractType] = useState('Planilla');
  const [startDate, setStartDate] = useState('');
  const [manualError, setManualError] = useState('');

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

  return (
    <section className="rounded-xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#DFE1E6] dark:border-[#38414A] overflow-hidden">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-6 py-4 border-b border-[#DFE1E6] dark:border-[#38414A]">
        <div>
          <div className="flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 text-[#00875A] dark:text-[#4BCE97]" />
            <h2 className="text-sm font-semibold text-[#172B4D] dark:text-[#B6C2CF]">
              Padrón de colaboradores (PII cifrada AES-256-GCM)
            </h2>
          </div>
          <p className="text-xs text-[#5E6C84] dark:text-[#8C9BAB] mt-0.5">
            DNI, correo, teléfono y nacimiento protegidos y enmascarados por defecto.
            {typeof maxConsultants === 'number' && (
              <>
                {' · '}
                <span className="font-mono tabular-nums font-medium text-[#172B4D] dark:text-[#B6C2CF]">
                  {effectiveUsed}/{maxConsultants} consultores
                </span>
                {' (sin contar RR.HH. ni Gerente)'}
              </>
            )}
          </p>
        </div>

        {isAdminUser && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={revealing || employees.length === 0}
              onClick={handleToggleReveal}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition min-h-[38px] disabled:opacity-50"
            >
              {piiRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {revealing ? 'Descifrando…' : piiRevealed ? 'Ocultar PII' : 'Revelar PII'}
            </button>
            <button
              type="button"
              onClick={downloadEmployeesTemplateExcel}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7] dark:bg-[#1D2125] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A] transition min-h-[38px]"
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
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-3 py-2 text-xs font-medium text-white dark:text-[#1D2125] hover:opacity-95 transition min-h-[38px]"
            >
              <Upload className="h-3.5 w-3.5" />
              Importar Excel
            </button>

            <button
              type="button"
              onClick={() => setShowManual((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#DFE1E6] dark:border-[#38414A] px-3 py-2 text-xs font-medium text-[#172B4D] dark:text-[#B6C2CF] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition min-h-[38px]"
            >
              <Plus className="h-3.5 w-3.5" />
              Alta manual
            </button>
          </div>
        )}
      </div>

      {/* Preview parsed Excel rows before saving */}
      {(previewRows.length > 0 || parseErrors.length > 0) && (
        <div className="px-6 py-4 bg-[#F4F5F7]/70 dark:bg-[#1D2125]/70 border-b border-[#DFE1E6] dark:border-[#38414A] space-y-3">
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

      {/* Manual registration form */}
      {showManual && isAdminUser && (
        <form
          onSubmit={handleAddManual}
          className="px-6 py-4 bg-[#F4F5F7]/70 dark:bg-[#1D2125]/70 border-b border-[#DFE1E6] dark:border-[#38414A] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
        >
          <input
            type="text"
            required
            placeholder="DNI *"
            value={dni}
            onChange={(e) => setDni(e.target.value)}
            className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF]"
          />
          <input
            type="text"
            required
            placeholder="Nombre completo *"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
          />
          <input
            type="email"
            required
            placeholder="Correo electrónico *"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF]"
          />
          <input
            type="text"
            required
            placeholder="Teléfono / Celular *"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF]"
          />
          <input
            type="text"
            placeholder="Fecha de nacimiento (dd/mm/aaaa)"
            value={birthDate}
            onChange={(e) => setBirthDate(e.target.value)}
            className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF]"
          />
          <input
            type="text"
            placeholder="Cargo"
            value={roleTitle}
            onChange={(e) => setRoleTitle(e.target.value)}
            className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
          />
          <input
            type="text"
            list="tenant-clients-list"
            placeholder="Cliente"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
          />
          <datalist id="tenant-clients-list">
            {clientChoices.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <input
            type="text"
            placeholder="Proyecto"
            value={project}
            onChange={(e) => setProject(e.target.value)}
            className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
          />
          <select
            value={defaultSite}
            onChange={(e) => setDefaultSite(e.target.value)}
            className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
          >
            {siteChoices.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
          <select
            value={contractType}
            onChange={(e) => setContractType(e.target.value)}
            className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs text-[#172B4D] dark:text-[#B6C2CF]"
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
            className="rounded-md border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#B6C2CF]"
          />
          <button
            type="submit"
            disabled={importing}
            className="rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-3 py-2 text-xs font-medium text-white dark:text-[#1D2125] disabled:opacity-50"
          >
            {importing ? 'Guardando…' : 'Registrar colaborador'}
          </button>
          {manualError && (
            <p className="sm:col-span-2 lg:col-span-4 text-xs text-[#DE350B] dark:text-[#F87168]">
              {manualError}
            </p>
          )}
        </form>
      )}

      {revealError && (
        <div className="px-6 py-2.5 bg-[#DE350B]/5 border-b border-[#DE350B]/20 text-xs text-[#DE350B] dark:text-[#F87168]">
          {revealError}
        </div>
      )}

      {/* Roster Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#DFE1E6] dark:border-[#38414A] bg-[#F4F5F7]/60 dark:bg-[#1D2125]/60 text-xs font-medium text-[#5E6C84] dark:text-[#8C9BAB]">
              <th className="py-2.5 px-5 whitespace-nowrap">DNI</th>
              <th className="py-2.5 px-4 whitespace-nowrap">Colaborador / Email</th>
              <th className="py-2.5 px-4 whitespace-nowrap">Teléfono</th>
              <th className="py-2.5 px-4 whitespace-nowrap">F. Nacimiento</th>
              <th className="py-2.5 px-4 whitespace-nowrap">Cliente / Sede</th>
              <th className="py-2.5 px-5 whitespace-nowrap text-right">Estado acceso</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DFE1E6] dark:divide-[#38414A] text-xs">
            {employees.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-[#5E6C84] dark:text-[#8C9BAB]">
                  <Users className="mx-auto h-5 w-5 mb-1.5" />
                  Aún no hay colaboradores en el padrón. Importa un Excel o agrega uno manualmente.
                </td>
              </tr>
            ) : (
              employees.map((emp) => {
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
                const shownBirth = piiRevealed
                  ? dec?.birthDate || emp.birthDate || '—'
                  : emp.birthDateMasked || maskBirthDateLocal(emp.birthDate);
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
                    <td className="py-3 px-4 font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB] whitespace-nowrap">
                      {shownPhone}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#5E6C84] dark:text-[#8C9BAB] whitespace-nowrap">
                      {shownBirth}
                    </td>
                    <td className="py-3 px-4 text-[#5E6C84] dark:text-[#8C9BAB]">
                      {emp.clientName} · {emp.defaultSite}
                    </td>
                    <td className="py-3 px-5 text-right font-medium whitespace-nowrap">
                      <span
                        className={
                          emp.onboarded
                            ? 'text-[#00875A] dark:text-[#4BCE97]'
                            : 'text-[#FF991F] dark:text-[#F5CD47]'
                        }
                      >
                        {emp.onboarded ? 'Activo (onboarded)' : 'Pendiente activación'}
                      </span>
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
