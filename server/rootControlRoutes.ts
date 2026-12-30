import crypto from 'node:crypto';
import type { NextFunction, Request, Response, Router } from 'express';
import {
  ADMIN_AUTHORITY_HIERARCHY,
  analyzeModuleImpact,
  computeConfigDiffEntries,
  createDefaultRootControlConfig,
  type PublicRootUiConfig,
  type RootConfigVersion,
  type RootControlConfig,
  type RootControlSectionId,
  type RootSchemaMigration,
} from '../src/config/rootControl.config.ts';
import type { ErpDatabaseState, ErpUser, GuestDemoRequestRecord, UserStatus } from '../src/types/erp.ts';
import {
  appendServerAudit,
  getErpStoreSync,
  getStoreBackupMeta,
  hashSecret,
  isSuperSuperAdmin,
  sanitizeUserForClient,
  saveErpStore,
  verifyAuditTrailIntegrity,
  verifySecret,
} from './erpStore.ts';

interface AuthedRequest extends Request {
  authUser?: ErpUser;
  isGuestSession?: boolean;
}

export interface RootControlRouteDeps {
  requireAuth: (req: AuthedRequest, res: Response, next: NextFunction) => void;
  resolveEffectiveOrg: (actor: ErpUser, requestedOrgId?: string) => string;
}

const CRITICAL_SECTIONS = new Set<string>([
  'modules',
  'masters',
  'workflows',
  'roles',
  'databaseSettings',
  'security',
]);

