import type { MaterialLotDoc, MaterialSubGroup, UomType } from '../types/inventory';

type RawRowTuple = [
  controlNo: string,
  retestDate: string,
  expiryDate: string,
  batchDate: string,
  source: string,
  docCode: string,
  docDate: string,
  materialCode: string,
  uomLabel: string,
  materialName: string,
  groupCode: 'A' | 'C' | 'E',
  vendorCode: string,
  vendorName: string,
  challanNo: string,
  challanDate: string,
  retestPeriod: number,
  poRate: number,
  materialValue: number,
  quarantineQty: number,
  undertestQty: number,
  approvedQty: number,
];

// Clearly fictional demonstration inventory records for sandbox/demo exploration only.
// No real employer, vendor, challan, pricing, or production transaction data is included.
const DEMO_INVENTORY_ROWS: RawRowTuple[] = [
  ['DEMO-CTRL-0001', '2027-09-30', '2030-06-30', '2025-07-01', 'L', 'DEMO-DOC-0001', '2026-01-10', 'DEMO-MAT-001', 'Kgs.', 'Demo Active Ingredient Alpha', 'A', 'DV001', 'Demo Vendor 001', 'DEMO-CHALLAN-0001', '2026-01-05', 365, 1000, 120000, 0, 0, 120],
  ['DEMO-CTRL-0002', '2027-11-30', '2030-08-31', '2025-08-01', 'L', 'DEMO-DOC-0002', '2026-01-12', 'DEMO-MAT-001', 'Kgs.', 'Demo Active Ingredient Alpha', 'A', 'DV001', 'Demo Vendor 001', 'DEMO-CHALLAN-0002', '2026-01-08', 365, 1050, 210000, 0, 0, 200],
  ['DEMO-CTRL-0003', '', '2030-09-30', '2025-09-01', 'C', 'DEMO-DOC-0003', '2026-02-01', 'DEMO-MAT-002', 'Kgs.', 'Demo Active Ingredient Beta', 'A', 'DV002', 'Demo Vendor 002', 'DEMO-CHALLAN-0003', '2026-01-25', 365, 2500, 375000, 0, 150, 0],
  ['DEMO-CTRL-0004', '', '2030-10-31', '2025-10-01', 'C', 'DEMO-DOC-0004', '2026-02-05', 'DEMO-MAT-002', 'Kgs.', 'Demo Active Ingredient Beta', 'A', 'DV002', 'Demo Vendor 002', 'DEMO-CHALLAN-0004', '2026-02-02', 365, 2400, 240000, 0, 100, 0],
  ['DEMO-CTRL-0005', '2027-10-15', '2029-12-31', '2025-04-01', 'L', 'DEMO-DOC-0005', '2026-02-10', 'DEMO-MAT-003', 'Kgs.', 'Demo Active Ingredient Gamma', 'A', 'DV003', 'Demo Vendor 003', 'DEMO-CHALLAN-0005', '2026-02-07', 365, 450, 135000, 0, 0, 300],
  ['DEMO-CTRL-0006', '2027-12-15', '2029-11-30', '2025-03-01', 'L', 'DEMO-DOC-0006', '2026-02-14', 'DEMO-MAT-004', 'Kgs.', 'Demo Colorant Yellow Grade', 'C', 'DV004', 'Demo Vendor 004', 'DEMO-CHALLAN-0006', '2026-02-11', 545, 1800, 36000, 0, 0, 20],
  ['DEMO-CTRL-0007', '2027-08-31', '2029-06-30', '2025-06-01', 'L', 'DEMO-DOC-0007', '2026-02-18', 'DEMO-MAT-005', 'Kgs.', 'Demo Disintegrant Powder A', 'E', 'DV005', 'Demo Vendor 005', 'DEMO-CHALLAN-0007', '2026-02-15', 365, 800, 64000, 0, 0, 80],
  ['DEMO-CTRL-0008', '2027-09-20', '2029-05-31', '2025-05-15', 'L', 'DEMO-DOC-0008', '2026-02-20', 'DEMO-MAT-006', 'Kgs.', 'Demo Flow Aid Excipient', 'E', 'DV003', 'Demo Vendor 003', 'DEMO-CHALLAN-0008', '2026-02-18', 365, 650, 19500, 0, 0, 30],
  ['DEMO-CTRL-0009', '', '2029-10-31', '2025-10-15', 'L', 'DEMO-DOC-0009', '2026-02-22', 'DEMO-MAT-006', 'Kgs.', 'Demo Flow Aid Excipient', 'E', 'DV006', 'Demo Vendor 006', 'DEMO-CHALLAN-0009', '2026-02-20', 365, 650, 26000, 0, 40, 0],
  ['DEMO-CTRL-0010', '2027-10-01', '2030-12-31', '2025-12-01', 'L', 'DEMO-DOC-0010', '2026-02-25', 'DEMO-MAT-007', 'Kgs.', 'Demo Diluent Grade 102', 'E', 'DV003', 'Demo Vendor 003', 'DEMO-CHALLAN-0010', '2026-02-22', 365, 320, 48000, 0, 0, 150],
  ['DEMO-CTRL-0011', '', '2030-09-30', '2025-09-30', 'L', 'DEMO-DOC-0011', '2026-03-01', 'DEMO-MAT-008', 'Ltrs.', 'Demo Process Solvent A', 'E', 'DV005', 'Demo Vendor 005', 'DEMO-CHALLAN-0011', '2026-02-26', 365, 500, 10000, 20, 0, 0],
  ['DEMO-CTRL-0012', '2027-09-15', '2029-11-30', '2025-11-01', 'L', 'DEMO-DOC-0012', '2026-03-03', 'DEMO-MAT-009', 'Kgs.', 'Demo Diluent Grade B', 'E', 'DV004', 'Demo Vendor 004', 'DEMO-CHALLAN-0012', '2026-03-01', 365, 290, 58000, 0, 200, 0],
  ['DEMO-CTRL-0013', '2027-09-25', '2029-04-30', '2025-04-15', 'L', 'DEMO-DOC-0013', '2026-03-05', 'DEMO-MAT-010', 'Kgs.', 'Demo Film Former Polymer E5', 'E', 'DV006', 'Demo Vendor 006', 'DEMO-CHALLAN-0013', '2026-03-02', 365, 920, 92000, 0, 0, 100],
  ['DEMO-CTRL-0014', '', '2029-06-30', '2025-06-15', 'L', 'DEMO-DOC-0014', '2026-03-08', 'DEMO-MAT-011', 'Kgs.', 'Demo Film Former Polymer E15', 'E', 'DV006', 'Demo Vendor 006', 'DEMO-CHALLAN-0014', '2026-03-04', 365, 950, 47500, 0, 50, 0],
  ['DEMO-CTRL-0015', '2027-08-15', '2029-05-31', '2025-05-01', 'L', 'DEMO-DOC-0015', '2026-03-10', 'DEMO-MAT-012', 'Ltrs.', 'Demo Process Solvent B', 'E', 'DV003', 'Demo Vendor 003', 'DEMO-CHALLAN-0015', '2026-03-06', 365, 220, 22000, 0, 0, 100],
  ['DEMO-CTRL-0016', '2027-09-30', '2030-01-31', '2025-02-01', 'L', 'DEMO-DOC-0016', '2026-03-12', 'DEMO-MAT-013', 'Kgs.', 'Demo Lubricant Vegetable Grade', 'E', 'DV001', 'Demo Vendor 001', 'DEMO-CHALLAN-0016', '2026-03-09', 365, 190, 19000, 0, 0, 100],
  ['DEMO-CTRL-0017', '2027-10-10', '2029-09-30', '2025-09-01', 'L', 'DEMO-DOC-0017', '2026-03-15', 'DEMO-MAT-014', 'Kgs.', 'Demo Surfactant Grade 80', 'E', 'DV002', 'Demo Vendor 002', 'DEMO-CHALLAN-0017', '2026-03-11', 365, 260, 13000, 0, 50, 0],
  ['DEMO-CTRL-0018', '2027-10-20', '2029-12-31', '2025-12-10', 'L', 'DEMO-DOC-0018', '2026-03-18', 'DEMO-MAT-015', 'Kgs.', 'Demo Binder Starch Grade', 'E', 'DV004', 'Demo Vendor 004', 'DEMO-CHALLAN-0018', '2026-03-14', 365, 110, 44000, 0, 0, 400],
  ['DEMO-CTRL-0019', '2027-11-05', '2030-03-31', '2025-03-15', 'L', 'DEMO-DOC-0019', '2026-03-20', 'DEMO-MAT-016', 'Kgs.', 'Demo Glidant Purified Grade', 'E', 'DV005', 'Demo Vendor 005', 'DEMO-CHALLAN-0019', '2026-03-16', 365, 45, 4500, 0, 0, 100],
  ['DEMO-CTRL-0020', '2027-11-20', '2030-12-31', '2025-12-01', 'L', 'DEMO-DOC-0020', '2026-03-22', 'DEMO-MAT-017', 'Kgs.', 'Demo Opacifier White Grade', 'C', 'DV006', 'Demo Vendor 006', 'DEMO-CHALLAN-0020', '2026-03-18', 365, 880, 52800, 0, 0, 60],
];

