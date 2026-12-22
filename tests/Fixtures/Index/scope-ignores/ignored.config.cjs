"use strict";

// This sheet's OWN ESLint config: the whole answer to "which files are linted".
// `dist/` and `tests/` are ignored here, so the rule must never see them. The
// config files themselves are ignored too, so the linted set is exactly the
// sheet's TypeScript.
const parser = require("@typescript-eslint/parser");
const { plugin } = require("@md-code/utils-uniqueness");

module.exports = [
	{ ignores: ["**/*.cjs", "**/dist/**", "**/tests/**"] },
	{
		files: ["**/*.ts"],
		languageOptions: { parser },
		plugins: { "md-code-utils": plugin },
		rules: { "md-code-utils/utils-uniqueness": ["error", { utilsFolder: ["canon"] }] },
	},
];
