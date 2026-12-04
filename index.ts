"use strict";

// The package's one surface: an ESLint plugin. `plugin` is what a config spreads
// into `plugins`, `rules` is the same map without the wrapper (the shape an ESLint
// plugin exports), and `rule` is the single rule object.

export { RULE_ID, plugin, rule, rules } from "./rule";
export type { UtilsUniquenessOptions } from "./config/defaults";
