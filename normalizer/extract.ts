"use strict";

// THE WHOLE PARSER OF THIS PRODUCT — and the pure §5.4 pass of §1.3 field 2.
//
// A signature is a question about the WHOLE project: `getType()` on an imported
// value answers `any` when the program cannot resolve that file. That program is
// the ts-morph `Project` the CONTROLLER owns (`@md-code/eslint-plugin/index/
// worker`), which calls `normalize(sourceFile, checker)` once per file of a
// batch — a pure function of the file and its checker. Nothing here opens a
// project, reads a config, or keeps state between calls: the batch carries the
// project, and every answer below reads the `SourceFile` and `TypeChecker` the
// batch hands in.
//
// THE AST IS ASKED DYNAMICALLY. ts-morph types a node as `Node<T>` — a union
// whose members carry only the methods that kind owns, so a cast like
// `node as Node & { getEnd: ... }` narrows the node to `never` in the next
// `isKind` chain. Every question below therefore goes through `call()`, the one
// door to a method the AST says it has: a missing method is `undefined`, not a
// crash, and the walk sees what the compiler node carries.

import { ts } from "ts-morph";
import type { Node, SourceFile, TypeChecker } from "ts-morph";

import type { NormalizedEntityOutput } from "@md-code/eslint-plugin/rule/types";

import { NORMALIZER_ID, NORMALIZER_VERSION } from "@md-code/utils-uniqueness/constants";
import { buildCandidate } from "./candidate";
import type { CandidateLimits } from "./candidate";
import { columnAt, siteOf } from "./node-position";
import type { FunctionDescriptor, ParamDescriptor, SiteDescriptor } from "./record";
import { callUsageOf, jsxUsageOf } from "./usage";

// ── One door to a method the AST says it has: a missing method is `undefined`,
// not a crash — and never a typed cast that narrows the walk to `never`.
const call = <T>(node: unknown, method: string, ...args: readonly unknown[]): T | undefined => {
	if (node === null || node === undefined) return undefined;
	const fn = (node as Record<string, unknown>)[method];

	return typeof fn === "function" ? (fn as (...callArgs: readonly unknown[]) => T | undefined).apply(node, args) : undefined;
};

const isKind = (node: unknown, ...kinds: readonly number[]): boolean => call<boolean>(node, "isKind", ...kinds) === true;

// THE KINDS THIS WALK ASKS FOR, by name. The `SyntaxKind` enum of the TypeScript
// this build carries (the AST is asked DYNAMICALLY: see `call`) is a plain object,
// so a kind is looked up by name rather than named through a cast that narrows it
// to a type the walk never holds. `undefined` for a kind this compiler does not
// have: the question is answered without it, and a walk asking for a missing kind
// finds no node — exactly as before. The lookup reads the enum object as a plain
// record through `Reflect`, so no cast narrows it and a missing kind stays absent.
const kind = (name: string): number | undefined => Reflect.get(ts.SyntaxKind as object, name) as number | undefined;

// ── Function discovery — EVERY function: top-level, nested, callbacks, and
// anonymous arrows. There is no exported-only contract: all functions are
// comparable utilities.

const collectFunctionNodes = (sourceFile: unknown): unknown[] => {
	const out: unknown[] = [];
	const visit = (node: unknown): void => {
		if (isKind(node, ts.SyntaxKind.FunctionDeclaration) || isKind(node, ts.SyntaxKind.ArrowFunction) || isKind(node, ts.SyntaxKind.FunctionExpression)) {
			out.push(node);
		}
		// Keep recursing: functions may nest inside other functions.
		for (const child of call<unknown[]>(node, "getChildren") ?? []) visit(child);
	};
	visit(sourceFile);

	return out;
};

// The NODE that writes the callable's name. A `function foo` has one; an arrow
// passed as an object value takes its name from the property. This is the node
// the reported `name` came from, so its position is the name's position.
const nameNodeFor = (node: unknown): unknown => {
	const nameNode = call<unknown>(node, "getNameNode");
	if (nameNode !== null && nameNode !== undefined) return nameNode;
	const parent = call<unknown>(node, "getParent");
	if (parent !== null && parent !== undefined && (isKind(parent, ts.SyntaxKind.VariableDeclaration) || isKind(parent, ts.SyntaxKind.PropertyAssignment)))
		return call<unknown>(parent, "getNameNode");

	return null;
};

const functionName = (node: unknown, _sourceFile: unknown): string => {
	const ownName = call<string>(node, "getName");
	if (ownName !== null && ownName !== undefined) return ownName;
	const parent = call<unknown>(node, "getParent");
	if (parent !== null && parent !== undefined) {
		if (isKind(parent, ts.SyntaxKind.VariableDeclaration) || isKind(parent, ts.SyntaxKind.PropertyAssignment)) {
			const name = call<string>(parent, "getName");
			if (name !== null && name !== undefined) return name;
		}
	}
	// Unnamed function (e.g. an arrow passed to .map()): give it a synthetic
	// owner-scoped name so it is still collected and compared by everything
	// else (structure, not name).
	let owner = "<top>";
	let ancestor = call<unknown>(node, "getParent");
	while (ancestor !== null && ancestor !== undefined) {
		if (isKind(ancestor, ts.SyntaxKind.FunctionDeclaration)) {
			const name = call<string>(ancestor, "getName");
			if (name !== null && name !== undefined) {
				owner = name;
				break;
			}
		}
		if (isKind(ancestor, ts.SyntaxKind.ArrowFunction) || isKind(ancestor, ts.SyntaxKind.FunctionExpression)) {
			const name = functionName(ancestor, _sourceFile);
			if (name !== "<anonymous>") {
				owner = name;
				break;
			}
		}
		ancestor = call<unknown>(ancestor, "getParent");
	}
	const line = call<number>(node, "getStartLineNumber");

	return `${owner}#anon@${line ?? ""}`;
};

const isComponent = (node: unknown, sourceFile: unknown): boolean => {
	const name = functionName(node, sourceFile);
	if (!/^[A-Z]/.test(name)) return false;
	const text = call<string>(node, "getText");

	return text !== undefined && /<([A-Z][A-Za-z0-9]*)[\s/>]|<\/[A-Z]/.test(text);
};

// ---------------------------------------------------------------------------
// THE PLAIN TREE — TS AST → framework-agnostic node tree: `{ kind, label, children }`.
// Every question about the AST is asked through `call()`; none narrows the walk.

const unwrap = (node: unknown): unknown => {
	let current = node;
	while (
		current !== null &&
		current !== undefined &&
		(isKind(current, ts.SyntaxKind.ParenthesizedExpression) ||
			isKind(current, ts.SyntaxKind.AsExpression) ||
			isKind(current, ts.SyntaxKind.TypeAssertionExpression) ||
			isKind(current, ts.SyntaxKind.NonNullExpression) ||
			isKind(current, ts.SyntaxKind.SatisfiesExpression))
	) {
		current = call(current, "getExpression");
	}

	return current;
};

const calleeName = (callNode: unknown): string => {
	const expr = unwrap(call(callNode, "getExpression"));
	if (expr === null || expr === undefined) return "?";
	if (isKind(expr, ts.SyntaxKind.Identifier)) return call<string>(expr, "getText") ?? "?";
	if (isKind(expr, ts.SyntaxKind.PropertyAccessExpression)) return call<string>(expr, "getName") ?? "?";
	if (isKind(expr, ts.SyntaxKind.ElementAccessExpression)) {
		const inner = call(expr, "getExpression");

		return inner !== null && inner !== undefined ? calleeName(inner) : "?";
	}

	return "?";
};

