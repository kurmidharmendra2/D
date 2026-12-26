import { createDemoSeedData } from './erpDemoSeed.ts';
import type {
  DemoIndustryKey,
  ErpDatabaseState,
  ModuleKey,
  OrganisationSchemaConfig,
} from '../types/erp.ts';

export interface DemoIndustryPresetMeta {
  key: DemoIndustryKey;
  orgId: string;
  label: string;
  shortLabel: string;
  orgName: string;
  industry: string;
  city: string;
  gstin: string;
  presetKey: NonNullable<OrganisationSchemaConfig['presetKey']>;
  summaryNote: string;
  defaultUoms: string[];
  featureFlags: NonNullable<OrganisationSchemaConfig['featureFlags']>;
  moduleLabels: Partial<Record<ModuleKey, string>>;
  fieldLabels: Record<string, string>;
  hiddenFields: string[];
  enabledModules: ModuleKey[];
  specializedModuleTitle: string;
  specializedModuleMode: NonNullable<OrganisationSchemaConfig['specializedModuleMode']>;
}

const ALL_CORE_MODULES: ModuleKey[] = [
  'dashboard',
  'e2e',
  'mm',
  'wm',
  'pp',
  'sd',
  'fi',
  'co',
  'qm',
  'pm',
  'plm',
  'ps',
  'gate',
  'hcm',
  'payroll',
  'training',
  'elog',
  'industry_ops',
  'my_rights',
  'admin',
];

export const DEMO_INDUSTRY_CATALOG: DemoIndustryPresetMeta[] = [
  {
    key: 'PHARMA',
    orgId: 'ORG-DEMO',
    label: 'Pharmaceutical & Life Sciences',
    shortLabel: 'Pharma & Life Sci',
    orgName: 'Aetheris LifeSciences & Manufacturing Ltd.',
    industry: 'Pharmaceuticals & Healthcare',
    city: 'Dewas Industrial Estate, MP',
    gstin: '23AABCA9812K1Z5',
    presetKey: 'PHARMA',
    summaryNote: 'Batch/A.R. No., Potency %, LOD %, eBMR, Analytical Balance Verification, CoA, Expiry Date',
    defaultUoms: ['kg', 'g', 'mg', 'L', 'Nos', 'Packs'],
    featureFlags: {
      showPotencyLodAr: true,
      showMfrBmr: true,
      showGmpTraining: true,
      showSkuBarcodes: false,
      showMultiWarehouse: true,
      showTimesheets: false,
      showJobWork: false,
      showColdChain: true,
      showPosSchemes: false,
      showSiteBoq: false,
      requireWeighingBalance: true,
      showEwayBill: true,
    },
    moduleLabels: {
      pp: 'Production Planning (MFR / BMR / BPR)',
      qm: 'Quality Management (QC Lab / COA / QA)',
      training: 'GMP & SOP Training',
      industry_ops: 'Stability & Pharmacovigilance',
    },
    fieldLabels: {
      batchNumber: 'Batch No.',
      arNumber: 'A.R. No.',
      formulaLabel: 'Master Formula Record (MFR)',
      qcStatus: 'Quarantine / QA Status',
    },
    hiddenFields: ['posSchemeCode', 'sprintVelocity', 'boqItemCode'],
    enabledModules: [...ALL_CORE_MODULES],
    specializedModuleTitle: 'Stability Studies & Pharmacovigilance',
    specializedModuleMode: 'PHARMA_STABILITY_PV',
  },
  {
    key: 'CHEMICAL',
    orgId: 'DEMO-CHEMICAL',
    label: 'Chemical & Agrochemicals',
    shortLabel: 'Chemical & Agro',
    orgName: 'Vindhya AgroChem & Speciality Solvents Ltd.',
    industry: 'Chemical & Agrochemicals',
    city: 'Ankleshwar GIDC, Gujarat',
    gstin: '24AAACV4109L1Z8',
    presetKey: 'PHARMA',
    summaryNote: 'CAS Code, Drum Lot No., Potency/Assay %, CoA, E-Way Bill',
    defaultUoms: ['kg', 'L', 'Drums', 'MT', 'KL'],
    featureFlags: {
      showPotencyLodAr: true,
      showMfrBmr: true,
      showGmpTraining: false,
      showSkuBarcodes: false,
      showMultiWarehouse: true,
      showTimesheets: false,
      showJobWork: false,
      showColdChain: false,
      showPosSchemes: false,
      showSiteBoq: false,
      requireWeighingBalance: true,
      showEwayBill: true,
    },
    moduleLabels: {
      wm: 'Tank, Drum & Solvent Store',
      pp: 'Reactor & Formulation Ops',
      qm: 'Assay Lab, CoA & QA',
      gate: 'Tanker Gate & E-Way Bill',
      industry_ops: 'HazMat & EHS Compliance',
    },
    fieldLabels: {
      batchNumber: 'Drum Lot No.',
      arNumber: 'CAS / A.R. Code',
      formulaLabel: 'Recipe / Batch Sheet',
      qcStatus: 'Assay / Release Status',
    },
    hiddenFields: ['posSchemeCode', 'sprintVelocity', 'boqItemCode'],
    enabledModules: [...ALL_CORE_MODULES],
    specializedModuleTitle: 'Reactor Safety, Assay & EHS Log',
    specializedModuleMode: 'PHARMA_STABILITY_PV',
  },
  {
    key: 'DISCRETE_MFG',
    orgId: 'DEMO-MFG',
    label: 'Discrete Manufacturing',
    shortLabel: 'Discrete Mfg',
    orgName: 'Bharat Precision Components Pvt. Ltd.',
    industry: 'Discrete Manufacturing',
    city: 'Chakan MIDC, Pune',
    gstin: '27AAACB7721Q1Z3',
    presetKey: 'MANUFACTURING',
    summaryNote: 'Part/Drawing No., Heat/Work Order No., BOM Revision, Platform Scale, Gate Pass',
    defaultUoms: ['Nos', 'Sets', 'kg', 'MT', 'Pcs'],
    featureFlags: {
      showPotencyLodAr: false,
      showMfrBmr: false,
      showGmpTraining: false,
      showSkuBarcodes: true,
      showMultiWarehouse: true,
      showTimesheets: false,
      showJobWork: true,
      showColdChain: false,
      showPosSchemes: false,
      showSiteBoq: false,
      requireWeighingBalance: true,
      showEwayBill: true,
    },
    moduleLabels: {
      wm: 'Raw, WIP & Tooling Store',
      pp: 'Shop Floor & Work Orders',
      qm: 'Dimensional & NDT Inspection',
      gate: 'Material Gate Pass & Weighbridge',
      industry_ops: 'PM & Calibration Logbook',
    },
    fieldLabels: {
      batchNumber: 'Heat / Work Order No.',
      formulaLabel: 'BOM Revision',
      qcStatus: 'Inspection Status',
    },
    hiddenFields: ['potencyPct', 'lodPct', 'arNumber', 'mfrCode'],
    enabledModules: [...ALL_CORE_MODULES],
    specializedModuleTitle: 'PM & Calibration Logbook',
    specializedModuleMode: 'MFG_PM_CALIBRATION',
  },
  {
    key: 'AUTOMOTIVE',
    orgId: 'DEMO-AUTO',
    label: 'Automotive & Engineering',
    shortLabel: 'Automotive',
    orgName: 'Deccan EV Drivetrain & Auto Systems Ltd.',
    industry: 'Automotive & Engineering',
    city: 'Sriperumbudur, Chennai',
    gstin: '33AAACD8814P1Z2',
    presetKey: 'MANUFACTURING',
    summaryNote: 'OEM Part No., Serial/Lot No., Assembly Order, Line-Side Kitting',
    defaultUoms: ['Nos', 'Assy', 'Kits', 'kg', 'Sets'],
    featureFlags: {
      showPotencyLodAr: false,
      showMfrBmr: false,
      showGmpTraining: false,
      showSkuBarcodes: true,
      showMultiWarehouse: true,
      showTimesheets: false,
      showJobWork: true,
      showColdChain: false,
      showPosSchemes: false,
      showSiteBoq: false,
      requireWeighingBalance: true,
      showEwayBill: true,
    },
    moduleLabels: {
      wm: 'Line-Side Kitting & Stores',
      pp: 'Assembly Orders & Routing',
      qm: 'IATF Quality & Mill Cert',
      industry_ops: 'Tooling, PM & Calibration',
    },
    fieldLabels: {
      batchNumber: 'Serial / Lot No.',
      formulaLabel: 'Engineering BOM',
      qcStatus: 'IATF Check Status',
    },
    hiddenFields: ['potencyPct', 'lodPct', 'arNumber', 'mfrCode'],
    enabledModules: [...ALL_CORE_MODULES],
    specializedModuleTitle: 'IATF Tooling & Calibration Logbook',
    specializedModuleMode: 'MFG_PM_CALIBRATION',
  },
  {
    key: 'FMCG_FOOD',
    orgId: 'DEMO-FMCG',
    label: 'FMCG & Food Processing',
    shortLabel: 'FMCG & Food',
    orgName: 'Annapurna Fresh Foods & Beverages Ltd.',
    industry: 'FMCG & Food Processing',
    city: 'Haridwar SIDCUL, Uttarakhand',
    gstin: '05AAACA6631N1Z7',
    presetKey: 'TRADING_FMCG',
    summaryNote: 'SKU Code, Batch/Lot Code, Checkweigher/Platform Scale, Expiry Date',
    defaultUoms: ['kg', 'Cases', 'Cartons', 'L', 'Packs'],
    featureFlags: {
      showPotencyLodAr: false,
      showMfrBmr: true,
      showGmpTraining: true,
      showSkuBarcodes: true,
      showMultiWarehouse: true,
      showTimesheets: false,
      showJobWork: false,
      showColdChain: true,
      showPosSchemes: true,
      showSiteBoq: false,
      requireWeighingBalance: true,
      showEwayBill: true,
    },
    moduleLabels: {
      wm: 'Ingredient & FG FEFO Store',
      pp: 'Processing & Bottling Lines',
      qm: 'FSSAI Lab & Sensory QC',
      training: 'Food Safety & Hygiene Training',
      industry_ops: 'Distributor Schemes & POS',
    },
    fieldLabels: {
      batchNumber: 'Batch / Lot Code',
      formulaLabel: 'Recipe / Pack Spec',
      qcStatus: 'FSSAI Release Status',
    },
    hiddenFields: ['potencyPct', 'lodPct', 'arNumber'],
    enabledModules: [...ALL_CORE_MODULES],
    specializedModuleTitle: 'FSSAI Compliance & Dealer Schemes',
    specializedModuleMode: 'RETAIL_POS_DEALER',
  },
  {
    key: 'RETAIL_ECOM',
    orgId: 'DEMO-RETAIL',
    label: 'Retail & E-Commerce',
    shortLabel: 'Retail & E-Com',
    orgName: 'Urban Loom Lifestyle & Retail Pvt. Ltd.',
    industry: 'Retail & E-Commerce',
    city: 'Bengaluru, Karnataka',
    gstin: '29AAACU2145R1Z1',
    presetKey: 'TRADING_FMCG',
    summaryNote: 'SKU/EAN Barcode, Style-Size, Store Replenishment (Potency/LOD & Balance Locks Hidden)',
    defaultUoms: ['Pcs', 'Box', 'Pairs', 'Sets'],
    featureFlags: {
      showPotencyLodAr: false,
      showMfrBmr: false,
      showGmpTraining: false,
      showSkuBarcodes: true,
      showMultiWarehouse: true,
      showTimesheets: false,
      showJobWork: false,
      showColdChain: false,
      showPosSchemes: true,
      showSiteBoq: false,
      requireWeighingBalance: false,
      showEwayBill: true,
    },
    moduleLabels: {
      wm: 'Store & Fulfillment Stock',
      sd: 'Omnichannel Orders & Returns',
      qm: 'Inward & Returns Check',
      industry_ops: 'Store POS & Promotions',
    },
    fieldLabels: {
      batchNumber: 'SKU / EAN Barcode',
      formulaLabel: 'Combo / Bundle Spec',
      qcStatus: 'Return / Check Status',
    },
    hiddenFields: ['potencyPct', 'lodPct', 'arNumber', 'mfrCode'],
    enabledModules: ALL_CORE_MODULES.filter((m) => m !== 'plm' && m !== 'pp'),
    specializedModuleTitle: 'Store POS, Promotions & Dealer Portal',
    specializedModuleMode: 'RETAIL_POS_DEALER',
  },
  {
    key: 'TRADING_WHOLESALE',
    orgId: 'DEMO-TRADE',
    label: 'Trading & Wholesale Distribution',
    shortLabel: 'Trading & Whsl',
    orgName: 'PrimeLink Global Trade & Distribution LLP',
    industry: 'Trading, Wholesale & Distribution',
    city: 'Navi Mumbai, Maharashtra',
    gstin: '27AAACP5543K1Z6',
    presetKey: 'TRADING_FMCG',
    summaryNote: 'Catalog Code, Carton/Box UoMs, Sales/Purchase Order (Potency/LOD Hidden)',
    defaultUoms: ['Carton', 'Box', 'Pcs', 'Dozen', 'Set'],
    featureFlags: {
      showPotencyLodAr: false,
      showMfrBmr: false,
      showGmpTraining: false,
      showSkuBarcodes: true,
      showMultiWarehouse: true,
      showTimesheets: false,
      showJobWork: false,
      showColdChain: false,
      showPosSchemes: true,
      showSiteBoq: false,
      requireWeighingBalance: false,
      showEwayBill: true,
    },
    moduleLabels: {
      wm: 'Multi-Warehouse & Catalog Stock',
      sd: 'Wholesale Orders & Billing',
      qm: 'Inward Verification',
      industry_ops: 'Dealer Schemes & Credit',
    },
    fieldLabels: {
      batchNumber: 'Catalog / Lot Code',
      formulaLabel: 'Pack / Bundle Spec',
      qcStatus: 'Inward Status',
    },
    hiddenFields: ['potencyPct', 'lodPct', 'arNumber', 'mfrCode'],
    enabledModules: ALL_CORE_MODULES.filter((m) => m !== 'plm'),
    specializedModuleTitle: 'Dealer Portal & Wholesale Schemes',
    specializedModuleMode: 'RETAIL_POS_DEALER',
  },
  {
    key: 'CONSTRUCTION',
    orgId: 'DEMO-CONST',
    label: 'Construction & Infrastructure',
    shortLabel: 'Construction',
    orgName: 'Shree InfraBuild Highways & Towers Ltd.',
    industry: 'Construction, Real Estate & Infrastructure',
    city: 'Gurugram, Haryana',
    gstin: '06AAACS9087H1Z4',
    presetKey: 'CONSTRUCTION',
    summaryNote: 'BOQ Code, Site Challan, Weighbridge Scale, Bags/MT/CFT UoMs',
    defaultUoms: ['Bags', 'MT', 'CFT', 'CUM', 'Sqft'],
    featureFlags: {
      showPotencyLodAr: false,
      showMfrBmr: false,
      showGmpTraining: false,
      showSkuBarcodes: false,
      showMultiWarehouse: true,
      showTimesheets: true,
      showJobWork: true,
      showColdChain: false,
      showPosSchemes: false,
      showSiteBoq: true,
      requireWeighingBalance: true,
      showEwayBill: true,
    },
    moduleLabels: {
      wm: 'Site Stores & Bulk Yards',
      pp: 'Concrete Mix & Site Execution',
      ps: 'Site CapEx, BOQ & WBS',
      gate: 'Weighbridge & Site Challan',
      industry_ops: 'Site Progress, BOQ & Billing',
    },
    fieldLabels: {
      batchNumber: 'BOQ / Site Lot No.',
      formulaLabel: 'BOQ / Mix Design',
      qcStatus: 'Cube / Lab Test Status',
    },
    hiddenFields: ['potencyPct', 'lodPct', 'arNumber', 'mfrCode'],
    enabledModules: [...ALL_CORE_MODULES],
    specializedModuleTitle: 'Site Progress, BOQ & Sub-Contractors',
    specializedModuleMode: 'CONSTRUCTION_BOQ_SITE',
  },
  {
    key: 'LOGISTICS_3PL',
    orgId: 'DEMO-LOGIS',
    label: 'Logistics, Supply Chain & 3PL',
    shortLabel: 'Logistics & 3PL',
    orgName: 'SwiftAxis Cold-Chain & 3PL Logistics Ltd.',
    industry: 'Logistics, Supply Chain & Warehousing',
    city: 'Bhiwandi Hub, Mumbai',
    gstin: '27AAACS3401M1Z9',
    presetKey: 'LOGISTICS_COLD_CHAIN',
    summaryNote: 'Consignment ID, Waybill/LR No., Weighbridge & Parcel Scale, E-Way Bill',
    defaultUoms: ['Pallet', 'Carton', 'kg', 'CBM', 'Trip'],
    featureFlags: {
      showPotencyLodAr: false,
      showMfrBmr: false,
      showGmpTraining: false,
      showSkuBarcodes: true,
      showMultiWarehouse: true,
      showTimesheets: false,
      showJobWork: false,
      showColdChain: true,
      showPosSchemes: false,
      showSiteBoq: false,
      requireWeighingBalance: true,
      showEwayBill: true,
    },
    moduleLabels: {
      wm: '3PL Hub, Pallets & Cold Bins',
      gate: 'Dock Gate, LR & E-Way Bill',
      sd: 'Consignments & Freight Billing',
      industry_ops: 'Fleet, Routes & Temp Logs',
    },
    fieldLabels: {
      batchNumber: 'Consignment / Waybill ID',
      formulaLabel: 'Pallet Load Spec',
      qcStatus: 'Dock Integrity Status',
    },
    hiddenFields: ['potencyPct', 'lodPct', 'arNumber', 'mfrCode'],
    enabledModules: ALL_CORE_MODULES.filter((m) => m !== 'plm'),
    specializedModuleTitle: 'Fleet, Routes & Cold-Storage Logs',
    specializedModuleMode: 'LOGISTICS_FLEET_COLDCHAIN',
  },
  {
    key: 'IT_SERVICES',
    orgId: 'DEMO-IT',
    label: 'IT, Software & Consulting Services',
    shortLabel: 'IT & Consulting',
    orgName: 'Kinetix Cloud & Digital Consulting Pvt. Ltd.',
    industry: 'Services, IT & Consulting',
    city: 'Hyderabad HITEC City, Telangana',
    gstin: '36AAACK5120B1Z5',
    presetKey: 'IT_SERVICES',
    summaryNote: 'Service/Deliverable ID, Sprint/Milestone, SOW/SLA, Man-Days/Hours',
    defaultUoms: ['Man-Days', 'Hours', 'Sprints', 'Licenses'],
    featureFlags: {
      showPotencyLodAr: false,
      showMfrBmr: false,
      showGmpTraining: false,
      showSkuBarcodes: false,
      showMultiWarehouse: false,
      showTimesheets: true,
      showJobWork: false,
      showColdChain: false,
      showPosSchemes: false,
      showSiteBoq: false,
      requireWeighingBalance: false,
      showEwayBill: false,
    },
    moduleLabels: {
      wm: 'IT Assets & Cloud Licenses',
      ps: 'Client Projects & Milestones',
      sd: 'SOW Contracts & Retainers',
      qm: 'QA Review & SLA Sign-off',
      training: 'LMS & Certifications',
      industry_ops: 'Sprints, SLA & Timesheets',
    },
    fieldLabels: {
      batchNumber: 'Deliverable / Sprint ID',
      formulaLabel: 'SOW / SLA Scope',
      qcStatus: 'UAT Acceptance Status',
    },
    hiddenFields: ['potencyPct', 'lodPct', 'arNumber', 'mfrCode', 'sealNumber', 'eWayBillNo'],
    enabledModules: ALL_CORE_MODULES.filter((m) => m !== 'pp' && m !== 'plm' && m !== 'pm'),
    specializedModuleTitle: 'Projects, Sprints, SLA & Timesheets',
    specializedModuleMode: 'IT_SPRINT_SLA',
  },
];

