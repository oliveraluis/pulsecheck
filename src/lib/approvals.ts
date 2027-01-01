import type { RequesterGovernanceRole, TeamMember } from '../types';

export interface ApprovableRequestLike {
  status: string;
  anonymizedId: string;
  ownerUid?: string;
  requesterRole?: RequesterGovernanceRole;
}

export interface ApproverContext {
  uid?: string | null;
  anonymizedId: string;
  displayName: string;
  isMasterAdmin: boolean;
  isAdmin: boolean;
  isLeader: boolean;
}

export interface ApprovalPermission {
  allowed: boolean;
  reason?: string;
}

export function inferRequesterRole(
  request: ApprovableRequestLike,
  members: TeamMember[]
): RequesterGovernanceRole {
  if (request.requesterRole) return request.requesterRole;
  const anon = request.anonymizedId.toUpperCase();
  if (anon.startsWith('GER-') || anon.startsWith('MAST-')) return 'master_admin';
  if (anon.startsWith('RRHH-')) return 'rrhh';
  if (anon.startsWith('LID-')) return 'lider';

  const member = members.find((m) => m.anonymizedId === request.anonymizedId);
  if (member) {
    const title = member.roleTitle.toLowerCase();
    if (title.includes('gerente') || title.includes('maestro')) return 'master_admin';
    if (title.includes('rr.hh') || title.includes('recursos humanos') || title.includes('admin')) {
      return 'rrhh';
    }
    if (title.includes('líder') || title.includes('lider') || title.includes('tech lead') || title.includes('pm')) {
      return 'lider';
    }
  }
  return 'colaborador';
}

export function requesterRoleLabel(role: RequesterGovernanceRole): string {
  switch (role) {
    case 'master_admin':
      return 'Admin Maestro';
    case 'rrhh':
      return 'RR.HH.';
    case 'lider':
      return 'Líder Técnico';
    default:
      return 'Colaborador';
  }
}

export function approverAuditRoleLabel(approver: ApproverContext): string {
  if (approver.isMasterAdmin) return 'ADMIN_MAESTRO';
  if (approver.isAdmin) return 'ADMIN_RRHH';
  if (approver.isLeader) return 'LIDER_PM';
  return 'COLABORADOR';
}

export function canApproveAdjustment(
  request: ApprovableRequestLike,
  approver: ApproverContext,
  members: TeamMember[]
): ApprovalPermission {
  if (request.status !== 'pendiente') {
    return { allowed: false };
  }

  const requesterRole = inferRequesterRole(request, members);
  const isSelfByAnon =
    Boolean(approver.anonymizedId) && request.anonymizedId === approver.anonymizedId;
  const reqOwnerUid = request.ownerUid || '';
  const isSelfByUid =
    Boolean(approver.uid) &&
    Boolean(reqOwnerUid) &&
    reqOwnerUid === approver.uid &&
    !reqOwnerUid.startsWith('hr_seed');

  // Strict Segregation of Duties: nobody can approve their own request
  if (isSelfByAnon || isSelfByUid) {
    if (requesterRole === 'rrhh') {
      return {
        allowed: false,
        reason: 'No puedes auto-aprobar tu solicitud. Debe aprobarla el Admin Maestro (Gerente de Servicio).',
      };
    }
    if (requesterRole === 'lider') {
      return {
        allowed: false,
        reason: 'No puedes auto-aprobar tu solicitud. Debe aprobarla otro Líder Técnico o el Gerente de Servicio.',
      };
    }
    if (requesterRole === 'master_admin') {
      return {
        allowed: false,
        reason: 'No puedes auto-aprobar tu solicitud. Requiere revisión de otro Admin Maestro.',
      };
    }
    return {
      allowed: false,
      reason: 'No puedes aprobar tu propia solicitud.',
    };
  }

  // Must hold at least an approver role
  if (!approver.isMasterAdmin && !approver.isAdmin && !approver.isLeader) {
    return {
      allowed: false,
      reason: 'No tienes permisos de aprobación.',
    };
  }

  // Escalation hierarchy
  if (requesterRole === 'master_admin' && !approver.isMasterAdmin) {
    return {
      allowed: false,
      reason: 'Solo otro Admin Maestro puede aprobar esta solicitud.',
    };
  }

  if (requesterRole === 'rrhh' && !approver.isMasterAdmin) {
    return {
      allowed: false,
      reason: 'Las solicitudes de RR.HH. solo las aprueba el Admin Maestro (Gerente de Servicio).',
    };
  }

  // Collaborator and Líder Técnico (from a different user) can be approved by peer Leader, RR.HH., or Master Admin
  return { allowed: true };
}
