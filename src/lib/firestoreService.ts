import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { APP_CONFIG, slugifyKey } from '../config/appConfig';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type {
  AccessIndexEntry,
  AccessIndexRole,
  AdjustmentRequest,
  AttendanceRecord,
  AuditLogEvent,
  ConsultoraTenant,
  EmployeeRecord,
  EmployeeStatus,
  JustificationCategory,
  AiEngineSource,
  PreferredVerification,
  SiteLocation,
  SiteType,
  TeamMember,
  TenantDirectoryEntry,
  TenantPayment,
  ValidationMethod,
} from '../types';

export function formatTimeDisplay(date: Date): string {
  return date.toLocaleTimeString('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).toUpperCase();
}

export function formatDateLabel(date: Date): string {
  return date.toLocaleDateString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = String(Math.floor(safe / 3600)).padStart(2, '0');
  const m = String(Math.floor((safe % 3600) / 60)).padStart(2, '0');
  const s = String(safe % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
}

export function anonymizedIdFromUid(uid: string): string {
  const clean = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
  return `USR-${clean || 'DEMO01'}`;
}

export function detectValidationMethod(): ValidationMethod {
  if (typeof navigator === 'undefined') return 'PASSKEY_IOS';
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|macintosh/.test(ua)) return 'PASSKEY_IOS';
  if (/windows/.test(ua)) return 'WINDOWS_HELLO';
  return 'IP_OFICINA';
}

export async function checkDemoSeeded(uid: string): Promise<boolean> {
  const path = 'appMeta';
  try {
    const snap = await getDoc(doc(db, path, `seed_${uid.replace(/[^a-zA-Z0-9_-]/g, '_')}`));
    return snap.exists() && snap.data()?.seeded === true;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${path}/seed`);
  }
}

export async function ensureOwnMemberProfile(uid: string, displayName: string): Promise<TeamMember> {
  const safeMemberId = `self_${uid.replace(/[^a-zA-Z0-9_-]/g, '_')}`.slice(0, 80);
  const memberRef = doc(db, 'teamMembers', safeMemberId);
  let exists = false;
  let existingData: Omit<TeamMember, 'id'> | null = null;
  try {
    const snap = await getDoc(memberRef);
    if (snap.exists()) {
      exists = true;
      existingData = snap.data() as Omit<TeamMember, 'id'>;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `teamMembers/${safeMemberId}`);
  }
  if (exists && existingData) {
    return { id: safeMemberId, ...existingData };
  }
  const cleanName = (displayName || 'Consultor').trim().slice(0, 90);
  const baseData = {
    ownerUid: uid,
    anonymizedId: anonymizedIdFromUid(uid),
    displayName: cleanName.length >= 2 ? cleanName : 'Consultor',
    roleTitle: 'Consultor Senior',
    project: 'Transformación Core',
    clientName: APP_CONFIG.defaultClient,
    weeklyHours: 36.5,
    status: 'finalizado' as const,
    currentSiteLabel: 'Remoto',
    lastCheckInDisplay: '09:02 AM',
    isPrimaryDemoUser: true,
  };
  try {
    await setDoc(memberRef, { ...baseData, updatedAt: serverTimestamp() });
    return { id: safeMemberId, ...baseData };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `teamMembers/${safeMemberId}`);
  }
}

export async function seedDemoWorkspace(isAdminUser: boolean, userDisplayName: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Usuario no autenticado.');

  const batch = writeBatch(db);
  const now = new Date();
  const yesterday = new Date(now.getTime() - 86400000);
  const twoDaysAgo = new Date(now.getTime() - 2 * 86400000);
  const ownAnon = anonymizedIdFromUid(uid);
  const selfMemberId = `self_${uid.replace(/[^a-zA-Z0-9_-]/g, '_')}`.slice(0, 80);

  // Sentinel flag
  batch.set(doc(db, 'appMeta', `seed_${uid.replace(/[^a-zA-Z0-9_-]/g, '_')}`), {
    ownerUid: uid,
    seeded: true,
    seededAt: serverTimestamp(),
  });

  // Sites (admin-only creation per security rules)
  const primaryClient = APP_CONFIG.defaultClient;
  const secondaryClient = APP_CONFIG.secondaryClient;
  const hqSite = APP_CONFIG.headquartersLabel;
  const primaryClientSite = `En Cliente: ${primaryClient}`;
  const secondaryClientSite = `En Cliente: ${secondaryClient}`;

  if (isAdminUser) {
    const sitesSeed: Array<{ id: string; name: string; type: SiteType; city: string; radiusMeters: number }> = [
      { id: `site_${slugifyKey(hqSite)}`, name: hqSite, type: 'proveedor', city: 'Lima — San Isidro', radiusMeters: 150 },
      ...APP_CONFIG.clients.map((client, idx) => ({
        id: `site_cliente_${slugifyKey(client)}`,
        name: `En Cliente: ${client}`,
        type: 'cliente' as SiteType,
        city: idx % 2 === 0 ? 'Lima — San Isidro' : 'Lima — Miraflores',
        radiusMeters: 140 + idx * 20,
      })),
    ];
    for (const s of sitesSeed) {
      batch.set(doc(db, 'sites', s.id), {
        ownerUid: uid,
        name: s.name,
        type: s.type,
        city: s.city,
        radiusMeters: s.radiusMeters,
        active: true,
        createdAt: serverTimestamp(),
      });
    }

    // Additional realistic consultants for Líder / PM & Admin dashboards
    const extraMembers: Array<Omit<TeamMember, 'id' | 'updatedAt'>> = [
      {
        ownerUid: uid,
        anonymizedId: 'CON-8421',
        displayName: 'Camila Mendoza',
        roleTitle: 'Arquitecta Cloud',
        project: 'Migración Core',
        clientName: primaryClient,
        weeklyHours: 46.5,
        status: 'en_jornada',
        currentSiteLabel: primaryClientSite,
        lastCheckInDisplay: '08:54 AM',
        isPrimaryDemoUser: false,
      },
      {
        ownerUid: uid,
        anonymizedId: 'CON-3194',
        displayName: 'Diego Paredes',
        roleTitle: 'Tech Lead Java',
        project: 'Integración APIs',
        clientName: primaryClient,
        weeklyHours: 45.2,
        status: 'en_jornada',
        currentSiteLabel: hqSite,
        lastCheckInDisplay: '09:05 AM',
        isPrimaryDemoUser: false,
      },
      {
        ownerUid: uid,
        anonymizedId: 'CON-5572',
        displayName: 'Valeria Quispe',
        roleTitle: 'QA Automation',
        project: 'Portal Digital',
        clientName: secondaryClient,
        weeklyHours: 38.0,
        status: 'en_jornada',
        currentSiteLabel: 'Remoto',
        lastCheckInDisplay: '09:12 AM',
        isPrimaryDemoUser: false,
      },
      {
        ownerUid: uid,
        anonymizedId: 'CON-7208',
        displayName: 'Sebastián Rojas',
        roleTitle: 'Data Engineer',
        project: 'Analítica Comercial',
        clientName: secondaryClient,
        weeklyHours: 34.5,
        status: 'finalizado',
        currentSiteLabel: secondaryClientSite,
        lastCheckInDisplay: '08:48 AM',
        isPrimaryDemoUser: false,
      },
    ];
    for (const m of extraMembers) {
      batch.set(doc(db, 'teamMembers', `mem_${m.anonymizedId}`), {
        ...m,
        updatedAt: serverTimestamp(),
      });
    }
  }

  // Primary user profile
  const cleanName = (userDisplayName || 'Consultor').trim().slice(0, 90);
  batch.set(doc(db, 'teamMembers', selfMemberId), {
    ownerUid: uid,
    anonymizedId: ownAnon,
    displayName: cleanName.length >= 2 ? cleanName : 'Consultor',
    roleTitle: 'Consultor Senior',
    project: 'Transformación Digital',
    clientName: primaryClient,
    weeklyHours: 36.5,
    status: 'finalizado',
    currentSiteLabel: 'Remoto',
    lastCheckInDisplay: '09:02 AM',
    isPrimaryDemoUser: true,
    updatedAt: serverTimestamp(),
  });

  // Recent attendance history (2 records for current user)
  const att1Id = `att_seed_1_${ownAnon}`;
  const att2Id = `att_seed_2_${ownAnon}`;
  batch.set(doc(db, 'attendance', att1Id), {
    ownerUid: uid,
    anonymizedId: ownAnon,
    memberId: selfMemberId,
    memberName: cleanName.length >= 2 ? cleanName : 'Consultor',
    clientName: primaryClient,
    dateLabel: formatDateLabel(yesterday),
    checkInIso: new Date(yesterday.setHours(9, 2, 0, 0)).toISOString(),
    checkInDisplay: '09:02 AM',
    checkOutIso: new Date(yesterday.setHours(18, 15, 0, 0)).toISOString(),
    checkOutDisplay: '06:15 PM',
    durationSeconds: 9 * 3600 + 13 * 60,
    siteLabel: primaryClientSite,
    validationMethod: 'PASSKEY_IOS',
    auditStatus: 'en_revision',
    adjustmentNote: 'Pase a producción pendiente de validación.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'attendance', att2Id), {
    ownerUid: uid,
    anonymizedId: ownAnon,
    memberId: selfMemberId,
    memberName: cleanName.length >= 2 ? cleanName : 'Consultor',
    clientName: primaryClient,
    dateLabel: formatDateLabel(twoDaysAgo),
    checkInIso: new Date(twoDaysAgo.setHours(8, 56, 0, 0)).toISOString(),
    checkInDisplay: '08:56 AM',
    checkOutIso: new Date(twoDaysAgo.setHours(18, 4, 0, 0)).toISOString(),
    checkOutDisplay: '06:04 PM',
    durationSeconds: 9 * 3600 + 8 * 60,
    siteLabel: hqSite,
    validationMethod: 'WINDOWS_HELLO',
    auditStatus: 'verificado',
    adjustmentNote: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 1 pending AI adjustment linked to yesterday's attendance
  batch.set(doc(db, 'adjustments', `adj_seed_1_${ownAnon}`), {
    ownerUid: uid,
    anonymizedId: ownAnon,
    memberName: cleanName.length >= 2 ? cleanName : 'Consultor',
    attendanceId: att1Id,
    rawText: `Ayer salí a las 7:30 pm por pase a producción con ${primaryClient}.`,
    fecha: formatDateLabel(yesterday),
    horaAjustada: '19:30',
    motivo: `Extensión de jornada por pase a producción con el cliente ${primaryClient}.`,
    categoria: 'Soporte / Pase a producción',
    aiSource: 'gemini',
    status: 'pendiente',
    reviewNote: '',
    reviewedByRole: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Immutable initial audit logs
  const log1Id = `log_seed_1_${ownAnon}`;
  const log2Id = `log_seed_2_${ownAnon}`;
  batch.set(doc(db, 'auditLogs', log1Id), {
    ownerUid: uid,
    timestampIso: new Date(now.getTime() - 3600000 * 18).toISOString(),
    anonymizedUserId: ownAnon,
    actorRole: 'COLABORADOR',
    action: 'ENTRADA_BIOMETRICA',
    validationMethod: 'PASSKEY_IOS',
    integrityStatus: 'INTEGRO',
    detail: `Jornada iniciada en ${primaryClientSite}.`,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'auditLogs', log2Id), {
    ownerUid: uid,
    timestampIso: new Date(now.getTime() - 3600000 * 10).toISOString(),
    anonymizedUserId: ownAnon,
    actorRole: 'COLABORADOR',
    action: 'SOLICITUD_JUSTIFICACION',
    validationMethod: 'PASSKEY_IOS',
    integrityStatus: 'INTEGRO',
    detail: 'Justificación estructurada enviada para revisión (Soporte / Pase a producción).',
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch_seed');
  }
}

export function subscribeTeamMembers(
  isAdminUser: boolean,
  uid: string,
  onData: (members: TeamMember[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'teamMembers';
  const q = isAdminUser
    ? query(collection(db, path), limit(40))
    : query(collection(db, path), where('ownerUid', '==', uid), limit(10));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TeamMember, 'id'>) }));
      items.sort((a, b) => Number(b.isPrimaryDemoUser) - Number(a.isPrimaryDemoUser) || b.weeklyHours - a.weeklyHours);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export function subscribeAttendance(
  isAdminUser: boolean,
  uid: string,
  onData: (records: AttendanceRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'attendance';
  const q = isAdminUser
    ? query(collection(db, path), orderBy('checkInIso', 'desc'), limit(40))
    : query(collection(db, path), where('ownerUid', '==', uid), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AttendanceRecord, 'id'>) }));
      items.sort((a, b) => b.checkInIso.localeCompare(a.checkInIso));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export function subscribeAdjustments(
  isAdminUser: boolean,
  uid: string,
  onData: (requests: AdjustmentRequest[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'adjustments';
  const q = isAdminUser
    ? query(collection(db, path), limit(40))
    : query(collection(db, path), where('ownerUid', '==', uid), limit(25));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdjustmentRequest, 'id'>) }));
      items.sort((a, b) => {
        if (a.status === 'pendiente' && b.status !== 'pendiente') return -1;
        if (a.status !== 'pendiente' && b.status === 'pendiente') return 1;
        return b.fecha.localeCompare(a.fecha);
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export function subscribeSites(
  isAdminUser: boolean,
  onData: (sites: SiteLocation[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'sites';
  const q = isAdminUser
    ? query(collection(db, path), limit(30))
    : query(collection(db, path), where('active', '==', true), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SiteLocation, 'id'>) }));
      items.sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export function subscribeAuditLogs(
  isAdminUser: boolean,
  uid: string,
  onData: (logs: AuditLogEvent[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'auditLogs';
  const q = isAdminUser
    ? query(collection(db, path), orderBy('timestampIso', 'desc'), limit(60))
    : query(collection(db, path), where('ownerUid', '==', uid), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogEvent, 'id'>) }));
      items.sort((a, b) => b.timestampIso.localeCompare(a.timestampIso));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export async function recordCheckIn(params: {
  member: TeamMember;
  siteLabel: string;
  validationMethod: ValidationMethod;
}): Promise<{ recordId: string; displayTime: string }> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sesión expirada.');
  const now = new Date();
  const displayTime = formatTimeDisplay(now);
  const recordId = makeSafeId('att');
  const logId = makeSafeId('log');
  const batch = writeBatch(db);

  batch.set(doc(db, 'attendance', recordId), {
    ownerUid: uid,
    anonymizedId: params.member.anonymizedId,
    memberId: params.member.id,
    memberName: params.member.displayName,
    clientName: params.member.clientName,
    dateLabel: formatDateLabel(now),
    checkInIso: now.toISOString(),
    checkInDisplay: displayTime,
    checkOutIso: '',
    checkOutDisplay: '',
    durationSeconds: 0,
    siteLabel: params.siteLabel.slice(0, 120),
    validationMethod: params.validationMethod,
    auditStatus: 'verificado',
    adjustmentNote: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'teamMembers', params.member.id), {
    status: 'en_jornada',
    currentSiteLabel: params.siteLabel.slice(0, 120),
    lastCheckInDisplay: displayTime,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'auditLogs', logId), {
    ownerUid: uid,
    timestampIso: now.toISOString(),
    anonymizedUserId: params.member.anonymizedId,
    actorRole: 'COLABORADOR',
    action: 'ENTRADA_BIOMETRICA',
    validationMethod: params.validationMethod,
    integrityStatus: 'INTEGRO',
    detail: `Entrada registrada en ${params.siteLabel}.`.slice(0, 290),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { recordId, displayTime };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'attendance_checkin');
  }
}

export async function recordCheckOut(params: {
  member: TeamMember;
  openRecords: AttendanceRecord[];
  validationMethod: ValidationMethod;
}): Promise<{ displayTime: string; durationSeconds: number }> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sesión expirada.');
  if (params.openRecords.length === 0) {
    throw new Error('No se encontró una jornada activa.');
  }
  const now = new Date();
  const displayTime = formatTimeDisplay(now);
  const latestRecord = params.openRecords[0];
  const startMs = new Date(latestRecord.checkInIso).getTime();
  const durationSeconds = Math.max(1, Math.min(86400, Math.floor((now.getTime() - startMs) / 1000)));
  const addedHours = durationSeconds / 3600;
  const nextWeeklyHours = Math.min(120, Number((params.member.weeklyHours + addedHours).toFixed(2)));
  const logId = makeSafeId('log');
  const batch = writeBatch(db);

  // Close ALL open records for this member so duplicates from earlier sessions never stay stuck active
  for (const rec of params.openRecords) {
    const recStartMs = new Date(rec.checkInIso).getTime();
    const recDur = Math.max(1, Math.min(86400, Math.floor((now.getTime() - recStartMs) / 1000)));
    batch.update(doc(db, 'attendance', rec.id), {
      checkOutIso: now.toISOString(),
      checkOutDisplay: displayTime,
      durationSeconds: recDur,
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'teamMembers', params.member.id), {
    status: 'finalizado',
    weeklyHours: nextWeeklyHours,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'auditLogs', logId), {
    ownerUid: uid,
    timestampIso: now.toISOString(),
    anonymizedUserId: params.member.anonymizedId,
    actorRole: 'COLABORADOR',
    action: 'SALIDA_BIOMETRICA',
    validationMethod: params.validationMethod,
    integrityStatus: 'INTEGRO',
    detail: `Salida registrada (${formatDuration(durationSeconds)}) desde ${latestRecord.siteLabel}.`.slice(0, 290),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { displayTime, durationSeconds };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'attendance_checkout');
  }
}

export async function submitAdjustmentRequest(params: {
  member: TeamMember;
  rawText: string;
  fecha: string;
  horaAjustada: string;
  motivo: string;
  categoria: JustificationCategory;
  aiSource: AiEngineSource;
  attendanceId?: string;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sesión expirada.');
  const now = new Date();
  const adjId = makeSafeId('adj');
  const logId = makeSafeId('log');
  const batch = writeBatch(db);

  batch.set(doc(db, 'adjustments', adjId), {
    ownerUid: uid,
    anonymizedId: params.member.anonymizedId,
    memberName: params.member.displayName,
    attendanceId: (params.attendanceId || '').slice(0, 128),
    rawText: params.rawText.trim().slice(0, 590),
    fecha: params.fecha.trim().slice(0, 40),
    horaAjustada: params.horaAjustada.trim().slice(0, 20),
    motivo: params.motivo.trim().slice(0, 290),
    categoria: params.categoria,
    aiSource: params.aiSource,
    status: 'pendiente',
    reviewNote: '',
    reviewedByRole: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (params.attendanceId) {
    batch.update(doc(db, 'attendance', params.attendanceId), {
      auditStatus: 'en_revision',
      adjustmentNote: `Justificación enviada: ${params.categoria}`.slice(0, 290),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'auditLogs', logId), {
    ownerUid: uid,
    timestampIso: now.toISOString(),
    anonymizedUserId: params.member.anonymizedId,
    actorRole: 'COLABORADOR',
    action: 'SOLICITUD_JUSTIFICACION',
    validationMethod: params.aiSource === 'gemini' ? 'GEMINI_AI' : 'PARSER_LOCAL',
    integrityStatus: 'INTEGRO',
    detail: `Ajuste solicitado para ${params.fecha} ${params.horaAjustada} (${params.categoria}).`.slice(0, 290),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'adjustments_create');
  }
}

export async function reviewAdjustmentRequest(params: {
  request: AdjustmentRequest;
  decision: 'aprobado' | 'observado';
  reviewNote: string;
  reviewerRoleLabel?: string;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sesión expirada.');
  if (params.request.ownerUid === uid) {
    throw new Error('Segregación de funciones: no puedes aprobar tu propia solicitud.');
  }
  const now = new Date();
  const logId = makeSafeId('log');
  const roleTag = (params.reviewerRoleLabel || 'LIDER_PM').slice(0, 40);
  const auditActorRole = roleTag === 'LIDER_PM' ? 'LIDER_PM' : 'ADMIN_RRHH';
  const batch = writeBatch(db);

  batch.update(doc(db, 'adjustments', params.request.id), {
    status: params.decision,
    reviewNote: params.reviewNote.trim().slice(0, 290),
    reviewedByRole: roleTag,
    updatedAt: serverTimestamp(),
  });

  if (params.request.attendanceId) {
    batch.update(doc(db, 'attendance', params.request.attendanceId), {
      auditStatus: params.decision === 'aprobado' ? 'ajustado_aprobado' : 'observado',
      adjustmentNote:
        params.decision === 'aprobado'
          ? `Ajuste aprobado (${params.request.horaAjustada}): ${params.request.categoria}`.slice(0, 290)
          : `Observado por Líder/PM: ${params.reviewNote || 'Requiere precisión'}`.slice(0, 290),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'auditLogs', logId), {
    ownerUid: uid,
    timestampIso: now.toISOString(),
    anonymizedUserId: params.request.anonymizedId,
    actorRole: auditActorRole,
    action: params.decision === 'aprobado' ? 'AJUSTE_APROBADO' : 'AJUSTE_OBSERVADO',
    validationMethod: `RBAC_${roleTag}`.slice(0, 40),
    integrityStatus: params.decision === 'aprobado' ? 'AJUSTE_AUDITADO' : 'OBSERVADO',
    detail: `Solicitud ${params.request.fecha} (${params.request.horaAjustada}) marcada como ${params.decision} por ${roleTag}. Registro original preservado.`.slice(0, 290),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'adjustments_review');
  }
}

export async function createSiteLocation(params: {
  name: string;
  type: SiteType;
  city: string;
  radiusMeters: number;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sesión expirada.');
  const siteId = makeSafeId('site');
  const logId = makeSafeId('log');
  const batch = writeBatch(db);
  const clampedRadius = Math.max(20, Math.min(2000, Math.round(params.radiusMeters)));

  batch.set(doc(db, 'sites', siteId), {
    ownerUid: uid,
    name: params.name.trim().slice(0, 120),
    type: params.type,
    city: params.city.trim().slice(0, 60),
    radiusMeters: clampedRadius,
    active: true,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'auditLogs', logId), {
    ownerUid: uid,
    timestampIso: new Date().toISOString(),
    anonymizedUserId: anonymizedIdFromUid(uid),
    actorRole: 'ADMIN_RRHH',
    action: 'SEDE_REGISTRADA',
    validationMethod: 'RBAC_ADMIN',
    integrityStatus: 'INTEGRO',
    detail: `Nueva sede "${params.name.trim()}" (${params.type}, radio ${clampedRadius}m). Sin GPS crudo.`.slice(0, 290),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'sites_create');
  }
}

export function exportClientHoursCSV(
  rows: Array<{ clientName: string; consultants: number; totalHours: number; verifiedEvents: number }>
): void {
  const header = ['Cliente', 'Consultores Activos', 'Horas Facturables', 'Eventos Auditados'];
  const lines = rows.map((r) => [
    `"${r.clientName.replace(/"/g, '""')}"`,
    String(r.consultants),
    r.totalHours.toFixed(2),
    String(r.verifiedEvents),
  ].join(','));
  const csvContent = [header.join(','), ...lines].join('\n');
  const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `${APP_CONFIG.tenantId}_horas_clientes_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function subscribeEmployeeDirectory(
  isAdminUser: boolean,
  onData: (employees: EmployeeRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  if (!isAdminUser) {
    onData([]);
    return () => {};
  }
  const path = 'employeeDirectory';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EmployeeRecord, 'id'>) }));
      items.sort((a, b) => a.fullName.localeCompare(b.fullName));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export async function importEmployeesBatchToFirestore(
  rows: Array<
    Omit<
      EmployeeRecord,
      'id' | 'ownerUid' | 'anonymizedId' | 'createdAt' | 'updatedAt' | 'onboarded' | 'preferredVerification' | 'status'
    >
  >,
  tenantId?: string
): Promise<EmployeeRecord[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sesión no sincronizada con Google.');

  const batch = writeBatch(db);
  const created: EmployeeRecord[] = [];
  const slice = rows.slice(0, 40);

  for (const r of slice) {
    const cleanDni = r.dni.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
    const empId = `emp_${cleanDni}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
    const anon = `EMP-${cleanDni.slice(-6).toUpperCase() || '0000'}`;
    const docData: Omit<EmployeeRecord, 'id' | 'createdAt' | 'updatedAt'> = {
      ownerUid: uid,
      anonymizedId: anon,
      dni: r.dni.slice(0, 20),
      fullName: r.fullName.slice(0, 120),
      email: r.email.toLowerCase().slice(0, 120),
      phone: r.phone.slice(0, 30),
      birthDate: r.birthDate.slice(0, 20),
      roleTitle: (r.roleTitle || 'Consultor').slice(0, 80),
      project: (r.project || 'Asignación General').slice(0, 100),
      clientName: (r.clientName || APP_CONFIG.defaultClient).slice(0, 100),
      defaultSite: (r.defaultSite || 'Remoto').slice(0, 120),
      contractType: (r.contractType || 'Planilla').slice(0, 40),
      startDate: (r.startDate || '').slice(0, 20),
      onboarded: false,
      preferredVerification: 'otp' as PreferredVerification,
      status: 'pendiente_activacion' as const,
      ...(tenantId || r.tenantId ? { tenantId: (tenantId || r.tenantId || '').slice(0, 80) } : {}),
      ...(r.dniEnc ? { dniEnc: r.dniEnc.slice(0, 400) } : {}),
      ...(r.emailEnc ? { emailEnc: r.emailEnc.slice(0, 400) } : {}),
      ...(r.phoneEnc ? { phoneEnc: r.phoneEnc.slice(0, 400) } : {}),
      ...(r.birthDateEnc ? { birthDateEnc: r.birthDateEnc.slice(0, 400) } : {}),
      ...(r.dniMasked ? { dniMasked: r.dniMasked.slice(0, 40) } : {}),
      ...(r.emailMasked ? { emailMasked: r.emailMasked.slice(0, 120) } : {}),
      ...(r.phoneMasked ? { phoneMasked: r.phoneMasked.slice(0, 40) } : {}),
      ...(r.birthDateMasked ? { birthDateMasked: r.birthDateMasked.slice(0, 40) } : {}),
      ...(r.dniHash ? { dniHash: r.dniHash.slice(0, 128) } : {}),
      ...(r.emailHash ? { emailHash: r.emailHash.slice(0, 128) } : {}),
      ...(r.phoneHash ? { phoneHash: r.phoneHash.slice(0, 128) } : {}),
      ...(typeof r.piiEncrypted === 'boolean' ? { piiEncrypted: r.piiEncrypted } : {}),
    };
    batch.set(doc(db, 'employeeDirectory', empId), {
      ...docData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'teamMembers', `mem_${anon}`), {
      ownerUid: uid,
      anonymizedId: anon,
      displayName: docData.fullName.slice(0, 100),
      roleTitle: docData.roleTitle,
      project: docData.project,
      clientName: docData.clientName,
      weeklyHours: 0,
      status: 'pendiente',
      currentSiteLabel: docData.defaultSite,
      lastCheckInDisplay: '',
      isPrimaryDemoUser: false,
      updatedAt: serverTimestamp(),
    });
    created.push({ id: empId, ...docData });
  }

  batch.set(doc(db, 'auditLogs', makeSafeId('log')), {
    ownerUid: uid,
    timestampIso: new Date().toISOString(),
    anonymizedUserId: anonymizedIdFromUid(uid),
    actorRole: 'ADMIN_RRHH',
    action: 'IMPORTACION_EXCEL_PADRON',
    validationMethod: 'AES_256_GCM',
    integrityStatus: 'INTEGRO',
    detail: `Importación masiva de ${created.length} colaboradores por RR.HH. / proveedor.`.slice(0, 290),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'employeeDirectory_import');
  }
}

