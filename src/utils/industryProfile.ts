export interface IndustryProfile {
  label: string;
  lotLabel: string;
  lotShort: string;
  expiryLabel: string;
  materialTerm: string;
  qaLabel: string;
  qcLabel: string;
  coaLabel: string;
  productionLabel: string;
  recordLabel: string;
  packRecordLabel: string;
  formulaLabel: string;
  complianceNote: string;
  equipmentAreaLabel: string;
  showBatchExpiry: boolean;
  showCoa: boolean;
  showCleanroomLogs: boolean;
  isPharma: boolean;
  showPotencyLodAr: boolean;
  showMfrBmr: boolean;
  showGmpTraining: boolean;
  requireWeighingBalance: boolean;
  typeLabels: { RM: string; PM: string; FG: string };
}

const DEFAULT_PROFILE: IndustryProfile = {
  label: 'General Enterprise',
  lotLabel: 'Batch / Lot No.',
  lotShort: 'Lot',
  expiryLabel: 'Validity / Review Date',
  materialTerm: 'Material / Item',
  qaLabel: 'Quality Assurance (QA)',
  qcLabel: 'Quality Control (QC)',
  coaLabel: 'Inspection Certificate',
  productionLabel: 'Operations / Production',
  recordLabel: 'Work / Execution Record',
  packRecordLabel: 'Packing / Dispatch Record',
  formulaLabel: 'Specification / BOM',
  complianceNote: 'Flexible quality, compliance & audit controls adapted to organisation type.',
  equipmentAreaLabel: 'Facility / Equipment Condition',
  showBatchExpiry: false,
  showCoa: false,
  showCleanroomLogs: false,
  isPharma: false,
  showPotencyLodAr: false,
  showMfrBmr: false,
  showGmpTraining: false,
  requireWeighingBalance: false,
  typeLabels: { RM: 'Input / Raw', PM: 'Packaging / Consumable', FG: 'Finished / Deliverable' },
};

