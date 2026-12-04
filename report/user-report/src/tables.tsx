// ── TWO SCREENS THAT READ THE CATALOG'S OWN LISTS ──────────────────────────
//
// The Findings table answers "what did the rule print", one row per descriptor.
// These two answer "what did the run MEASURE", which lives in different keys of
// the same catalog:
//
//   groups  — `missingClusters` (a util the repo lacks, with every copy) and
//             `appClusters` (application-only groups): each is one group of
//             duplicates, so the tab is a table of groups, not a table of rows;
//   parts   — `parts`: a block that repeats a canonical body, and the util it
//             could call instead.
//
// Both lists can be EMPTY without anything being broken: a run with no cluster
// has no groups, and a run that does not collect parts writes none. An empty
// table says that in a sentence; it never draws a fake row and never crashes.

import { Chip } from "@md-code/components/chip";
import { Empty } from "@md-code/components/empty";
import { MonoText } from "@md-code/components/mono-text";
import { Stack } from "@md-code/components/stack";
import { Surface } from "@md-code/components/surface";
import { SubtleText } from "@md-code/components/subtle-text";
import { ContentCell } from "@md-code/components/table";
import Table from "@md-code/components/table";
import { TextLink } from "@md-code/components/text-link";
import type { ReportData } from "@md-code/sections/report";
import { fixed } from "@md-code/utils/format";
import type {
	PageDroppedRow,
	PageGroupRow,
	PagePartRow,
} from "@md-code/utils-uniqueness/report/user-report/data/engine";
import React from "react";

/**
 * The keys this report's payload adds to the shared model. A rule that collects
 * no parts still ships the key (as `[]`), so a screen never has to tell "absent"
 * from "empty" — both draw the same honest zero.
 */
export interface CatalogTablesData extends ReportData {
	groupRows?: readonly PageGroupRow[];
	partRows?: readonly PagePartRow[];
	droppedRows?: readonly PageDropped[];
}

/** `linkBase` is the relative URL from the page to the repo root (see `collect.ts`). */
type PageMeta = { linkBase?: string | null };

/** One signal the payload declares: the key the match carried and its caption. */
type PageSignal = { readonly key: string; readonly label?: string; readonly short?: string };

/** A dropped pair as the payload carries it: the row, its pair page, its filter. */
type PageDropped = PageDroppedRow;

export interface CatalogTablesProps {
	data: ReportData;
	/** A finding kind or signal key → a key of the nearest zone's status map. */
	statusOf: (key: string) => string | undefined;
	/** A pair id → the address of its diff page (`#/pair?id=…`). */
	hrefOf: (id: string) => string;
}

/** "open diff →", or nothing at all when this row has no pair page. */
const PairLink = ({ id, hrefOf }: { id?: string | null; hrefOf: (id: string) => string }) =>
	id ? (
		<TextLink href={hrefOf(id)} $underline={false}>
			open diff →
		</TextLink>
	) : (
		<span>—</span>
	);

/** Group | every place the util lives | the signal that carried the verdict. */
const GROUP_COLS = "minmax(0, 16fr) minmax(0, 52fr) minmax(0, 9fr) minmax(0, 9fr)";

/** `a` under `b`, the signal and the score: a pair reads as one row, not two. */
const PART_COLS = "minmax(0, 44fr) minmax(0, 10fr) minmax(0, 8fr) minmax(0, 8fr)";

const labelOf = (signals: readonly PageSignal[], key: string): string => {
	const found = signals.find((signal) => signal.key === key);

	return found ? found.label ?? found.short ?? found.key : key;
};

/**
 * The link to a member of a group. The page is a file on disk, so a relative URL
 * from the page's folder to the repo is a real, clickable link to the source;
 * a page written without a path (a caller that passes `overviewPath` as a
 * stream, say) falls back to the plain `path:line` text.
 */
const memberHref = (linkBase: string | null | undefined, path: string): string | null =>
	linkBase ? `${linkBase}/${path.split("/").map(encodeURIComponent).join("/")}` : null;

