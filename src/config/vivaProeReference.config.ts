// Reference catalog for Siemens Viva-ProE inspired laboratory workflows.
// IMPORTANT: These are ONLY reference assay category/name templates with NO invented cut-offs,
// clinical ranges, units, methodologies, or manufacturer-approved specifications.
// Users must configure, validate, and authorize every assay before running tests.

import type { VivaAssayCategory, VivaSubmoduleKey, VivaTestingPurpose } from '../types/vivaProe.ts';

export const VIVA_MODEL_REFERENCE_SPEC = {
  modelLabel: 'Siemens Healthineers Viva-ProE (Reference Only)',
  samplePositions: 50,
  auxiliaryPositions: 12,
  openChannels: 10,
  disclaimer:
    'Published Viva-ProE reference capacities only. Verify actual hardware configuration, software version, and manufacturer interface documentation before enabling connectivity.',
} as const;

export const VIVA_SUBMODULES: Array<{
  key: VivaSubmoduleKey;
  code: string;
  label: string;
  group: 'Overview & Intake' | 'Assays & Testing' | 'Inventory & Quality' | 'Execution & Results' | 'Governance & Config';
}> = [
  { key: 'dashboard', code: 'A', label: 'Lab Executive Dashboard', group: 'Overview & Intake' },
  { key: 'registration', code: 'B', label: 'Patient / Sample Registration', group: 'Overview & Intake' },
  { key: 'accessioning', code: 'C', label: 'Specimen Accessioning', group: 'Overview & Intake' },
  { key: 'test_requests', code: 'D', label: 'Test Request Management', group: 'Overview & Intake' },
  { key: 'assays', code: 'E', label: 'Assay Master Management', group: 'Assays & Testing' },
  { key: 'doa_tox', code: 'F', label: 'Drug Testing & Toxicology', group: 'Assays & Testing' },
  { key: 'tdm', code: 'G', label: 'Therapeutic Drug Monitoring', group: 'Assays & Testing' },
  { key: 'isd', code: 'H', label: 'Immunosuppressant Testing (ISD)', group: 'Assays & Testing' },
  { key: 'svt', code: 'I', label: 'Specimen Validity Testing', group: 'Assays & Testing' },
  { key: 'reagents', code: 'J', label: 'Reagent Inventory (SAP MM)', group: 'Inventory & Quality' },
  { key: 'calibration', code: 'K', label: 'Calibration Management', group: 'Inventory & Quality' },
  { key: 'qc', code: 'L', label: 'Quality Control & Westgard', group: 'Inventory & Quality' },
  { key: 'analyzers', code: 'M', label: 'Analyzer Management', group: 'Inventory & Quality' },
  { key: 'queue', code: 'N', label: 'Sample Processing Queue', group: 'Execution & Results' },
  { key: 'results', code: 'O', label: 'Results Management', group: 'Execution & Results' },
  { key: 'review_approval', code: 'P', label: 'Result Review & Approval', group: 'Execution & Results' },
  { key: 'reports', code: 'Q', label: 'Laboratory Reports', group: 'Execution & Results' },
  { key: 'maintenance', code: 'R', label: 'Instrument Maintenance', group: 'Governance & Config' },
  { key: 'audit', code: 'S', label: 'Laboratory Audit Trail', group: 'Governance & Config' },
  { key: 'config', code: 'T', label: 'Configuration & Integrations', group: 'Governance & Config' },
];

export const VIVA_CATEGORY_LABELS: Record<VivaAssayCategory, string> = {
  DOA_TOXICOLOGY: 'Drugs of Abuse / Toxicology',
  TDM: 'Therapeutic Drug Monitoring (TDM)',
  ISD: 'Immunosuppressant Drug Testing (ISD)',
  SERUM_TOXICOLOGY: 'Serum Toxicology',
  SPECIMEN_VALIDITY: 'Specimen Validity Testing (SVT)',
};

