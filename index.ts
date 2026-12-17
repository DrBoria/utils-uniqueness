"use strict";

// The package's one surface: an ESLint plugin. `plugin` is what a config spreads
// into `plugins`, `rules` is the same map without the wrapper (the shape an ESLint
// plugin exports), and `rule` is the single rule object.

export { plugin, rule, rules } from "./rules";
export type { UtilsUniquenessOptions } from "./config/defaults";