/** The tab of groups: every cluster the run measured, its members and its signal. */
export const GroupsTable = ({ data, statusOf, hrefOf }: CatalogTablesProps) => {
	const rows = (data as CatalogTablesData).groupRows ?? [];
	const linkBase = (data.meta as PageMeta).linkBase ?? null;
	const signals = data.signals ?? [];

	const body: React.ReactNode[] = [];
	if (rows.length === 0) {
		body.push(
			<ContentCell key="empty" $spanAll>
				<Empty>No group of duplicates: this catalog carries no cross-file cluster.</Empty>
			</ContentCell>,
		);
	}
	for (const row of rows) {
		body.push(<ContentCell key={`${row.id}:name`}>{`${row.name} (${row.members.length} util(s))`}</ContentCell>);
		body.push(
			<ContentCell key={`${row.id}:members`}>
				<Stack $grow>
					{row.members.map((member) => {
						const href = memberHref(linkBase, member.path);
						const caption = `${member.path}:${member.line}`;

						return (
							<MonoText key={`${member.path}:${member.line}:${member.name ?? ""}`}>
								{href ? (
									<TextLink href={href} $underline={false} title={member.name ?? caption}>
										{caption}
									</TextLink>
								) : (
									caption
								)}
							</MonoText>
						);
					})}
				</Stack>
			</ContentCell>,
		);
		body.push(
			<ContentCell key={`${row.id}:signal`}>
				{row.signal ? (
					<Chip $nowrap $status={statusOf(row.signal)}>
						{labelOf(signals, row.signal)}
					</Chip>
				) : (
					"—"
				)}
			</ContentCell>,
		);
		// The rule flags the app side of a pair, so the diff belongs next to that
		// member: one link per member that has a finding behind it, in member order.
		const linked = row.members.filter((member) => member.pairId);
		body.push(
			<ContentCell key={`${row.id}:pair`}>
				{linked.length === 0 ? (
					<span>—</span>
				) : (
					<Stack $grow>
						{linked.map((member) => (
							<PairLink key={`${member.path}:${member.line}:pair`} id={member.pairId} hrefOf={hrefOf} />
						))}
					</Stack>
				)}
			</ContentCell>,
		);
	}

	return (
		<Surface heading={`Group of duplicates (${rows.length})`}>
			<Stack>
				<SubtleText>
					One row per cluster: the group&apos;s name, every place the same util lives, and the comparison group that carried
					the verdict. Members are relative paths from the page; each one links to its file.
				</SubtleText>
				<Table
					colsTemplate={GROUP_COLS}
					headerCols={[{ text: "Group" }, { text: "Members" }, { text: "Signal" }, { text: "Diff" }]}
					size="small"
				>
					{body}
				</Table>
			</Stack>
		</Surface>
	);
};

/** The tab of parts: a copied block, the util it could call, the signal and the score. */
export const PartialsTable = ({ data, statusOf, hrefOf }: CatalogTablesProps) => {
	const rows = (data as CatalogTablesData).partRows ?? [];
	const linkBase = (data.meta as PageMeta).linkBase ?? null;
	const signals = data.signals ?? [];

	const body: React.ReactNode[] = [];
	if (rows.length === 0) {
		body.push(
			<ContentCell key="empty" $spanAll>
				<Empty>
					No partial pairs. The run writes them only when it collects parts (parts: true), and this catalog carries none.
				</Empty>
			</ContentCell>,
		);
	}
	for (const row of rows) {
		const href = memberHref(linkBase, row.path);
		const caption = `${row.path}:${row.line}-${row.endLine}`;
		const canonHref = memberHref(linkBase, row.canon.path);
		const canonCaption = `${row.canon.path}:${row.canon.line}`;
		// One cell, three lines: the block, the body it sits inside, and that body's
		// name. `a ⊂ b` is one fact, so it must not be split across two columns.
		body.push(
			<ContentCell key={`${row.id}:pair`}>
				<Stack $grow>
					<MonoText>
						{href ? (
							<TextLink href={href} $underline={false} title={row.canon.name ?? caption}>
								{caption}
							</TextLink>
						) : (
							caption
						)}
					</MonoText>
					<MonoText>
						{"⊂ "}
						{canonHref ? (
							<TextLink href={canonHref} $underline={false} title={row.canon.name ?? canonCaption}>
								{canonCaption}
							</TextLink>
						) : (
							canonCaption
						)}
					</MonoText>
					<SubtleText>{row.canon.name ?? ""}</SubtleText>
				</Stack>
			</ContentCell>,
		);
		body.push(
			<ContentCell key={`${row.id}:signal`}>
				{row.signal ? (
					<Chip $nowrap $status={statusOf(row.signal)}>
						{labelOf(signals, row.signal)}
					</Chip>
				) : (
					"—"
				)}
			</ContentCell>,
		);
		body.push(<ContentCell key={`${row.id}:confidence`}>{fixed(row.confidence)}</ContentCell>);
		body.push(
			<ContentCell key={`${row.id}:pair`}>
				<PairLink id={row.pairId} hrefOf={hrefOf} />
			</ContentCell>,
		);
	}

	return (
		<Surface heading={`Partials (${rows.length})`}>
			<Stack>
				<SubtleText>
					One row per pair: the copied block, the canonical body it sits inside, the signal that carried the verdict
					and its confidence.
				</SubtleText>
				<Table
					colsTemplate={PART_COLS}
					headerCols={[{ text: "a ⊂ b" }, { text: "Signal" }, { text: "Confidence" }, { text: "Diff" }]}
					size="small"
				>
					{body}
				</Table>
			</Stack>
		</Surface>
	);
};