const INDUSTRY_PROFILE_MAP: Record<string, Partial<IndustryProfile>> = {
  'Manufacturing & Industrial': {
    label: 'Manufacturing & Industrial',
    lotLabel: 'Batch / Heat / Lot No.',
    lotShort: 'Lot',
    expiryLabel: 'Shelf Life / Review Date',
    materialTerm: 'Material / Component',
    qaLabel: 'Quality Assurance (QA)',
    qcLabel: 'Quality Control (QC)',
    coaLabel: 'Test Certificate / COA',
    productionLabel: 'Production & Shop Floor',
    recordLabel: 'Batch / Job Mfg Record (BMR)',
    packRecordLabel: 'Packing Record (BPR)',
    formulaLabel: 'BOM / Routing',
    complianceNote: 'ISO 9001 & industrial quality traceability.',
    showBatchExpiry: true,
    showCoa: true,
    showCleanroomLogs: false,
    isPharma: false,
    showPotencyLodAr: false,
    showMfrBmr: false,
    showGmpTraining: false,
    typeLabels: { RM: 'Raw Material (RM)', PM: 'Packing Material (PM)', FG: 'Finished Goods (FG)' },
  },
  'Pharmaceuticals & Healthcare': {
    label: 'Pharmaceuticals & Life Sciences',
    lotLabel: 'Batch No.',
    lotShort: 'Batch',
    expiryLabel: 'Expiry (FEFO)',
    materialTerm: 'API / Excipient / Material',
    qaLabel: 'Quality Assurance (GMP QA)',
    qcLabel: 'Quality Control (Analytical QC)',
    coaLabel: 'Certificate of Analysis (COA)',
    productionLabel: 'GMP Production & Packing',
    recordLabel: 'Batch Mfg Record (eBMR)',
    packRecordLabel: 'Batch Packing Record (BPR)',
    formulaLabel: 'MFR / BOM Formula',
    complianceNote: 'GMP, FEFO expiry control, COA release, Deviation & CAPA active.',
    equipmentAreaLabel: 'HVAC / Cleanroom & Utility Logs',
    showBatchExpiry: true,
    showCoa: true,
    showCleanroomLogs: true,
    isPharma: true,
    showPotencyLodAr: true,
    showMfrBmr: true,
    showGmpTraining: true,
    requireWeighingBalance: true,
    typeLabels: { RM: 'Raw Material (RM)', PM: 'Packing Material (PM)', FG: 'Finished Goods (FG)' },
  },
  'Chemical & Agrochemicals': {
    label: 'Chemical & Agrochemicals',
    lotLabel: 'Drum Lot / CAS Code',
    lotShort: 'Drum Lot',
    expiryLabel: 'Retest / Expiry Date',
    materialTerm: 'CAS Material / Reagent',
    qaLabel: 'Process & Lab QA',
    qcLabel: 'Assay & Purity QC',
    coaLabel: 'Certificate of Analysis (CoA)',
    productionLabel: 'Synthesis & Reactor Ops',
    recordLabel: 'Reactor Batch Record',
    packRecordLabel: 'Drum / Carboy Filling Log',
    formulaLabel: 'Recipe / Batch Sheet',
    complianceNote: 'CAS code traceability, Drum Lot No., Potency/Assay %, CoA & E-Way Bill active.',
    equipmentAreaLabel: 'Reactor, Scrubber & Safety Logs',
    showBatchExpiry: true,
    showCoa: true,
    showCleanroomLogs: false,
    isPharma: false,
    showPotencyLodAr: true,
    showMfrBmr: true,
    showGmpTraining: false,
    requireWeighingBalance: true,
    typeLabels: { RM: 'Chemical / Solvent (RM)', PM: 'Drum / HDPE Pack (PM)', FG: 'Bulk / Formulated (FG)' },
  },
  'Discrete Manufacturing': {
    label: 'Discrete Manufacturing',
    lotLabel: 'Heat / Work Order No.',
    lotShort: 'WO/Heat',
    expiryLabel: 'Warranty / Review Date',
    materialTerm: 'Part / Drawing No.',
    qaLabel: 'Quality Assurance (ISO)',
    qcLabel: 'Dimensional & NDT QC',
    coaLabel: 'Mill / Inspection Cert',
    productionLabel: 'Machining & Assembly',
    recordLabel: 'Work Order / Route Card',
    packRecordLabel: 'Dispatch Crate Record',
    formulaLabel: 'BOM Revision',
    complianceNote: 'Part/Drawing No., Heat/Work Order No., BOM Revision, Platform Scale & Gate Pass active.',
    equipmentAreaLabel: 'CNC / Press & Utility Logs',
    showBatchExpiry: false,
    showCoa: true,
    showCleanroomLogs: false,
    isPharma: false,
    showPotencyLodAr: false,
    showMfrBmr: false,
    showGmpTraining: false,
    requireWeighingBalance: true,
    typeLabels: { RM: 'Raw / Casting (RM)', PM: 'Crate / Dunnage (PM)', FG: 'Machined Part (FG)' },
  },
  'Healthcare & Hospitals': {
    label: 'Healthcare & Hospitals',
    lotLabel: 'Lot / Supply Batch',
    lotShort: 'Lot',
    expiryLabel: 'Expiry / Review Date',
    materialTerm: 'Medical Supply / Consumable',
    qaLabel: 'Clinical Quality & Safety',
    qcLabel: 'Compliance Verification',
    coaLabel: 'Sterility / Test Certificate',
    productionLabel: 'Clinical Operations & Support',
    recordLabel: 'Procedure / Service Log',
    packRecordLabel: 'Kit / Ward Issue Record',
    formulaLabel: 'Kit / Care Protocol',
    complianceNote: 'Patient safety, stock expiry tracking, biomedical calibration & audits.',
    equipmentAreaLabel: 'Facility / Biomedical Equipment Logs',
    showBatchExpiry: true,
    showCoa: true,
    showCleanroomLogs: false,
    isPharma: false,
    showPotencyLodAr: false,
    showMfrBmr: false,
    showGmpTraining: true,
    typeLabels: { RM: 'Clinical Supply', PM: 'Sterile / Pack Material', FG: 'Issued Kit / Set' },
  },
  'Trading, Wholesale & Distribution': {
    label: 'Trading, Wholesale & Distribution',
    lotLabel: 'Lot / Stock Ref',
    lotShort: 'Lot',
    expiryLabel: 'Warranty / Best-Before',
    materialTerm: 'SKU / Product',
    qaLabel: 'Vendor & Stock QA',
    qcLabel: 'Inward Verification',
    coaLabel: 'Verification Certificate',
    productionLabel: 'Assembly / Kitting Ops',
    recordLabel: 'Kitting / Job Record',
    packRecordLabel: 'Packing Slip Record',
    formulaLabel: 'Kit / Bundle BOM',
    complianceNote: 'SKU-level valuation, GST invoicing & inward verification.',
    showBatchExpiry: false,
    showCoa: false,
    showCleanroomLogs: false,
    typeLabels: { RM: 'Stock Goods', PM: 'Packing Supplies', FG: 'Ready Dispatch' },
  },
  'Retail & E-Commerce': {
    label: 'Retail & E-Commerce',
    lotLabel: 'SKU / Lot Code',
    lotShort: 'SKU',
    expiryLabel: 'Shelf / Season End',
    materialTerm: 'Product / Merchandise',
    qaLabel: 'Returns & Quality QA',
    qcLabel: 'Inward QC Check',
    coaLabel: 'Quality Check Slip',
    productionLabel: 'Fulfillment & Kitting',
    recordLabel: 'Fulfillment Batch Record',
    packRecordLabel: 'Parcel Packing Record',
    formulaLabel: 'Combo / Bundle Spec',
    complianceNote: 'Fast-moving SKU tracking, returns handling & dispatch SLA.',
    showBatchExpiry: false,
    showCoa: false,
    showCleanroomLogs: false,
    typeLabels: { RM: 'Inbound Merchandise', PM: 'Packaging / Mailers', FG: 'Ready-to-Ship' },
  },
  'FMCG & Food Processing': {
    label: 'FMCG & Food Processing',
    lotLabel: 'Batch / Lot Code',
    lotShort: 'Lot',
    expiryLabel: 'Best Before (FEFO)',
    materialTerm: 'Ingredient / SKU',
    qaLabel: 'Food Safety & QA',
    qcLabel: 'Sensory & Lab QC',
    coaLabel: 'Lab Analysis Certificate',
    productionLabel: 'Processing & Bottling',
    recordLabel: 'Processing Batch Record',
    packRecordLabel: 'Packaging Line Record',
    formulaLabel: 'Recipe / BOM',
    complianceNote: 'FEFO best-before tracking, FSSAI compliance & lot recall traceability.',
    showBatchExpiry: true,
    showCoa: true,
    showCleanroomLogs: true,
    requireWeighingBalance: true,
    typeLabels: { RM: 'Ingredient (RM)', PM: 'Pack / Label (PM)', FG: 'Packaged Goods (FG)' },
  },
  'Services, IT & Consulting': {
    label: 'Services, IT & Consulting',
    lotLabel: 'Engagement / License ID',
    lotShort: 'Ref',
    expiryLabel: 'Renewal / SLA Date',
    materialTerm: 'Asset / License / Deliverable',
    qaLabel: 'Delivery Governance (QA)',
    qcLabel: 'Review & Audit Sign-off',
    coaLabel: 'Acceptance Certificate',
    productionLabel: 'Project Delivery Ops',
    recordLabel: 'Sprint / Delivery Log',
    packRecordLabel: 'Handover Package',
    formulaLabel: 'Service Scope / Template',
    complianceNote: 'Milestone acceptance, SLA tracking & IT asset license governance.',
    showBatchExpiry: false,
    showCoa: false,
    showCleanroomLogs: false,
    typeLabels: { RM: 'Software / Input', PM: 'Hardware / Media', FG: 'Client Deliverable' },
  },
  'Construction, Real Estate & Infrastructure': {
    label: 'Construction & Infrastructure',
    lotLabel: 'Lot / Material Heat No.',
    lotShort: 'Lot',
    expiryLabel: 'Inspection Due Date',
    materialTerm: 'Material / BOQ Item',
    qaLabel: 'Site Quality Assurance',
    qcLabel: 'Lab / Cube Test QC',
    coaLabel: 'Material Test Report',
    productionLabel: 'Site Execution & BOQ',
    recordLabel: 'Daily Site Progress Log',
    packRecordLabel: 'Handover / Completion Pack',
    formulaLabel: 'BOQ / Mix Design',
    complianceNote: 'BOQ consumption, site test certificates & CapEx WBS monitoring.',
    showBatchExpiry: false,
    showCoa: true,
    showCleanroomLogs: false,
    typeLabels: { RM: 'Bulk Material', PM: 'Consumable / Formwork', FG: 'Completed Asset' },
  },
  'Logistics, Supply Chain & Warehousing': {
    label: 'Logistics & Warehousing',
    lotLabel: 'Pallet / Consignment ID',
    lotShort: 'Pallet',
    expiryLabel: 'Storage Limit / SLA',
    materialTerm: 'Cargo / Stock Item',
    qaLabel: 'Cargo Integrity QA',
    qcLabel: 'Dock Inspection QC',
    coaLabel: 'Condition Report',
    productionLabel: 'Cross-Dock & Value-Add',
    recordLabel: 'Handling Log Record',
    packRecordLabel: 'Load Manifest / Pack',
    formulaLabel: 'Pallet Config Spec',
    complianceNote: 'Bin occupancy, dock checks, freight costing & route tracking.',
    showBatchExpiry: true,
    showCoa: false,
    showCleanroomLogs: false,
    typeLabels: { RM: 'Inbound Cargo', PM: 'Crates / Pallets', FG: 'Outbound Load' },
  },
  'Automotive & Engineering': {
    label: 'Automotive & Engineering',
    lotLabel: 'Serial / Heat / Lot No.',
    lotShort: 'Lot',
    expiryLabel: 'Calibration / Shelf Life',
    materialTerm: 'Part / Sub-Assembly',
    qaLabel: 'Quality Assurance (IATF)',
    qcLabel: 'Dimensional & NDT QC',
    coaLabel: 'Inspection / Mill Cert',
    productionLabel: 'Assembly & Machining',
    recordLabel: 'Job Card / Route Sheet',
    packRecordLabel: 'Dispatch Kit Record',
    formulaLabel: 'Engineering BOM',
    complianceNote: 'Serial/lot traceability, calibration alerts & engineering change control.',
    showBatchExpiry: false,
    showCoa: true,
    showCleanroomLogs: false,
    requireWeighingBalance: true,
    typeLabels: { RM: 'OEM Part / Raw (RM)', PM: 'Crates / Dunnage (PM)', FG: 'Assembly / FG' },
  },
  'Agriculture & Agro-Processing': {
    label: 'Agriculture & Agro-Processing',
    lotLabel: 'Harvest / Lot Code',
    lotShort: 'Lot',
    expiryLabel: 'Best Before / Season',
    materialTerm: 'Crop / Input / Seed',
    qaLabel: 'Agro Quality Assurance',
    qcLabel: 'Moisture & Grade QC',
    coaLabel: 'Grading Certificate',
    productionLabel: 'Processing & Milling',
    recordLabel: 'Processing Lot Log',
    packRecordLabel: 'Bagging / Pack Record',
    formulaLabel: 'Blend / Feed Spec',
    complianceNote: 'Harvest lot grading, moisture checks & FEFO storage tracking.',
    showBatchExpiry: true,
    showCoa: true,
    showCleanroomLogs: false,
    typeLabels: { RM: 'Produce / Input', PM: 'Bags / Sacks', FG: 'Graded Output' },
  },
  'Hospitality, Education & Non-Profit': {
    label: 'Hospitality, Education & Non-Profit',
    lotLabel: 'Supply / Ref Code',
    lotShort: 'Ref',
    expiryLabel: 'Review / Use-By Date',
    materialTerm: 'Supply / Asset Item',
    qaLabel: 'Compliance & Quality',
    qcLabel: 'Service Check',
    coaLabel: 'Compliance Sign-off',
    productionLabel: 'Operations & Programs',
    recordLabel: 'Program Execution Log',
    packRecordLabel: 'Event / Distribution Log',
    formulaLabel: 'Kit / Program Plan',
    complianceNote: 'Department budgets, donor/grant audits & workforce rostering.',
    showBatchExpiry: false,
    showCoa: false,
    showCleanroomLogs: false,
    isPharma: false,
    showPotencyLodAr: false,
    showMfrBmr: false,
    showGmpTraining: false,
    typeLabels: { RM: 'Consumable Supply', PM: 'Packaging / Kits', FG: 'Issued / Served' },
  },
  'Education & Institutes': {
    label: 'Education & Institutes',
    lotLabel: 'Asset / Supply Ref',
    lotShort: 'Ref',
    expiryLabel: 'Academic Review / Renewal',
    materialTerm: 'Lab / Campus Asset',
    qaLabel: 'Academic Quality & Governance',
    qcLabel: 'Asset & Lab Inspection',
    coaLabel: 'Compliance Sign-off',
    productionLabel: 'Campus & Lab Operations',
    recordLabel: 'Department Activity Log',
    packRecordLabel: 'Distribution / Issue Log',
    formulaLabel: 'Curriculum / Lab Kit Spec',
    complianceNote: 'Department budgets, lab inventory, faculty rostering & audit logs.',
    equipmentAreaLabel: 'Campus / Lab Equipment Logs',
    showBatchExpiry: false,
    showCoa: false,
    showCleanroomLogs: false,
    isPharma: false,
    showPotencyLodAr: false,
    showMfrBmr: false,
    showGmpTraining: false,
    typeLabels: { RM: 'Lab / Study Supply', PM: 'Stationery / Kits', FG: 'Issued Material' },
  },
  'General Enterprise': {
    ...DEFAULT_PROFILE,
  },
};

