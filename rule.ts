"use strict";

// THE RULE. One file, one job: ask `ensure()` whether the index is ready, then
// print the findings it stored (or say why there are none). The shared shell
// (`@md-code/eslint-plugin`) owns what every index-backed rule does alike — the
// failure handler, the lint root, the CLI-or-editor branch, the notices of an
// index that is not ready; this file only hands it what is this rule's own. No
// parsing of the workspace happens here — a rule hook must return immediately.

import { createRule } from "@md-code/eslint-plugin/rule";
import type { DatabaseSync } from "node:sqlite";

import { DEFAULTS, SCHEMA } from "@md-code/utils-uniqueness/config/defaults";
import { PLUGIN, RULE_ID, STATE, TOOL } from "@md-code/utils-uniqueness/constants";
import { ensure, failureReason, findingsFor, findingsLive, resolveOptions } from "@md-code/utils-uniqueness/index/workflow";

const rule = createRule({
	tool: TOOL,
	description: "Report application utils that duplicate a canonical util.",
	schema: [SCHEMA],
	defaultOptions: [DEFAULTS],
	// One message id per finding KIND: the geometry, never a severity. ESLint's
	// configured severity is the one a reader sees.
	messages: {
		duplicate: "{{reason}}",
		duplicatedPart: "{{reason}}",
		groupOfDuplicates: "{{reason}}",
	},
	states: { ready: STATE.Ready, building: STATE.Building, failed: STATE.Failed },
	resolve: (raw, root) => resolveOptions({ ...(typeof raw === "object" && raw !== null ? raw : {}), root }),
	// The CLI reads the rows the build wrote; an editor judges the buffer on
	// screen against the same stored canon.
	ensure,
	// The shell's `ensure` answers with its own `Outcome`, whose `db` it types as
	// `unknown`: it is the index handle `ensure` opened, so the cast says so again.
	findingsFor: (_options, db, rel) => findingsFor(db as DatabaseSync, rel),
	findingsLive: (options, db, rel, text) => findingsLive(options, db as DatabaseSync, rel, text),
	// A failed build leaves its reason in the index, not in the outcome.
	reasonOf: (_outcome, db) => (db ? failureReason(db as DatabaseSync) : undefined),
});

// The rule map is what a consumer hands to ESLint as the plugin (its own
// `plugins: { "md-code-utils": require("@md-code/utils-uniqueness") }` entry), so
// the package exports it next to the plugin object that wraps it.
const rules = Object.freeze({ [TOOL]: rule });
const plugin = { meta: { name: PLUGIN }, rules };

export { RULE_ID, plugin, rule, rules };
