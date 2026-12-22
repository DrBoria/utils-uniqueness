const relPosix = (root: string, abs: string): string => path.relative(root, abs).split(path.sep).join("/");
