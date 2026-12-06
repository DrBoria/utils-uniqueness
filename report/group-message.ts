"use strict";

// ── ONE GROUP, ONE MESSAGE ──────────────────────────────────────────────────
//
// A group of duplicates is ONE finding. Its message names every pair inside it
// and, under each pair, the correspondences the page draws as lanes — grouped by
// the page tab they belong to. Each item is one drawn connection:
// `name a.ts:4 ↔ b.ts:4`.
//
//   Group of duplicates:
//     src/a.ts ↔ src/b.ts
//       Signature — finish a.ts:4 ↔ b.ts:4
//
// The text is built from the SAME `analyze` answer the page's lanes read, so the
// rule and the «CLI Output» block can never word one group differently.

import { SIGNAL_ORDER } from "@md-code/utils-uniqueness/constants";
import { signalOf } from "@md-code/utils-uniqueness/report/errorTypes/vocabulary/labels";

/** One end of a drawn connection: a name and the line it sits on. */
interface LinkEnd {
	readonly name: string;
	readonly line?: number;
}

/** One semantic link, as `linksOfAnalysis` answers it. */
interface Link {
	readonly left: LinkEnd | null;
	readonly right: LinkEnd | null;
}

/** The per-signal links of one pair. */
export type GroupLinks = Readonly<Record<string, readonly Link[]>>;

/** One drawn correspondence: a name on the left and its twin on the right. */
export interface GroupMessageItem {
	readonly name: string;
	readonly leftPath: string;
	readonly leftLine: number;
	readonly rightPath: string;
	readonly rightLine: number;
}

/** One page tab: its label and the connections drawn under it. */
export interface GroupMessageCategory {
	readonly label: string;
	readonly items: readonly GroupMessageItem[];
}

/** One pair inside the group: the two files, and the tabs between them. */
export interface GroupMessageConnection {
	readonly leftPath: string;
	readonly rightPath: string;
	readonly categories: readonly GroupMessageCategory[];
}

/** Everything the message states: one connection per pair in the group. */
export interface GroupMessageInput {
	readonly connections: readonly GroupMessageConnection[];
}

/** One pair whose lanes are already resolved. */
export interface GroupLinkSource {
	readonly leftPath: string;
	readonly rightPath: string;
	readonly links: GroupLinks;
}

/** One site the matcher recorded: a name, its kind and the line it is written on. */
interface Site {
	readonly name?: string;
	readonly kind?: string;
	readonly line?: number | null;
}

/** The two site lists one signalling model records, when it records any. */
interface SitePair {
	readonly left?: readonly Site[];
	readonly right?: readonly Site[];
}

const isSite = (value: unknown): value is Site =>
	typeof value === "object" && value !== null && typeof Reflect.get(value, "name") === "string";

const sitesOf = (value: unknown): readonly Site[] => (Array.isArray(value) ? value.filter(isSite) : []);

/** Pair the k-th site of one kind with the k-th site of the same kind. */
const pairedSites = (pair: SitePair | null | undefined): readonly Link[] => {
	if (!pair) return [];
	const left = sitesOf(pair.left).filter((site) => typeof site.line === "number");
	const right = sitesOf(pair.right).filter((site) => typeof site.line === "number");
	const kinds = [...new Set([...left.map((site) => String(site.kind ?? "")), ...right.map((site) => String(site.kind ?? ""))])];
	const links: Link[] = [];
	for (const kind of kinds) {
		const mine = left.filter((site) => String(site.kind ?? "") === kind);
		const theirs = right.filter((site) => String(site.kind ?? "") === kind);
		const count = Math.min(mine.length, theirs.length);
		for (let at = 0; at < count; at += 1) {
			const a = mine[at];
			const b = theirs[at];
			if (a === undefined || b === undefined) continue;
			if (typeof a.line !== "number" || typeof b.line !== "number") continue;
			links.push({ left: { name: String(a.name ?? ""), line: a.line }, right: { name: String(b.name ?? ""), line: b.line } });
		}
	}

	return links;
};

/**
 * The ONE link that names the compared functions themselves: the candidate on
 * the left and its twin on the right, each with its own name and declared line.
 * The signature model's site list pairs whatever declarations happen to share a
 * kind — parameters, locals, object keys — so its first item can be a parameter
 * (`fn`) instead of the function. This link is prepended, so the group states the
 * real entity name (`finish`, `isRecord`) and not an inner declaration.
 */