// A JSX tag as a dotted string ("Panel.Section"), so the tag name — part of
// what a component renders — survives into the tree like a call target.
const jsxTagName = (tag: unknown): string => {
	if (tag === null || tag === undefined) return "?";
	if (isKind(tag, ts.SyntaxKind.Identifier)) return call<string>(tag, "getText") ?? "?";
	if (isKind(tag, ts.SyntaxKind.PropertyAccessExpression)) return `${jsxTagName(call(tag, "getExpression"))}.${call<string>(tag, "getName") ?? "?"}`;
	if (isKind(tag, ts.SyntaxKind.ElementAccessExpression)) return `${jsxTagName(call(tag, "getExpression"))}[]`;

	return "?";
};

// The static text of a template head/middle/tail literal: a template's text is part of the logic.
const templatePart = (lit: unknown): Record<string, unknown> | null => {
	if (lit === null || lit === undefined) return null;
	const text = call<string>(lit, "getLiteralText");

	return text !== undefined ? { kind: "lit", label: text, children: [] } : null;
};

// The object a method is called on (the receiver), so method-call chains keep their structure.
const receiverOf = (callNode: unknown): unknown => {
	const expr = unwrap(call(callNode, "getExpression"));
	if (expr !== null && expr !== undefined && (isKind(expr, ts.SyntaxKind.PropertyAccessExpression) || isKind(expr, ts.SyntaxKind.ElementAccessExpression)))
		return call(expr, "getExpression");

	return null;
};

// The 1-based column of a TOKEN the parser already resolved (`?`, `=>`).
const tokenColumn = (token: unknown): number | undefined => {
	const start = call<number>(token, "getStart");
	if (typeof start !== "number") return undefined;

	return columnAt(call(token, "getSourceFile") as SourceFile, start);
};

// The span of a binding pattern on ONE line: where the `{` starts and where the `}` ends.
const patternSpan = (pattern: unknown): { column?: number; columnEnd?: number } => {
	const start = call<number>(pattern, "getStart");
	if (typeof start !== "number") return { column: undefined, columnEnd: undefined };
	const file = call(pattern, "getSourceFile") as SourceFile;

	return { column: columnAt(file, start), columnEnd: columnAt(file, call<number>(pattern, "getEnd") ?? 0) - 1 };
};

/** Where a node is written: line + 1-based column, and how wide the mark is. */
type Span = {
	readonly line?: number;
	readonly column?: number;
	readonly columnEnd?: number;
	readonly endLine?: number;
};

// The 0-based index just past the mark of a node. Positions come from the parser.
const posInfo = (file: SourceFile, pos: number): { line: number; column: number } => {
	const text = file.getFullText();
	let line = 1;
	let start = 0;
	for (let index = 0; index < pos; index += 1) {
		if (text[index] === "\n") {
			line += 1;
			start = index + 1;
		}
	}

	return { line, column: pos - start + 1 };
};

// A call is marked as a CALL: from the method/function name through its closing `)`.
const callSpan = (node: unknown): Span => {
	const callee = call(node, "getExpression");
	const calleeEnd = call<number>(callee, "getEnd");
	const nodeEnd = call<number>(node, "getEnd");
	if (typeof calleeEnd !== "number" || typeof nodeEnd !== "number") return {};
	const file = call(node, "getSourceFile") as SourceFile;
	const open = posInfo(file, calleeEnd);
	const close = posInfo(file, nodeEnd);

	if (open.line === close.line) return { line: open.line, column: open.column, columnEnd: close.column - 1 };

	return { line: open.line, column: open.column, columnEnd: close.column - 1, endLine: close.line };
};

// The span of an object/array literal: the OPENING bracket and the CLOSING bracket.
const literalSpan = (node: unknown): Span => {
	const start = call<number>(node, "getStart");
	const end = call<number>(node, "getEnd");
	if (typeof start !== "number" || typeof end !== "number") return {};
	const file = call(node, "getSourceFile") as SourceFile;
	const open = posInfo(file, start);
	const close = posInfo(file, end - 1);

	return { column: open.column, columnEnd: close.column, ...(close.line !== open.line ? { endLine: close.line } : {}) };
};

// A function is marked by HOW it is declared, never by its name.
const funcSpan = (node: unknown): Span => {
	const children = call<unknown[]>(node, "getChildren") ?? [];
	const isArrow = isKind(node, ts.SyntaxKind.ArrowFunction);
	const token = children.find((child) => isKind(child, isArrow ? ts.SyntaxKind.EqualsGreaterThanToken : ts.SyntaxKind.FunctionKeyword));
	if (token === undefined) return {};
	const file = call(node, "getSourceFile") as SourceFile;

	return { column: columnAt(file, call<number>(token, "getStart") ?? 0), columnEnd: columnAt(file, call<number>(token, "getEnd") ?? 0) - 1 };
};

const spanEndOf = (node: unknown, column: number): number | undefined => {
	if (node === null || node === undefined) return undefined;
	const file = call(node, "getSourceFile") as SourceFile;
	const tail = isKind(node, ts.SyntaxKind.CallExpression)
		? call(node, "getExpression")
		: (call<unknown[]>(node, "getChildren") ?? [])[0] ?? node;
	const tailEnd = call<number>(tail, "getEnd");
	if (typeof tailEnd !== "number") return undefined;
	const tailStartLine = call<number>(tail, "getStartLineNumber");
	const tailEndLine = call<number>(tail, "getEndLineNumber");
	const sameRow = typeof tailStartLine === "number" && typeof tailEndLine === "number" && tailStartLine === tailEndLine;
	const end = sameRow ? columnAt(file, tailEnd) - 1 : column;

	return end > column ? end : column;
};

const nameOf = (v: unknown): string => call<string>(v, "getName") ?? "?";
const initOf = (v: unknown): unknown => call(v, "getInitializer");
const kids = (list: readonly unknown[]): Record<string, unknown>[] =>
	list
		.map((child) => (child === null || child === undefined ? null : toPlainTree(child)))
		.filter((child): child is Record<string, unknown> => child !== null);

/** One `ident` node for a binding name of a destructure pattern. */
const bindingIdent = (name: unknown): Record<string, unknown> | null => {
	if (name === null || name === undefined) return null;
	return { kind: "ident", label: call<string>(name, "getText") ?? "?", children: [] };
};

/** The names a binding pattern declares, recursing into nested patterns. An
 * `OmittedExpression` (`[, , hole]`) yields none; a rest element (`...rest`)
 * yields its name; a renamed property (`b: c`) yields the LOCAL name (`c`). */
const bindingIdents = (pattern: unknown): readonly Record<string, unknown>[] => {
	if (pattern === null || pattern === undefined) return [];
	const elements = call<unknown[]>(pattern, "getElements") ?? [];
	const out: Record<string, unknown>[] = [];

	for (const element of elements) {
		const nameNode = call<unknown>(element, "getNameNode");

		if (nameNode !== null && nameNode !== undefined && (isKind(nameNode, ts.SyntaxKind.ObjectBindingPattern) || isKind(nameNode, ts.SyntaxKind.ArrayBindingPattern))) {
			out.push(...bindingIdents(nameNode));
		} else {
			const ident = bindingIdent(nameNode);

			if (ident !== null) out.push(ident);
		}
	}

	return out;
};

/** A method of an object literal (`{ onEvent(event) { … } }`), told from a
 * class member: ts-morph's `getParent()` of an object-literal method is the
 * SyntaxList, not the object, so the AST parent is read through
 * `compilerNode.parent` with the TypeScript `is…` predicates. */
