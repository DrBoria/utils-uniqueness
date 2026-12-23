"use strict";

// packages/utils-uniqueness/report/pairs.ts — the pair payload of the UU
// report: the semantic links, the per-category analysis and the correspondence
// lanes built from the matcher observations and the two record forms.
//
// Every place comes from its observation (`a` / `b`); this module never
// searches the source text or aligns elements itself. One observation is one
// lane on its tab and one link in the tables.
//
// The AST tab carries the TREE, not the leaves: two source parses (the
// `typescript` module the product already loads, one per side) give one nested
// tree per side, and `analysis.ast.lanes` are the AST observations with their
// places.

import * as nodeModule from "node:module";
import type * as TypeScript from "typescript";
import { entriesOf } from "@md-code/utils/collection/counter";
import type { ReadonlyCounter } from "@md-code/utils/collection/counter";
import { splitWords } from "@md-code/utils/text";
import type { Observation, Place } from "@md-code/utils/evidence/scoring";
import type { CategoryScore } from "@md-code/utils/evidence/scoring";
import type { UuRecordForm } from "@md-code/utils-uniqueness/normalize/tap";
import type { ReportPair } from "@md-code/sections/report";
import { linkToneOf } from "@md-code/sections/report/tone";
import type { LinkTone } from "@md-code/sections/report/tone";
import { UU_CATEGORIES } from "@md-code/utils-uniqueness/config/schema";
import { laneCaption } from "@md-code/sections/report/words";

type PairLinks = NonNullable<ReportPair["links"]>;
type PairLink = PairLinks[string][number];
type LinkEnd = NonNullable<PairLink["left"]>;
type Connection = NonNullable<ReportPair["connections"]>[number];

/** The name evidence the signature legend and the marks read. */
export interface UuPairNames {
	readonly score?: number;
	readonly common?: readonly string[];
	readonly matched?: readonly string[];
	readonly words?: { readonly common?: readonly string[] };
}

/** One side of a pair as the report reads it: the first line and the lines themselves. */
export interface SideSpan {
	readonly startLine: number;
	readonly lines: readonly string[];
}

/** One AST observation lane, as the sections payload carries it. */
export interface UuAstLane {
	readonly id: string;
	readonly rule: string;
	readonly state: "match" | "mismatch";
	readonly a?: { readonly line: number; readonly column?: number; readonly columnEnd?: number; readonly lineEnd?: number };
	readonly b?: { readonly line: number; readonly column?: number; readonly columnEnd?: number; readonly lineEnd?: number };
	readonly x?: number;
	readonly leftName?: string;
	readonly rightName?: string;
}

/** One analysis row of one category. */
export interface UuAnalysisRow {
	readonly name: string;
	readonly key?: string;
	readonly left: UuAnalysisSide | null;
	readonly right: UuAnalysisSide | null;
	readonly shared: boolean;
	readonly same: boolean;
	readonly [key: string]: unknown;
}

/** One side of an analysis row: the construct name, where it sits and its details. */
export interface UuAnalysisSide {
	readonly name: string;
	readonly line?: number | null;
	readonly [key: string]: unknown;
}

/** The category analysis shape the UU document carries. */
export interface UuCategoryAnalysis {
	readonly rows: readonly UuAnalysisRow[];
	readonly sharedCount: number;
	readonly agreedCount: number;
	readonly leftCount: number;
	readonly rightCount: number;
	readonly score: number;
	readonly hasEvidence: boolean;
	readonly evidence: Readonly<Record<string, unknown>>;
	readonly [key: string]: unknown;
}

/** The signature analysis carries the name evidence the legend and the marks read. */
export interface UuSignatureAnalysis extends UuCategoryAnalysis {
	readonly names: UuPairNames;
	readonly name: { readonly score: number; readonly common: readonly string[] };
}

/** The AST analysis: category rows plus the tree of each side and its lanes. */
export interface UuAstAnalysis extends UuCategoryAnalysis {
	readonly left: UuAstNodeTuple | null;
	readonly right: UuAstNodeTuple | null;
	readonly lanes: readonly UuAstLane[];
}

/** The whole analysis document of one UU pair. */
export interface UuAnalysisDocument {
	readonly signature: UuSignatureAnalysis;
	readonly structure: UuCategoryAnalysis;
	readonly ast: UuAstAnalysis;
	readonly controlFlow: UuCategoryAnalysis;
	readonly [key: string]: unknown;
}

/** What the UU pair builder needs from one pair. */
export interface UuPairDetailsInput {
	readonly left: SideSpan;
	readonly right: SideSpan;
	readonly leftForm: UuRecordForm | null;
	readonly rightForm: UuRecordForm | null;
	readonly observations: readonly Observation[];
	readonly categories: readonly CategoryScore[];
}

/** What the pair builder answers for one pair. */
export interface UuPairDetails {
	readonly links: PairLinks;
	readonly analysis: UuAnalysisDocument;
	readonly members: Readonly<Record<string, readonly string[]>>;
	readonly connections: readonly Connection[];
	readonly structureConnections: readonly Connection[];
	readonly controlFlowConnections: readonly Connection[];
}

