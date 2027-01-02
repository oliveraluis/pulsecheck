# Kaypi — Paquete Documental de Certificación Multi-ISO (4 Normas Aisladas)

> **Titular Legal:** Luis Antonio Olivera Vasquez · Persona Natural con Negocio · **RUC:** `10773805992` · **DNI:** `77380599` · **Domicilio:** Av. Miraflores Mz U Lt 24, Distrito de Casma, Provincia de Casma, Región Áncash, Perú.  
> **Rol de Gobierno:** Director de Plataforma (`antoliveravasquez11@gmail.com`)

Cada norma ISO está **100% aislada** tanto en el Backoffice de Kaypi (`ARD, ISO y Pases → Normas ISO Aisladas`) como en sus dossiers descargables independientes en Markdown (`.md`) para auditoría externa o carga individual en Google NotebookLM.

---

## 1. ISO/IEC 27001:2022 — Seguridad de la Información (Alineación Técnico-Documental: 100%)
- **Política del SGSI:** Proteger la confidencialidad, integridad y disponibilidad de los datos laborales y corporativos de cada consultora bajo principio de mínimo privilegio y aislamiento multi-tenant.
- **Declaración de Aplicabilidad (SoA) cubierta:**
  - `A.5.15` Control de acceso RBAC y segregación Maker-Checker (Director de Plataforma / Soporte / Gerente / RR.HH. / Líder / Colaborador).
  - `A.8.5` Autenticación multifactor: Llave privada 256-bit `scrypt` + OTP HMAC + Passkey WebAuthn.
  - `A.8.15` Bitácoras inmutables (`allow update, delete: if false` en `/auditLogs` y `/platformAuditLogs`).
  - `A.8.24` Cifrado en reposo AES-256-GCM (`enc:v1:`) e índices ciegos HMAC-SHA256 sin PII en texto plano.
  - `A.8.31` Separación estricta en 3 ambientes fijos (`develop`→DEV, `main`→QA manual, `v*.*.*`→PROD con aprobador en GitHub Environment `production`).
- **Pre-requisito externo antes de auditoría certificadora:** Cargar los secretos reales de Firebase DEV, QA y PROD en los 3 GitHub Environments y ejecutar una auditoría interna documentada (ciclo de 90 días de evidencias).

## 2. ISO 9001:2015 — Sistema de Gestión de la Calidad (Alineación Técnico-Documental: 100%)
- **Política de Calidad:** Entregar un servicio SaaS predecible, de rápida adopción (onboarding 4 pasos) y con cambios controlados que respetan acuerdos comerciales vigentes (Grandfathering).
- **Controles verificables:**
  - `7.5.2` Información documentada: Catálogo controlado `ARD-001` a `ARD-014` con versiones y trazabilidad GitHub.
  - `8.2.3` Requisitos comerciales: Cambios de planes auditados con motivo obligatorio y política Grandfathering.
  - `8.5.1` Estandarización del servicio: Onboarding guiado en 4 pasos para RR.HH. y Colaboradores.
  - `8.5.6` Control de cambios: Pipeline QA→PROD con diff automático de proveedores y GitHub Issue `[PROD]`.
  - `10.2` No conformidades y CAPA: Plantilla GitHub `[INC]` + registro de causa raíz y revisión mensual de tickets cerrados.

## 3. ISO/IEC 25010 — Calidad del Producto de Software (Alineación Técnico-Documental: 100%)
- **Modelo de calidad automatizado (`npm run verify:iso`):**
  - `SEC-01` Validación estática obligatoria de `firestore.rules` con `@firebase/eslint-plugin-security-rules` (0 errores).
  - `USA-01` Interfaz de baja carga cognitiva (marcado 1 botón, multi-dominio tolerante, modo claro/oscuro).
  - `REL-01` PWA instalable (`vite-plugin-pwa`) con detección offline y healthcheck `/api/health` en los 3 ambientes.
  - `MNT-01` TypeScript estricto (`tsc --noEmit`), esquema `firebase-blueprint.json` validado y arquitectura modular.
  - `PER-01` Suite automatizada `scripts/verify-iso-suite.mjs` ejecutada en todos los PRs, DEV, QA y PROD.

## 4. ISO/IEC 27701 — Gestión de Privacidad / Ley N° 29733 Perú (Alineación Técnico-Documental: 80% — 4/5)
- `7.4.1` Minimización sin GPS ni biometría en servidor (Cumple).
- `7.2.6` Contrato SaaS + NDA automático con firma electrónica OTP y hash SHA-256 (Cumple).
- `7.4.4` Privacidad por defecto y enmascaramiento de DNI/correo/teléfono (Cumple).
- `7.3.6` Portabilidad y devolución de datos en 30 días: botón **Exportar portabilidad (ISO 27701)** en 1 clic desde la ficha de cada consultora (Cumple).
- `PE-29733` Inscripción formal del Banco de Datos Personales y flujo transfronterizo ante la **ANPDP (MINJUSDH Perú)** — trámite administrativo externo pendiente fuera del software.