export function getIndustryProfile(industry?: string | null): IndustryProfile {
  const key = (industry || '').trim();
  const exact = INDUSTRY_PROFILE_MAP[key];
  if (exact) {
    return { ...DEFAULT_PROFILE, ...exact };
  }
  const lower = key.toLowerCase();
  if (lower.includes('pharma') || lower.includes('biotech') || lower.includes('life science')) {
    return { ...DEFAULT_PROFILE, ...INDUSTRY_PROFILE_MAP['Pharmaceuticals & Healthcare'] };
  }
  if (lower.includes('chem') || lower.includes('agrochem')) {
    return { ...DEFAULT_PROFILE, ...INDUSTRY_PROFILE_MAP['Chemical & Agrochemicals'] };
  }
  if (lower.includes('discrete')) {
    return { ...DEFAULT_PROFILE, ...INDUSTRY_PROFILE_MAP['Discrete Manufacturing'] };
  }
  if (lower.includes('hospital') || lower.includes('clinic') || lower.includes('health')) {
    return { ...DEFAULT_PROFILE, ...INDUSTRY_PROFILE_MAP['Healthcare & Hospitals'] };
  }
  if (lower.includes('educat') || lower.includes('school') || lower.includes('college') || lower.includes('university') || lower.includes('institute')) {
    return { ...DEFAULT_PROFILE, ...INDUSTRY_PROFILE_MAP['Education & Institutes'] };
  }
  if (lower.includes('food') || lower.includes('fmcg')) {
    return { ...DEFAULT_PROFILE, ...INDUSTRY_PROFILE_MAP['FMCG & Food Processing'] };
  }
  if (lower.includes('auto') || lower.includes('engineer')) {
    return { ...DEFAULT_PROFILE, ...INDUSTRY_PROFILE_MAP['Automotive & Engineering'] };
  }
  if (lower.includes('retail') || lower.includes('commerce')) {
    return { ...DEFAULT_PROFILE, ...INDUSTRY_PROFILE_MAP['Retail & E-Commerce'] };
  }
  if (lower.includes('trading') || lower.includes('wholesale')) {
    return { ...DEFAULT_PROFILE, ...INDUSTRY_PROFILE_MAP['Trading, Wholesale & Distribution'] };
  }
  if (lower.includes('software') || /\bit\b/.test(lower) || lower.includes('consult') || lower.includes('service')) {
    return { ...DEFAULT_PROFILE, ...INDUSTRY_PROFILE_MAP['Services, IT & Consulting'] };
  }
  if (lower.includes('construct') || lower.includes('real estate') || lower.includes('infra')) {
    return { ...DEFAULT_PROFILE, ...INDUSTRY_PROFILE_MAP['Construction, Real Estate & Infrastructure'] };
  }
  if (lower.includes('logistic') || lower.includes('warehouse') || lower.includes('supply')) {
    return { ...DEFAULT_PROFILE, ...INDUSTRY_PROFILE_MAP['Logistics, Supply Chain & Warehousing'] };
  }
  if (lower.includes('agri') || lower.includes('agro')) {
    return { ...DEFAULT_PROFILE, ...INDUSTRY_PROFILE_MAP['Agriculture & Agro-Processing'] };
  }
  if (lower.includes('hospit') || lower.includes('non-profit')) {
    return { ...DEFAULT_PROFILE, ...INDUSTRY_PROFILE_MAP['Hospitality, Education & Non-Profit'] };
  }
  if (lower.includes('manufact') || lower.includes('industrial')) {
    return { ...DEFAULT_PROFILE, ...INDUSTRY_PROFILE_MAP['Manufacturing & Industrial'] };
  }
  if (lower.includes('general') || lower.includes('enterprise')) {
    return { ...DEFAULT_PROFILE, ...INDUSTRY_PROFILE_MAP['General Enterprise'] };
  }
  return DEFAULT_PROFILE;
}
