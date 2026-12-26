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

const BORDER_STYLE = {
  style: BorderStyle.SINGLE,
  size: 4,
  color: '94A3B8',
};

const CELL_BORDERS = {
  top: BORDER_STYLE,
  bottom: BORDER_STYLE,
  left: BORDER_STYLE,
  right: BORDER_STYLE,
};

function labelCell(text: string, widthPct = 25): TableCell {
  return new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    shading: { fill: 'F1F5F9' },
    borders: CELL_BORDERS,
    children: [
      new Paragraph({
        children: [new TextRun({ text, bold: true, size: 18 })],
      }),
    ],
  });
}

function valueCell(text: string, widthPct = 25): TableCell {
  return new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    borders: CELL_BORDERS,
    children: [
      new Paragraph({
        children: [new TextRun({ text, size: 18, color: '334155' })],
      }),
    ],
  });
}

export async function generateSopDocxTemplate(orgName = 'Enterprise Organisation'): Promise<Buffer> {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({ text: orgName.toUpperCase(), bold: true, size: 28, color: '0A6ED1' }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
            children: [
              new TextRun({ text: 'STANDARD OPERATING PROCEDURE (PREDEFINED FORMAT TEMPLATE)', bold: true, size: 22 }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  labelCell('SOP Number', 22),
                  valueCell('SOP-DEPT-XXX', 28),
                  labelCell('Version / Revision', 22),
                  valueCell('1.0', 28),
                ],
              }),
              new TableRow({
                children: [
                  labelCell('Department', 22),
                  valueCell('[Enter User Department]', 28),
                  labelCell('Effective Date', 22),
                  valueCell('[DD-MMM-YYYY]', 28),
                ],
              }),
              new TableRow({
                children: [
                  labelCell('SOP Title', 22),
                  new TableCell({
                    columnSpan: 3,
                    borders: CELL_BORDERS,
                    children: [new Paragraph({ children: [new TextRun({ text: '[Enter Descriptive Procedure Title]', size: 18 })] })],
                  }),
                ],
              }),
              new TableRow({
                children: [
                  labelCell('Supersedes', 22),
                  valueCell('Nil / Previous Version', 28),
                  labelCell('Next Review Date', 22),
                  valueCell('[DD-MMM-YYYY + 2 Years]', 28),
                ],
              }),
            ],
          }),
          new Paragraph({ text: '1. PURPOSE / OBJECTIVE', heading: HeadingLevel.HEADING_2, spacing: { before: 260, after: 80 } }),
          new Paragraph({
            children: [new TextRun({ text: '[State clearly why this procedure is required and the compliance outcome expected.]', size: 20 })],
          }),
          new Paragraph({ text: '2. SCOPE', heading: HeadingLevel.HEADING_2, spacing: { before: 220, after: 80 } }),
          new Paragraph({
            children: [new TextRun({ text: '[Specify departments, equipment, areas, materials, and personnel covered by this SOP.]', size: 20 })],
          }),
          new Paragraph({ text: '3. RESPONSIBILITY', heading: HeadingLevel.HEADING_2, spacing: { before: 220, after: 80 } }),
          new Paragraph({
            children: [new TextRun({ text: '• Operator / Officer: Execute steps as written and record entries contemporaneously (ALCOA+).', size: 20 })],
          }),
          new Paragraph({
            children: [new TextRun({ text: '• Department Superior / Reviewer: Technical verification and periodic compliance checks.', size: 20 })],
          }),
          new Paragraph({
            children: [new TextRun({ text: '• Department Head (HOD): Approval and resource readiness.', size: 20 })],
          }),
          new Paragraph({
            children: [new TextRun({ text: '• Quality Assurance (QA): Final compliance review, approval, controlled copy issuance, and training verification.', size: 20 })],
          }),
          new Paragraph({ text: '4. ABBREVIATIONS & DEFINITIONS', heading: HeadingLevel.HEADING_2, spacing: { before: 220, after: 80 } }),
          new Paragraph({
            children: [new TextRun({ text: '[List technical acronyms and domain-specific terms used in this document.]', size: 20 })],
          }),
          new Paragraph({ text: '5. PROCEDURE', heading: HeadingLevel.HEADING_2, spacing: { before: 220, after: 80 } }),
          new Paragraph({
            children: [new TextRun({ text: '5.1 [Write step-by-step instructions in imperative tense with acceptance criteria.]', size: 20 })],
          }),
          new Paragraph({
            children: [new TextRun({ text: '5.2 [Include safety precautions, critical control parameters, and deviation escalation steps.]', size: 20 })],
          }),
          new Paragraph({ text: '6. ANNEXURES & FORMATS', heading: HeadingLevel.HEADING_2, spacing: { before: 220, after: 80 } }),
          new Paragraph({
            children: [new TextRun({ text: '• Annexure-I: [Attach corresponding .docx Annexure template]', size: 20 })],
          }),
          new Paragraph({ text: '7. REFERENCES', heading: HeadingLevel.HEADING_2, spacing: { before: 220, after: 80 } }),
          new Paragraph({
            children: [new TextRun({ text: '[WHO-GMP, ICH Q10, FDA 21 CFR Part 11, internal related SOP numbers]', size: 20 })],
          }),
          new Paragraph({ text: '8. MULTI-TIER APPROVAL SIGN-OFF BLOCK', heading: HeadingLevel.HEADING_2, spacing: { before: 260, after: 100 } }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  labelCell('Approval Stage', 30),
                  labelCell('Name & Designation', 28),
                  labelCell('Signature / User ID', 22),
                  labelCell('Date & Time', 20),
                ],
              }),
              new TableRow({ children: [valueCell('1. Drafted / Prepared By', 30), valueCell('', 28), valueCell('', 22), valueCell('', 20)] }),
              new TableRow({ children: [valueCell('2. Dept. Technical Check', 30), valueCell('', 28), valueCell('', 22), valueCell('', 20)] }),
              new TableRow({ children: [valueCell('3. Dept. Head Approval (HOD)', 30), valueCell('', 28), valueCell('', 22), valueCell('', 20)] }),
              new TableRow({ children: [valueCell('4. QA Compliance Review', 30), valueCell('', 28), valueCell('', 22), valueCell('', 20)] }),
              new TableRow({ children: [valueCell('5. Final QA Approval', 30), valueCell('', 28), valueCell('', 22), valueCell('', 20)] }),
            ],
          }),
          new Paragraph({ text: '9. REVISION HISTORY', heading: HeadingLevel.HEADING_2, spacing: { before: 220, after: 80 } }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  labelCell('Version', 15),
                  labelCell('Effective Date', 20),
                  labelCell('Change Control Ref', 25),
                  labelCell('Summary of Changes', 40),
                ],
              }),
              new TableRow({
                children: [valueCell('1.0', 15), valueCell('', 20), valueCell('Initial Issue', 25), valueCell('New SOP creation', 40)],
              }),
            ],
          }),
        ],
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}

