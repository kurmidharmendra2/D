import crypto from 'node:crypto';
import type { DocumentAttachment, SopAnnexureItem, SopDocument } from '../src/types/erp.ts';

function toPdfAscii(input: string): string {
  return String(input || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/\u20B9/g, 'INR ')
    .replace(/\u2192/g, '->')
    .replace(/\u2713/g, '[OK]')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function escapePdfText(input: string): string {
  return toPdfAscii(input)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  const safe = toPdfAscii(text).replace(/\r\n/g, '\n');
  const out: string[] = [];
  for (const para of safe.split('\n')) {
    const trimmed = para.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let line = '';
    for (const word of words) {
      if (!line) {
        line = word;
      } else if (line.length + 1 + word.length <= maxChars) {
        line += ` ${word}`;
      } else {
        out.push(line);
        line = word;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

interface PdfPageBuilder {
  commands: string[];
  y: number;
}

const PAGE_W = 595; // A4 width pt
const PAGE_H = 842; // A4 height pt
const MARGIN_X = 44;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const FOOTER_Y = 34;

export interface ControlledSopPdfInput {
  doc: DocumentAttachment;
  sop?: SopDocument | null;
  annexure?: SopAnnexureItem | null;
}

function buildChecklistRows(sopTitle: string, annexureTitle?: string): string[] {
  const haystack = `${sopTitle} ${annexureTitle || ''}`.toLowerCase();
  if (haystack.includes('milking') || haystack.includes('dudh duhna')) {
    return [
      '[ ] 1. Milking area cleaned, swept, and free from dung, pests, and standing water.',
      '[ ] 2. Personnel washed hands with potable water and food-grade disinfectant; nails trimmed.',
      '[ ] 3. Animal udder and teats washed, inspected for mastitis/injury, and dried with clean towel.',
      '[ ] 4. Foremilk checked in strip cup; any abnormal milk segregated and reported to QA.',
      '[ ] 5. Milking buckets/cans/machine liners sanitized, odor-free, and verified dry before use.',
      '[ ] 6. Hygienic hand/machine milking performed calmly with complete udder emptying.',
      '[ ] 7. Post-milking teat dipping completed using approved food-grade antiseptic solution.',
      '[ ] 8. Fresh milk filtered, weighed, labeled with batch/shift, and cooled promptly to <= 4 C.',
      '[ ] 9. All equipment rinsed, scrubbed, sanitized, and inverted on clean drying racks.',
      '[ ] 10. Checklist signed & dated by Operator and verified by Shift Supervisor / QA.',
    ];
  }
  return [
    '[ ] 1. Work area line-clearance completed and documented prior to activity start.',
    '[ ] 2. Authorized operator verified valid training on effective SOP revision.',
    '[ ] 3. Required PPE worn and personal hygiene requirements verified.',
    '[ ] 4. Equipment, instruments, and utensils inspected for cleanliness and calibration.',
    '[ ] 5. Materials/inputs verified against approved specification and batch label.',
    '[ ] 6. Procedural steps executed strictly in sequence per effective SOP.',
    '[ ] 7. In-process checks recorded contemporaneously (ALCOA+ attributable & legible).',
    '[ ] 8. Deviations or non-conformances escalated immediately to Supervisor / QA.',
    '[ ] 9. Post-operation cleanup completed and status labels updated.',
    '[ ] 10. Record reviewed, signed, and dated by Operator and Verifier / QA.',
  ];
}

/**
 * Generates a deterministic, multi-section, spec-compliant PDF 1.4 document
 * from real SOP/Document metadata without relying on browser DOM APIs.
 */
export function generateControlledSopPdfBuffer(input: ControlledSopPdfInput): Buffer {
  const { doc, sop, annexure } = input;
  const docId = sop?.sopNumber || doc.recordRef || doc.id;
  const version = sop?.version ? `v${String(sop.version).replace(/^v/i, '')}` : `v${doc.version || 1}.0`;
  const title = annexure
    ? `${annexure.annexureNo}: ${annexure.title}`
    : sop?.title || doc.fileName.replace(/\.pdf$/i, '') || 'Controlled Standard Operating Procedure';
  const effectiveDate = sop?.effectiveDate || doc.uploadedAt?.slice(0, 10) || '2026-01-01';
  const copyNo = sop?.controlledCopyNo || 'CC-2026-01';
  const department = sop?.department || 'Quality Assurance';
  const status = sop?.status || 'EFFECTIVE';
  const annexureHeading = annexure
    ? `${annexure.annexureNo}: ${annexure.title}`.toUpperCase()
    : 'ANNEX-I: DAILY HYGIENIC MILKING CHECKLIST'.length &&
        `${title}`.toLowerCase().includes('milking')
      ? 'ANNEX-I: DAILY HYGIENIC MILKING CHECKLIST'
      : 'ANNEX-I: CONTROLLED COMPLIANCE CHECKLIST';

  const pages: PdfPageBuilder[] = [];
  const startPage = (): PdfPageBuilder => {
    const p: PdfPageBuilder = { commands: [], y: PAGE_H - 96 };
    // Top controlled header bar (#354A5F)
    p.commands.push('q');
    p.commands.push('0.208 0.290 0.373 rg');
    p.commands.push(`0 ${PAGE_H - 56} ${PAGE_W} 56 re f`);
    // Accent rule (#0A6ED1)
    p.commands.push('0.039 0.431 0.820 rg');
    p.commands.push(`0 ${PAGE_H - 60} ${PAGE_W} 4 re f`);
    p.commands.push('Q');
    // Header text
    p.commands.push('BT 1 1 1 rg /F2 12 Tf');
    p.commands.push(`1 0 0 1 ${MARGIN_X} ${PAGE_H - 27} Tm (${escapePdfText('CONTROLLED STANDARD OPERATING PROCEDURE')}) Tj ET`);
    p.commands.push('BT 0.85 0.90 0.95 rg /F1 8.5 Tf');
    p.commands.push(
      `1 0 0 1 ${MARGIN_X} ${PAGE_H - 43} Tm (${escapePdfText(`Document ID: ${docId}  |  Revision: ${version}  |  Copy No.: ${copyNo}  |  Status: ${status}`)}) Tj ET`
    );
    pages.push(p);
    return p;
  };

  let cur = startPage();
  const ensureSpace = (needed: number) => {
    if (cur.y - needed < FOOTER_Y + 24) {
      cur = startPage();
    }
  };

  const drawTextLine = (
    text: string,
    opts: { size?: number; bold?: boolean; color?: string; indent?: number; leading?: number } = {}
  ) => {
    const size = opts.size ?? 9.5;
    const leading = opts.leading ?? size + 4.5;
    ensureSpace(leading);
    const font = opts.bold ? '/F2' : '/F1';
    const color = opts.color ?? '0.12 0.16 0.23';
    const x = MARGIN_X + (opts.indent ?? 0);
    cur.commands.push(`BT ${color} rg ${font} ${size} Tf 1 0 0 1 ${x} ${cur.y} Tm (${escapePdfText(text)}) Tj ET`);
    cur.y -= leading;
  };

  const drawSectionHeading = (heading: string) => {
    ensureSpace(34);
    cur.y -= 6;
    cur.commands.push('q 0.93 0.96 0.99 rg');
    cur.commands.push(`${MARGIN_X} ${cur.y - 5} ${CONTENT_W} 18 re f Q`);
    cur.commands.push('q 0.039 0.431 0.820 rg');
    cur.commands.push(`${MARGIN_X} ${cur.y - 5} 3 18 re f Q`);
    cur.commands.push(`BT 0.04 0.24 0.45 rg /F2 10 Tf 1 0 0 1 ${MARGIN_X + 10} ${cur.y} Tm (${escapePdfText(heading)}) Tj ET`);
    cur.y -= 24;
  };

  const drawParagraph = (text: string, size = 9.5) => {
    for (const line of wrapText(text, 88)) {
      if (!line) {
        cur.y -= 5;
      } else {
        drawTextLine(line, { size });
      }
    }
    cur.y -= 4;
  };

  // Document Title Banner
  drawTextLine(title, { size: 14, bold: true, color: '0.07 0.10 0.17', leading: 20 });
  cur.y -= 4;

  // Controlled Metadata Box
  ensureSpace(78);
  const boxTop = cur.y;
  const boxH = 68;
  cur.commands.push('q 0.97 0.98 0.99 rg 0.78 0.82 0.88 RG 0.7 w');
  cur.commands.push(`${MARGIN_X} ${boxTop - boxH} ${CONTENT_W} ${boxH} re B Q`);
  const metaRows: Array<[string, string, string, string]> = [
    ['Document ID', docId, 'Revision', version],
    ['Effective Date', effectiveDate, 'Copy Number', copyNo],
    ['Department', department, 'Status', status],
    ['File Name', doc.fileName, 'Organisation', doc.organisation_id],
  ];
  let my = boxTop - 15;
  for (const [k1, v1, k2, v2] of metaRows) {
    cur.commands.push(`BT 0.35 0.41 0.49 rg /F2 8.2 Tf 1 0 0 1 ${MARGIN_X + 10} ${my} Tm (${escapePdfText(`${k1}:`)}) Tj ET`);
    cur.commands.push(`BT 0.08 0.12 0.18 rg /F1 8.5 Tf 1 0 0 1 ${MARGIN_X + 86} ${my} Tm (${escapePdfText(v1.slice(0, 34))}) Tj ET`);
    cur.commands.push(`BT 0.35 0.41 0.49 rg /F2 8.2 Tf 1 0 0 1 ${MARGIN_X + 275} ${my} Tm (${escapePdfText(`${k2}:`)}) Tj ET`);
    cur.commands.push(`BT 0.08 0.12 0.18 rg /F1 8.5 Tf 1 0 0 1 ${MARGIN_X + 350} ${my} Tm (${escapePdfText(v2.slice(0, 28))}) Tj ET`);
    my -= 15;
  }
  cur.y = boxTop - boxH - 12;

  const authored = sop?.authoredContent;
  const isMilking = `${title} ${sop?.title || ''}`.toLowerCase().includes('milking');

  if (annexure) {
    drawSectionHeading(annexureHeading);
    drawParagraph(
      `This controlled annexure supports ${docId} (${version}) - ${sop?.title || title}. Complete contemporaneously during every shift/operation and archive under QA document control.`
    );
    for (const row of buildChecklistRows(sop?.title || '', annexure.title)) {
      drawParagraph(row, 9.2);
    }
    drawSectionHeading('VERIFICATION & SIGN-OFF');
    drawTextLine('Operator Name / Sign / Date: ________________________________________', { size: 9, leading: 18 });
    drawTextLine('Supervisor / QA Reviewer / Date: _____________________________________', { size: 9, leading: 18 });
  } else {
    drawSectionHeading('1. PURPOSE');
    drawParagraph(
      authored?.purpose?.trim() ||
        (isMilking
          ? 'To define a standardized, hygienic procedure for hand and machine milking (Dudh Duhna) that protects animal welfare, prevents microbial or physical contamination, and maintains raw milk quality compliance.'
          : `To establish a standardized, controlled procedure for ${title} ensuring consistent execution, quality compliance, and full traceability across ${department}.`)
    );

    drawSectionHeading('2. SCOPE');
    drawParagraph(
      authored?.scope?.trim() ||
        `Applies to all authorized personnel, supervisors, and QA staff executing or overseeing ${docId} (${version}) within ${department}.`
    );

    drawSectionHeading('3. RESPONSIBILITIES');
    drawParagraph(
      authored?.responsibilities?.trim() ||
        '- Operator: Execute every step strictly per this controlled SOP and record observations contemporaneously.\n' +
          '- Shift Supervisor: Verify line readiness, hygiene compliance, and complete annexure records.\n' +
          '- Quality Assurance (QA): Approve SOP revisions, verify integrity checksums, and handle deviations/CAPA.'
    );

    drawSectionHeading('4. PRECAUTIONS & SAFETY');
    drawParagraph(
      authored?.precautions?.trim() ||
        (isMilking
          ? '- Wear clean dedicated attire and wash hands before and after handling each animal.\n' +
            '- Immediately segregate abnormal milk (clots, blood, discoloration) and notify QA/Veterinary lead.\n' +
            '- Do not use unapproved detergents or damaged rubber liners that risk contamination or injury.'
          : '- Follow applicable site safety, hygiene, and GMP precautions before beginning work.\n' +
            '- Report any equipment defect, deviation, or unsafe condition immediately.')
    );

    drawSectionHeading('5. MATERIALS & EQUIPMENT');
    drawParagraph(
      authored?.materialsEquipment?.trim() ||
        (isMilking
          ? '- Potable water, food-grade udder sanitizer, clean individual drying towels, strip cup.\n' +
            '- Sanitized stainless-steel milking buckets/cans or calibrated milking machine with intact liners.\n' +
            '- Approved post-milking teat dip solution, milk filter, weighing balance, and chilled storage tank.'
          : '- Approved calibrated instruments, clean dedicated utensils, PPE, and controlled recording forms.')
    );

    drawSectionHeading('6. PROCEDURE');
    drawParagraph(
      authored?.procedure?.trim() ||
        (isMilking
          ? '6.1 Pre-Milking Preparation: Clean and dry the milking parlour. Ensure calm handling of animals and verify water supply is potable.\n' +
            '6.2 Personnel Hygiene: Wash hands thoroughly up to elbows with soap and food-grade disinfectant; dry with clean single-use towels.\n' +
            '6.3 Udder Preparation & Foremilk Check: Wash teats and udder gently, dry individually, and inspect first 2-3 streams using a strip cup.\n' +
            '6.4 Hand / Machine Milking: Perform gentle, hygienic milking using sanitized stainless vessels or properly set vacuum liners without over-milking.\n' +
            '6.5 Post-Milking Care: Apply approved teat dip immediately after milking and keep animals standing for 20-30 minutes.\n' +
            '6.6 Filtration, Weighing & Cooling: Filter raw milk through sanitized mesh, weigh/record shift yield, label batch, and cool to <= 4 C immediately.\n' +
            '6.7 Cleaning & Sanitation (CIP): Rinse equipment with lukewarm water, scrub with food-grade alkaline detergent, sanitize, and dry inverted.'
          : '6.1 Pre-Execution Check: Verify effective SOP revision, area clearance, and equipment readiness.\n' +
            '6.2 Execution: Perform operational steps strictly in sequence as directed by the department procedure.\n' +
            '6.3 In-Process Verification: Record critical measurements contemporaneously on the attached annexure checklist.\n' +
            '6.4 Deviation Handling: Immediately halt non-conforming steps, inform QA, and initiate deviation workflow.\n' +
            '6.5 Post-Operation Closure: Clean equipment, update status labels, and submit records for Supervisor/QA review.')
    );

    drawSectionHeading('7. REFERENCES & REVISION HISTORY');
    drawParagraph(
      authored?.references?.trim() ||
        `- ${docId} (${version}), Effective Date: ${effectiveDate}, Copy No.: ${copyNo}\n- Site Quality Manual & GMP / Food Safety Hygiene Guidelines`
    );
    drawParagraph(
      authored?.revisionHistory?.trim() ||
        `${version} | ${effectiveDate} | Controlled copy issued for training and operational compliance.`
    );

    // Embedded ANNEX-I section so Main SOP contains complete traceable checklist
    cur = startPage();
    drawSectionHeading(annexureHeading);
    drawParagraph(
      `Traceability Ref: ${docId} (${version})  |  Title: ${title}  |  Copy No.: ${copyNo}`
    );
    for (const row of buildChecklistRows(title, annexureHeading)) {
      drawParagraph(row, 9.2);
    }
    cur.y -= 8;
    drawSectionHeading('APPROVAL & ACKNOWLEDGEMENT BLOCK');
    drawTextLine('Prepared By: _____________________   Checked By: _____________________', { size: 9, leading: 20 });
    drawTextLine('Approved By (QA): ________________   Effective Date: ' + effectiveDate, { size: 9, leading: 20 });
  }

  // Stamp footers with exact page numbers across all pages
  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    p.commands.push('q 0.78 0.82 0.88 RG 0.6 w');
    p.commands.push(`${MARGIN_X} ${FOOTER_Y + 12} m ${PAGE_W - MARGIN_X} ${FOOTER_Y + 12} l S Q`);
    p.commands.push('BT 0.42 0.47 0.54 rg /F1 8 Tf');
    p.commands.push(
      `1 0 0 1 ${MARGIN_X} ${FOOTER_Y} Tm (${escapePdfText(`Controlled Electronic Copy | ${docId} ${version} | ${copyNo} | Do Not Print Without QA Approval`)}) Tj ET`
    );
    p.commands.push('BT 0.42 0.47 0.54 rg /F2 8 Tf');
    p.commands.push(
      `1 0 0 1 ${PAGE_W - MARGIN_X - 58} ${FOOTER_Y} Tm (${escapePdfText(`Page ${idx + 1} of ${totalPages}`)}) Tj ET`
    );
  });

  // Assemble PDF 1.4 objects with exact byte-offset xref table
  const objects: string[] = [];
  const addObj = (body: string): number => {
    objects.push(body);
    return objects.length;
  };

  const catalogNum = addObj(''); // placeholder 1
  const pagesNum = addObj('');   // placeholder 2
  const fontRegularNum = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fontBoldNum = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  const pageObjNums: number[] = [];
  for (const p of pages) {
    const stream = p.commands.join('\n') + '\n';
    const streamBytes = Buffer.byteLength(stream, 'latin1');
    const contentNum = addObj(`<< /Length ${streamBytes} >>\nstream\n${stream}endstream`);
    const pageNum = addObj(
      `<< /Type /Page /Parent ${pagesNum} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
        `/Resources << /Font << /F1 ${fontRegularNum} 0 R /F2 ${fontBoldNum} 0 R >> >> ` +
        `/Contents ${contentNum} 0 R >>`
    );
    pageObjNums.push(pageNum);
  }

  objects[catalogNum - 1] = `<< /Type /Catalog /Pages ${pagesNum} 0 R >>`;
  objects[pagesNum - 1] = `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>`;

  const chunks: Buffer[] = [];
  const offsets: number[] = [0];
  let byteOffset = 0;

  const push = (str: string) => {
    const b = Buffer.from(str, 'latin1');
    chunks.push(b);
    byteOffset += b.length;
  };

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(byteOffset);
    push(`${i + 1} 0 obj\n${objects[i]}\nendobj\n`);
  }

  const xrefOffset = byteOffset;
  push(`xref\n0 ${objects.length + 1}\n`);
  push('0000000000 65535 f \n');
  for (let i = 1; i <= objects.length; i += 1) {
    push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  push(`trailer\n<< /Size ${objects.length + 1} /Root ${catalogNum} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  return Buffer.concat(chunks);
}

export function sha256Hex(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}