/** The word a ribbon carries for one structure kind — one or two words, the
 * kind's own name: `VAR` → `var`, `BRANCH{switch}` → `switch`, and a
 * closeness rule (`BRANCH{if}~BRANCH{switch}`) the kind paired left first. */
const STRUCTURE_WORD: Readonly<Record<string, string>> = Object.freeze({
	VAR: "var",
	CALL: "call",
	RETURN: "return",
	"BRANCH{if}": "if",
	"BRANCH{switch}": "switch",
	"LOOP{while}": "while",
	"LOOP{for}": "for",
	"LOOP{do-while}": "do",
	"LOOP{for-of}": "for-of",
});

const structureWord = (rule: string): string => {
	const left = rule.includes("~") ? (rule.split("~")[0] ?? rule) : rule;

	return STRUCTURE_WORD[left] ?? left.toLowerCase();
};

/** The visible name of one compared element: structure kinds print their short word. */
const displayNameOf = (observation: Observation, name: string): string =>
	observation.category === "structure" ? structureWord(name) : name;

/** The names an observation compared, read from `correlationKey` (§5.0): a `~`
 *  pair splits; one name fills both sides when both places exist, the one side
 *  that carries the element otherwise. Empty when the observation names nothing. */
export const observationNamesOf = (
	observation: Observation,
): { readonly leftName: string; readonly rightName: string; readonly x?: number } => {
	const key = observation.correlationKey ?? "";
	if (key === "") return { leftName: "", rightName: "" };
	const x = observation.x === undefined ? {} : { x: observation.x };
	const cut = key.indexOf("~");
	if (cut >= 0) {
		return {
			leftName: displayNameOf(observation, key.slice(0, cut)),
			rightName: displayNameOf(observation, key.slice(cut + 1)),
			...x,
		};
	}
	const hasA = observation.a !== undefined;
	const hasB = observation.b !== undefined;
	const name = displayNameOf(observation, key);

	return {
		leftName: hasA || !hasB ? name : "",
		rightName: hasB || !hasA ? name : "",
		...x,
	};
};

/** The word a ribbon carries for one AST rule — one or two words. */
const AST_WORD: Readonly<Record<string, string>> = Object.freeze({
	callTargetName: "call",
	operator: "operator",
	literalValue: "literal",
	identifierShape: "identifier",
});

const astWord = (rule: string): string => AST_WORD[rule] ?? rule;

/** One end from an observation place: report lines are 1-based, columns 0-based.
 *  The span is the one the index stored — its `column`/`columnEnd` are the written
 *  word, never a word looked up in the line. A span that crosses lines paints from
 *  its column to the end of the first line (`to` = the line's whole width). */
const placeEndOf = (name: string, key: string, place: Place | undefined): LinkEnd | null => {
	if (place === undefined) return null;
	const multiLine = place.lineEnd !== undefined && place.lineEnd !== place.line;
	return {
		name,
		key,
		line: place.line + 1,
		...(place.column === undefined ? {} : { from: place.column }),
		...(place.columnEnd === undefined
			? {}
			: { to: multiLine ? Number.MAX_SAFE_INTEGER : place.columnEnd }),
	};
};

/** One range mark from a link end, on the given column. */
const markOf = (end: LinkEnd | null, column: string): { column: string; line: string; from: number; to: number } | null => {
	if (end === null || end.line === undefined) return null;
	const from = end.from ?? 0;
	const to = end.to ?? from + end.name.length;

	return { column, line: String(end.line), from, to };
};

/** The two names a comparison printed, as the lane payload carries them. */
interface ObservationNames {
	readonly leftName: string;
	readonly rightName: string;
	readonly x?: number;
}

/** One lane for one observation: its ends (the observation's places) and marks. */
const connectionOf = (
	id: string,
	label: string,
	tone: string,
	left: LinkEnd | null,
	right: LinkEnd | null,
	names: ObservationNames,
): Connection => {
	const ends: { column: string; items: string[] }[] = [];
	const marks: { column: string; line: string; from: number; to: number }[] = [];
	if (left !== null && left.line !== undefined) {
		ends.push({ column: "0", items: [String(left.line)] });
		const mark = markOf(left, "0");
		if (mark !== null) marks.push(mark);
	}
	if (right !== null && right.line !== undefined) {
		ends.push({ column: "1", items: [String(right.line)] });
		const mark = markOf(right, "1");
		if (mark !== null) marks.push(mark);
	}

	return {
		connectionId: id,
		label,
		tone,
		leftName: names.leftName,
		rightName: names.rightName,
		...(names.x === undefined ? {} : { x: names.x }),
		ends,
		marks,
	};
};

const linkOf = (
	connectionId: string,
	label: string,
	tone: LinkTone,
	left: LinkEnd | null,
	right: LinkEnd | null,
	names: ObservationNames,
): PairLink => ({
	connectionId,
	label,
	tone,
	leftColumn: "0",
	rightColumn: "1",
	left,
	right,
	leftName: names.leftName,
	rightName: names.rightName,
	...(names.x === undefined ? {} : { x: names.x }),
});

