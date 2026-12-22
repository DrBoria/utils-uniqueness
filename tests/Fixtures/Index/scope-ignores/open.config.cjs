"use strict";

// The same sheet and the same rule options, WITHOUT the ignores: the files under
// `dist/` and `tests/` are now part of what ESLint lints.
const parser = require("@typescript-eslint/parser");
const { plugin } = require("@md-code/utils-uniqueness");

module.exports = [
	{ ignores: ["**/*.cjs"] },
	{
		files: ["**/*.ts"],
		languageOptions: { parser },
		plugins: { "md-code-utils": plugin },
		rules: { "md-code-utils/utils-uniqueness": ["error", { utilsFolder: ["canon"] }] },
	},
];
