import crypto from 'node:crypto';
import type { ErpDatabaseState, ErpUser } from '../src/types/erp.ts';
import type {
  EmailAuditEvent,
  EmailNotificationRule,
  EmailRecipient,
  EmailSenderIdentity,
  EmailSignatureRecord,
  EmailTemplateCategory,
  EmailTemplateRecord,
  EnterpriseEmailStoreState,
} from '../src/types/enterpriseEmail.ts';
import {
  escapeHtml,
  htmlToPlainText,
  isValidEmailAddress,
  normalizeEmailAddress,
  sanitizeEmailHtml,
  sanitizeSafeUrl,
} from './emailSanitizer.ts';
import { dispatchRealEmail, getEmailProviderDiagnostics } from './emailProvider.ts';
import { mirrorEmailRowToPostgres } from './emailPgSync.ts';

export class EmailGuardError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'EmailGuardError';
  }
}

export function createEmptyEmailState(): EnterpriseEmailStoreState {
  return {
    mailboxes: [],
    senderIdentities: [],
    messages: [],
    drafts: [],
    attachments: [],
    templates: [],
    signatures: [],
    contacts: [],
    scheduledJobs: [],
    notificationRules: [],
    syncCheckpoints: [],
    auditEvents: [],
  };
}

export function ensureEmailState(db: ErpDatabaseState): EnterpriseEmailStoreState {
  if (!db.enterpriseEmail) {
    db.enterpriseEmail = createEmptyEmailState();
  }
  const s = db.enterpriseEmail;
  if (!Array.isArray(s.mailboxes)) s.mailboxes = [];
  if (!Array.isArray(s.senderIdentities)) s.senderIdentities = [];
  if (!Array.isArray(s.messages)) s.messages = [];
  if (!Array.isArray(s.drafts)) s.drafts = [];
  if (!Array.isArray(s.attachments)) s.attachments = [];
  if (!Array.isArray(s.templates)) s.templates = [];
  if (!Array.isArray(s.signatures)) s.signatures = [];
  if (!Array.isArray(s.contacts)) s.contacts = [];
  if (!Array.isArray(s.scheduledJobs)) s.scheduledJobs = [];
  if (!Array.isArray(s.notificationRules)) s.notificationRules = [];
  if (!Array.isArray(s.syncCheckpoints)) s.syncCheckpoints = [];
  if (!Array.isArray(s.auditEvents)) s.auditEvents = [];
  return s;
}

export function generateEmailId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
}

export function generateRfcMessageId(domain = 'dharmendra-erp.local'): string {
  const safeDom = domain.replace(/[^a-zA-Z0-9.-]/g, '').toLowerCase() || 'dharmendra-erp.local';
  return `<${crypto.randomUUID()}@${safeDom}>`;
}

export function appendEmailAudit(
  db: ErpDatabaseState,
  params: {
    orgId: string;
    actor: Pick<ErpUser, 'id' | 'name' | 'email'>;
    action: EmailAuditEvent['action'];
    targetId?: string;
    summary: string;
    metadata?: Record<string, string | number | boolean | null>;
  }
): EmailAuditEvent {
  const state = ensureEmailState(db);
  const event: EmailAuditEvent = {
    id: generateEmailId('emaud'),
    organisation_id: params.orgId,
    actorUserId: params.actor.id,
    actorName: params.actor.name,
    actorEmail: params.actor.email || undefined,
    action: params.action,
    targetId: params.targetId,
    summary: params.summary.slice(0, 400),
    metadata: params.metadata,
    createdAt: new Date().toISOString(),
  };
  state.auditEvents.unshift(event);
  if (state.auditEvents.length > 2500) {
    state.auditEvents = state.auditEvents.slice(0, 2500);
  }
  void mirrorEmailRowToPostgres('email_audit_events', {
    id: event.id,
    organisation_id: event.organisation_id,
    actor_user_id: event.actorUserId,
    actor_name: event.actorName,
    actor_email: event.actorEmail ?? null,
    action: event.action,
    target_id: event.targetId ?? null,
    summary: event.summary,
    metadata: event.metadata ?? {},
    created_at: event.createdAt,
  });
  return event;
}

