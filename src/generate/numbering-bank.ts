// Shared abstract numbering bank for Phase 2.
//
// One concrete <w:abstractNum> per list STYLE, declared exactly once in
// Document.numbering.config. Per-list-block <w:num> instances are minted by
// NumberingInstanceAllocator (per-document, NEVER module-scoped) so that each
// list block in the AST becomes its own restart-at-1 numbering instance.
//
// AST in Phase 2 only carries `ordered: boolean` on ListBlock. The four extra
// ordered styles (lowerAlpha/lowerRoman/upperRoman) are defined here as a
// forward-compatible scaffold so a future AST sub-marker (or Phase 3 marker
// detection) can switch references without touching Document construction.
//
// Empirical confirmation: tests/helpers/_numbering-spike.ts (Task 1) — docx
// emits distinct <w:num> entries for each unique numbering.instance value.

import { AlignmentType, convertInchesToTwip, LevelFormat } from "docx";
import type { ListStyle } from "../ast/index.js";

export const NUMBERING_REFERENCES = {
  bullet: "p2d-bullet",
  decimal: "p2d-decimal",
  lowerAlpha: "p2d-lower-alpha",
  lowerRoman: "p2d-lower-roman",
  upperRoman: "p2d-upper-roman",
} as const;

const SHARED_INDENT = {
  left: convertInchesToTwip(0.5),
  hanging: convertInchesToTwip(0.18),
};

const LEVEL_STYLE = {
  paragraph: { indent: SHARED_INDENT },
};

export const NUMBERING_BANK_CONFIG = {
  config: [
    {
      reference: NUMBERING_REFERENCES.bullet,
      levels: [
        {
          level: 0,
          format: LevelFormat.BULLET,
          text: "•",
          alignment: AlignmentType.START,
          style: LEVEL_STYLE,
        },
      ],
    },
    {
      reference: NUMBERING_REFERENCES.decimal,
      levels: [
        {
          level: 0,
          format: LevelFormat.DECIMAL,
          text: "%1.",
          alignment: AlignmentType.START,
          style: LEVEL_STYLE,
        },
      ],
    },
    {
      reference: NUMBERING_REFERENCES.lowerAlpha,
      levels: [
        {
          level: 0,
          format: LevelFormat.LOWER_LETTER,
          text: "%1.",
          alignment: AlignmentType.START,
          style: LEVEL_STYLE,
        },
      ],
    },
    {
      reference: NUMBERING_REFERENCES.lowerRoman,
      levels: [
        {
          level: 0,
          format: LevelFormat.LOWER_ROMAN,
          text: "%1.",
          alignment: AlignmentType.START,
          style: LEVEL_STYLE,
        },
      ],
    },
    {
      reference: NUMBERING_REFERENCES.upperRoman,
      levels: [
        {
          level: 0,
          format: LevelFormat.UPPER_ROMAN,
          text: "%1.",
          alignment: AlignmentType.START,
          style: LEVEL_STYLE,
        },
      ],
    },
  ],
} as const;

/**
 * Per-document allocator. MUST be instantiated inside buildDocument — never at
 * module scope, or state would leak across documents.
 */
export class NumberingInstanceAllocator {
  private readonly nextInstance: Map<string, number> = new Map();

  allocate(reference: string): number {
    const current = this.nextInstance.get(reference) ?? 0;
    const next = current + 1;
    this.nextInstance.set(reference, next);
    return next;
  }
}

export function referenceFor(input: {
  ordered: boolean;
  listStyle?: ListStyle | undefined;
}): string {
  if (input.listStyle !== undefined) return NUMBERING_REFERENCES[input.listStyle];
  return input.ordered ? NUMBERING_REFERENCES.decimal : NUMBERING_REFERENCES.bullet;
}
