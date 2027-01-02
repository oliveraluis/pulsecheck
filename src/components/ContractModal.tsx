import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileCheck2,
  FileText,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import { requestServerLoginOtp, verifyServerLoginOtp } from '../lib/deviceAuth';
import {
  buildCanonicalContractText,
  buildContractClauses,
  computeContractSha256,
  downloadContractHtmlFile,
  formatLimaDateTime,
  normalizeLegalProvider,
} from '../lib/legalContract';
import { maskDniLocal, maskEmailLocal } from '../lib/piiCrypto';
import type { ConsultoraTenant, LegalProviderProfile, TenantContractRecord } from '../types';

export interface SignedContractPayload {
  signerName: string;
  signerRole: string;
  signerDniMasked: string;
  signerEmailMasked: string;
  authMethod: 'OTP_EMAIL';
  documentHash: string;
  signedAtIso: string;
  acceptedNda: boolean;
  acceptedDataProtection: boolean;
  acceptedServiceTerms: boolean;
}

interface ContractModalProps {
  tenant: ConsultoraTenant;
  contract: TenantContractRecord;
  provider?: LegalProviderProfile;
  mode: 'view' | 'sign';
  signerEmail?: string;
  signerEmailEnc?: string;
  signerDefaultName?: string;
  onClose?: () => void;
  onSigned?: (payload: SignedContractPayload) => Promise<void> | void;
}

