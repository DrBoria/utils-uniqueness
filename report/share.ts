"use strict";

// ── THE DISPLAY ARITHMETIC OF THE FUNCTION DOMAIN ───────────────────────────
//
// The VERDICT no longer lives here: it is produced by the generic scoring engine
// (`@md-code/utils/evidence/scoring`), whose arithmetic knows nothing about
// functions. What is left is the two small reads the report needs in order to
// paint a share — a ratio and its printed percent. Both are the shared
// primitives, never a second implementation.

import { percent } from "@md-code/utils/format";
import { ratio } from "@md-code/utils/math";

/** `matched / total` clamped into [0, 1]; 0 when there is nothing to compare. */
const correspondence = (matched: number, total: number): number => ratio(matched, total);

/** A share as the reader sees it: whole below 99, one decimal above it. */
const percentOf = (value: number): string => percent(value, { cap: 99.9, decimalsFrom: 99 });

export { correspondence, percentOf };
