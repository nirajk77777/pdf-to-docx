/**
 * make-pua-heavy.ts
 *
 * Synthetic minimal PDF that trips TRI-02's "pua-garbage" signal:
 * computeSignals concatenates text item strings (capped at 200k chars)
 * and computes the ratio of codepoints in U+E000..U+F8FF (BMP PUA),
 * U+F0000..U+FFFFD (Supplementary Plane A), or U+100000..U+10FFFD
 * (Supplementary Plane B). When that ratio > puaRatioThreshold (default
 * 0.02) the page routes to LLM.
 *
 * Implementation pitfall (from 03-03 plan Task 3 notes):
 *   pdf-lib's StandardFonts.Helvetica is WinAnsi-encoded and refuses
 *   to encode PUA codepoints (`WinAnsi cannot encode "" (0xe000)`).
 *   To make pdfjs surface PUA codepoints from a clean ASCII content
 *   stream, we hand-craft a minimal PDF containing a Type-1 font with
 *   a ToUnicode CMap that remaps ASCII codes 0x41..0x5A ("A".."Z") to
 *   PUA codepoints U+E000..U+E019. The content stream prints "AAAA…"
 *   (40+ chars). pdfjs reads the ToUnicode CMap and emits `it.str`
 *   containing the PUA characters, so triage's puaRatio sees a ratio
 *   well above 0.02.
 *
 * Run: pnpm tsx tests/fixtures/pdf-scripts/triage/make-pua-heavy.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

// Hand-crafted minimal PDF. Each ToUnicode CMap entry remaps one ASCII
// charcode to one PUA codepoint. pdfjs will surface the PUA codepoints
// as `it.str` characters.

function pad10(n: number): string {
  return n.toString().padStart(10, "0");
}

// Deterministic creation/modification epoch baked into the /Info dict for
// byte-stability across regenerations (2026-01-01T00:00:00Z, mirroring the
// pdf-lib generators).
const PDF_DATE = "D:20260101000000Z";

function buildPdf(): Buffer {
  // Print eight lines of PUA-remapped charcodes, each on its own line via
  // a new BT/ET block — pdfjs surfaces each block as a separate text item
  // so the page has ≥5 items (the scanned-signal threshold is 5).
  // Each line has 6 "A"s remapped to U+E000 → puaRatio = 1.0 (>> 0.02).
  const segments: string[] = [];
  let lineY = 720;
  for (let i = 0; i < 8; i++) {
    segments.push(`BT /F1 24 Tf 72 ${lineY} Td (AAAAAA) Tj ET`);
    lineY -= 32;
  }
  const contentStream = `${segments.join("\n")}\n`;

  // ToUnicode CMap mapping <41> .. <5A> to U+E000 .. U+E019 (26 entries).
  const lines: string[] = [];
  for (let i = 0; i < 26; i++) {
    const code = (0x41 + i).toString(16).padStart(2, "0").toUpperCase();
    const pua = (0xe000 + i).toString(16).padStart(4, "0").toUpperCase();
    lines.push(`<${code}> <${pua}>`);
  }
  const cmap = [
    "/CIDInit /ProcSet findresource begin",
    "12 dict begin",
    "begincmap",
    "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def",
    "/CMapName /Adobe-Identity-UCS def",
    "/CMapType 2 def",
    "1 begincodespacerange",
    "<00> <FF>",
    "endcodespacerange",
    "26 beginbfchar",
    ...lines,
    "endbfchar",
    "endcmap",
    "CMapName currentdict /CMap defineresource pop",
    "end",
    "end",
  ].join("\n");

  // Build the objects.
  const objs: string[] = [];
  // Object 1: Catalog.
  objs.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  // Object 2: Pages.
  objs.push("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");
  // Object 7: Info (deterministic dates).
  // (Placed after the content objects so the xref ordering matches the push
  // order; see the trailer below.)
  // Object 3: Page.
  objs.push(
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 6 0 R >>\nendobj\n",
  );
  // Object 4: Font.
  objs.push(
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding /ToUnicode 5 0 R >>\nendobj\n",
  );
  // Object 5: ToUnicode CMap stream.
  objs.push(`5 0 obj\n<< /Length ${cmap.length} >>\nstream\n${cmap}\nendstream\nendobj\n`);
  // Object 6: Content stream.
  objs.push(
    `6 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
  );
  // Object 7: Info dict with deterministic creation/modification dates.
  objs.push(
    `7 0 obj\n<< /Title (Triage Fixture — PUA Heavy) /Producer (pdf-to-docx test suite) /CreationDate (${PDF_DATE}) /ModDate (${PDF_DATE}) >>\nendobj\n`,
  );

  // Assemble the file. Track xref offsets as we go.
  let body = "%PDF-1.4\n";
  // Binary-marker comment so some viewers treat it as binary; harmless here.
  body += "%\xe2\xe3\xcf\xd3\n";
  const offsets: number[] = [];
  for (const obj of objs) {
    offsets.push(Buffer.byteLength(body, "binary"));
    body += obj;
  }
  const xrefStart = Buffer.byteLength(body, "binary");
  body += `xref\n0 ${objs.length + 1}\n`;
  body += "0000000000 65535 f \n";
  for (const off of offsets) {
    body += `${pad10(off)} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(body, "binary");
}

async function main(): Promise<void> {
  const bytes = buildPdf();
  const outPath = path.resolve(import.meta.dirname, "../../pdf/triage/pua-heavy.pdf");
  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, bytes);
  console.log(`Wrote ${outPath} (${bytes.length} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