export async function generateAnnexureDocxTemplate(orgName = 'Enterprise Organisation'): Promise<Buffer> {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({ text: orgName.toUpperCase(), bold: true, size: 28, color: '0A6ED1' }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
            children: [
              new TextRun({ text: 'CONTROLLED SOP ANNEXURE / FORMAT TEMPLATE (.DOCX)', bold: true, size: 22 }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  labelCell('Linked SOP No.', 22),
                  valueCell('SOP-DEPT-XXX', 28),
                  labelCell('Annexure No.', 22),
                  valueCell('ANNEX-I', 28),
                ],
              }),
              new TableRow({
                children: [
                  labelCell('Annexure Title', 22),
                  new TableCell({
                    columnSpan: 3,
                    borders: CELL_BORDERS,
                    children: [new Paragraph({ children: [new TextRun({ text: '[Enter Form / Checklist / Log Title]', size: 18 })] })],
                  }),
                ],
              }),
              new TableRow({
                children: [
                  labelCell('Department', 22),
                  valueCell('[Enter Department]', 28),
                  labelCell('Version / Effective Date', 22),
                  valueCell('1.0 / [DD-MMM-YYYY]', 28),
                ],
              }),
            ],
          }),
          new Paragraph({ text: 'RECORDING CHECKLIST / DATA TABLE', heading: HeadingLevel.HEADING_2, spacing: { before: 260, after: 100 } }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  labelCell('Sr. No.', 10),
                  labelCell('Activity / Checkpoint / Parameter', 38),
                  labelCell('Observed Value / Status', 22),
                  labelCell('Checked By / Time', 30),
                ],
              }),
              ...[1, 2, 3, 4, 5].map(
                (n) =>
                  new TableRow({
                    children: [
                      valueCell(String(n), 10),
                      valueCell('', 38),
                      valueCell('', 22),
                      valueCell('', 30),
                    ],
                  })
              ),
            ],
          }),
          new Paragraph({ text: 'REMARKS / DEVIATIONS (IF ANY)', heading: HeadingLevel.HEADING_2, spacing: { before: 220, after: 80 } }),
          new Paragraph({
            children: [new TextRun({ text: '[Document any deviations, corrective actions, or cross-references.]', size: 20 })],
          }),
          new Paragraph({ text: 'SIGN-OFF BLOCK', heading: HeadingLevel.HEADING_2, spacing: { before: 220, after: 100 } }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  labelCell('Prepared / Performed By', 33),
                  labelCell('Checked By (Dept. Superior)', 34),
                  labelCell('Approved By (QA)', 33),
                ],
              }),
              new TableRow({
                children: [
                  valueCell('Name / Sign / Date:\n', 33),
                  valueCell('Name / Sign / Date:\n', 34),
                  valueCell('Name / Sign / Date:\n', 33),
                ],
              }),
            ],
          }),
        ],
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}