function inferSubGroup(code: string, groupCode: 'A' | 'C' | 'E'): MaterialSubGroup {
  if (groupCode === 'A') return 'API';
  if (groupCode === 'C' || code === 'DEMO-MAT-017') return 'Colour';
  if (code === 'DEMO-MAT-007' || code === 'DEMO-MAT-009') return 'Compensating Diluent';
  if (code === 'DEMO-MAT-008' || code === 'DEMO-MAT-012') return 'Solvent';
  if (code === 'DEMO-MAT-010' || code === 'DEMO-MAT-011') return 'Coating';
  return 'Excipient';
}

export function buildRmRegisterLots(
  ownerId: string,
  workspaceId: string,
  warehouseId: string
): MaterialLotDoc[] {
  return DEMO_INVENTORY_ROWS.map((row) => {
    const [
      controlNo,
      retestDate,
      expiryDate,
      batchDate,
      materialSource,
      docCode,
      docDate,
      itemCode,
      uomLabel,
      name,
      groupCode,
      vendorCode,
      vendorName,
      challanNo,
      challanDate,
      retestPeriodDays,
      poRate,
      materialValue,
      quarantineQty,
      undertestQty,
      approvedQty,
    ] = row;

    const uom: UomType = uomLabel.toLowerCase().startsWith('ltr') ? 'Ltr' : 'KG';
    const subGroup = inferSubGroup(itemCode, groupCode);

    return {
      id: `demo_${controlNo.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      ownerId,
      workspaceId,
      entityCode: 'DEMO-ENT',
      divisionCode: 'D',
      storeCode: '1',
      materialType: 'RM',
      itemCode,
      controlNo,
      barcode: controlNo,
      name,
      uom,
      groupName: 'RAW MATERIAL(S) [DEMO]',
      groupCode,
      subGroup,
      manufacturer: vendorName,
      vendorCode,
      vendorName,
      warehouseId,
      materialSource,
      docCode,
      docDate,
      batchDate,
      expiryDate,
      challanNo,
      challanDate,
      retestDate,
      retestPeriodDays,
      poRate,
      materialValue,
      quarantineQty,
      undertestQty,
      approvedQty,
      holdQty: 0,
      rejectedQty: 0,
      rejectedOwnQty: 0,
      rejectedPartyQty: 0,
      rejectedIssuedQty: 0,
      minStock: 25,
      reorderLevel: itemCode === 'DEMO-MAT-002' ? 200 : itemCode === 'DEMO-MAT-015' ? 150 : 50,
      reserveQty: 0,
      alternateCode: itemCode === 'DEMO-MAT-010' ? 'DEMO-MAT-011' : itemCode === 'DEMO-MAT-007' ? 'DEMO-MAT-009' : '',
      sourceCollection: 'register',
    };
  });
}
