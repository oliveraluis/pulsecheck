# PulseCheck — Guía de Despliegue DEV, QA, Ramas Efímeras y Marcha Blanca

Esta guía resume la configuración exacta de **GitHub Actions**, **Render**, **Firebase** y **Cloudflare DNS** para probar la **marcación móvil (Passkey + OTP)** en **Render DEV** de inmediato y luego escalar hacia **QA** y **Marcha Blanca / Producción**.

---

## 0. Inicio Rápido: Desplegar DEV en Render y Probar en Celular (5 minutos)

### Paso 1 — Subir el repositorio a GitHub y crear el servicio en Render
1. Sube este proyecto a un repositorio en GitHub (rama principal `main`).
2. En **Render → New → Blueprint**, selecciona tu repositorio (o crea un **Web Service** manual apuntando a `main` con `Build Command: npm install --include=dev && npm run build` y `Start Command: NODE_ENV=production npx tsx server.ts`).
3. Si usas el Blueprint `render.yaml`, Render creará `pulsecheck-dev` en plan **Free** con URL HTTPS automática: `https://pulsecheck-dev.onrender.com`.

### Paso 2 — Variables mínimas para DEV (`pulsecheck-dev-env`)
Solo necesitas estas variables para probar la marcación móvil en DEV:

| Variable | Valor en DEV | Notas |
| :--- | :--- | :--- |
| `NODE_ENV` | `production` | Sirve el bundle compilado `dist/` de Vite. |
| `VITE_APP_ENV` | `development` | Mantiene el banner OTP en pantalla en DEV (sin necesidad de correo). |
| `VITE_ENABLE_MOCKS` | `true` | Habilita cuentas demo y accesos rápidos DEV. |
| `PII_ENCRYPTION_KEY` | *(Generado por Render)* | Secreto mínimo 32 caracteres para cifrado PII AES-256-GCM y HMAC OTP. |
| `VITE_FIREBASE_*` | *(Desde tu proyecto Firebase)* | Solo necesarios si quieres iniciar sesión con Google y persistir en Firestore. |

> **Validación rápida de salud:** abre `https://pulsecheck-dev.onrender.com/api/health` y confirma `"ok": true`, `"env": "development"` y `"otpDeliveryMode": "dev_preview"`.

### Paso 3 — Autorizar el dominio en Firebase (si usas Google Sign-In)
1. En **Firebase Console → Authentication → Settings → Authorized domains**, agrega `pulsecheck-dev.onrender.com`.
2. Para entornos efímeros de PR, agrega también el hostname específico del preview cuando lo uses.

### Paso 4 — Probar la marcación móvil en iPhone (Safari) o Android (Chrome)
1. Abre `https://pulsecheck-dev.onrender.com/?tenant=idm` en tu celular (HTTPS real, fuera de iframes).
2. *(Opcional)* Instala la app como PWA (**Compartir → Añadir a pantalla de inicio** en iOS o **Instalar app** en Android).
3. Inicia sesión como colaborador y pulsa **Iniciar Jornada**:
   - **Primera vez (Vinculación):** aparecerá el panel inferior **“Vincular dispositivo confiable”** → pulsa **Vincular y confirmar** y autoriza con Face ID / Huella / PIN (nunca pedirá permisos GPS).
   - **Segunda marcación (1 toque):** pulsa **Finalizar Jornada** → reconocerá tu equipo (`iPhone · Safari` o `Android · Chrome`) y validará el desafío WebAuthn en el servidor en 1 toque.
   - **Respaldo OTP:** pulsa **Usar código OTP** → en DEV verás el banner superior con el código de 6 dígitos validado en el servidor.
   - **Desvincular equipo:** puedes desvincular tu dispositivo confiable desde el pie de la tarjeta principal o desde el panel de marcación para repetir la prueba de enrolamiento.

