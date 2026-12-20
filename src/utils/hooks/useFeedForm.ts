import { sourcesAddFeed, sourcesTest, type SourcesFeedType, type SourcesTestResult } from "@/api/Sources/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState } from "react";

import type { Mode } from "@/types/common.ts";

type UseFeedFormOptions = {
	mode: Mode;
	name?: string;
	/** Torznab only. Blank counts as none. */
	apiKey?: string;
	type: SourcesFeedType;
	onAdded: () => void;
};

export type FeedForm = {
	url: string;
	error: string | null;
	/** Which request is running. */
	busy: "test" | "add" | null;
	result: SourcesTestResult | null;
	/** Back to an empty form. */
	reset: () => void;
	add: () => Promise<void>;
	test: () => Promise<void>;
	clearError: () => void;
	/** Drop the last test result and error. Call it when the feed type changes: the old test no longer applies. */
	clearFeedback: () => void;
	changeUrl: (url: string) => void;
};

/**
 * The "test a feed, then add it" form shared by Setup and the Add source dialog.
 *
 * Trap: in the browser preview the test always passes and add saves nothing.
 *
 * @example
 * ```tsx
 * const feed = useFeedForm({ type: "rss", mode: "anime", onAdded: close });
 * ```
 */
export default function useFeedForm({ type, mode, name, apiKey, onAdded }: UseFeedFormOptions): FeedForm {
	// State
	const [url, setUrl] = useState<string>("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState<FeedForm["busy"]>(null);
	const [result, setResult] = useState<SourcesTestResult | null>(null);

	// Hooks
	const t = useT();

	// Constants
	const key = type === "torznab" ? apiKey?.trim() || undefined : undefined;

	// Functions
	function clearError(): void {
		setError(null);
	}

	function clearFeedback(): void {
		setError(null);
		setResult(null);
	}

	function changeUrl(next: string): void {
		setUrl(next);
		clearFeedback();
	}

	function reset(): void {
		setBusy(null);
		changeUrl("");
	}

	async function test(): Promise<void> {
		const target = url.trim();
		if (!target) {
			setError(t("setup.sources.feedNeedUrl"));
			return;
		}
		setBusy("test");
		clearFeedback();
		try {
			const next = isTauriRuntime() ? await sourcesTest(target, type, key) : { ok: true, itemCount: 12, latencyMs: 40, note: null };
			setResult(next);
			if (!next.ok) setError(next.note ?? t("setup.sources.feedTestFail"));
		} catch (cause) {
			setError(ipcMessage(cause, t("setup.sources.feedTestFail")));
		} finally {
			setBusy(null);
		}
	}

	async function add(): Promise<void> {
		const target = url.trim();
		if (!target) {
			setError(t("setup.sources.feedNeedUrl"));
			return;
		}
		setBusy("add");
		setError(null);
		try {
			if (isTauriRuntime()) await sourcesAddFeed(target, type, mode, key, name?.trim() || undefined);
			onAdded();
		} catch (cause) {
			setError(ipcMessage(cause, t("setup.sources.feedAddError")));
		} finally {
			setBusy(null);
		}
	}

	return { url, error, busy, result, reset, add, test, clearError, clearFeedback, changeUrl };
}
