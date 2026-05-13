/**
 * Strict-mode JSON Schema transform for OpenAI Responses-API tool use.
 *
 * Per ROADMAP Phase 6 / LLM-06, OpenAI strict-mode (`strict: true` on a tool)
 * requires every object node to set `additionalProperties: false` and to list
 * every declared property in `required`. This is a pure transform on the
 * emitted JSON Schema object so that the Zod SSOT in `src/llm/schema.ts`
 * stays untouched (CONTEXT.md lock: "Single Zod SSOT remains untouched").
 *
 * Optional fields stay optional at the Zod parsing layer — when the model
 * returns `null` for a field omitted from a block, `mapLlmBlocksToPageContent`
 * coerces it back to `undefined` via the existing nullish handling. LLM-06.
 */
type JsonSchema = Record<string, unknown>;

export function toOpenAIStrict(schema: JsonSchema): JsonSchema {
  const out = JSON.parse(JSON.stringify(schema)) as JsonSchema;
  walk(out);
  return out;
}

function walk(node: unknown): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) walk(item);
    return;
  }
  const n = node as JsonSchema;
  if (n["type"] === "object" && n["properties"] && typeof n["properties"] === "object") {
    const props = n["properties"] as Record<string, JsonSchema>;
    const declared = Object.keys(props);
    const previouslyRequired = new Set(Array.isArray(n["required"]) ? (n["required"] as string[]) : declared);
    for (const key of declared) {
      if (!previouslyRequired.has(key)) {
        const prop = props[key];
        if (prop && typeof prop === "object" && !Array.isArray(prop)) {
          makeNullable(prop);
        }
      }
    }
    n["additionalProperties"] = false;
    n["required"] = declared;
  }
  for (const v of Object.values(n)) walk(v);
}

function makeNullable(node: JsonSchema): void {
  const t = node["type"];
  if (typeof t === "string" && t !== "null") {
    node["type"] = [t, "null"];
  } else if (Array.isArray(t) && !t.includes("null")) {
    node["type"] = [...t, "null"];
  }
  // For format-constrained strings (e.g. uri), allow null bypass via anyOf so
  // "format" doesn't fight the null value the model now emits when omitting.
  if (node["format"] && Array.isArray(node["type"]) && node["type"].includes("null")) {
    // OpenAI strict accepts type: [..., "null"] with format alongside; no further change needed.
  }
}
