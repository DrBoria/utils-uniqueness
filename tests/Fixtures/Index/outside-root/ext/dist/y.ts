export const distKeys = (path: string): string[] => Object.keys(require(path)).sort();
