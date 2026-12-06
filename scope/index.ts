"use strict";

// The scope of the rule, in three answers and nothing else:
//
//   lintedFiles  — what ESLint lints under a folder (ESLint's own list);
//   scopeOf      — the subset the rule is switched on for, as the manifest wants;
//   canonFilesOf — the files of one configured canon folder.
//
// No walker, no probe file, no folder or extension list lives behind this
// barrel: the project's ESLint config is the only policy.

import { canonFilesOf, folderEntriesOf } from "./canon";
import { lintedFiles } from "./linted";
import { scopeOf } from "./rules";
import type { ScopeEntry } from "./rules";

export { canonFilesOf, folderEntriesOf, lintedFiles, scopeOf, type ScopeEntry };