/** Pair | how close it looked | why it was removed | the diff of the pair itself. */
const DROPPED_COLS = "minmax(0, 46fr) minmax(0, 9fr) minmax(0, 10fr) minmax(0, 8fr)";

/** The tab of pairs the run measured and removed: real, scored, still diffable. */
export const FilteredTable = ({ data, statusOf, hrefOf }: CatalogTablesProps) => {
	const rows = (data as CatalogTablesData).droppedRows ?? [];
	const linkBase = (data.meta as PageMeta).linkBase ?? null;
	const signals = data.signals ?? [];

	const body: React.ReactNode[] = [];
	if (rows.length === 0) {
		body.push(
			<ContentCell key="empty" $spanAll>
				<Empty>Nothing was filtered out: every pair the run measured was kept.</Empty>
			</ContentCell>,
		);
	}
	for (const row of rows) {
		const aHref = memberHref(linkBase, row.a.path);
		const bHref = memberHref(linkBase, row.b.path);
		const aCaption = `${row.a.path}:${row.a.line}`;
		const bCaption = `${row.b.path}:${row.b.line}`;
		// The pair reads as one fact: `a ↔ b`, side by side, both ends clickable.
		body.push(
			<ContentCell key={`${row.id}:pair`}>
				<Stack $grow>
					<MonoText>
						{aHref ? (
							<TextLink href={aHref} $underline={false} title={row.a.name ?? aCaption}>
								{aCaption}
							</TextLink>
						) : (
							aCaption
						)}
					</MonoText>
					<Stack>
						<MonoText>
							{"↔ "}
							{bHref ? (
								<TextLink href={bHref} $underline={false} title={row.b.name ?? bCaption}>
									{bCaption}
								</TextLink>
							) : (
								bCaption
							)}
						</MonoText>
						<SubtleText>
							{[row.a.name, row.b.name].filter((name) => name).join(" → ")}
						</SubtleText>
					</Stack>
				</Stack>
			</ContentCell>,
		);
		body.push(
			<ContentCell key={`${row.id}:confidence`}>
				<Stack $grow>
					<MonoText>{fixed(row.confidence)}</MonoText>
					{row.signal ? (
						<Chip $nowrap $status={statusOf(row.signal)}>
							{labelOf(signals, row.signal)}
						</Chip>
					) : null}
				</Stack>
			</ContentCell>,
		);
		body.push(
			<ContentCell key={`${row.id}:reason`}>
				<Chip $nowrap>{row.reason}</Chip>
			</ContentCell>,
		);
		body.push(
			<ContentCell key={`${row.id}:diff`}>
				<PairLink id={row.pairId} hrefOf={hrefOf} />
			</ContentCell>,
		);
	}

	return (
		<Surface heading={`Filtered (${rows.length})`}>
			<Stack>
				<SubtleText>
					Pairs the run DID measure and then removed: the score they had, the filter that removed them (usages, no-structure,
					trash) and their own diff. A filtered pair is not a finding — it is a measurement the rule was told to keep quiet
					about.
				</SubtleText>
				<Table
					colsTemplate={DROPPED_COLS}
					headerCols={[{ text: "Pair" }, { text: "Confidence" }, { text: "Reason" }, { text: "Diff" }]}
					size="small"
				>
					{body}
				</Table>
			</Stack>
		</Surface>
	);
};