const DEFAULT_TEMPLATES_CATALOG: Array<{
  slug: string;
  name: string;
  category: EmailTemplateCategory;
  subjectTemplate: string;
  bodyHtmlTemplate: string;
  variables: string[];
}> = [
  {
    slug: 'general-business',
    name: 'General Business Communication',
    category: 'GENERAL',
    subjectTemplate: '{{subject}} — {{organisation_name}}',
    bodyHtmlTemplate:
      '<p>Dear {{recipient_name}},</p><p>Please find our update regarding <strong>{{reference_no}}</strong>.</p><p>{{message_body}}</p><p>Kindly reply to this email if you need any clarification.</p><p>Best regards,<br/>{{sender_name}}</p>',
    variables: ['subject', 'organisation_name', 'recipient_name', 'reference_no', 'message_body', 'sender_name'],
  },
  {
    slug: 'po-dispatch',
    name: 'Purchase Order Dispatch to Vendor',
    category: 'PROCUREMENT',
    subjectTemplate: 'Purchase Order {{po_number}} — {{organisation_name}}',
    bodyHtmlTemplate:
      '<p>Dear {{vendor_name}},</p><p>Please find attached Purchase Order <strong>{{po_number}}</strong> issued by {{organisation_name}}.</p><p><strong>Expected Delivery Date:</strong> {{delivery_date}}<br/><strong>Delivery Location:</strong> {{plant_address}}</p><p>Kindly confirm order acceptance, dispatch schedule, Certificate of Analysis (CoA), and E-Way Bill details upon shipment.</p><p>Regards,<br/>{{sender_name}}</p>',
    variables: ['po_number', 'organisation_name', 'vendor_name', 'delivery_date', 'plant_address', 'sender_name'],
  },
  {
    slug: 'warehouse-grn-alert',
    name: 'Warehouse Material Receipt / Shortage Alert',
    category: 'WAREHOUSE',
    subjectTemplate: 'Warehouse Alert: {{reference_no}} — {{organisation_name}}',
    bodyHtmlTemplate:
      '<p>Hello Team,</p><p>This is a notification regarding material movement / stock status for <strong>{{reference_no}}</strong>.</p><p><strong>Material:</strong> {{material_name}}<br/><strong>Batch / Lot:</strong> {{batch_no}}<br/><strong>Quantity:</strong> {{quantity}}</p><p>Please take necessary action inside SAP WM / ERP workspace.</p>',
    variables: ['reference_no', 'organisation_name', 'material_name', 'batch_no', 'quantity'],
  },
  {
    slug: 'qa-deviation-capa',
    name: 'QA Deviation / CAPA Assignment',
    category: 'QUALITY_ASSURANCE',
    subjectTemplate: '[QA ACTION] {{reference_no}} — Investigation / CAPA Required',
    bodyHtmlTemplate:
      '<p>Dear {{recipient_name}},</p><p>A quality event <strong>{{reference_no}}</strong> has been logged and assigned for your review/action.</p><p><strong>Severity:</strong> {{severity}}<br/><strong>Due Date:</strong> {{due_date}}</p><p>Please complete your assessment and e-signature inside the QMS module within the specified timeline.</p>',
    variables: ['reference_no', 'recipient_name', 'severity', 'due_date'],
  },
  {
    slug: 'qc-oos-coa',
    name: 'QC Test / OOS / CoA Notification',
    category: 'QUALITY_CONTROL',
    subjectTemplate: '[QC LAB] {{reference_no}} — Status: {{status}}',
    bodyHtmlTemplate:
      '<p>Dear Team,</p><p>Laboratory inspection record <strong>{{reference_no}}</strong> (Batch: {{batch_no}}) is now marked <strong>{{status}}</strong>.</p><p>Please review the analytical results and initiate QA release or OOS investigation as applicable.</p>',
    variables: ['reference_no', 'batch_no', 'status'],
  },
  {
    slug: 'hr-official',
    name: 'HR Leave / Attendance / Policy Communication',
    category: 'HR',
    subjectTemplate: 'HR Notice: {{subject}}',
    bodyHtmlTemplate:
      '<p>Dear {{employee_name}},</p><p>This is an official communication from the Human Resources Department of {{organisation_name}}.</p><p>{{message_body}}</p><p>For questions, please contact HR.</p>',
    variables: ['subject', 'employee_name', 'organisation_name', 'message_body'],
  },
  {
    slug: 'finance-payment',
    name: 'Finance Invoice / Payment Advice',
    category: 'FINANCE',
    subjectTemplate: 'Payment Advice / Invoice Update — {{invoice_no}}',
    bodyHtmlTemplate:
      '<p>Dear {{party_name}},</p><p>We are writing regarding invoice/payment reference <strong>{{invoice_no}}</strong>.</p><p><strong>Amount:</strong> {{amount}}<br/><strong>Status:</strong> {{status}}</p><p>Please share confirmation or reach out to our Accounts team with any discrepancy.</p>',
    variables: ['invoice_no', 'party_name', 'amount', 'status'],
  },
  {
    slug: 'vendor-comm',
    name: 'Vendor Qualification / RFQ Follow-up',
    category: 'VENDOR',
    subjectTemplate: 'RFQ / Vendor Inquiry {{reference_no}} — {{organisation_name}}',
    bodyHtmlTemplate:
      '<p>Dear {{vendor_name}},</p><p>Please submit your quotation and technical compliance sheets for reference <strong>{{reference_no}}</strong> by <strong>{{due_date}}</strong>.</p>',
    variables: ['reference_no', 'organisation_name', 'vendor_name', 'due_date'],
  },
  {
    slug: 'customer-comm',
    name: 'Customer Dispatch / Service Update',
    category: 'CUSTOMER',
    subjectTemplate: 'Order Update {{so_number}} — {{organisation_name}}',
    bodyHtmlTemplate:
      '<p>Dear {{customer_name}},</p><p>Your sales order <strong>{{so_number}}</strong> has been updated to status <strong>{{status}}</strong>.</p><p>Thank you for doing business with {{organisation_name}}.</p>',
    variables: ['so_number', 'organisation_name', 'customer_name', 'status'],
  },
  {
    slug: 'mgmt-approval',
    name: 'Management Approval Request',
    category: 'MANAGEMENT_APPROVAL',
    subjectTemplate: '[APPROVAL REQUIRED] {{reference_no}} — {{title}}',
    bodyHtmlTemplate:
      '<p>Dear {{approver_name}},</p><p>Your electronic approval is requested for <strong>{{reference_no}}</strong> ({{title}}).</p><p>Please open the Dharmendra.ai Studio ERP workspace to review full supporting documents and execute your approval.</p>',
    variables: ['reference_no', 'title', 'approver_name'],
  },
  {
    slug: 'training-lms',
    name: 'Training Assignment / Overdue Reminder',
    category: 'TRAINING',
    subjectTemplate: '[LMS TRAINING] {{sop_number}} — Due {{due_date}}',
    bodyHtmlTemplate:
      '<p>Dear {{employee_name}},</p><p>Controlled document training for <strong>{{sop_number}}</strong> is assigned to your profile with due date <strong>{{due_date}}</strong>.</p><p>Please complete reading and assessment inside the LMS module before the deadline to remain compliant.</p>',
    variables: ['sop_number', 'due_date', 'employee_name'],
  },
  {
    slug: 'edms-sop-release',
    name: 'EDMS SOP Release / Revision Notice',
    category: 'DOCUMENT_CONTROL',
    subjectTemplate: '[EDMS] {{sop_number}} ({{version}}) — {{status}}',
    bodyHtmlTemplate:
      '<p>Dear Team,</p><p>Controlled document <strong>{{sop_number}}</strong> version <strong>{{version}}</strong> is now <strong>{{status}}</strong> (Effective Date: {{effective_date}}).</p><p>Please ensure superseded copies are withdrawn and assigned staff complete retraining.</p>',
    variables: ['sop_number', 'version', 'status', 'effective_date'],
  },
  {
    slug: 'system-alert',
    name: 'ERP System Notification',
    category: 'SYSTEM_NOTIFICATION',
    subjectTemplate: '[ERP SYSTEM] {{event_label}} — {{organisation_name}}',
    bodyHtmlTemplate:
      '<p>Automated notification from {{organisation_name}} ERP.</p><p><strong>Event:</strong> {{event_label}}<br/><strong>Reference:</strong> {{reference_no}}</p><p>{{message_body}}</p>',
    variables: ['event_label', 'organisation_name', 'reference_no', 'message_body'],
  },
];

