export const loadNames = (path: string): string[] => Object.keys(require(path)).sort();
