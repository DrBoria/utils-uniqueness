"use strict";

// A project config whose canon folder is OUTSIDE this lint root: `../shared` is
// its own ESLint root and answers for itself.
const parser = require("@typescript-eslint/parser");
const { plugin } = require("@md-code/utils-uniqueness");

module.exports = [
	{
		files: ["**/*.ts"],
		languageOptions: { parser },
		plugins: { "md-code-utils": plugin },
		rules: { "md-code-utils/utils-uniqueness": ["error", { utilsFolder: ["../shared"] }] },
	},
];
