import type {
  ApiPotencySlot,
  BomLineItem,
  MaterialSubGroup,
  UomType,
} from '../types/inventory';

export interface ReferenceCatalogItem {
  itemCode: string;
  name: string;
  uom: UomType;
  groupName: string;
  subGroup: MaterialSubGroup;
  manufacturer: string;
  defaultRate: number;
  alternateCode: string;
}

// Clearly fictional demonstration reference catalog (no real vendor or employer data).
export const REFERENCE_ITEM_MASTER: ReferenceCatalogItem[] = [
  { itemCode: 'DEMO-API-001', name: 'Demo Active Ingredient Alpha', uom: 'KG', groupName: 'RAW MATERIAL(S) [DEMO]', subGroup: 'API', manufacturer: 'Demo Supplier 001', defaultRate: 2500, alternateCode: '' },
  { itemCode: 'DEMO-API-002', name: 'Demo Active Ingredient Beta', uom: 'KG', groupName: 'RAW MATERIAL(S) [DEMO]', subGroup: 'API', manufacturer: 'Demo Supplier 002', defaultRate: 1200, alternateCode: '' },
  { itemCode: 'DEMO-DIL-001', name: 'Demo Diluent Grade 102', uom: 'KG', groupName: 'RAW MATERIAL(S) [DEMO]', subGroup: 'Compensating Diluent', manufacturer: 'Demo Supplier 003', defaultRate: 320, alternateCode: 'DEMO-DIL-002' },
  { itemCode: 'DEMO-DIL-002', name: 'Demo Diluent Grade B', uom: 'KG', groupName: 'RAW MATERIAL(S) [DEMO]', subGroup: 'Compensating Diluent', manufacturer: 'Demo Supplier 004', defaultRate: 350, alternateCode: '' },
  { itemCode: 'DEMO-EXC-001', name: 'Demo Binder Powder', uom: 'KG', groupName: 'RAW MATERIAL(S) [DEMO]', subGroup: 'Excipient', manufacturer: 'Demo Supplier 005', defaultRate: 700, alternateCode: '' },
  { itemCode: 'DEMO-EXC-002', name: 'Demo Disintegrant Powder A', uom: 'KG', groupName: 'RAW MATERIAL(S) [DEMO]', subGroup: 'Excipient', manufacturer: 'Demo Supplier 005', defaultRate: 850, alternateCode: '' },
  { itemCode: 'DEMO-EXC-003', name: 'Demo Flow Aid Excipient', uom: 'KG', groupName: 'RAW MATERIAL(S) [DEMO]', subGroup: 'Excipient', manufacturer: 'Demo Supplier 003', defaultRate: 650, alternateCode: '' },
  { itemCode: 'DEMO-EXC-004', name: 'Demo Glidant Purified Grade', uom: 'KG', groupName: 'RAW MATERIAL(S) [DEMO]', subGroup: 'Excipient', manufacturer: 'Demo Supplier 004', defaultRate: 45, alternateCode: '' },
  { itemCode: 'DEMO-EXC-005', name: 'Demo Lubricant Vegetable Grade', uom: 'KG', groupName: 'RAW MATERIAL(S) [DEMO]', subGroup: 'Excipient', manufacturer: 'Demo Supplier 001', defaultRate: 190, alternateCode: '' },
  { itemCode: 'DEMO-SOL-001', name: 'Demo Process Solvent A', uom: 'Ltr', groupName: 'RAW MATERIAL(S) [DEMO]', subGroup: 'Solvent', manufacturer: 'Demo Supplier 006', defaultRate: 500, alternateCode: '' },
  { itemCode: 'DEMO-COT-001', name: 'Demo Film Former Polymer E5', uom: 'KG', groupName: 'RAW MATERIAL(S) [DEMO]', subGroup: 'Coating', manufacturer: 'Demo Supplier 006', defaultRate: 920, alternateCode: 'DEMO-COT-002' },
  { itemCode: 'DEMO-COT-002', name: 'Demo Plasticizer Grade 6000', uom: 'KG', groupName: 'RAW MATERIAL(S) [DEMO]', subGroup: 'Coating', manufacturer: 'Demo Supplier 002', defaultRate: 240, alternateCode: '' },
  { itemCode: 'DEMO-COT-003', name: 'Demo Opacifier White Grade', uom: 'KG', groupName: 'RAW MATERIAL(S) [DEMO]', subGroup: 'Colour', manufacturer: 'Demo Supplier 006', defaultRate: 880, alternateCode: '' },
  { itemCode: 'DEMO-COT-004', name: 'Demo Colorant Yellow Grade', uom: 'KG', groupName: 'RAW MATERIAL(S) [DEMO]', subGroup: 'Colour', manufacturer: 'Demo Supplier 004', defaultRate: 1800, alternateCode: '' },
  { itemCode: 'DEMO-SOL-002', name: 'Demo Coating Solvent B', uom: 'Ltr', groupName: 'RAW MATERIAL(S) [DEMO]', subGroup: 'Solvent', manufacturer: 'Demo Supplier 001', defaultRate: 150, alternateCode: '' },
];

