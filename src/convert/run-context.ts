// Per-call carrier for orchestration state (ORCH-04).
//
// Plain readonly fields, no class. The ban on module-scope mutable state is
// the discipline that satisfies ORCH-04; the type is just a labeled carrier
// passed by reference to every internal helper.
//
// Logger is the project-wide structural logging contract (migrated here from
// src/pipeline/run-deterministic.ts as part of Phase 5's absorption of the
// internal Phase 3 harness — that file is deleted in Plan 03). No `pino`
// runtime dep introduced. The shape is satisfied by both pino and a no-op
// implementation; consumers depend only on `info(obj, msg?)` + `child(...)`.

import type { ParsedOptions } from "./options.js";

export interface Logger {
  info(obj: object, msg?: string): void;
  child(bindings: object): Logger;
}

export interface RunContext {
  readonly logger?: Logger;
  readonly signal?: AbortSignal;
  readonly options: ParsedOptions;
}