/** The unique words of a list, in their order of first appearance. */
const unique = (values: readonly string[]): string[] => [...new Set(values)];

const isScored = (observation: Observation): boolean =>
	observation.state !== "unavailable" && observation.state !== "notApplicable";

/** The key part after `prefix:`. */
const keyName = (observation: Observation, prefix: string): string | null => {
	const key = observation.correlationKey;
	if (key === undefined || !key.startsWith(`${prefix}:`)) return null;

	return key.slice(prefix.length + 1);
};

/** The word a lane caption carries for a control-flow rule. */
const CONTROL_WORD: Readonly<Record<string, string>> = Object.freeze({
	stepKind: "step",
	varKeyword: "var",
});

/** The word a lane caption carries for a signature rule. */
const SIGNATURE_WORD: Readonly<Record<string, string>> = Object.freeze({
	declaredName: "name",
	paramType: "param type",
	returnType: "return type",
	returnValue: "return value",
	paramName: "param name",
	variableName: "var name",
	nestedFunctionName: "function name",
	destructuringName: "binding name",
});

/** The word one signature rule's caption carries. */
const signatureWord = (rule: string): string => SIGNATURE_WORD[rule] ?? rule;

/** The next `<group>:<word>:<n>` lane id for one tab and word. */
const nextLaneId = (tab: string, word: string, counts: Map<string, number>): string => {
	const slug = word.replace(/\s+/g, "-");
	const key = `${tab}:${slug}`;
	const count = (counts.get(key) ?? 0) + 1;
	counts.set(key, count);

	return `${tab}:${slug}:${String(count)}`;
};

/** The counter keys of one AST view, in a stable order. */
const counterKeysOf = (counter: ReadonlyCounter): readonly string[] => entriesOf(counter).map(([key]) => key);

/** One node of a side's tree, as the board reads it: the positional tuple the
 *  payload carries. Index 0 and index 6 are the PARSER'S KIND NAME —
 *  `IfStatement`, `ReturnStatement`, `ConditionalExpression`, `VariableStatement`,
 *  `Block`, `PropertyAccessExpression`, `StringLiteral`, `Identifier`… — exactly as
 *  `ts.SyntaxKind[node.kind]` spells it; index 1 keeps the SHORT word
 *  (`if`, `return`, `cond`, `var`, `member`…) the block forms and the pairing use.
 *  A consumer that reads one index of this tuple reads the same shape the reference
 *  carries: `[kind, word, block, kids, start, end, syntax, column, columnEnd, matched]`. */
type UuAstNodeTuple = readonly [
	string,
	unknown,
	number | null,
	readonly UuAstNodeTuple[] | null,
	number,
	number,
	string | null,
	number | null,
	number | null,
	0 | 1,
];

/** The parser handle the tree walk needs, read off the `typescript` module this
 *  product already loads. `pairs.ts` is CommonJS, so the module is required once
 *  and cached; a workspace that cannot resolve it gets an unparseable side
 *  (no tree, no blocks) instead of a crash. */
interface UuParser {
	/** The parser's own kind table. `SyntaxKind[name]` gives the number and
	 *  `SyntaxKind[number]` gives the name back, so the tree reads the parser's
	 *  vocabulary in both directions and keeps no list beside it. */
	readonly SyntaxKind: Readonly<Record<string | number, string | number | undefined>>;
	readonly ScriptTarget: { readonly Latest: number };
	createSourceFile(fileName: string, text: string, target: number, setParentNodes: boolean): TypeScript.SourceFile;
}

let parserCache: UuParser | null | undefined;
const parserOf = (): UuParser | null => {
	if (parserCache !== undefined) return parserCache;
	try {
		// `typescript` is a dependency of this package, so the require resolves from
		// the package's own `node_modules` — the way the CLI runs the product.
		const loaded = nodeModule.createRequire(__filename)("typescript") as UuParser;
		parserCache = typeof loaded?.createSourceFile === "function" ? loaded : null;
	} catch {
		parserCache = null;
	}

	return parserCache;
};

/** Whether one parser kind is a node the tree carries. The rule is asked of the
 *  parser's own kind names, so no list of drawn kinds is kept beside it: a
 *  literal is a VALUE and always stays (whatever wrapper the parser put around
 *  it); the parser's scaffolding — the statement lists, the `FirstStatement`/
 *  `FirstAssignment` wrappers, the `EndOfFileToken` — never stays; punctuation
 *  and keywords (the glue and the names of a construct) never stay. Every other
 *  kind is a construct and stays. */
const isTreeNode = (kindName: string): boolean => {
	if (kindName.includes("Literal")) return true;
	if (kindName === "SyntaxList" || kindName.startsWith("First") || kindName === "EndOfFileToken") return false;

	return !kindName.endsWith("Token") && !kindName.endsWith("Keyword");
};