const DEFAULT_NOTIFICATION_RULES: Array<{
  moduleKey: EmailNotificationRule['moduleKey'];
  eventKey: string;
  eventLabel: string;
  templateSlug: string;
  recipientRoles: string[];
}> = [
  { moduleKey: 'mm', eventKey: 'PR_APPROVAL', eventLabel: 'Purchase Requisition Approval', templateSlug: 'mgmt-approval', recipientRoles: ['PROCUREMENT_MANAGER', 'FINANCE_HEAD'] },
  { moduleKey: 'mm', eventKey: 'PO_DISPATCH', eventLabel: 'Purchase Order Dispatch', templateSlug: 'po-dispatch', recipientRoles: ['PROCUREMENT_OFFICER'] },
  { moduleKey: 'mm', eventKey: 'GRN_RECEIVED', eventLabel: 'GRN Material Receipt Notification', templateSlug: 'warehouse-grn-alert', recipientRoles: ['WAREHOUSE_OFFICER', 'QC_MANAGER'] },
  { moduleKey: 'wm', eventKey: 'STOCK_SHORTAGE', eventLabel: 'Stock Shortage & Reorder Alert', templateSlug: 'warehouse-grn-alert', recipientRoles: ['WAREHOUSE_MANAGER', 'PROCUREMENT_MANAGER'] },
  { moduleKey: 'wm', eventKey: 'DISPATCH_DONE', eventLabel: 'Material Dispatch Notification', templateSlug: 'customer-comm', recipientRoles: ['DISPATCH_OFFICER', 'SALES_MANAGER'] },
  { moduleKey: 'pp', eventKey: 'PROD_ORDER_APPROVED', eventLabel: 'Production Order Approval', templateSlug: 'mgmt-approval', recipientRoles: ['PRODUCTION_MANAGER'] },
  { moduleKey: 'pp', eventKey: 'BATCH_COMPLETED', eventLabel: 'Batch Completion Alert', templateSlug: 'system-alert', recipientRoles: ['QA_MANAGER', 'WAREHOUSE_MANAGER'] },
  { moduleKey: 'qm', eventKey: 'QC_OOS_ALERT', eventLabel: 'OOS Laboratory Alert', templateSlug: 'qc-oos-coa', recipientRoles: ['QC_HEAD', 'QA_HEAD'] },
  { moduleKey: 'qm', eventKey: 'DEVIATION_CAPA', eventLabel: 'Deviation / CAPA Assignment', templateSlug: 'qa-deviation-capa', recipientRoles: ['QA_MANAGER'] },
  { moduleKey: 'qm', eventKey: 'COA_BATCH_RELEASE', eventLabel: 'COA Approval & Batch Release', templateSlug: 'qc-oos-coa', recipientRoles: ['QA_HEAD', 'WAREHOUSE_MANAGER'] },
  { moduleKey: 'edms', eventKey: 'SOP_EFFECTIVE', eventLabel: 'New SOP Release / Revision', templateSlug: 'edms-sop-release', recipientRoles: ['QA_MANAGER', 'TRAINING_COORDINATOR'] },
  { moduleKey: 'lms', eventKey: 'TRAINING_ASSIGNED', eventLabel: 'Training Assignment / Overdue', templateSlug: 'training-lms', recipientRoles: ['HR_MANAGER'] },
  { moduleKey: 'hcm', eventKey: 'HR_LEAVE_PAYROLL', eventLabel: 'Leave Approval & Payroll Notice', templateSlug: 'hr-official', recipientRoles: ['HR_MANAGER'] },
  { moduleKey: 'fi', eventKey: 'FI_PAYMENT_INVOICE', eventLabel: 'Vendor Payment & Customer Invoice', templateSlug: 'finance-payment', recipientRoles: ['FINANCE_MANAGER'] },
];

