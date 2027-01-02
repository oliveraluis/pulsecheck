# Kaypi — Tutorial de 3 Ambientes Fijos (DEV, QA y PROD) y Pases Controlados

> **Arquitectura oficial (ISO/IEC 27001 A.8.31 · ISO 9001 8.5.6):** Cero previews efímeros. Kaypi opera exclusivamente con **3 ambientes fijos e independientes**: **DEV (`develop`)**, **QA (`main`)** y **PROD (tag `v*.*.*`)**.

---

## 1. Mapa de los 3 Ambientes Fijos (Despliegue Gradual en 3 Etapas)

Puedes adoptar los 3 ambientes **sin bloqueos y paso a paso**:

- **Etapa 1 (Hoy — Operación inmediata):** tu proyecto Firebase actual (`gen-lang-client-0386581224`, base nombrada `ai-studio-pulsecheck-2c87d010-e3b6-49f7-9e06-cecf606319ea`) y tu servicio Render actual operan como **DEV (`develop`)**.
- **Etapa 2 (Gradual — Cuando armes QA):** creas `kaypi-qa` en Firebase + `pulsecheck-qa` en Render en `main`. Mientras tanto, el workflow `Deploy QA (Manual on main)` **no falla** si aún faltan secretos de QA: ejecuta todas las validaciones y muestra un aviso informativo (`::notice::`).
- **Etapa 3 (Salida a clientes):** creas `kaypi-prod` + `pulsecheck-prod` y liberas con tags inmutables `v*.*.*`.

| Ambiente | Rama / Trigger | Disparo CI/CD | GitHub Environment | Firebase Firestore | Render Service | Mocks / OTP |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **DEV** *(Etapa 1 · Hoy)* | `develop` | **Automático** en cada `push` a `develop` (`deploy-dev.yml`) | `development` | **Tu Firebase actual** (`gen-lang-client-0386581224`) | `pulsecheck-dev` (`branch: develop`) | Mocks permitidos / `dev_preview` |
| **QA** *(Etapa 2 · Gradual)* | `main` | **Manual** vía `Actions → Deploy QA (Manual on main)` (`deploy-qa-release.yml`) | `qa` | Proyecto **Firebase QA** (`kaypi-qa`) | `pulsecheck-qa` (`branch: main`) | `VITE_ENABLE_MOCKS=false` / OTP real Resend |
| **PROD** *(Etapa 3)* | Tag `v*.*.*` desde `main` | **Automático al subir tag** + **Compuerta de aprobación obligatoria** (`deploy-prod-tag.yml`) | `production` (Required Reviewer: **Director de Plataforma**) | Proyecto **Firebase PROD** (`kaypi-prod`) | `pulsecheck-prod` (`branch: main`, deploy por SHA exacto) | `VITE_ENABLE_MOCKS=false` / OTP real Resend |

Todos los pipelines ejecutan las 4 compuertas de calidad antes de desplegar:
1. `npm run lint` (TypeScript estricto)
2. `npx eslint firestore.rules` (validación estática de seguridad ISO 27001)
3. `npm run verify:iso` (suite automatizada ISO 25010 / 27001 / 9001 / 27701)
4. `npm run build` (compilación de producción)

---

## 2. Paso a Paso: Configurar Firebase por Etapa (DEV hoy → QA → PROD)

Para cumplir 100% con **ISO/IEC 27001 (A.8.31)**, cada ambiente debe usar un proyecto Firebase distinto al completar las 3 etapas:

1. **Etapa 1 (Hoy) — Firebase DEV (tu proyecto actual `gen-lang-client-0386581224`):**
   - Mantén Firestore y Authentication (Google) activos en tu proyecto actual.
   - En *Configuración del proyecto → Cuentas de servicio*, genera una clave privada JSON y guárdala para `FIREBASE_SERVICE_ACCOUNT_DEV`.
   - **Importante (base nombrada):** guarda también `FIREBASE_DATABASE_ID_DEV` = `ai-studio-pulsecheck-2c87d010-e3b6-49f7-9e06-cecf606319ea` para que `deploy-dev.yml` despliegue `firestore.rules` a tu base exacta.
   - Mantén tus variables `VITE_FIREBASE_*` actuales en el Env Group `pulsecheck-dev-env` de Render.