### Paso 5 — Activar OTP por correo real en QA y Producción
En **QA (`VITE_APP_ENV=qa`)** y **Producción (`VITE_APP_ENV=production`)**, el servidor **nunca** devuelve el código OTP en pantalla. Agrega estas dos variables en `pulsecheck-qa-env` y `pulsecheck-prod-env`:
- `RESEND_API_KEY`: clave API de [Resend](https://resend.com) (plan gratuito de 3,000 correos/mes).
- `OTP_FROM_EMAIL`: remitente verificado, por ejemplo `PulseCheck <no-reply@pulsecheck.pe>`.

### Paso 6 — Resguardar la Llave Privada Maestra (2FA) y Cadena de Altas en QA/Producción
El acceso de **Super Admin PulseCheck** exige doble factor (**Factor 1: Llave Privada de 256 bits** + **Factor 2: OTP por correo**):
1. **Generación inicial única:** al ingresar por primera vez con tu correo propietario (`PLATFORM_OWNER_EMAIL`) en un entorno sin llave configurada, pulsa **“Generar llave privada maestra (256-bit)”** y usa **Copiar llave** o **Descargar `.key`**.
2. **Dónde guardarla de forma segura (3 capas):**
   - **Gestor de contraseñas (uso diario):** guárdala en **1Password** o **Bitwarden** (nunca en WhatsApp, correo ni en el código fuente).
   - **Render Secrets (servidor):** pega el valor en `PLATFORM_OWNER_MASTER_KEY` (o su hash `scrypt:...` en `PLATFORM_OWNER_KEY_HASH`) dentro de `pulsecheck-qa-env` y `pulsecheck-prod-env` (usa **llaves distintas** para QA y Producción).
   - **Respaldo offline:** si descargaste el archivo `.key`, guárdalo en una bóveda cifrada o USB y bórralo de Descargas.
3. **Cadena jerárquica de altas en QA y Producción:**
   1. **Super Admin PulseCheck (2FA)** crea la **Consultora** y asigna a su **Admin Maestro (Gerente de Servicio)** (el correo RR.HH. inicial es opcional).
   2. **Admin Maestro** ingresa con OTP y, desde **Admin / RR.HH. → Equipo de gestión**, crea sus cuentas de **RR.HH.** y **Líderes / PM**.
   3. **RR.HH.** da de alta a los **Colaboradores** (manual en celular o carga masiva Excel en laptop).
   4. **Colaboradores** ingresan por OTP, vinculan su **Face ID / Huella / PIN** en el primer marcado y luego pueden ingresar y marcar con 1 toque.

---

## 1. Mapa de Proveedores y Costos Estimados

| Capa | Proveedor | Fase 1 (DEV + QA) | Fase 2–3 (Marcha Blanca / Prod) |
| :--- | :--- | :--- | :--- |
| **Repositorio y CI/CD** | GitHub + GitHub Actions | $0/mes (2,000 min/mes gratis) | $0/mes |
| **Hosting App + API** | Render (Blueprint `render.yaml`) | $0–$7/mes (`dev` Free + `qa` Starter) | $14/mes (`qa` $7 + `prod` $7) |
| **Base de Datos y Auth** | Firebase (3 proyectos aislados) | $0/mes (`dev` + `qa` en Spark gratis) | $0+ (Blaze con cuota gratuita diaria) |
| **Dominio** | Punto.pe (`.pe`) o Cloudflare (`.com`) | $0 (usa `.onrender.com`) | ~$35–$45/año (`.pe`) o ~$10.50/año (`.com`) |
| **DNS, SSL y Enrutamiento** | Cloudflare DNS + Workers | $0 (Fase 2+) | $0/mes (Plan Free + 100k req/día) |

---

## 2. Flujo de Ramas y Promoción a Entornos

Se usa **`main`** como única rama principal integrada (sin duplicar `main` + `master`):

1. **Desarrollo diario + Entorno Efímero DEV (`feature/*` → PR hacia `main`)**
   - Al abrir un Pull Request hacia `main`, GitHub Actions ejecuta automáticamente `npm run lint` y `npm run build` (`.github/workflows/ci-pr-preview.yml`).
   - Si necesitas probar visualmente el cambio, agrega la etiqueta **`preview`** al PR: se despliega un entorno efímero en Render conectado a **Firebase DEV** y el bot publica la URL en el PR (`https://pulsecheck-dev-pr-XX.onrender.com/?tenant=idm`).
   - Al cerrar o fusionar el PR, el entorno efímero se destruye automáticamente (y caduca tras 3 días de inactividad).

2. **Congelamiento y Pruebas QA (`release/*` desde `main`)**
   - Para iniciar ciclo de pruebas QA:
     ```bash
     git checkout main && git pull
     git checkout -b release/1.0.0
     git push -u origin release/1.0.0
     ```
   - El workflow `.github/workflows/deploy-qa-release.yml` valida el build y despliega ese **commit SHA exacto** en el servicio **Render QA** (`pulsecheck-qa`), conectado a **Firebase QA**.
   - Cualquier corrección de bugs durante QA se sube a `release/1.0.0` y actualiza QA automáticamente sin frenar nuevas features en `main`.

3. **Liberación a Marcha Blanca / Producción (Tag semántico `v*.*.*`)**
   - Cuando QA aprueba `release/1.0.0`:
     1. Fusionar los bugfixes de `release/1.0.0` de regreso a `main` (*merge-back*).
     2. Crear y publicar el tag inmutable:
        ```bash
        git checkout release/1.0.0
        git tag -a v1.0.0 -m "Marcha blanca v1.0.0"
        git push origin v1.0.0
        ```
   - El workflow `.github/workflows/deploy-prod-tag.yml` valida el build productivo (`VITE_APP_ENV=production`, `VITE_ENABLE_MOCKS=false`), pasa por el aprobador del entorno `production` en GitHub Environments y despliega ese **commit SHA exacto** en **Render Producción**.
   - **Rollback inmediato**: ejecuta manualmente `Deploy Production` (`workflow_dispatch`) indicando el tag anterior (ej. `v1.0.0`).

---

## 3. Configuración en GitHub (Secrets, Variables y Environments)

En **GitHub → Settings → Environments**, crea tres entornos: `dev-preview`, `qa` y `production` (en `production`, activa **Required reviewers** con tu usuario).

### Secrets requeridos (`Settings → Secrets and variables → Actions → Secrets`)

| Secret | Uso |
| :--- | :--- |
| `RENDER_API_KEY` | Token de API de Render (`Account Settings → API Keys`) para desplegar por `commitId` exacto. |
| `RENDER_DEV_SERVICE_ID` | ID del servicio `pulsecheck-dev` (`srv-...`) para previews efímeros. |
| `RENDER_QA_SERVICE_ID` | ID del servicio `pulsecheck-qa` (`srv-...`) para ramas `release/*`. |
| `RENDER_PROD_SERVICE_ID` | ID del servicio `pulsecheck-prod` (`srv-...`) para tags `v*.*.*`. |
| `RENDER_QA_DEPLOY_HOOK_URL` | *(Alternativa opcional si no usas `RENDER_API_KEY`)* Deploy Hook de `pulsecheck-qa`. |
| `RENDER_PROD_DEPLOY_HOOK_URL` | *(Alternativa opcional si no usas `RENDER_API_KEY`)* Deploy Hook de `pulsecheck-prod`. |

### Variables opcionales (`Settings → Secrets and variables → Actions → Variables`)

| Variable | Ejemplo |
| :--- | :--- |
| `QA_BASE_URL` | `https://pulsecheck-qa.onrender.com` (Fase 1) → `https://qa.pulsecheck.pe` (Fase 2) |
| `PROD_BASE_URL` | `https://pulsecheck.pe` |
| `RENDER_DEV_PREVIEW_PREFIX` | `pulsecheck-dev-pr` |

---

## 4. Configuración en Render (`render.yaml`)

1. Conecta tu repositorio de GitHub en **Render → New → Blueprint**; Render leerá `/render.yaml` y creará los 3 servicios (`pulsecheck-dev`, `pulsecheck-qa`, `pulsecheck-prod`) y los 3 grupos de variables (`pulsecheck-dev-env`, `pulsecheck-qa-env`, `pulsecheck-prod-env`).
2. En `pulsecheck-dev → Settings → Previews`, verifica que **Pull Request Previews** esté en **Manual** (para que solo se creen previews cuando apliques la etiqueta `preview`).
3. Completa en cada **Environment Group** sus credenciales independientes:
   - `PII_ENCRYPTION_KEY`: Render la genera automáticamente por entorno (`generateValue: true`), **nunca la compartas entre QA y Producción**.
   - `GEMINI_API_KEY`: clave server-side de Gemini (sin prefijo `VITE_`).
   - `VITE_FIREBASE_*`: credenciales web del proyecto Firebase correspondiente (`pulsecheck-dev`, `pulsecheck-qa` o `pulsecheck-prod`).
   - `VITE_ADMIN_EMAILS`: correos autorizados como Backoffice SaaS.

---

## 5. Aislamiento en Firebase (3 Proyectos Separados)

Crea tres proyectos en Firebase Console:
- `pulsecheck-dev` → conectado a `pulsecheck-dev-env`
- `pulsecheck-qa` → conectado a `pulsecheck-qa-env`
- `pulsecheck-prod` → conectado a `pulsecheck-prod-env`

En cada proyecto:
1. Habilita **Firestore Database** y **Authentication (Google)**.
2. Despliega las reglas de seguridad de `/firestore.rules` en el proyecto correspondiente.
3. En **Authentication → Settings → Authorized domains**, agrega:
   - En **DEV**: `localhost`, `pulsecheck-dev.onrender.com`.
   - En **QA**: `pulsecheck-qa.onrender.com`, `qa.pulsecheck.pe` y los subdominios `*-qa.pulsecheck.pe` que uses con Google Sign-In.
   - En **PROD**: `pulsecheck.pe`, `www.pulsecheck.pe` y los subdominios de cada consultora dada de alta en Marcha Blanca.

---

## 6. Fase 2: Dominio Propio, Cloudflare DNS y Subdominios (`cliente-qa` vs `cliente`)

1. Compra el dominio (`pulsecheck.pe` en Punto.pe o `pulsecheck.com` en Cloudflare Registrar) y cambia los nameservers hacia **Cloudflare (Plan Free)**.
2. En **Cloudflare → SSL/TLS**, configura modo **Full (Strict)** y activa **Always Use HTTPS**.
3. En **Cloudflare → DNS**, crea estos registros (todos con **Proxy activado — nube naranja**):

| Tipo | Nombre | Destino | Propósito |
| :--- | :--- | :--- | :--- |
| `CNAME` | `@` | `pulsecheck-prod.onrender.com` | Portada principal (`pulsecheck.pe`) |
| `CNAME` | `www` | `pulsecheck-prod.onrender.com` | Redirección `www.pulsecheck.pe` |
| `CNAME` | `*` | `pulsecheck-prod.onrender.com` | Wildcard único para todas las consultoras |

4. Para separar automáticamente `qa.pulsecheck.pe` y `*-qa.pulsecheck.pe` hacia **Render QA** sin crear registros DNS manuales por cada cliente:
   - Crea un **Cloudflare Worker** usando el código en `/infra/cloudflare-subdomain-router.js`.
   - Configura sus variables (`BASE_DOMAIN=pulsecheck.pe`, `QA_ORIGIN=https://pulsecheck-qa.onrender.com`, `PROD_ORIGIN=https://pulsecheck-prod.onrender.com`).
   - Asigna la ruta `*pulsecheck.pe/*` al Worker.
5. En Render:
   - En `pulsecheck-prod → Settings → Custom Domains`, agrega `pulsecheck.pe`, `www.pulsecheck.pe` y `*.pulsecheck.pe`.
   - En `pulsecheck-qa → Settings → Custom Domains`, agrega `qa.pulsecheck.pe` (y cualquier `cliente-qa.pulsecheck.pe` si prefieres CNAME directo sin Worker).

---

## 7. Checklist de Salida a Marcha Blanca

- [ ] `GET https://pulsecheck.pe/api/health` responde `ok: true`, `env: "production"` y `piiEncryption.persistentKeyConfigured: true`.
- [ ] `VITE_APP_ENV=production` y `VITE_ENABLE_MOCKS=false` confirmados en `pulsecheck-prod`.
- [ ] Portada principal muestra únicamente el **Buscador de espacio corporativo** (sin listado de consultoras demo ni botón `Probar noexiste`).
- [ ] Página de subdominio inexistente oculta la lista de consultoras activas.
- [ ] Reglas `/firestore.rules` desplegadas en `pulsecheck-prod` y verificadas.
- [ ] Primera consultora piloto creada desde el Backoffice SaaS y probada en `tuconsultora.pulsecheck.pe`.