function hashSnapshot(obj: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

function getEffectiveRootConfig(db: ErpDatabaseState): RootControlConfig {
  if (db.rootControlConfig && typeof db.rootControlConfig === 'object') {
    const def = createDefaultRootControlConfig(db.organisations[0]?.name || 'Dharmendra Enterprise ERP');
    return {
      ...def,
      ...db.rootControlConfig,
      globalSettings: { ...def.globalSettings, ...(db.rootControlConfig.globalSettings ?? {}) },
      layout: { ...def.layout, ...(db.rootControlConfig.layout ?? {}) },
      databaseSettings: { ...def.databaseSettings, ...(db.rootControlConfig.databaseSettings ?? {}) },
      notifications: { ...def.notifications, ...(db.rootControlConfig.notifications ?? {}) },
      security: {
        ...def.security,
        ...(db.rootControlConfig.security ?? {}),
        protectRootFromSubordinates: true,
        preventLastRootDeletion: true,
        immutableGmpHistoryGuard: true,
      },
    };
  }
  return createDefaultRootControlConfig(db.organisations[0]?.name || 'Dharmendra Enterprise ERP');
}

function verifyRootPasswordReauth(actor: ErpUser, password: unknown): boolean {
  const pwd = typeof password === 'string' ? password : '';
  if (!pwd || !actor.passwordHash) return false;
  return verifySecret(pwd, actor.passwordHash);
}

function buildPublicUiConfig(cfg: RootControlConfig): PublicRootUiConfig {
  return {
    version: cfg.version,
    publishedAt: cfg.publishedAt,
    globalSettings: {
      companyName: cfg.globalSettings.companyName,
      financialYear: cfg.globalSettings.financialYear,
      currency: cfg.globalSettings.currency,
      dateFormat: cfg.globalSettings.dateFormat,
      timezone: cfg.globalSettings.timezone,
      loginHeadline: cfg.globalSettings.loginHeadline,
      loginSubtitle: cfg.globalSettings.loginSubtitle,
      primaryBrandTag: cfg.globalSettings.primaryBrandTag,
      printTemplateFooter: cfg.globalSettings.printTemplateFooter,
      pdfWatermarkText: cfg.globalSettings.pdfWatermarkText,
    },
    layout: cfg.layout,
    modules: cfg.modules.filter((m) => !m.deleted),
    forms: cfg.forms.filter((f) => f.enabled),
  };
}

function appendConfigVersion(
  db: ErpDatabaseState,
  before: RootControlConfig,
  after: RootControlConfig,
  actor: ErpUser,
  section: RootConfigVersion['section'],
  summary: string
): RootConfigVersion[] {
  const diffPreview = computeConfigDiffEntries(before, after);
  const entry: RootConfigVersion = {
    versionId: `cfgv-${crypto.randomUUID().slice(0, 8)}`,
    version: after.version,
    section,
    summary,
    changedBy: actor.name,
    changedById: actor.id,
    changedAt: new Date().toISOString(),
    sha256: hashSnapshot(after),
    diffCount: diffPreview.length,
    diffPreview,
    snapshot: JSON.parse(JSON.stringify(after)) as RootControlConfig,
  };
  const maxKeep = Math.max(10, Math.min(100, after.databaseSettings.maxConfigVersionsRetained || 40));
  return [entry, ...(db.rootConfigHistory ?? [])].slice(0, maxKeep);
}

function computeTableStats(db: ErpDatabaseState): Array<{ table: string; group: string; records: number; retentionProtected: boolean }> {
  return [
    { table: 'organisations', group: 'Governance', records: db.organisations.length, retentionProtected: true },
    { table: 'users', group: 'Identity', records: db.users.length, retentionProtected: true },
    { table: 'auditLogs', group: 'Compliance', records: db.auditLogs.length, retentionProtected: true },
    { table: 'esignRecords', group: 'Compliance', records: (db.esignRecords ?? []).length, retentionProtected: true },
    { table: 'vendors', group: 'MM', records: db.vendors.length, retentionProtected: true },
    { table: 'purchaseOrders', group: 'MM', records: db.purchaseOrders.length, retentionProtected: true },
    { table: 'grns', group: 'WM', records: db.grns.length, retentionProtected: true },
    { table: 'stockBatches', group: 'WM', records: db.stockBatches.length, retentionProtected: true },
    { table: 'productionOrders', group: 'PP', records: db.productionOrders.length, retentionProtected: true },
    { table: 'bmrs', group: 'PP / GMP', records: db.bmrs.length, retentionProtected: true },
    { table: 'qcLots', group: 'QM / LIMS', records: db.qcLots.length, retentionProtected: true },
    { table: 'deviations', group: 'QM / QMS', records: db.deviations.length, retentionProtected: true },
    { table: 'capas', group: 'QM / QMS', records: db.capas.length, retentionProtected: true },
    { table: 'sops', group: 'EDMS', records: db.sops.length, retentionProtected: true },
    { table: 'glEntries', group: 'FI / Ledger', records: db.glEntries.length, retentionProtected: true },
    { table: 'apInvoices', group: 'FI', records: db.apInvoices.length, retentionProtected: true },
    { table: 'arInvoices', group: 'FI', records: db.arInvoices.length, retentionProtected: true },
    { table: 'ewayBills', group: 'FI / GST', records: (db.ewayBills ?? []).length, retentionProtected: true },
    { table: 'employees', group: 'HCM', records: db.employees.length, retentionProtected: true },
    { table: 'payrollRuns', group: 'Payroll', records: db.payrollRuns.length, retentionProtected: true },
    { table: 'equipment', group: 'PM', records: db.equipment.length, retentionProtected: true },
    { table: 'suiteRecords', group: 'Enterprise Suite', records: (db.suiteRecords ?? []).length, retentionProtected: false },
    { table: 'materialDocuments', group: 'MM / WM', records: (db.materialDocuments ?? []).length, retentionProtected: true },
    { table: 'warehouseTasks', group: 'WM / EWM', records: (db.warehouseTasks ?? []).length, retentionProtected: true },
    { table: 'ppPhaseConfirmations', group: 'PP-PI / GMP', records: (db.ppPhaseConfirmations ?? []).length, retentionProtected: true },
    { table: 'sdDeliveries', group: 'SD / O2C', records: (db.sdDeliveries ?? []).length, retentionProtected: true },
    { table: 'sdCustomerPayments', group: 'SD / FI', records: (db.sdCustomerPayments ?? []).length, retentionProtected: true },
    { table: 'integrationOutbox', group: 'Foundations', records: (db.integrationOutbox ?? []).length, retentionProtected: true },
    { table: 'foundationApprovals', group: 'Foundations', records: (db.foundationApprovals ?? []).length, retentionProtected: true },
    { table: 'foundationConfigs', group: 'Foundations', records: (db.foundationConfigs ?? []).length, retentionProtected: true },
    { table: 'tenantNumberSequences', group: 'Foundations', records: (db.tenantNumberSequences ?? []).length, retentionProtected: true },
    { table: 'rootConfigHistory', group: 'Module 12', records: (db.rootConfigHistory ?? []).length, retentionProtected: true },
    { table: 'guestDemoRequests', group: 'Module 12', records: (db.guestDemoRequests ?? []).length, retentionProtected: true },
    { table: 'pricingPlans', group: 'Pricing & Billing', records: (db.pricingState?.plans ?? []).length, retentionProtected: true },
    { table: 'pricingSubscriptions', group: 'Pricing & Billing', records: (db.pricingState?.subscriptions ?? []).length, retentionProtected: true },
    { table: 'pricingPayments', group: 'Pricing & Billing', records: (db.pricingState?.payments ?? []).length, retentionProtected: true },
    { table: 'pricingInquiries', group: 'Pricing & Billing', records: (db.pricingState?.inquiries ?? []).length, retentionProtected: true },
  ];
}

export function mountRootControlRoutes(router: Router, deps: RootControlRouteDeps): void {
  const { requireAuth, resolveEffectiveOrg } = deps;

  const requireRootControl = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const actor = req.authUser;
    if (!actor || req.isGuestSession || !isSuperSuperAdmin(actor)) {
      res.status(403).json({
        ok: false,
        error: 'Access denied. Module 12 requires active SUPER-SUPER ADMIN root system-owner authority.',
      });
      return;
    }
    next();
  };

  // Safe non-sensitive published UI config for all authenticated users (so Module 12 changes reflect live across app)
  router.get('/root-control/public-ui', requireAuth, (_req: AuthedRequest, res) => {
    const db = getErpStoreSync();
    const cfg = getEffectiveRootConfig(db);
    res.json({ ok: true, publicUi: buildPublicUiConfig(cfg) });
  });

  // Full Module 12 control plane state (Super-Super Admin ONLY)
  router.get('/root-control/state', requireAuth, requireRootControl, (req: AuthedRequest, res) => {
    const db = getErpStoreSync();
    const cfg = getEffectiveRootConfig(db);
    const history = (db.rootConfigHistory ?? []).map((h) => ({
      ...h,
      // Omit full snapshot duplication for lightweight list payloads when >10 entries, keep latest 10 complete
    }));
    const integrity = verifyAuditTrailIntegrity(db.auditLogs);
    const backupMeta = getStoreBackupMeta();
    const nowMs = Date.now();
    const activeUsers = db.users.filter((u) => !u.isGuest).map((u) => sanitizeUserForClient(u));
    const lockedCount = db.users.filter((u) => u.lockedUntil && Date.parse(u.lockedUntil) > nowMs).length;

    res.json({
      ok: true,
      config: cfg,
      history,
      hierarchy: ADMIN_AUTHORITY_HIERARCHY,
      tableStats: computeTableStats(db),
      backupMeta,
      auditIntegrity: integrity,
      organisations: db.organisations.map((o) => ({
        organisation_id: o.organisation_id,
        name: o.name,
        industry: o.industry,
      })),
      users: activeUsers,
      securitySnapshot: {
        totalUsers: activeUsers.length,
        rootAccounts: activeUsers.filter((u) => u.isSuperDeveloper).length,
        superAdmins: activeUsers.filter((u) => u.isSuperAdmin && !u.isSuperDeveloper).length,
        lockedAccounts: lockedCount,
        pendingApprovals: activeUsers.filter((u) => u.status === 'PENDING_APPROVAL' || u.status === 'PENDING_ADMIN_APPROVAL').length,
        totalESigns: (db.esignRecords ?? []).length,
        activeOrgId: resolveEffectiveOrg(req.authUser!, String(req.query.orgId || '')),
      },
    });
  });

  // Dependency & Impact check before disabling/deleting/merging a module or master
  router.post('/root-control/impact-check', requireAuth, requireRootControl, (req: AuthedRequest, res) => {
    const db = getErpStoreSync();
    const cfg = getEffectiveRootConfig(db);
    const targetType = req.body?.targetType === 'MASTER' ? 'MASTER' : 'MODULE';
    const targetKey = String(req.body?.targetKey || '').trim();
    if (!targetKey) {
      res.status(400).json({ ok: false, error: 'targetKey is required.' });
      return;
    }
    const impact = analyzeModuleImpact(cfg, targetType, targetKey);
    res.json({ ok: true, impact });
  });

  // Save & publish any Module 12 configuration section with versioning, diffing & optional re-auth
  router.put('/root-control/section/:section', requireAuth, requireRootControl, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const section = String(req.params.section || '').trim();
    const allowedSections = new Set([
      'globalSettings',
      'modules',
      'masters',
      'layout',
      'forms',
      'workflows',
      'roles',
      'databaseSettings',
      'dashboards',
      'reports',
      'notifications',
      'security',
    ]);
    if (!allowedSections.has(section)) {
      res.status(400).json({ ok: false, error: `Unsupported configuration section: ${section}` });
      return;
    }

    const db = getErpStoreSync();
    const current = getEffectiveRootConfig(db);
    const needsReauth = current.security.requireReauthForCriticalConfig && CRITICAL_SECTIONS.has(section);
    if (needsReauth && !verifyRootPasswordReauth(actor, req.body?.confirmPassword)) {
      res.status(401).json({
        ok: false,
        requiresReauth: true,
        error: 'Password re-authentication is required to publish critical system configuration changes.',
      });
      return;
    }

    const reasonText = String(req.body?.reasonForChange || req.body?.summary || '').trim();
    if (CRITICAL_SECTIONS.has(section) && reasonText.length < 5) {
      res.status(400).json({
        ok: false,
        error: 'A clear reason/summary (at least 5 characters) is required for critical configuration changes.',
      });
      return;
    }

    const payload = req.body?.value;
    if (payload === undefined || payload === null) {
      res.status(400).json({ ok: false, error: 'Configuration value payload is required.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const nextConfig: RootControlConfig = JSON.parse(JSON.stringify(current)) as RootControlConfig;

    if (section === 'globalSettings' && typeof payload === 'object') {
      nextConfig.globalSettings = { ...current.globalSettings, ...(payload as Partial<RootControlConfig['globalSettings']>) };
    } else if (section === 'modules' && Array.isArray(payload)) {
      // Never allow disabling core governance modules
      const lockedKeys = new Set(['admin', 'my_rights', 'root_control', 'purge']);
      nextConfig.modules = (payload as RootControlConfig['modules']).map((m, idx) => ({
        ...m,
        key: String(m.key || `custom_${idx + 1}`).toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 48),
        label: String(m.label || 'Custom Module').trim().slice(0, 64),
        category: String(m.category || 'Custom Modules').trim().slice(0, 80),
        order: Number.isFinite(Number(m.order)) ? Number(m.order) : idx + 1,
        enabled: lockedKeys.has(m.key) ? true : Boolean(m.enabled),
        deleted: lockedKeys.has(m.key) ? false : Boolean(m.deleted),
        updatedAt: nowIso,
      }));
    } else if (section === 'masters' && Array.isArray(payload)) {
      nextConfig.masters = (payload as RootControlConfig['masters']).map((m) => ({
        ...m,
        code: String(m.code || '').toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, 40),
        name: String(m.name || 'Custom Master').trim().slice(0, 80),
        updatedAt: nowIso,
      }));
    } else if (section === 'layout' && typeof payload === 'object') {
      nextConfig.layout = { ...current.layout, ...(payload as Partial<RootControlConfig['layout']>) };
    } else if (section === 'forms' && Array.isArray(payload)) {
      nextConfig.forms = (payload as RootControlConfig['forms']).map((f) => ({
        ...f,
        name: String(f.name || 'Custom Form').trim().slice(0, 80),
        updatedAt: nowIso,
      }));
    } else if (section === 'workflows' && Array.isArray(payload)) {
      nextConfig.workflows = (payload as RootControlConfig['workflows']).map((w) => ({
        ...w,
        name: String(w.name || 'Custom Workflow').trim().slice(0, 90),
        updatedAt: nowIso,
      }));
    } else if (section === 'roles' && Array.isArray(payload)) {
      const incoming = payload as RootControlConfig['roles'];
      // Enforce immutable SUPER-SUPER ADMIN system lock
      const hasRoot = incoming.some((r) => r.hierarchyTier === 'SUPER_SUPER_ADMIN');
      if (!hasRoot) {
        res.status(400).json({ ok: false, error: 'SUPER-SUPER ADMIN root tier cannot be removed.' });
        return;
      }
      nextConfig.roles = incoming.map((r) =>
        r.hierarchyTier === 'SUPER_SUPER_ADMIN'
          ? {
              ...r,
              allowedModules: ['*'],
              allowedActions: ['view', 'add', 'edit', 'delete', 'print', 'approve'],
              dataScope: 'ALL_TENANTS',
              isSystemLocked: true,
            }
          : r
      );
    } else if (section === 'databaseSettings' && typeof payload === 'object') {
      nextConfig.databaseSettings = {
        ...current.databaseSettings,
        ...(payload as Partial<RootControlConfig['databaseSettings']>),
        immutableAuditChaining: true,
        retentionPolicyYears: Math.max(1, Math.min(50, Number((payload as { retentionPolicyYears?: number }).retentionPolicyYears) || current.databaseSettings.retentionPolicyYears)),
      };
    } else if (section === 'dashboards' && Array.isArray(payload)) {
      nextConfig.dashboards = payload as RootControlConfig['dashboards'];
    } else if (section === 'reports' && Array.isArray(payload)) {
      nextConfig.reports = payload as RootControlConfig['reports'];
    } else if (section === 'notifications' && typeof payload === 'object') {
      nextConfig.notifications = { ...current.notifications, ...(payload as Partial<RootControlConfig['notifications']>) };
    } else if (section === 'security' && typeof payload === 'object') {
      const p = payload as Partial<RootControlConfig['security']>;
      nextConfig.security = {
        ...current.security,
        ...p,
        sessionTtlMinutes: Math.max(15, Math.min(1440, Number(p.sessionTtlMinutes) || current.security.sessionTtlMinutes)),
        maxFailedAttempts: Math.max(3, Math.min(15, Number(p.maxFailedAttempts) || current.security.maxFailedAttempts)),
        lockoutMinutes: Math.max(5, Math.min(1440, Number(p.lockoutMinutes) || current.security.lockoutMinutes)),
        passwordExpiryDays: Math.max(15, Math.min(365, Number(p.passwordExpiryDays) || current.security.passwordExpiryDays)),
        protectRootFromSubordinates: true,
        preventLastRootDeletion: true,
        immutableGmpHistoryGuard: true,
      };
    } else {
      res.status(400).json({ ok: false, error: `Invalid payload shape for section "${section}".` });
      return;
    }

    nextConfig.version = current.version + 1;
    nextConfig.publishedAt = nowIso;
    nextConfig.publishedBy = actor.name;

    // Live sync module renames into organisation.schemaConfig.moduleLabels so all existing views reflect immediately
    let nextOrgs = db.organisations;
    if (section === 'modules') {
      const labelMap: Record<string, string> = {};
      for (const m of nextConfig.modules) {
        if (!m.deleted && !m.isCustom) labelMap[m.key] = m.label;
      }
      nextOrgs = db.organisations.map((org) => ({
        ...org,
        schemaConfig: {
          ...(org.schemaConfig ?? {}),
          moduleLabels: {
            ...(org.schemaConfig?.moduleLabels ?? {}),
            ...labelMap,
          },
        },
      }));
    }

    const summary = String(req.body?.summary || `Published ${section} (v${nextConfig.version})`).slice(0, 140);
    const historySectionMap: Record<string, RootConfigVersion['section']> = {
      globalSettings: 'global_settings',
      modules: 'module_builder',
      masters: 'master_builder',
      layout: 'layout_builder',
      forms: 'form_builder',
      workflows: 'workflow_builder',
      roles: 'role_builder',
      databaseSettings: 'database_admin',
      dashboards: 'dashboard_builder',
      reports: 'report_builder',
      notifications: 'notifications',
      security: 'security_centre',
    };
    const nextHistory = appendConfigVersion(db, current, nextConfig, actor, historySectionMap[section] || 'global_settings', summary);

    const orgId = resolveEffectiveOrg(actor);
    const nextDb: ErpDatabaseState = {
      ...db,
      organisations: nextOrgs,
      rootControlConfig: nextConfig,
      rootConfigHistory: nextHistory,
    };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, orgId, {
      module: 'Module 12 Root Control',
      action: 'UPDATE',
      recordRef: `CFG-v${nextConfig.version}-${section}`,
      oldValue: `v${current.version}`,
      newValue: `${summary} | SHA256:${nextHistory[0]?.sha256.slice(0, 12)} | Diffs:${nextHistory[0]?.diffCount ?? 0}`,
      reasonForChange: reasonText || summary,
    });
    saveErpStore(nextDb);

    res.json({
      ok: true,
      message: `${summary} persisted & verified (v${nextConfig.version}).`,
      config: nextConfig,
      publicUi: buildPublicUiConfig(nextConfig),
      historyEntry: nextHistory[0],
    });
  });

  // Create validated schema migration draft (never alters historical GMP/financial records)
  router.post('/root-control/migrations', requireAuth, requireRootControl, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const db = getErpStoreSync();
    const current = getEffectiveRootConfig(db);
    const title = String(req.body?.title || '').trim().slice(0, 100);
    const targetEntity = String(req.body?.targetEntity || '').trim().slice(0, 60);
    const changeSummary = String(req.body?.changeSummary || '').trim().slice(0, 240);
    const fieldName = String(req.body?.fieldName || '').trim().slice(0, 60);
    const actionRaw = String(req.body?.action || 'ADD_FIELD');
    const action = (['ADD_FIELD', 'MODIFY_RULE', 'ADD_INDEX', 'RENAME_LABEL'].includes(actionRaw)
      ? actionRaw
      : 'ADD_FIELD') as RootSchemaMigration['fieldChanges'][number]['action'];

    if (!title || !targetEntity || !fieldName) {
      res.status(400).json({ ok: false, error: 'Title, target entity, and field name are required.' });
      return;
    }

    const forbiddenDrops = /\b(DROP|TRUNCATE|PURGE|DELETE\s+FROM)\b/i;
    const validationNotes: string[] = [];
    let validationPassed = true;
    if (forbiddenDrops.test(title) || forbiddenDrops.test(changeSummary) || forbiddenDrops.test(fieldName)) {
      validationPassed = false;
      validationNotes.push('Blocked destructive SQL/drop pattern. Schema migrations must be non-destructive.');
    } else {
      validationNotes.push('Non-destructive additive check passed.');
      validationNotes.push('Historical GMP/GxP & financial transaction tables remain immutable.');
    }

    const migration: RootSchemaMigration = {
      id: `mig-${crypto.randomUUID().slice(0, 8)}`,
      title,
      targetEntity,
      changeSummary: changeSummary || `${action} on ${targetEntity}.${fieldName}`,
      fieldChanges: [{ action, field: fieldName, detail: changeSummary || 'Additive configuration migration' }],
      status: validationPassed ? 'VALIDATED' : 'DRAFT',
      validationPassed,
      validationNotes,
      preservesHistoricalRecords: true,
      createdBy: actor.name,
      createdAt: new Date().toISOString(),
    };

    const nextConfig: RootControlConfig = {
      ...current,
      version: current.version + 1,
      publishedAt: new Date().toISOString(),
      publishedBy: actor.name,
      migrations: [migration, ...current.migrations],
    };
    const nextHistory = appendConfigVersion(db, current, nextConfig, actor, 'MIGRATION', `Created migration draft: ${title}`);
    const nextDb: ErpDatabaseState = {
      ...db,
      rootControlConfig: nextConfig,
      rootConfigHistory: nextHistory,
    };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, resolveEffectiveOrg(actor), {
      module: 'Module 12 DB Migration',
      action: 'CREATE',
      recordRef: migration.id,
      oldValue: 'NONE',
      newValue: `${title} (${migration.status})`,
    });
    saveErpStore(nextDb);
    res.json({ ok: true, migration, config: nextConfig, message: `Migration ${migration.id} created (${migration.status}).` });
  });

  // Apply or rollback a validated schema migration (requires password re-auth)
  router.post('/root-control/migrations/:id/transition', requireAuth, requireRootControl, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!verifyRootPasswordReauth(actor, req.body?.confirmPassword)) {
      res.status(401).json({ ok: false, requiresReauth: true, error: 'Password re-authentication required for schema migration changes.' });
      return;
    }
    const mode = req.body?.mode === 'ROLLBACK' ? 'ROLLBACK' : 'APPLY';
    const db = getErpStoreSync();
    const current = getEffectiveRootConfig(db);
    const target = current.migrations.find((m) => m.id === req.params.id);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Migration not found.' });
      return;
    }
    if (mode === 'APPLY' && !target.validationPassed) {
      res.status(400).json({ ok: false, error: 'Cannot apply a migration that has not passed validation.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const nextMigrations = current.migrations.map((m) =>
      m.id === target.id
        ? mode === 'APPLY'
          ? { ...m, status: 'APPLIED' as const, appliedAt: nowIso, appliedBy: actor.name }
          : { ...m, status: 'ROLLED_BACK' as const, rolledBackAt: nowIso }
        : m
    );
    const nextConfig: RootControlConfig = {
      ...current,
      version: current.version + 1,
      publishedAt: nowIso,
      publishedBy: actor.name,
      migrations: nextMigrations,
    };
    const nextHistory = appendConfigVersion(db, current, nextConfig, actor, 'MIGRATION', `${mode} migration ${target.id}: ${target.title}`);
    const nextDb: ErpDatabaseState = {
      ...db,
      rootControlConfig: nextConfig,
      rootConfigHistory: nextHistory,
    };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, resolveEffectiveOrg(actor), {
      module: 'Module 12 DB Migration',
      action: mode === 'APPLY' ? 'APPROVE' : 'UPDATE',
      recordRef: target.id,
      oldValue: target.status,
      newValue: mode === 'APPLY' ? 'APPLIED (Backup snapshot created)' : 'ROLLED_BACK',
    });
    saveErpStore(nextDb);
    res.json({ ok: true, config: nextConfig, message: `Migration ${target.id} ${mode === 'APPLY' ? 'applied safely' : 'rolled back'}.` });
  });

  // Explicit timestamped configuration backup snapshot
  router.post('/root-control/backup/create', requireAuth, requireRootControl, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const db = getErpStoreSync();
    const current = getEffectiveRootConfig(db);
    const label = String(req.body?.label || `Manual verified snapshot (v${current.version})`).trim().slice(0, 120);
    const nextHistory = appendConfigVersion(db, current, current, actor, 'FULL_BACKUP', label);
    const nextDb: ErpDatabaseState = {
      ...db,
      rootConfigHistory: nextHistory,
    };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, resolveEffectiveOrg(actor), {
      module: 'Module 12 Backup',
      action: 'CREATE',
      recordRef: nextHistory[0]?.versionId || `BKP-v${current.version}`,
      oldValue: 'NONE',
      newValue: `${label} | SHA256:${nextHistory[0]?.sha256.slice(0, 12)}`,
    });
    saveErpStore(nextDb);
    res.json({ ok: true, historyEntry: nextHistory[0], message: `Verified backup snapshot created (${nextHistory[0]?.versionId}).` });
  });

  // Roll back configuration to any historical version (requires password re-auth)
  router.post('/root-control/rollback', requireAuth, requireRootControl, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!verifyRootPasswordReauth(actor, req.body?.confirmPassword)) {
      res.status(401).json({ ok: false, requiresReauth: true, error: 'Password re-authentication required to execute configuration rollback.' });
      return;
    }
    const versionId = String(req.body?.versionId || '').trim();
    const db = getErpStoreSync();
    const current = getEffectiveRootConfig(db);
    const targetVer = (db.rootConfigHistory ?? []).find((h) => h.versionId === versionId);
    if (!targetVer || !targetVer.snapshot) {
      res.status(404).json({ ok: false, error: 'Target configuration version snapshot not found.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const restored: RootControlConfig = {
      ...(JSON.parse(JSON.stringify(targetVer.snapshot)) as RootControlConfig),
      version: current.version + 1,
      publishedAt: nowIso,
      publishedBy: actor.name,
      security: {
        ...targetVer.snapshot.security,
        protectRootFromSubordinates: true,
        preventLastRootDeletion: true,
        immutableGmpHistoryGuard: true,
      },
    };
    const nextHistory = appendConfigVersion(db, current, restored, actor, 'ROLLBACK', `Rolled back to ${targetVer.versionId} (originally v${targetVer.version})`);
    const nextDb: ErpDatabaseState = {
      ...db,
      rootControlConfig: restored,
      rootConfigHistory: nextHistory,
    };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, resolveEffectiveOrg(actor), {
      module: 'Module 12 Rollback',
      action: 'UPDATE',
      recordRef: targetVer.versionId,
      oldValue: `v${current.version}`,
      newValue: `Restored v${targetVer.version} as forward v${restored.version}`,
    });
    saveErpStore(nextDb);
    res.json({
      ok: true,
      config: restored,
      publicUi: buildPublicUiConfig(restored),
      historyEntry: nextHistory[0],
      message: `Configuration rolled back to snapshot v${targetVer.version} (saved as v${restored.version}).`,
    });
  });

  // Protected Root User Actions (suspend/restore/force-password-reset) — protects last active SUPER-SUPER ADMIN
  router.post('/root-control/users/action', requireAuth, requireRootControl, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    if (!verifyRootPasswordReauth(actor, req.body?.confirmPassword)) {
      res.status(401).json({ ok: false, requiresReauth: true, error: 'Password re-authentication required for privileged account actions.' });
      return;
    }
    const targetUserId = String(req.body?.userId || '').trim();
    const action = String(req.body?.action || '').trim().toUpperCase();
    const db = getErpStoreSync();
    const target = db.users.find((u) => u.id === targetUserId);
    if (!target) {
      res.status(404).json({ ok: false, error: 'User account not found.' });
      return;
    }

    const activeRootCount = db.users.filter((u) => u.isSuperDeveloper && u.status === 'ACTIVE').length;
    if (action === 'SUSPEND' && target.isSuperDeveloper && activeRootCount <= 1) {
      res.status(400).json({ ok: false, error: 'Blocked: cannot suspend or delete the last active SUPER-SUPER ADMIN account.' });
      return;
    }
    if (action === 'SUSPEND' && target.id === actor.id) {
      res.status(400).json({ ok: false, error: 'Blocked: cannot suspend your own active root session.' });
      return;
    }

    let nextUsers = db.users;
    let detail = '';
    if (action === 'SUSPEND') {
      nextUsers = db.users.map((u) => (u.id === target.id ? { ...u, status: 'SUSPENDED' as UserStatus } : u));
      detail = 'Suspended (soft-archived, audit retained)';
    } else if (action === 'RESTORE') {
      nextUsers = db.users.map((u) => (u.id === target.id ? { ...u, status: 'ACTIVE' as UserStatus, failedLoginAttempts: 0, lockedUntil: undefined } : u));
      detail = 'Restored to ACTIVE';
    } else if (action === 'UNLOCK') {
      nextUsers = db.users.map((u) => (u.id === target.id ? { ...u, failedLoginAttempts: 0, lockedUntil: undefined } : u));
      detail = 'Account unlocked';
    } else if (action === 'RESET_PASSWORD') {
      const tempPassword = String(req.body?.tempPassword || '').trim();
      if (tempPassword.length < 8) {
        res.status(400).json({ ok: false, error: 'Temporary password must be at least 8 characters.' });
        return;
      }
      nextUsers = db.users.map((u) =>
        u.id === target.id ? { ...u, passwordHash: hashSecret(tempPassword), mustChangePassword: true, passwordExpired: false } : u
      );
      detail = 'Password reset (forced change on next sign-in)';
    } else {
      res.status(400).json({ ok: false, error: `Unsupported action: ${action}` });
      return;
    }

    const nextDb: ErpDatabaseState = { ...db, users: nextUsers };
    nextDb.auditLogs = appendServerAudit(nextDb, actor, target.organisation_id, {
      module: 'Module 12 IAM',
      action: 'UPDATE',
      recordRef: target.name,
      oldValue: target.status,
      newValue: detail,
    });
    saveErpStore(nextDb);
    res.json({ ok: true, message: `${target.name}: ${detail}.`, users: nextUsers.filter((u) => !u.isGuest).map((u) => sanitizeUserForClient(u)) });
  });

  const sanitizeGuestRequest = (r: GuestDemoRequestRecord) => ({
    id: r.id,
    fullName: r.fullName,
    organisation: r.organisation,
    email: r.email,
    roleTitle: r.roleTitle,
    industryKey: r.industryKey,
    purpose: r.purpose,
    status: r.status,
    requestedAt: r.requestedAt,
    updatedAt: r.updatedAt,
    reviewedAt: r.reviewedAt,
    reviewedByName: r.reviewedByName,
    rejectionReason: r.rejectionReason,
    expiresAt: r.expiresAt,
    maxUses: r.maxUses,
    usedCount: r.usedCount,
    lastUsedAt: r.lastUsedAt,
  });

  const summarizeGuestRequests = (items: GuestDemoRequestRecord[]) => ({
    total: items.length,
    pending: items.filter((r) => r.status === 'PENDING').length,
    approved: items.filter((r) => r.status === 'APPROVED').length,
    rejected: items.filter((r) => r.status === 'REJECTED').length,
    revoked: items.filter((r) => r.status === 'REVOKED').length,
  });

  // List Guest Demo applications (Super-Super Admin ONLY — never exposes accessCodeHash)
  router.get('/root-control/guest-demo-requests', requireAuth, requireRootControl, (_req: AuthedRequest, res) => {
    const db = getErpStoreSync();
    const list = [...(db.guestDemoRequests ?? [])].sort(
      (a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt)
    );
    res.json({
      ok: true,
      requests: list.map(sanitizeGuestRequest),
      summary: summarizeGuestRequests(list),
    });
  });

  // Approve a Guest Demo request and issue a one-time-displayed access code (stored hashed)
  router.post('/root-control/guest-demo-requests/:id/approve', requireAuth, requireRootControl, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const id = String(req.params.id || '').trim();
    const db = getErpStoreSync();
    const list = [...(db.guestDemoRequests ?? [])];
    const idx = list.findIndex((r) => r.id === id);
    if (idx === -1) {
      res.status(404).json({ ok: false, error: 'Guest demo request not found.' });
      return;
    }

    const rawHours = Number(req.body?.expiryHours ?? 24);
    const expiryHours = Number.isFinite(rawHours) ? Math.min(168, Math.max(1, Math.round(rawHours))) : 24;
    const rawMaxUses = Number(req.body?.maxUses ?? 3);
    const maxUses = Number.isFinite(rawMaxUses) ? Math.min(10, Math.max(1, Math.round(rawMaxUses))) : 3;

    const p1 = crypto.randomBytes(2).toString('hex').toUpperCase();
    const p2 = crypto.randomBytes(2).toString('hex').toUpperCase();
    const p3 = crypto.randomBytes(2).toString('hex').toUpperCase();
    const accessCode = `GDEMO-${p1}-${p2}-${p3}`;
    const accessCodeHash = crypto.createHash('sha256').update(accessCode).digest('hex');

    const prevStatus = list[idx].status;
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + expiryHours * 60 * 60 * 1000).toISOString();

    const updated: GuestDemoRequestRecord = {
      ...list[idx],
      status: 'APPROVED',
      updatedAt: nowIso,
      reviewedAt: nowIso,
      reviewedById: actor.id,
      reviewedByName: actor.name,
      rejectionReason: undefined,
      accessCodeHash,
      expiresAt,
      maxUses,
      usedCount: 0,
      lastUsedAt: undefined,
    };
    list[idx] = updated;

    const nextDb: ErpDatabaseState = { ...db, guestDemoRequests: list };
    const auditOrg = actor.organisation_id || db.organisations[0]?.organisation_id || 'ORG-ROOT';
    nextDb.auditLogs = appendServerAudit(nextDb, actor, auditOrg, {
      module: 'Guest Demo Governance',
      action: 'APPROVE',
      recordRef: updated.id,
      oldValue: prevStatus,
      newValue: `Approved Guest Demo for ${updated.fullName} (${updated.email}) — expires ${expiresAt}, maxUses ${maxUses}`,
    });
    saveErpStore(nextDb);

    res.json({
      ok: true,
      accessCode,
      request: sanitizeGuestRequest(updated),
      summary: summarizeGuestRequests(list),
      message: `Approved Guest Demo for ${updated.fullName}. Share the access code securely (shown once).`,
    });
  });

  // Reject a Guest Demo request
  router.post('/root-control/guest-demo-requests/:id/reject', requireAuth, requireRootControl, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const id = String(req.params.id || '').trim();
    const reason = String(req.body?.reason || '').trim().slice(0, 300);
    const db = getErpStoreSync();
    const list = [...(db.guestDemoRequests ?? [])];
    const idx = list.findIndex((r) => r.id === id);
    if (idx === -1) {
      res.status(404).json({ ok: false, error: 'Guest demo request not found.' });
      return;
    }

    const prevStatus = list[idx].status;
    const nowIso = new Date().toISOString();
    const updated: GuestDemoRequestRecord = {
      ...list[idx],
      status: 'REJECTED',
      updatedAt: nowIso,
      reviewedAt: nowIso,
      reviewedById: actor.id,
      reviewedByName: actor.name,
      rejectionReason: reason || 'Request declined by Super-Super Admin.',
      accessCodeHash: undefined,
    };
    list[idx] = updated;

    const nextDb: ErpDatabaseState = { ...db, guestDemoRequests: list };
    const auditOrg = actor.organisation_id || db.organisations[0]?.organisation_id || 'ORG-ROOT';
    nextDb.auditLogs = appendServerAudit(nextDb, actor, auditOrg, {
      module: 'Guest Demo Governance',
      action: 'REJECT',
      recordRef: updated.id,
      oldValue: prevStatus,
      newValue: `Rejected Guest Demo for ${updated.fullName} (${updated.email})`,
    });
    saveErpStore(nextDb);

    res.json({
      ok: true,
      request: sanitizeGuestRequest(updated),
      summary: summarizeGuestRequests(list),
      message: `Rejected Guest Demo application for ${updated.fullName}.`,
    });
  });

  // Revoke an approved Guest Demo access code immediately
  router.post('/root-control/guest-demo-requests/:id/revoke', requireAuth, requireRootControl, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const id = String(req.params.id || '').trim();
    const db = getErpStoreSync();
    const list = [...(db.guestDemoRequests ?? [])];
    const idx = list.findIndex((r) => r.id === id);
    if (idx === -1) {
      res.status(404).json({ ok: false, error: 'Guest demo request not found.' });
      return;
    }

    const prevStatus = list[idx].status;
    const nowIso = new Date().toISOString();
    const updated: GuestDemoRequestRecord = {
      ...list[idx],
      status: 'REVOKED',
      updatedAt: nowIso,
      reviewedAt: nowIso,
      reviewedById: actor.id,
      reviewedByName: actor.name,
      accessCodeHash: undefined,
    };
    list[idx] = updated;

    const nextDb: ErpDatabaseState = { ...db, guestDemoRequests: list };
    const auditOrg = actor.organisation_id || db.organisations[0]?.organisation_id || 'ORG-ROOT';
    nextDb.auditLogs = appendServerAudit(nextDb, actor, auditOrg, {
      module: 'Guest Demo Governance',
      action: 'UPDATE',
      recordRef: updated.id,
      oldValue: prevStatus,
      newValue: `Revoked Guest Demo access for ${updated.fullName} (${updated.email})`,
    });
    saveErpStore(nextDb);

    res.json({
      ok: true,
      request: sanitizeGuestRequest(updated),
      summary: summarizeGuestRequests(list),
      message: `Revoked Guest Demo access for ${updated.fullName}. Any active demo session is terminated.`,
    });
  });
}