export function getDemoIndustryMeta(key?: string | null): DemoIndustryPresetMeta {
  const upper = String(key || 'PHARMA').toUpperCase();
  return DEMO_INDUSTRY_CATALOG.find((p) => p.key === upper) ?? DEMO_INDUSTRY_CATALOG[0];
}

function retagOrgIdDeep<T>(value: T, oldOrg: string, newOrg: string): T {
  if (Array.isArray(value)) {
    return value.map((item) => retagOrgIdDeep(item, oldOrg, newOrg)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === 'organisation_id' && v === oldOrg) {
        out[k] = newOrg;
      } else {
        out[k] = retagOrgIdDeep(v, oldOrg, newOrg);
      }
    }
    return out as T;
  }
  return value;
}

interface SectorSamplePack {
  stockBatches: ErpDatabaseState['stockBatches'];
  boms: ErpDatabaseState['boms'];
  productionOrders: ErpDatabaseState['productionOrders'];
  vendors: ErpDatabaseState['vendors'];
  customers: ErpDatabaseState['customers'];
  purchaseOrders: ErpDatabaseState['purchaseOrders'];
  salesOrders: ErpDatabaseState['salesOrders'];
  arInvoices: ErpDatabaseState['arInvoices'];
  qcLots: ErpDatabaseState['qcLots'];
  equipment: ErpDatabaseState['equipment'];
  weighingBalances: NonNullable<ErpDatabaseState['weighingBalances']>;
  dispensings: ErpDatabaseState['dispensings'];
  auditSummary: string;
}

