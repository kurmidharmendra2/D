import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  computePlanQuote,
  createDefaultPricingState,
  toPublicPricingPlan,
} from '../src/config/pricing.config.ts';
import type { ErpUser } from '../src/types/erp.ts';

interface TestReq extends Request {
  authUser?: ErpUser;
  isGuestSession?: boolean;
}

function makeUser(overrides: Partial<ErpUser> = {}): ErpUser {
  return {
    id: overrides.id || 'USR-TEST-1',
    organisation_id: overrides.organisation_id || 'ORG-PRICE-A',
    name: overrides.name || 'Test User',
    email: overrides.email || 'user@price-test.example.com',
    mobile: '9999999999',
    department: 'IT',
    roleTitle: overrides.roleTitle || 'Staff',
    roleTemplate: overrides.roleTemplate || 'USER',
    status: 'ACTIVE',
    isSuperAdmin: overrides.isSuperAdmin ?? false,
    isSuperDeveloper: overrides.isSuperDeveloper ?? false,
    roleLevelId: overrides.roleLevelId,
    passwordHash: 'test-hash',
    privileges: {},
    createdAt: new Date().toISOString(),
  } as unknown as ErpUser;
}

async function reqJson(
  baseUrl: string,
  method: string,
  route: string,
  user?: ErpUser | null,
  body?: unknown,
  guest = false
): Promise<{ status: number; data: Record<string, any> }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (user) headers['x-test-user'] = JSON.stringify(user);
  if (guest) headers['x-test-guest'] = '1';
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json()) as Record<string, any>;
  return { status: res.status, data };
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dapp-pricing-test-'));
  const prevDataDir = process.env.ERP_DATA_DIR;
  const prevDbUrl = process.env.DATABASE_URL;
  process.env.ERP_DATA_DIR = tmpDir;
  delete process.env.DATABASE_URL;

  const { initializeErpStore, getErpStoreSync, saveErpStore } = await import('./erpStore.ts');
  const { mountPricingRoutes } = await import('./pricingRoutes.ts');

  let server: http.Server | null = null;
  let passed = 0;
  const check = async (label: string, fn: () => void | Promise<void>) => {
    await fn();
    passed++;
    console.log(`PASS [${passed}]: ${label}`);
  };

  try {
    await initializeErpStore();

    // Seed two organisations so we can test tenant isolation
    const db0 = getErpStoreSync();
    saveErpStore({
      ...db0,
      organisations: [
        {
          organisation_id: 'ORG-PRICE-A',
          name: 'Alpha Test Org',
          industry: 'PHARMA',
          city: 'Mumbai',
          enabledModules: ['dashboard', 'admin'],
          createdAt: new Date().toISOString(),
        } as any,
        {
          organisation_id: 'ORG-PRICE-B',
          name: 'Beta Test Org',
          industry: 'CHEMICAL',
          city: 'Pune',
          enabledModules: ['dashboard', 'admin'],
          createdAt: new Date().toISOString(),
        } as any,
      ],
      pricingState: createDefaultPricingState(),
    });

    // 1. Unit tests for quote calculator & public DTO
    await check('Quote calculator handles cycles, extra users, storage, coupons & GST', () => {
      const ps = createDefaultPricingState();
      const basic = ps.plans.find((p) => p.code === 'BASIC')!;
      const quote = computePlanQuote({
        plan: basic,
        cycle: 'ANNUAL',
        userCount: 20, // 5 extra users * 299 * 12 = 17940
        storageGb: 60, // 10 extra GB * 18 * 12 = 2160
        extraModules: [ps.modulePrices[0]], // LIMS annual 24999
        coupon: {
          id: 'cpn-test',
          code: 'SAVE10',
          label: '10% Off',
          discountType: 'PERCENT',
          discountValue: 10,
          applicablePlanIds: [],
          applicableCycles: ['ANNUAL'],
          maxRedemptions: 10,
          usedCount: 0,
          minOrderAmount: 1000,
          validFrom: new Date(Date.now() - 86400_000).toISOString(),
          validUntil: new Date(Date.now() + 86400_000).toISOString(),
          isActive: true,
          showPublicly: true,
          updatedAt: new Date().toISOString(),
        },
        policies: { taxEnabled: true, taxPct: 18, pricesIncludeTax: false },
      });
      assert.equal(quote.extraUserCharge, 17940);
      assert.equal(quote.extraStorageCharge, 2160);
      assert.equal(quote.addonModulesCharge, 24999);
      assert.equal(quote.couponApplied, true);
      assert.equal(quote.subtotal, 49999 + 17940 + 2160 + 24999);
      assert.equal(quote.discountAmount, 9509.8);
      assert.equal(quote.totalAmount, Math.round(((quote.subtotal - quote.discountAmount) * 1.18) * 100) / 100);
    });

    await check('toPublicPricingPlan strips internalNotes', () => {
      const ps = createDefaultPricingState();
      const pub = toPublicPricingPlan(ps.plans[0]);
      assert.equal('internalNotes' in pub, false);
    });

    // Mount isolated express app
    const app = express();
    app.use(express.json());
    const router = express.Router();
    const requireAuth = (req: TestReq, res: Response, next: NextFunction) => {
      const raw = req.headers['x-test-user'];
      if (!raw || typeof raw !== 'string') {
        res.status(401).json({ ok: false, error: 'Authentication required.' });
        return;
      }
      req.authUser = JSON.parse(raw) as ErpUser;
      req.isGuestSession = req.headers['x-test-guest'] === '1';
      next();
    };
    mountPricingRoutes(router, { requireAuth });
    app.use('/api', router);

    server = app.listen(0);
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const rootUser = makeUser({
      id: 'USR-ROOT',
      organisation_id: 'ORG-PRICE-A',
      name: 'Root Owner',
      roleTemplate: 'SUPER_SUPER_DEVELOPER',
      isSuperAdmin: true,
      isSuperDeveloper: true,
      roleLevelId: 'L13_SUPER_SUPER_ADMIN',
    });
    const adminA = makeUser({
      id: 'USR-ADMIN-A',
      organisation_id: 'ORG-PRICE-A',
      name: 'Admin Alpha',
      roleTemplate: 'SUPER_ADMIN',
      isSuperAdmin: true,
      isSuperDeveloper: false,
      roleLevelId: 'L12_MD_CEO',
    });
    const staffUser = makeUser({
      id: 'USR-STAFF-A',
      organisation_id: 'ORG-PRICE-A',
      name: 'Staff Alpha',
      isSuperAdmin: false,
      isSuperDeveloper: false,
    });

    // 2. Public pricing endpoint & inquiry validation
    await check('Public /api/public/pricing exposes only active public plans with no secrets or overrides', async () => {
      const res = await reqJson(baseUrl, 'GET', '/api/public/pricing');
      assert.equal(res.status, 200);
      assert.equal(res.data.ok, true);
      assert.ok(Array.isArray(res.data.plans) && res.data.plans.length >= 4);
      assert.equal('orgOverrides' in res.data, false);
      assert.equal('subscriptions' in res.data, false);
      assert.equal('inquiries' in res.data, false);
      assert.ok(res.data.plans.every((p: any) => !('internalNotes' in p)));
    });

    await check('Public inquiry rejects invalid email and accepts valid submission', async () => {
      const bad = await reqJson(baseUrl, 'POST', '/api/public/pricing/inquiry', null, {
        fullName: 'A',
        organisation: 'Org',
        email: 'not-an-email',
      });
      assert.equal(bad.status, 400);

      const good = await reqJson(baseUrl, 'POST', '/api/public/pricing/inquiry', null, {
        inquiryType: 'SUBSCRIBE',
        planId: 'plan-professional',
        billingCycle: 'ANNUAL',
        fullName: 'Priya Buyer',
        organisation: 'Sunrise Pharma',
        email: 'priya@sunrisepharma.example.com',
        estimatedUsers: 45,
      });
      assert.equal(good.status, 201);
      assert.match(good.data.referenceId, /^PRQ-[A-F0-9]{6}$/);
    });

    // 3. RBAC enforcement (401 unauth, 403 non-root, 403 guest)
    await check('Unauthenticated, Staff, Guest, and standard Admin cannot mutate pricing', async () => {
      const unauth = await reqJson(baseUrl, 'POST', '/api/root-control/pricing/plans', null, { code: 'HACK', name: 'Hack' });
      assert.equal(unauth.status, 401);

      const staffMut = await reqJson(baseUrl, 'POST', '/api/root-control/pricing/plans', staffUser, { code: 'HACK', name: 'Hack' });
      assert.equal(staffMut.status, 403);

      const guestMut = await reqJson(baseUrl, 'POST', '/api/root-control/pricing/plans', rootUser, { code: 'HACK', name: 'Hack' }, true);
      assert.equal(guestMut.status, 403);

      const adminCreate = await reqJson(baseUrl, 'POST', '/api/root-control/pricing/plans', adminA, { code: 'HACK', name: 'Hack' });
      assert.equal(adminCreate.status, 403);

      const adminPolicy = await reqJson(baseUrl, 'PUT', '/api/root-control/pricing/policies', adminA, { taxPct: 0 });
      assert.equal(adminPolicy.status, 403);

      const adminCoupon = await reqJson(baseUrl, 'POST', '/api/root-control/pricing/coupons', adminA, { code: 'FREE100', label: 'Hack' });
      assert.equal(adminCoupon.status, 403);

      const adminOverride = await reqJson(baseUrl, 'PUT', '/api/root-control/pricing/org-overrides/ORG-PRICE-B', adminA, { customDiscountPct: 99 });
      assert.equal(adminOverride.status, 403);

      const staffOverview = await reqJson(baseUrl, 'GET', '/api/pricing/overview', staffUser);
      assert.equal(staffOverview.status, 403);
    });

    // 4. Super-Super Admin full CRUD + immutable audit log verification
    let createdPlanId = '';
    let createdSubId = '';
    await check('Super-Super Admin creates plan, coupon, org overrides, subscription, payment & writes audit logs', async () => {
      const beforeAudits = getErpStoreSync().auditLogs.length;

      const planRes = await reqJson(baseUrl, 'POST', '/api/root-control/pricing/plans', rootUser, {
        code: 'CUSTOM_LAB',
        name: 'Custom Lab Plan',
        tier: 'CUSTOMISED',
        monthlyPrice: 9999,
        quarterlyPrice: 28999,
        halfYearlyPrice: 55999,
        annualPrice: 99999,
        includedUsers: 25,
        maxUsers: 100,
        includedStorageGb: 100,
        maxStorageGb: 500,
        freeTrialDays: 21,
        internalNotes: 'SECRET INTERNAL MARGIN NOTE',
        isActive: true,
        isPublic: true,
      });
      assert.equal(planRes.status, 201);
      createdPlanId = planRes.data.plan.id;

      // Ensure new public plan appears dynamically on homepage API WITHOUT internalNotes
      const pubAfter = await reqJson(baseUrl, 'GET', '/api/public/pricing');
      const found = pubAfter.data.plans.find((p: any) => p.id === createdPlanId);
      assert.ok(found, 'Newly created public plan must appear on /api/public/pricing');
      assert.equal('internalNotes' in found, false);

      // Coupon (one public, one private)
      const cpnPub = await reqJson(baseUrl, 'POST', '/api/root-control/pricing/coupons', rootUser, {
        code: 'LAUNCH20',
        label: 'Launch 20% Off',
        discountType: 'PERCENT',
        discountValue: 20,
        isActive: true,
        showPublicly: true,
      });
      assert.equal(cpnPub.status, 201);

      const cpnPriv = await reqJson(baseUrl, 'POST', '/api/root-control/pricing/coupons', rootUser, {
        code: 'VIPSECRET50',
        label: 'Private VIP',
        discountType: 'PERCENT',
        discountValue: 50,
        isActive: true,
        showPublicly: false,
      });
      assert.equal(cpnPriv.status, 201);

      const pubCpnCheck = await reqJson(baseUrl, 'GET', '/api/public/pricing');
      assert.ok(pubCpnCheck.data.publicCoupons.some((c: any) => c.code === 'LAUNCH20'));
      assert.ok(!pubCpnCheck.data.publicCoupons.some((c: any) => c.code === 'VIPSECRET50'));

      // Org overrides for BOTH Org A and Org B
      const ovA = await reqJson(baseUrl, 'PUT', '/api/root-control/pricing/org-overrides/ORG-PRICE-A', rootUser, {
        planId: createdPlanId,
        customMonthlyPrice: 8000,
        customDiscountPct: 5,
        contractNotes: 'Org A Confidential Contract',
      });
      assert.equal(ovA.status, 200);

      const ovB = await reqJson(baseUrl, 'PUT', '/api/root-control/pricing/org-overrides/ORG-PRICE-B', rootUser, {
        planId: createdPlanId,
        customMonthlyPrice: 6500,
        customDiscountPct: 15,
        contractNotes: 'Org B Confidential Contract',
      });
      assert.equal(ovB.status, 200);

      // Subscription & payment for Org B
      const subB = await reqJson(baseUrl, 'POST', '/api/root-control/pricing/subscriptions', rootUser, {
        organisation_id: 'ORG-PRICE-B',
        planId: createdPlanId,
        billingCycle: 'ANNUAL',
        status: 'ACTIVE',
        userSeats: 25,
        storageGb: 100,
      });
      assert.equal(subB.status, 201);
      createdSubId = subB.data.subscription.id;

      const payB = await reqJson(baseUrl, 'POST', '/api/root-control/pricing/payments', rootUser, {
        subscriptionId: createdSubId,
        paymentMethod: 'RTGS',
        referenceNo: 'UTR-99999',
        status: 'PAID',
      });
      assert.equal(payB.status, 201);

      // Cannot delete a plan with active subscriptions
      const blockedDel = await reqJson(baseUrl, 'DELETE', `/api/root-control/pricing/plans/${createdPlanId}`, rootUser);
      assert.equal(blockedDel.status, 409);

      // Deactivating plan removes it from public homepage immediately
      const deact = await reqJson(baseUrl, 'PATCH', `/api/root-control/pricing/plans/${createdPlanId}/status`, rootUser, {
        isActive: false,
      });
      assert.equal(deact.status, 200);
      const pubAfterDeact = await reqJson(baseUrl, 'GET', '/api/public/pricing');
      assert.ok(!pubAfterDeact.data.plans.some((p: any) => p.id === createdPlanId));

      // Verify immutable audit logs recorded every mutation
      const afterAudits = getErpStoreSync().auditLogs;
      assert.ok(afterAudits.length >= beforeAudits + 7, 'Every pricing mutation must append an immutable audit log entry');
      assert.ok(afterAudits.some((a) => a.module === 'Pricing & Billing' && a.recordRef === createdPlanId));
    });

    // 5. Tenant isolation for Standard Admin read-only overview
    await check('Standard Admin A gets read-only overview strictly scoped to ORG-PRICE-A (zero Org B leakage)', async () => {
      const ov = await reqJson(baseUrl, 'GET', '/api/pricing/overview', adminA);
      assert.equal(ov.status, 200);
      assert.equal(ov.data.canEdit, false);
      assert.equal(ov.data.roleScope, 'ORG_ADMIN_READONLY');
      assert.equal(ov.data.pricingState.orgOverrides.length, 1);
      assert.equal(ov.data.pricingState.orgOverrides[0].organisation_id, 'ORG-PRICE-A');
      assert.equal(ov.data.pricingState.subscriptions.length, 0);
      assert.equal(ov.data.pricingState.payments.length, 0);
      assert.equal(ov.data.pricingState.coupons.length, 0);
      assert.equal(ov.data.pricingState.inquiries.length, 0);
    });

    // 6. Super-Super Admin deletes non-active plan after cancelling subscription
    await check('Super-Super Admin cancels subscription and deletes plan cleanly', async () => {
      const cancel = await reqJson(baseUrl, 'PUT', `/api/root-control/pricing/subscriptions/${createdSubId}`, rootUser, {
        status: 'CANCELLED',
      });
      assert.equal(cancel.status, 200);
      const del = await reqJson(baseUrl, 'DELETE', `/api/root-control/pricing/plans/${createdPlanId}`, rootUser);
      assert.equal(del.status, 200);
    });

    // 7. Static check confirming homepage removes Registered Organisations prefill
    await check('PublicHomepage & AuthPortal remove Registered Organisations auto-prefill directory', () => {
      const homeSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/erp/PublicHomepage.tsx'), 'utf8');
      const authSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/erp/AuthPortal.tsx'), 'utf8');
      const pricingSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/erp/PublicPricingSection.tsx'), 'utf8');

      assert.ok(!homeSrc.includes('Click to pre-fill sign-in'), 'PublicHomepage must not include click-to-prefill copy');
      assert.ok(!homeSrc.includes('Registered Organisations ('), 'PublicHomepage must not list registered organisations');
      assert.ok(!authSrc.includes('known-org-ids'), 'AuthPortal must not include org datalist autocomplete');
      assert.ok(!authSrc.includes("useState('ORG-DEMO')"), 'AuthPortal must not auto-populate ORG-DEMO');
      assert.ok(pricingSrc.includes('/api/public/pricing'), 'PublicPricingSection must fetch pricing dynamically from backend');
    });

    console.log(`\nALL ${passed} PRICING MANAGEMENT & SECURITY CHECKS PASSED.`);
  } finally {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    if (prevDataDir === undefined) delete process.env.ERP_DATA_DIR;
    else process.env.ERP_DATA_DIR = prevDataDir;
    if (prevDbUrl !== undefined) process.env.DATABASE_URL = prevDbUrl;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('PRICING TEST FAILED:', err);
  process.exit(1);
});
