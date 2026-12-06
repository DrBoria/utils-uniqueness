"use strict";

// ── WHAT A REFERENCE RESOLVES TO, WITHOUT THE TYPE CHECKER ──────────────────
// For an IMPORTED name this is pure syntax: the file's own `ImportDeclaration`s say
// which module and which exported name the local binding stands for, so the answer
// costs O(imports of the file) and never walks the imported package's type graph.
// Asking the checker here resolved whole import chains for every call target and
// produced garbage faster than a real build could reclaim it. Only a bare identifier
// that is not imported falls back to the checker, once per (file, name).

import * as path from "node:path";

import { Node, SyntaxKind, ts } from "ts-morph";
import type { Identifier, PropertyAccessExpression, SourceFile } from "ts-morph";

import { GLOBAL_OWNERS } from "@md-code/utils-uniqueness/constants";
import type { UsageIdentity } from "./usage";

const posix = (file: string): string => file.split(path.sep).join("/");
const isBare = (spec: string): boolean => !spec.startsWith(".") && !path.isAbsolute(spec);
// The compiler's own `lib.*.d.ts` sit under node_modules; the regex is the belt for
// a program whose libs were inlined into the bundle.
const isExternal = (file: string): boolean => {
	const flat = posix(file);

	return flat.includes("/node_modules/") || /\/lib\.[^/]+\.d\.ts$/.test(flat);
};

// TypeScript's resolver — not the checker — turns a specifier into a file; it reads
// package.json and the disk, and adds nothing to the program.
const resolutions = new WeakMap<SourceFile, Map<string, string | null>>();

const resolveFrom = (containingFile: string, options: ts.CompilerOptions, spec: string): string | null => {
	try {
		return ts.resolveModuleName(spec, containingFile, options, ts.sys).resolvedModule?.resolvedFileName ?? null;
	} catch {
		return null;
	}
};

const resolvedOf = (from: SourceFile, spec: string): string | null => {
	let cache = resolutions.get(from);
	if (!cache) {
		cache = new Map();
		resolutions.set(from, cache);
	}
	if (cache.has(spec)) return cache.get(spec) ?? null;
	const resolved = resolveFrom(from.getFilePath(), from.getProject().getCompilerOptions(), spec);
	cache.set(spec, resolved);
	return resolved;
};

type Binding = { readonly spec: string; readonly exported: string };

const bindingOf = (sourceFile: SourceFile, name: string): Binding | null => {
	for (const declaration of sourceFile.getImportDeclarations()) {
		const spec = declaration.getModuleSpecifierValue();
		if (!spec) continue;
		const named = declaration.getNamedImports().find((item) => (item.getAliasNode()?.getText() ?? item.getName()) === name);
		if (named) return { spec, exported: named.getName() };
		if (declaration.getDefaultImport()?.getText() === name) return { spec, exported: "default" };
		if (declaration.getNamespaceImport()?.getText() === name) return { spec, exported: "*" };
	}

	return null;
};

