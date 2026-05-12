/**
 * RawPage extraction — per-page structured layout produced by pdfjs:
 *   - text items (position, dimensions, font, style flags)
 *   - drawing operators (best-effort minimal rect subset for triage; line
 *     detection deferred to Phase 3 — see WR-04 in 02-REVIEW.md)
 *   - hasImages flag (presence of any image-paint operator)
 *
 * Consumed by Phase 3's deterministic backbone. The shape is intentionally
 * synchronous in its returned form — no lazy pdfjs proxies retained — so the
 * caller can `page.cleanup()` immediately after this function returns.
 */
import { OPS, type PDFPageProxy } from "./pdfjs-loader.js";

export interface RawTextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontName: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  rotated: boolean;
}

export interface DrawingOp {
  // v1 only emits "rect". "line" (OPS.moveTo + OPS.lineTo pairs) is a Phase 3
  // followup; the union will be widened then. See WR-04 in 02-REVIEW.md.
  kind: "rect";
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface RawPage {
  pageNumber: number;
  items: RawTextItem[];
  drawingOps: DrawingOp[];
  hasImages: boolean;
}

interface PdfTextItemLike {
  str?: unknown;
  transform?: unknown;
  width?: unknown;
  height?: unknown;
  fontName?: unknown;
}

interface PdfStyleLike {
  fontFamily?: unknown;
}

function num(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

function readTransform(t: unknown): [number, number, number, number, number, number] {
  if (!Array.isArray(t)) return [0, 0, 0, 0, 0, 0];
  return [num(t[0]), num(t[1]), num(t[2]), num(t[3]), num(t[4]), num(t[5])];
}

function inferFontFlags(
  fontName: string,
  styles: Record<string, PdfStyleLike | undefined> | undefined,
): { bold: boolean; italic: boolean } {
  const family =
    typeof styles?.[fontName]?.fontFamily === "string"
      ? (styles[fontName]?.fontFamily as string).toLowerCase()
      : "";
  const lowerName = fontName.toLowerCase();
  const haystack = `${family} ${lowerName}`;
  return {
    bold: /bold|heavy|black/.test(haystack),
    italic: /italic|oblique/.test(haystack),
  };
}

export async function extractRawPage(page: PDFPageProxy, pageNumber: number): Promise<RawPage> {
  const textContent = (await page.getTextContent()) as unknown as {
    items: unknown[];
    styles?: Record<string, PdfStyleLike | undefined>;
  };

  const items: RawTextItem[] = [];
  for (const raw of textContent.items) {
    if (raw === null || typeof raw !== "object") continue;
    const it = raw as PdfTextItemLike;
    if (typeof it.str !== "string") continue; // skip marked-content boundaries
    const [a, b, c, d, e, f] = readTransform(it.transform);
    const fontName = typeof it.fontName === "string" ? it.fontName : "";
    const fontSize = Math.hypot(c, d) || Math.abs(d) || Math.abs(a) || 0;
    const flags = inferFontFlags(fontName, textContent.styles);
    items.push({
      text: it.str,
      x: e,
      y: f,
      width: num(it.width),
      height: num(it.height),
      fontName,
      fontSize,
      bold: flags.bold,
      italic: flags.italic,
      rotated: b !== 0 || c !== 0,
    });
  }

  const opList = (await page.getOperatorList()) as unknown as {
    fnArray: number[];
    argsArray: unknown[][];
  };
  const fns = opList.fnArray;
  const args = opList.argsArray;

  const drawingOps: DrawingOp[] = [];
  for (let i = 0; i < fns.length; i++) {
    if (fns[i] === OPS.rectangle) {
      const a = args[i];
      if (Array.isArray(a) && a.length >= 4) {
        const x = num(a[0]);
        const y = num(a[1]);
        const w = num(a[2]);
        const h = num(a[3]);
        drawingOps.push({ kind: "rect", x0: x, y0: y, x1: x + w, y1: y + h });
      }
    }
  }

  const hasImages =
    fns.includes(OPS.paintImageXObject) ||
    fns.includes(OPS.paintInlineImageXObject) ||
    fns.includes(OPS.paintImageMaskXObject);

  return { pageNumber, items, drawingOps, hasImages };
}
