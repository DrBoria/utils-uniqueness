"use strict";

// THE RULE DECLARATION — how this product plugs into the shared controller.
//
// The controller (`@md-code/eslint-plugin/rule`) owns the run: ESLint's file
// list, the scope, the index, the normalizer call, and the save. This file owns
// WHAT the run is — the product's identity, its option surface, and the hooks
// no batch has cut into the plugin yet — and hands them to `createSharedRule`.
// The workflow lives in `rules/workflow.ts`.
//
// The normalizer is the pure §5.4 pass of §1.3 field 2: `normalize(sourceFile,
// checker)`, two arguments, no carrier. The ts-morph `Project` is owned by the
// worker (`index/worker.ts`), which calls this pass once per file of a batch;
// this rule carries the pass through `descriptor.normalizers` and reads its
// answer back through `readEntities`.

import { createSharedRule } from "@md-code/eslint-plugin/rule";
import type { Uncut } from "@md-code/eslint-plugin/rule";
import type { ProductRulePlugin } from "@md-code/eslint-plugin/rule/types";
import { configSchema } from "@md-code/eslint-plugin/config";
import type { RuleReport } from "@md-code/eslint-plugin/report/cli";
import { canonFiles } from "@md-code/eslint-plugin/index/worker";

import { DEFAULTS, formLimitsOf, OPTIONS } from "@md-code/utils-uniqueness/config/defaults";
import { normalizeFolders } from "@md-code/utils-uniqueness/config/paths";
import { NORMALIZER_ID, NORMALIZER_VERSION, PLUGIN, RULE_ID, TOOL } from "@md-code/utils-uniqueness/constants";
import { normalizeWith } from "@md-code/utils-uniqueness/normalizer/extract";
import { workflow } from "./workflow";

/** What the product declares to the shared rule: the schema ESLint validates. */
const descriptor: ProductRulePlugin = {
	config: { schema: configSchema(DEFAULTS, OPTIONS) },
	// The pure §5.4 pass of §1.3 field 2: two parameters, no carrier. The limits
	// that shape a form reach it through THIS closure — built once from the
	// product's own `DEFAULTS`, never a third argument (§5.4).
	normalizers: [{ id: NORMALIZER_ID, version: NORMALIZER_VERSION, normalize: normalizeWith(formLimitsOf(DEFAULTS)) }],
};

/** What ESLint reads from the rule: its id, its sentence, its message texts. */
const META = {
	id: RULE_ID,
	description: "Utils-uniqueness: a utility function that duplicates another — the application copies and the canonical utils.",
	messages: {
		duplicate: "{{reason}}",
		duplicatedPart: "{{reason}}",
		groupOfDuplicates: "{{reason}}",
	},
};

/** The hooks of the product no batch has cut into the plugin yet. */
const uncut: Uncut<typeof DEFAULTS, RuleReport> = {
	defaults: DEFAULTS,

	/**
	 * The files the rule indexes besides the ones ESLint lints under the root: the
	 * configured util folders, each listed through ESLint's own answer anchored on
	 * the folder. The controller's pass stats each one and keeps its normalized
	 * data on the same terms as a linted file.
	 */
	files: ({ root, config }): readonly string[] => {
		const folders = normalizeFolders(config.utilsFolder, root);
		const files: string[] = [];
		for (const folder of folders) files.push(...canonFiles({ root, folder, ruleId: RULE_ID }));

		return files;
	},

	workflow,
};

/** The one rule of this product. */
const rule = createSharedRule(descriptor, META, uncut);

/** The rule map: the shape an ESLint plugin exports. */
const rules = { [TOOL]: rule };

/** The ESLint plugin object: what a config spreads into `plugins`. */
const plugin = { rules };

export { PLUGIN, plugin, rule, rules };