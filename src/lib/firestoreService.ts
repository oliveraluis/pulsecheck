import {
  collection,
  doc,
  getDoc,
  getDocs,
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
import {
  encryptPiiBatch,
  maskBirthDateLocal,
  maskDniLocal,
  maskEmailLocal,
  maskPhoneLocal,
} from './piiCrypto';
import type {
  AccessIndexEntry,
  AccessIndexRole,
  AccessMembership,
  AdjustmentRequest,
  ArdRecord,
  AttendanceRecord,
  AuditLogEvent,
  ConsultoraTenant,
  EmployeeRecord,
  EmployeeStatus,
  IsoControlRecord,
  JustificationCategory,
  AiEngineSource,
  PlatformAuditEvent,
  PlatformConfigDoc,
  PlatformSupportAccount,
  PreferredVerification,
  ReleaseTicketRecord,
  SiteLocation,
  SiteType,
  TeamMember,
  TenantDirectoryEntry,
  TenantPayment,
  ValidationMethod,
} from '../types';
import { normalizeLegalProvider } from './legalContract';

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
      const items = snap.docs.map((d) => {
        const raw = d.data() as Partial<EmployeeRecord>;
        return {
          ...(raw as Omit<EmployeeRecord, 'id'>),
          id: d.id,
          dni: raw.dniMasked || (raw.dni ? maskDniLocal(raw.dni) : '••••••'),
          email: raw.emailMasked || (raw.email ? maskEmailLocal(raw.email) : '•••@•••'),
          phone: raw.phoneMasked || (raw.phone ? maskPhoneLocal(raw.phone) : '••••••'),
          birthDate: raw.birthDateMasked || (raw.birthDate ? maskBirthDateLocal(raw.birthDate) : ''),
        } as EmployeeRecord;
      });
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

/**
 * Automatically migrates any legacy Firestore /employeeDirectory documents that still contain
 * plaintext PII fields (dni, email, phone, birthDate) into strictly encrypted-only documents.
 */
export async function migrateLegacyEmployeeDirectoryToEncryptedOnly(): Promise<number> {
  const uid = auth.currentUser?.uid;
  if (!uid) return 0;

  let snap;
  try {
    snap = await getDocs(query(collection(db, 'employeeDirectory'), limit(100)));
  } catch {
    return 0;
  }

  const legacyDocs = snap.docs.filter((d) => {
    const raw = d.data() as Record<string, unknown>;
    return 'dni' in raw || 'email' in raw || 'phone' in raw || 'birthDate' in raw;
  });
  if (legacyDocs.length === 0) return 0;

  let migrated = 0;
  for (const d of legacyDocs) {
    const raw = d.data() as Record<string, unknown>;
    const plainDni = typeof raw.dni === 'string' ? raw.dni.trim() : '';
    const plainEmail = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
    const plainPhone = typeof raw.phone === 'string' ? raw.phone.trim() : '';
    const plainBirthDate = typeof raw.birthDate === 'string' ? raw.birthDate.trim() : '';

    let dniEnc = typeof raw.dniEnc === 'string' && raw.dniEnc.startsWith('enc:v1:') ? raw.dniEnc : '';
    let emailEnc = typeof raw.emailEnc === 'string' && raw.emailEnc.startsWith('enc:v1:') ? raw.emailEnc : '';
    let phoneEnc = typeof raw.phoneEnc === 'string' && raw.phoneEnc.startsWith('enc:v1:') ? raw.phoneEnc : '';
    let birthDateEnc =
      typeof raw.birthDateEnc === 'string' && raw.birthDateEnc.startsWith('enc:v1:') ? raw.birthDateEnc : '';
    let dniMasked = typeof raw.dniMasked === 'string' && raw.dniMasked ? raw.dniMasked : '';
    let emailMasked = typeof raw.emailMasked === 'string' && raw.emailMasked ? raw.emailMasked : '';
    let phoneMasked = typeof raw.phoneMasked === 'string' && raw.phoneMasked ? raw.phoneMasked : '';
    let birthDateMasked = typeof raw.birthDateMasked === 'string' ? raw.birthDateMasked : '';
    let dniHash = typeof raw.dniHash === 'string' ? raw.dniHash : '';
    let emailHash = typeof raw.emailHash === 'string' ? raw.emailHash : '';
    let phoneHash = typeof raw.phoneHash === 'string' ? raw.phoneHash : '';

    if ((!dniEnc || !emailEnc || !phoneEnc) && (plainDni || plainEmail || plainPhone)) {
      const encList = await encryptPiiBatch([
        {
          dni: plainDni || '00000000',
          email: plainEmail || 'sin-correo@empresa.local',
          phone: plainPhone || '000000000',
          birthDate: plainBirthDate,
        },
      ]);
      const enc = encList?.[0];
      if (enc) {
        if (!dniEnc && enc.dniEnc) dniEnc = enc.dniEnc;
        if (!emailEnc && enc.emailEnc) emailEnc = enc.emailEnc;
        if (!phoneEnc && enc.phoneEnc) phoneEnc = enc.phoneEnc;
        if (!birthDateEnc && enc.birthDateEnc) birthDateEnc = enc.birthDateEnc;
        if (!dniMasked && enc.dniMasked) dniMasked = enc.dniMasked;
        if (!emailMasked && enc.emailMasked) emailMasked = enc.emailMasked;
        if (!phoneMasked && enc.phoneMasked) phoneMasked = enc.phoneMasked;
        if (!birthDateMasked && enc.birthDateMasked) birthDateMasked = enc.birthDateMasked;
        if (!dniHash && enc.dniHash) dniHash = enc.dniHash;
        if (!emailHash && enc.emailHash) emailHash = enc.emailHash;
        if (!phoneHash && enc.phoneHash) phoneHash = enc.phoneHash;
      }
    }

    if (!dniEnc.startsWith('enc:v1:') || !emailEnc.startsWith('enc:v1:') || !phoneEnc.startsWith('enc:v1:')) {
      continue;
    }

    const cleanDoc: Record<string, unknown> = {
      ownerUid: typeof raw.ownerUid === 'string' && raw.ownerUid ? raw.ownerUid : uid,
      anonymizedId: String(raw.anonymizedId || 'EMP-0000').slice(0, 40),
      fullName: String(raw.fullName || 'Colaborador').slice(0, 120),
      dniEnc: dniEnc.slice(0, 400),
      emailEnc: emailEnc.slice(0, 400),
      phoneEnc: phoneEnc.slice(0, 400),
      dniMasked: (dniMasked || maskDniLocal(plainDni || '000000')).slice(0, 40),
      emailMasked: (emailMasked || maskEmailLocal(plainEmail || 'u@empresa.local')).slice(0, 120),
      phoneMasked: (phoneMasked || maskPhoneLocal(plainPhone || '000000')).slice(0, 40),
      piiEncrypted: true,
      roleTitle: String(raw.roleTitle || 'Consultor').slice(0, 80),
      project: String(raw.project || 'Asignación General').slice(0, 100),
      clientName: String(raw.clientName || APP_CONFIG.defaultClient).slice(0, 100),
      defaultSite: String(raw.defaultSite || 'Remoto').slice(0, 120),
      contractType: String(raw.contractType || 'Planilla').slice(0, 40),
      startDate: String(raw.startDate || '').slice(0, 20),
      onboarded: Boolean(raw.onboarded),
      preferredVerification: raw.preferredVerification === 'device' ? 'device' : 'otp',
      status:
        raw.status === 'activo' || raw.status === 'inactivo' || raw.status === 'pendiente_activacion'
          ? raw.status
          : 'pendiente_activacion',
      createdAt: raw.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (typeof raw.tenantId === 'string' && raw.tenantId) cleanDoc.tenantId = raw.tenantId.slice(0, 80);
    if (birthDateEnc) cleanDoc.birthDateEnc = birthDateEnc.slice(0, 400);
    if (birthDateMasked) cleanDoc.birthDateMasked = birthDateMasked.slice(0, 40);
    if (dniHash) cleanDoc.dniHash = dniHash.slice(0, 128);
    if (emailHash) cleanDoc.emailHash = emailHash.slice(0, 128);
    if (phoneHash) cleanDoc.phoneHash = phoneHash.slice(0, 128);
    if (typeof raw.chapter === 'string' && raw.chapter) cleanDoc.chapter = raw.chapter.slice(0, 80);
    if (typeof raw.chapterLead === 'string' && raw.chapterLead) cleanDoc.chapterLead = raw.chapterLead.slice(0, 100);
    if (typeof raw.squad === 'string' && raw.squad) cleanDoc.squad = raw.squad.slice(0, 100);
    if (typeof raw.standardDailyHours === 'number' && raw.standardDailyHours >= 1 && raw.standardDailyHours <= 24) {
      cleanDoc.standardDailyHours = raw.standardDailyHours;
    }

    try {
      await setDoc(doc(db, 'employeeDirectory', d.id), cleanDoc);
      migrated += 1;
    } catch (err) {
      console.warn('No se pudo migrar documento legacy en employeeDirectory:', d.id, err);
    }
  }

  return migrated;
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

  const slice = rows.slice(0, 40);
  // Guarantee every record has AES-256-GCM encryption before touching Firestore (zero plaintext PII at rest)
  const needsEncryption = slice.some(
    (r) =>
      !r.dniEnc?.startsWith('enc:v1:') ||
      !r.emailEnc?.startsWith('enc:v1:') ||
      !r.phoneEnc?.startsWith('enc:v1:')
  );
  const freshEnc = needsEncryption
    ? await encryptPiiBatch(
        slice.map((r) => ({
          dni: r.dni,
          email: r.email,
          phone: r.phone,
          birthDate: r.birthDate,
        }))
      )
    : null;

  const batch = writeBatch(db);
  const created: EmployeeRecord[] = [];

  for (let i = 0; i < slice.length; i += 1) {
    const r = slice[i];
    const enc = freshEnc?.[i];
    const dniEnc = (r.dniEnc?.startsWith('enc:v1:') ? r.dniEnc : enc?.dniEnc || '').slice(0, 400);
    const emailEnc = (r.emailEnc?.startsWith('enc:v1:') ? r.emailEnc : enc?.emailEnc || '').slice(0, 400);
    const phoneEnc = (r.phoneEnc?.startsWith('enc:v1:') ? r.phoneEnc : enc?.phoneEnc || '').slice(0, 400);
    const birthDateEnc = (r.birthDateEnc?.startsWith('enc:v1:') ? r.birthDateEnc : enc?.birthDateEnc || '').slice(0, 400);
    if (!dniEnc.startsWith('enc:v1:') || !emailEnc.startsWith('enc:v1:') || !phoneEnc.startsWith('enc:v1:')) {
      throw new Error('No se pudo cifrar la PII con AES-256-GCM en el servidor. Operación cancelada para evitar texto plano.');
    }

    const dniHash = (r.dniHash || enc?.dniHash || '').slice(0, 128);
    const emailHash = (r.emailHash || enc?.emailHash || '').slice(0, 128);
    const phoneHash = (r.phoneHash || enc?.phoneHash || '').slice(0, 128);
    const dniMasked = (r.dniMasked || enc?.dniMasked || maskDniLocal(r.dni)).slice(0, 40);
    const emailMasked = (r.emailMasked || enc?.emailMasked || maskEmailLocal(r.email)).slice(0, 120);
    const phoneMasked = (r.phoneMasked || enc?.phoneMasked || maskPhoneLocal(r.phone)).slice(0, 40);
    const birthDateMasked = (r.birthDateMasked || enc?.birthDateMasked || maskBirthDateLocal(r.birthDate)).slice(0, 40);

    const cleanDni = r.dni.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
    // Use blind-index prefix as document ID so not even the Firestore document ID exposes plaintext DNI
    const empId = dniHash
      ? `emp_${dniHash.slice(0, 16)}`
      : `emp_${cleanDni}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
    const anon = `EMP-${(dniHash ? dniHash.slice(0, 6) : cleanDni.slice(-6) || '0000').toUpperCase()}`;

    // Strictly encrypted-only Firestore payload (ZERO plaintext dni/email/phone/birthDate)
    const firestorePayload: Record<string, unknown> = {
      ownerUid: uid,
      anonymizedId: anon,
      fullName: r.fullName.slice(0, 120),
      dniEnc,
      emailEnc,
      phoneEnc,
      dniMasked,
      emailMasked,
      phoneMasked,
      piiEncrypted: true,
      roleTitle: (r.roleTitle || 'Consultor').slice(0, 80),
      project: (r.project || 'Asignación General').slice(0, 100),
      clientName: (r.clientName || APP_CONFIG.defaultClient).slice(0, 100),
      defaultSite: (r.defaultSite || 'Remoto').slice(0, 120),
      contractType: (r.contractType || 'Planilla').slice(0, 40),
      startDate: (r.startDate || '').slice(0, 20),
      onboarded: false,
      preferredVerification: 'otp' as PreferredVerification,
      status: 'pendiente_activacion' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (tenantId || r.tenantId) firestorePayload.tenantId = (tenantId || r.tenantId || '').slice(0, 80);
    if (birthDateEnc) firestorePayload.birthDateEnc = birthDateEnc;
    if (birthDateMasked) firestorePayload.birthDateMasked = birthDateMasked;
    if (dniHash) firestorePayload.dniHash = dniHash;
    if (emailHash) firestorePayload.emailHash = emailHash;
    if (phoneHash) firestorePayload.phoneHash = phoneHash;
    if (r.chapter) firestorePayload.chapter = r.chapter.slice(0, 80);
    if (r.chapterLead) firestorePayload.chapterLead = r.chapterLead.slice(0, 100);
    if (r.squad) firestorePayload.squad = r.squad.slice(0, 100);
    if (typeof r.standardDailyHours === 'number' && r.standardDailyHours >= 1 && r.standardDailyHours <= 24) {
      firestorePayload.standardDailyHours = r.standardDailyHours;
    }

    batch.set(doc(db, 'employeeDirectory', empId), firestorePayload);
    batch.set(doc(db, 'teamMembers', `mem_${anon}`), {
      ownerUid: uid,
      anonymizedId: anon,
      displayName: r.fullName.slice(0, 100),
      roleTitle: (r.roleTitle || 'Consultor').slice(0, 80),
      project: (r.project || 'Asignación General').slice(0, 100),
      clientName: (r.clientName || APP_CONFIG.defaultClient).slice(0, 100),
      weeklyHours: 0,
      status: 'pendiente',
      currentSiteLabel: (r.defaultSite || 'Remoto').slice(0, 120),
      lastCheckInDisplay: '',
      isPrimaryDemoUser: false,
      updatedAt: serverTimestamp(),
    });

    // Return masked + encrypted record to UI state (no plaintext persisted)
    created.push({
      id: empId,
      ownerUid: uid,
      tenantId: (tenantId || r.tenantId || undefined)?.slice(0, 80),
      anonymizedId: anon,
      dni: dniMasked,
      fullName: r.fullName.slice(0, 120),
      email: emailMasked,
      phone: phoneMasked,
      birthDate: birthDateMasked,
      dniEnc,
      emailEnc,
      phoneEnc,
      ...(birthDateEnc ? { birthDateEnc } : {}),
      dniMasked,
      emailMasked,
      phoneMasked,
      birthDateMasked,
      dniHash,
      emailHash,
      phoneHash,
      piiEncrypted: true,
      roleTitle: (r.roleTitle || 'Consultor').slice(0, 80),
      project: (r.project || 'Asignación General').slice(0, 100),
      clientName: (r.clientName || APP_CONFIG.defaultClient).slice(0, 100),
      defaultSite: (r.defaultSite || 'Remoto').slice(0, 120),
      contractType: (r.contractType || 'Planilla').slice(0, 40),
      startDate: (r.startDate || '').slice(0, 20),
      chapter: r.chapter,
      chapterLead: r.chapterLead,
      squad: r.squad,
      standardDailyHours: r.standardDailyHours,
      defaultActivities: r.defaultActivities,
      onboarded: false,
      preferredVerification: 'otp' as PreferredVerification,
      status: 'pendiente_activacion' as const,
    });
  }

  batch.set(doc(db, 'auditLogs', makeSafeId('log')), {
    ownerUid: uid,
    timestampIso: new Date().toISOString(),
    anonymizedUserId: anonymizedIdFromUid(uid),
    actorRole: 'ADMIN_RRHH',
    action: 'IMPORTACION_EXCEL_PADRON',
    validationMethod: 'AES_256_GCM',
    integrityStatus: 'INTEGRO',
    detail: `Alta cifrada (cero texto plano) de ${created.length} colaboradores por RR.HH. / proveedor.`.slice(0, 290),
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
  const tenantRef = doc(db, 'tenants', safeId);

  // Preserve immutable ownerUid & createdAtIso if tenant doc already exists in Firestore
  let preservedOwnerUid = uid;
  let preservedCreatedAtIso = tenant.createdAtIso.slice(0, 40);
  try {
    const existingSnap = await getDoc(tenantRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Record<string, unknown>;
      if (typeof existingData.ownerUid === 'string' && existingData.ownerUid) {
        preservedOwnerUid = existingData.ownerUid;
      }
      if (typeof existingData.createdAtIso === 'string' && existingData.createdAtIso.length >= 10) {
        preservedCreatedAtIso = existingData.createdAtIso.slice(0, 40);
      }
    }
  } catch {
    // Continue with local metadata
  }

  // Encrypt HR email & staffAccounts email/phone so Firestore stores ZERO plaintext contact PII
  const rawStaff = Array.isArray(tenant.staffAccounts) ? tenant.staffAccounts.slice(0, 30) : [];
  const hrPlain =
    tenant.hrEmail && !tenant.hrEmail.includes('•') && tenant.hrEmail.includes('@')
      ? tenant.hrEmail.trim().toLowerCase()
      : '';
  const encryptQueue: Array<{ dni: string; email: string; phone: string; birthDate: string }> = [];
  const hrNeedsEnc = Boolean(hrPlain && !tenant.hrEmailEnc?.startsWith('enc:v1:'));
  if (hrNeedsEnc) {
    encryptQueue.push({ dni: '', email: hrPlain, phone: '', birthDate: '' });
  }
  const staffEncryptIdx = new Map<number, number>();
  rawStaff.forEach((s, idx) => {
    const plainEmail = s.email && !s.email.includes('•') && s.email.includes('@') ? s.email.trim().toLowerCase() : '';
    const plainPhone = s.phone && !s.phone.includes('•') ? s.phone.trim() : '';
    const needsEmailEnc = Boolean(plainEmail && !s.emailEnc?.startsWith('enc:v1:'));
    const needsPhoneEnc = Boolean(plainPhone && !s.phoneEnc?.startsWith('enc:v1:'));
    if (needsEmailEnc || needsPhoneEnc) {
      staffEncryptIdx.set(idx, encryptQueue.length);
      encryptQueue.push({
        dni: '',
        email: plainEmail,
        phone: plainPhone,
        birthDate: '',
      });
    }
  });

  const encBundles = encryptQueue.length > 0 ? await encryptPiiBatch(encryptQueue) : null;
  const hrBundle = hrNeedsEnc ? encBundles?.[0] : undefined;
  const hrEmailMasked = (
    tenant.hrEmailMasked ||
    hrBundle?.emailMasked ||
    (hrPlain ? maskEmailLocal(hrPlain) : tenant.hrEmail || '')
  ).slice(0, 120);
  const hrEmailEnc = (tenant.hrEmailEnc || hrBundle?.emailEnc || '').slice(0, 400);
  const hrEmailHash = (tenant.hrEmailHash || hrBundle?.emailHash || '').slice(0, 128);

  const sanitizedStaff = rawStaff.map((s, idx) => {
    const bIdx = staffEncryptIdx.get(idx);
    const b = typeof bIdx === 'number' ? encBundles?.[bIdx] : undefined;
    const plainEmail = s.email && !s.email.includes('•') && s.email.includes('@') ? s.email.trim().toLowerCase() : '';
    const plainPhone = s.phone && !s.phone.includes('•') ? s.phone.trim() : '';
    const emailMasked = (s.emailMasked || b?.emailMasked || (plainEmail ? maskEmailLocal(plainEmail) : s.email || '')).slice(0, 120);
    const emailEnc = (s.emailEnc || b?.emailEnc || '').slice(0, 400);
    const emailHash = (s.emailHash || b?.emailHash || '').slice(0, 128);
    const phoneMasked = (s.phoneMasked || b?.phoneMasked || (plainPhone ? maskPhoneLocal(plainPhone) : '')).slice(0, 40);
    const phoneEnc = (s.phoneEnc || b?.phoneEnc || '').slice(0, 400);
    const phoneHash = (s.phoneHash || b?.phoneHash || '').slice(0, 128);
    const safeCreatedBy =
      s.createdBy && s.createdBy.includes('@') && !s.createdBy.includes('•')
        ? maskEmailLocal(s.createdBy)
        : String(s.createdBy || 'admin');

    return {
      id: String(s.id || '').slice(0, 80),
      role: s.role === 'lider' ? 'lider' : 'rrhh',
      fullName: String(s.fullName || '').slice(0, 120),
      emailMasked,
      ...(emailEnc ? { emailEnc } : {}),
      ...(emailHash ? { emailHash } : {}),
      ...(phoneMasked ? { phoneMasked } : {}),
      ...(phoneEnc ? { phoneEnc } : {}),
      ...(phoneHash ? { phoneHash } : {}),
      status: s.status === 'inactivo' ? 'inactivo' : 'activo',
      createdBy: safeCreatedBy.slice(0, 120),
      createdAtIso: String(s.createdAtIso || new Date().toISOString()).slice(0, 40),
    };
  });

  try {
    await setDoc(tenantRef, {
      ownerUid: preservedOwnerUid,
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
      hrEmail: hrEmailMasked,
      ...(hrEmailMasked ? { hrEmailMasked } : {}),
      ...(hrEmailEnc ? { hrEmailEnc } : {}),
      ...(hrEmailHash ? { hrEmailHash } : {}),
      ...(sanitizedStaff.length > 0 ? { staffAccounts: sanitizedStaff } : {}),
      ...(typeof tenant.hrOnboarded === 'boolean' ? { hrOnboarded: tenant.hrOnboarded } : {}),
      ...(tenant.contract
        ? {
            contract: {
              contractCode: String(tenant.contract.contractCode || '').slice(0, 60),
              version: String(tenant.contract.version || 'v1.0-PE-2026').slice(0, 40),
              status: tenant.contract.status === 'firmado' ? 'firmado' : 'pendiente_firma',
              issuedAtIso: String(tenant.contract.issuedAtIso || new Date().toISOString()).slice(0, 40),
              providerSnapshot: normalizeLegalProvider(tenant.contract.providerSnapshot),
              ...(tenant.contract.signedAtIso ? { signedAtIso: String(tenant.contract.signedAtIso).slice(0, 40) } : {}),
              ...(tenant.contract.signerName ? { signerName: String(tenant.contract.signerName).slice(0, 120) } : {}),
              ...(tenant.contract.signerRole ? { signerRole: String(tenant.contract.signerRole).slice(0, 80) } : {}),
              ...(tenant.contract.signerDniMasked ? { signerDniMasked: String(tenant.contract.signerDniMasked).slice(0, 40) } : {}),
              ...(tenant.contract.signerEmailMasked ? { signerEmailMasked: String(tenant.contract.signerEmailMasked).slice(0, 120) } : {}),
              ...(tenant.contract.authMethod ? { authMethod: String(tenant.contract.authMethod).slice(0, 40) } : {}),
              ...(tenant.contract.documentHash ? { documentHash: String(tenant.contract.documentHash).slice(0, 128) } : {}),
              ...(typeof tenant.contract.acceptedNda === 'boolean' ? { acceptedNda: tenant.contract.acceptedNda } : {}),
              ...(typeof tenant.contract.acceptedDataProtection === 'boolean'
                ? { acceptedDataProtection: tenant.contract.acceptedDataProtection }
                : {}),
              ...(typeof tenant.contract.acceptedServiceTerms === 'boolean'
                ? { acceptedServiceTerms: tenant.contract.acceptedServiceTerms }
                : {}),
            },
          }
        : {}),
      createdAtIso: preservedCreatedAtIso,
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
      const items = snap.docs.map((d) => {
        const raw = d.data() as Partial<ConsultoraTenant>;
        const normalizedStaff = Array.isArray(raw.staffAccounts)
          ? raw.staffAccounts.map((s) => ({
              ...s,
              email: s.email || s.emailMasked || '',
              phone: s.phone || s.phoneMasked || undefined,
            }))
          : undefined;
        return {
          ...raw,
          id: d.id,
          ...(normalizedStaff ? { staffAccounts: normalizedStaff } : {}),
        };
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

export function extractMembershipsFromEntry(entry: AccessIndexEntry | null | undefined): AccessMembership[] {
  if (!entry) return [];
  if (Array.isArray(entry.memberships) && entry.memberships.length > 0) {
    return entry.memberships.slice(0, 10);
  }
  const { ownerUid: _o, memberships: _m, updatedAt: _u, ...single } = entry;
  return [single];
}

function sanitizeAccessMembership(m: AccessMembership): AccessMembership | null {
  const cleanTenantId = String(m.tenantId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  const cleanSlug = String(m.tenantSlug || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);
  const cleanAnon = String(m.anonymizedId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
  const cleanTenantName = String(m.tenantName || '').trim().slice(0, 120);
  const cleanDisplayName = String(m.displayName || '').trim().slice(0, 120);
  if (!cleanTenantId || cleanSlug.length < 2 || cleanAnon.length < 3 || cleanDisplayName.length < 2 || cleanTenantName.length < 2) {
    return null;
  }
  const out: AccessMembership = {
    tenantId: cleanTenantId,
    tenantSlug: cleanSlug,
    tenantName: cleanTenantName,
    role: m.role,
    status: m.status,
    displayName: cleanDisplayName,
    anonymizedId: cleanAnon,
    emailMasked: String(m.emailMasked || 'tu correo corporativo').slice(0, 120),
  };
  if (m.employeeId) out.employeeId = String(m.employeeId).slice(0, 80);
  if (m.emailEnc) out.emailEnc = String(m.emailEnc).slice(0, 400);
  if (m.roleTitle) out.roleTitle = String(m.roleTitle).slice(0, 80);
  if (m.project) out.project = String(m.project).slice(0, 100);
  if (m.clientName) out.clientName = String(m.clientName).slice(0, 100);
  if (m.defaultSite) out.defaultSite = String(m.defaultSite).slice(0, 120);
  if (m.chapter) out.chapter = String(m.chapter).slice(0, 80);
  if (m.chapterLead) out.chapterLead = String(m.chapterLead).slice(0, 100);
  if (m.squad) out.squad = String(m.squad).slice(0, 100);
  if (typeof m.standardDailyHours === 'number' && m.standardDailyHours >= 1 && m.standardDailyHours <= 24) {
    out.standardDailyHours = m.standardDailyHours;
  }
  if (typeof m.onboarded === 'boolean') out.onboarded = m.onboarded;
  return out;
}

export async function syncCrossDeviceDirectory(params: {
  accessEntries?: SyncAccessIndexInput[];
  tenants?: SyncTenantDirectoryInput[];
  writeToFirestore?: boolean;
}): Promise<{ serverSynced: boolean; firestoreWritten: number; firestoreErrors: number }> {
  const accessEntries = params.accessEntries || [];
  const tenants = params.tenants || [];
  if (accessEntries.length === 0 && tenants.length === 0) {
    return { serverSynced: false, firestoreWritten: 0, firestoreErrors: 0 };
  }

  let serverSynced = false;
  let syncedHashes: Array<{ hash: string; entry: AccessIndexEntry }> = [];
  let syncedTenants: TenantDirectoryEntry[] = [];

  try {
    const res = await fetch('/api/auth/directory/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessEntries, tenants }),
    });
    if (res.ok) {
      serverSynced = true;
      const data = (await res.json()) as {
        syncedHashes?: Array<{ hash: string; entry: AccessIndexEntry }>;
        syncedTenants?: TenantDirectoryEntry[];
      };
      if (Array.isArray(data.syncedHashes)) syncedHashes = data.syncedHashes;
      if (Array.isArray(data.syncedTenants)) syncedTenants = data.syncedTenants;
    }
  } catch (err) {
    console.warn('Error sincronizando directorio en servidor:', err);
  }

  const uid = auth.currentUser?.uid;
  if (!params.writeToFirestore || !uid) {
    return { serverSynced, firestoreWritten: 0, firestoreErrors: 0 };
  }

  // Deduplicate by doc ID before writing and preserve memberships from other consultoras
  const incomingByHash = new Map<string, AccessMembership[]>();
  for (const item of syncedHashes) {
    if (!/^[a-f0-9]{32}$/.test(item.hash)) continue;
    const rawMemberships = extractMembershipsFromEntry(item.entry);
    const cleanedList = rawMemberships
      .map(sanitizeAccessMembership)
      .filter((m): m is AccessMembership => Boolean(m));
    if (cleanedList.length === 0) continue;

    const existingForHash = incomingByHash.get(item.hash) || [];
    const byTenant = new Map<string, AccessMembership>();
    for (const m of existingForHash) byTenant.set(m.tenantId, m);
    for (const m of cleanedList) byTenant.set(m.tenantId, m);
    incomingByHash.set(item.hash, Array.from(byTenant.values()).slice(0, 10));
  }

  const tenantBySlug = new Map<string, Record<string, unknown>>();
  for (const t of syncedTenants) {
    const cleanSlug = String(t.slug || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);
    const cleanTenantId = String(t.tenantId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
    if (cleanSlug.length < 2 || !cleanTenantId || t.name.length < 2) continue;
    tenantBySlug.set(cleanSlug, {
      ownerUid: uid,
      tenantId: cleanTenantId,
      slug: cleanSlug,
      name: t.name.slice(0, 120),
      headquarters: (t.headquarters || 'Oficina Principal').slice(0, 120),
      status: t.status,
      domains: (t.domains || []).slice(0, 10).map((d) => String(d).slice(0, 80)),
      updatedAt: serverTimestamp(),
    });
  }

  // Write each entry independently, merging with existing cloud memberships so N consultoras never overwrite each other
  const tasks: Array<Promise<void>> = [];
  for (const [hash, incomingMemberships] of incomingByHash.entries()) {
    tasks.push(
      (async () => {
        const docRef = doc(db, 'accessIndex', hash);
        let mergedList = incomingMemberships;
        try {
          const prevSnap = await getDoc(docRef);
          if (prevSnap.exists()) {
            const prevMemberships = extractMembershipsFromEntry(prevSnap.data() as AccessIndexEntry)
              .map(sanitizeAccessMembership)
              .filter((m): m is AccessMembership => Boolean(m));
            const byTenant = new Map<string, AccessMembership>();
            for (const m of prevMemberships) byTenant.set(m.tenantId, m);
            for (const m of incomingMemberships) byTenant.set(m.tenantId, m);
            mergedList = Array.from(byTenant.values()).slice(0, 10);
          }
        } catch {
          // Proceed with incoming memberships if existing doc read fails
        }
        const primary = mergedList.find((m) => m.status !== 'inactivo') || mergedList[0];
        if (!primary) return;
        const payload: Record<string, unknown> = {
          ownerUid: uid,
          ...primary,
          memberships: mergedList,
          updatedAt: serverTimestamp(),
        };
        await setDoc(docRef, payload);
      })()
    );
  }
  for (const [slug, payload] of tenantBySlug.entries()) {
    tasks.push(setDoc(doc(db, 'tenantDirectory', slug), payload));
  }

  if (tasks.length === 0) {
    return { serverSynced, firestoreWritten: 0, firestoreErrors: 0 };
  }

  const results = await Promise.allSettled(tasks);
  let firestoreWritten = 0;
  let firestoreErrors = 0;
  for (const r of results) {
    if (r.status === 'fulfilled') {
      firestoreWritten += 1;
    } else {
      firestoreErrors += 1;
      console.warn('Firestore cross-device sync write failed:', r.reason);
    }
  }
  return { serverSynced, firestoreWritten, firestoreErrors };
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
  const paymentRef = doc(db, 'tenantPayments', safeId);

  let preservedOwnerUid = uid;
  let preservedCreatedAtIso = payment.createdAtIso.slice(0, 40);
  try {
    const existingSnap = await getDoc(paymentRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Record<string, unknown>;
      if (typeof existingData.ownerUid === 'string' && existingData.ownerUid) {
        preservedOwnerUid = existingData.ownerUid;
      }
      if (typeof existingData.createdAtIso === 'string' && existingData.createdAtIso.length >= 10) {
        preservedCreatedAtIso = existingData.createdAtIso.slice(0, 40);
      }
    }
  } catch {
    // Continue with current metadata
  }

  try {
    await setDoc(paymentRef, {
      ownerUid: preservedOwnerUid,
      tenantId: payment.tenantId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80),
      tenantName: payment.tenantName.slice(0, 120),
      plan: payment.plan,
      billingCycle: payment.billingCycle,
      periodLabel: payment.periodLabel.slice(0, 80),
      ...(payment.periodStartIso ? { periodStartIso: payment.periodStartIso.slice(0, 20) } : {}),
      ...(payment.periodEndIso ? { periodEndIso: payment.periodEndIso.slice(0, 20) } : {}),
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
      ...(payment.reviewedBy ? { reviewedBy: payment.reviewedBy.slice(0, 120) } : {}),
      ...(payment.reviewedAtIso ? { reviewedAtIso: payment.reviewedAtIso.slice(0, 40) } : {}),
      ...(payment.reviewOutcome ? { reviewOutcome: payment.reviewOutcome } : {}),
      ...(payment.reviewNote ? { reviewNote: payment.reviewNote.slice(0, 300) } : {}),
      ...(payment.reviewAuthMethod ? { reviewAuthMethod: payment.reviewAuthMethod.slice(0, 40) } : {}),
      ...(payment.verifiedBy ? { verifiedBy: payment.verifiedBy.slice(0, 100) } : {}),
      ...(payment.verifiedAtIso ? { verifiedAtIso: payment.verifiedAtIso.slice(0, 40) } : {}),
      ...(payment.finalAuthMethod ? { finalAuthMethod: payment.finalAuthMethod.slice(0, 40) } : {}),
      createdAtIso: preservedCreatedAtIso,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tenantPayments/${safeId}`);
  }
}

export function subscribeTenantPayments(
  isAdminUser: boolean,
  onData: (payments: TenantPayment[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  if (!isAdminUser) return () => {};
  const q = query(collection(db, 'tenantPayments'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        ...(d.data() as Omit<TenantPayment, 'id'>),
        id: d.id,
      }));
      items.sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'tenantPayments');
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export async function savePlatformConfigToFirestore(config: PlatformConfigDoc): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  try {
    await setDoc(doc(db, 'platformConfig', 'global'), {
      ownerUid: uid,
      exchangeRate: Math.max(1, Math.min(20, Number(config.exchangeRate || 3.5))),
      igvRatePercent: Math.max(0, Math.min(40, Number(config.igvRatePercent ?? 18))),
      defaultTrialDays: Math.max(1, Math.min(365, Math.round(config.defaultTrialDays || 30))),
      defaultSiteOptions: (config.defaultSiteOptions && config.defaultSiteOptions.length > 0
        ? config.defaultSiteOptions
        : ['Remoto', 'Oficina Principal']
      )
        .slice(0, 12)
        .map((s) => String(s).trim().slice(0, 80))
        .filter(Boolean),
      planOverrides: config.planOverrides || {},
      legalProvider: normalizeLegalProvider(config.legalProvider),
      ...(config.updatedBy ? { updatedBy: config.updatedBy.slice(0, 120) } : {}),
      updatedAtIso: (config.updatedAtIso || new Date().toISOString()).slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'platformConfig/global');
  }
}

export function subscribePlatformConfig(
  isAdminUser: boolean,
  onData: (config: PlatformConfigDoc | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  if (!isAdminUser) return () => {};
  return onSnapshot(
    doc(db, 'platformConfig', 'global'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as PlatformConfigDoc);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, 'platformConfig/global');
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export async function appendPlatformAuditLog(
  event: Omit<PlatformAuditEvent, 'id' | 'ownerUid' | 'createdAt'> & { id?: string }
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const safeId = (event.id || makeSafeId('plog')).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  try {
    await setDoc(doc(db, 'platformAuditLogs', safeId), {
      ownerUid: uid,
      timestampIso: (event.timestampIso || new Date().toISOString()).slice(0, 40),
      actorEmail: (event.actorEmail || 'admin').slice(0, 120),
      category: event.category,
      targetId: (event.targetId || 'global').slice(0, 120),
      targetLabel: (event.targetLabel || 'Plataforma').slice(0, 140),
      action: (event.action || 'CAMBIO').slice(0, 80),
      reason: (event.reason || '').slice(0, 300),
      changes: (event.changes || []).slice(0, 20).map((c) => ({
        field: String(c.field || '').slice(0, 80),
        before: String(c.before ?? '').slice(0, 160),
        after: String(c.after ?? '').slice(0, 160),
      })),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `platformAuditLogs/${safeId}`);
  }
}

export function subscribePlatformAuditLogs(
  isAdminUser: boolean,
  onData: (logs: PlatformAuditEvent[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  if (!isAdminUser) return () => {};
  const q = query(collection(db, 'platformAuditLogs'), orderBy('createdAt', 'desc'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        ...(d.data() as Omit<PlatformAuditEvent, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'platformAuditLogs');
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export async function savePlatformSupportToFirestore(staff: PlatformSupportAccount): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const safeId = staff.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  const staffRef = doc(db, 'platformStaff', safeId);

  let preservedOwnerUid = uid;
  let preservedCreatedAtIso = (staff.createdAtIso || new Date().toISOString()).slice(0, 40);
  try {
    const existingSnap = await getDoc(staffRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Record<string, unknown>;
      if (typeof existingData.ownerUid === 'string' && existingData.ownerUid) {
        preservedOwnerUid = existingData.ownerUid;
      }
      if (typeof existingData.createdAtIso === 'string' && existingData.createdAtIso.length >= 10) {
        preservedCreatedAtIso = existingData.createdAtIso.slice(0, 40);
      }
    }
  } catch {
    // Continue
  }

  const plainEmail = staff.email && !staff.email.includes('•') && staff.email.includes('@')
    ? staff.email.trim().toLowerCase()
    : '';
  const plainPhone = staff.phone && !staff.phone.includes('•') ? staff.phone.trim() : '';
  let emailEnc = (staff.emailEnc || '').slice(0, 400);
  let emailHash = (staff.emailHash || '').slice(0, 128);
  let emailMasked = (staff.emailMasked || (plainEmail ? maskEmailLocal(plainEmail) : staff.email || '')).slice(0, 120);
  let phoneEnc = (staff.phoneEnc || '').slice(0, 400);
  let phoneHash = (staff.phoneHash || '').slice(0, 128);
  let phoneMasked = (staff.phoneMasked || (plainPhone ? maskPhoneLocal(plainPhone) : '')).slice(0, 40);

  if ((plainEmail && !emailEnc.startsWith('enc:v1:')) || (plainPhone && !phoneEnc.startsWith('enc:v1:'))) {
    const enc = (await encryptPiiBatch([{ dni: '', email: plainEmail, phone: plainPhone, birthDate: '' }]))?.[0];
    if (enc) {
      if (enc.emailEnc && !emailEnc) emailEnc = enc.emailEnc.slice(0, 400);
      if (enc.emailHash && !emailHash) emailHash = enc.emailHash.slice(0, 128);
      if (enc.emailMasked) emailMasked = enc.emailMasked.slice(0, 120);
      if (enc.phoneEnc && !phoneEnc) phoneEnc = enc.phoneEnc.slice(0, 400);
      if (enc.phoneHash && !phoneHash) phoneHash = enc.phoneHash.slice(0, 128);
      if (enc.phoneMasked) phoneMasked = enc.phoneMasked.slice(0, 40);
    }
  }

  const safeCreatedBy =
    staff.createdBy && staff.createdBy.includes('@') && !staff.createdBy.includes('•')
      ? maskEmailLocal(staff.createdBy)
      : String(staff.createdBy || 'admin');

  try {
    await setDoc(staffRef, {
      ownerUid: preservedOwnerUid,
      fullName: staff.fullName.trim().slice(0, 120),
      emailMasked: emailMasked.length >= 5 ? emailMasked : 'sop***@kaypi.pe',
      ...(emailEnc ? { emailEnc } : {}),
      ...(emailHash ? { emailHash } : {}),
      ...(phoneMasked ? { phoneMasked } : {}),
      ...(phoneEnc ? { phoneEnc } : {}),
      ...(phoneHash ? { phoneHash } : {}),
      roleLabel: (staff.roleLabel || 'Soporte de Pagos').trim().slice(0, 80),
      status: staff.status === 'suspendido' ? 'suspendido' : 'activo',
      createdBy: safeCreatedBy.slice(0, 120),
      createdAtIso: preservedCreatedAtIso,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `platformStaff/${safeId}`);
  }
}

export function subscribePlatformSupport(
  isAdminUser: boolean,
  onData: (staff: PlatformSupportAccount[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  if (!isAdminUser) return () => {};
  const q = query(collection(db, 'platformStaff'), limit(40));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => {
        const raw = d.data() as Partial<PlatformSupportAccount>;
        return {
          ...raw,
          id: d.id,
          fullName: raw.fullName || 'Operador Soporte',
          email: raw.email || raw.emailMasked || '',
          emailMasked: raw.emailMasked || raw.email || '',
          roleLabel: raw.roleLabel || 'Soporte de Pagos',
          status: raw.status === 'suspendido' ? 'suspendido' : 'activo',
          createdBy: raw.createdBy || 'admin',
          createdAtIso: raw.createdAtIso || new Date().toISOString(),
        } as PlatformSupportAccount;
      });
      items.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'platformStaff');
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export async function saveIsoControlToFirestore(control: IsoControlRecord): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const safeId = control.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  const controlRef = doc(db, 'isoControls', safeId);

  let preservedOwnerUid = uid;
  try {
    const existingSnap = await getDoc(controlRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Record<string, unknown>;
      if (typeof existingData.ownerUid === 'string' && existingData.ownerUid) {
        preservedOwnerUid = existingData.ownerUid;
      }
    }
  } catch {
    // Continue with current admin uid
  }

  const safeUpdatedBy =
    control.updatedBy && control.updatedBy.includes('@') && !control.updatedBy.includes('•')
      ? maskEmailLocal(control.updatedBy)
      : String(control.updatedBy || 'admin');

  try {
    await setDoc(controlRef, {
      ownerUid: preservedOwnerUid,
      standard: control.standard,
      code: control.code.trim().slice(0, 30),
      domain: control.domain.trim().slice(0, 80),
      title: control.title.trim().slice(0, 180),
      status: control.status,
      evidenceNote: (control.evidenceNote || '').trim().slice(0, 400),
      ardIds: (control.ardIds || []).slice(0, 15).map((a) => String(a).trim().slice(0, 20)).filter(Boolean),
      updatedBy: safeUpdatedBy.slice(0, 120),
      updatedAtIso: (control.updatedAtIso || new Date().toISOString()).slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `isoControls/${safeId}`);
  }
}

export function subscribeIsoControls(
  isAdminUser: boolean,
  onData: (controls: IsoControlRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  if (!isAdminUser) return () => {};
  const q = query(collection(db, 'isoControls'), limit(80));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        ...(d.data() as Omit<IsoControlRecord, 'id'>),
        id: d.id,
      }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'isoControls');
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export async function saveReleaseTicketToFirestore(ticket: ReleaseTicketRecord): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const safeId = ticket.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  const ticketRef = doc(db, 'releaseTickets', safeId);

  let preservedOwnerUid = uid;
  let preservedCreatedAtIso = (ticket.createdAtIso || new Date().toISOString()).slice(0, 40);
  try {
    const existingSnap = await getDoc(ticketRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Record<string, unknown>;
      if (typeof existingData.ownerUid === 'string' && existingData.ownerUid) {
        preservedOwnerUid = existingData.ownerUid;
      }
      if (typeof existingData.createdAtIso === 'string' && existingData.createdAtIso.length >= 10) {
        preservedCreatedAtIso = existingData.createdAtIso.slice(0, 40);
      }
    }
  } catch {
    // Continue with current values
  }

  const safeCreatedBy =
    ticket.createdBy && ticket.createdBy.includes('@') && !ticket.createdBy.includes('•')
      ? maskEmailLocal(ticket.createdBy)
      : String(ticket.createdBy || 'admin');

  const payload: Record<string, unknown> = {
    ownerUid: preservedOwnerUid,
    releaseVersion: ticket.releaseVersion.trim().slice(0, 30),
    title: ticket.title.trim().slice(0, 160),
    targetEnv: ticket.targetEnv === 'qa' ? 'qa' : 'production',
    status: ticket.status,
    ardIds: (ticket.ardIds || []).slice(0, 20).map((a) => String(a).trim().slice(0, 20)).filter(Boolean),
    impactedProviders: (ticket.impactedProviders || [])
      .slice(0, 12)
      .map((p) => String(p).trim().slice(0, 60))
      .filter(Boolean),
    firebaseRulesChanged: Boolean(ticket.firebaseRulesChanged),
    envVarsChanged: Boolean(ticket.envVarsChanged),
    summary: (ticket.summary || '').trim().slice(0, 600),
    rollbackPlan: (ticket.rollbackPlan || '').trim().slice(0, 300),
    createdBy: safeCreatedBy.slice(0, 120),
    createdAtIso: preservedCreatedAtIso,
    updatedAtIso: (ticket.updatedAtIso || new Date().toISOString()).slice(0, 40),
    updatedAt: serverTimestamp(),
  };

  if (ticket.githubIssueUrl && ticket.githubIssueUrl.trim()) {
    payload.githubIssueUrl = ticket.githubIssueUrl.trim().slice(0, 240);
  }

  try {
    await setDoc(ticketRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `releaseTickets/${safeId}`);
  }
}

export function subscribeReleaseTickets(
  isAdminUser: boolean,
  onData: (tickets: ReleaseTicketRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  if (!isAdminUser) return () => {};
  const q = query(collection(db, 'releaseTickets'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        ...(d.data() as Omit<ReleaseTicketRecord, 'id'>),
        id: d.id,
      }));
      items.sort((a, b) => (b.updatedAtIso || b.createdAtIso || '').localeCompare(a.updatedAtIso || a.createdAtIso || ''));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'releaseTickets');
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export async function saveArdItemToFirestore(item: ArdRecord): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const safeId = item.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  const ardRef = doc(db, 'ardItems', safeId);

  let preservedOwnerUid = uid;
  let preservedCode = item.code.trim().toUpperCase().slice(0, 16);
  try {
    const existingSnap = await getDoc(ardRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Record<string, unknown>;
      if (typeof existingData.ownerUid === 'string' && existingData.ownerUid) {
        preservedOwnerUid = existingData.ownerUid;
      }
      if (typeof existingData.code === 'string' && /^ARD-[0-9]{3,4}$/.test(existingData.code)) {
        preservedCode = existingData.code;
      }
    }
  } catch {
    // Continue with current values
  }

  const safeUpdatedBy =
    item.updatedBy && item.updatedBy.includes('@') && !item.updatedBy.includes('•')
      ? maskEmailLocal(item.updatedBy)
      : String(item.updatedBy || 'Director de Plataforma');

  const validIsos = (item.isoStandards || [])
    .filter((s) => s === 'ISO_27001' || s === 'ISO_27701' || s === 'ISO_9001' || s === 'ISO_25010')
    .slice(0, 4);

  try {
    await setDoc(ardRef, {
      ownerUid: preservedOwnerUid,
      code: /^ARD-[0-9]{3,4}$/.test(preservedCode) ? preservedCode : 'ARD-015',
      status: item.status === 'archivado' ? 'archivado' : 'activo',
      audience:
        item.audience === 'rrhh' || item.audience === 'operaciones' || item.audience === 'arquitectura'
          ? item.audience
          : 'operaciones',
      togafPhase: (item.togafPhase || 'Fase B: Negocio').trim().slice(0, 60),
      isoStandards: validIsos.length > 0 ? validIsos : ['ISO_9001'],
      providers: (item.providers || [])
        .slice(0, 8)
        .map((p) => String(p).trim().slice(0, 60))
        .filter(Boolean),
      title: item.title.trim().slice(0, 160),
      scenario: item.scenario.trim().slice(0, 500),
      solution: item.solution.trim().slice(0, 600),
      hrBenefit: item.hrBenefit.trim().slice(0, 400),
      technicalBacking: item.technicalBacking.trim().slice(0, 500),
      updatedBy: safeUpdatedBy.slice(0, 120),
      updatedAtIso: (item.updatedAtIso || new Date().toISOString()).slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `ardItems/${safeId}`);
  }
}

export function subscribeArdItems(
  isAdminUser: boolean,
  onData: (items: ArdRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  if (!isAdminUser) return () => {};
  const q = query(collection(db, 'ardItems'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        ...(d.data() as Omit<ArdRecord, 'id'>),
        id: d.id,
        isCustom: true,
      }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'ardItems');
      } catch (e) {
        onError(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}


