"use strict";

// Lists `.js` and globally ignores the config files: the `.ts` file next to this
// config is not linted at all, so the folder names no canon file.
module.exports = [{ ignores: ["**/*.cjs"] }, { files: ["**/*.js"] }];
