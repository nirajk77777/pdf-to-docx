/**
 * LCD Zod schema (SSOT) for vision-LLM tool-use output.
 *
 * Generates the JSON Schema passed to ChatAnthropic.bindTools().
 * Per CONTEXT.md (Phase 4): flat LlmCell (no nested Block[]); 7-variant
 * discriminated union mirroring AST Block; listStyle values match AST
 * ListStyleSchema verbatim so map-to-page.ts is a 1:1 lookup.
 *
 * Implements LLM-03 (force structured output) + LLM-04 (Zod-validate before mapping).
 */
import { z } from "zod";

export const LlmTextRun = z.object({
  text: z.string(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  href: z.url({ protocol: /^https?$/ }).optional(),
});

export const LlmCell = z.object({
  runs: z.array(LlmTextRun),
  colSpan: z.number().int().positive().optional(),
  rowSpan: z.number().int().positive().optional(),
});

export const LlmBlock = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("heading"),
    level: z.number().int().min(1).max(6),
    runs: z.array(LlmTextRun),
  }),
  z.strictObject({
    type: z.literal("paragraph"),
    runs: z.array(LlmTextRun),
    alignment: z.enum(["left", "center", "right"]).optional(),
  }),
  z.strictObject({
    type: z.literal("list"),
    listStyle: z.enum(["bullet", "decimal", "lowerAlpha", "lowerRoman", "upperRoman"]),
    items: z.array(z.strictObject({ runs: z.array(LlmTextRun) })),
  }),
  z.strictObject({
    type: z.literal("table"),
    rows: z.array(z.strictObject({ cells: z.array(LlmCell) })),
  }),
  z.strictObject({ type: z.literal("image"), alt: z.string().optional() }),
  z.strictObject({ type: z.literal("page-break") }),
  z.strictObject({ type: z.literal("horizontal-rule") }),
]);

export const LlmToolInput = z.object({ blocks: z.array(LlmBlock) });
export type LlmToolInput = z.infer<typeof LlmToolInput>;
export type LlmBlockInput = z.infer<typeof LlmBlock>;
export type LlmTextRunInput = z.infer<typeof LlmTextRun>;
export type LlmCellInput = z.infer<typeof LlmCell>;

export const LlmToolJsonSchema = z.toJSONSchema(LlmToolInput, {
  target: "draft-2020-12",
});