export async function saveTenantToFirestore(tenant: ConsultoraTenant): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const safeId = tenant.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  try {
    await setDoc(doc(db, 'tenants', safeId), {
      ownerUid: uid,
      slug: tenant.slug.slice(0, 40),
      name: tenant.name.slice(0, 120),
      ruc: tenant.ruc.slice(0, 20),
      domains: tenant.domains.slice(0, 10).map((d) => d.slice(0, 80)),
      clients: tenant.clients.slice(0, 25).map((c) => c.slice(0, 80)),
      headquarters: tenant.headquarters.slice(0, 120),
      plan: tenant.plan,
      maxConsultants: Math.max(1, Math.min(10000, Math.round(tenant.maxConsultants))),
      maxClients: Math.max(1, Math.min(10000, Math.round(tenant.maxClients || 1))),
      maxHrUsers: Math.max(1, Math.min(100, Math.round(tenant.maxHrUsers || 1))),
      maxManagers: Math.max(1, Math.min(100, Math.round(tenant.maxManagers || 1))),
      monthlyFeeUsd: Number(Math.max(0, Math.min(50000, Number(tenant.monthlyFeeUsd || 0))).toFixed(2)),
      status: tenant.status,
      billingStatus: tenant.billingStatus,
      ...(tenant.trialStartedAtIso ? { trialStartedAtIso: tenant.trialStartedAtIso.slice(0, 40) } : {}),
      ...(tenant.trialEndsAtIso ? { trialEndsAtIso: tenant.trialEndsAtIso.slice(0, 40) } : {}),
      ...(tenant.nextBillingDateIso ? { nextBillingDateIso: tenant.nextBillingDateIso.slice(0, 40) } : {}),
      managerName: tenant.managerName.slice(0, 100),
      managerEmailMasked: (tenant.managerEmailMasked || '').slice(0, 120),
      managerPhoneMasked: (tenant.managerPhoneMasked || '').slice(0, 40),
      ...(tenant.managerEmailEnc ? { managerEmailEnc: tenant.managerEmailEnc.slice(0, 400) } : {}),
      ...(tenant.managerPhoneEnc ? { managerPhoneEnc: tenant.managerPhoneEnc.slice(0, 400) } : {}),
      hrEmail: tenant.hrEmail.slice(0, 120),
      ...(Array.isArray(tenant.staffAccounts)
        ? {
            staffAccounts: tenant.staffAccounts.slice(0, 30).map((s) => ({
              id: String(s.id || '').slice(0, 80),
              role: s.role === 'lider' ? 'lider' : 'rrhh',
              fullName: String(s.fullName || '').slice(0, 120),
              email: String(s.email || '').trim().toLowerCase().slice(0, 120),
              ...(s.phone ? { phone: String(s.phone).slice(0, 30) } : {}),
              status: s.status === 'inactivo' ? 'inactivo' : 'activo',
              createdBy: String(s.createdBy || '').slice(0, 120),
              createdAtIso: String(s.createdAtIso || new Date().toISOString()).slice(0, 40),
            })),
          }
        : {}),
      createdAtIso: tenant.createdAtIso.slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenants/${safeId}`);
  }
}

export function subscribeTenants(
  isAdminUser: boolean,
  onData: (tenants: Partial<ConsultoraTenant>[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  if (!isAdminUser) {
    return () => {};
  }
  const path = 'tenants';
  const q = query(collection(db, path), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Partial<ConsultoraTenant>) }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export interface SyncAccessIndexInput {
  identifiers?: string[];
  hashes?: string[];
  emailPlain?: string;
  emailEnc?: string;
  emailMasked?: string;
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  role: AccessIndexRole;
  status: EmployeeStatus;
  displayName: string;
  anonymizedId: string;
  employeeId?: string;
  roleTitle?: string;
  project?: string;
  clientName?: string;
  defaultSite?: string;
  chapter?: string;
  chapterLead?: string;
  squad?: string;
  standardDailyHours?: number;
  onboarded?: boolean;
}

export interface SyncTenantDirectoryInput {
  tenantId: string;
  slug: string;
  name: string;
  headquarters: string;
  status: 'activo' | 'prueba' | 'suspendido';
  domains: string[];
}

export async function syncCrossDeviceDirectory(params: {
  accessEntries?: SyncAccessIndexInput[];
  tenants?: SyncTenantDirectoryInput[];
  writeToFirestore?: boolean;
}): Promise<void> {
  const accessEntries = params.accessEntries || [];
  const tenants = params.tenants || [];
  if (accessEntries.length === 0 && tenants.length === 0) return;

  let syncedHashes: Array<{ hash: string; entry: AccessIndexEntry }> = [];
  let syncedTenants: TenantDirectoryEntry[] = [];

  try {
    const res = await fetch('/api/auth/directory/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessEntries, tenants }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        syncedHashes?: Array<{ hash: string; entry: AccessIndexEntry }>;
        syncedTenants?: TenantDirectoryEntry[];
      };
      if (Array.isArray(data.syncedHashes)) syncedHashes = data.syncedHashes;
      if (Array.isArray(data.syncedTenants)) syncedTenants = data.syncedTenants;
    }
  } catch {
    // Non-blocking network fallback
  }

  const uid = auth.currentUser?.uid;
  if (!params.writeToFirestore || !uid) return;

  // Persist blind-indexed records & public non-PII tenant routing into Firestore in batches
  const ops: Array<() => void> = [];
  const batch = writeBatch(db);
  let opCount = 0;

  for (const item of syncedHashes) {
    if (!/^[a-f0-9]{32}$/.test(item.hash)) continue;
    const e = item.entry;
    const cleanTenantId = String(e.tenantId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
    const cleanSlug = String(e.tenantSlug || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);
    const cleanAnon = String(e.anonymizedId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
    if (!cleanTenantId || cleanSlug.length < 2 || cleanAnon.length < 3 || e.displayName.length < 2) continue;

    const payload: Record<string, unknown> = {
      ownerUid: uid,
      tenantId: cleanTenantId,
      tenantSlug: cleanSlug,
      tenantName: e.tenantName.slice(0, 120),
      role: e.role,
      status: e.status,
      displayName: e.displayName.slice(0, 120),
      anonymizedId: cleanAnon,
      emailMasked: (e.emailMasked || 'tu correo corporativo').slice(0, 120),
      updatedAt: serverTimestamp(),
    };
    if (e.employeeId) payload.employeeId = e.employeeId.slice(0, 80);
    if (e.emailEnc) payload.emailEnc = e.emailEnc.slice(0, 400);
    if (e.roleTitle) payload.roleTitle = e.roleTitle.slice(0, 80);
    if (e.project) payload.project = e.project.slice(0, 100);
    if (e.clientName) payload.clientName = e.clientName.slice(0, 100);
    if (e.defaultSite) payload.defaultSite = e.defaultSite.slice(0, 120);
    if (e.chapter) payload.chapter = e.chapter.slice(0, 80);
    if (e.chapterLead) payload.chapterLead = e.chapterLead.slice(0, 100);
    if (e.squad) payload.squad = e.squad.slice(0, 100);
    if (typeof e.standardDailyHours === 'number' && e.standardDailyHours >= 1 && e.standardDailyHours <= 24) {
      payload.standardDailyHours = e.standardDailyHours;
    }
    if (typeof e.onboarded === 'boolean') payload.onboarded = e.onboarded;

    if (opCount < 450) {
      batch.set(doc(db, 'accessIndex', item.hash), payload);
      opCount += 1;
      ops.push(() => {});
    }
  }

  for (const t of syncedTenants) {
    const cleanSlug = String(t.slug || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);
    const cleanTenantId = String(t.tenantId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
    if (cleanSlug.length < 2 || !cleanTenantId || t.name.length < 2) continue;
    if (opCount < 490) {
      batch.set(doc(db, 'tenantDirectory', cleanSlug), {
        ownerUid: uid,
        tenantId: cleanTenantId,
        slug: cleanSlug,
        name: t.name.slice(0, 120),
        headquarters: (t.headquarters || 'Oficina Principal').slice(0, 120),
        status: t.status,
        domains: (t.domains || []).slice(0, 10).map((d) => String(d).slice(0, 80)),
        updatedAt: serverTimestamp(),
      });
      opCount += 1;
      ops.push(() => {});
    }
  }

  if (ops.length === 0) return;
  try {
    await batch.commit();
  } catch {
    // Non-blocking: server cache already synced; Firestore may deny if non-admin signed in
  }
}

export async function resolveCrossDeviceUser(
  identifier: string
): Promise<{ hash: string | null; entry: AccessIndexEntry | null; rateLimited?: boolean }> {
  const clean = identifier.trim();
  if (clean.length < 4) return { hash: null, entry: null };

  let hash: string | null = null;
  let serverEntry: AccessIndexEntry | null = null;

  try {
    const res = await fetch('/api/auth/directory/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: clean }),
    });
    if (res.status === 429) {
      return { hash: null, entry: null, rateLimited: true };
    }
    if (res.ok) {
      const data = (await res.json()) as {
        found?: boolean;
        hash?: string;
        entry?: AccessIndexEntry;
      };
      hash = data.hash || null;
      if (data.found && data.entry) {
        serverEntry = data.entry;
      }
    }
  } catch {
    // Fall through to Firestore check if hash available
  }

  // Always check Firestore /accessIndex/{hash} first when hash is valid so persistent cloud state wins across Render restarts
  if (hash && /^[a-f0-9]{32}$/.test(hash)) {
    try {
      const snap = await getDoc(doc(db, 'accessIndex', hash));
      if (snap.exists()) {
        return { hash, entry: snap.data() as AccessIndexEntry };
      }
    } catch {
      // Firestore unavailable or offline; fallback to serverEntry
    }
  }

  return { hash, entry: serverEntry };
}

export async function resolveCrossDeviceTenant(
  rawSlug: string
): Promise<TenantDirectoryEntry | null> {
  const cleaned = rawSlug
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-(qa|dev|staging)$/, '')
    .slice(0, 40);

  if (!cleaned || cleaned.length < 2) return null;

  // 1) Try Firestore /tenantDirectory/{slug} (survives Render restarts)
  try {
    const snap = await getDoc(doc(db, 'tenantDirectory', cleaned));
    if (snap.exists()) {
      return snap.data() as TenantDirectoryEntry;
    }
  } catch {
    // Continue to server fallback
  }

  // 2) Fallback to warm server memory cache
  try {
    const res = await fetch(`/api/auth/tenant-directory/${encodeURIComponent(cleaned)}`);
    if (res.ok) {
      const data = (await res.json()) as { found?: boolean; tenant?: TenantDirectoryEntry };
      if (data.found && data.tenant) return data.tenant;
    }
  } catch {
    // Ignore
  }

  return null;
}

export async function saveTenantPaymentToFirestore(payment: TenantPayment): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const safeId = payment.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  try {
    await setDoc(doc(db, 'tenantPayments', safeId), {
      ownerUid: uid,
      tenantId: payment.tenantId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80),
      tenantName: payment.tenantName.slice(0, 120),
      plan: payment.plan,
      billingCycle: payment.billingCycle,
      periodLabel: payment.periodLabel.slice(0, 60),
      ...(typeof payment.consultantCount === 'number'
        ? { consultantCount: Math.max(1, Math.min(10000, Math.round(payment.consultantCount))) }
        : {}),
      amountUsd: Math.max(0, Math.min(200000, Number(payment.amountUsd))),
      exchangeRate: Math.max(1, Math.min(20, Number(payment.exchangeRate))),
      amountPen: Math.max(0, Math.min(2000000, Number(payment.amountPen))),
      method: payment.method,
      operationNumber: payment.operationNumber.slice(0, 80),
      paidAtIso: payment.paidAtIso.slice(0, 40),
      notes: (payment.notes || '').slice(0, 300),
      ...(payment.receiptDataUrl && payment.receiptDataUrl.length < 480000
        ? { receiptDataUrl: payment.receiptDataUrl }
        : {}),
      ...(payment.receiptFileName ? { receiptFileName: payment.receiptFileName.slice(0, 100) } : {}),
      ...(typeof payment.receiptSizeKb === 'number' ? { receiptSizeKb: Math.max(0, Math.round(payment.receiptSizeKb)) } : {}),
      status: payment.status,
      ...(payment.verifiedBy ? { verifiedBy: payment.verifiedBy.slice(0, 100) } : {}),
      ...(payment.verifiedAtIso ? { verifiedAtIso: payment.verifiedAtIso.slice(0, 40) } : {}),
      createdAtIso: payment.createdAtIso.slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenantPayments/${safeId}`);
  }
}
