export const hashJson = (value: FingerprintJson): string => digest(stableJson(value));

const SKIP_DIRS = new Set(["node_modules", "dist", "build", "out", "coverage"]);

const listFiles = (dir: string, out: string[]): void => {
	let entries: fs.Dirent[];
	try {
		entries = fs.readdirSync(dir, { withFileTypes: true });
	} catch {
		return;
	}
	for (const entry of entries) {
		// Dot entries carry no facts (`.git`, `.turbo`, editor state) and the index
		// itself lives in one of them.
		if (entry.name.startsWith(".")) continue;
		const abs = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			if (!SKIP_DIRS.has(entry.name)) listFiles(abs, out);
		} else if (entry.isFile()) {
			out.push(abs);
		}
	}
};