export const ZERODOL_P_API_SLOTS: ApiPotencySlot[] = [
  {
    slot: 'API-1 / DIL-1',
    apiRmCode: 'DEMO-MAT-001',
    linkedDiluentCode: 'DEMO-MAT-007',
    coaAssayPct: 100.0,
    coaLodPct: 0.0,
  },
  {
    slot: 'API-2 / DIL-1',
    apiRmCode: 'DEMO-MAT-002',
    linkedDiluentCode: 'DEMO-MAT-007',
    coaAssayPct: 100.0,
    coaLodPct: 0.0,
  },
];

export const ZERODOL_P_BOM_ITEMS: BomLineItem[] = [
  { srNo: 1, part: 'A', rmCode: 'DEMO-MAT-001', description: 'Demo Active Ingredient Alpha', approvedSource: 'DV001 - Demo Vendor 001', functionalCategory: 'Active (API-1)', qtyPerStandardBatch: 250.0, uom: 'KG', isSolid: true },
  { srNo: 2, part: 'A', rmCode: 'DEMO-MAT-002', description: 'Demo Active Ingredient Beta', approvedSource: 'DV002 - Demo Vendor 002', functionalCategory: 'Active (API-2)', qtyPerStandardBatch: 100.0, uom: 'KG', isSolid: true },
  { srNo: 3, part: 'A', rmCode: 'DEMO-MAT-007', description: 'Demo Diluent Grade 102 (Compensating)', approvedSource: 'DV003 - Demo Vendor 003', functionalCategory: 'Diluent', qtyPerStandardBatch: 40.0, uom: 'KG', isSolid: true },
  { srNo: 4, part: 'A', rmCode: 'DEMO-MAT-005', description: 'Demo Disintegrant Powder A', approvedSource: 'DV005 - Demo Vendor 005', functionalCategory: 'Superdisintegrant', qtyPerStandardBatch: 15.0, uom: 'KG', isSolid: true },
  { srNo: 5, part: 'A', rmCode: 'DEMO-MAT-006', description: 'Demo Flow Aid Excipient', approvedSource: 'DV003 - Demo Vendor 003', functionalCategory: 'Glidant', qtyPerStandardBatch: 2.0, uom: 'KG', isSolid: true },
  { srNo: 6, part: 'A', rmCode: 'DEMO-MAT-013', description: 'Demo Lubricant Vegetable Grade', approvedSource: 'DV001 - Demo Vendor 001', functionalCategory: 'Lubricant', qtyPerStandardBatch: 5.0, uom: 'KG', isSolid: true },
  { srNo: 7, part: 'A', rmCode: 'DEMO-MAT-008', description: 'Demo Process Solvent A*', approvedSource: 'DV005 - Demo Vendor 005', functionalCategory: 'Granulating Solvent', qtyPerStandardBatch: 6.5, uom: 'Ltr', isSolid: false, isSolvent: true },
  { srNo: 8, part: 'B', rmCode: 'DEMO-MAT-010', description: 'Demo Film Former Polymer E5', approvedSource: 'DV006 - Demo Vendor 006', functionalCategory: 'Film Former', qtyPerStandardBatch: 5.0, uom: 'KG', isSolid: true },
  { srNo: 9, part: 'B', rmCode: 'DEMO-MAT-017', description: 'Demo Opacifier White Grade', approvedSource: 'DV006 - Demo Vendor 006', functionalCategory: 'Opacifier', qtyPerStandardBatch: 1.25, uom: 'KG', isSolid: true },
  { srNo: 10, part: 'B', rmCode: 'DEMO-MAT-004', description: 'Demo Colorant Yellow Grade', approvedSource: 'DV004 - Demo Vendor 004', functionalCategory: 'Colorant', qtyPerStandardBatch: 0.5, uom: 'KG', isSolid: true },
  { srNo: 11, part: 'B', rmCode: 'DEMO-MAT-012', description: 'Demo Process Solvent B*', approvedSource: 'DV003 - Demo Vendor 003', functionalCategory: 'Coating Solvent', qtyPerStandardBatch: 12.0, uom: 'Ltr', isSolid: false, isSolvent: true },
];

