---
name: Pase a Producción (QA → PROD)
about: Ticket trazable de liberación a Producción con ARD, proveedores impactados y verificación ISO
title: "[PROD] Pase a Producción v1.x.y — "
labels: release-prod, governance
assignees: ''
---

## 1. Identificación del Pase
- **Versión / Tag SemVer:** `v1.x.y`
- **Rama QA validada:** `release/1.x.y`
- **IDs ARD impactados:** `ARD-013` *(agregar otros: `ARD-001`..`ARD-014`)*
- **Normas ISO relacionadas:**
  - [ ] ISO/IEC 27001 (Seguridad de la Información)
  - [ ] ISO/IEC 27701 (Privacidad / Ley N° 29733)
  - [ ] ISO 9001 (Gestión de Calidad y Cambios)
  - [ ] ISO/IEC 25010 (Calidad del Producto de Software)

## 2. Qué cambió respecto a Producción actual
-

## 3. Impacto por Proveedor Externo
- [ ] **Firebase Producción (`firestore.rules` / `firebase-blueprint.json`):** Sin cambios / Despliegue automático verificado
- [ ] **Render Producción (`pulsecheck-prod-env`):** Sin cambios / Nuevas variables sincronizadas
- [ ] **Resend (OTP por correo):** Sin cambios / Remitente y API Key verificados
- [ ] **Cloudflare (DNS / Worker subdominios):** Sin cambios / Rutas verificadas
- [ ] **GitHub Secrets / Environment `production`:** Sin cambios / Actualizado

## 4. Validación y Rollback
- [ ] `npm run lint` y `npx eslint firestore.rules` en 0 errores
- [ ] Smoke test completado en QA (`GET /api/health`, login OTP/Passkey, Backoffice)
- **Tag anterior para rollback:** `v1.x.y`
