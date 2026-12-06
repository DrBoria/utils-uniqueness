"use strict";

// The canon folder's own config: it lists the TypeScript files it holds (and
// ignores the config files themselves), and no rule of this package runs there.
module.exports = [
	{ ignores: ["**/*.cjs"] },
	{
		files: ["**/*.ts"],
		languageOptions: { parser: require("@typescript-eslint/parser") },
	},
];