export function ensureOrgEmailBootstrap(db: ErpDatabaseState, orgId: string, actor: ErpUser): void {
  const state = ensureEmailState(db);
  const now = new Date().toISOString();

  // Seed reusable system templates per org once (no fake emails/messages!)
  if (!state.templates.some((t) => t.organisation_id === orgId)) {
    for (const def of DEFAULT_TEMPLATES_CATALOG) {
      const tpl: EmailTemplateRecord = {
        id: `emtpl-${orgId.toLowerCase().replace(/[^a-z0-9]/g, '')}-${def.slug}`,
        organisation_id: orgId,
        name: def.name,
        category: def.category,
        subjectTemplate: def.subjectTemplate,
        bodyHtmlTemplate: def.bodyHtmlTemplate,
        bodyTextTemplate: htmlToPlainText(def.bodyHtmlTemplate),
        variables: def.variables,
        isSystemDefault: true,
        active: true,
        createdBy: 'SYSTEM',
        createdByName: 'ERP System',
        createdAt: now,
        updatedAt: now,
      };
      state.templates.push(tpl);
    }
  }

  // Seed configurable notification rules (default disabled until org admin turns on + configures provider)
  if (!state.notificationRules.some((r) => r.organisation_id === orgId)) {
    const orgSlug = orgId.toLowerCase().replace(/[^a-z0-9]/g, '');
    for (const def of DEFAULT_NOTIFICATION_RULES) {
      state.notificationRules.push({
        id: `emrule-${orgSlug}-${def.moduleKey}-${def.eventKey.toLowerCase()}`,
        organisation_id: orgId,
        moduleKey: def.moduleKey,
        eventKey: def.eventKey,
        eventLabel: def.eventLabel,
        enabled: false,
        templateId: `emtpl-${orgSlug}-${def.templateSlug}`,
        recipientRoles: def.recipientRoles,
        recipientEmails: [],
        includeRecordOwner: true,
        updatedBy: actor.name || 'SYSTEM',
        updatedAt: now,
      });
    }
  }

  // Ensure the logged-in user's own verified organisational email is registered as a personal identity
  const userEmail = normalizeEmailAddress(actor.email || '');
  if (userEmail && isValidEmailAddress(userEmail)) {
    const existing = state.senderIdentities.find(
      (i) => i.organisation_id === orgId && i.emailAddress === userEmail
    );
    if (!existing) {
      state.senderIdentities.push({
        id: generateEmailId('emid'),
        organisation_id: orgId,
        emailAddress: userEmail,
        displayName: actor.name || userEmail,
        identityType: 'PERSONAL',
        department: actor.department,
        authorizedUserIds: [actor.id],
        authorizedRoles: [],
        isDefaultForOwner: true,
        verified: true,
        active: true,
        createdBy: actor.id,
        createdAt: now,
        updatedAt: now,
      });
    } else if (!existing.authorizedUserIds.includes(actor.id) && existing.identityType === 'PERSONAL') {
      // Only link if the account itself actually owns that email
      if (normalizeEmailAddress(actor.email || '') === existing.emailAddress) {
        existing.authorizedUserIds.push(actor.id);
      }
    }
  }
}

