# Kaypi — Línea Base ARD (`ARD-001` a `ARD-014`), 4 Normas ISO Aisladas y Arquitectura TOGAF ADM

> **Documento optimizado para Google NotebookLM** · También exportable con datos vivos y dossiers individuales por cada ISO desde **Backoffice → ARD, ISO y Pases**.  
> **Titular Legal:** Luis Antonio Olivera Vasquez · Persona Natural con Negocio · **RUC:** `10773805992` · **DNI:** `77380599` · **Domicilio:** Av. Miraflores Mz U Lt 24, Distrito de Casma, Provincia de Casma, Región Áncash, Perú.  
> **Gobierno de Plataforma:** Director de Plataforma (`antoliveravasquez11@gmail.com`)

---

## 1. Línea Base TOGAF ADM (Arquitectura Empresarial Kaypi)

### Fase Preliminar — Principios de Arquitectura
1. **Privacidad por Diseño (Ley N° 29733 / ISO 27701):** Cero GPS, cero biometría en servidor, PII cifrada con AES-256-GCM y portabilidad en 1 clic por consultora.
2. **Aislamiento Multi-Tenant Estricto (ISO 27001):** Validación estática obligatoria de `firestore.rules` con `@firebase/eslint-plugin-security-rules` (0 errores).
3. **Segregación Maker-Checker:** Soporte revisa comprobantes con OTP/Passkey; solo el **Director de Plataforma** emite el dictamen final.
4. **Calidad Verificable (ISO 25010):** Marcado en 1 botón, PWA instalable y suite automatizada `npm run verify:iso` obligatoria en CI.
5. **3 Ambientes Fijos sin Previews Efímeros (ISO 27001 A.8.31 / ISO 9001):** `develop` → DEV (automático), `main` → QA (manual), tags `v*.*.*` → PROD (aprobador obligatorio).

### Fase D — Matriz de 3 Ambientes Fijos y Proveedores
| Proveedor | DEV (`develop` · Auto) | QA (`main` · Manual) | PROD (Tag `v*.*.*`) |
| :--- | :--- | :--- | :--- |
| **Firebase** | Proyecto DEV (`development`) | Proyecto QA (`qa`) | Proyecto PROD (`production`) |
| **Render** | `pulsecheck-dev` | `pulsecheck-qa` | `pulsecheck-prod` |
| **Resend** | `dev_preview` | OTP real QA | OTP real PROD |
| **Cloudflare** | `dev.kaypi.pe` | `qa.kaypi.pe` | `kaypi.pe` / `*.kaypi.pe` |
| **GitHub Actions** | `deploy-dev.yml` | `deploy-qa-release.yml` | `deploy-prod-tag.yml` + Issue `[PROD]` |

---

## 2. Resumen de Alineación Multi-ISO (Normas 100% Aisladas)
- **ISO/IEC 27001:2022:** 100% técnico-documental (5/5 controles + SGSI/SoA + 3 ambientes fijos). Ver `docs/ISO_CERTIFICATION_PACK.md` y Dossier aislado en Backoffice.
- **ISO 9001:2015:** 100% técnico-documental (5/5 controles + Política de Calidad + Grandfathering + CAPA `[INC]`).
- **ISO/IEC 25010:** 100% técnico-documental (5/5 controles + suite automatizada `npm run verify:iso`).
- **ISO/IEC 27701:** 80% técnico-software (4/5 controles incluyendo portabilidad en 1 clic `7.3.6`; resta únicamente inscripción externa `PE-29733` ante ANPDP/MINJUSDH Perú).

---

## 3. Catálogo Formal ARD (`ARD-001` a `ARD-014`)
- `ARD-001` — Colaborador con mismo DNI o teléfono en N consultoras (Fase B)
- `ARD-002` — Múltiples dominios de correo por consultora (Fase B)
- `ARD-003` — Control de asistencia sin GPS ni vigilancia invasiva (Fase C)
- `ARD-004` — Onboarding guiado en 4 pasos para Colaboradores y RR.HH. (Fase B)
- `ARD-005` — Marcado diario en 1 botón con baja carga cognitiva (Fase C)
- `ARD-006` — Regularizaciones, vacaciones y cero auto-aprobación (Fase B)
- `ARD-007` — Planes comerciales con bitácora y Grandfathering (Fase A)
- `ARD-008` — Control de pagos, comprobantes y vigencias exactas (Fase B)
- `ARD-009` — Cifrado PII AES-256-GCM y cumplimiento Ley N° 29733 (Fase C)
- `ARD-010` — Autonomía total del Director de Plataforma sin consola Firebase (Fase C)
- `ARD-011` — Equipo de Soporte interno y segregación Maker-Checker (Fase G)
- `ARD-012` — Contrato SaaS + Confidencialidad (NDA) con firma OTP y portabilidad (Fase A)
- `ARD-013` — 3 Ambientes Fijos (`develop`/`main`/`v*.*.*`) y deploy Firebase automático (Fase D)
- `ARD-014` — Gobierno Multi-ISO Aislado y línea base TOGAF para NotebookLM (Fase H)
