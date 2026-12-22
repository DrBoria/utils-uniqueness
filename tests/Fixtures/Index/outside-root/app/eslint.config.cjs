"use strict";

// The lint root is `app/`; the config states the sibling canon folder. The
// machine folders under `ext/` are ignored, so their copies are never reported.
const parser = require("@typescript-eslint/parser");
const { plugin } = require("@md-code/utils-uniqueness");

module.exports = [
	{
		files: ["**/*.ts", "../ext/**/*.ts"],
		ignores: ["**/node_modules/**", "**/dist/**"],
		languageOptions: { parser },
		plugins: { "md-code-utils": plugin },
		rules: { "md-code-utils/utils-uniqueness": ["error", { utilsFolder: ["../ext/utils"] }] },
	},
];