/**
 * Returns ONLY sender identities strictly authorised for the authenticated user inside orgId.
 * Never invents or auto-authorises shared/departmental addresses.
 */
export function getAuthorizedSendersForUser(
  db: ErpDatabaseState,
  orgId: string,
  user: ErpUser
): EmailSenderIdentity[] {
  const state = ensureEmailState(db);
  const userEmail = normalizeEmailAddress(user.email || '');
  const list = state.senderIdentities.filter((ident) => {
    if (ident.organisation_id !== orgId || !ident.active || !ident.verified) return false;
    if (ident.authorizedUserIds.includes(user.id)) return true;
    if (ident.authorizedRoles.includes(user.roleTemplate)) return true;
    if (ident.identityType === 'PERSONAL' && userEmail && ident.emailAddress === userEmail) {
      return true;
    }
    return false;
  });

  // Sort so the user's own personal email is ALWAYS first (default sender)
  return list.sort((a, b) => {
    const aOwn = a.emailAddress === userEmail ? 0 : 1;
    const bOwn = b.emailAddress === userEmail ? 0 : 1;
    if (aOwn !== bOwn) return aOwn - bOwn;
    return a.emailAddress.localeCompare(b.emailAddress);
  });
}

export function assertAuthorizedSender(
  db: ErpDatabaseState,
  orgId: string,
  user: ErpUser,
  requestedFromAddress: string
): EmailSenderIdentity {
  const cleanFrom = normalizeEmailAddress(requestedFromAddress);
  if (!cleanFrom || !isValidEmailAddress(cleanFrom)) {
    throw new EmailGuardError(400, 'INVALID_SENDER', 'A valid authorised sender email address is required.');
  }
  const allowed = getAuthorizedSendersForUser(db, orgId, user);
  const matched = allowed.find((i) => i.emailAddress === cleanFrom);
  if (!matched) {
    appendEmailAudit(db, {
      orgId,
      actor: user,
      action: 'EMAIL_SENDER_DENIED',
      summary: `Blocked unauthorised sender address attempt: ${cleanFrom}`,
      metadata: { attemptedFrom: cleanFrom },
    });
    throw new EmailGuardError(
      403,
      'SENDER_NOT_AUTHORIZED',
      `You are not authorised to send emails from "${cleanFrom}". Select your verified email or an approved shared mailbox.`
    );
  }
  return matched;
}