/** The scaffolding a reader needs no node for: a declaration wrapper the tree
 *  walks through into its body, so the board starts at the body's statements, as
 *  the reference does. The function wrapper, a type alias and a module keep only
 *  their BODY — a declaration of a construct the reader sees, drawn once, inside
 *  it; everything the declaration carries beside the body (the name, the
 *  parameters, the return type) is the declaration's own, never a piece of the
 *  construct. Every other kind is a node the tree carries. */
const dropsIntoBody = (kindName: string): boolean =>
	kindName === "FunctionDeclaration" ||
	kindName === "FunctionExpression" ||
	kindName === "ArrowFunction" ||
	kindName === "MethodDeclaration" ||
	kindName === "TypeAliasDeclaration" ||
	kindName === "InterfaceDeclaration" ||
	kindName === "ModuleDeclaration" ||
	kindName === "ClassDeclaration" ||
	kindName === "ClassExpression" ||
	kindName === "VariableDeclarationList" ||
	kindName === "ExpressionStatement";

/** The body a wrapper hands on: its statement list or member list, never its
 *  signature. A function's body is the block under it; a module's is a `ModuleBlock`;
 *  a class's are its members. Empty when the parser carries no such child. */
const bodyChildrenOf = (parser: UuParser, node: TypeScript.Node, source: TypeScript.SourceFile): readonly TypeScript.Node[] => {
	const kids = node.getChildren(source);
	// A function/arrow/method: the body block (or a single-statement expression).
	const block = kids.find((child) => String(parser.SyntaxKind[child.kind]) === "Block");
	if (block !== undefined) return [block];
	// A module: its `ModuleBlock`.
	const moduleBlock = kids.find((child) => String(parser.SyntaxKind[child.kind]) === "ModuleBlock");
	if (moduleBlock !== undefined) return [moduleBlock];
	// A class / an interface: the member list itself.
	return kids;
};

/** The words a tree column prints, in the reference's SHORT shape: every parser
 *  kind the tree can hold, named once, in one vocabulary. A kind this map does
 *  not name keeps the lower-camel short form of its parser name — never the raw
 *  `SyntaxKind` — so no construct is lost for want of a word. The longest word
 *  of this map sizes the tree columns (`AST_LONGEST_WORD` below). */
const KIND_WORD: Readonly<Record<string, string>> = Object.freeze({
	// Statements.
	Block: "block",
	CaseBlock: "case-block",
	IfStatement: "if",
	ForStatement: "for",
	ForOfStatement: "for-of",
	ForInStatement: "for-in",
	WhileStatement: "while",
	DoStatement: "do-while",
	SwitchStatement: "switch",
	CaseClause: "case",
	DefaultClause: "default",
	BreakStatement: "break",
	ContinueStatement: "continue",
	ReturnStatement: "return",
	ExpressionStatement: "expr",
	ThrowStatement: "throw",
	TryStatement: "try",
	CatchClause: "catch",
	FinallyClause: "finally",
	LabeledStatement: "label",
	VariableStatement: "var",
	VariableDeclaration: "var-decl",
	VariableDeclarationList: "var-list",
	BindingElement: "ident",
	FunctionDeclaration: "func-decl",
	FunctionExpression: "func",
	ArrowFunction: "arrow",
	MethodDeclaration: "func",
	Parameter: "param",
	TypeParameterDeclaration: "param",
	ClassDeclaration: "class",
	ClassExpression: "class",
	MethodSignature: "func",
	MethodSignatureDeclaration: "func",
	PropertySignature: "prop",
	PropertyDeclaration: "prop",
	PropertyAssignment: "prop",
	ShorthandPropertyAssignment: "prop",
	GetAccessorDeclaration: "prop",
	SetAccessorDeclaration: "prop",
	// Expressions.
	CallExpression: "call",
	NewExpression: "new",
	BinaryExpression: "bin",
	PrefixUnaryExpression: "unary",
	PostfixUnaryExpression: "unary-post",
	ConditionalExpression: "cond",
	PropertyAccessExpression: "member",
	ElementAccessExpression: "index",
	ArrayLiteralExpression: "array",
	ObjectLiteralExpression: "object",
	SpreadElement: "spread",
	SpreadAssignment: "spread",
	AsExpression: "as",
	TypeAssertionExpression: "as",
	NonNullExpression: "non-null",
	TypeOfExpression: "type-of",
	DeleteExpression: "delete",
	VoidExpression: "void",
	AwaitExpression: "await",
	YieldExpression: "yield",
	TemplateExpression: "template",
	NoSubstitutionTemplateExpression: "template",
	TaggedTemplateExpression: "tagged-template",
	TemplateSpan: "template",
	TemplateHead: "template",
	TemplateMiddle: "template",
	TemplateTail: "template",
	ParenthesizedExpression: "paren",
	// Leaves.
	Identifier: "ident",
	FirstLiteralToken: "lit",
	StringLiteral: "lit",
	NumericLiteral: "lit",
	BigIntLiteral: "lit",
	RegularExpressionLiteral: "lit",
	TrueKeyword: "lit",
	FalseKeyword: "lit",
	NullKeyword: "lit",
	// Type names.
	TypeReference: "type",
	TypeReferenceNode: "type",
	ArrayType: "type",
	ArrayTypeNode: "type",
	TupleType: "type",
	TupleTypeNode: "type",
	UnionType: "union",
	UnionTypeNode: "union",
	IntersectionType: "union",
	IntersectionTypeNode: "union",
	LiteralType: "type",
	LiteralTypeNode: "type",
	TypeAliasDeclaration: "type",
	InterfaceDeclaration: "iface",
	EnumDeclaration: "enum",
	ModuleDeclaration: "namespace",
	ImportDeclaration: "import",
	ExportDeclaration: "export",
	ExportAssignment: "export",
	// Markup (the product parses TS/TSX only, the words stay reachable).
	JsxElement: "jsx",
	JsxSelfClosingElement: "jsx",
	JsxOpeningElement: "jsx-open",
	JsxClosingElement: "jsx-close",
	JsxAttribute: "jsx-attr",
	JsxExpression: "jsx-expr",
});

