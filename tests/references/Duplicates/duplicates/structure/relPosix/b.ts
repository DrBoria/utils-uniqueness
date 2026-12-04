const posix = (from: string, to: string): string => path.relative(from, to).split(path.sep).join("/");