export function validateAndDeduplicateRecipients(
  toRaw: unknown,
  ccRaw: unknown,
  bccRaw: unknown
): {
  to: EmailRecipient[];
  cc: EmailRecipient[];
  bcc: EmailRecipient[];
  duplicatesRemoved: number;
} {
  const seen = new Set<string>();
  let duplicatesRemoved = 0;

  const parseList = (raw: unknown, label: string): EmailRecipient[] => {
    if (!raw) return [];
    const arr = Array.isArray(raw) ? raw : [];
    const out: EmailRecipient[] = [];
    for (const item of arr) {
      const emailRaw =
        typeof item === 'string'
          ? item
          : item && typeof item === 'object'
            ? String((item as { email?: unknown }).email || '')
            : '';
      const email = normalizeEmailAddress(emailRaw);
      if (!email) continue;
      if (!isValidEmailAddress(email)) {
        throw new EmailGuardError(400, 'INVALID_RECIPIENT', `Invalid ${label} email address: "${emailRaw}".`);
      }
      if (seen.has(email)) {
        duplicatesRemoved++;
        continue;
      }
      seen.add(email);
      const obj = item && typeof item === 'object' ? (item as Partial<EmailRecipient>) : {};
      out.push({
        email,
        name: obj.name ? String(obj.name).trim().slice(0, 120) : undefined,
        source: obj.source || 'MANUAL',
        department: obj.department ? String(obj.department).slice(0, 80) : undefined,
        designation: obj.designation ? String(obj.designation).slice(0, 80) : undefined,
        organisationId: obj.organisationId ? String(obj.organisationId).slice(0, 60) : undefined,
      });
    }
    return out;
  };

  const to = parseList(toRaw, 'To');
  const cc = parseList(ccRaw, 'CC');
  const bcc = parseList(bccRaw, 'BCC');

  if (to.length === 0) {
    throw new EmailGuardError(400, 'RECIPIENT_REQUIRED', 'At least one valid "To" recipient is required.');
  }
  if (to.length + cc.length + bcc.length > 100) {
    throw new EmailGuardError(400, 'TOO_MANY_RECIPIENTS', 'Maximum 100 total recipients allowed per message.');
  }

  return { to, cc, bcc, duplicatesRemoved };
}

export function renderSignatureHtmlAndText(
  sig: Omit<EmailSignatureRecord, 'id' | 'organisation_id' | 'createdAt' | 'updatedAt' | 'renderedHtml' | 'renderedText'>
): { html: string; text: string } {
  const safeLogo = sig.logoUrl ? sanitizeSafeUrl(sig.logoUrl, false) : null;
  const safeSite = sig.website ? sanitizeSafeUrl(sig.website, false) : null;
  const showPhone = Boolean(sig.contactNumber && sig.includePhoneOnExternal);

  const html = [
    '<div style="margin-top:16px;padding-top:12px;border-top:1px solid #cbd5e1;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#334155;line-height:1.45;">',
    safeLogo
      ? `<div style="margin-bottom:6px;"><img src="${escapeHtml(safeLogo)}" alt="${escapeHtml(sig.organisationName)}" width="120" style="max-width:120px;" /></div>`
      : '',
    `<div style="font-weight:700;font-size:13px;color:#0f172a;">${escapeHtml(sig.employeeName)}</div>`,
    `<div>${escapeHtml(sig.designation)}${sig.department ? ` · ${escapeHtml(sig.department)}` : ''}</div>`,
    `<div style="font-weight:600;color:#0A6ED1;">${escapeHtml(sig.organisationName)}</div>`,
    `<div>Email: <a href="mailto:${escapeHtml(sig.officialEmail)}" style="color:#0A6ED1;">${escapeHtml(sig.officialEmail)}</a>${
      showPhone ? ` · Tel: ${escapeHtml(sig.contactNumber || '')}` : ''
    }</div>`,
    safeSite
      ? `<div>Web: <a href="${escapeHtml(safeSite)}" style="color:#0A6ED1;">${escapeHtml(sig.website || '')}</a></div>`
      : '',
    sig.address ? `<div style="color:#64748b;">${escapeHtml(sig.address)}</div>` : '',
    sig.disclaimer
      ? `<div style="margin-top:8px;font-size:10px;color:#64748b;line-height:1.35;">${escapeHtml(sig.disclaimer)}</div>`
      : '',
    '</div>',
  ]
    .filter(Boolean)
    .join('');

  const text = [
    '--',
    sig.employeeName,
    `${sig.designation}${sig.department ? ` | ${sig.department}` : ''}`,
    sig.organisationName,
    `Email: ${sig.officialEmail}${showPhone ? ` | Tel: ${sig.contactNumber}` : ''}`,
    ...(sig.website ? [`Web: ${sig.website}`] : []),
    ...(sig.address ? [sig.address] : []),
    ...(sig.disclaimer ? ['', sig.disclaimer] : []),
  ].join('\n');

  return { html: sanitizeEmailHtml(html), text };
}

export function applyTemplateVariables(
  templateStr: string,
  variables: Record<string, string | number | undefined>
): string {
  return String(templateStr || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    const val = variables[key];
    return val !== undefined ? escapeHtml(String(val)) : '';
  });
}