/** The short word the pairing and the block forms carry for one parser kind. A
 *  kind the vocabulary does not name keeps the lower-camel short form of its
 *  parser name — never the raw `SyntaxKind`. */
const kindWordOf = (kindName: string): string =>
	KIND_WORD[kindName] ?? `${kindName.charAt(0).toLowerCase()}${kindName.slice(1)}`;

/** One node the tree carries: its parser kind, the word it prints, its own text
 *  as the label, and its source range. */
interface UuAstEntry {
	readonly kind: string;
	readonly word: string;
	readonly label: string;
	readonly startLine: number;
	readonly endLine: number;
	readonly column: number;
	readonly columnEnd: number;
	/** The entries this node directly contains, in source order. */
	readonly children: UuAstEntry[];
}

/** The own text one node prints as its label: the construct's name, never a
 *  state word. An identifier prints its name; a `bin`/`unary` prints its
 *  operator; a `call` prints the callee's last step; a `member` prints its
 *  property; a `var-decl` prints the declared name; a literal prints its value. */
const labelOfNode = (parser: UuParser, node: TypeScript.Node, source: TypeScript.SourceFile): string => {
	const kindName = String(parser.SyntaxKind[node.kind] ?? "Node");
	const word = kindWordOf(kindName);
	if (word === "ident" || word === "lit") {
		return node.getText(source);
	}
	if (word === "bin") {
		const operator = node.getChildAt(1, source);
		return operator === undefined ? node.getText(source) : operator.getText(source);
	}
	if (word === "unary" || word === "unary-post") {
		const operator = node.getChildAt(0, source);
		return operator === undefined ? node.getText(source) : operator.getText(source);
	}
	if (word === "call") {
		const callee = node.getChildAt(0, source);
		const text = callee === undefined ? node.getText(source) : callee.getText(source);
		const at = text.lastIndexOf(".");
		return at === -1 ? text : text.slice(at + 1);
	}
	if (word === "member") {
		const property = node.getChildAt(2, source);
		return property === undefined ? node.getText(source) : property.getText(source);
	}
	if (word === "var-decl") {
		const name = node.getChildAt(0, source);
		return name === undefined ? node.getText(source) : name.getText(source);
	}
	// A wrapper's own word names its body, never the wrapper: `func-decl` reads as
	// its own text.
	if (word === "func-decl") {
		const name = node.getChildren(source).find((child) => String(parser.SyntaxKind[child.kind]) === "Identifier");
		return name === undefined ? node.getText(source) : name.getText(source);
	}
	// A keyword or a token names its parent and never sits in the tree as a node.
	if (kindName.endsWith("Keyword") || kindName.endsWith("Token")) return node.getText(source);
	return word;
};

/** Parse one side's own lines and walk its constructs into flat entries, in
 *  source order. One parse per side; a side the parser cannot read carries no
 *  tree. */
