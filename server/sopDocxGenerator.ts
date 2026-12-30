import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { DocumentAttachment, SopAnnexureItem, SopDocument } from '../src/types/erp.ts';

const BORDER = {
  style: BorderStyle.SINGLE,
  size: 4,
  color: '94A3B8',
};

const CELL_BORDERS = {
  top: BORDER,
  bottom: BORDER,
  left: BORDER,
  right: BORDER,
};

function metaLabelCell(text: string, widthPct = 22): TableCell {
  return new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    shading: { fill: 'F1F5F9' },
    borders: CELL_BORDERS,
    children: [
      new Paragraph({
        spacing: { before: 40, after: 40 },
        children: [new TextRun({ text, bold: true, size: 18, color: '334155' })],
      }),
    ],
  });
}

function metaValueCell(text: string, widthPct = 28): TableCell {
  return new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    borders: CELL_BORDERS,
    children: [
      new Paragraph({
        spacing: { before: 40, after: 40 },
        children: [new TextRun({ text, size: 18, color: '0F172A' })],
      }),
    ],
  });
}

function sectionHeading(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 220, after: 80 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 6, color: '0A6ED1' },
    },
    children: [new TextRun({ text, bold: true, size: 22, color: '0A4682' })],
  });
}

function bodyParagraph(text: string): Paragraph[] {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map(
      (line) =>
        new Paragraph({
          spacing: { before: 40, after: 60 },
          children: [new TextRun({ text: line, size: 20, color: '1E293B' })],
        })
    );
}

function buildChecklistItems(title: string, annexureTitle?: string): string[] {
  const haystack = `${title} ${annexureTitle || ''}`.toLowerCase();
  if (haystack.includes('milking') || haystack.includes('dudh duhna')) {
    return [
      'Milking area cleaned, swept, and free from dung, pests, and standing water.',
      'Personnel washed hands with potable water and food-grade disinfectant; nails trimmed.',
      'Animal udder and teats washed, inspected for mastitis/injury, and dried with clean towel.',
      'Foremilk checked in strip cup; any abnormal milk segregated and reported to QA.',
      'Milking buckets/cans/machine liners sanitized, odor-free, and verified dry before use.',
      'Hygienic hand/machine milking performed calmly with complete udder emptying.',
      'Post-milking teat dipping completed using approved food-grade antiseptic solution.',
      'Fresh milk filtered, weighed, labeled with batch/shift, and cooled promptly to <= 4 C.',
      'All equipment rinsed, scrubbed, sanitized, and inverted on clean drying racks.',
      'Checklist signed & dated by Operator and verified by Shift Supervisor / QA.',
    ];
  }
  return [
    'Work area line-clearance completed and documented prior to activity start.',
    'Authorized operator verified valid training on effective SOP revision.',
    'Required PPE worn and personal hygiene requirements verified.',
    'Equipment, instruments, and utensils inspected for cleanliness and calibration.',
    'Materials/inputs verified against approved specification and batch label.',
    'Procedural steps executed strictly in sequence per effective SOP.',
    'In-process checks recorded contemporaneously (ALCOA+ attributable & legible).',
    'Deviations or non-conformances escalated immediately to Supervisor / QA.',
    'Post-operation cleanup completed and status labels updated.',
    'Record reviewed, signed, and dated by Operator and Verifier / QA.',
  ];
}

export interface ControlledSopDocxInput {
  doc: DocumentAttachment;
  sop?: SopDocument | null;
  annexure?: SopAnnexureItem | null;
}

/**
 * Generates a valid, structured OOXML Microsoft Word (.docx) buffer from real
 * SOP/Annexure metadata for self-healing storage when legacy .docx bytes are missing.
 */
