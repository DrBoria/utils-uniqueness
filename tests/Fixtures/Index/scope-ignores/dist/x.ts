export const loadEntries = (path: string): string[] => Object.keys(require(path)).sort();