export function buildDirectoryContacts(
  db: ErpDatabaseState,
  orgId: string,
  user: ErpUser,
  queryRaw: string,
  canViewHr: boolean,
  canViewVendors: boolean,
  canViewCustomers: boolean
): EmailRecipient[] {
  const q = queryRaw.trim().toLowerCase();
  const seen = new Set<string>();
  const out: EmailRecipient[] = [];
  const push = (r: EmailRecipient) => {
    const email = normalizeEmailAddress(r.email);
    if (!email || !isValidEmailAddress(email) || seen.has(email)) return;
    if (
      q &&
      !email.includes(q) &&
      !(r.name || '').toLowerCase().includes(q) &&
      !(r.department || '').toLowerCase().includes(q) &&
      !(r.designation || '').toLowerCase().includes(q)
    ) {
      return;
    }
    seen.add(email);
    out.push({ ...r, email });
  };

  // Recently used & saved contacts (scoped strictly to user + org)
  const emailState = ensureEmailState(db);
  for (const c of emailState.contacts
    .filter((x) => x.organisation_id === orgId && x.ownerUserId === user.id)
    .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt))) {
    push({
      email: c.email,
      name: c.name,
      source: c.category === 'RECENT' ? 'RECENT' : 'CONTACT',
      department: c.department,
      designation: c.designation,
      organisationId: orgId,
    });
  }

  // Organisational employee directory (official work email only; no private phone/salary/personal data)
  if (canViewHr || user.isSuperAdmin || user.isSuperDeveloper) {
    for (const emp of db.employees.filter((e) => e.organisation_id === orgId && e.email)) {
      push({
        email: emp.email,
        name: emp.name,
        source: 'EMPLOYEE',
        department: emp.department,
        designation: emp.designation,
        organisationId: orgId,
      });
    }
  }
  // Always allow messaging active org colleague users (official email only)
  for (const u of db.users.filter((x) => x.organisation_id === orgId && x.status === 'ACTIVE' && x.email)) {
    push({
      email: u.email,
      name: u.name,
      source: 'EMPLOYEE',
      department: u.department,
      designation: u.roleTitle,
      organisationId: orgId,
    });
  }

  // Vendors
  if (canViewVendors || user.isSuperAdmin || user.isSuperDeveloper) {
    for (const v of db.vendors.filter((x) => x.organisation_id === orgId && x.email)) {
      push({
        email: v.email,
        name: v.name,
        source: 'VENDOR',
        department: 'Vendor',
        designation: v.code,
        organisationId: orgId,
      });
    }
  }

  // Customers
  if (canViewCustomers || user.isSuperAdmin || user.isSuperDeveloper) {
    for (const c of db.customers.filter((x) => x.organisation_id === orgId && x.email)) {
      push({
        email: c.email,
        name: c.name,
        source: 'CUSTOMER',
        department: 'Customer',
        designation: c.code,
        organisationId: orgId,
      });
    }
  }

  return out.slice(0, 80);
}

/**
 * Triggers an ERP workflow notification email honoring configured rules, tenant isolation,
 * template rendering, and real provider delivery status (never fakes Sent).
 */