const isObjectLiteralMethod = (node: unknown): boolean => {
	const compiler = (node as Record<string, unknown> | null | undefined)?.compilerNode;
	if (compiler === null || compiler === undefined) return false;
	const parent = (compiler as Record<string, unknown>).parent;
	if (parent === null || parent === undefined) return false;

	return typeof ts.isObjectLiteralExpression === "function" && ts.isObjectLiteralExpression(parent as ts.Node);
};

const toPlainTreeInner = (node: unknown): Record<string, unknown> | null => {
	const current = unwrap(node);
	if (current === null || current === undefined) return null;

	if (isKind(current, ts.SyntaxKind.CallExpression)) {
		const receiver = receiverOf(current);
		const receiverChild = receiver !== null ? toPlainTree(receiver) : null;
		// A call whose callee IS a function expression (an IIFE: `(async () => …)()`) walks its callee: unwrap strips the parentheses, and the `func` branch below serialises the arrow or `function` with its body. `NewExpression` keeps the old shape.
		const expression = unwrap(call(current, "getExpression"));
		const calleeChild = expression !== null && expression !== undefined && (isKind(expression, ts.SyntaxKind.ArrowFunction) || isKind(expression, ts.SyntaxKind.FunctionExpression) || isKind(expression, ts.SyntaxKind.FunctionDeclaration)) ? toPlainTree(expression) : null;
		const args = call<unknown[]>(current, "getArguments") ?? [];
		const head = receiverChild !== null ? receiverChild : calleeChild;
		const children = head !== null ? [head, ...kids(args)] : kids(args);

	return { kind: "call", label: calleeName(current), arity: args.length, usage: callUsageOf(current as never), ...callSpan(current), children };
	}
	if (isKind(current, ts.SyntaxKind.NewExpression))
		return { kind: "new", label: calleeName(current), usage: callUsageOf(current as never), children: kids(call<unknown[]>(current, "getArguments") ?? []) };
	if (isKind(current, ts.SyntaxKind.TaggedTemplateExpression))
		return { kind: "call", label: calleeName(current), usage: callUsageOf(current as never), children: [{ kind: "template", label: "template", children: [] }] };
	if (isKind(current, ts.SyntaxKind.AwaitExpression))
		return { kind: "await", label: "await", children: kids([call(current, "getExpression")]) };
	if (isKind(current, ts.SyntaxKind.YieldExpression)) {
		const expression = call(current, "getExpression");

		return { kind: "yield", label: "yield", children: expression !== null && expression !== undefined ? kids([expression]) : [] };
	}
	if (isKind(current, ts.SyntaxKind.Identifier)) return { kind: "ident", label: call<string>(current, "getText") ?? "?", children: [] };
	if (isKind(current, ts.SyntaxKind.PropertyAccessExpression))
		return { kind: "member", label: nameOf(current), children: kids([call(current, "getExpression")]) };
	if (isKind(current, ts.SyntaxKind.ElementAccessExpression))
		return { kind: "index", label: "index", children: kids([call(current, "getExpression"), call(current, "getArgumentExpression")]) };
	if (isKind(current, ts.SyntaxKind.JsxElement)) {
		const opening = call(current, "getOpeningElement");
		const tag = call(opening, "getTagNameNode");

		return {
			kind: "jsx",
			label: jsxTagName(tag),
			usage: jsxUsageOf(tag as never),
			children: [...kids(call<unknown[]>(opening, "getAttributes") ?? []), ...kids(call<unknown[]>(current, "getJsxChildren") ?? [])],
		};
	}
	if (isKind(current, ts.SyntaxKind.JsxSelfClosingElement)) {
		const tag = call(current, "getTagNameNode");

		return { kind: "jsx", label: jsxTagName(tag), usage: jsxUsageOf(tag as never), children: kids(call<unknown[]>(current, "getAttributes") ?? []) };
	}
	if (isKind(current, ts.SyntaxKind.JsxAttribute)) {
		const nameNode = call(current, "getNameNode");

		return { kind: "jsx-attr", label: nameNode !== null && nameNode !== undefined ? call<string>(nameNode, "getText") ?? "?" : "?", children: kids([initOf(current)]) };
	}
	if (isKind(current, ts.SyntaxKind.JsxSpreadAttribute))
		return { kind: "jsx-spread", label: "jsx-spread", children: kids([call(current, "getExpression")]) };
	if (isKind(current, ts.SyntaxKind.JsxExpression)) {
		const expression = call(current, "getExpression");

		return { kind: "jsx-expr", label: "jsx-expr", children: expression !== null && expression !== undefined ? kids([expression]) : [] };
	}
	if (isKind(current, ts.SyntaxKind.JsxText))
		return { kind: "lit", label: (call<string>(current, "getText") ?? "?").replace(/\s+/g, " ").trim(), children: [] };
	if (isKind(current, ts.SyntaxKind.BinaryExpression))
		return { kind: "bin", label: opOf(call(current, "getOperatorToken")), children: kids([call(current, "getLeft"), call(current, "getRight")]) };
	if (isKind(current, ts.SyntaxKind.PrefixUnaryExpression))
		return { kind: "unary", label: opOf(call(current, "getOperatorToken")), children: kids([call(current, "getOperand")]) };
	if (isKind(current, ts.SyntaxKind.PostfixUnaryExpression))
		return { kind: "unary-post", label: opOf(call(current, "getOperatorToken")), children: kids([call(current, "getOperand")]) };
	if (isKind(current, ts.SyntaxKind.ConditionalExpression)) {
		const question = call(current, "getQuestionToken");

		return {
			kind: "cond",
			label: "cond",
			column: tokenColumn(question),
			columnEnd: tokenColumn(question),
			children: kids([call(current, "getCondition"), call(current, "getWhenTrue"), call(current, "getWhenFalse")]),
		};
	}
	if (isKind(current, kind("CommaSequenceExpression")))
		return { kind: "seq", label: "seq", children: kids(call<unknown[]>(current, "getOperands") ?? []) };
	if (isKind(current, ts.SyntaxKind.SpreadElement))
		return { kind: "spread", label: "spread", children: kids([call(current, "getExpression")]) };
	if (isKind(current, ts.SyntaxKind.ObjectLiteralExpression))
		return { kind: "object", label: "object", ...literalSpan(current), children: kids(call<unknown[]>(current, "getProperties") ?? []) };
	if (isKind(current, ts.SyntaxKind.PropertyAssignment) || isKind(current, ts.SyntaxKind.ShorthandPropertyAssignment))
		return { kind: "prop", label: nameOf(current), children: kids([initOf(current)]) };
	if (isKind(current, ts.SyntaxKind.ArrayLiteralExpression))
		return { kind: "array", label: "array", ...literalSpan(current), children: kids(call<unknown[]>(current, "getElements") ?? []) };
	if (isKind(current, ts.SyntaxKind.TemplateExpression)) {
		const parts: (Record<string, unknown> | null)[] = [templatePart(call(current, "getHead"))];
		for (const span of call<unknown[]>(current, "getTemplateSpans") ?? []) {
			parts.push(toPlainTree(call(span, "getExpression")));
			parts.push(templatePart(call(span, "getLiteral")));
		}

		return { kind: "template", label: "template", children: parts.filter((part): part is Record<string, unknown> => part !== null) };
	}
	if (isKind(current, ts.SyntaxKind.NoSubstitutionTemplateLiteral))
		return { kind: "template", label: "template", children: [templatePart(current) ?? { kind: "lit", label: "?", children: [] }] };
	if (isKind(current, ts.SyntaxKind.ArrowFunction) || isKind(current, ts.SyntaxKind.FunctionExpression) || (isKind(current, ts.SyntaxKind.MethodDeclaration) && isObjectLiteralMethod(current))) {
		const body = call(current, "getBody");

		return { kind: "func", label: "<fn>", ...funcSpan(current), children: kids([body]) };
	}
	if (isKind(current, ts.SyntaxKind.IfStatement))
		return { kind: "if", label: "if", children: kids([call(current, "getExpression"), call(current, "getThenStatement"), call(current, "getElseStatement")]) };
	if (isKind(current, ts.SyntaxKind.ForStatement))
		return { kind: "for", label: "for", children: kids([call(current, "getInitializer"), call(current, "getCondition"), call(current, "getIncrementor"), call(current, "getStatement")]) };
	if (isKind(current, ts.SyntaxKind.ForOfStatement) || isKind(current, ts.SyntaxKind.ForInStatement))
		return { kind: "for-of", label: "for-of", children: kids([call(current, "getInitializer"), call(current, "getExpression"), call(current, "getStatement")]) };
	if (isKind(current, ts.SyntaxKind.WhileStatement))
		return { kind: "while", label: "while", children: kids([call(current, "getExpression"), call(current, "getStatement")]) };
	if (isKind(current, ts.SyntaxKind.DoStatement))
		return { kind: "do-while", label: "do-while", children: kids([call(current, "getStatement"), call(current, "getExpression")]) };
	if (isKind(current, ts.SyntaxKind.SwitchStatement))
		return {
			kind: "switch",
			label: "switch",
			children: kids([
				call(current, "getExpression"),
				...(call(current, "getCaseBlock") !== null && call(current, "getCaseBlock") !== undefined
					? (call<unknown[]>(call(current, "getCaseBlock"), "getClauses") ?? [])
					: []),
			]),
		};
	if (isKind(current, ts.SyntaxKind.CaseClause) || isKind(current, ts.SyntaxKind.DefaultClause))
		return { kind: "case", label: "case", children: kids(call<unknown[]>(current, "getStatements") ?? []) };
	if (isKind(current, ts.SyntaxKind.ReturnStatement)) {
		const expression = call(current, "getExpression");

		return { kind: "return", label: "return", children: expression !== null && expression !== undefined ? kids([expression]) : [] };
	}
	if (isKind(current, ts.SyntaxKind.ThrowStatement)) return { kind: "throw", label: "throw", children: kids([call(current, "getExpression")]) };
	if (isKind(current, ts.SyntaxKind.TryStatement))
		return { kind: "try", label: "try", children: kids([call(current, "getTryBlock"), call(current, "getCatchClause"), call(current, "getFinallyBlock")]) };
	if (isKind(current, ts.SyntaxKind.CatchClause)) return { kind: "catch", label: "catch", children: kids([call(current, "getBlock")]) };
	if (isKind(current, ts.SyntaxKind.VariableStatement)) {
		const declList = call(current, "getDeclarationList");
		const decls = declList !== null && declList !== undefined ? (call<unknown[]>(declList, "getDeclarations") ?? []) : [];
		const pattern = decls.find((decl) => {
			const name = call(decl, "getNameNode");

			return name !== null && name !== undefined && isKind(name, ts.SyntaxKind.ObjectBindingPattern, ts.SyntaxKind.ArrayBindingPattern);
		});
		if (pattern !== undefined) {
			const name = call(pattern, "getNameNode");
			const span = patternSpan(name);

			return {
				kind: "var-destr",
				label: "var-destr",
				column: span.column,
				columnEnd: span.columnEnd,
				endLine: name !== null && name !== undefined ? call<number>(name, "getEndLineNumber") : undefined,
				children: kids(decls),
			};
		}

		const keyword = declList !== null && declList !== undefined ? (call<unknown[]>(declList, "getChildren") ?? [])[0] ?? null : null;

		return {
			kind: "var",
			label: "var",
			name: decls.map((decl) => nameOf(decl)).join(","),
			keyword: keyword !== null && keyword !== undefined ? call<string>(keyword, "getText") : undefined,
			column: tokenColumn(keyword),
			columnEnd:
				keyword !== null && keyword !== undefined && call<number>(keyword, "getEnd") !== undefined
					? columnAt(call(current, "getSourceFile") as SourceFile, call<number>(keyword, "getEnd") ?? 0) - 1
					: undefined,
			children: kids(decls),
		};
	}
	if (isKind(current, ts.SyntaxKind.VariableDeclaration)) {
		const nameNode = call<unknown>(current, "getNameNode");
		// A declaration with a binding pattern keeps the pattern's names as `ident` nodes (recursing into nested patterns); a rest element gives its name; a property assignment with a rename gives the LOCAL name, not the key. The pattern's names come first, then the initializer.
		const patternNames = nameNode !== null && nameNode !== undefined && (isKind(nameNode, ts.SyntaxKind.ObjectBindingPattern) || isKind(nameNode, ts.SyntaxKind.ArrayBindingPattern)) ? bindingIdents(nameNode) : [];

		return { kind: "var-decl", label: nameOf(current), children: [...patternNames, ...kids([initOf(current)])] };
	}
	if (isKind(current, kind("AssignmentExpression")))
		return { kind: "assign", label: assignTarget(call(current, "getLeft")), children: kids([call(current, "getRight")]) };
	if (isKind(current, ts.SyntaxKind.Block)) return { kind: "block", label: "block", children: kids(call<unknown[]>(current, "getStatements") ?? []) };
	if (isKind(current, ts.SyntaxKind.ExpressionStatement)) return toPlainTree(call(current, "getExpression"));
	if (isKind(current, ts.SyntaxKind.NumericLiteral) || isKind(current, ts.SyntaxKind.StringLiteral))
		return { kind: "lit", label: call<string>(current, "getText") ?? "?", children: [] };
	if (
		isKind(current, ts.SyntaxKind.TrueKeyword) ||
		isKind(current, ts.SyntaxKind.FalseKeyword) ||
		isKind(current, ts.SyntaxKind.NullKeyword) ||
		isKind(current, ts.SyntaxKind.ThisKeyword)
	) {
		return { kind: "lit", label: "lit", children: [] };
	}
	if (isKind(current, kind("Noop"))) return null;

	return { kind: "expr", label: call<string>(current, "getKindName") || "expr", children: [] };
};