const entriesOfSpan = (parser: UuParser | null, span: SideSpan): UuAstEntry[] => {
	if (parser === null || span.lines.length === 0) return [];
	const source = parser.createSourceFile("uu-pair.ts", span.lines.join("\n"), parser.ScriptTarget.Latest, true);
	const base = span.startLine;
	const lineOf = (position: number): number => base + source.getLineAndCharacterOfPosition(position).line;
	const columnOf = (position: number): number => source.getLineAndCharacterOfPosition(position).character + 1;
	// One entry per tree node, nested: the parser's scaffolding and the glue
	// tokens are walked THROUGH, never kept, so `return 0;` yields a `return`
	// over its literal and nothing else. A scaffolding node (SyntaxList, a
	// brace, a punctuation) contributes EVERY tree node under it, in order — a
	// body with two statements yields two entries, not the first one only. A
	// declaration wrapper (a function, a type alias, a module, a class) keeps
	// only its BODY: the board starts at the body's statements, as the reference
	// does, and the reader never has to step over the declaration.
	const build = (node: TypeScript.Node): UuAstEntry[] => {
		const kindName = String(parser.SyntaxKind[node.kind] ?? "Node");
		if (dropsIntoBody(kindName)) return bodyChildrenOf(parser, node, source).flatMap(build);
		if (!isTreeNode(kindName)) {
			const kids: UuAstEntry[] = [];
			for (const child of node.getChildren(source)) kids.push(...build(child));

			return kids;
		}
		const start = node.getStart(source);
		const end = node.getEnd();
		const children: UuAstEntry[] = [];
		for (const child of node.getChildren(source)) children.push(...build(child));
		return [
			{
				kind: kindName,
				word: kindWordOf(kindName),
				label: labelOfNode(parser, node, source),
				startLine: lineOf(start),
				endLine: lineOf(end),
				column: columnOf(start),
				columnEnd: columnOf(end),
				children,
			},
		];
	};
	const entries: UuAstEntry[] = [];
	for (const statement of source.statements) entries.push(...build(statement));

	// A span that is ONE block (a function body) keeps the block as the root, with
	// the statements as its DIRECT children — the reference shape, where the tree
	// column reads `Block` at the top and the statements sit at one indent below.
	return entries.length === 1 && entries[0]?.word === "block" ? entries[0].children : entries;
};

/** The two trees of one pair: one nested parser tree per side. */
const astTreesOf = (
	left: SideSpan,
	right: SideSpan,
): { readonly left: UuAstNodeTuple | null; readonly right: UuAstNodeTuple | null } => {
	const parser = parserOf();
	const leftEntries = entriesOfSpan(parser, left);
	const rightEntries = entriesOfSpan(parser, right);
	const treeOf = (entries: readonly UuAstEntry[]): UuAstNodeTuple | null => {
		if (entries.length === 0) return null;
		const nodeOf = (entry: UuAstEntry): UuAstNodeTuple => [
			entry.kind,
			entry.word,
			-1,
			entry.children.length === 0 ? null : entry.children.map(nodeOf),
			entry.startLine,
			entry.endLine,
			entry.kind,
			entry.column,
			entry.columnEnd,
			0,
		];
		const start = Math.min(...entries.map((entry) => entry.startLine));
		const end = Math.max(...entries.map((entry) => entry.endLine));
		return ["Block", "block", -1, entries.map(nodeOf), start, end, "Block", null, null, 0];
	};

	return { left: treeOf(leftEntries), right: treeOf(rightEntries) };
};

/** One observation place as the sections payload reads it (1-based line). */
const astPlaceOf = (place: Place | undefined): UuAstLane["a"] | undefined =>
	place === undefined
		? undefined
		: {
				line: place.line + 1,
				...(place.column === undefined ? {} : { column: place.column }),
				...(place.columnEnd === undefined ? {} : { columnEnd: place.columnEnd }),
				...(place.lineEnd === undefined ? {} : { lineEnd: place.lineEnd + 1 }),
			};

