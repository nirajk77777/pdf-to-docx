// Top-level Document assembly — the single AST -> DOCX entry point.
//
// Source-blindness invariant (GEN-11 / T-02-09): this file MUST NOT branch on
// PageContent.source. There is no `.source` reference anywhere in src/generate/.
// The byte-equality test in generate.test.ts is the binding enforcement.
//
// Document metadata keys are only set when defined (exactOptionalPropertyTypes).
// An explicit PageBreak is inserted between every pair of array-adjacent pages
// unless the prior page already ended with a `{ type: 'pageBreak' }` block.
// Note: this is array-adjacency based, NOT pageNumber-gap based. A skip in
// `pageNumber` (e.g. 1 -> 5 after a router drop) still produces a single
// break, not (nextPage.pageNumber - page.pageNumber) breaks. See WR-02 in
// 02-REVIEW.md — this is the documented behavior of v1; if pageNumber-gap-
// aware breaks become required, revisit the loop below.

import type { Document as DocxDocument } from "docx";
import { Document, Packer, PageBreak, Paragraph } from "docx";
import JSZip from "jszip";
import type { DocumentAST } from "../ast/index.js";
import { NUMBERING_BANK_CONFIG, NumberingInstanceAllocator } from "./numbering-bank.js";
import { renderBlock } from "./render-block.js";

// Deterministic epoch baked into normalized DOCX output. Chosen to be a stable,
// recognizable sentinel rather than 1970-01-01 (which some unzipping tools warn
// about as "MS-DOS date 0 is invalid"). 2000-01-01 is safe across all readers.
const DETERMINISTIC_EPOCH = new Date(Date.UTC(2000, 0, 1, 0, 0, 0));
const DETERMINISTIC_ISO = "2000-01-01T00:00:00Z";

export function buildDocument(ast: DocumentAST): DocxDocument {
  const allocator = new NumberingInstanceAllocator();

  const children: ReturnType<typeof renderBlock>[number][] = [];
  for (let i = 0; i < ast.pages.length; i++) {
    const page = ast.pages[i];
    if (page === undefined) continue;
    const rendered = page.blocks.flatMap((b) => renderBlock(b, allocator));
    children.push(...rendered);
    const hasNextPage = i < ast.pages.length - 1;
    if (hasNextPage) {
      const lastBlock = page.blocks[page.blocks.length - 1];
      const endsWithPageBreak = lastBlock?.type === "pageBreak";
      if (!endsWithPageBreak) {
        children.push(new Paragraph({ children: [new PageBreak()] }));
      }
    }
  }

  type DocOpts = ConstructorParameters<typeof Document>[0];
  const opts: Record<string, unknown> = {
    numbering: NUMBERING_BANK_CONFIG,
    sections: [{ properties: {}, children }],
  };
  if (ast.metadata.creator !== undefined) opts.creator = ast.metadata.creator;
  if (ast.metadata.title !== undefined) opts.title = ast.metadata.title;
  if (ast.metadata.subject !== undefined) opts.description = ast.metadata.subject;
  if (ast.metadata.keywords !== undefined) opts.keywords = ast.metadata.keywords.join(", ");

  return new Document(opts as DocOpts);
}

/**
 * Convert a DocumentAST into a valid DOCX Buffer.
 *
 * The generator is source-blind: it never reads PageContent.source — output is
 * byte-equal regardless of whether a page came from the deterministic or LLM path.
 *
 * Note: consumers are responsible for image-size sanity (T-02-08). Pass a
 * sensibly bounded ImageBlock.data; the generator does not impose a size cap.
 */
/**
 * Normalize a freshly packed DOCX buffer so that AST -> bytes is a pure function.
 *
 * docx@9.6 stamps the current wall-clock time into docProps/core.xml
 * (<dcterms:created> + <dcterms:modified>); JSZip stamps each entry's mtime
 * into the local file header. Both must be replaced with deterministic
 * sentinels for GEN-11 byte-equality across runs and for source-blindness.
 */
async function normalizeDocxBuffer(raw: Buffer): Promise<Buffer> {
  const inZip = await JSZip.loadAsync(raw);
  const outZip = new JSZip();
  // Iterate entries in a stable (alphabetical) order so the output ZIP layout
  // is deterministic across invocations.
  const entries = Object.keys(inZip.files).sort();
  for (const name of entries) {
    const entry = inZip.files[name];
    if (entry === undefined || entry.dir) continue;
    let content: Buffer | string;
    if (name === "docProps/core.xml") {
      const xml = await entry.async("string");
      content = xml
        .replace(
          /<dcterms:created[^>]*>[^<]*<\/dcterms:created>/,
          `<dcterms:created xsi:type="dcterms:W3CDTF">${DETERMINISTIC_ISO}</dcterms:created>`,
        )
        .replace(
          /<dcterms:modified[^>]*>[^<]*<\/dcterms:modified>/,
          `<dcterms:modified xsi:type="dcterms:W3CDTF">${DETERMINISTIC_ISO}</dcterms:modified>`,
        );
    } else {
      content = Buffer.from(await entry.async("uint8array"));
    }
    outZip.file(name, content, { date: DETERMINISTIC_EPOCH });
  }
  // Pin DEFLATE level so GEN-11 byte-equality is not dependent on JSZip's
  // default level (which can vary across JSZip / pako minor releases). See
  // WR-01 in 02-REVIEW.md.
  return outZip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}

export async function generateDocx(ast: DocumentAST): Promise<Buffer> {
  const doc = buildDocument(ast);
  const raw = await Packer.toBuffer(doc);
  return normalizeDocxBuffer(raw);
}