const ownLink = (left?: LinkEnd | null, right?: LinkEnd | null): readonly Link[] =>
	typeof left?.line === "number" && typeof right?.line === "number"
		? [{ left: { name: String(left.name ?? ""), line: left.line }, right: { name: String(right.name ?? ""), line: right.line } }]
		: [];

/**
 * The links of one analysed pair, per signal. The signature model records the
 * name sites of both sides; the structure model records its own lists. Both are
 * the same data the page's lanes are built from, never a second parse. When the
 * two candidates are handed in, their own names lead every signal.
 */
export const linksOfAnalysis = (
	analysis: unknown,
	left?: LinkEnd | null,
	right?: LinkEnd | null,
): GroupLinks => {
	const model = typeof analysis === "object" && analysis !== null ? (analysis as Readonly<Record<string, unknown>>) : {};
	const signature = model.signature as { readonly names?: { readonly sites?: SitePair } } | undefined;
	const structure = model.structure as SitePair | undefined;
	const ast = model.ast as SitePair | undefined;
	const controlFlow = model.controlFlow as SitePair | undefined;
	const own = ownLink(left, right);

	return {
		signature: [...own, ...pairedSites(signature?.names?.sites)],
		structure: [...own, ...pairedSites(structure)],
		ast: [...own, ...pairedSites(ast)],
		controlFlow: [...own, ...pairedSites(controlFlow)],
	};
};

const baseName = (path: string): string => {
	const at = path.lastIndexOf("/");

	return at < 0 ? path : path.slice(at + 1);
};

const itemText = (item: GroupMessageItem): string =>
	`${item.name} ${baseName(item.leftPath)}:${item.leftLine} ↔ ${baseName(item.rightPath)}:${item.rightLine}`;

/**
 * The connections of one group, from the pair's own lanes: a link is printed
 * only when both ends sit on a line the page can draw. The first link on a line
 * pair wins, so one member is one row, not two.
 */
export const groupConnectionsOf = (sources: readonly GroupLinkSource[]): readonly GroupMessageConnection[] => {
	// ONE FILE PAIR IS ONE DRAWN LINE, however many declarations were paired in
	// it: two copies inside one file are two items of the same connection, not two
	// identical header lines. The first source fixes the order; later ones only add
	// items the first did not draw.
	const byPair = new Map<string, { leftPath: string; rightPath: string; items: Map<string, GroupMessageItem[]>; seen: Set<string> }>();
	for (const source of sources) {
		const connectionKey = `${source.leftPath}=>${source.rightPath}`;
		let connection = byPair.get(connectionKey);
		if (connection === undefined) {
			connection = { leftPath: source.leftPath, rightPath: source.rightPath, items: new Map(), seen: new Set() };
			byPair.set(connectionKey, connection);
		}
		for (const signal of SIGNAL_ORDER) {
			for (const link of source.links[signal] ?? []) {
				const left = link.left;
				const right = link.right;
				if (!left || !right) continue;
				if (typeof left.line !== "number" || typeof right.line !== "number") continue;
				const key = `${left.line}:${right.line}`;
				if (connection.seen.has(key)) continue;
				connection.seen.add(key);
				connection.items.set(signal, [
					...(connection.items.get(signal) ?? []),
					{
						name: left.name || right.name,
						leftPath: source.leftPath,
						leftLine: left.line,
						rightPath: source.rightPath,
						rightLine: right.line,
					},
				]);
			}
		}
	}

	return [...byPair.values()].map((connection) => ({
		leftPath: connection.leftPath,
		rightPath: connection.rightPath,
		categories: SIGNAL_ORDER.flatMap((signal) => {
			const items = connection.items.get(signal) ?? [];

			return items.length === 0 ? [] : [{ label: signalOf(signal).label, items }];
		}),
	}));
};

/** The whole message a group of duplicates carries. */
export const groupMessageOf = (input: GroupMessageInput): string => {
	const lines = ["Group of duplicates:"];
	for (const connection of input.connections) {
		lines.push(`  ${connection.leftPath} ↔ ${connection.rightPath}`);
		for (const category of connection.categories) {
			if (category.items.length === 0) continue;
			lines.push(`    ${category.label} — ${category.items.map(itemText).join("; ")}`);
		}
	}

	return lines.join("\n");
};