export const HCQS_200_API_SLOTS: ApiPotencySlot[] = [
  {
    slot: 'API-1 / DIL-1',
    apiRmCode: 'DEMO-MAT-003',
    linkedDiluentCode: 'DEMO-MAT-009',
    coaAssayPct: 100.0,
    coaLodPct: 0.0,
  },
];

export const HCQS_200_BOM_ITEMS: BomLineItem[] = [
  { srNo: 1, part: 'A', rmCode: 'DEMO-MAT-003', description: 'Demo Active Ingredient Gamma', approvedSource: 'DV003 - Demo Vendor 003', functionalCategory: 'Active (API)', qtyPerStandardBatch: 200.0, uom: 'KG', isSolid: true },
  { srNo: 2, part: 'A', rmCode: 'DEMO-MAT-009', description: 'Demo Diluent Grade B (Compensating)', approvedSource: 'DV004 - Demo Vendor 004', functionalCategory: 'Diluent', qtyPerStandardBatch: 25.0, uom: 'KG', isSolid: true },
  { srNo: 3, part: 'A', rmCode: 'DEMO-MAT-015', description: 'Demo Binder Starch Grade', approvedSource: 'DV004 - Demo Vendor 004', functionalCategory: 'Diluent / Binder', qtyPerStandardBatch: 30.0, uom: 'KG', isSolid: true },
  { srNo: 4, part: 'A', rmCode: 'DEMO-MAT-014', description: 'Demo Surfactant Grade 80', approvedSource: 'DV002 - Demo Vendor 002', functionalCategory: 'Wetting Agent', qtyPerStandardBatch: 1.0, uom: 'KG', isSolid: true },
  { srNo: 5, part: 'A', rmCode: 'DEMO-MAT-006', description: 'Demo Flow Aid Excipient', approvedSource: 'DV003 - Demo Vendor 003', functionalCategory: 'Glidant', qtyPerStandardBatch: 3.5, uom: 'KG', isSolid: true },
  { srNo: 6, part: 'A', rmCode: 'DEMO-MAT-016', description: 'Demo Glidant Purified Grade', approvedSource: 'DV005 - Demo Vendor 005', functionalCategory: 'Glidant / Anti-adherent', qtyPerStandardBatch: 6.0, uom: 'KG', isSolid: true },
  { srNo: 7, part: 'A', rmCode: 'DEMO-MAT-013', description: 'Demo Lubricant Vegetable Grade', approvedSource: 'DV001 - Demo Vendor 001', functionalCategory: 'Lubricant', qtyPerStandardBatch: 4.0, uom: 'KG', isSolid: true },
  { srNo: 8, part: 'B', rmCode: 'DEMO-MAT-010', description: 'Demo Film Former Polymer E5', approvedSource: 'DV006 - Demo Vendor 006', functionalCategory: 'Film Former', qtyPerStandardBatch: 3.0, uom: 'KG', isSolid: true },
  { srNo: 9, part: 'B', rmCode: 'DEMO-MAT-011', description: 'Demo Film Former Polymer E15', approvedSource: 'DV006 - Demo Vendor 006', functionalCategory: 'Film Former', qtyPerStandardBatch: 4.5, uom: 'KG', isSolid: true },
  { srNo: 10, part: 'B', rmCode: 'DEMO-MAT-017', description: 'Demo Opacifier White Grade', approvedSource: 'DV006 - Demo Vendor 006', functionalCategory: 'Opacifier', qtyPerStandardBatch: 1.5, uom: 'KG', isSolid: true },
];

export const DEFAULT_MFR_API_SLOTS = ZERODOL_P_API_SLOTS;
export const DEFAULT_MFR_BOM_ITEMS = ZERODOL_P_BOM_ITEMS;