export const VIVA_REFERENCE_ASSAY_TEMPLATES: Array<{
  assayCode: string;
  assayName: string;
  category: VivaAssayCategory;
  testingPurpose: VivaTestingPurpose;
  defaultSpecimenTypeHint: string;
}> = [
  // A. Drugs of Abuse / Toxicology
  { assayCode: 'DOA-AMP', assayName: 'Amphetamines', category: 'DOA_TOXICOLOGY', testingPurpose: 'SCREENING', defaultSpecimenTypeHint: 'Urine' },
  { assayCode: 'DOA-BAR', assayName: 'Barbiturates', category: 'DOA_TOXICOLOGY', testingPurpose: 'SCREENING', defaultSpecimenTypeHint: 'Urine' },
  { assayCode: 'DOA-BZO', assayName: 'Benzodiazepines', category: 'DOA_TOXICOLOGY', testingPurpose: 'SCREENING', defaultSpecimenTypeHint: 'Urine' },
  { assayCode: 'DOA-THC', assayName: 'Cannabinoids', category: 'DOA_TOXICOLOGY', testingPurpose: 'SCREENING', defaultSpecimenTypeHint: 'Urine' },
  { assayCode: 'DOA-COC', assayName: 'Cocaine Metabolite', category: 'DOA_TOXICOLOGY', testingPurpose: 'SCREENING', defaultSpecimenTypeHint: 'Urine' },
  { assayCode: 'DOA-MTD', assayName: 'Methadone', category: 'DOA_TOXICOLOGY', testingPurpose: 'SCREENING', defaultSpecimenTypeHint: 'Urine' },
  { assayCode: 'DOA-MET', assayName: 'Methamphetamine', category: 'DOA_TOXICOLOGY', testingPurpose: 'SCREENING', defaultSpecimenTypeHint: 'Urine' },
  { assayCode: 'DOA-OPI', assayName: 'Opiates', category: 'DOA_TOXICOLOGY', testingPurpose: 'SCREENING', defaultSpecimenTypeHint: 'Urine' },
  { assayCode: 'DOA-OXY', assayName: 'Oxycodone', category: 'DOA_TOXICOLOGY', testingPurpose: 'SCREENING', defaultSpecimenTypeHint: 'Urine' },
  { assayCode: 'DOA-BUP', assayName: 'Buprenorphine', category: 'DOA_TOXICOLOGY', testingPurpose: 'SCREENING', defaultSpecimenTypeHint: 'Urine' },
  { assayCode: 'DOA-FEN', assayName: 'Fentanyl', category: 'DOA_TOXICOLOGY', testingPurpose: 'SCREENING', defaultSpecimenTypeHint: 'Urine' },
  { assayCode: 'DOA-TRM', assayName: 'Tramadol', category: 'DOA_TOXICOLOGY', testingPurpose: 'SCREENING', defaultSpecimenTypeHint: 'Urine' },
  { assayCode: 'DOA-KET', assayName: 'Ketamine', category: 'DOA_TOXICOLOGY', testingPurpose: 'SCREENING', defaultSpecimenTypeHint: 'Urine' },
  { assayCode: 'DOA-LSD', assayName: 'LSD', category: 'DOA_TOXICOLOGY', testingPurpose: 'SCREENING', defaultSpecimenTypeHint: 'Urine' },
  // B. Therapeutic Drug Monitoring & Immunosuppressants
  { assayCode: 'TDM-AMK', assayName: 'Amikacin', category: 'TDM', testingPurpose: 'QUANTITATIVE', defaultSpecimenTypeHint: 'Serum / Plasma' },
  { assayCode: 'TDM-CBZ', assayName: 'Carbamazepine', category: 'TDM', testingPurpose: 'QUANTITATIVE', defaultSpecimenTypeHint: 'Serum / Plasma' },
  { assayCode: 'ISD-CSA', assayName: 'Cyclosporine', category: 'ISD', testingPurpose: 'QUANTITATIVE', defaultSpecimenTypeHint: 'Whole Blood' },
  { assayCode: 'TDM-DIG', assayName: 'Digoxin', category: 'TDM', testingPurpose: 'QUANTITATIVE', defaultSpecimenTypeHint: 'Serum / Plasma' },
  { assayCode: 'TDM-GEN', assayName: 'Gentamicin', category: 'TDM', testingPurpose: 'QUANTITATIVE', defaultSpecimenTypeHint: 'Serum / Plasma' },
  { assayCode: 'TDM-MTX', assayName: 'Methotrexate', category: 'TDM', testingPurpose: 'QUANTITATIVE', defaultSpecimenTypeHint: 'Serum / Plasma' },
  { assayCode: 'TDM-PHB', assayName: 'Phenobarbital', category: 'TDM', testingPurpose: 'QUANTITATIVE', defaultSpecimenTypeHint: 'Serum / Plasma' },
  { assayCode: 'TDM-PHT', assayName: 'Phenytoin', category: 'TDM', testingPurpose: 'QUANTITATIVE', defaultSpecimenTypeHint: 'Serum / Plasma' },
  { assayCode: 'ISD-TAC', assayName: 'Tacrolimus', category: 'ISD', testingPurpose: 'QUANTITATIVE', defaultSpecimenTypeHint: 'Whole Blood' },
  { assayCode: 'TDM-THE', assayName: 'Theophylline', category: 'TDM', testingPurpose: 'QUANTITATIVE', defaultSpecimenTypeHint: 'Serum / Plasma' },
  { assayCode: 'TDM-VPA', assayName: 'Valproic Acid', category: 'TDM', testingPurpose: 'QUANTITATIVE', defaultSpecimenTypeHint: 'Serum / Plasma' },
  { assayCode: 'TDM-VAN', assayName: 'Vancomycin', category: 'TDM', testingPurpose: 'QUANTITATIVE', defaultSpecimenTypeHint: 'Serum / Plasma' },
  // C. Serum Toxicology
  { assayCode: 'STX-ACT', assayName: 'Acetaminophen', category: 'SERUM_TOXICOLOGY', testingPurpose: 'QUANTITATIVE', defaultSpecimenTypeHint: 'Serum / Plasma' },
  { assayCode: 'STX-BAR', assayName: 'Barbiturates (Serum)', category: 'SERUM_TOXICOLOGY', testingPurpose: 'SCREENING', defaultSpecimenTypeHint: 'Serum / Plasma' },
  { assayCode: 'STX-BZO', assayName: 'Benzodiazepines (Serum)', category: 'SERUM_TOXICOLOGY', testingPurpose: 'SCREENING', defaultSpecimenTypeHint: 'Serum / Plasma' },
  { assayCode: 'STX-SAL', assayName: 'Salicylic Acid', category: 'SERUM_TOXICOLOGY', testingPurpose: 'QUANTITATIVE', defaultSpecimenTypeHint: 'Serum / Plasma' },
  { assayCode: 'STX-TCA', assayName: 'Tricyclic Antidepressants', category: 'SERUM_TOXICOLOGY', testingPurpose: 'SCREENING', defaultSpecimenTypeHint: 'Serum / Plasma' },
  // D. Specimen Validity Testing
  { assayCode: 'SVT-CRE', assayName: 'Creatinine', category: 'SPECIMEN_VALIDITY', testingPurpose: 'VALIDITY', defaultSpecimenTypeHint: 'Urine' },
  { assayCode: 'SVT-NIT', assayName: 'Nitrite', category: 'SPECIMEN_VALIDITY', testingPurpose: 'VALIDITY', defaultSpecimenTypeHint: 'Urine' },
  { assayCode: 'SVT-OXD', assayName: 'Oxidants', category: 'SPECIMEN_VALIDITY', testingPurpose: 'VALIDITY', defaultSpecimenTypeHint: 'Urine' },
  { assayCode: 'SVT-PH', assayName: 'pH', category: 'SPECIMEN_VALIDITY', testingPurpose: 'VALIDITY', defaultSpecimenTypeHint: 'Urine' },
  { assayCode: 'SVT-SPG', assayName: 'Specific Gravity', category: 'SPECIMEN_VALIDITY', testingPurpose: 'VALIDITY', defaultSpecimenTypeHint: 'Urine' },
];

