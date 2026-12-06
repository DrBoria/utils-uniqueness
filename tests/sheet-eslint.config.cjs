"use strict";

// The config a reference sheet is linted with. It exports a FUNCTION so the
// runner can hand a sheet its own rule options; the plugin is resolved by its
// package name, exactly as a consumer of the published package would.
//
// `canon` is the sheet's own canonical folder: `a.ts` is the application function
// and `canon/b.ts` the util it may duplicate.

module.exports = (ruleOptions) => [
	{
		files: ["**/*.ts"],
		languageOptions: { parser: require("@typescript-eslint/parser") },
		plugins: { "md-code-utils": require("@md-code/utils-uniqueness").plugin },
		rules: {
			"md-code-utils/utils-uniqueness": ["error", { utilsFolder: ["canon"], ...(ruleOptions?.[0] ?? {}) }],
		},
	},
];