function buildSectorPack(meta: DemoIndustryPresetMeta): SectorSamplePack | null {
  const o = meta.orgId;
  const now = '2026-12-20T09:00:00.000Z';

  switch (meta.key) {
    case 'PHARMA':
      return null; // Preserve original rich Pharma seed

    case 'CHEMICAL':
      return {
        vendors: [
          { id: 'ch-v1', organisation_id: o, code: 'VND-CHM-01', name: 'Gujarat Alkalies & Solvents Ltd.', category: 'API / Raw Material', gstin: '24AAACG1092M1Z1', email: 'sales@gasl.example', phone: '+91-265-2231100', rating: 95, onTimePct: 96, qualityScorePct: 97, paymentTerms: 'Net 30 Days', status: 'APPROVED' },
          { id: 'ch-v2', organisation_id: o, code: 'VND-DRM-02', name: 'Time Technoplast HDPE Drums', category: 'Packaging Material', gstin: '27AAACT8821K1Z4', email: 'orders@timetechno.example', phone: '+91-22-71119900', rating: 92, onTimePct: 94, qualityScorePct: 95, paymentTerms: 'Net 45 Days', status: 'APPROVED' },
        ],
        customers: [
          { id: 'ch-c1', organisation_id: o, code: 'CUS-AGRO-01', name: 'KisanShield CropCare India', city: 'Pune', gstin: '27AAACK4411D1Z8', email: 'procurement@kisanshield.example', creditLimit: 6500000, status: 'ACTIVE' },
        ],
        stockBatches: [
          { id: 'ch-b1', organisation_id: o, batchNumber: 'DRM-GLY-2612-01', materialCode: 'CAS-1071-83-6', materialName: 'Glyphosate Technical (95% Assay)', materialType: 'RM', storeType: 'SOLVENT_HAZ', binLocation: 'HAZ-A1-02', rackZone: 'SOLVENT-BAY', qty: 2400, uom: 'kg', reorderLevel: 800, unitCost: 410, receivedDate: '2026-11-18', mfgDate: '2026-11-01', expiryDate: '2028-10-31', qcStatus: 'UNRESTRICTED_USE', arNumber: 'COA-CHM-881', potencyPct: 95.4, lodPct: 0.4, containerCount: 12 },
          { id: 'ch-b2', organisation_id: o, batchNumber: 'DRM-IPA-2612-04', materialCode: 'CAS-67-63-0', materialName: 'Isopropyl Alcohol (IPA) 99.8%', materialType: 'RM', storeType: 'SOLVENT_HAZ', binLocation: 'HAZ-B2-05', rackZone: 'FLAMMABLE-ZONE', qty: 1800, uom: 'L', reorderLevel: 600, unitCost: 98, receivedDate: '2026-12-01', mfgDate: '2026-11-20', expiryDate: '2028-11-19', qcStatus: 'UNRESTRICTED_USE', arNumber: 'COA-CHM-894', potencyPct: 99.8, lodPct: 0.1, containerCount: 9 },
          { id: 'ch-b3', organisation_id: o, batchNumber: 'PM-HDPE-200L-19', materialCode: 'PM-DRM-200L', materialName: '200L UN-Approved HDPE Drum', materialType: 'PM', storeType: 'PM_STORE', binLocation: 'PM-D1-01', rackZone: 'DRUM-YARD', qty: 420, uom: 'Drums', reorderLevel: 100, unitCost: 1450, receivedDate: '2026-12-05', mfgDate: '2026-11-25', expiryDate: '2030-11-25', qcStatus: 'UNRESTRICTED_USE', containerCount: 20 },
        ],
        boms: [
          { id: 'ch-bom1', organisation_id: o, bomCode: 'REC-GLY-41SL', mfrCode: 'BS-CHM-041', productCode: 'FG-GLY-41SL', productName: 'Glyphosate 41% SL Herbicide (200L Drums)', batchSize: 1000, uom: 'L', version: '2.1', status: 'EFFECTIVE', origin: 'PRODUCTION', components: [{ materialCode: 'CAS-1071-83-6', materialName: 'Glyphosate Technical (95% Assay)', materialType: 'RM', qtyPerBatch: 432, uom: 'kg', isApi: true, potencyLodRequired: true, defaultPotencyPct: 95, defaultLodPct: 0.5 }, { materialCode: 'CAS-67-63-0', materialName: 'Isopropyl Alcohol (IPA) 99.8%', materialType: 'RM', qtyPerBatch: 180, uom: 'L' }, { materialCode: 'PM-DRM-200L', materialName: '200L UN-Approved HDPE Drum', materialType: 'PM', qtyPerBatch: 5, uom: 'Drums' }] },
        ],
        productionOrders: [
          { id: 'ch-po1', organisation_id: o, orderNumber: 'RBO-2026-112', productCode: 'FG-GLY-41SL', productName: 'Glyphosate 41% SL Herbicide (200L Drums)', bomCode: 'REC-GLY-41SL', mfrCode: 'BS-CHM-041', plannedQty: 1000, uom: 'L', batchNumber: 'CHM-2612-R1', equipmentId: 'ch-eq1', equipmentName: 'SS-316L Reactor R-104 (2KL)', sourceTrigger: 'MANUAL', status: 'IN_PRODUCTION', yieldPct: 98.5, scheduledDate: '2026-12-20' },
        ],
        purchaseOrders: [
          { id: 'ch-pur1', organisation_id: o, poNumber: 'PO-CHM-401', vendorId: 'ch-v1', vendorName: 'Gujarat Alkalies & Solvents Ltd.', materialCode: 'CAS-1071-83-6', materialName: 'Glyphosate Technical (95% Assay)', qty: 2000, uom: 'kg', unitPrice: 410, gstPct: 18, totalAmount: 967600, expectedDate: '2026-12-26', status: 'APPROVED', createdAt: now },
        ],
        salesOrders: [
          { id: 'ch-so1', organisation_id: o, soNumber: 'SO-CHM-309', customerId: 'ch-c1', customerName: 'KisanShield CropCare India', productCode: 'FG-GLY-41SL', productName: 'Glyphosate 41% SL Herbicide', qty: 1000, uom: 'L', unitPrice: 285, totalAmount: 336300, stockCheckResult: 'SUFFICIENT_STOCK', status: 'DISPATCHED', orderDate: '2026-12-18' },
        ],
        arInvoices: [
          { id: 'ch-ar1', organisation_id: o, invoiceNumber: 'INV-CHM-2026-091', soNumber: 'SO-CHM-309', challanNumber: 'DC-CHM-091', customerName: 'KisanShield CropCare India', customerGstin: '27AAACK4411D1Z8', taxableAmount: 285000, gstAmount: 51300, totalReceivable: 336300, dueDate: '2027-01-19', status: 'UNPAID' },
        ],
        qcLots: [
          { id: 'ch-qc1', organisation_id: o, lotNumber: 'ASSAY-2026-441', sourceType: 'WM_GRN', sourceRef: 'GRN-CHM-208', materialCode: 'CAS-1071-83-6', materialName: 'Glyphosate Technical (95% Assay)', batchNumber: 'DRM-GLY-2612-01', sampleQty: '250 g', arNumber: 'COA-CHM-881', potencyPct: 95.4, lodPct: 0.4, status: 'RELEASED', analystName: 'S. Kulkarni', coaNumber: 'COA-CHM-881', parameters: [{ name: 'Active Assay', specMin: 94.0, specMax: 96.5, unit: '%', observed: 95.4, passed: true }, { name: 'Moisture / LOD', specMin: 0.0, specMax: 0.8, unit: '%', observed: 0.4, passed: true }] },
        ],
        equipment: [
          { id: 'ch-eq1', organisation_id: o, equipmentCode: 'EQP-RCT-104', name: 'SS-316L Jacketed Reactor (2KL)', department: 'Synthesis', location: 'Synthesis Block A', assetCategory: 'MACHINE', dqStatus: 'PASSED', iqStatus: 'PASSED', oqStatus: 'PASSED', pqStatus: 'PASSED', qualificationDue: '2027-12-31', calibrationStatus: 'VALID', calibrationDue: '2027-06-30', pmFrequencyDays: 30, nextPmDate: '2027-01-15', operationalStatus: 'AVAILABLE' },
          { id: 'ch-eq2', organisation_id: o, equipmentCode: 'BAL-CHM-01', name: 'Flameproof Floor Weigh Scale (300kg)', department: 'Warehouse', location: 'Solvent Charging Bay', assetCategory: 'WEIGHING_BALANCE', dqStatus: 'PASSED', iqStatus: 'PASSED', oqStatus: 'PASSED', pqStatus: 'PASSED', qualificationDue: '2027-12-31', calibrationStatus: 'VALID', calibrationDue: '2027-08-31', pmFrequencyDays: 90, nextPmDate: '2027-02-01', operationalStatus: 'AVAILABLE' },
        ],
        weighingBalances: [
          { id: 'ch-wb1', organisation_id: o, balanceCode: 'BAL-CHM-01', equipmentId: 'ch-eq2', name: 'Flameproof Floor Weigh Scale (300kg)', presetKey: 'ESSAE_STANDARD', brand: 'Essae', connectionType: 'WEB_SERIAL_RS232', baudRate: 9600, dataBits: 8, parity: 'none', stopBits: 1, lineEnding: '\r\n', pollCommand: 'P', sampleFrame: 'ST,GS,+125.400kg', unstableIndicator: 'US', regexPattern: '([+-]?\\d+\\.\\d+)\\s*(kg|g|mg)', defaultUnit: 'kg', toleranceMode: 'PERCENT', toleranceValue: 1, active: true, updatedAt: now, updatedBy: 'System Demo' },
        ],
        dispensings: [],
        auditSummary: 'Chemical & Agrochemicals demo workspace loaded (CAS Codes, Drum Lots, Assay %, CoA, E-Way Bill)',
      };

    case 'DISCRETE_MFG':
      return {
        vendors: [
          { id: 'dm-v1', organisation_id: o, code: 'VND-STL-01', name: 'Bharat Forge & Alloy Steel Corp.', category: 'API / Raw Material', gstin: '27AAACB3100F1Z5', email: 'dispatch@bharatsteel.example', phone: '+91-20-67042500', rating: 96, onTimePct: 95, qualityScorePct: 98, paymentTerms: 'Net 30 Days', status: 'APPROVED' },
        ],
        customers: [
          { id: 'dm-c1', organisation_id: o, code: 'CUS-IND-01', name: 'Kirloskar Pneumatics Ltd.', city: 'Pune', gstin: '27AAACK9912A1Z9', email: 'buying@kirloskar-demo.example', creditLimit: 9000000, status: 'ACTIVE' },
        ],
        stockBatches: [
          { id: 'dm-b1', organisation_id: o, batchNumber: 'HT-EN24-9081', materialCode: 'DRW-GBX-104-R3', materialName: 'EN-24 Alloy Steel Forged Blank (Ø120mm)', materialType: 'RM', storeType: 'RM_STORE', binLocation: 'RACK-S2-04', rackZone: 'STEEL-YARD', qty: 480, uom: 'Nos', reorderLevel: 120, unitCost: 1850, receivedDate: '2026-12-02', mfgDate: '2026-11-20', expiryDate: '2035-11-20', qcStatus: 'UNRESTRICTED_USE', containerCount: 8 },
          { id: 'dm-b2', organisation_id: o, batchNumber: 'HT-BRG-6205-22', materialCode: 'PRT-BRG-6205ZZ', materialName: 'Deep Groove Ball Bearing 6205-ZZ', materialType: 'RM', storeType: 'RM_STORE', binLocation: 'BIN-C4-11', rackZone: 'STANDARD-PARTS', qty: 920, uom: 'Nos', reorderLevel: 250, unitCost: 260, receivedDate: '2026-12-04', mfgDate: '2026-10-15', expiryDate: '2035-10-15', qcStatus: 'UNRESTRICTED_USE', containerCount: 10 },
          { id: 'dm-b3', organisation_id: o, batchNumber: 'CRT-WD-2026-71', materialCode: 'PM-CRATE-6040', materialName: 'ISPM-15 Export Wooden Crate', materialType: 'PM', storeType: 'PM_STORE', binLocation: 'PACK-A1-03', rackZone: 'DISPATCH-PACK', qty: 180, uom: 'Nos', reorderLevel: 40, unitCost: 620, receivedDate: '2026-12-06', mfgDate: '2026-12-01', expiryDate: '2032-12-01', qcStatus: 'UNRESTRICTED_USE', containerCount: 6 },
        ],
        boms: [
          { id: 'dm-bom1', organisation_id: o, bomCode: 'BOM-GBX-500-R3', productCode: 'FG-GBX-500', productName: 'CNC Helical Gearbox Housing Assy (Rev 3)', batchSize: 100, uom: 'Sets', version: '3.0', status: 'EFFECTIVE', origin: 'PRODUCTION', components: [{ materialCode: 'DRW-GBX-104-R3', materialName: 'EN-24 Alloy Steel Forged Blank (Ø120mm)', materialType: 'RM', qtyPerBatch: 100, uom: 'Nos' }, { materialCode: 'PRT-BRG-6205ZZ', materialName: 'Deep Groove Ball Bearing 6205-ZZ', materialType: 'RM', qtyPerBatch: 200, uom: 'Nos' }, { materialCode: 'PM-CRATE-6040', materialName: 'ISPM-15 Export Wooden Crate', materialType: 'PM', qtyPerBatch: 10, uom: 'Nos' }] },
        ],
        productionOrders: [
          { id: 'dm-po1', organisation_id: o, orderNumber: 'WO-2026-540', productCode: 'FG-GBX-500', productName: 'CNC Helical Gearbox Housing Assy (Rev 3)', bomCode: 'BOM-GBX-500-R3', plannedQty: 100, uom: 'Sets', batchNumber: 'HT-WO-540-A', equipmentId: 'dm-eq1', equipmentName: '5-Axis CNC VMC-850', sourceTrigger: 'MANUAL', status: 'IN_PRODUCTION', yieldPct: 99.0, scheduledDate: '2026-12-20' },
        ],
        purchaseOrders: [
          { id: 'dm-pur1', organisation_id: o, poNumber: 'PO-MFG-218', vendorId: 'dm-v1', vendorName: 'Bharat Forge & Alloy Steel Corp.', materialCode: 'DRW-GBX-104-R3', materialName: 'EN-24 Alloy Steel Forged Blank (Ø120mm)', qty: 300, uom: 'Nos', unitPrice: 1850, gstPct: 18, totalAmount: 654900, expectedDate: '2026-12-28', status: 'APPROVED', createdAt: now },
        ],
        salesOrders: [
          { id: 'dm-so1', organisation_id: o, soNumber: 'SO-MFG-711', customerId: 'dm-c1', customerName: 'Kirloskar Pneumatics Ltd.', productCode: 'FG-GBX-500', productName: 'CNC Helical Gearbox Housing Assy', qty: 60, uom: 'Sets', unitPrice: 14800, totalAmount: 1047840, stockCheckResult: 'SUFFICIENT_STOCK', status: 'CONFIRMED', orderDate: '2026-12-19' },
        ],
        arInvoices: [
          { id: 'dm-ar1', organisation_id: o, invoiceNumber: 'INV-MFG-2026-118', soNumber: 'SO-MFG-711', challanNumber: 'DC-MFG-118', customerName: 'Kirloskar Pneumatics Ltd.', customerGstin: '27AAACK9912A1Z9', taxableAmount: 888000, gstAmount: 159840, totalReceivable: 1047840, dueDate: '2027-01-20', status: 'UNPAID' },
        ],
        qcLots: [
          { id: 'dm-qc1', organisation_id: o, lotNumber: 'INSP-2026-302', sourceType: 'WM_GRN', sourceRef: 'GRN-MFG-109', materialCode: 'DRW-GBX-104-R3', materialName: 'EN-24 Alloy Steel Forged Blank (Ø120mm)', batchNumber: 'HT-EN24-9081', sampleQty: '2 Nos', status: 'RELEASED', analystName: 'M. Joshi', coaNumber: 'MTC-2026-302', parameters: [{ name: 'Outer Diameter', specMin: 119.85, specMax: 120.15, unit: 'mm', observed: 120.04, passed: true }, { name: 'Hardness', specMin: 248, specMax: 302, unit: 'HBW', observed: 272, passed: true }] },
        ],
        equipment: [
          { id: 'dm-eq1', organisation_id: o, equipmentCode: 'CNC-VMC-850', name: '5-Axis CNC Machining Center VMC-850', department: 'Machining', location: 'Machining Bay 2', assetCategory: 'MACHINE', dqStatus: 'PASSED', iqStatus: 'PASSED', oqStatus: 'PASSED', pqStatus: 'PASSED', qualificationDue: '2027-12-31', calibrationStatus: 'VALID', calibrationDue: '2027-05-15', pmFrequencyDays: 30, nextPmDate: '2027-01-10', operationalStatus: 'AVAILABLE' },
          { id: 'dm-eq2', organisation_id: o, equipmentCode: 'PLAT-SCL-02', name: 'Industrial Platform Scale (500kg)', department: 'Warehouse', location: 'Dispatch & Raw Store', assetCategory: 'WEIGHING_BALANCE', dqStatus: 'PASSED', iqStatus: 'PASSED', oqStatus: 'PASSED', pqStatus: 'PASSED', qualificationDue: '2027-12-31', calibrationStatus: 'VALID', calibrationDue: '2027-09-30', pmFrequencyDays: 90, nextPmDate: '2027-02-15', operationalStatus: 'AVAILABLE' },
        ],
        weighingBalances: [
          { id: 'dm-wb1', organisation_id: o, balanceCode: 'PLAT-SCL-02', equipmentId: 'dm-eq2', name: 'Industrial Platform Scale (500kg)', presetKey: 'ESSAE_STANDARD', brand: 'Essae', connectionType: 'WEB_SERIAL_RS232', baudRate: 9600, dataBits: 8, parity: 'none', stopBits: 1, lineEnding: '\r\n', pollCommand: 'P', sampleFrame: 'ST,GS,+48.500kg', unstableIndicator: 'US', regexPattern: '([+-]?\\d+\\.\\d+)\\s*(kg|g|mg)', defaultUnit: 'kg', toleranceMode: 'PERCENT', toleranceValue: 1, active: true, updatedAt: now, updatedBy: 'System Demo' },
        ],
        dispensings: [],
        auditSummary: 'Discrete Manufacturing demo workspace loaded (Part/Drawing No., Heat/Work Order, BOM Revision, Platform Scale)',
      };

    case 'AUTOMOTIVE':
      return {
        vendors: [
          { id: 'au-v1', organisation_id: o, code: 'VND-OEM-01', name: 'Brembo Brake Castings India', category: 'API / Raw Material', gstin: '27AAACB6620L1Z2', email: 'oem@brembo-demo.example', phone: '+91-2135-662100', rating: 98, onTimePct: 99, qualityScorePct: 99, paymentTerms: 'Net 30 Days', status: 'APPROVED' },
        ],
        customers: [
          { id: 'au-c1', organisation_id: o, code: 'CUS-OEM-01', name: 'Tata Passenger Electric Mobility', city: 'Pune', gstin: '24AAACT9102E1Z7', email: 'sqe@tpem-demo.example', creditLimit: 25000000, status: 'ACTIVE' },
        ],
        stockBatches: [
          { id: 'au-b1', organisation_id: o, batchNumber: 'SN-CAL-2612-88', materialCode: 'OEM-BRK-402A', materialName: 'Brake Caliper Casting (Dual-Piston LH)', materialType: 'RM', storeType: 'RM_STORE', binLocation: 'LINE-K1-02', rackZone: 'LINE-SIDE-KITTING', qty: 650, uom: 'Nos', reorderLevel: 200, unitCost: 2150, receivedDate: '2026-12-10', mfgDate: '2026-12-01', expiryDate: '2035-12-01', qcStatus: 'UNRESTRICTED_USE', containerCount: 13 },
          { id: 'au-b2', organisation_id: o, batchNumber: 'SN-PAD-2612-14', materialCode: 'OEM-PAD-CER9', materialName: 'Ceramic Brake Pad Kit (Low-Copper)', materialType: 'RM', storeType: 'RM_STORE', binLocation: 'LINE-K1-06', rackZone: 'LINE-SIDE-KITTING', qty: 1300, uom: 'Sets', reorderLevel: 400, unitCost: 680, receivedDate: '2026-12-11', mfgDate: '2026-12-03', expiryDate: '2032-12-03', qcStatus: 'UNRESTRICTED_USE', containerCount: 20 },
          { id: 'au-b3', organisation_id: o, batchNumber: 'PK-RET-PAL-09', materialCode: 'PM-DUN-BIN', materialName: 'Returnable ESD Kitting Tray', materialType: 'PM', storeType: 'PM_STORE', binLocation: 'PACK-A2-01', rackZone: 'KITTING-ZONE', qty: 300, uom: 'Nos', reorderLevel: 80, unitCost: 420, receivedDate: '2026-12-08', mfgDate: '2026-11-15', expiryDate: '2035-11-15', qcStatus: 'UNRESTRICTED_USE', containerCount: 10 },
        ],
        boms: [
          { id: 'au-bom1', organisation_id: o, bomCode: 'EBOM-BRK-CAL-EV', productCode: 'FG-CAL-EV90', productName: 'Brake Caliper Assembly (EV Platform)', batchSize: 100, uom: 'Assy', version: '4.2', status: 'EFFECTIVE', origin: 'PRODUCTION', components: [{ materialCode: 'OEM-BRK-402A', materialName: 'Brake Caliper Casting (Dual-Piston LH)', materialType: 'RM', qtyPerBatch: 100, uom: 'Nos' }, { materialCode: 'OEM-PAD-CER9', materialName: 'Ceramic Brake Pad Kit (Low-Copper)', materialType: 'RM', qtyPerBatch: 100, uom: 'Sets' }, { materialCode: 'PM-DUN-BIN', materialName: 'Returnable ESD Kitting Tray', materialType: 'PM', qtyPerBatch: 10, uom: 'Nos' }] },
        ],
        productionOrders: [
          { id: 'au-po1', organisation_id: o, orderNumber: 'ASM-2026-884', productCode: 'FG-CAL-EV90', productName: 'Brake Caliper Assembly (EV Platform)', bomCode: 'EBOM-BRK-CAL-EV', plannedQty: 100, uom: 'Assy', batchNumber: 'LOT-EV90-2612', equipmentId: 'au-eq1', equipmentName: 'Automated Torque Cell AT-04', sourceTrigger: 'MANUAL', status: 'IN_PRODUCTION', yieldPct: 99.5, scheduledDate: '2026-12-20' },
        ],
        purchaseOrders: [
          { id: 'au-pur1', organisation_id: o, poNumber: 'PO-AUTO-901', vendorId: 'au-v1', vendorName: 'Brembo Brake Castings India', materialCode: 'OEM-BRK-402A', materialName: 'Brake Caliper Casting (Dual-Piston LH)', qty: 500, uom: 'Nos', unitPrice: 2150, gstPct: 28, totalAmount: 1376000, expectedDate: '2026-12-27', status: 'APPROVED', createdAt: now },
        ],
        salesOrders: [
          { id: 'au-so1', organisation_id: o, soNumber: 'SO-AUTO-612', customerId: 'au-c1', customerName: 'Tata Passenger Electric Mobility', productCode: 'FG-CAL-EV90', productName: 'Brake Caliper Assembly (EV Platform)', qty: 200, uom: 'Assy', unitPrice: 5400, totalAmount: 1382400, stockCheckResult: 'SUFFICIENT_STOCK', status: 'CONFIRMED', orderDate: '2026-12-19' },
        ],
        arInvoices: [
          { id: 'au-ar1', organisation_id: o, invoiceNumber: 'INV-AUTO-2026-310', soNumber: 'SO-AUTO-612', challanNumber: 'DC-AUTO-310', customerName: 'Tata Passenger Electric Mobility', customerGstin: '24AAACT9102E1Z7', taxableAmount: 1080000, gstAmount: 302400, totalReceivable: 1382400, dueDate: '2027-01-19', status: 'UNPAID' },
        ],
        qcLots: [
          { id: 'au-qc1', organisation_id: o, lotNumber: 'IATF-2026-771', sourceType: 'WM_GRN', sourceRef: 'GRN-AUTO-509', materialCode: 'OEM-BRK-402A', materialName: 'Brake Caliper Casting (Dual-Piston LH)', batchNumber: 'SN-CAL-2612-88', sampleQty: '3 Nos', status: 'RELEASED', analystName: 'R. Subramanian', coaNumber: 'PPAP-2026-771', parameters: [{ name: 'CMM Bore Tolerance', specMin: 53.98, specMax: 54.02, unit: 'mm', observed: 54.01, passed: true }, { name: 'Leak Pressure Test', specMin: 120, specMax: 160, unit: 'bar', observed: 132, passed: true }] },
        ],
        equipment: [
          { id: 'au-eq1', organisation_id: o, equipmentCode: 'ASM-TORQ-04', name: 'Automated Nutrunner & Torque Cell AT-04', department: 'Assembly', location: 'EV Assembly Line 1', assetCategory: 'MACHINE', dqStatus: 'PASSED', iqStatus: 'PASSED', oqStatus: 'PASSED', pqStatus: 'PASSED', qualificationDue: '2027-12-31', calibrationStatus: 'VALID', calibrationDue: '2027-04-30', pmFrequencyDays: 30, nextPmDate: '2027-01-05', operationalStatus: 'AVAILABLE' },
          { id: 'au-eq2', organisation_id: o, equipmentCode: 'KIT-SCL-01', name: 'Line-Side Kitting Check Scale (60kg)', department: 'Kitting', location: 'Kitting Zone A', assetCategory: 'WEIGHING_BALANCE', dqStatus: 'PASSED', iqStatus: 'PASSED', oqStatus: 'PASSED', pqStatus: 'PASSED', qualificationDue: '2027-12-31', calibrationStatus: 'VALID', calibrationDue: '2027-07-31', pmFrequencyDays: 90, nextPmDate: '2027-01-28', operationalStatus: 'AVAILABLE' },
        ],
        weighingBalances: [
          { id: 'au-wb1', organisation_id: o, balanceCode: 'KIT-SCL-01', equipmentId: 'au-eq2', name: 'Line-Side Kitting Check Scale (60kg)', presetKey: 'OHAUS_STANDARD', brand: 'Ohaus', connectionType: 'WEB_SERIAL_RS232', baudRate: 9600, dataBits: 8, parity: 'none', stopBits: 1, lineEnding: '\r\n', pollCommand: 'P', sampleFrame: '  18.420 kg  ', unstableIndicator: '?', regexPattern: '([+-]?\\d+\\.\\d+)\\s*(kg|g|mg)', defaultUnit: 'kg', toleranceMode: 'PERCENT', toleranceValue: 1, active: true, updatedAt: now, updatedBy: 'System Demo' },
        ],
        dispensings: [],
        auditSummary: 'Automotive & Engineering demo workspace loaded (OEM Part No., Serial/Lot No., Assembly Order, Line-Side Kitting)',
      };

    case 'FMCG_FOOD':
      return {
        vendors: [
          { id: 'fm-v1', organisation_id: o, code: 'VND-AGR-01', name: 'Sharbati Mills & Grain Co.', category: 'API / Raw Material', gstin: '05AAACS3112D1Z8', email: 'trade@sharbati.example', phone: '+91-1334-224100', rating: 95, onTimePct: 97, qualityScorePct: 96, paymentTerms: 'Net 15 Days', status: 'APPROVED' },
        ],
        customers: [
          { id: 'fm-c1', organisation_id: o, code: 'CUS-MT-01', name: 'Reliance Retail Smart Bazaar', city: 'New Delhi', gstin: '07AAACR5055K1Z1', email: 'fmcg@smartbazaar-demo.example', creditLimit: 12000000, status: 'ACTIVE' },
        ],
        stockBatches: [
          { id: 'fm-b1', organisation_id: o, batchNumber: 'LOT-WF-2612-03', materialCode: 'SKU-RM-FLOUR', materialName: 'Organic Whole Wheat Flour (FSSAI Grade)', materialType: 'RM', storeType: 'RM_STORE', binLocation: 'DRY-A1-04', rackZone: 'FOOD-GRADE-BAY', qty: 3500, uom: 'kg', reorderLevel: 1000, unitCost: 42, receivedDate: '2026-12-10', mfgDate: '2026-12-01', expiryDate: '2027-05-31', qcStatus: 'UNRESTRICTED_USE', containerCount: 70 },
          { id: 'fm-b2', organisation_id: o, batchNumber: 'LOT-OIL-2612-09', materialCode: 'SKU-RM-BUTTER', materialName: 'Refined Shea & Dairy Fat Blend', materialType: 'RM', storeType: 'COLD_STORAGE', binLocation: 'COLD-B2-01', rackZone: 'COLD-2-8C', qty: 900, uom: 'kg', reorderLevel: 300, unitCost: 195, receivedDate: '2026-12-12', mfgDate: '2026-12-05', expiryDate: '2027-06-04', qcStatus: 'UNRESTRICTED_USE', containerCount: 18 },
          { id: 'fm-b3', organisation_id: o, batchNumber: 'PM-WRAP-441', materialCode: 'SKU-PM-BOPP', materialName: 'Printed BOPP Laminate Roll (200g Pack)', materialType: 'PM', storeType: 'PM_STORE', binLocation: 'PM-R1-02', rackZone: 'PACK-LINE', qty: 1200, uom: 'Packs', reorderLevel: 300, unitCost: 14, receivedDate: '2026-12-08', mfgDate: '2026-11-28', expiryDate: '2028-11-28', qcStatus: 'UNRESTRICTED_USE', containerCount: 12 },
        ],
        boms: [
          { id: 'fm-bom1', organisation_id: o, bomCode: 'RCP-DIGEST-200', productCode: 'SKU-DIG-200G', productName: 'Whole Wheat Digestive Biscuit (200g Packs)', batchSize: 1000, uom: 'Packs', version: '1.8', status: 'EFFECTIVE', origin: 'PRODUCTION', components: [{ materialCode: 'SKU-RM-FLOUR', materialName: 'Organic Whole Wheat Flour (FSSAI Grade)', materialType: 'RM', qtyPerBatch: 140, uom: 'kg' }, { materialCode: 'SKU-RM-BUTTER', materialName: 'Refined Shea & Dairy Fat Blend', materialType: 'RM', qtyPerBatch: 45, uom: 'kg' }, { materialCode: 'SKU-PM-BOPP', materialName: 'Printed BOPP Laminate Roll (200g Pack)', materialType: 'PM', qtyPerBatch: 1000, uom: 'Packs' }] },
        ],
        productionOrders: [
          { id: 'fm-po1', organisation_id: o, orderNumber: 'FPR-2026-205', productCode: 'SKU-DIG-200G', productName: 'Whole Wheat Digestive Biscuit (200g Packs)', bomCode: 'RCP-DIGEST-200', plannedQty: 1000, uom: 'Packs', batchNumber: 'BB-2612-L2', equipmentId: 'fm-eq1', equipmentName: 'Rotary Oven & Flow-Wrap Line 2', sourceTrigger: 'MANUAL', status: 'IN_PRODUCTION', yieldPct: 99.1, scheduledDate: '2026-12-20' },
        ],
        purchaseOrders: [
          { id: 'fm-pur1', organisation_id: o, poNumber: 'PO-FMCG-331', vendorId: 'fm-v1', vendorName: 'Sharbati Mills & Grain Co.', materialCode: 'SKU-RM-FLOUR', materialName: 'Organic Whole Wheat Flour (FSSAI Grade)', qty: 5000, uom: 'kg', unitPrice: 42, gstPct: 5, totalAmount: 220500, expectedDate: '2026-12-24', status: 'APPROVED', createdAt: now },
        ],
        salesOrders: [
          { id: 'fm-so1', organisation_id: o, soNumber: 'SO-FMCG-410', customerId: 'fm-c1', customerName: 'Reliance Retail Smart Bazaar', productCode: 'SKU-DIG-200G', productName: 'Whole Wheat Digestive Biscuit (200g)', qty: 4000, uom: 'Packs', unitPrice: 38, totalAmount: 179360, stockCheckResult: 'SUFFICIENT_STOCK', status: 'DISPATCHED', orderDate: '2026-12-18' },
        ],
        arInvoices: [
          { id: 'fm-ar1', organisation_id: o, invoiceNumber: 'INV-FMCG-2026-508', soNumber: 'SO-FMCG-410', challanNumber: 'DC-FMCG-508', customerName: 'Reliance Retail Smart Bazaar', customerGstin: '07AAACR5055K1Z1', taxableAmount: 152000, gstAmount: 27360, totalReceivable: 179360, dueDate: '2027-01-12', status: 'UNPAID' },
        ],
        qcLots: [
          { id: 'fm-qc1', organisation_id: o, lotNumber: 'FSSAI-2026-198', sourceType: 'WM_GRN', sourceRef: 'GRN-FMCG-112', materialCode: 'SKU-RM-FLOUR', materialName: 'Organic Whole Wheat Flour (FSSAI Grade)', batchNumber: 'LOT-WF-2612-03', sampleQty: '500 g', status: 'RELEASED', analystName: 'N. Rawat', coaNumber: 'LAB-FOOD-198', parameters: [{ name: 'Moisture', specMin: 0, specMax: 12.0, unit: '%', observed: 10.6, passed: true }, { name: 'Total Plate Count', specMin: 0, specMax: 10000, unit: 'CFU/g', observed: 1200, passed: true }] },
        ],
        equipment: [
          { id: 'fm-eq1', organisation_id: o, equipmentCode: 'LINE-OVN-02', name: 'Rotary Tunnel Oven & Flow-Wrap Line 2', department: 'Production', location: 'Bakery Hall B', assetCategory: 'MACHINE', dqStatus: 'PASSED', iqStatus: 'PASSED', oqStatus: 'PASSED', pqStatus: 'PASSED', qualificationDue: '2027-12-31', calibrationStatus: 'VALID', calibrationDue: '2027-06-30', pmFrequencyDays: 30, nextPmDate: '2027-01-08', operationalStatus: 'AVAILABLE' },
          { id: 'fm-eq2', organisation_id: o, equipmentCode: 'CW-FMCG-01', name: 'Inline Checkweigher & Platform Scale', department: 'Packing', location: 'Packing Line 2', assetCategory: 'WEIGHING_BALANCE', dqStatus: 'PASSED', iqStatus: 'PASSED', oqStatus: 'PASSED', pqStatus: 'PASSED', qualificationDue: '2027-12-31', calibrationStatus: 'VALID', calibrationDue: '2027-08-15', pmFrequencyDays: 60, nextPmDate: '2027-01-22', operationalStatus: 'AVAILABLE' },
        ],
        weighingBalances: [
          { id: 'fm-wb1', organisation_id: o, balanceCode: 'CW-FMCG-01', equipmentId: 'fm-eq2', name: 'Inline Checkweigher & Platform Scale', presetKey: 'AVERY_WEIGH_TRONIX', brand: 'Avery Weigh-Tronix', connectionType: 'WEB_SERIAL_RS232', baudRate: 9600, dataBits: 8, parity: 'none', stopBits: 1, lineEnding: '\r\n', pollCommand: 'W', sampleFrame: '00200.4 g G', unstableIndicator: 'M', regexPattern: '([+-]?\\d+\\.\\d+)\\s*(kg|g|mg)', defaultUnit: 'g', toleranceMode: 'PERCENT', toleranceValue: 1.5, active: true, updatedAt: now, updatedBy: 'System Demo' },
        ],
        dispensings: [],
        auditSummary: 'FMCG & Food Processing demo workspace loaded (SKU Code, Batch/Lot Code, Checkweigher, Expiry Date)',
      };

    case 'RETAIL_ECOM':
      return {
        vendors: [
          { id: 'rt-v1', organisation_id: o, code: 'VND-APP-01', name: 'Jaipur Cotton Craft Apparel Pvt. Ltd.', category: 'Services', gstin: '08AAACJ5541B1Z2', email: 'vendor@jaipurcraft.example', phone: '+91-141-2789000', rating: 94, onTimePct: 95, qualityScorePct: 96, paymentTerms: 'Net 30 Days', status: 'APPROVED' },
        ],
        customers: [
          { id: 'rt-c1', organisation_id: o, code: 'CUS-ECO-01', name: 'Myntra Marketplace Fulfillment', city: 'Bengaluru', gstin: '29AAACM8819K1Z4', email: 'inbound@myntra-demo.example', creditLimit: 8000000, status: 'ACTIVE' },
        ],
        stockBatches: [
          { id: 'rt-b1', organisation_id: o, batchNumber: 'EAN-890123400101', materialCode: 'SKU-KRT-IND-M', materialName: 'Indigo Block-Print Cotton Kurta (Size M)', materialType: 'FG', storeType: 'FG_STORE', binLocation: 'AISLE-F2-B4', rackZone: 'APPAREL-FAST', qty: 420, uom: 'Pcs', reorderLevel: 80, unitCost: 590, receivedDate: '2026-12-10', mfgDate: '2026-12-01', expiryDate: '2030-12-01', qcStatus: 'UNRESTRICTED_USE', containerCount: 14 },
          { id: 'rt-b2', organisation_id: o, batchNumber: 'EAN-890123400205', materialCode: 'SKU-TWS-ANC-BLK', materialName: 'UrbanBeats ANC Wireless Earbuds (Black)', materialType: 'FG', storeType: 'FG_STORE', binLocation: 'ELEC-A1-09', rackZone: 'HIGH-VALUE-CAGE', qty: 260, uom: 'Box', reorderLevel: 60, unitCost: 1180, receivedDate: '2026-12-12', mfgDate: '2026-11-25', expiryDate: '2029-11-25', qcStatus: 'UNRESTRICTED_USE', containerCount: 13 },
          { id: 'rt-b3', organisation_id: o, batchNumber: 'EAN-890123400999', materialCode: 'PM-MAILER-KRFT', materialName: 'Tamper-Proof Kraft Shipping Mailer', materialType: 'PM', storeType: 'PM_STORE', binLocation: 'PACK-D1-01', rackZone: 'FULFILLMENT-PACK', qty: 2500, uom: 'Pcs', reorderLevel: 500, unitCost: 11, receivedDate: '2026-12-09', mfgDate: '2026-11-20', expiryDate: '2032-11-20', qcStatus: 'UNRESTRICTED_USE', containerCount: 25 },
        ],
        boms: [],
        productionOrders: [],
        purchaseOrders: [
          { id: 'rt-pur1', organisation_id: o, poNumber: 'PO-RET-502', vendorId: 'rt-v1', vendorName: 'Jaipur Cotton Craft Apparel Pvt. Ltd.', materialCode: 'SKU-KRT-IND-M', materialName: 'Indigo Block-Print Cotton Kurta (Size M)', qty: 600, uom: 'Pcs', unitPrice: 590, gstPct: 12, totalAmount: 396480, expectedDate: '2026-12-25', status: 'APPROVED', createdAt: now },
        ],
        salesOrders: [
          { id: 'rt-so1', organisation_id: o, soNumber: 'SO-ECOM-9914', customerId: 'rt-c1', customerName: 'Myntra Marketplace Fulfillment', productCode: 'SKU-KRT-IND-M', productName: 'Indigo Cotton Kurta (Size M)', qty: 180, uom: 'Pcs', unitPrice: 1299, totalAmount: 261878, stockCheckResult: 'SUFFICIENT_STOCK', status: 'DISPATCHED', orderDate: '2026-12-18' },
        ],
        arInvoices: [
          { id: 'rt-ar1', organisation_id: o, invoiceNumber: 'INV-RET-2026-881', soNumber: 'SO-ECOM-9914', challanNumber: 'DC-RET-881', customerName: 'Myntra Marketplace Fulfillment', customerGstin: '29AAACM8819K1Z4', taxableAmount: 233820, gstAmount: 28058, totalReceivable: 261878, dueDate: '2027-01-09', status: 'UNPAID' },
        ],
        qcLots: [
          { id: 'rt-qc1', organisation_id: o, lotNumber: 'RET-CHK-410', sourceType: 'WM_GRN', sourceRef: 'GRN-RET-202', materialCode: 'SKU-KRT-IND-M', materialName: 'Indigo Block-Print Cotton Kurta (Size M)', batchNumber: 'EAN-890123400101', sampleQty: '5 Pcs', status: 'RELEASED', analystName: 'P. Mehta', coaNumber: 'QCS-410', parameters: [{ name: 'EAN-13 Scan Accuracy', specMin: 99, specMax: 100, unit: '%', observed: 100, passed: true }, { name: 'Defect-Free Sample Rate', specMin: 98, specMax: 100, unit: '%', observed: 100, passed: true }] },
        ],
        equipment: [
          { id: 'rt-eq1', organisation_id: o, equipmentCode: 'POS-TERM-07', name: 'Cloud POS & Barcode Packing Station', department: 'Fulfillment', location: 'Store Replenishment Hub', assetCategory: 'UTILITY', dqStatus: 'PASSED', iqStatus: 'PASSED', oqStatus: 'PASSED', pqStatus: 'PASSED', qualificationDue: '2027-12-31', calibrationStatus: 'VALID', calibrationDue: '2027-12-31', pmFrequencyDays: 90, nextPmDate: '2027-03-01', operationalStatus: 'AVAILABLE' },
        ],
        weighingBalances: [],
        dispensings: [],
        auditSummary: 'Retail & E-Commerce demo workspace loaded (SKU/EAN Barcode, Style-Size, Store Replenishment; Potency/LOD & Balance Locks hidden)',
      };

    case 'TRADING_WHOLESALE':
      return {
        vendors: [
          { id: 'tr-v1', organisation_id: o, code: 'VND-WHL-01', name: 'Lumino Electronics Mfg. Pvt. Ltd.', category: 'Services', gstin: '27AAACL2209R1Z3', email: 'trade@lumino.example', phone: '+91-22-44901100', rating: 93, onTimePct: 92, qualityScorePct: 95, paymentTerms: 'Net 45 Days', status: 'APPROVED' },
        ],
        customers: [
          { id: 'tr-c1', organisation_id: o, code: 'CUS-DLR-01', name: 'Metro Electricals & Hardware Distributors', city: 'Mumbai', gstin: '27AAACM1104C1Z6', email: 'orders@metroelec-demo.example', creditLimit: 7500000, status: 'ACTIVE' },
        ],
        stockBatches: [
          { id: 'tr-b1', organisation_id: o, batchNumber: 'CAT-LED-2612-A', materialCode: 'CAT-LED-18W-CW', materialName: '18W Slim LED Panel Light (20 Pcs/Carton)', materialType: 'FG', storeType: 'FG_STORE', binLocation: 'WH-B2-14', rackZone: 'BULK-CARTON', qty: 320, uom: 'Carton', reorderLevel: 80, unitCost: 3400, receivedDate: '2026-12-07', mfgDate: '2026-11-28', expiryDate: '2030-11-28', qcStatus: 'UNRESTRICTED_USE', containerCount: 16 },
          { id: 'tr-b2', organisation_id: o, batchNumber: 'CAT-CAB-2612-B', materialCode: 'CAT-WIRE-25MM', materialName: 'FRLS Copper Cable 2.5 sqmm (10 Box/Case)', materialType: 'FG', storeType: 'FG_STORE', binLocation: 'WH-C1-08', rackZone: 'FAST-MOVING', qty: 185, uom: 'Box', reorderLevel: 50, unitCost: 1920, receivedDate: '2026-12-09', mfgDate: '2026-12-01', expiryDate: '2032-12-01', qcStatus: 'UNRESTRICTED_USE', containerCount: 19 },
        ],
        boms: [],
        productionOrders: [],
        purchaseOrders: [
          { id: 'tr-pur1', organisation_id: o, poNumber: 'PO-TRD-611', vendorId: 'tr-v1', vendorName: 'Lumino Electronics Mfg. Pvt. Ltd.', materialCode: 'CAT-LED-18W-CW', materialName: '18W Slim LED Panel Light (20 Pcs/Carton)', qty: 200, uom: 'Carton', unitPrice: 3400, gstPct: 18, totalAmount: 802400, expectedDate: '2026-12-26', status: 'APPROVED', createdAt: now },
        ],
        salesOrders: [
          { id: 'tr-so1', organisation_id: o, soNumber: 'SO-TRD-705', customerId: 'tr-c1', customerName: 'Metro Electricals & Hardware Distributors', productCode: 'CAT-LED-18W-CW', productName: '18W Slim LED Panel Light (Carton)', qty: 90, uom: 'Carton', unitPrice: 4250, totalAmount: 451350, stockCheckResult: 'SUFFICIENT_STOCK', status: 'DISPATCHED', orderDate: '2026-12-18' },
        ],
        arInvoices: [
          { id: 'tr-ar1', organisation_id: o, invoiceNumber: 'INV-TRD-2026-615', soNumber: 'SO-TRD-705', challanNumber: 'DC-TRD-615', customerName: 'Metro Electricals & Hardware Distributors', customerGstin: '27AAACM1104C1Z6', taxableAmount: 382500, gstAmount: 68850, totalReceivable: 451350, dueDate: '2027-01-31', status: 'UNPAID' },
        ],
        qcLots: [
          { id: 'tr-qc1', organisation_id: o, lotNumber: 'INW-TRD-108', sourceType: 'WM_GRN', sourceRef: 'GRN-TRD-404', materialCode: 'CAT-LED-18W-CW', materialName: '18W Slim LED Panel Light (20 Pcs/Carton)', batchNumber: 'CAT-LED-2612-A', sampleQty: '2 Cartons', status: 'RELEASED', analystName: 'A. Pawar', coaNumber: 'IVC-108', parameters: [{ name: 'Carton Unit Count', specMin: 20, specMax: 20, unit: 'Pcs', observed: 20, passed: true }] },
        ],
        equipment: [
          { id: 'tr-eq1', organisation_id: o, equipmentCode: 'FLT-TRD-02', name: 'Electric Reach Truck (2 Ton)', department: 'Warehouse', location: 'Wholesale Hub A', assetCategory: 'UTILITY', dqStatus: 'PASSED', iqStatus: 'PASSED', oqStatus: 'PASSED', pqStatus: 'PASSED', qualificationDue: '2027-12-31', calibrationStatus: 'VALID', calibrationDue: '2027-10-31', pmFrequencyDays: 60, nextPmDate: '2027-02-01', operationalStatus: 'AVAILABLE' },
        ],
        weighingBalances: [],
        dispensings: [],
        auditSummary: 'Trading & Wholesale Distribution demo workspace loaded (Catalog Code, Carton/Box UoMs; Potency/LOD hidden)',
      };

    case 'CONSTRUCTION':
      return {
        vendors: [
          { id: 'co-v1', organisation_id: o, code: 'VND-CEM-01', name: 'UltraTech Cement Institutional Supply', category: 'API / Raw Material', gstin: '06AAACU1129D1Z4', email: 'infra@ultratech-demo.example', phone: '+91-124-4569000', rating: 96, onTimePct: 95, qualityScorePct: 97, paymentTerms: 'Net 30 Days', status: 'APPROVED' },
        ],
        customers: [
          { id: 'co-c1', organisation_id: o, code: 'CUS-INF-01', name: 'NHAI Corridor Package IV (JV)', city: 'Gurugram', gstin: '06AAACN8801K1Z1', email: 'billing@nhai-jv-demo.example', creditLimit: 50000000, status: 'ACTIVE' },
        ],
        stockBatches: [
          { id: 'co-b1', organisation_id: o, batchNumber: 'CHLN-CEM-2612-11', materialCode: 'BOQ-CEM-OPC53', materialName: 'OPC 53 Grade Cement (50kg Bags)', materialType: 'RM', storeType: 'RM_STORE', binLocation: 'SITE-YARD-01', rackZone: 'COVERED-GODOWN', qty: 4200, uom: 'Bags', reorderLevel: 1000, unitCost: 375, receivedDate: '2026-12-14', mfgDate: '2026-12-08', expiryDate: '2027-03-08', qcStatus: 'UNRESTRICTED_USE', containerCount: 42 },
          { id: 'co-b2', organisation_id: o, batchNumber: 'HT-TMT-550D-44', materialCode: 'BOQ-STL-16MM', materialName: 'TMT Fe-550D Reinforcement Bar (16mm)', materialType: 'RM', storeType: 'RM_STORE', binLocation: 'STEEL-YARD-02', rackZone: 'OPEN-YARD', qty: 145, uom: 'MT', reorderLevel: 40, unitCost: 58500, receivedDate: '2026-12-11', mfgDate: '2026-11-30', expiryDate: '2035-11-30', qcStatus: 'UNRESTRICTED_USE', containerCount: 15 },
          { id: 'co-b3', organisation_id: o, batchNumber: 'AGG-20MM-2612', materialCode: 'BOQ-AGG-20MM', materialName: 'Crushed Granite Aggregate (20mm)', materialType: 'RM', storeType: 'RM_STORE', binLocation: 'HOPPER-BAY-3', rackZone: 'BATCHING-PLANT', qty: 1800, uom: 'CFT', reorderLevel: 500, unitCost: 62, receivedDate: '2026-12-13', mfgDate: '2026-12-12', expiryDate: '2035-12-12', qcStatus: 'UNRESTRICTED_USE', containerCount: 12 },
        ],
        boms: [
          { id: 'co-bom1', organisation_id: o, bomCode: 'MIX-M30-BOQ', productCode: 'FG-RCC-M30', productName: 'M30 Ready-Mix Structural Concrete (per 100 CFT)', batchSize: 100, uom: 'CFT', version: '1.2', status: 'EFFECTIVE', origin: 'PRODUCTION', components: [{ materialCode: 'BOQ-CEM-OPC53', materialName: 'OPC 53 Grade Cement (50kg Bags)', materialType: 'RM', qtyPerBatch: 24, uom: 'Bags' }, { materialCode: 'BOQ-AGG-20MM', materialName: 'Crushed Granite Aggregate (20mm)', materialType: 'RM', qtyPerBatch: 85, uom: 'CFT' }] },
        ],
        productionOrders: [
          { id: 'co-po1', organisation_id: o, orderNumber: 'SITE-POUR-2026-19', productCode: 'FG-RCC-M30', productName: 'M30 Ready-Mix Structural Concrete (Pier P-14)', bomCode: 'MIX-M30-BOQ', plannedQty: 300, uom: 'CFT', batchNumber: 'CUBE-M30-P14', equipmentId: 'co-eq1', equipmentName: 'Schwing Stetter Batching Plant CP30', sourceTrigger: 'MANUAL', status: 'IN_PRODUCTION', yieldPct: 98.2, scheduledDate: '2026-12-20' },
        ],
        purchaseOrders: [
          { id: 'co-pur1', organisation_id: o, poNumber: 'PO-SITE-812', vendorId: 'co-v1', vendorName: 'UltraTech Cement Institutional Supply', materialCode: 'BOQ-CEM-OPC53', materialName: 'OPC 53 Grade Cement (50kg Bags)', qty: 2000, uom: 'Bags', unitPrice: 375, gstPct: 28, totalAmount: 960000, expectedDate: '2026-12-23', status: 'APPROVED', createdAt: now },
        ],
        salesOrders: [
          { id: 'co-so1', organisation_id: o, soNumber: 'RA-BILL-2026-07', customerId: 'co-c1', customerName: 'NHAI Corridor Package IV (JV)', productCode: 'FG-RCC-M30', productName: 'Pier P-14 Concreting & Rebar Milestone', qty: 300, uom: 'CFT', unitPrice: 4850, totalAmount: 1716900, stockCheckResult: 'SUFFICIENT_STOCK', status: 'CONFIRMED', orderDate: '2026-12-19' },
        ],
        arInvoices: [
          { id: 'co-ar1', organisation_id: o, invoiceNumber: 'RA-INV-2026-07', soNumber: 'RA-BILL-2026-07', challanNumber: 'CHLN-SITE-07', customerName: 'NHAI Corridor Package IV (JV)', customerGstin: '06AAACN8801K1Z1', taxableAmount: 1455000, gstAmount: 261900, totalReceivable: 1716900, dueDate: '2027-01-30', status: 'UNPAID' },
        ],
        qcLots: [
          { id: 'co-qc1', organisation_id: o, lotNumber: 'CUBE-2026-711', sourceType: 'PP_FG_BMR', sourceRef: 'SITE-POUR-2026-19', materialCode: 'FG-RCC-M30', materialName: 'M30 Concrete Cube 28-Day Test', batchNumber: 'CUBE-M30-P14', sampleQty: '3 Cubes', status: 'RELEASED', analystName: 'V. Hooda', coaNumber: 'MTR-711', parameters: [{ name: 'Compressive Strength', specMin: 38.2, specMax: 55.0, unit: 'MPa', observed: 41.5, passed: true }, { name: 'Slump Value', specMin: 75, specMax: 125, unit: 'mm', observed: 110, passed: true }] },
        ],
        equipment: [
          { id: 'co-eq1', organisation_id: o, equipmentCode: 'BP-CP30-01', name: 'Batching Plant CP30 (30 m³/hr)', department: 'Site Operations', location: 'Site Yard Sector 42', assetCategory: 'MACHINE', dqStatus: 'PASSED', iqStatus: 'PASSED', oqStatus: 'PASSED', pqStatus: 'PASSED', qualificationDue: '2027-12-31', calibrationStatus: 'VALID', calibrationDue: '2027-05-31', pmFrequencyDays: 30, nextPmDate: '2027-01-12', operationalStatus: 'AVAILABLE' },
          { id: 'co-eq2', organisation_id: o, equipmentCode: 'WB-SITE-60T', name: 'Pitless Electronic Weighbridge (60 MT)', department: 'Gate & Logistics', location: 'Main Gate Yard', assetCategory: 'WEIGHING_BALANCE', dqStatus: 'PASSED', iqStatus: 'PASSED', oqStatus: 'PASSED', pqStatus: 'PASSED', qualificationDue: '2027-12-31', calibrationStatus: 'VALID', calibrationDue: '2027-09-15', pmFrequencyDays: 90, nextPmDate: '2027-02-10', operationalStatus: 'AVAILABLE' },
        ],
        weighingBalances: [
          { id: 'co-wb1', organisation_id: o, balanceCode: 'WB-SITE-60T', equipmentId: 'co-eq2', name: 'Pitless Electronic Weighbridge (60 MT)', presetKey: 'METTLER_TOLEDO_SICS', brand: 'Mettler Toledo', connectionType: 'WEB_SERIAL_RS232', baudRate: 9600, dataBits: 8, parity: 'none', stopBits: 1, lineEnding: '\r\n', pollCommand: 'SI', sampleFrame: 'S S 34250.0 kg', unstableIndicator: 'D', regexPattern: '([+-]?\\d+\\.\\d+)\\s*(kg|g|mg)', defaultUnit: 'kg', toleranceMode: 'PERCENT', toleranceValue: 0.5, active: true, updatedAt: now, updatedBy: 'System Demo' },
        ],
        dispensings: [],
        auditSummary: 'Construction & Infrastructure demo workspace loaded (BOQ Code, Site Challan, Weighbridge Scale, Bags/MT/CFT)',
      };

    case 'LOGISTICS_3PL':
      return {
        vendors: [
          { id: 'lg-v1', organisation_id: o, code: 'VND-FLT-01', name: 'BharatBenz Reefer Fleet Services', category: 'Services', gstin: '27AAACB9911M1Z2', email: 'fleet@reefer-demo.example', phone: '+91-22-61204400', rating: 96, onTimePct: 97, qualityScorePct: 98, paymentTerms: 'Net 30 Days', status: 'APPROVED' },
        ],
        customers: [
          { id: 'lg-c1', organisation_id: o, code: 'CUS-3PL-01', name: 'MediCold Bio-Logistics India', city: 'Navi Mumbai', gstin: '27AAACM5502K1Z8', email: 'dispatch@medicold-demo.example', creditLimit: 10000000, status: 'ACTIVE' },
        ],
        stockBatches: [
          { id: 'lg-b1', organisation_id: o, batchNumber: 'LR-88412-PAL01', materialCode: 'CNS-COLD-001', materialName: 'Temperature-Controlled Pallet (2–8°C)', materialType: 'RM', storeType: 'COLD_STORAGE', binLocation: 'DOCK-C2-03', rackZone: 'COLD-CHAMBER-2', qty: 140, uom: 'Pallet', reorderLevel: 20, unitCost: 4200, receivedDate: '2026-12-16', mfgDate: '2026-12-15', expiryDate: '2026-12-30', qcStatus: 'UNRESTRICTED_USE', containerCount: 14 },
          { id: 'lg-b2', organisation_id: o, batchNumber: 'LR-88490-EXP09', materialCode: 'CNS-DRY-044', materialName: 'Express E-Com Consolidation Cartons', materialType: 'PM', storeType: 'FG_STORE', binLocation: 'CROSS-DOCK-B4', rackZone: 'DISPATCH-BAY', qty: 620, uom: 'Carton', reorderLevel: 100, unitCost: 310, receivedDate: '2026-12-18', mfgDate: '2026-12-18', expiryDate: '2027-01-18', qcStatus: 'UNRESTRICTED_USE', containerCount: 31 },
        ],
        boms: [],
        productionOrders: [],
        purchaseOrders: [
          { id: 'lg-pur1', organisation_id: o, poNumber: 'PO-3PL-419', vendorId: 'lg-v1', vendorName: 'BharatBenz Reefer Fleet Services', materialCode: 'CNS-COLD-001', materialName: 'Dedicated Reefer Truck Contract (BOM–DEL)', qty: 10, uom: 'Trip', unitPrice: 68000, gstPct: 12, totalAmount: 761600, expectedDate: '2026-12-22', status: 'APPROVED', createdAt: now },
        ],
        salesOrders: [
          { id: 'lg-so1', organisation_id: o, soNumber: 'WB-2026-88412', customerId: 'lg-c1', customerName: 'MediCold Bio-Logistics India', productCode: 'CNS-COLD-001', productName: 'Cold-Chain Consignment (24 Pallets)', qty: 24, uom: 'Pallet', unitPrice: 5400, totalAmount: 152928, stockCheckResult: 'SUFFICIENT_STOCK', status: 'DISPATCHED', orderDate: '2026-12-18' },
        ],
        arInvoices: [
          { id: 'lg-ar1', organisation_id: o, invoiceNumber: 'FRT-2026-4412', soNumber: 'WB-2026-88412', challanNumber: 'LR-88412', customerName: 'MediCold Bio-Logistics India', customerGstin: '27AAACM5502K1Z8', taxableAmount: 129600, gstAmount: 23328, totalReceivable: 152928, dueDate: '2027-01-15', status: 'UNPAID' },
        ],
        qcLots: [
          { id: 'lg-qc1', organisation_id: o, lotNumber: 'DOCK-CHK-884', sourceType: 'WM_GRN', sourceRef: 'LR-88412-PAL01', materialCode: 'CNS-COLD-001', materialName: 'Cold-Chain Chamber Temperature & Seal Check', batchNumber: 'LR-88412-PAL01', sampleQty: '1 Chamber', status: 'RELEASED', analystName: 'D. Shinde', coaNumber: 'TCR-884', parameters: [{ name: 'Chamber Temp', specMin: 2.0, specMax: 8.0, unit: '°C', observed: 4.6, passed: true }, { name: 'Seal Integrity Score', specMin: 100, specMax: 100, unit: '%', observed: 100, passed: true }] },
        ],
        equipment: [
          { id: 'lg-eq1', organisation_id: o, equipmentCode: 'WB-DOCK-80T', name: 'Dock Weighbridge & Parcel Scale', department: 'Cross-Dock', location: 'Cross-Dock Gate 1', assetCategory: 'WEIGHING_BALANCE', dqStatus: 'PASSED', iqStatus: 'PASSED', oqStatus: 'PASSED', pqStatus: 'PASSED', qualificationDue: '2027-12-31', calibrationStatus: 'VALID', calibrationDue: '2027-10-01', pmFrequencyDays: 60, nextPmDate: '2027-01-25', operationalStatus: 'AVAILABLE' },
        ],
        weighingBalances: [
          { id: 'lg-wb1', organisation_id: o, balanceCode: 'WB-DOCK-80T', equipmentId: 'lg-eq1', name: 'Dock Weighbridge & Parcel Scale', presetKey: 'ESSAE_STANDARD', brand: 'Essae', connectionType: 'WEB_SERIAL_RS232', baudRate: 9600, dataBits: 8, parity: 'none', stopBits: 1, lineEnding: '\r\n', pollCommand: 'P', sampleFrame: 'ST,GS,+1425.000kg', unstableIndicator: 'US', regexPattern: '([+-]?\\d+\\.\\d+)\\s*(kg|g|mg)', defaultUnit: 'kg', toleranceMode: 'PERCENT', toleranceValue: 1, active: true, updatedAt: now, updatedBy: 'System Demo' },
        ],
        dispensings: [],
        auditSummary: 'Logistics & 3PL demo workspace loaded (Consignment ID, Waybill/LR No., Weighbridge & Parcel Scale, E-Way Bill)',
      };

    case 'IT_SERVICES':
      return {
        vendors: [
          { id: 'it-v1', organisation_id: o, code: 'VND-CLD-01', name: 'Google Cloud & SaaS Partner Network', category: 'Services', gstin: '36AAACG5501R1Z9', email: 'billing@cloud-demo.example', phone: '+91-40-67891100', rating: 99, onTimePct: 100, qualityScorePct: 99, paymentTerms: 'Net 30 Days', status: 'APPROVED' },
        ],
        customers: [
          { id: 'it-c1', organisation_id: o, code: 'CUS-ENT-01', name: 'FinEdge Banking Technologies Ltd.', city: 'Hyderabad', gstin: '36AAACF7741M1Z2', email: 'ap@finedge-demo.example', creditLimit: 20000000, status: 'ACTIVE' },
        ],
        stockBatches: [
          { id: 'it-b1', organisation_id: o, batchNumber: 'SOW-CLD-SPR08', materialCode: 'SRV-CLOUD-MIG', materialName: 'Cloud Infrastructure Migration & Kubernetes SOW', materialType: 'FG', storeType: 'FG_STORE', binLocation: 'TEAM-CLOUD-01', rackZone: 'ACTIVE-ENGAGEMENT', qty: 120, uom: 'Man-Days', reorderLevel: 20, unitCost: 18500, receivedDate: '2026-12-01', mfgDate: '2026-12-01', expiryDate: '2027-06-30', qcStatus: 'UNRESTRICTED_USE', containerCount: 1 },
          { id: 'it-b2', organisation_id: o, batchNumber: 'LIC-SEC-2027', materialCode: 'AST-EDR-LIC', materialName: 'Enterprise Endpoint Security Seat Licenses', materialType: 'RM', storeType: 'ENG_SPARES', binLocation: 'PORTAL-LIC-02', rackZone: 'SAAS-INVENTORY', qty: 250, uom: 'Licenses', reorderLevel: 50, unitCost: 2400, receivedDate: '2026-12-05', mfgDate: '2026-12-01', expiryDate: '2027-12-01', qcStatus: 'UNRESTRICTED_USE', containerCount: 1 },
        ],
        boms: [],
        productionOrders: [],
        purchaseOrders: [
          { id: 'it-pur1', organisation_id: o, poNumber: 'PO-IT-701', vendorId: 'it-v1', vendorName: 'Google Cloud & SaaS Partner Network', materialCode: 'AST-EDR-LIC', materialName: 'Annual Cloud Compute & Security Credits', qty: 200, uom: 'Licenses', unitPrice: 2400, gstPct: 18, totalAmount: 566400, expectedDate: '2026-12-28', status: 'APPROVED', createdAt: now },
        ],
        salesOrders: [
          { id: 'it-so1', organisation_id: o, soNumber: 'SOW-2026-114', customerId: 'it-c1', customerName: 'FinEdge Banking Technologies Ltd.', productCode: 'SRV-CLOUD-MIG', productName: 'Cloud Migration Sprint 8 & SLA Retainer', qty: 60, uom: 'Man-Days', unitPrice: 28000, totalAmount: 1982400, stockCheckResult: 'SUFFICIENT_STOCK', status: 'CONFIRMED', orderDate: '2026-12-19' },
        ],
        arInvoices: [
          { id: 'it-ar1', organisation_id: o, invoiceNumber: 'INV-IT-2026-214', soNumber: 'SOW-2026-114', challanNumber: 'DEL-SPR08-01', customerName: 'FinEdge Banking Technologies Ltd.', customerGstin: '36AAACF7741M1Z2', taxableAmount: 1680000, gstAmount: 302400, totalReceivable: 1982400, dueDate: '2027-01-20', status: 'UNPAID' },
        ],
        qcLots: [
          { id: 'it-qc1', organisation_id: o, lotNumber: 'UAT-SPR08-01', sourceType: 'PP_FG_BMR', sourceRef: 'SOW-2026-114', materialCode: 'SRV-CLOUD-MIG', materialName: 'Sprint 8 Deliverable UAT & Security Sign-Off', batchNumber: 'SOW-CLD-SPR08', sampleQty: '1 Release', status: 'RELEASED', analystName: 'K. Reddy', coaNumber: 'SLA-ACCEPT-08', parameters: [{ name: 'Uptime SLA', specMin: 99.95, specMax: 100, unit: '%', observed: 99.98, passed: true }, { name: 'Critical Vulnerabilities', specMin: 0, specMax: 0, unit: 'Count', observed: 0, passed: true }] },
        ],
        equipment: [],
        weighingBalances: [],
        dispensings: [],
        auditSummary: 'IT, Software & Consulting demo workspace loaded (Service/Deliverable ID, Sprint/Milestone, SOW/SLA, Man-Days; RM Dispensing, Balance & E-Way Bill hidden)',
      };
  }
}

