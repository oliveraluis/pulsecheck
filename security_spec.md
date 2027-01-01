# Especificación de Seguridad — PulseCheck (Payload-First TDD)

## 1. Invariantes de Datos
1. **Aislamiento de propietario**: Un usuario estándar solo puede leer/listar y crear sus propios registros de `attendance`, `adjustments` y `auditLogs` (`ownerUid == request.auth.uid`).
2. **Privacidad Ley N° 29733**: Ninguna colección almacena coordenadas GPS crudas (`lat`, `lng`). Los campos extra son rechazados por `keys().hasOnly(...)`.
3. **Inmutabilidad del Audit Log**: Ningún actor (ni siquiera Admin) puede actualizar (`update`) o eliminar (`delete`) un documento en `/auditLogs/{logId}`.
4. **No eliminación de asistencia**: Los registros de `/attendance/{recordId}` no pueden ser eliminados por colaboradores ni editados una vez cerrados salvo transición de estado de auditoría por Admin/Líder autorizado.
5. **Bloqueo de estados terminales en ajustes**: Una solicitud en `/adjustments/{adjustmentId}` cuyo estado ya es `aprobado` u `observado` no puede volver a `pendiente`.
6. **Integridad temporal**: `createdAt` y `updatedAt` deben coincidir estrictamente con `request.time`.
7. **Verificación de correo**: El acceso privilegiado `isAdmin()` exige `request.auth.token.email_verified == true && request.auth.token.email == 'loliverv11@gmail.com'`.
8. **Protección de IDs**: Todos los IDs de documento deben cumplir `^[a-zA-Z0-9_\\-]+$` y longitud `<= 128`.

## 2. Los 12 Payloads Maliciosos ("Dirty Dozen")
1. **Shadow Field Injection** (`attendance`): agregar `isAdminBypass: true` → `PERMISSION_DENIED`.
2. **GPS Coordinate Leak** (`sites`): agregar `lat: -12.046, lng: -77.042` → `PERMISSION_DENIED`.
3. **Identity Spoofing** (`attendance`): `ownerUid: "victim_uid"` creado por otro usuario → `PERMISSION_DENIED`.
4. **Email Spoofing** (`sites`): token con email admin pero `email_verified: false` → `PERMISSION_DENIED`.
5. **Audit Log Tampering** (`auditLogs`): `update` sobre `integrityStatus` → `PERMISSION_DENIED`.
6. **Audit Log Deletion** (`auditLogs`): `delete` por admin o usuario → `PERMISSION_DENIED`.
7. **Terminal State Rollback** (`adjustments`): cambiar `status` de `aprobado` a `pendiente` → `PERMISSION_DENIED`.
8. **Client Timestamp Forgery** (`attendance`): `createdAt` falsificado (no `request.time`) → `PERMISSION_DENIED`.
9. **ID Poisoning** (`sites`): `siteId` de 500 caracteres con `/` o espacio → `PERMISSION_DENIED`.
10. **Blanket List Scraping** (`attendance`): consulta `list` sin `where('ownerUid', '==', uid)` como no-admin → `PERMISSION_DENIED`.
11. **Value Poisoning** (`sites`): `radiusMeters: "150"` (string) o `radiusMeters: 999999` → `PERMISSION_DENIED`.
12. **Role Escalation** (`auditLogs`): usuario estándar intentando escribir `actorRole: "ADMIN_RRHH"` → `PERMISSION_DENIED`.