const opOf = (token: unknown): string => {
	if (token === null || token === undefined) return "?";
	const text = call<string>(token, "getText");
	if (text !== undefined) return text;
	const kind = call<number>(token, "getKind");

	return typeof kind === "number" ? ts.SyntaxKind[kind] || String(kind) : String(token);
};

const assignTarget = (left: unknown): string => {
	const unwrapped = unwrap(left);
	if (unwrapped === null || unwrapped === undefined) return "?";
	if (isKind(unwrapped, ts.SyntaxKind.Identifier)) return call<string>(unwrapped, "getText") ?? "?";
	if (isKind(unwrapped, ts.SyntaxKind.PropertyAccessExpression)) return call<string>(unwrapped, "getName") ?? "?";
	if (isKind(unwrapped, ts.SyntaxKind.ElementAccessExpression)) return "index";

	return "?";
};

const toPlainTree = (node: unknown): Record<string, unknown> | null => {
	const out = toPlainTreeInner(node);
	if (out === null || out === undefined) return null;
	const plain = unwrap(node);
	if (plain !== null && plain !== undefined && call<number>(plain, "getStartLineNumber") !== undefined) {
		const { line, column } = siteOf(plain as Node);
		out.start = typeof out.line === "number" ? out.line : line;
		const end = call<number>(plain, "getEndLineNumber");
		if (typeof end === "number") out.end = end;
		const spanColumn = typeof out.column === "number" ? out.column : column ?? 1;
		out.column = spanColumn;
		const spanEnd = call<number>(plain, "getEnd");
		out.columnEnd = out.columnEnd ?? (typeof spanEnd === "number" ? spanEndOf(plain, spanColumn) : undefined);
	}
	const kindName = plain !== null && plain !== undefined ? call<string>(plain, "getKindName") : undefined;
	if (kindName !== undefined) out.syntax = kindName;

	return out;
};

