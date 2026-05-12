/**
 * RawPage extraction — per-page structured layout produced by pdfjs:
 *   - text items (position, dimensions, font, style flags)
 *   - drawing operators (rect and line — line detection added in Phase 3)
 *   - hasImages flag (presence of any image-paint operator)
 *   - page dimensions (pageWidth, pageHeight) from the unscaled viewport
 *   - link annotations (filtered to http/https URLs only — see T-03-01)
 *
 * Consumed by Phase 3's deterministic backbone and triage. The shape is
 * intentionally synchronous in its returned form — no lazy pdfjs proxies
 * retained — so the caller can `page.cleanup()` immediately after this
 * function returns.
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

export type DrawingOp =
  | { kind: "rect"; x0: number; y0: number; x1: number; y1: number }
  | { kind: "line"; x0: number; y0: number; x1: number; y1: number };

export interface LinkAnnotation {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  url: string;
}

export interface RawPage {
  pageNumber: number;
  items: RawTextItem[];
  drawingOps: DrawingOp[];
  hasImages: boolean;
  pageWidth: number;
  pageHeight: number;
  linkAnnotations: LinkAnnotation[];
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

// A path that is degenerate in one dimension (height OR width <= this many
// PDF points) is treated as a line segment rather than a rectangle.
const LINE_DEGENERATE_PT = 1;

// Allowed URL protocols for link annotations (T-03-01 mitigation).
// Drop `javascript:`, `data:`, and other dangerous schemes silently.
const ALLOWED_LINK_PROTOCOLS = new Set(["http:", "https:"]);

function num(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

function readTransform(t: unknown): [number, number, number, number, number, number] {
  if (!Array.isArray(t)) return [0, 0, 0, 0, 0, 0];
  return [num(t[0]), num(t[1]), num(t[2]), num(t[3]), num(t[4]), num(t[5])];
}

// pdfjs renders text items with an anonymized `fontName` (e.g. "g_d0_f1") that
// loses the real PostScript base font. The real font dictionary is resolved
// after `getOperatorList()` runs and lives in `page.commonObjs`; it carries
// authoritative `bold` / `italic` booleans plus the base `name` (e.g.
// "Helvetica-Bold"). We prefer that source when available and fall back to a
// substring heuristic over the anonymized fontName + textContent style's
// `fontFamily` so that PDFs whose fonts haven't been materialized (rare —
// most paths trigger getOperatorList in extractRawPage) still get a best-
// effort flag.
interface CommonObjsLike {
  has(name: string): boolean;
  get(name: string): unknown;
}

interface ResolvedFontLike {
  bold?: unknown;
  italic?: unknown;
  name?: unknown;
  loadedName?: unknown;
}

function inferFontFlags(
  fontName: string,
  styles: Record<string, PdfStyleLike | undefined> | undefined,
  commonObjs: CommonObjsLike | undefined,
): { bold: boolean; italic: boolean } {
  // Primary source: pdfjs's resolved font dict.
  if (commonObjs !== undefined && fontName.length > 0 && commonObjs.has(fontName)) {
    const obj = commonObjs.get(fontName) as ResolvedFontLike | null;
    if (obj !== null && typeof obj === "object") {
      const baseName = typeof obj.name === "string" ? obj.name.toLowerCase() : "";
      const loadedName = typeof obj.loadedName === "string" ? obj.loadedName.toLowerCase() : "";
      const haystack = `${baseName} ${loadedName}`;
      const explicitBold = typeof obj.bold === "boolean" ? obj.bold : false;
      const explicitItalic = typeof obj.italic === "boolean" ? obj.italic : false;
      return {
        bold: explicitBold || /bold|heavy|black/.test(haystack),
        italic: explicitItalic || /italic|oblique/.test(haystack),
      };
    }
  }
  // Fallback: anonymized fontName + textContent style fontFamily.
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

function isAllowedUrl(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.length === 0) return false;
  try {
    const u = new URL(raw);
    return ALLOWED_LINK_PROTOCOLS.has(u.protocol);
  } catch {
    return false;
  }
}

function extractLinkAnnotations(
  anns: ReadonlyArray<{
    subtype?: unknown;
    rect?: unknown;
    url?: unknown;
    unsafeUrl?: unknown;
  }>,
): LinkAnnotation[] {
  const out: LinkAnnotation[] = [];
  for (const ann of anns) {
    if (ann === null || typeof ann !== "object") continue;
    if (ann.subtype !== "Link") continue;
    const rect = ann.rect;
    if (!Array.isArray(rect) || rect.length < 4) continue;
    const candidate =
      typeof ann.url === "string"
        ? ann.url
        : typeof ann.unsafeUrl === "string"
          ? ann.unsafeUrl
          : "";
    if (!isAllowedUrl(candidate)) continue;
    // Normalize rect so x0/y0 are the min corner and x1/y1 are the max corner.
    const ax = num(rect[0]);
    const ay = num(rect[1]);
    const bx = num(rect[2]);
    const by = num(rect[3]);
    out.push({
      x0: Math.min(ax, bx),
      y0: Math.min(ay, by),
      x1: Math.max(ax, bx),
      y1: Math.max(ay, by),
      url: candidate,
    });
  }
  return out;
}

export async function extractRawPage(page: PDFPageProxy, pageNumber: number): Promise<RawPage> {
  const textContent = (await page.getTextContent()) as unknown as {
    items: unknown[];
    styles?: Record<string, PdfStyleLike | undefined>;
  };

  // We MUST call getOperatorList BEFORE inferring font flags so that
  // page.commonObjs is populated with the resolved Font objects (which carry
  // authoritative bold/italic booleans). pdfjs anonymizes the per-item
  // `fontName` to opaque tokens like "g_d0_f1"; only commonObjs resolves
  // those back to the real PostScript names like "Helvetica-Bold".
  const opList = (await page.getOperatorList()) as unknown as {
    fnArray: number[];
    argsArray: unknown[][];
  };

  const commonObjs = (page as unknown as { commonObjs?: CommonObjsLike }).commonObjs;

  const items: RawTextItem[] = [];
  for (const raw of textContent.items) {
    if (raw === null || typeof raw !== "object") continue;
    const it = raw as PdfTextItemLike;
    if (typeof it.str !== "string") continue; // skip marked-content boundaries
    const [a, b, c, d, e, f] = readTransform(it.transform);
    const fontName = typeof it.fontName === "string" ? it.fontName : "";
    const fontSize = Math.hypot(c, d) || Math.abs(d) || Math.abs(a) || 0;
    const flags = inferFontFlags(fontName, textContent.styles, commonObjs);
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
  const fns = opList.fnArray;
  const args = opList.argsArray;

  const constructPathOp = (OPS as unknown as Record<string, number | undefined>).constructPath;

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
      continue;
    }
    if (constructPathOp != null && fns[i] === constructPathOp) {
      // constructPath args (pdfjs v5): [opsArray, coordsArray, minMaxArray?]
      // NB: pdfjs returns the minMax slot as a `Float32Array`, not a plain
      // JS Array. `Array.isArray(new Float32Array(4))` is false, so we use a
      // length-and-indexable test that accepts both shapes.
      const a = args[i];
      if (!Array.isArray(a) || a.length < 2) continue;
      const mm = a[2] as { length?: unknown; [k: number]: unknown } | undefined;
      const minMax: { [k: number]: unknown; length: number } | undefined =
        mm !== undefined && mm !== null && typeof mm.length === "number" && mm.length >= 4
          ? (mm as { [k: number]: unknown; length: number })
          : undefined;
      if (minMax) {
        const x0 = num(minMax[0]);
        const y0 = num(minMax[1]);
        const x1 = num(minMax[2]);
        const y1 = num(minMax[3]);
        const lo_x = Math.min(x0, x1);
        const hi_x = Math.max(x0, x1);
        const lo_y = Math.min(y0, y1);
        const hi_y = Math.max(y0, y1);
        const dw = hi_x - lo_x;
        const dh = hi_y - lo_y;
        if (Math.min(dw, dh) <= LINE_DEGENERATE_PT) {
          drawingOps.push({ kind: "line", x0: lo_x, y0: lo_y, x1: hi_x, y1: hi_y });
        }
      }
    }
  }

  const hasImages =
    fns.includes(OPS.paintImageXObject) ||
    fns.includes(OPS.paintInlineImageXObject) ||
    fns.includes(OPS.paintImageMaskXObject);

  // Viewport (unscaled) → page dimensions in PDF user-space points.
  let pageWidth = 0;
  let pageHeight = 0;
  try {
    const viewport = page.getViewport({ scale: 1 }) as unknown as {
      width?: unknown;
      height?: unknown;
    };
    pageWidth = num(viewport.width);
    pageHeight = num(viewport.height);
  } catch {
    // Soft-fail: leave dimensions as 0 — downstream consumers guard with > 0 checks.
  }

  // Link annotations — soft-fail to an empty array on any error.
  let linkAnnotations: LinkAnnotation[] = [];
  try {
    const anns = (await page.getAnnotations({ intent: "display" })) as unknown as ReadonlyArray<{
      subtype?: unknown;
      rect?: unknown;
      url?: unknown;
      unsafeUrl?: unknown;
    }>;
    if (Array.isArray(anns)) {
      linkAnnotations = extractLinkAnnotations(anns);
    }
  } catch {
    linkAnnotations = [];
  }

  return {
    pageNumber,
    items,
    drawingOps,
    hasImages,
    pageWidth,
    pageHeight,
    linkAnnotations,
  };
}