2. **Etapa 2 (Gradual) — Firebase QA (`kaypi-qa`):**
   - Cuando estés listo para armar QA, crea `kaypi-qa` en [Firebase Console](https://console.firebase.google.com/), habilita Firestore Database + Authentication (Google).
   - Genera su clave privada JSON en *Cuentas de servicio* para `FIREBASE_SERVICE_ACCOUNT_QA`.
   - Copia sus `VITE_FIREBASE_*` al Env Group `pulsecheck-qa-env` en Render.

3. **Etapa 3 — Firebase PROD (`kaypi-prod`):**
   - Crea el proyecto exclusivo de Producción con Firestore en región estable (p. ej. `us-central1` o `southamerica-east1`) y Authentication (Google) con dominio autorizado `kaypi.pe`.
   - Genera su clave privada JSON en *Cuentas de servicio* para `FIREBASE_SERVICE_ACCOUNT_PROD`.
   - Copia sus `VITE_FIREBASE_*` al Env Group `pulsecheck-prod-env` en Render.

---

## 3. Paso a Paso: Configurar los 3 GitHub Environments y Secretos

Ve a tu repositorio en GitHub → **Settings → Environments** y crea los environments conforme avances en cada etapa:

### A. Environment `development` (Etapa 1 — Configurar hoy, sin aprobador manual)
| Tipo | Nombre | Valor |
| :--- | :--- | :--- |
| Secret | `FIREBASE_PROJECT_ID_DEV` | `gen-lang-client-0386581224` |
| Secret | `FIREBASE_DATABASE_ID_DEV` | `ai-studio-pulsecheck-2c87d010-e3b6-49f7-9e06-cecf606319ea` |
| Secret | `FIREBASE_SERVICE_ACCOUNT_DEV` | JSON completo de la cuenta de servicio de tu Firebase actual |
| Secret | `RENDER_API_KEY` | API Key de Render (puede ir también en Repository Secrets) |
| Secret | `RENDER_DEV_SERVICE_ID` | ID `srv-...` de tu servicio Render actual apuntado a `develop` |
| Variable | `DEV_BASE_URL` | `https://dev.kaypi.pe` o la URL `.onrender.com` de tu DEV |

### B. Environment `qa` (Etapa 2 — Opcional hoy; el pipeline tolera secretos pendientes)
| Tipo | Nombre | Valor |
| :--- | :--- | :--- |
| Secret | `FIREBASE_PROJECT_ID_QA` | ID de tu nuevo proyecto Firebase QA (`kaypi-qa`) |
| Secret | `FIREBASE_SERVICE_ACCOUNT_QA` | JSON completo de la cuenta de servicio Firebase QA |
| Secret | `FIREBASE_DATABASE_ID_QA` | _(Opcional)_ Solo si usas base nombrada en QA (vacío = default) |
| Secret | `RENDER_API_KEY` | API Key de Render |
| Secret | `RENDER_QA_SERVICE_ID` | ID `srv-...` del servicio `pulsecheck-qa` |
| Variable | `QA_BASE_URL` | `https://qa.kaypi.pe` o `https://pulsecheck-qa.onrender.com` |

### C. Environment `production` (Etapa 3 — **Required Reviewers: Director de Plataforma**)
- Activa **Required reviewers** y agrega tu usuario de GitHub.
- En **Deployment branches and tags**, selecciona **Selected branches and tags** y agrega la regla de tag `v*.*.*`.

| Tipo | Nombre | Valor |
| :--- | :--- | :--- |
| Secret | `FIREBASE_PROJECT_ID_PROD` | ID de tu proyecto Firebase PROD |
| Secret | `FIREBASE_SERVICE_ACCOUNT_PROD` | JSON completo de la cuenta de servicio Firebase PROD |
| Secret | `FIREBASE_DATABASE_ID_PROD` | _(Opcional)_ Solo si usas base nombrada en PROD |
| Secret | `RENDER_API_KEY` | API Key de Render |
| Secret | `RENDER_PROD_SERVICE_ID` | ID `srv-...` del servicio `pulsecheck-prod` |
| Variable | `PROD_BASE_URL` | `https://kaypi.pe` |

---

## 4. Paso a Paso: Configurar los 3 Servicios en Render

Conecta el repositorio a Render usando el Blueprint `/render.yaml` (o adapta primero tu servicio actual como DEV):

1. **`pulsecheck-dev` (Hoy):** Cambia la rama de tu servicio actual a `develop` · `Auto-Deploy: No` (lo dispara GitHub Actions tras pasar `verify:iso`) · Env Group: `pulsecheck-dev-env` con tus `VITE_FIREBASE_*` actuales.
2. **`pulsecheck-qa` (Gradual):** Branch: `main` · `Auto-Deploy: No` (se dispara manualmente desde GitHub Actions) · Env Group: `pulsecheck-qa-env`.
3. **`pulsecheck-prod` (Salida a clientes):** Branch: `main` · `Auto-Deploy: No` (lo promueve GitHub Actions con el SHA exacto del tag `v*.*.*`) · Env Group: `pulsecheck-prod-env`.

En los Env Groups `pulsecheck-qa-env` y `pulsecheck-prod-env`, asegúrate de cargar:
- `PII_ENCRYPTION_KEY` (clave AES-256 distinta por cada ambiente)
- `RESEND_API_KEY` y `OTP_FROM_EMAIL` (`no-reply@kaypi.pe`)
- `PLATFORM_OWNER_EMAIL` (correo del **Director de Plataforma**)
- `PLATFORM_OWNER_KEY_HASH` (hash `scrypt` generado desde el Backoffice)
- `PLATFORM_OWNER_BACKUP_EMAIL` y `PLATFORM_OWNER_BACKUP_KEY_HASH` (llave de respaldo offline)
- Todas las variables `VITE_FIREBASE_*` del proyecto correspondiente

---

## 5. Flujo Diario de Trabajo (Comandos Git Exactos)

### 1) Crear la rama fija `develop` (solo la primera vez)
```bash
git checkout main
git pull origin main
git checkout -b develop
git push -u origin develop
```

### 2) Desarrollar y desplegar automáticamente en DEV
```bash
git checkout develop
git pull origin develop
# ... realiza tus cambios y verifica localmente:
npm run lint && npx eslint firestore.rules && npm run verify:iso
git add .
git commit -m "feat(ARD-014): mejora en módulo de gobierno"
git push origin develop
```
> Al hacer `push` a `develop`, GitHub Actions ejecuta `Deploy DEV (Automatic on develop)`, actualiza `firestore.rules` en Firebase DEV y despliega `pulsecheck-dev`.

### 3) Pasar de DEV (`develop`) a QA (`main`) con despliegue manual
1. Abre un Pull Request `develop → main` en GitHub (se valida automáticamente con `CI Validation`).
2. Fusiona el PR a `main`.
3. Ve a GitHub → **Actions → Deploy QA (Manual on main) → Run workflow** (rama `main`).
4. Verifica los flujos en `https://qa.kaypi.pe` (acceso de **Director de Plataforma 2FA**, Soporte Maker-Checker, Gerente/NDA, RR.HH. y Colaborador).

### 4) Liberar a Producción con Tag Semántico `v*.*.*`
```bash
git checkout main
git pull origin main
git tag -a v1.0.0 -m "Kaypi v1.0.0 — Liberación inicial 3 ambientes e ISO"
git push origin v1.0.0
```
Esto dispara automáticamente `Deploy Production (Semantic Tags v*.*.*)`:
1. Valida `npm run lint`, `npx eslint firestore.rules`, `npm run verify:iso` y `npm run build`.
2. Analiza el diff real contra el tag anterior y crea el **GitHub Issue `[PROD] Pase a Producción v1.0.0`** con proveedores impactados y códigos `ARD-XXX`.
3. Se detiene esperando la aprobación del **Director de Plataforma** en el Environment `production`.
4. Al aprobar: despliega `firestore.rules` en **Firebase Producción**, promueve el SHA exacto en **Render Producción**, verifica `/api/health` y comenta la evidencia en el Issue.

### 5) Rollback inmediato en Producción
En GitHub → **Actions → Deploy Production (Semantic Tags v*.*.*) → Run workflow**, escribe el tag anterior estable (ej. `v1.0.0`) y aprueba en `production`.

---

## 6. Seguridad de Acceso 2FA del Director de Plataforma

El acceso del **Director de Plataforma** exige doble factor (**Factor 1: Llave Privada de 256 bits** + **Factor 2: OTP por correo**):
1. **Director de Plataforma (2FA)** gestiona consultoras, planes (Grandfathering), dictamen final de pagos, equipo de Soporte, matriz ISO y pases QA→PROD.
2. **Soporte Interno (`platform_support`)** consulta cartera en modo solo lectura y marca pagos como `revisado_soporte` previa confirmación OTP/Passkey.
3. **Gerente de Consultora (`master`)** firma el Contrato SaaS + NDA con OTP en su primer ingreso y habilita a RR.HH. y Líderes.