// ---------------------------------------------------------------------------
// THE TYPE RECORD — the type checker's answer, as DATA (§5.4).
//
// `typeNodeOf` records a ts-morph `Type` as its NAME plus the NAMES of its
// first-level members — never a recursive tree of the type's own structure:
//   { kind: "primitive", name }   string / number / any / unknown / …
//   { kind: "object", name, members: readonly string[] }   the property names
//   { kind: "array", name }       T[] / Array<T> / tuple
//   { kind: "union", name, members: readonly string[] }     the member names
//   { kind: "generic", name, args: readonly string[] }      Map/Promise/Set/…
//   { kind: "fn", name, params: readonly string[], returns: string }
//   { kind: "named", name }       an opaque interface/class alias
// The shape matchers keep their contract: `compareObjects` walks exactly these
// kinds, and a name where a tree used to be compares by name — a collapsed type
// is still a comparable answer, and the form stays a few kilobytes.

// ts-morph renders a type it had to resolve through a module as
// `import("/abs/path").Name`, and the SYMBOL name of such a type is the bare
// quoted path. The path is environment-specific, so the same code produced
// different type strings in different checkouts: both shapes collapse to `import`.
const sanitizeTypeText = (text: unknown): string =>
	String(text ?? "")
		.replace(/^"[^"]*\/[^"]*"$/, "import")
		.replace(/import\("[^"]*"\)\./g, "")
		.replace(/import\("[^"]*"\)/g, "import");

// §5.4: a form is DATA. A type is recorded as its NAME plus the NAMES of its
// first-level members — never a recursive tree of the type's own structure. A
// zod-shaped anonymous schema used to be expanded into a 46 MB form; the limits
// below (the product's own option keys, reached through the closure
// `rules/index.ts` builds) bound what one form may carry, and a type the limits
// cannot describe collapses to its name with a NOTICE, never grows and never
// throws.
export type TypeLimits = {
	/** How many type arguments / member layers are expanded before the name alone stays. */
	readonly typeDepth: number;
	/** How many first-level member names one object records before the rest is cut. */
	readonly typeNodes: number;
	/** The length a collapsed type text is cut to, in characters. */
	readonly collapsedTextChars: number;
};

// A collapsed type must not carry its whole text: the symbol when there is one,
// otherwise a bounded head of the type's text. A truncation marker keeps `a` and
// `b` that differ only past the cut from silently comparing equal.
const safeTypeText = (type: unknown, maxChars: number): string => {
	try {
		const symbol = symbolNameOf(type);
		if (symbol !== null) return symbol;

		const text = call<string>(type, "getText");
		if (text === undefined) return "?";
		const sanitized = sanitizeTypeText(text);
		if (sanitized.length <= maxChars) return sanitized;

		return `${sanitized.slice(0, maxChars)}…+${sanitized.length - maxChars}`;
	} catch {
		return "?";
	}
};

const typeIdOf = (type: unknown): number | null => {
	try {
		const inner = (type as Record<string, unknown>)?.compilerType;
		const id = inner ? call<number>(inner, "id") : undefined;

		return typeof id === "number" ? id : null;
	} catch {
		return null;
	}
};

const symbolNameOf = (type: unknown): string | null => {
	try {
		const symbol = call<unknown>(type, "getSymbol");
		const name = symbol !== null && symbol !== undefined ? call<string>(symbol, "getName") : undefined;

		return typeof name === "string" && name !== "" ? sanitizeTypeText(name) : null;
	} catch {
		return null;
	}
};

const primitiveNameOf = (type: unknown): string | null => {
	try {
		if (call<boolean>(type, "isAny") === true) return "any";
		if (call<boolean>(type, "isUnknown") === true) return "unknown";
		if (call<boolean>(type, "isNever") === true) return "never";
		if (call<boolean>(type, "isVoid") === true) return "void";
		if (call<boolean>(type, "isUndefined") === true) return "undefined";
		if (call<boolean>(type, "isNull") === true) return "null";
		if (call<boolean>(type, "isString") === true) return "string";
		if (call<boolean>(type, "isNumber") === true) return "number";
		if (call<boolean>(type, "isBoolean") === true) return "boolean";
		if (call<boolean>(type, "isBigInt") === true) return "bigint";
		const flags = call<number>(type, "getFlags");
		if (typeof flags === "number" && (flags & ts.TypeFlags.ESSymbol) !== 0) return "symbol";
	} catch {
		return null;
	}

	return null;
};

// One first-level member name: the name the checker prints for it, cut to the
// product's limit. A member's TYPE is never recorded — only its name — so a
// hundred-property interface costs a hundred words and not a hundred trees.
const memberNameOf = (member: unknown, limits: TypeLimits): string => {
	const name = call<string>(member, "getName");
	if (typeof name === "string" && name !== "") return name.length <= limits.collapsedTextChars ? name : `${name.slice(0, limits.collapsedTextChars)}…`;

	return "?";
};

/**
 * One type as the form records it: the name, and — for the kinds a matcher can
 * tell apart by shape — the NAMES of its first-level members. Nothing below the
 * first level is walked: a nested type is the name the checker gives it, and
 * when even that is too long the collapse cuts it and says so in `notices`.
 */
const typeNodeOf = (type: unknown, limits: TypeLimits, notices: string[]): Record<string, unknown> => {
	if (type === null || type === undefined) return { kind: "named", name: "?" };

	try {
		const name = symbolNameOf(type);
		// An object records its property NAMES (the shape a reader sees); a union and
		// a generic record their member / argument names. Everything else is the name
		// alone — a primitive, a literal, an interface, a class, an enum.
		if (call<boolean>(type, "isObject") === true)
			return { kind: "object", name: name ?? safeTypeText(type, limits.collapsedTextChars), members: propertyNamesOf(type, limits, notices) };
		if (call<boolean>(type, "isUnion") === true) {
			const members = (call<unknown[]>(type, "getUnionTypes") ?? []).map((child) => safeTypeText(child, limits.collapsedTextChars));
			const unique = [...new Set(members)];
			if (members.length > unique.length || (name === null && members.length > limits.typeNodes)) {
				notices.push(`union ${safeTypeText(type, limits.collapsedTextChars)}: ${members.length} members recorded as ${unique.length} names`);
			}

			return { kind: "union", name: name ?? safeTypeText(type, limits.collapsedTextChars), members: unique.slice(0, limits.typeNodes) };
		}
		if (call<boolean>(type, "isArray") === true || call<boolean>(type, "isTuple") === true)
			return { kind: "array", name: name ?? safeTypeText(type, limits.collapsedTextChars) };

		const signatures = call<unknown[]>(type, "getCallSignatures") ?? [];
		if (signatures.length > 0) {
			const sig = signatures[0];
			const params = (call<unknown[]>(sig, "getParameters") ?? []).map((param) =>
				param === null || param === undefined ? "?" : memberNameOf(param, limits),
			);
			let returnName = "?";
			try {
				const returns = call(sig, "getReturnType");
				returnName = returns === null || returns === undefined ? "?" : safeTypeText(returns, limits.collapsedTextChars);
			} catch {
				returnName = "?";
			}

			return { kind: "fn", name: name ?? safeTypeText(type, limits.collapsedTextChars), params, returns: returnName };
		}

		const args = call<unknown[]>(type, "getTypeArguments") ?? [];
		if (args.length > 0 && name !== null)
			return { kind: "generic", name, args: args.map((child) => safeTypeText(child, limits.collapsedTextChars)) };

		const primitive = primitiveNameOf(type);
		if (primitive) return { kind: "primitive", name: primitive };

		return { kind: "named", name: name ?? safeTypeText(type, limits.collapsedTextChars) };
	} catch {
		return { kind: "named", name: safeTypeText(type, limits.collapsedTextChars) };
	}
};

/** The property names of an object type, cut to the product's limit with a notice when cut. */
const propertyNamesOf = (type: unknown, limits: TypeLimits, notices: string[]): readonly string[] => {
	const props = call<unknown[]>(type, "getProperties") ?? [];
	if (props.length <= limits.typeNodes) return props.map((prop) => memberNameOf(prop, limits));
	notices.push(`object type: ${props.length} members exceed the typeNodes limit; first ${limits.typeNodes} recorded`);

	return props.slice(0, limits.typeNodes).map((prop) => memberNameOf(prop, limits));
};

// The type checker is asked only when it can answer.
const safeTypeOf = (node: unknown): unknown => {
	try {
		return node && call<unknown>(node, "getType") !== undefined ? call(node, "getType") : null;
	} catch {
		return null;
	}
};

const safeCallSignatures = (type: unknown): unknown[] => {
	try {
		return type && call<unknown[]>(type, "getCallSignatures") !== undefined ? (call<unknown[]>(type, "getCallSignatures") ?? []) : [];
	} catch {
		return [];
	}
};

const safeReturnTypeOf = (signature: unknown): unknown => {
	try {
		return signature && call<unknown>(signature, "getReturnType") !== undefined ? call(signature, "getReturnType") : null;
	} catch {
		return null;
	}
};

/** The display text of a node's type, "" when the checker cannot answer. */
const typeTextOf = (node: unknown, limits: TypeLimits): string => {
	const type = safeTypeOf(node);
	if (type === null || type === undefined) return "";

	return safeTypeText(type, limits.collapsedTextChars);
};

/** The structured type record of a node, null when the checker cannot answer. */
const typeNodeFor = (node: unknown, limits: TypeLimits, notices: string[]): Record<string, unknown> | null => {
	const type = safeTypeOf(node);

	return type !== null && type !== undefined ? typeNodeOf(type, limits, notices) : null;
};

const paramInfo = (p: unknown, limits: TypeLimits, notices: string[]): ParamDescriptor => ({
	name: call<string>(p, "getName") || "?",
	type: typeTextOf(p, limits),
	typeNode: typeNodeFor(p, limits, notices),
	hasDefault: call(p, "getInitializer") !== null && call(p, "getInitializer") !== undefined,
	isRest: call(p, "getDotDotDotToken") !== null && call(p, "getDotDotDotToken") !== undefined,
	isOptional: call<boolean>(p, "isOptional") === true,
	...siteOf(p as Node),
});

// The reader's words for a syntax kind, derived from the kind itself.
const humanizeKind = (syntaxKind: number): string =>
	String(ts.SyntaxKind[syntaxKind] ?? syntaxKind)
		.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
		.toLowerCase()
		.replace(/^\s+|\s+$/g, "");
const pluralOf = (syntaxKind: number): string => {
	const text = humanizeKind(syntaxKind);

	return text.endsWith("s") ? text : `${text}s`;
};

const bindingSites = (nameNode: unknown, kind: string, syntaxKind: number): readonly SiteDescriptor[] => {
	if (nameNode === null || nameNode === undefined || call<unknown[]>(nameNode, "getElements") === null) return [];

	const descendants = call<unknown[]>(nameNode, "getDescendantsOfKind", ts.SyntaxKind.BindingElement) ?? [];

	return descendants.map((element) => ({
		name: call<string>(element, "getName") ?? "?",
		kind,
		label: pluralOf(syntaxKind),
		...siteOf(element as Node),
	}));
};

// One declaration site: a plain name at its own position, or every key a
// destructuring pattern binds.
const siteFor = (nameNode: unknown, kind: string, syntaxKind: number): readonly SiteDescriptor[] => {
	if (nameNode === null || nameNode === undefined) return [];
	const text = call<string>(nameNode, "getText");
	if (text !== undefined && /^[A-Za-z_$][\w$]*$/.test(text))
		return [{ name: text, kind, label: pluralOf(syntaxKind), ...siteOf(nameNode as Node) }];

	return bindingSites(nameNode, kind, syntaxKind);
};

// The declaration head's own span (`async function`/`get`/`=>`), never a name.
const headOf = (node: unknown, nameNode: unknown): { line?: number; column?: number; columnEnd?: number } | null => {
	if (node === null || node === undefined) return null;
	const file = call<SourceFile>(node, "getSourceFile");
	const childList = call<unknown[]>(node, "getChildren") ?? [];
	const tokens = childList.flatMap((child) => (call<number>(child, "getKind") === ts.SyntaxKind.SyntaxList ? (call<unknown[]>(child, "getChildren") ?? []) : [child]));
	const find = (kind: number): unknown => tokens.find((child) => call<number>(child, "getKind") === kind);
	const spanOf = (from: unknown, to: unknown): { line?: number; column?: number; columnEnd?: number } => ({
		line: call<number>(from, "getStartLineNumber"),
		column: columnAt(file, call<number>(from, "getStart") ?? 0),
		columnEnd: columnAt(file, call<number>(to, "getEnd") ?? 0) - 1,
	});

	const keyword = find(ts.SyntaxKind.FunctionKeyword);
	if (keyword !== undefined) {
		const asyncKeyword = find(ts.SyntaxKind.AsyncKeyword);

		return asyncKeyword !== undefined && call<number>(asyncKeyword, "getStartLineNumber") === call<number>(keyword, "getStartLineNumber")
			? spanOf(asyncKeyword, keyword)
			: spanOf(keyword, keyword);
	}
	const accessor = find(ts.SyntaxKind.GetKeyword) ?? find(ts.SyntaxKind.SetKeyword);
	if (accessor !== undefined) return spanOf(accessor, accessor);
	const arrow = find(ts.SyntaxKind.EqualsGreaterThanToken);
	if (arrow !== undefined) {
		const open = find(ts.SyntaxKind.OpenParenToken);
		const asyncKeyword = find(ts.SyntaxKind.AsyncKeyword);
		const from = asyncKeyword !== undefined && call<number>(asyncKeyword, "getStartLineNumber") === call<number>(arrow, "getStartLineNumber") ? asyncKeyword : open;

		return from !== undefined && call<number>(from, "getStartLineNumber") === call<number>(arrow, "getStartLineNumber") ? spanOf(from, arrow) : spanOf(arrow, arrow);
	}

	return nameNode !== null && nameNode !== undefined ? { ...siteOf(nameNode as Node), columnEnd: columnAt(file, call<number>(nameNode, "getEnd") ?? 0) - 1 } : null;
};

// EVERY name the declaration introduces, wherever it is written.
const declaredSitesOf = (node: unknown): readonly SiteDescriptor[] => {
	const sites: SiteDescriptor[] = [];
	const nameNodeOf = (owner: unknown): unknown => (owner !== null && owner !== undefined ? call(owner, "getNameNode") : null);

	sites.push(
		...siteFor(nameNodeOf(node), "function", ts.SyntaxKind.FunctionDeclaration).map((site) => ({
			...site,
			head: headOf(node, nameNodeOf(node)),
		})),
	);
	const ownParams = call<unknown[]>(node, "getParameters") ?? [];
	const ownParamNames = new Set(ownParams.map((param) => nameNodeOf(param)));
	for (const param of ownParams) sites.push(...siteFor(nameNodeOf(param), "param", ts.SyntaxKind.Parameter));
	for (const param of call<unknown[]>(node, "getDescendantsOfKind", ts.SyntaxKind.Parameter) ?? []) {
		const nameNode = nameNodeOf(param);
		if (nameNode === null || ownParamNames.has(nameNode)) continue;
		sites.push(
			...siteFor(nameNode, "callback-param", ts.SyntaxKind.Parameter).map((site) => ({
				...site,
				label: "callback parameters",
			})),
		);
	}
	for (const decl of call<unknown[]>(node, "getDescendantsOfKind", ts.SyntaxKind.VariableDeclaration) ?? [])
		sites.push(...siteFor(nameNodeOf(decl), "var-decl", ts.SyntaxKind.VariableDeclaration));
	for (const prop of call<unknown[]>(node, "getDescendantsOfKind", ts.SyntaxKind.PropertyAssignment) ?? [])
		sites.push(...siteFor(nameNodeOf(prop), "prop", ts.SyntaxKind.PropertyAssignment));
	for (const sig of call<unknown[]>(node, "getDescendantsOfKind", ts.SyntaxKind.PropertySignature) ?? [])
		sites.push(...siteFor(nameNodeOf(sig), "type-prop", ts.SyntaxKind.PropertySignature));
	for (const assign of kind("AssignmentExpression") === undefined ? [] : call<unknown[]>(node, "getDescendantsOfKind", kind("AssignmentExpression") as number) ?? []) {
		const left = call(assign, "getLeft");
		const target =
			left !== null && left !== undefined && isKind(left, ts.SyntaxKind.PropertyAccessExpression) && call(left, "getNameNode") !== null ? call(left, "getNameNode") : left;
		sites.push(...siteFor(target, "assign", kind("AssignmentExpression") as number));
	}

	return sites;
};

// ---------------------------------------------------------------------------
// THE RETURN — what the function hands back.

const calleeShapeOf = (expr: unknown): string => {
	if (expr === null || expr === undefined) return "?";
	if (isKind(expr, ts.SyntaxKind.PropertyAccessExpression))
		return `${calleeShapeOf(call(expr, "getExpression"))}.${call<string>(expr, "getName") ?? "?"}`;
	if (isKind(expr, ts.SyntaxKind.Identifier)) return "v";

	return "?";
};

const shapeOfExpr = (expr: unknown): { role: string; shape: string; type?: string; typeNode?: unknown } => {
	if (expr === null || expr === undefined) return { role: "undefined", shape: "undefined" };
	if (isKind(expr, ts.SyntaxKind.Identifier))
		return call<string>(expr, "getText") === "undefined" ? { role: "undefined", shape: "undefined" } : { role: "ident", shape: "v" };
	if (isKind(expr, ts.SyntaxKind.ObjectLiteralExpression)) {
		const parts = (call<unknown[]>(expr, "getProperties") ?? []).map((prop) => {
			const name = call<string>(prop, "getName") ?? "?";
			if (isKind(prop, ts.SyntaxKind.MethodDeclaration)) return `${name}:fn`;
			if (isKind(prop, ts.SyntaxKind.PropertyAssignment)) return `${name}:${shapeOfExpr(call(prop, "getInitializer")).shape}`;
			if (isKind(prop, ts.SyntaxKind.ShorthandPropertyAssignment)) return `${name}:v`;
			if (isKind(prop, kind("SpreadAssignment"))) return `...:${shapeOfExpr(call(prop, "getExpression")).shape}`;

			return `${name}:?`;
		});

		return { role: "object", shape: `{${[...parts].sort().join(",")}}` };
	}
	if (isKind(expr, ts.SyntaxKind.ArrayLiteralExpression))
		return {
			role: "array",
			shape: `[${(call<unknown[]>(expr, "getElements") ?? [])
				.map((item) => shapeOfExpr(item).shape)
				.join(",")}]`,
		};
	if (isKind(expr, ts.SyntaxKind.StringLiteral) || isKind(expr, ts.SyntaxKind.NoSubstitutionTemplateLiteral))
		return { role: "string", shape: `str:${call<string>(expr, "getText") ?? ""}` };
	if (isKind(expr, ts.SyntaxKind.NumericLiteral)) return { role: "number", shape: `num:${call<string>(expr, "getText") ?? ""}` };
	if (isKind(expr, ts.SyntaxKind.PrefixUnaryExpression) && isKind(call(expr, "getOperand"), ts.SyntaxKind.NumericLiteral))
		return { role: "number", shape: `num:${(call<string>(expr, "getText") ?? "").replace(/\s+/g, "")}` };
	if (isKind(expr, ts.SyntaxKind.TrueKeyword) || isKind(expr, ts.SyntaxKind.FalseKeyword))
		return { role: "boolean", shape: call<string>(expr, "getText") ?? "" };
	if (isKind(expr, ts.SyntaxKind.ArrowFunction) || isKind(expr, ts.SyntaxKind.FunctionExpression))
		return { role: "fn", shape: "fn" };
	if (isKind(expr, ts.SyntaxKind.CallExpression))
		return {
			role: "call",
			shape: `call:${calleeShapeOf(call(expr, "getExpression"))}(${(call<unknown[]>(expr, "getArguments") ?? [])
				.map((arg) => shapeOfExpr(arg).shape)
				.join(",")})`,
		};
	if (isKind(expr, ts.SyntaxKind.NewExpression)) return { role: "call", shape: `new:${calleeShapeOf(call(expr, "getExpression"))}` };
	if (isKind(expr, ts.SyntaxKind.PropertyAccessExpression)) return { role: "expr", shape: calleeShapeOf(expr) };

	return { role: "expr", shape: (call<string>(expr, "getText") ?? "").replace(/\s+/g, " ") };
};

// The type the checker gives a returned expression.
const returnTypeOf = (expr: unknown, limits: TypeLimits): string => {
	if (expr === null || expr === undefined) return "";
	try {
		const type = call(expr, "getType");
		if (type === null || type === undefined) return "";

		return safeTypeText(type, limits.collapsedTextChars);
	} catch {
		return "";
	}
};

// One entry for a returned expression: its coarse shape, its type record, its display coordinates.
const expressionEntry = (expression: unknown, line: number | undefined, limits: TypeLimits, notices: string[]): Record<string, unknown> => {
	const shape = shapeOfExpr(expression);
	const display =
		expression !== null && expression !== undefined
			? (() => {
					const sourceFile = call<SourceFile>(expression, "getSourceFile");

					return {
						text: (() => {
							const raw = call<string>(expression, "getText") ?? "";
							if (raw.length <= limits.collapsedTextChars) return raw;

							return `${raw.slice(0, limits.collapsedTextChars)}…+${raw.length - limits.collapsedTextChars}`;
						})(),
						expressionLine: call<number>(expression, "getStartLineNumber"),
						column: columnAt(sourceFile, call<number>(expression, "getStart") ?? 0),
						endLine: call<number>(expression, "getEndLineNumber"),
						columnEnd: columnAt(sourceFile, call<number>(expression, "getEnd") ?? 0),
					};
				})()
			: {};

	const typeNode = expression !== null && expression !== undefined ? typeNodeFor(expression, limits, notices) : null;

	return { ...shape, type: returnTypeOf(expression, limits), typeNode, line, ...display };
};

const returnsOf = (fn: unknown, limits: TypeLimits, notices: string[]): readonly unknown[] => {
	const body = call(fn, "getBody");
	if (body === null || body === undefined) return [];

	// An EXPRESSION-BODIED arrow returns its body: there is no `return` keyword to collect.
	if (!isKind(body, ts.SyntaxKind.Block))
		return [expressionEntry(body, call<number>(body, "getStartLineNumber"), limits, notices)];

	return (call<unknown[]>(body, "getDescendantsOfKind", ts.SyntaxKind.ReturnStatement) ?? []).map((ret) =>
		expressionEntry(call(ret, "getExpression"), call<number>(ret, "getStartLineNumber"), limits, notices),
	);
};

// ---------------------------------------------------------------------------
// Descriptor builder

const buildDescriptor = (node: unknown, sourceFile: unknown, limits: TypeLimits, notices: string[]): FunctionDescriptor => {
	const name = functionName(node, sourceFile);
	const params: ParamDescriptor[] = (call<unknown[]>(node, "getParameters") ?? []).map((p) => paramInfo(p as Node, limits, notices));
	const typeParams = (call<unknown[]>(node, "getTypeParameters") ?? []).map((tp) => call<string>(tp, "getName") ?? "");

	const callSig = safeCallSignatures(safeTypeOf(node));
	const signatureType = callSig.length > 0 ? safeReturnTypeOf(callSig[0]) : null;
	// A return type is a DISPLAY string, not a key the signature compares on
	// (the record beside it carries the shape). A zod-shaped anonymous schema
	// inferred to 23 MB of text is stored verbatim in the form today; bound it
	// with the same collapse the record uses — a truncation marker keeps two
	// returns that differ only past the cut from silently comparing equal.
	const returnType = signatureType !== null && signatureType !== undefined ? safeTypeText(signatureType, limits.collapsedTextChars) : "";
	const returnTypeNode = signatureType !== null && signatureType !== undefined ? typeNodeOf(signatureType, limits, notices) : null;
	const modifierList = call<unknown[]>(node, "getModifiers") ?? [];
	const isAsync = modifierList.some((m) => isKind(m, ts.SyntaxKind.AsyncKeyword));
	const isGenerator = call(node, "getAsteriskToken") !== null && call(node, "getAsteriskToken") !== undefined;

	const bodyTree = call(node, "getBody") !== null && call(node, "getBody") !== undefined ? toPlainTree(call(node, "getBody")) : null;

	const { line, column } = siteOf(node as Node);
	const endLine = call<number>(node, "getEndLineNumber") ?? line;

	const declared = declaredSitesOf(node);

	return {
		name,
		line,
		endLine,
		column,
		params,
		declaredSites: declared,
		nameSite: nameNodeFor(node) !== null && nameNodeFor(node) !== undefined ? { name, ...siteOf(nameNodeFor(node) as Node) } : null,
		returnType,
		returnTypeNode,
		typeParams,
		returnValues: returnsOf(node, limits, notices),
		flags: {
			async: isAsync === true,
			generator: isGenerator === true,
		},
		bodyTree,
		rawText: call(node, "getBody") !== null && call(node, "getBody") !== undefined ? (call<string>(call(node, "getBody"), "getText") ?? "") : "",
	};
};

// Collects EVERY function in the file — exported, non-exported, nested,
// anonymous callbacks. Unnamed functions get synthetic names. `sourceFile` is
// the file the controller added to its batch. `notices` receives the sentence of
// every collapse this file needed.
const parseFunctions = (sourceFile: SourceFile, limits: TypeLimits, notices: string[]): readonly FunctionDescriptor[] => {
	const out: FunctionDescriptor[] = [];
	for (const node of collectFunctionNodes(sourceFile)) {
		if (isComponent(node, sourceFile)) continue;
		out.push(buildDescriptor(node, sourceFile, limits, notices));
	}

	return out;
};

/**
 * §3.2 channel B: a function longer than `partLines` lines yields its sub-blocks
 * as child entities — the statement-level constructs of `partKinds` whose line
 * span sits inside `partMinLines`…`partMaxLines`. The walk takes the OUTERMOST
 * matching construct and never descends into one: a 100-line `if` is ONE sub-
 * block, its inner `return`s are not sub-blocks of their own; a construct that
 * was not taken, or is outside the span, is descended through. The construct's
 * plain node becomes the sub-block's `bodyTree` itself, so `buildCandidate`
 * builds its form out of the same features as any owner's.
 */
const subBlocksOf = (descriptor: FunctionDescriptor, limits: CandidateLimits): readonly FunctionDescriptor[] => {
	if (descriptor.endLine - descriptor.line + 1 <= limits.partLines) return [];

	const taken: { readonly node: Record<string, unknown>; readonly start: number; readonly end: number }[] = [];
	const walk = (node: unknown): void => {
		const current = node as Record<string, unknown> | null | undefined;
		if (current === null || current === undefined) return;
		const start = typeof current.start === "number" ? current.start : null;
		const end = typeof current.end === "number" ? current.end : start;
		if (start !== null && end !== null && typeof current.kind === "string" && limits.partKinds.includes(current.kind)) {
			const length = end - start + 1;
			if (length >= limits.partMinLines && length <= limits.partMaxLines) {
				taken.push({ node: current, start, end });
				return;
			}
		}
		const children = current.children;
		if (Array.isArray(children)) for (const child of children) walk(child);
	};
	walk(descriptor.bodyTree);

	return taken.map(({ node, start, end }): FunctionDescriptor => ({
		name: `${descriptor.name}#${start}`,
		line: start,
		endLine: end,
		column: descriptor.column,
		params: [],
		declaredSites: [],
		nameSite: null,
		returnType: "void",
		returnTypeNode: null,
		typeParams: [],
		returnValues: [],
		flags: { async: false, generator: false },
		bodyTree: node,
		rawText: "",
		partial: true,
	}));
};

/**
 * THE PURE §5.4 PASS (§1.3 field 2). One file becomes its comparable functions:
 * every function the file declares, each normalized into a `Candidate`, and each
 * carried as one `NormalizedEntityOutput` — the `EntityMeta` row (the file's
 * functions, in first-appearance order) and the form the product's workflow
 * reads back. The checker is the batch's own, so an imported type answers through
 * the program the file belongs to.
 *
 * `entity_id` is the row's position in the file, owners before their own sub-blocks.
 * `parent_entity_id` is the owner's `entity_id` on a sub-block, null on every other row.
 */
const parseCandidates = (sourceFile: SourceFile, limits: TypeLimits & CandidateLimits) => {
	const notices: string[] = [];
	const descriptors = parseFunctions(sourceFile, limits, notices);

	return descriptors.flatMap((descriptor) => [buildCandidate(descriptor, limits), ...subBlocksOf(descriptor, limits).map((sub) => buildCandidate(sub, limits))]);
};

const normalizeWith =
	(limits: TypeLimits & CandidateLimits) =>
	(sourceFile: SourceFile, _checker: TypeChecker): NormalizedEntityOutput[] => {
		const candidates = parseCandidates(sourceFile, limits);
		const rows: NormalizedEntityOutput[] = [];
		// §3.2 channel B: a sub-block's row is written right after the owner whose
		// form precedes it, so the owner is the most recent non-partial row.
		let owner: number | null = null;
		for (const [position, candidate] of candidates.entries()) {
			const isSubBlock = candidate.partial === true;
			rows.push({
				entity: {
					entity_id: position,
					file_id: 0,
					parent_entity_id: isSubBlock ? owner : null,
					rule_mask: 0,
					kind: 0,
					name: candidate.name,
					line_start: candidate.line,
					line_end: candidate.endLine,
					member_count: candidate.nodes,
					symbol_uid: null,
				},
				form: candidate,
			});
			if (!isSubBlock) owner = position;
		}

		return rows;
	};

/** The two-parameter §5.4 pass the rule's descriptor carries: the same pure pass, built from the product's own limits. */
type NormalizePass = (sourceFile: SourceFile, checker: TypeChecker) => NormalizedEntityOutput[];

export { parseFunctions, functionName, normalizeWith, NORMALIZER_ID, NORMALIZER_VERSION };
export type { NormalizePass };
