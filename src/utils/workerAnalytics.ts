import type {
  AllowedUserDoc,
  ApprovalRequestDoc,
  AuditTrailDoc,
  WorkerAnalyticsRow,
  WorkerPoolAnalyticsRow,
  WorkerPoolDoc,
} from '../types/inventory';

export function computeWorkerAnalytics(params: {
  users: AllowedUserDoc[];
  pools: WorkerPoolDoc[];
  auditTrail: AuditTrailDoc[];
  approvalRequests: ApprovalRequestDoc[];
}): {
  workerRows: WorkerAnalyticsRow[];
  poolRows: WorkerPoolAnalyticsRow[];
} {
  const { users, pools, auditTrail, approvalRequests } = params;

  const workerRows: WorkerAnalyticsRow[] = users.map((u) => {
    const empId = u.employeeId.trim();
    const assignedPools = pools.filter((p) => p.memberEmployeeIds.includes(empId));

    const userAudits = auditTrail.filter(
      (a) => a.actorEmployeeId === empId || a.actorEmail.toLowerCase() === u.email.toLowerCase()
    );

    const createsCount = userAudits.filter((a) => a.actionType === 'Create').length;
    const modificationsCount = userAudits.filter(
      (a) => a.actionType === 'Rectification' || a.actionType === 'HeaderUpdate'
    ).length;
    const qcReleasesCount = userAudits.filter((a) => a.actionType === 'QcRelease').length;
    const deletionsCount = userAudits.filter((a) => a.actionType === 'Delete').length;
    const roleLoginsCount = userAudits.filter((a) => a.actionType === 'RoleLogin').length;

    const userRequests = approvalRequests.filter(
      (r) => r.requestedByEmployeeId === empId
    );
    const requestsSubmitted = userRequests.length;
    const requestsApproved = userRequests.filter((r) => r.status === 'Approved').length;
    const requestsRejected = userRequests.filter((r) => r.status === 'Rejected').length;
    const requestsPending = userRequests.filter((r) => r.status === 'Pending').length;
    const reviewedCount = requestsApproved + requestsRejected;
    const approvalRatePct =
      reviewedCount > 0 ? Math.round((requestsApproved / reviewedCount) * 100) : 100;

    const adminReviewsCompleted = approvalRequests.filter(
      (r) => r.reviewedByEmployeeId === empId && (r.status === 'Approved' || r.status === 'Rejected')
    ).length;

    const modulesTouched = Array.from(new Set(userAudits.map((a) => a.module)));
    const lastActiveText =
      userAudits[0]?.createdAtText ||
      userRequests[0]?.createdAtText ||
      'No activity yet';

    const targetPerDay =
      assignedPools.length > 0
        ? assignedPools.reduce((sum, p) => sum + Math.max(1, p.dailyTaskTarget), 0)
        : u.role === 'Viewer'
          ? 5
          : 15;

    const totalActions = userAudits.length;
    const targetAttainmentPct =
      targetPerDay > 0 ? Math.min(200, Math.round((totalActions / targetPerDay) * 100)) : 0;

    return {
      employeeId: u.employeeId,
      displayName: u.displayName,
      email: u.email,
      role: u.role,
      status: u.status,
      organizationId: u.organizationId || u.allowedOrganizations?.[0] || 'ALL',
      allowedLocations: u.allowedLocations,
      allowedAreas: u.allowedAreas,
      poolCodes: assignedPools.map((p) => p.poolCode),
      poolNames: assignedPools.map((p) => p.name),
      totalActions,
      createsCount,
      modificationsCount,
      qcReleasesCount,
      deletionsCount,
      roleLoginsCount,
      requestsSubmitted,
      requestsApproved,
      requestsRejected,
      requestsPending,
      approvalRatePct,
      adminReviewsCompleted,
      targetPerDay,
      targetAttainmentPct,
      modulesTouched,
      lastActiveText,
    };
  });

  workerRows.sort((a, b) => b.totalActions - a.totalActions || a.employeeId.localeCompare(b.employeeId));

  const workerById = new Map(workerRows.map((w) => [w.employeeId, w]));

  const poolRows: WorkerPoolAnalyticsRow[] = pools.map((p) => {
    const members = p.memberEmployeeIds
      .map((id) => workerById.get(id))
      .filter((w): w is WorkerAnalyticsRow => Boolean(w));

    const totalActions = members.reduce((s, m) => s + m.totalActions, 0);
    const modificationsCount = members.reduce((s, m) => s + m.modificationsCount, 0);
    const qcReleasesCount = members.reduce((s, m) => s + m.qcReleasesCount, 0);
    const requestsSubmitted = members.reduce((s, m) => s + m.requestsSubmitted, 0);
    const requestsApproved = members.reduce((s, m) => s + m.requestsApproved, 0);
    const requestsRejected = members.reduce((s, m) => s + m.requestsRejected, 0);
    const requestsPending = members.reduce((s, m) => s + m.requestsPending, 0);
    const targetAttainmentPct =
      p.dailyTaskTarget > 0
        ? Math.min(200, Math.round((totalActions / p.dailyTaskTarget) * 100))
        : 0;

    return {
      poolId: p.id,
      poolCode: p.poolCode,
      name: p.name,
      department: p.department,
      shift: p.shift,
      organizationId: p.organizationId,
      supervisorEmployeeId: p.supervisorEmployeeId,
      assignedLocations: p.assignedLocations,
      status: p.status,
      memberCount: p.memberEmployeeIds.length,
      activeMemberCount: members.filter((m) => m.status === 'Active').length,
      totalActions,
      modificationsCount,
      qcReleasesCount,
      requestsSubmitted,
      requestsApproved,
      requestsRejected,
      requestsPending,
      dailyTaskTarget: p.dailyTaskTarget,
      targetAttainmentPct,
    };
  });

  return { workerRows, poolRows };
}
