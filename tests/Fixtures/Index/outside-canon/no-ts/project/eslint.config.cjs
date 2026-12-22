"use strict";

// The negative twin of `../project`: the canon folder has a config, but it lists
// no TypeScript file, so ESLint lints nothing there.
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