export async function triggerErpWorkflowEmail(
  db: ErpDatabaseState,
  params: {
    orgId: string;
    moduleKey: EmailNotificationRule['moduleKey'];
    eventKey: string;
    docRef: string;
    title?: string;
    ownerEmail?: string;
    extraVariables?: Record<string, string | number | undefined>;
    actor: Pick<ErpUser, 'id' | 'name' | 'email'>;
  }
): Promise<{ triggered: boolean; status: string; messageId?: string; reason?: string }> {
  const state = ensureEmailState(db);
  const rule = state.notificationRules.find(
    (r) =>
      r.organisation_id === params.orgId &&
      r.moduleKey === params.moduleKey &&
      r.eventKey === params.eventKey
  );
  if (!rule || !rule.enabled) {
    return { triggered: false, status: 'RULE_DISABLED', reason: 'Notification rule is disabled or not configured.' };
  }

  const org = db.organisations.find((o) => o.organisation_id === params.orgId);
  const recipientSet = new Set<string>();
  for (const e of rule.recipientEmails) {
    const clean = normalizeEmailAddress(e);
    if (isValidEmailAddress(clean)) recipientSet.add(clean);
  }
  if (rule.includeRecordOwner && params.ownerEmail && isValidEmailAddress(params.ownerEmail)) {
    recipientSet.add(normalizeEmailAddress(params.ownerEmail));
  }
  for (const u of db.users.filter(
    (x) =>
      x.organisation_id === params.orgId &&
      x.status === 'ACTIVE' &&
      rule.recipientRoles.includes(x.roleTemplate) &&
      x.email
  )) {
    recipientSet.add(normalizeEmailAddress(u.email));
  }
  const toRecipients: EmailRecipient[] = Array.from(recipientSet).map((email) => ({
    email,
    source: 'CONTACT',
    organisationId: params.orgId,
  }));
  if (toRecipients.length === 0) {
    return { triggered: false, status: 'NO_RECIPIENTS', reason: 'No valid recipients matched rule.' };
  }

  const template = state.templates.find(
    (t) => t.id === rule.templateId && t.organisation_id === params.orgId && t.active
  );
  const vars: Record<string, string | number | undefined> = {
    organisation_name: org?.name || params.orgId,
    reference_no: params.docRef,
    title: params.title || rule.eventLabel,
    event_label: rule.eventLabel,
    sender_name: params.actor.name || 'ERP Notifications',
    ...params.extraVariables,
  };
  const subject = template
    ? applyTemplateVariables(template.subjectTemplate, vars)
    : `[${params.orgId}] ${rule.eventLabel}: ${params.docRef}`;
  const rawHtml = template
    ? applyTemplateVariables(template.bodyHtmlTemplate, vars)
    : `<p>ERP Event <strong>${escapeHtml(rule.eventLabel)}</strong> for reference <strong>${escapeHtml(params.docRef)}</strong>.</p>`;
  const bodyHtml = sanitizeEmailHtml(rawHtml);
  const bodyText = htmlToPlainText(bodyHtml);

  const diag = getEmailProviderDiagnostics();
  const senderIdent = state.senderIdentities.find(
    (i) =>
      i.organisation_id === params.orgId &&
      i.active &&
      i.verified &&
      rule.senderIdentityAddress &&
      i.emailAddress === normalizeEmailAddress(rule.senderIdentityAddress)
  );
  const fromAddress =
    senderIdent?.emailAddress ||
    normalizeEmailAddress(process.env.SMTP_FROM_EMAIL || process.env.GMAIL_USER_EMAIL || params.actor.email || 'noreply@invalid');
  const fromName = senderIdent?.displayName || org?.name || 'Dharmendra.ai Studio';
  const rfcMessageId = generateRfcMessageId();
  const idempotencyKey = `wf-${params.orgId}-${params.moduleKey}-${params.eventKey}-${params.docRef}-${Date.now()}`;

  const dispatch =
    diag.sendConfigured && isValidEmailAddress(fromAddress)
      ? await dispatchRealEmail({
          fromAddress,
          fromName,
          to: toRecipients,
          subject,
          bodyHtml,
          bodyText,
          rfcMessageId,
        })
      : {
          ok: false,
          provider: 'NONE' as const,
          status: 'PENDING_CONFIG' as const,
          errorCode: 'EMAIL_PROVIDER_NOT_CONFIGURED',
          errorMessage: 'Email provider is not configured on the server.',
        };

  const now = new Date().toISOString();
  const msgId = generateEmailId('emmsg');
  state.messages.unshift({
    id: msgId,
    organisation_id: params.orgId,
    threadId: generateEmailId('emthr'),
    folder: dispatch.ok ? 'SENT' : 'DRAFTS',
    direction: 'OUTBOUND',
    deliveryStatus: dispatch.status,
    fromAddress,
    fromName,
    authorizedSenderUserId: params.actor.id,
    toRecipients,
    ccRecipients: [],
    bccRecipients: [],
    subject,
    bodyHtml,
    bodyText,
    snippet: bodyText.slice(0, 160),
    providerMessageId: dispatch.providerMessageId,
    rfcMessageId,
    referencesHeaders: [],
    providerUsed: dispatch.provider,
    idempotencyKey,
    errorCode: dispatch.errorCode,
    errorMessage: dispatch.errorMessage,
    retryCount: 0,
    isRead: true,
    isStarred: false,
    isImportant: false,
    hasAttachments: false,
    attachments: [],
    labels: ['ERP_WORKFLOW', params.moduleKey.toUpperCase()],
    category: template?.category || 'SYSTEM_NOTIFICATION',
    linkedModule: params.moduleKey,
    linkedDocRef: params.docRef,
    sentAt: dispatch.ok ? now : undefined,
    createdAt: now,
    updatedAt: now,
  });

  appendEmailAudit(db, {
    orgId: params.orgId,
    actor: params.actor,
    action: 'EMAIL_WORKFLOW_TRIGGERED',
    targetId: msgId,
    summary: `ERP workflow email (${params.moduleKey.toUpperCase()} / ${params.eventKey}) for ${params.docRef} -> ${dispatch.status}`,
    metadata: { status: dispatch.status, recipients: toRecipients.length },
  });

  return {
    triggered: true,
    status: dispatch.status,
    messageId: msgId,
    reason: dispatch.errorMessage,
  };
}
