export const hashSnapshot = (dirs: readonly string[], exts?: readonly string[]): string => {
	const root = dirs[0] ?? "";
	const files: string[] = [];
	for (const dir of dirs) listFiles(dir, files);
	const wanted = exts ? files.filter((file) => exts.includes(path.extname(file))) : files;
	wanted.sort();
	const buffer = Buffer.allocUnsafe(HASH_CHUNK);
	const lines: string[] = [];
	for (const file of wanted) lines.push(`${snapshotKey(root, file)}\u0000${hashFileContent(file, buffer)}\n`);

	return digest(lines.join(""));
};
