export const allFields = (file: string): string[] => Object.keys(require(file)).sort();
