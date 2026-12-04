// THE REPORT PAGE ITSELF: the tab strip every screen of the utils report shares.
// A model speaks the report's vocabulary (its test ids and attributes), while the
// mechanics stay in `createPageModel` from `@md-code/utils/tests`.
//
// This report renders the counters as stats with no test id and passes no run
// facts to the shell, so the model names only the elements the page actually
// carries: the tab strip and the page it lives on.

import { createPageModel, testIdSelector, type PageModel } from "@md-code/utils/tests";
import type { Page } from "playwright";

/** The screens of the report the tab strip carries, by the key it writes. */
export type ReportTab = "summary" | "folders" | "duplicates" | "groups" | "partials" | "filtered";

/** One entry of the tab strip. */
export interface ReportTabInfo {
	/** The route key: `summary`, `folders`, `duplicates`, `groups`, `partials` or `filtered`. */
	key: string;
	/** The label the reader sees. */
	label: string;
}

/** The report page, as a fixture script drives it. */
export interface ReportPage extends PageModel {
	/** The underlying Playwright page, for selectors this model does not name. */
	readonly page: Page;
	/** Load the page and wait until its tab strip is on screen. */
	openReportPage(htmlPath: string): Promise<void>;
	/** Open one of the screens and wait until the tab says it is active. */
	openTab(tab: ReportTab): Promise<void>;
	/** The key of the screen on screen, or `null` when none is marked. */
	activeTab(): Promise<string | null>;
	/** The tab strip, in reading order. */
	tabs(): Promise<ReportTabInfo[]>;
}

/** An attribute → text; a missing value reads as an empty string. */
export const textOf = (value: string | null): string => value ?? "";

/**
 * A model over one built report page. `screenshotsDir` is where `screenshot` writes.
 */
export const createReportPage = (page: Page, options: { screenshotsDir: string }): ReportPage => {
	const view = createPageModel(page, options);

	const report: ReportPage = {
		...view,
		page,
		openReportPage: async (htmlPath) => {
			await view.open(htmlPath);
			await view.waitFor("nav");
		},
		openTab: async (tab) => {
			await view.click(`tab-${tab}`);
			await page.locator(`${testIdSelector(`tab-${tab}`)}[aria-selected="true"]`).waitFor({ state: "visible" });
		},
		activeTab: async () => {
			for (const tab of await report.tabs()) {
				if ((await view.attribute(`tab-${tab.key}`, "aria-selected")) === "true") return tab.key;
			}

			return null;
		},
		tabs: async () => {
			const tabs: ReportTabInfo[] = [];
			for (const node of await page.locator('[data-testid^="tab-"]').all()) {
				const key = textOf(await node.getAttribute("data-key"));
				if (key === "") continue;
				tabs.push({ key, label: (await node.innerText()).trim() });
			}

			return tabs;
		},
	};

	return report;
};