export function buildDemoIndustryState(industryKey: DemoIndustryKey): ErpDatabaseState {
  const meta = getDemoIndustryMeta(industryKey);
  const base = createDemoSeedData();
  if (meta.key === 'PHARMA') {
    return {
      ...base,
      organisations: [
        {
          ...base.organisations[0],
          organisation_id: meta.orgId,
          name: meta.orgName,
          industry: meta.industry,
          city: meta.city,
          gstin: meta.gstin,
          enabledModules: [...meta.enabledModules],
          schemaConfig: {
            presetKey: meta.presetKey,
            moduleLabels: { ...meta.moduleLabels },
            fieldLabels: { ...meta.fieldLabels },
            hiddenFields: [...meta.hiddenFields],
            featureFlags: { ...meta.featureFlags },
            specializedModuleTitle: meta.specializedModuleTitle,
            specializedModuleMode: meta.specializedModuleMode,
          },
        },
      ],
    };
  }

  const retagged = retagOrgIdDeep(base, 'ORG-DEMO', meta.orgId);
  const pack = buildSectorPack(meta);
  if (!pack) return retagged;

  const po0 = pack.productionOrders[0];
  const so0 = pack.salesOrders[0];
  const pur0 = pack.purchaseOrders[0];
  const ar0 = pack.arInvoices[0];
  const qc0 = pack.qcLots[0];
  const batch0 = pack.stockBatches[0];
  const cust0 = pack.customers[0];
  const vend0 = pack.vendors[0];

  const isNonMfg =
    meta.key === 'IT_SERVICES' ||
    meta.key === 'RETAIL_ECOM' ||
    meta.key === 'TRADING_WHOLESALE' ||
    meta.key === 'LOGISTICS_3PL';

  const sectorBmrs: ErpDatabaseState['bmrs'] =
    isNonMfg || !po0
      ? []
      : [
          {
            id: `${meta.key.toLowerCase()}-bmr-1`,
            organisation_id: meta.orgId,
            bmrNumber: `BMR-${meta.key.slice(0, 3)}-2026-01`,
            productionOrderNo: po0.orderNumber,
            productName: po0.productName,
            batchNumber: po0.batchNumber,
            equipmentId: po0.equipmentId,
            lineCleared: true,
            lineClearanceBy: 'QA Lead (Demo)',
            theoreticalYield: po0.plannedQty,
            actualYield: Math.round((po0.plannedQty * po0.yieldPct) / 100),
            yieldPct: po0.yieldPct,
            status: 'COMPLETED',
            completedAt: '2026-12-19',
          },
          {
            id: `${meta.key.toLowerCase()}-bmr-2`,
            organisation_id: meta.orgId,
            bmrNumber: `BMR-${meta.key.slice(0, 3)}-2026-02`,
            productionOrderNo: `${po0.orderNumber}-P`,
            productName: po0.productName,
            batchNumber: `${po0.batchNumber}-R`,
            equipmentId: po0.equipmentId,
            lineCleared: true,
            lineClearanceBy: 'Supervisor (Demo)',
            theoreticalYield: po0.plannedQty,
            actualYield: Math.round((po0.plannedQty * Math.max(92, po0.yieldPct - 1.1)) / 100),
            yieldPct: Number(Math.max(92, po0.yieldPct - 1.1).toFixed(1)),
            status: 'COMPLETED',
            completedAt: '2026-12-16',
          },
        ];

  const o2cStages: ErpDatabaseState['e2eTraces'][number]['stages'] = [
    {
      key: 'sales_order',
      label: meta.key === 'IT_SERVICES' ? 'SOW / Contract' : meta.key === 'CONSTRUCTION' ? 'RA Bill / SO' : 'Sales Order',
      module: 'sd',
      status: 'COMPLETED',
      docRef: so0?.soNumber || 'SO-DEMO-01',
      detail: so0 ? `₹${so0.totalAmount.toLocaleString('en-IN')} confirmed` : 'Confirmed',
      updatedAt: '2026-12-18',
    },
    {
      key: 'mrp',
      label: isNonMfg ? 'Stock Check' : 'MRP Check',
      module: isNonMfg ? 'wm' : 'pp',
      status: 'COMPLETED',
      docRef: pack.boms[0]?.bomCode || batch0?.materialCode || 'AVL-CHECK',
      detail: isNonMfg ? 'Inventory verified available' : `Formula ${pack.boms[0]?.bomCode || 'Active'}`,
      updatedAt: '2026-12-18',
    },
    {
      key: 'purchase',
      label: 'Purchase Order',
      module: 'mm',
      status: 'COMPLETED',
      docRef: pur0?.poNumber || 'PO-DEMO-01',
      detail: pur0 ? `${vend0?.name || pur0.vendorName}` : 'Approved',
      updatedAt: '2026-12-15',
    },
    {
      key: 'gate',
      label: meta.key === 'IT_SERVICES' ? 'Onboarding' : 'Security Gate',
      module: 'gate',
      status: 'COMPLETED',
      docRef: `GP-${meta.key.slice(0, 3)}-41`,
      detail: meta.key === 'IT_SERVICES' ? 'Access & kickoff cleared' : 'Gate pass verified',
      updatedAt: '2026-12-18',
    },
    {
      key: 'grn',
      label: meta.key === 'IT_SERVICES' ? 'Resource Alloc' : 'Warehouse GRN',
      module: 'wm',
      status: 'COMPLETED',
      docRef: batch0?.binLocation || 'BIN-01',
      detail: batch0 ? `${batch0.qty.toLocaleString('en-IN')} ${batch0.uom} allocated` : 'Stock allocated',
      updatedAt: '2026-12-18',
    },
    {
      key: 'qc',
      label: meta.key === 'IT_SERVICES' ? 'UAT / QA Sign' : 'QC Release',
      module: 'qm',
      status: 'COMPLETED',
      docRef: qc0?.coaNumber || qc0?.lotNumber || 'QA-PASS',
      detail: qc0 ? `${qc0.materialName.slice(0, 26)}` : 'Released',
      updatedAt: '2026-12-19',
    },
    {
      key: 'bmr',
      label: isNonMfg ? 'Order Picking' : 'Execution',
      module: isNonMfg ? 'wm' : 'pp',
      status: 'COMPLETED',
      docRef: po0?.orderNumber || batch0?.batchNumber || 'PICK-01',
      detail: po0 ? `Yield ${po0.yieldPct}% achieved` : 'Picked & staged',
      updatedAt: '2026-12-19',
    },
    {
      key: 'bpr',
      label: isNonMfg ? 'Pack / Label' : 'Packing',
      module: isNonMfg ? 'wm' : 'pp',
      status: 'COMPLETED',
      docRef: batch0?.materialCode || 'PACK-01',
      detail: meta.key === 'IT_SERVICES' ? 'Release notes verified' : 'Barcode / QR labeled',
      updatedAt: '2026-12-19',
    },
    {
      key: 'dispatch',
      label: meta.key === 'IT_SERVICES' ? 'Handover' : 'Dispatch',
      module: 'sd',
      status: so0?.status === 'DISPATCHED' ? 'COMPLETED' : 'IN_PROGRESS',
      docRef: ar0?.challanNumber || 'DC-DEMO-01',
      detail: so0?.status === 'DISPATCHED' ? `Delivered to ${cust0?.city || 'Hub'}` : 'Ready for dispatch',
      updatedAt: '2026-12-20',
    },
    {
      key: 'finance',
      label: 'Finance Invoice',
      module: 'fi',
      status: ar0 ? 'IN_PROGRESS' : 'PENDING',
      docRef: ar0?.invoiceNumber || 'INV-PENDING',
      detail: ar0 ? `₹${ar0.totalReceivable.toLocaleString('en-IN')} AR Open` : 'Pending billing',
      updatedAt: '2026-12-20',
    },
  ];

  const p2pStages: ErpDatabaseState['e2eTraces'][number]['stages'] = [
    {
      key: 'sales_order',
      label: 'Demand Trigger',
      module: 'sd',
      status: 'COMPLETED',
      docRef: so0?.soNumber || 'REQ-AUTO-01',
      detail: `Replenishment for ${meta.shortLabel}`,
      updatedAt: '2026-12-14',
    },
    {
      key: 'mrp',
      label: isNonMfg ? 'Reorder Alert' : 'MRP Trigger',
      module: isNonMfg ? 'wm' : 'pp',
      status: 'COMPLETED',
      docRef: `PR-${meta.key.slice(0, 3)}-102`,
      detail: 'Auto-requisition raised',
      updatedAt: '2026-12-14',
    },
    {
      key: 'purchase',
      label: 'Purchase Order',
      module: 'mm',
      status: 'COMPLETED',
      docRef: pur0?.poNumber || 'PO-DEMO-02',
      detail: pur0 ? `Approved ₹${pur0.totalAmount.toLocaleString('en-IN')}` : 'Approved',
      updatedAt: '2026-12-15',
    },
    {
      key: 'gate',
      label: meta.key === 'IT_SERVICES' ? 'Vendor Setup' : 'Gate Inward',
      module: 'gate',
      status: 'COMPLETED',
      docRef: `GI-${meta.key.slice(0, 3)}-88`,
      detail: vend0?.name || 'Inbound logged',
      updatedAt: '2026-12-17',
    },
    {
      key: 'grn',
      label: 'Warehouse GRN',
      module: 'wm',
      status: 'COMPLETED',
      docRef: batch0?.batchNumber || 'GRN-DEMO-01',
      detail: batch0 ? `Placed in ${batch0.binLocation}` : 'Received in store',
      updatedAt: '2026-12-17',
    },
    {
      key: 'qc',
      label: 'Quality Check',
      module: 'qm',
      status: 'IN_PROGRESS',
      docRef: qc0?.lotNumber || 'QC-DEMO-01',
      detail: 'Final inspection review',
      updatedAt: '2026-12-19',
    },
    {
      key: 'bmr',
      label: isNonMfg ? 'Putaway' : 'Production',
      module: isNonMfg ? 'wm' : 'pp',
      status: 'PENDING',
      docRef: 'Pending QC',
      detail: 'Awaiting release clearance',
      updatedAt: '—',
    },
    {
      key: 'bpr',
      label: 'Allocation',
      module: isNonMfg ? 'wm' : 'pp',
      status: 'PENDING',
      docRef: 'Pending Putaway',
      detail: 'Scheduled next cycle',
      updatedAt: '—',
    },
    {
      key: 'dispatch',
      label: 'Consumption',
      module: 'sd',
      status: 'PENDING',
      docRef: '—',
      detail: 'Internal inventory',
      updatedAt: '—',
    },
    {
      key: 'finance',
      label: 'AP Payable',
      module: 'fi',
      status: 'IN_PROGRESS',
      docRef: `AP-${meta.key.slice(0, 3)}-201`,
      detail: pur0 ? `3-way match ₹${pur0.totalAmount.toLocaleString('en-IN')}` : 'Awaiting invoice',
      updatedAt: '2026-12-19',
    },
  ];

  const sectorE2eTraces: ErpDatabaseState['e2eTraces'] = [
    {
      id: `e2e-${meta.key.toLowerCase()}-o2c`,
      organisation_id: meta.orgId,
      traceCode: so0?.soNumber || `SO-${meta.key.slice(0, 3)}-01`,
      flowType: 'O2C',
      title: `${cust0?.name || 'Customer'} — ${so0?.productName || meta.shortLabel}`,
      partyName: cust0?.name || 'Demo Customer',
      productOrMaterial: so0 ? `${so0.productName} (${so0.qty.toLocaleString('en-IN')} ${so0.uom})` : meta.shortLabel,
      stages: o2cStages,
    },
    {
      id: `e2e-${meta.key.toLowerCase()}-p2p`,
      organisation_id: meta.orgId,
      traceCode: pur0?.poNumber || `PO-${meta.key.slice(0, 3)}-01`,
      flowType: 'P2P',
      title: `${vend0?.name || 'Vendor'} — ${pur0?.materialName || 'Inbound Material'}`,
      partyName: vend0?.name || 'Demo Vendor',
      productOrMaterial: pur0 ? `${pur0.materialName} (${pur0.qty.toLocaleString('en-IN')} ${pur0.uom})` : meta.shortLabel,
      stages: p2pStages,
    },
  ];

  return {
    ...retagged,
    organisations: [
      {
        organisation_id: meta.orgId,
        name: meta.orgName,
        industry: meta.industry,
        gstin: meta.gstin,
        city: meta.city,
        enabledModules: [...meta.enabledModules],
        schemaConfig: {
          presetKey: meta.presetKey,
          moduleLabels: { ...meta.moduleLabels },
          fieldLabels: { ...meta.fieldLabels },
          hiddenFields: [...meta.hiddenFields],
          featureFlags: { ...meta.featureFlags },
          specializedModuleTitle: meta.specializedModuleTitle,
          specializedModuleMode: meta.specializedModuleMode,
        },
        createdAt: '2026-01-10T09:00:00.000Z',
        createdByUserId: 'usr-demo-admin',
      },
    ],
    vendors: pack.vendors,
    customers: pack.customers,
    stockBatches: pack.stockBatches,
    boms: pack.boms,
    productionOrders: pack.productionOrders,
    purchaseOrders: pack.purchaseOrders,
    salesOrders: pack.salesOrders,
    arInvoices: pack.arInvoices,
    qcLots: pack.qcLots,
    equipment: pack.equipment,
    weighingBalances: pack.weighingBalances,
    dispensings: pack.dispensings,
    stockLedger: [],
    dispensingAuditLogs: [],
    grns: [],
    bmrs: sectorBmrs,
    bprs: isNonMfg ? [] : retagged.bprs.slice(0, 1).map((b) => ({
      ...b,
      productName: po0?.productName || b.productName,
      batchNumber: po0?.batchNumber || b.batchNumber,
      productionOrderNo: po0?.orderNumber || b.productionOrderNo,
    })),
    e2eTraces: sectorE2eTraces,
    auditLogs: [
      {
        id: `aud-${meta.key.toLowerCase()}-init`,
        organisation_id: meta.orgId,
        userId: 'usr-demo-admin',
        userName: 'Demo Sandbox Engine',
        userRole: 'System',
        timestamp: '2026-12-20T09:00:00.000Z',
        module: 'Demo Industry Switcher',
        action: 'AUTOMATION',
        recordRef: meta.orgId,
        oldValue: 'ORG-DEMO',
        newValue: pack.auditSummary,
      },
      ...retagged.auditLogs.slice(0, 5),
    ],
  };
}