/** Build the links, the analysis, the member names and the lanes of one UU pair. */
const buildUuPairDetails = (input: UuPairDetailsInput): UuPairDetails => {
	const { left, right, leftForm, rightForm, observations } = input;
	const links: Record<string, PairLink[]> = Object.fromEntries(UU_CATEGORIES.map((id) => [id, [] as PairLink[]]));
	const members: Record<string, string[]> = Object.fromEntries(UU_CATEGORIES.map((id) => [id, [] as string[]]));
	const rowsByCategory: Record<string, UuAnalysisRow[]> = Object.fromEntries(
		UU_CATEGORIES.map((id) => [id, [] as UuAnalysisRow[]]),
	);
	const connections: Connection[] = [];
	const structureConnections: Connection[] = [];
	const controlFlowConnections: Connection[] = [];
	const laneCounts = new Map<string, number>();

	const pushScored = (
		category: string,
		tab: string,
		word: string,
		observation: Observation,
		leftName: string,
		rightName: string,
		target?: Connection[],
	): { readonly id: string; readonly link: PairLink } | null => {
		const names = observationNamesOf(observation);
		if (names.leftName === "" && names.rightName === "") return null;
		const leftEnd = placeEndOf(leftName === "" ? word : leftName, observation.rule, observation.a);
		const rightEnd = placeEndOf(rightName === "" ? word : rightName, observation.rule, observation.b);
		if (leftEnd === null && rightEnd === null) return null;
		const id = nextLaneId(tab, word, laneCounts);
		const state = observation.state;
		const label = laneCaption(
			word,
			leftName,
			rightName,
			state === "match" ? "same" : leftEnd === null || rightEnd === null ? "oneSided" : "differs",
			observation.x !== undefined && observation.x > 0 && observation.x < 1 ? observation.x : undefined,
		);
		const link = linkOf(id, label, linkToneOf(state), leftEnd, rightEnd, names);
		links[category]?.push(link);
		if (target !== undefined) {
			target.push(connectionOf(id, label, linkToneOf(state), leftEnd, rightEnd, names));
		}
		return { id, link };
	};

	// ── signature: the observed facts of the two signatures ──────────────────
	const leftName = leftForm?.signature.declaredName ?? "";
	const rightName = rightForm?.signature.declaredName ?? "";
	const nameObservation = observations.find(
		(observation) => observation.category === "signature" && observation.rule === "declaredName",
	);
	const leftNameTokens = splitWords(leftName).map((token) => token.toLowerCase());
	const rightNameTokens = splitWords(rightName).map((token) => token.toLowerCase());
	const rightTokenSet = new Set(rightNameTokens);
	const commonNameTokens = unique(leftNameTokens.filter((token) => rightTokenSet.has(token)));

	for (const observation of observations) {
		if (observation.category !== "signature") continue;
		if (!isScored(observation)) continue;
		const rule = observation.rule;
		const keyedType = keyName(observation, "type");
		const leftText =
			rule === "declaredName"
				? leftName
				: rule === "returnType"
					? (leftForm?.signature.returnType ?? "")
					: keyedType ?? "";
		const rightText =
			rule === "declaredName"
				? rightName
				: rule === "returnType"
					? (rightForm?.signature.returnType ?? "")
					: keyedType ?? "";
		const pushed = pushScored("signature", "signature", signatureWord(rule), observation, leftText, rightText, connections);
		if (pushed === null) continue;
		rowsByCategory["signature"]?.push({
			name: rule,
			left: observation.a === undefined ? null : { name: leftText === "" ? rule : leftText, line: observation.a.line + 1 },
			right: observation.b === undefined ? null : { name: rightText === "" ? rule : rightText, line: observation.b.line + 1 },
			shared: observation.a !== undefined && observation.b !== undefined,
			same: observation.state === "match",
		});
		if (observation.state === "match") {
			const matched = leftText;
			if (matched !== "") members["signature"]?.push(matched);
		}
	}

	// ── structure: one lane per observed construct or closeness pair ─────────
	for (const observation of observations) {
		if (observation.category !== "structure") continue;
		if (!isScored(observation)) continue;
		const [leftKind = observation.rule, rightKind = observation.rule] = observation.rule.includes("~")
			? observation.rule.split("~")
			: [observation.rule, observation.rule];
		const pushed = pushScored("structure", "structure", structureWord(observation.rule), observation, leftKind, rightKind, structureConnections);
		if (pushed === null) continue;
		rowsByCategory["structure"]?.push({
			name: observation.rule,
			left: observation.a === undefined ? null : { name: leftKind, line: observation.a.line + 1 },
			right: observation.b === undefined ? null : { name: rightKind, line: observation.b.line + 1 },
			shared: observation.a !== undefined && observation.b !== undefined,
			same: observation.state === "match",
		});
		if (observation.state === "match") members["structure"]?.push(leftKind);
	}

	// ── ast: the trees plus one lane per AST observation ─────────────────────
	const astViews: readonly { rule: string; view: "calls" | "operators" | "literals" | "identifiers" }[] = [
		{ rule: "callTargetName", view: "calls" },
		{ rule: "operator", view: "operators" },
		{ rule: "literalValue", view: "literals" },
		{ rule: "identifierShape", view: "identifiers" },
	];
	const matchedAstRules = new Set(
		observations.filter((observation) => observation.category === "ast" && observation.state === "match").map((observation) => observation.rule),
	);
	for (const { rule, view } of astViews) {
		const leftCounter = leftForm?.ast[view];
		const rightCounter = rightForm?.ast[view];
		const keys = unique([...counterKeysOf(leftCounter ?? {}), ...counterKeysOf(rightCounter ?? {})]).sort();
		for (const key of keys) {
			const leftCount = Number(leftCounter?.[key] ?? 0);
			const rightCount = Number(rightCounter?.[key] ?? 0);
			if (leftCount === 0 && rightCount === 0) continue;
			rowsByCategory["ast"]?.push({
				name: rule,
				key,
				left: leftCount > 0 ? { name: key, count: leftCount } : null,
				right: rightCount > 0 ? { name: key, count: rightCount } : null,
				shared: leftCount > 0 && rightCount > 0,
				same: leftCount > 0 && leftCount === rightCount,
			});
			if (matchedAstRules.has(rule)) members["ast"]?.push(key);
		}
	}
	const astLanes: UuAstLane[] = [];
	for (const observation of observations) {
		if (observation.category !== "ast") continue;
		if (observation.state !== "match" && observation.state !== "mismatch") continue;
		const names = observationNamesOf(observation);
		if (names.leftName === "" && names.rightName === "") continue;
		const a = astPlaceOf(observation.a);
		const b = astPlaceOf(observation.b);
		if (a === undefined && b === undefined) continue;
		const id = nextLaneId("ast", observation.rule, laneCounts);
		astLanes.push({
			id,
			rule: observation.rule,
			state: observation.state,
			...(a === undefined ? {} : { a }),
			...(b === undefined ? {} : { b }),
			...(observation.x === undefined ? {} : { x: observation.x }),
			leftName: names.leftName,
			rightName: names.rightName,
		});
		const leftEnd = placeEndOf(astWord(observation.rule), observation.rule, observation.a);
		const rightEnd = placeEndOf(astWord(observation.rule), observation.rule, observation.b);
		if (leftEnd === null && rightEnd === null) continue;
		links.ast?.push(linkOf(id, astWord(observation.rule), linkToneOf(observation.state), leftEnd, rightEnd, names));
	}

	// ── control flow: one lane per observed step or var keyword ──────────────
	for (const observation of observations) {
		if (observation.category !== "control-flow") continue;
		if (!isScored(observation)) continue;
		const word = CONTROL_WORD[observation.rule] ?? observation.rule;
		const pushed = pushScored("control-flow", "controlFlow", word, observation, word, word, controlFlowConnections);
		if (pushed === null) continue;
		rowsByCategory["control-flow"]?.push({
			name: observation.rule,
			left: observation.a === undefined ? null : { name: word, line: observation.a.line + 1 },
			right: observation.b === undefined ? null : { name: word, line: observation.b.line + 1 },
			shared: observation.a !== undefined && observation.b !== undefined,
			same: observation.state === "match",
		});
		if (observation.state === "match") members["control-flow"]?.push(word);
	}

	const analysisBase = buildUuAnalysis(input, rowsByCategory, {
		nameScore: nameObservation?.x ?? 0,
		commonNameTokens,
	});
	const trees = astTreesOf(left, right);
	const analysis: UuAnalysisDocument = {
		...analysisBase,
		ast: { ...analysisBase.ast, left: trees.left, right: trees.right, lanes: astLanes },
	};

	// The ribbons of ONE pair paint top to bottom, so each category's links are
	// sorted by where they sit on the left side, then on the right (report-only:
	// the matcher, the decision-maker and the score never touch this order — it
	// only straightens the painting). connectionIds and the connection rows keep
	// the order they were pushed in, so they stay stable.
	const NO_PLACE = Number.MAX_SAFE_INTEGER;
	const linkRow = (link: PairLink): number => link.left?.line ?? NO_PLACE;
	const linkColumn = (link: PairLink): number => link.right?.line ?? NO_PLACE;
	const orderedLinks: Record<string, PairLink[]> = { ...links };
	for (const category of UU_CATEGORIES) {
		const bucket = links[category];
		if (bucket === undefined) continue;
		orderedLinks[category] = [...bucket].sort((left, right) => linkRow(left) - linkRow(right) || linkColumn(left) - linkColumn(right));
	}

	return {
		links: orderedLinks,
		analysis,
		members: Object.fromEntries(UU_CATEGORIES.map((id) => [id, unique(members[id] ?? [])])),
		connections,
		structureConnections,
		controlFlowConnections,
	};
};