export async function generateControlledSopDocxBuffer(
  input: ControlledSopDocxInput
): Promise<Buffer> {
  const { doc, sop, annexure } = input;
  const docId = sop?.sopNumber || doc.recordRef || doc.id;
  const version = sop?.version ? `v${String(sop.version).replace(/^v/i, '')}` : `v${doc.version || 1}.0`;
  const title = annexure
    ? `${annexure.annexureNo}: ${annexure.title}`
    : sop?.title || doc.fileName.replace(/\.docx$/i, '') || 'Controlled Standard Operating Procedure';
  const effectiveDate = sop?.effectiveDate || doc.uploadedAt?.slice(0, 10) || '2026-01-01';
  const copyNo = sop?.controlledCopyNo || 'CC-2026-01';
  const department = sop?.department || 'Quality Assurance';
  const status = sop?.status || 'EFFECTIVE';
  const isMilking = `${title} ${sop?.title || ''}`.toLowerCase().includes('milking');
  const annexureHeading = annexure
    ? `${annexure.annexureNo}: ${annexure.title}`.toUpperCase()
    : isMilking
      ? 'ANNEX-I: DAILY HYGIENIC MILKING CHECKLIST'
      : 'ANNEX-I: CONTROLLED COMPLIANCE CHECKLIST';

  const metadataTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          metaLabelCell('Document ID'),
          metaValueCell(docId),
          metaLabelCell('Revision'),
          metaValueCell(version),
        ],
      }),
      new TableRow({
        children: [
          metaLabelCell('Effective Date'),
          metaValueCell(effectiveDate),
          metaLabelCell('Copy Number'),
          metaValueCell(copyNo),
        ],
      }),
      new TableRow({
        children: [
          metaLabelCell('Department'),
          metaValueCell(department),
          metaLabelCell('Status'),
          metaValueCell(status),
        ],
      }),
      new TableRow({
        children: [
          metaLabelCell('File Name'),
          metaValueCell(doc.fileName),
          metaLabelCell('Organisation'),
          metaValueCell(doc.organisation_id),
        ],
      }),
    ],
  });

  const checklistItems = buildChecklistItems(sop?.title || title, annexure?.title);
  const checklistTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          metaLabelCell('S.No', 10),
          metaLabelCell('Verification Checkpoint', 64),
          metaLabelCell('Status (Pass/Fail)', 26),
        ],
      }),
      ...checklistItems.map(
        (item, idx) =>
          new TableRow({
            children: [
              metaValueCell(String(idx + 1), 10),
              metaValueCell(item, 64),
              metaValueCell('[ ] Pass   [ ] Fail', 26),
            ],
          })
      ),
    ],
  });

  const authored = sop?.authoredContent;
  const children: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: 'CONTROLLED STANDARD OPERATING PROCEDURE',
          bold: true,
          size: 26,
          color: '354A5F',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 180 },
      children: [new TextRun({ text: title, bold: true, size: 22, color: '0F172A' })],
    }),
    metadataTable,
  ];

  if (annexure) {
    children.push(
      sectionHeading(annexureHeading),
      ...bodyParagraph(
        `Controlled annexure supporting ${docId} (${version}) - ${sop?.title || title}. Complete contemporaneously during each shift/operation and archive under QA document control.`
      ),
      checklistTable,
      sectionHeading('VERIFICATION & SIGN-OFF'),
      ...bodyParagraph(
        'Operator Name / Signature / Date: ________________________________________\n' +
          'Supervisor / QA Reviewer / Date: _________________________________________'
      )
    );
  } else {
    children.push(
      sectionHeading('1. PURPOSE'),
      ...bodyParagraph(
        authored?.purpose?.trim() ||
          `To establish a standardized, controlled procedure for ${title} ensuring consistent execution, quality compliance, and full traceability across ${department}.`
      ),
      sectionHeading('2. SCOPE'),
      ...bodyParagraph(
        authored?.scope?.trim() ||
          `Applies to all authorized personnel, supervisors, and QA staff executing or overseeing ${docId} (${version}) within ${department}.`
      ),
      sectionHeading('3. RESPONSIBILITIES'),
      ...bodyParagraph(
        authored?.responsibilities?.trim() ||
          '- Operator: Execute every step strictly per this controlled SOP and record observations contemporaneously.\n' +
            '- Shift Supervisor: Verify line readiness, hygiene compliance, and complete annexure records.\n' +
            '- Quality Assurance (QA): Approve SOP revisions, verify integrity checksums, and handle deviations/CAPA.'
      ),
      sectionHeading('4. PRECAUTIONS & SAFETY'),
      ...bodyParagraph(
        authored?.precautions?.trim() ||
          '- Follow applicable site safety, hygiene, and GMP precautions before beginning work.\n' +
            '- Report any equipment defect, deviation, or unsafe condition immediately.'
      ),
      sectionHeading('5. MATERIALS & EQUIPMENT'),
      ...bodyParagraph(
        authored?.materialsEquipment?.trim() ||
          '- Approved calibrated instruments, clean dedicated utensils, PPE, and controlled recording forms.'
      ),
      sectionHeading('6. PROCEDURE'),
      ...bodyParagraph(
        authored?.procedure?.trim() ||
          '6.1 Pre-Execution Check: Verify effective SOP revision, area clearance, and equipment readiness.\n' +
            '6.2 Execution: Perform operational steps strictly in sequence as directed by the department procedure.\n' +
            '6.3 In-Process Verification: Record critical measurements contemporaneously on the attached annexure checklist.\n' +
            '6.4 Deviation Handling: Immediately halt non-conforming steps, inform QA, and initiate deviation workflow.\n' +
            '6.5 Post-Operation Closure: Clean equipment, update status labels, and submit records for Supervisor/QA review.'
      ),
      sectionHeading('7. REFERENCES & REVISION HISTORY'),
      ...bodyParagraph(
        authored?.references?.trim() ||
          `- ${docId} (${version}), Effective Date: ${effectiveDate}, Copy No.: ${copyNo}\n- Site Quality Manual & GMP / Food Safety Guidelines`
      ),
      ...bodyParagraph(
        authored?.revisionHistory?.trim() ||
          `${version} | ${effectiveDate} | Controlled electronic copy issued for training and operational compliance.`
      ),
      sectionHeading(annexureHeading),
      checklistTable,
      sectionHeading('APPROVAL & ACKNOWLEDGEMENT BLOCK'),
      ...bodyParagraph(
        `Prepared By: _____________________   Checked By: _____________________\nApproved By (QA): ________________   Effective Date: ${effectiveDate}`
      )
    );
  }

  const wordDoc = new Document({
    sections: [{ properties: {}, children }],
  });

  const buf = await Packer.toBuffer(wordDoc);
  return Buffer.from(buf);
}