export const VIVA_COMPLIANCE_REFERENCES = [
  'ALCOA+ Data Integrity Principles',
  '21 CFR Part 11 (where applicable)',
  'EU GMP Annex 11 (where applicable)',
  'ISO 15189 (medical laboratories, where applicable)',
  'ISO/IEC 17025 (testing laboratories, where applicable)',
  'Applicable Indian healthcare & privacy regulations',
] as const;

export const VIVA_WESTGARD_RULES = ['1_2s', '1_3s', '2_2s', 'R_4s', '4_1s', '10_x'] as const;

export const VIVA_ERP_INTEGRATIONS = [
  { erpModule: 'SAP QM', scope: 'Inspection requests, deviations, CAPA, quality review & disposition', targetKey: 'qm' },
  { erpModule: 'LIMS', scope: 'Sample lifecycle, test requests, assay assignment & retention', targetKey: 'suite_lims' },
  { erpModule: 'SAP MM', scope: 'Reagent procurement, PO, GRN, lot/batch, expiry & FEFO stock', targetKey: 'mm' },
  { erpModule: 'EDMS', scope: 'SOPs, test methods, validation docs, calibration & QC procedures', targetKey: 'suite_edms' },
  { erpModule: 'SAP PM', scope: 'Equipment master, preventive maintenance, breakdown & service log', targetKey: 'pm' },
  { erpModule: 'BI / Analytics', scope: 'Volume, turnaround time, QC trends, reagent usage & deviations', targetKey: 'suite_bi' },
] as const;