const categoryScoreOf = (categories: readonly CategoryScore[], id: string): CategoryScore | undefined =>
	categories.find((category) => category.id === id);

const analysisSummary = (
	categories: readonly CategoryScore[],
	id: string,
	rows: readonly UuAnalysisRow[],
	extraEvidence: Readonly<Record<string, unknown>> = {},
): UuCategoryAnalysis => {
	const category = categoryScoreOf(categories, id);

	return {
		rows,
		sharedCount: rows.filter((row) => row.shared).length,
		agreedCount: rows.filter((row) => row.same).length,
		leftCount: rows.filter((row) => row.left !== null).length,
		rightCount: rows.filter((row) => row.right !== null).length,
		score: category?.score ?? 0,
		hasEvidence: (category?.n ?? 0) > 0,
		evidence: {
			observations: category?.n ?? 0,
			matched: category?.k ?? 0,
			...extraEvidence,
		},
	};
};

const buildUuAnalysis = (
	input: UuPairDetailsInput,
	rowsByCategory: Readonly<Record<string, readonly UuAnalysisRow[]>>,
	nameEvidence: { readonly nameScore: number; readonly commonNameTokens: readonly string[] },
): Pick<UuAnalysisDocument, "signature" | "structure" | "controlFlow"> & { readonly ast: UuCategoryAnalysis } => {
	const { categories } = input;
	const rowsOf = (id: string): readonly UuAnalysisRow[] => rowsByCategory[id] ?? [];
	const signatureRows = rowsOf("signature");
	const names: UuPairNames = {
		score: nameEvidence.nameScore,
		common: nameEvidence.commonNameTokens,
		matched: nameEvidence.commonNameTokens,
		words: { common: nameEvidence.commonNameTokens },
	};

	return {
		signature: {
			...analysisSummary(categories, "signature", signatureRows),
			names,
			name: { score: nameEvidence.nameScore, common: nameEvidence.commonNameTokens },
		},
		structure: analysisSummary(categories, "structure", rowsOf("structure")),
		ast: analysisSummary(categories, "ast", rowsOf("ast")),
		controlFlow: analysisSummary(categories, "control-flow", rowsOf("control-flow")),
	};
};

export { buildUuPairDetails };
