import type { HeaderColumnConfig, OrganizationNature } from '../types/inventory';
import { INVENTORY_COLUMN_DEFAULTS, MFR_COLUMN_DEFAULTS } from './governanceDefaults';

export interface OrganizationProfile {
  nature: OrganizationNature;
  label: string;
  shortLabel: string;
  defaultOrgId: string;
  defaultSubtitle: string;
  defaultEntityLabel: string;
  defaultDivisionLabel: string;
  defaultStoreLabel: string;
  defaultReportFooter: string;
  navLabels: {
    dashboard: string;
    mfr: string;
    inventory: string;
    forecast: string;
    warehouses: string;
    reports: string;
    integrations: string;
    audit: string;
    approvals?: string;
    workers?: string;
    governance: string;
  };
  terms: {
    inventoryHeading: string;
    bomHeading: string;
    batchUnitLabel: string;
    controlNoLabel: string;
    retestDateLabel: string;
    expiryDateLabel: string;
    challanNoLabel: string;
    vendorLabel: string;
    locationLabel: string;
    poLabel: string;
    stages: {
      approved: string;
      quarantine: string;
      undertest: string;
      hold: string;
      rejected: string;
    };
  };
  inventoryColLabels: Partial<Record<string, string>>;
  mfrColLabels: Partial<Record<string, string>>;
}

export const ORGANIZATION_NATURES: OrganizationNature[] = [
  'Pharma',
  'Manufacturing',
  'Service',
  'Operations',
  'Automobile',
  'Domestic',
  'IT',
  'Grocery',
  'Garments',
  'Electrical',
  'Government',
  'Custom',
];

