export const loadKeys = (path: string): string[] => Object.keys(require(path)).sort();