export const ContractModal: React.FC<ContractModalProps> = ({
  tenant,
  contract,
  provider,
  mode,
  signerEmail,
  signerEmailEnc,
  signerDefaultName,
  onClose,
  onSigned,
}) => {
  const effectiveProvider = useMemo(
    () => normalizeLegalProvider(contract.providerSnapshot || provider),
    [contract.providerSnapshot, provider]
  );

  const clauses = useMemo(
    () => buildContractClauses(tenant, effectiveProvider),
    [tenant, effectiveProvider]
  );

  const isAlreadySigned = contract.status === 'firmado';
  const showSigningFlow = mode === 'sign' && !isAlreadySigned;

  const [signerName, setSignerName] = useState(
    (signerDefaultName || tenant.managerName || '').replace(/\s*\(Admin Maestro\)\s*$/i, '').trim()
  );
  const [signerRole, setSignerRole] = useState('Gerente de Servicio / Representante Autorizado');
  const [signerDni, setSignerDni] = useState('');
  const [acceptedService, setAcceptedService] = useState(false);
  const [acceptedNda, setAcceptedNda] = useState(false);
  const [acceptedData, setAcceptedData] = useState(false);

  const [otpStep, setOtpStep] = useState<'review' | 'otp'>('review');
  const [challengeId, setChallengeId] = useState('');
  const [maskedDest, setMaskedDest] = useState('');
  const [previewCode, setPreviewCode] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleDownload = () => {
    downloadContractHtmlFile(tenant, { ...contract, providerSnapshot: effectiveProvider });
  };

  const handleRequestSignOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanName = signerName.trim();
    const cleanRole = signerRole.trim();
    const cleanDni = signerDni.replace(/[^a-zA-Z0-9]/g, '').trim();

    if (cleanName.length < 3) {
      setError('Ingresa tu nombre completo tal como figura en tu documento de identidad.');
      return;
    }
    if (cleanRole.length < 3) {
      setError('Indica tu cargo o representación en la consultora.');
      return;
    }
    if (cleanDni.length < 8) {
      setError('Ingresa un DNI o CE válido (mínimo 8 caracteres).');
      return;
    }
    if (!acceptedService || !acceptedNda || !acceptedData) {
      setError('Debes marcar las 3 declaraciones de aceptación legal para continuar.');
      return;
    }

    const emailToUse = (signerEmail || tenant.managerEmail || '').trim().toLowerCase();
    if (!emailToUse && !signerEmailEnc && !tenant.managerEmailEnc) {
      setError('No se encontró un correo autorizado del Gerente para enviar el código OTP.');
      return;
    }

    setBusy(true);
    const res = await requestServerLoginOtp({
      tenantId: tenant.id,
      userKey: emailToUse || `sign_${tenant.id}`,
      email: emailToUse,
      emailEnc: signerEmailEnc || tenant.managerEmailEnc,
      userName: cleanName,
    });
    setBusy(false);

    if (!res.ok) {
      setError(res.error || 'No se pudo enviar el código OTP para la firma electrónica.');
      return;
    }

    setChallengeId(res.challengeId);
    setMaskedDest(res.maskedDestination);
    setPreviewCode(res.deliveryMode === 'dev_preview' ? res.previewCode || '' : '');
    setOtpCode('');
    setOtpStep('otp');
  };

  const handleVerifySignOtp = async (candidateCode?: string) => {
    const clean = (candidateCode ?? otpCode).replace(/\D/g, '').slice(0, 6);
    if (clean.length < 6) {
      setError('Ingresa los 6 dígitos del código OTP recibido en tu correo.');
      return;
    }
    setBusy(true);
    setError('');
    const verifyRes = await verifyServerLoginOtp({ challengeId, code: clean });
    if (!verifyRes.ok) {
      setBusy(false);
      setError(verifyRes.error || 'Código OTP incorrecto o expirado.');
      return;
    }

    try {
      const signedAtIso = new Date().toISOString();
      const canonical = buildCanonicalContractText(tenant, {
        ...contract,
        providerSnapshot: effectiveProvider,
      });
      const hashPayload = `${canonical}\n\nFIRMADO_POR:${signerName.trim()}|CARGO:${signerRole.trim()}|FECHA:${signedAtIso}`;
      const documentHash = await computeContractSha256(hashPayload);
      const dniMasked = maskDniLocal(signerDni.trim());
      const rawEmail = (signerEmail || tenant.managerEmail || '').trim();
      const emailMasked = rawEmail.includes('•')
        ? rawEmail
        : rawEmail
          ? maskEmailLocal(rawEmail)
          : tenant.managerEmailMasked || maskedDest || 'gerente@consultora';

      if (onSigned) {
        await onSigned({
          signerName: signerName.trim(),
          signerRole: signerRole.trim(),
          signerDniMasked: dniMasked,
          signerEmailMasked: emailMasked,
          authMethod: 'OTP_EMAIL',
          documentHash,
          signedAtIso,
          acceptedNda,
          acceptedDataProtection: acceptedData,
          acceptedServiceTerms: acceptedService,
        });
      }
      setPreviewCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la firma electrónica.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Contrato de Prestación de Servicio SaaS y Confidencialidad (NDA)"
    >
      <div className="my-auto w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl bg-[#FFFFFF] dark:bg-[#22272B] border border-[#E4E6EB] dark:border-[#38414A] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125]">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                isAlreadySigned
                  ? 'bg-[#00875A]/12 text-[#00875A] dark:text-[#4BCE97]'
                  : 'bg-[#0052CC]/10 text-[#0052CC] dark:text-[#579DFF]'
              }`}
            >
              {isAlreadySigned ? <FileCheck2 className="h-5 w-5" /> : <FileText className="h-5 w-5" />}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-semibold text-[#172B4D] dark:text-[#F1F5F9] truncate">
                  Contrato SaaS y Acuerdo de Confidencialidad (NDA)
                </h2>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                    isAlreadySigned
                      ? 'bg-[#E3FCEF] text-[#006644] dark:bg-[#1C3329] dark:text-[#4BCE97]'
                      : 'bg-[#FFF7E6] text-[#B26A00] dark:bg-[#332B1A] dark:text-[#F5CD47]'
                  }`}
                >
                  {isAlreadySigned ? 'Firmado electrónicamente' : 'Pendiente de firma'}
                </span>
              </div>
              <p className="mt-0.5 font-mono text-[11px] text-[#5E6C84] dark:text-[#8C9BAB] truncate">
                {contract.contractCode} · {contract.version} · {tenant.name} (RUC {tenant.ruc || 'Por completar'})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-1.5 text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0] hover:bg-[#F4F5F7] dark:hover:bg-[#2C333A] transition"
            >
              <Download className="h-3.5 w-3.5" />
              Descargar / Imprimir PDF
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-[#5E6C84] dark:text-[#8C9BAB] hover:bg-[#EBECF0] dark:hover:bg-[#2C333A]"
                aria-label="Cerrar contrato"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Contract Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {showSigningFlow && (
            <div className="rounded-xl border border-[#0052CC]/25 dark:border-[#579DFF]/35 bg-[#0052CC]/5 dark:bg-[#579DFF]/10 p-4 flex items-start gap-3">
              <ShieldCheck className="h-5 w-5 text-[#0052CC] dark:text-[#579DFF] shrink-0 mt-0.5" />
              <div className="text-xs text-[#172B4D] dark:text-[#E2E8F0] leading-relaxed">
                <p className="font-semibold">
                  Firma electrónica requerida para activar el entorno de {tenant.name}
                </p>
                <p className="mt-0.5 text-[#5E6C84] dark:text-[#9FADBC]">
                  Revisa las cláusulas de prestación del servicio SaaS, confidencialidad (NDA) y protección de datos personales (Ley N° 29733), y confirma tu aceptación mediante un código OTP enviado a tu correo corporativo.
                </p>
              </div>
            </div>
          )}

          {/* Parties Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] p-4 space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0052CC] dark:text-[#579DFF]">
                El Proveedor (Titular de Kaypi)
              </p>
              <p className="text-sm font-semibold text-[#172B4D] dark:text-[#F1F5F9]">
                {effectiveProvider.fullName}
              </p>
              <p className="text-xs text-[#5E6C84] dark:text-[#9FADBC]">
                {effectiveProvider.businessType} · Plataforma Kaypi
              </p>
              <p className="text-xs font-mono text-[#172B4D] dark:text-[#E2E8F0]">
                DNI: {effectiveProvider.dni} · RUC: {effectiveProvider.ruc}
              </p>
              <p className="text-xs text-[#5E6C84] dark:text-[#9FADBC]">
                Domicilio: {effectiveProvider.address}
              </p>
              <p className="text-xs font-mono text-[#5E6C84] dark:text-[#9FADBC]">
                Notificaciones: {effectiveProvider.notificationEmail}
              </p>
            </div>

            <div className="rounded-xl border border-[#E4E6EB] dark:border-[#38414A] bg-[#F7F8FA] dark:bg-[#1D2125] p-4 space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#00875A] dark:text-[#4BCE97]">
                La Consultora (Cliente SaaS)
              </p>
              <p className="text-sm font-semibold text-[#172B4D] dark:text-[#F1F5F9]">
                {tenant.name}
              </p>
              <p className="text-xs font-mono text-[#172B4D] dark:text-[#E2E8F0]">
                RUC: {tenant.ruc || 'Por consignar'} · Subdominio: {tenant.slug}
              </p>
              <p className="text-xs text-[#5E6C84] dark:text-[#9FADBC]">
                Sede principal: {tenant.headquarters || 'Lima, Perú'}
              </p>
              <p className="text-xs text-[#5E6C84] dark:text-[#9FADBC]">
                Representante / Gerente: {tenant.managerName}
              </p>
              <p className="text-xs font-mono text-[#5E6C84] dark:text-[#9FADBC]">
                Plan: {tenant.plan.toUpperCase()} (hasta {tenant.maxConsultants} colaboradores)
              </p>
            </div>
          </div>

          {/* Clauses */}
          <div className="rounded-xl border border-[#E4E6EB] dark:border-[#38414A] divide-y divide-[#E4E6EB] dark:divide-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B]">
            {clauses.map((clause) => (
              <div key={clause.number} className="p-4 sm:p-5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[#172B4D] dark:text-[#F1F5F9]">
                  Cláusula {clause.number} — {clause.title}
                </h3>
                <div className="mt-2 space-y-2">
                  {clause.paragraphs.map((paragraph, idx) => (
                    <p
                      key={idx}
                      className="text-xs sm:text-[13px] text-[#42526E] dark:text-[#B6C2CF] leading-relaxed"
                    >
                      {paragraph}
                    </p>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Immutable Signed Proof Panel */}
          {isAlreadySigned && (
            <div className="rounded-xl border border-[#00875A]/35 dark:border-[#4BCE97]/35 bg-[#E3FCEF]/60 dark:bg-[#1C3329]/50 p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-[#006644] dark:text-[#4BCE97] font-semibold text-xs uppercase tracking-wide">
                <CheckCircle2 className="h-4 w-4" />
                Constancia de Firma Electrónica Verificada (Art. 141-A Código Civil del Perú)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-[#172B4D] dark:text-[#E2E8F0]">
                <div>
                  <span className="text-[#5E6C84] dark:text-[#9FADBC]">Firmante:</span>{' '}
                  <span className="font-semibold">{contract.signerName}</span>
                </div>
                <div>
                  <span className="text-[#5E6C84] dark:text-[#9FADBC]">Cargo:</span>{' '}
                  <span className="font-medium">{contract.signerRole}</span>
                </div>
                <div>
                  <span className="text-[#5E6C84] dark:text-[#9FADBC]">Documento:</span>{' '}
                  <span className="font-mono">{contract.signerDniMasked || 'Verificado'}</span>
                </div>
                <div>
                  <span className="text-[#5E6C84] dark:text-[#9FADBC]">Fecha y hora (Lima):</span>{' '}
                  <span className="font-mono">
                    {contract.signedAtIso ? formatLimaDateTime(contract.signedAtIso) : 'Registrada'}
                  </span>
                </div>
                <div>
                  <span className="text-[#5E6C84] dark:text-[#9FADBC]">Validación:</span>{' '}
                  <span className="font-mono">
                    {contract.authMethod === 'OTP_EMAIL' ? 'Código OTP al correo corporativo' : contract.authMethod}
                    {contract.signerEmailMasked ? ` (${contract.signerEmailMasked})` : ''}
                  </span>
                </div>
              </div>
              {contract.documentHash && (
                <div className="pt-2 border-t border-[#00875A]/20 dark:border-[#4BCE97]/20">
                  <p className="text-[11px] text-[#5E6C84] dark:text-[#9FADBC]">
                    Huella criptográfica SHA-256 de integridad del documento:
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] break-all text-[#172B4D] dark:text-[#E2E8F0]">
                    {contract.documentHash}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Manager OTP Digital Signing Form */}
          {showSigningFlow && (
            <div className="rounded-xl border border-[#0052CC]/30 dark:border-[#579DFF]/40 bg-[#F7F8FA] dark:bg-[#1D2125] p-5 space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#172B4D] dark:text-[#F1F5F9]">
                <Lock className="h-4 w-4 text-[#0052CC] dark:text-[#579DFF]" />
                {otpStep === 'review'
                  ? 'Paso 1 de 2 · Datos del representante y aceptación legal'
                  : 'Paso 2 de 2 · Confirmación con código OTP corporativo'}
              </div>

              {otpStep === 'review' ? (
                <form onSubmit={handleRequestSignOtp} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                        Nombre completo *
                      </label>
                      <input
                        type="text"
                        required
                        value={signerName}
                        onChange={(e) => setSignerName(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs text-[#172B4D] dark:text-[#F1F5F9]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                        Cargo / Representación *
                      </label>
                      <input
                        type="text"
                        required
                        value={signerRole}
                        onChange={(e) => setSignerRole(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs text-[#172B4D] dark:text-[#F1F5F9]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]">
                        DNI o CE del firmante *
                      </label>
                      <input
                        type="text"
                        required
                        value={signerDni}
                        onChange={(e) => setSignerDni(e.target.value)}
                        placeholder="Ej: 45891234"
                        maxLength={12}
                        className="mt-1 w-full rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-3 py-2 text-xs font-mono text-[#172B4D] dark:text-[#F1F5F9]"
                      />
                    </div>
                  </div>

                  <div className="space-y-2.5 text-xs text-[#172B4D] dark:text-[#E2E8F0]">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acceptedService}
                        onChange={(e) => setAcceptedService(e.target.checked)}
                        className="mt-0.5 rounded border-[#DFE1E6] dark:border-[#38414A]"
                      />
                      <span>
                        Acepto los términos de <strong>Prestación del Servicio SaaS Kaypi</strong>, límites del plan y condiciones de facturación e independencia laboral.
                      </span>
                    </label>
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acceptedNda}
                        onChange={(e) => setAcceptedNda(e.target.checked)}
                        className="mt-0.5 rounded border-[#DFE1E6] dark:border-[#38414A]"
                      />
                      <span>
                        Acepto el <strong>Acuerdo de Confidencialidad (NDA) bilateral</strong> con vigencia de 3 años posteriores al término del servicio.
                      </span>
                    </label>
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acceptedData}
                        onChange={(e) => setAcceptedData(e.target.checked)}
                        className="mt-0.5 rounded border-[#DFE1E6] dark:border-[#38414A]"
                      />
                      <span>
                        Declaro contar con autorización de <strong>{tenant.name}</strong> y asumir la condición de Titular del Banco de Datos conforme a la <strong>Ley N° 29733</strong>.
                      </span>
                    </label>
                  </div>

                  {error && (
                    <p className="text-xs text-[#DE350B] dark:text-[#F87168] font-medium">{error}</p>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#0052CC] dark:bg-[#579DFF] px-5 py-2.5 text-xs font-semibold text-white dark:text-[#1D2125] hover:opacity-95 transition disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                      {busy ? 'Enviando código OTP…' : 'Solicitar código OTP y firmar contrato'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-4">
                  <p className="text-xs text-[#5E6C84] dark:text-[#9FADBC]">
                    Enviamos un código de 6 dígitos a <span className="font-mono font-semibold text-[#172B4D] dark:text-[#F1F5F9]">{maskedDest}</span>. Ingresa el código para sellar electrónicamente el contrato con huella SHA-256.
                  </p>

                  {previewCode && (
                    <div className="rounded-lg border border-[#0052CC]/30 bg-[#FFFFFF] dark:bg-[#22272B] px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
                          Código OTP (vista previa DEV)
                        </p>
                        <p className="font-mono text-base font-semibold tracking-widest text-[#172B4D] dark:text-[#F1F5F9]">
                          {previewCode}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setOtpCode(previewCode);
                          void handleVerifySignOtp(previewCode);
                        }}
                        className="rounded-md bg-[#0052CC] dark:bg-[#579DFF] px-3 py-1.5 text-xs font-medium text-white dark:text-[#1D2125]"
                      >
                        Usar y firmar
                      </button>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => {
                        setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                        setError('');
                      }}
                      placeholder="000000"
                      className="sm:w-44 rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-4 py-2.5 text-center font-mono text-base tracking-[0.25em] text-[#172B4D] dark:text-[#F1F5F9]"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy || otpCode.length < 6}
                        onClick={() => void handleVerifySignOtp()}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#00875A] px-5 py-2.5 text-xs font-semibold text-white hover:opacity-95 transition disabled:opacity-50"
                      >
                        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileCheck2 className="h-4 w-4" />}
                        {busy ? 'Firmando…' : 'Confirmar firma electrónica'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setOtpStep('review');
                          setError('');
                        }}
                        className="rounded-lg border border-[#DFE1E6] dark:border-[#38414A] px-3.5 py-2.5 text-xs font-medium text-[#5E6C84] dark:text-[#9FADBC]"
                      >
                        Volver
                      </button>
                    </div>
                  </div>

                  {error && (
                    <p className="text-xs text-[#DE350B] dark:text-[#F87168] font-medium">{error}</p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer when in View mode */}
        {!showSigningFlow && onClose && (
          <div className="px-6 py-3.5 border-t border-[#E4E6EB] dark:border-[#38414A] flex items-center justify-between gap-3 bg-[#F7F8FA] dark:bg-[#1D2125]">
            <span className="text-[11px] text-[#5E6C84] dark:text-[#8C9BAB]">
              Documento legal generado por Kaypi · Legislación de la República del Perú
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#DFE1E6] dark:border-[#38414A] bg-[#FFFFFF] dark:bg-[#22272B] px-4 py-1.5 text-xs font-medium text-[#172B4D] dark:text-[#E2E8F0]"
            >
              Cerrar
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