export const ORGANIZATION_PROFILES: Record<OrganizationNature, OrganizationProfile> = {
  Pharma: {
    nature: 'Pharma',
    label: 'Pharmaceutical & Life Sciences',
    shortLabel: 'Pharma',
    defaultOrgId: 'ORG-PH-183',
    defaultSubtitle: 'Dewas Plant — Entity 183 / Division F',
    defaultEntityLabel: 'Entity 183',
    defaultDivisionLabel: 'Div F',
    defaultStoreLabel: 'Store 1',
    defaultReportFooter: 'Controlled GMP Inventory, MFR/BOM & Audit Ledger',
    navLabels: {
      dashboard: 'Daily Operations',
      mfr: 'MFR & BOM MRP',
      inventory: 'RM Inventory',
      forecast: 'Forecast & Alerts',
      warehouses: 'Warehouses & POs',
      reports: 'Reports (Excel & PDF)',
      integrations: 'Shopify & QuickBooks',
      audit: 'Audit & Rectification',
      approvals: 'Admin Approvals',
      workers: 'Worker Pools & Analytics',
      governance: 'Access & Headers',
    },
    terms: {
      inventoryHeading: 'RM Inventory & Item Master',
      bomHeading: 'Master Formula Record (MFR) & BOM MRP',
      batchUnitLabel: 'Tabs / Units',
      controlNoLabel: 'Control No',
      retestDateLabel: 'Retest Date',
      expiryDateLabel: 'Expiry Date',
      challanNoLabel: 'Challan No',
      vendorLabel: 'Approved Vendor',
      locationLabel: 'Warehouse / Store',
      poLabel: 'Purchase Orders',
      stages: {
        approved: 'Approved',
        quarantine: 'Quarantine',
        undertest: 'Undertest',
        hold: 'On Hold',
        rejected: 'Rejected',
      },
    },
    inventoryColLabels: {},
    mfrColLabels: {},
  },

  Manufacturing: {
    nature: 'Manufacturing',
    label: 'Manufacturing & Industrial Production',
    shortLabel: 'Manufacturing',
    defaultOrgId: 'ORG-MFG-101',
    defaultSubtitle: 'Production Plant & Raw Material Store',
    defaultEntityLabel: 'Plant 101',
    defaultDivisionLabel: 'Prod Line A',
    defaultStoreLabel: 'RM Store',
    defaultReportFooter: 'Controlled Industrial Production, BOM & Inventory Ledger',
    navLabels: {
      dashboard: 'Plant Overview',
      mfr: 'Master BOM & Recipe',
      inventory: 'Material Inventory',
      forecast: 'MRP & Reorder Alerts',
      warehouses: 'Plants & Suppliers',
      reports: 'Reports (Excel & PDF)',
      integrations: 'ERP & Store Sync',
      audit: 'Audit & Rectification',
      governance: 'Org, Access & Headers',
    },
    terms: {
      inventoryHeading: 'Production Material & Lot Register',
      bomHeading: 'Master Production BOM & Material Planning',
      batchUnitLabel: 'Finished Units',
      controlNoLabel: 'Lot / Heat No',
      retestDateLabel: 'QC Recheck Date',
      expiryDateLabel: 'Shelf-Life Date',
      challanNoLabel: 'GRN / Challan',
      vendorLabel: 'Approved Supplier',
      locationLabel: 'Plant Store / Bay',
      poLabel: 'Material POs',
      stages: {
        approved: 'QC Passed',
        quarantine: 'Receiving Hold',
        undertest: 'In Inspection',
        hold: 'Line Hold',
        rejected: 'Scrap / Rejected',
      },
    },
    inventoryColLabels: {
      controlNo: 'Lot / Heat No',
      retestDate: 'QC Recheck',
      itemCode: 'Part / RM Code',
      name: 'Material Description',
      quarantineQty: 'Receiving Hold',
      undertestQty: 'In Inspection',
      approvedQty: 'QC Passed',
      holdQty: 'Line Hold',
    },
    mfrColLabels: {
      rmCode: 'Part / Material Code',
      description: 'Component Description',
      qtyPerStandardBatch: 'Std Batch Qty',
      actualBatchQty: 'Req. Run Qty',
    },
  },

  Service: {
    nature: 'Service',
    label: 'Service & Maintenance Operations',
    shortLabel: 'Service',
    defaultOrgId: 'ORG-SVC-201',
    defaultSubtitle: 'Central Service Desk & Spare Parts Hub',
    defaultEntityLabel: 'Service HQ',
    defaultDivisionLabel: 'Field Ops',
    defaultStoreLabel: 'Spares Desk',
    defaultReportFooter: 'Controlled Service Spares, Job Kit BOM & Audit Report',
    navLabels: {
      dashboard: 'Service Overview',
      mfr: 'Service Kit BOM',
      inventory: 'Spares & Consumables',
      forecast: 'SLA Stock Alerts',
      warehouses: 'Depots & Vendors',
      reports: 'Reports (Excel & PDF)',
      integrations: 'Billing & Portal Sync',
      audit: 'Audit & Rectification',
      governance: 'Org, Access & Headers',
    },
    terms: {
      inventoryHeading: 'Service Spares & Consumables Register',
      bomHeading: 'Service Job Kit & Maintenance BOM',
      batchUnitLabel: 'Service Jobs',
      controlNoLabel: 'Part Serial / Tag',
      retestDateLabel: 'Calibration Due',
      expiryDateLabel: 'Warranty End',
      challanNoLabel: 'Service Slip No',
      vendorLabel: 'Spares Partner',
      locationLabel: 'Service Center',
      poLabel: 'Spares Orders',
      stages: {
        approved: 'Serviceable',
        quarantine: 'Inbound Check',
        undertest: 'Bench Testing',
        hold: 'RMA / Hold',
        rejected: 'Condemned',
      },
    },
    inventoryColLabels: {
      controlNo: 'Part Serial / Tag',
      retestDate: 'Calibration Due',
      expiryDate: 'Warranty End',
      itemCode: 'Spare Code',
      name: 'Spare / Consumable Name',
      challanNo: 'Service Slip',
      quarantineQty: 'Inbound Check',
      undertestQty: 'Bench Testing',
      approvedQty: 'Serviceable',
      holdQty: 'RMA Hold',
    },
    mfrColLabels: {
      rmCode: 'Spare Code',
      description: 'Kit Part / Consumable',
      functionalCategory: 'Service Category',
      actualBatchQty: 'Total Job Qty',
    },
  },

  Operations: {
    nature: 'Operations',
    label: 'Operations & Multi-Site Logistics',
    shortLabel: 'Operations',
    defaultOrgId: 'ORG-OPS-301',
    defaultSubtitle: 'Central Operations & Fulfillment Network',
    defaultEntityLabel: 'Ops HQ',
    defaultDivisionLabel: 'Logistics Div',
    defaultStoreLabel: 'Hub 1',
    defaultReportFooter: 'Controlled Operations Stock, Dispatch & Audit Ledger',
    navLabels: {
      dashboard: 'Operations Hub',
      mfr: 'Assembly & Kit BOM',
      inventory: 'Stock Register',
      forecast: 'Shortage Alerts',
      warehouses: 'Hubs & Vendors',
      reports: 'Reports (Excel & PDF)',
      integrations: 'Channel Sync',
      audit: 'Audit & Rectification',
      governance: 'Org, Access & Headers',
    },
    terms: {
      inventoryHeading: 'Operations Stock & Dispatch Register',
      bomHeading: 'Assembly Kit & Fulfillment BOM',
      batchUnitLabel: 'Dispatch Kits',
      controlNoLabel: 'Tracking Lot',
      retestDateLabel: 'Audit Cycle Date',
      expiryDateLabel: 'Validity Date',
      challanNoLabel: 'Dispatch Challan',
      vendorLabel: 'Logistics Vendor',
      locationLabel: 'Operations Hub',
      poLabel: 'Replenishment POs',
      stages: {
        approved: 'Ready to Dispatch',
        quarantine: 'Inbound Staging',
        undertest: 'QA Verification',
        hold: 'Ops Hold',
        rejected: 'Damaged',
      },
    },
    inventoryColLabels: {
      controlNo: 'Tracking Lot',
      quarantineQty: 'Staging',
      undertestQty: 'Verification',
      approvedQty: 'Ready Stock',
    },
    mfrColLabels: {
      rmCode: 'SKU / Item Code',
      description: 'Kit Component',
    },
  },

  Automobile: {
    nature: 'Automobile',
    label: 'Automobile Assembly, OEM & Spares',
    shortLabel: 'Automobile',
    defaultOrgId: 'ORG-AUTO-401',
    defaultSubtitle: 'Vehicle Assembly Plant & OEM Spare Depot',
    defaultEntityLabel: 'Auto Plant',
    defaultDivisionLabel: 'Powertrain / Body',
    defaultStoreLabel: 'OEM Bay 1',
    defaultReportFooter: 'Controlled Automotive OEM Parts, Assembly BOM & Quality Ledger',
    navLabels: {
      dashboard: 'Assembly Overview',
      mfr: 'Vehicle BOM & Specs',
      inventory: 'Auto Parts Stock',
      forecast: 'Spare Shortages',
      warehouses: 'Depots & OEMs',
      reports: 'Reports (Excel & PDF)',
      integrations: 'DMS & Accounts Sync',
      audit: 'Audit & Rectification',
      governance: 'Org, Access & Headers',
    },
    terms: {
      inventoryHeading: 'Automobile Components & OEM Spares',
      bomHeading: 'Vehicle Assembly BOM & Sub-Part MRP',
      batchUnitLabel: 'Vehicles / Kits',
      controlNoLabel: 'VIN / Part Lot',
      retestDateLabel: 'PDI / Calibration',
      expiryDateLabel: 'Shelf / Seal Expiry',
      challanNoLabel: 'OEM Challan',
      vendorLabel: 'Tier-1 OEM Vendor',
      locationLabel: 'Assembly Depot',
      poLabel: 'OEM Purchase Orders',
      stages: {
        approved: 'PDI Passed',
        quarantine: 'Dock Receiving',
        undertest: 'Metrology / PDI',
        hold: 'Engineering Hold',
        rejected: 'Rejected Part',
      },
    },
    inventoryColLabels: {
      controlNo: 'Part Lot / Serial',
      retestDate: 'PDI Check Date',
      itemCode: 'OEM Part No',
      name: 'Auto Component Name',
      challanNo: 'OEM Challan',
      quarantineQty: 'Dock Receiving',
      undertestQty: 'PDI Testing',
      approvedQty: 'PDI Passed',
      holdQty: 'Eng. Hold',
    },
    mfrColLabels: {
      rmCode: 'OEM Part No',
      description: 'Sub-Assembly / Part',
      functionalCategory: 'Vehicle System',
      qtyPerStandardBatch: 'Qty / Line Batch',
      actualBatchQty: 'Assembly Req.',
    },
  },

  Domestic: {
    nature: 'Domestic',
    label: 'Domestic, Household & Estate Management',
    shortLabel: 'Domestic',
    defaultOrgId: 'ORG-DOM-001',
    defaultSubtitle: 'Household Inventory, Pantry & Maintenance Store',
    defaultEntityLabel: 'Home Unit',
    defaultDivisionLabel: 'Main Residence',
    defaultStoreLabel: 'Pantry / Utility',
    defaultReportFooter: 'Household & Domestic Asset, Pantry & Expense Ledger',
    navLabels: {
      dashboard: 'Home Overview',
      mfr: 'Household / Meal BOM',
      inventory: 'Home Stock & Pantry',
      forecast: 'Refill & Expiry Alerts',
      warehouses: 'Rooms & Local Shops',
      reports: 'Reports (Excel & PDF)',
      integrations: 'Orders & Bills',
      audit: 'Change Log',
      approvals: 'Admin Approvals',
      workers: 'Staff Pools & Reports',
      governance: 'Household & Access',
    },
    terms: {
      inventoryHeading: 'Household Pantry, Utility & Home Supplies',
      bomHeading: 'Monthly Household Kit & Recipe Planning',
      batchUnitLabel: 'Packs / Servings',
      controlNoLabel: 'Item Batch Tag',
      retestDateLabel: 'Check / Refill Date',
      expiryDateLabel: 'Best Before Date',
      challanNoLabel: 'Bill / Receipt No',
      vendorLabel: 'Local Store / Vendor',
      locationLabel: 'Room / Storage Area',
      poLabel: 'Shopping Orders',
      stages: {
        approved: 'Ready to Use',
        quarantine: 'Newly Bought',
        undertest: 'Checking / Unpacked',
        hold: 'Kept Aside',
        rejected: 'Expired / Discarded',
      },
    },
    inventoryColLabels: {
      controlNo: 'Batch / Tag',
      retestDate: 'Check Date',
      expiryDate: 'Best Before',
      itemCode: 'Item Code',
      name: 'Household Item',
      vendorName: 'Store / Shop',
      challanNo: 'Bill / Receipt',
      quarantineQty: 'Unpacked',
      undertestQty: 'Checking',
      approvedQty: 'Usable Stock',
      holdQty: 'Reserved',
    },
    mfrColLabels: {
      rmCode: 'Item Code',
      description: 'Supply / Ingredient',
      functionalCategory: 'Category',
      actualBatchQty: 'Planned Need',
    },
  },

  IT: {
    nature: 'IT',
    label: 'IT Hardware, Software & Asset Management',
    shortLabel: 'IT',
    defaultOrgId: 'ORG-IT-501',
    defaultSubtitle: 'Enterprise IT Infrastructure & Asset Registry',
    defaultEntityLabel: 'IT Org',
    defaultDivisionLabel: 'Infra & SecOps',
    defaultStoreLabel: 'Asset Vault',
    defaultReportFooter: 'Controlled IT Asset Registry, Hardware BOM & Audit Trail',
    navLabels: {
      dashboard: 'IT Ops Overview',
      mfr: 'Hardware Kit BOM',
      inventory: 'IT Assets & Spares',
      forecast: 'Renewal & Stock Alerts',
      warehouses: 'Server Rooms & OEMs',
      reports: 'Reports (Excel & PDF)',
      integrations: 'ITSM & Billing Sync',
      audit: 'Audit & Rectification',
      governance: 'Org, Access & Headers',
    },
    terms: {
      inventoryHeading: 'IT Hardware, Peripherals & License Stock',
      bomHeading: 'Workstation / Server Stack Kit BOM',
      batchUnitLabel: 'Nodes / Workstations',
      controlNoLabel: 'Asset Tag / Serial',
      retestDateLabel: 'License / Audit Due',
      expiryDateLabel: 'AMC / Support End',
      challanNoLabel: 'Delivery / PO Ref',
      vendorLabel: 'IT OEM / Reseller',
      locationLabel: 'Data Center / Rack',
      poLabel: 'IT Procurement POs',
      stages: {
        approved: 'Provisioned / Ready',
        quarantine: 'Inbound Staging',
        undertest: 'Burn-In / QA',
        hold: 'Security Hold',
        rejected: 'Decommissioned',
      },
    },
    inventoryColLabels: {
      controlNo: 'Asset Tag',
      retestDate: 'Audit / Renewal',
      expiryDate: 'Warranty / AMC',
      itemCode: 'SKU / Part ID',
      name: 'Hardware / Asset Name',
      challanNo: 'Delivery Note',
      quarantineQty: 'Staging',
      undertestQty: 'Burn-In QA',
      approvedQty: 'Ready / Deployed',
      holdQty: 'Sec Hold',
    },
    mfrColLabels: {
      rmCode: 'Hardware SKU',
      description: 'System Component',
      functionalCategory: 'Infra Layer',
      actualBatchQty: 'Total Kit Qty',
    },
  },

  Grocery: {
    nature: 'Grocery',
    label: 'Grocery, FMCG & Cold-Chain Retail',
    shortLabel: 'Grocery',
    defaultOrgId: 'ORG-GRC-601',
    defaultSubtitle: 'Central Grocery Distribution & Fresh Store',
    defaultEntityLabel: 'Supermart',
    defaultDivisionLabel: 'Fresh & FMCG',
    defaultStoreLabel: 'Cold & Dry Aisle',
    defaultReportFooter: 'Food Safety, Shelf-Life, Grocery Stock & Vendor Ledger',
    navLabels: {
      dashboard: 'Store Overview',
      mfr: 'Combo & Pack BOM',
      inventory: 'Grocery & Perishables',
      forecast: 'Shelf-Life Alerts',
      warehouses: 'Branches & Suppliers',
      reports: 'Reports (Excel & PDF)',
      integrations: 'POS & Accounts Sync',
      audit: 'Audit & Rectification',
      governance: 'Org, Access & Headers',
    },
    terms: {
      inventoryHeading: 'Grocery, Staples & Cold-Chain Stock',
      bomHeading: 'Combo Hamper & Repackaging BOM',
      batchUnitLabel: 'Retail Packs',
      controlNoLabel: 'FSSAI / Lot No',
      retestDateLabel: 'Freshness Check',
      expiryDateLabel: 'Use-By / Expiry',
      challanNoLabel: 'Delivery Invoice',
      vendorLabel: 'FMCG Distributor',
      locationLabel: 'Store / Cold Room',
      poLabel: 'Restock POs',
      stages: {
        approved: 'Fresh / Shelf-Ready',
        quarantine: 'Receiving Dock',
        undertest: 'Freshness Check',
        hold: 'Price / Pack Hold',
        rejected: 'Spoiled / Expired',
      },
    },
    inventoryColLabels: {
      controlNo: 'Lot / FSSAI Tag',
      retestDate: 'Freshness Check',
      expiryDate: 'Use-By Date',
      itemCode: 'SKU / Barcode',
      name: 'Grocery Item Name',
      challanNo: 'Invoice No',
      quarantineQty: 'Receiving Dock',
      undertestQty: 'Fresh Check',
      approvedQty: 'Shelf Ready',
      holdQty: 'On Hold',
    },
    mfrColLabels: {
      rmCode: 'Grocery SKU',
      description: 'Ingredient / Pack Item',
      functionalCategory: 'Aisle / Category',
      actualBatchQty: 'Total Pack Qty',
    },
  },

  Garments: {
    nature: 'Garments',
    label: 'Garments, Textile & Apparel Manufacturing',
    shortLabel: 'Garments',
    defaultOrgId: 'ORG-GRM-701',
    defaultSubtitle: 'Apparel Cutting, Stitching & Fabric Store',
    defaultEntityLabel: 'Apparel Unit',
    defaultDivisionLabel: 'Cutting & Sewing',
    defaultStoreLabel: 'Fabric & Trim',
    defaultReportFooter: 'Textile Lot, Style Tech-Pack BOM & Garment Quality Ledger',
    navLabels: {
      dashboard: 'Floor Overview',
      mfr: 'Style Tech-Pack BOM',
      inventory: 'Fabric & Trim Stock',
      forecast: 'Order Shortages',
      warehouses: 'Factories & Mills',
      reports: 'Reports (Excel & PDF)',
      integrations: 'D2C Store & Tally',
      audit: 'Audit & Rectification',
      governance: 'Org, Access & Headers',
    },
    terms: {
      inventoryHeading: 'Fabric Rolls, Yarn & Trims Register',
      bomHeading: 'Style Tech-Pack & Garment Consumption BOM',
      batchUnitLabel: 'Garments / Pcs',
      controlNoLabel: 'Dye Lot / Roll No',
      retestDateLabel: 'Shade / Shrinkage',
      expiryDateLabel: 'Season / Validity',
      challanNoLabel: 'Bale / Mill Challan',
      vendorLabel: 'Mill / Trim Vendor',
      locationLabel: 'Cutting / Finishing Bay',
      poLabel: 'Mill Purchase Orders',
      stages: {
        approved: '4-Point QC Passed',
        quarantine: 'Uninspected Rolls',
        undertest: 'Shrinkage / Shade Test',
        hold: 'Shade Band Hold',
        rejected: 'Rejected Fabric',
      },
    },
    inventoryColLabels: {
      controlNo: 'Dye Lot / Roll',
      retestDate: 'Shade Check',
      itemCode: 'Fabric / Trim Code',
      name: 'Fabric & Trim Description',
      challanNo: 'Mill Challan',
      quarantineQty: 'Uninspected',
      undertestQty: 'Shrinkage Test',
      approvedQty: 'QC Passed',
      holdQty: 'Shade Hold',
    },
    mfrColLabels: {
      rmCode: 'Fabric / Trim Code',
      description: 'Garment Component',
      functionalCategory: 'Apparel Part',
      actualBatchQty: 'Total Garment Req.',
    },
  },

  Electrical: {
    nature: 'Electrical',
    label: 'Electrical Switchgear, Cables & Projects',
    shortLabel: 'Electrical',
    defaultOrgId: 'ORG-ELC-801',
    defaultSubtitle: 'Switchgear Panel Works & Electrical Depot',
    defaultEntityLabel: 'Elec Works',
    defaultDivisionLabel: 'Switchgear Div',
    defaultStoreLabel: 'Panel Store',
    defaultReportFooter: 'Controlled Electrical Components, Panel BOM & Safety Test Ledger',
    navLabels: {
      dashboard: 'Works Overview',
      mfr: 'Panel & Wiring BOM',
      inventory: 'Electrical Inventory',
      forecast: 'Reorder & Test Alerts',
      warehouses: 'Sites & Contractors',
      reports: 'Reports (Excel & PDF)',
      integrations: 'Project & Billing Sync',
      audit: 'Audit & Rectification',
      governance: 'Org, Access & Headers',
    },
    terms: {
      inventoryHeading: 'Switchgear, Cable & Electrical Inventory',
      bomHeading: 'Control Panel & Circuit Wiring BOM',
      batchUnitLabel: 'Panels / Assemblies',
      controlNoLabel: 'Serial / Coil No',
      retestDateLabel: 'HV / Safety Test Due',
      expiryDateLabel: 'Insulation / Warranty',
      challanNoLabel: 'Supply Challan',
      vendorLabel: 'Electrical OEM',
      locationLabel: 'Store / Project Site',
      poLabel: 'Project POs',
      stages: {
        approved: 'HV Tested / Ready',
        quarantine: 'Site Receiving',
        undertest: 'Megger / HV Test',
        hold: 'Safety Hold',
        rejected: 'Faulty / Rejected',
      },
    },
    inventoryColLabels: {
      controlNo: 'Serial / Coil No',
      retestDate: 'Safety Test Due',
      itemCode: 'Component Code',
      name: 'Electrical Component',
      challanNo: 'Supply Challan',
      quarantineQty: 'Site Receiving',
      undertestQty: 'HV Testing',
      approvedQty: 'Tested Ready',
      holdQty: 'Safety Hold',
    },
    mfrColLabels: {
      rmCode: 'Component Code',
      description: 'Switchgear / Wire Spec',
      functionalCategory: 'Circuit Stage',
      actualBatchQty: 'Total Panel Req.',
    },
  },

  Government: {
    nature: 'Government',
    label: 'Government Department & Public Store',
    shortLabel: 'Government',
    defaultOrgId: 'ORG-GOV-901',
    defaultSubtitle: 'Public Works Depot & Tender Procurement Cell',
    defaultEntityLabel: 'Dept Unit',
    defaultDivisionLabel: 'Public Store',
    defaultStoreLabel: 'Central Depot',
    defaultReportFooter: 'Public Sector Audit-Compliant Store, Tender PO & Allotment Register',
    navLabels: {
      dashboard: 'Dept Overview',
      mfr: 'Sanctioned Kit BOM',
      inventory: 'Public Stock Register',
      forecast: 'Audit & Stock Alerts',
      warehouses: 'Depots & Empaneled Vendors',
      reports: 'Reports (Excel & PDF)',
      integrations: 'Treasury & Portal Sync',
      audit: 'Vigilance Audit Trail',
      approvals: 'Sanction & User Approvals',
      workers: 'Staff Pools & Analytics',
      governance: 'Dept ID, Access & Headers',
    },
    terms: {
      inventoryHeading: 'Government Central Store & Allotment Register',
      bomHeading: 'Sanctioned Scheme / Kit Allocation BOM',
      batchUnitLabel: 'Allotted Units',
      controlNoLabel: 'Voucher / Reg No',
      retestDateLabel: 'Audit / Inspect Due',
      expiryDateLabel: 'Validity / Shelf End',
      challanNoLabel: 'Govt Receipt Voucher',
      vendorLabel: 'Empaneled Vendor',
      locationLabel: 'District / Govt Depot',
      poLabel: 'Tender Supply Orders',
      stages: {
        approved: 'Verified & Passed',
        quarantine: 'Tender Receiving',
        undertest: 'Lab / Sample Check',
        hold: 'Audit Hold',
        rejected: 'Disallowed / Rejected',
      },
    },
    inventoryColLabels: {
      controlNo: 'Voucher / Reg No',
      retestDate: 'Inspect Due',
      itemCode: 'Store Item Code',
      name: 'Schedule Item Name',
      vendorName: 'Empaneled Vendor',
      challanNo: 'Govt Voucher',
      quarantineQty: 'Tender Recv.',
      undertestQty: 'Sample Check',
      approvedQty: 'Verified Stock',
      holdQty: 'Audit Hold',
    },
    mfrColLabels: {
      rmCode: 'Schedule Code',
      description: 'Sanctioned Item',
      functionalCategory: 'Scheme Head',
      actualBatchQty: 'Allotted Qty',
    },
  },

  Custom: {
    nature: 'Custom',
    label: 'Custom Organization Profile',
    shortLabel: 'Custom',
    defaultOrgId: 'ORG-CUS-100',
    defaultSubtitle: 'Custom Organization Operations & Inventory',
    defaultEntityLabel: 'Org Entity',
    defaultDivisionLabel: 'Division',
    defaultStoreLabel: 'Main Store',
    defaultReportFooter: 'Controlled Organization Inventory, BOM & Audit Trail',
    navLabels: {
      dashboard: 'Operations Overview',
      mfr: 'Master BOM & Planning',
      inventory: 'Inventory Register',
      forecast: 'Forecast & Alerts',
      warehouses: 'Locations & Vendors',
      reports: 'Reports (Excel & PDF)',
      integrations: 'External Sync',
      audit: 'Audit & Rectification',
      governance: 'Org, Access & Headers',
    },
    terms: {
      inventoryHeading: 'Organization Inventory & Lot Register',
      bomHeading: 'Master Bill of Materials (BOM) & Planning',
      batchUnitLabel: 'Planned Units',
      controlNoLabel: 'Control / Lot No',
      retestDateLabel: 'Review / Retest Date',
      expiryDateLabel: 'Expiry Date',
      challanNoLabel: 'Receipt / Challan',
      vendorLabel: 'Supplier / Vendor',
      locationLabel: 'Location / Store',
      poLabel: 'Purchase Orders',
      stages: {
        approved: 'Approved',
        quarantine: 'Quarantine',
        undertest: 'Undertest',
        hold: 'On Hold',
        rejected: 'Rejected',
      },
    },
    inventoryColLabels: {},
    mfrColLabels: {},
  },
};

export function resolveOrganizationProfile(
  nature?: OrganizationNature | string
): OrganizationProfile {
  if (nature && nature in ORGANIZATION_PROFILES) {
    return ORGANIZATION_PROFILES[nature as OrganizationNature];
  }
  return ORGANIZATION_PROFILES.Pharma;
}

export function buildColumnHeadersForNature(
  nature: OrganizationNature
): {
  inventoryColumns: HeaderColumnConfig[];
  mfrColumns: HeaderColumnConfig[];
} {
  const profile = resolveOrganizationProfile(nature);
  const inventoryColumns = INVENTORY_COLUMN_DEFAULTS.map((col) => ({
    ...col,
    label: profile.inventoryColLabels[col.key] || col.defaultLabel,
    visible: true,
  }));
  const mfrColumns = MFR_COLUMN_DEFAULTS.map((col) => ({
    ...col,
    label: profile.mfrColLabels[col.key] || col.defaultLabel,
    visible: true,
  }));
  return { inventoryColumns, mfrColumns };
}