// ── ONE HOP THROUGH A BARREL ─────────────────────────────────────────────────
// `import { x } from "./barrel"` where the barrel says `export { x } from "./real"`
// names the declaration in `real`. The hop PARSES the target's text and reads its
// export list — syntax, no checker — and deliberately does NOT add it to the
// project: adding a file invalidates the program. A failure stops at the barrel.
const hopOf = (from: SourceFile, targetFile: string, exported: string): { file: string; name: string } | null => {
	const text = ts.sys.readFile(targetFile);
	if (text === undefined) return null;
	const parsed = ts.createSourceFile(targetFile, text, ts.ScriptTarget.Latest, false);
	const options = from.getProject().getCompilerOptions();
	let starSpec: string | undefined;
	for (const statement of parsed.statements) {
		if (!ts.isExportDeclaration(statement) || !statement.moduleSpecifier || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
		const spec = statement.moduleSpecifier.text;
		if (!statement.exportClause) {
			starSpec ??= spec;
			continue;
		}
		if (!ts.isNamedExports(statement.exportClause)) continue;
		const element = statement.exportClause.elements.find((item) => item.name.text === exported);
		if (!element) continue;
		const resolved = resolveFrom(targetFile, options, spec);

		return resolved && !isExternal(resolved) ? { file: resolved, name: element.propertyName?.text ?? element.name.text } : null;
	}
	const resolved = starSpec ? resolveFrom(targetFile, options, starSpec) : null;

	return resolved && !isExternal(resolved) ? { file: resolved, name: exported } : null;
};

/** The declaration an imported local name stands for. */
const importedOf = (from: SourceFile, name: string, binding: Binding): UsageIdentity => {
	const exported = binding.exported === "*" ? name : binding.exported;
	const resolved = isBare(binding.spec) ? null : resolvedOf(from, binding.spec);
	if (resolved && !isExternal(resolved)) {
		const hopped = binding.exported === "*" ? null : hopOf(from, resolved, exported);

		return { kind: "workspace", file: posix(hopped?.file ?? resolved), name: hopped?.name ?? exported };
	}

	// A package, or a specifier that names no source file: as written is the identity.
	return { kind: "package", spec: binding.spec, exported };
};

const isFunctionKind = (kind: SyntaxKind): boolean =>
	kind === SyntaxKind.FunctionDeclaration ||
	kind === SyntaxKind.FunctionExpression ||
	kind === SyntaxKind.ArrowFunction ||
	kind === SyntaxKind.MethodDeclaration ||
	kind === SyntaxKind.MethodSignature ||
	kind === SyntaxKind.Constructor ||
	kind === SyntaxKind.GetAccessor ||
	kind === SyntaxKind.SetAccessor;

const definitionsOf = (identifier: Identifier): { name: string; file: string | null }[] => {
	try {
		return identifier.getDefinitions().map((definition) => ({ name: definition.getName(), file: definition.getSourceFile()?.getFilePath() ?? null }));
	} catch {
		return [];
	}
};

const declarationNodesOf = (identifier: Identifier): Node[] => {
	try {
		return identifier.getDefinitionNodes();
	} catch {
		return [];
	}
};

/** A declaration written inside some function body is that function's own, not a usage. */
const declaredInsideFunction = (identifier: Identifier): boolean =>
	declarationNodesOf(identifier).some((declaration) => {
		let parent: Node | undefined = declaration.getParent();
		while (parent) {
			const kind = parent.getKind();
			if (isFunctionKind(kind)) return true;
			if (kind === SyntaxKind.SourceFile) return false;
			parent = parent.getParent();
		}

		return false;
	});

// ── THE CHECKER FALLBACK, ONCE PER (file, name) ──────────────────────────────
const checkerIdentityOf = (identifier: Identifier): UsageIdentity | null => {
	const definitions = definitionsOf(identifier);
	const library = definitions.find((definition) => definition.file !== null && isExternal(definition.file));
	if (library) return { kind: "builtin", receiver: "", name: library.name || identifier.getText() };
	const workspace = definitions.find((definition) => definition.file !== null && !isExternal(definition.file));
	if (!workspace || workspace.file === null || declaredInsideFunction(identifier)) return null;

	return { kind: "workspace", file: posix(workspace.file), name: workspace.name };
};

const checked = new WeakMap<SourceFile, Map<string, UsageIdentity | null>>();

const fromChecker = (identifier: Identifier): UsageIdentity | null => {
	const sourceFile = identifier.getSourceFile();
	let cache = checked.get(sourceFile);
	if (!cache) {
		cache = new Map();
		checked.set(sourceFile, cache);
	}
	const name = identifier.getText();
	if (!cache.has(name)) cache.set(name, checkerIdentityOf(identifier));

	return cache.get(name) ?? null;
};

// ── THE ENTRY POINTS ─────────────────────────────────────────────────────────
// AN UNQUALIFIED METHOD NAME IS CLASSIFIED BY ITS NAME. `items.filter` and
// `commentCards.filter` are the same built-in for comparison purposes even when
// their receivers are different types; merging them is accepted on purpose — the
// question is "both bodies use `filter`", not which prototype declared it.
const identityOfMember = (access: PropertyAccessExpression): UsageIdentity => {
	const head = access.getExpression();
	const owner = Node.isIdentifier(head) && GLOBAL_OWNERS.has(head.getText()) ? head.getText() : "";

	return { kind: "builtin", receiver: owner, name: access.getName() };
};

/** The declaration behind an identifier, in resolution order. */
const identityOfIdentifier = (identifier: Identifier): UsageIdentity | null => {
	const parent = identifier.getParent();
	if (parent && Node.isPropertyAccessExpression(parent) && parent.getNameNode() === identifier) return identityOfMember(parent);
	const sourceFile = identifier.getSourceFile();
	const binding = bindingOf(sourceFile, identifier.getText());

	return binding ? importedOf(sourceFile, identifier.getText(), binding) : fromChecker(identifier);
};

export { identityOfIdentifier, identityOfMember };
