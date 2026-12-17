import { readSetupDraft, writeSetupDraft, type SetupSourcesChoice } from "@/components/pages/Setup/utils/setup.ts";
import { readMode } from "@/components/providers/MainAppProvider/utils/layoutMode.ts";
import SourcesChoiceGrid from "@/components/pages/Setup/parts/SourcesChoiceGrid.tsx";
import SourcesRepoPanel from "@/components/pages/Setup/parts/SourcesRepoPanel.tsx";
import SourcesFeedPanel from "@/components/pages/Setup/parts/SourcesFeedPanel.tsx";
import SourcesMihonPanel from "@/components/pages/Setup/parts/SourcesMihonPanel.tsx";
import LegalNote from "@/components/pages/Sources/parts/LegalNote.tsx";
import { reposAdd, sourcesAddFeed, sourcesTest, type RepoAddResult, type SourcesFeedType, type SourcesTestResult } from "@/api/Sources/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";
import { open } from "@tauri-apps/plugin-dialog";

/** Deep link from Welcome "Import my list" (`?src=mihon`). */
type SourcesStepProps = { initialChoice?: SetupSourcesChoice };

function ipcCode(cause: unknown): string | null {
	if (typeof cause === "object" && cause !== null && "code" in cause) {
		const code = (cause as { code?: unknown }).code;
		if (typeof code === "string") return code;
	}
	return null;
}

function ipcMessage(cause: unknown, fallback: string): string {
	if (typeof cause === "string" && cause) return cause;
	if (typeof cause === "object" && cause !== null && "message" in cause) {
		const message = (cause as { message?: unknown }).message;
		if (typeof message === "string" && message) return message;
	}
	if (cause instanceof Error && cause.message) return cause.message;
	return fallback;
}

/**
 * Setup step 5 — optional sources (F16): repository, feed (+ Test), Mihon import stub, or skip.
 *
 * Trap: Continue always works — sources are optional. Summary lands in the draft for Ready.
 *
 * @example
 * ```tsx
 * <SourcesStep initialChoice="mihon" />
 * ```
 */
export default function SourcesStep({ initialChoice }: SourcesStepProps): ReactNode {
	// State
	const [choice, setChoice] = useState<SetupSourcesChoice>(() => readSetupDraft().sourcesChoice ?? initialChoice ?? "skip");
	const [busy, setBusy] = useState<"repo" | "test" | "add" | "mihon" | null>(null);
	const [unsignedPrompt, setUnsignedPrompt] = useState<boolean>(false);
	const [repoAdded, setRepoAdded] = useState<RepoAddResult | null>(null);
	const [feedTest, setFeedTest] = useState<SourcesTestResult | null>(null);
	const [mihonNote, setMihonNote] = useState<string | null>(null);
	const [feedAdded, setFeedAdded] = useState<boolean>(false);
	const [feedType, setFeedType] = useState<SourcesFeedType>("rss");
	const [error, setError] = useState<string | null>(null);
	const [repoUrl, setRepoUrl] = useState<string>("");
	const [feedUrl, setFeedUrl] = useState<string>("");

	// Hooks
	const t = useT();

	// Constants
	const anyBusy = busy !== null;

	// Functions
	function pickChoice(next: SetupSourcesChoice): void {
		setChoice(next);
		setError(null);
		writeSetupDraft({
			sourcesChoice: next,
			sourcesSummary: next === "skip" ? "skip" : next === "repo" && repoAdded ? `repo:${repoAdded.name}` : next === "feed" && feedAdded ? "feed" : next,
		});
	}

	async function addRepo(confirmUnsigned: boolean): Promise<void> {
		const url = repoUrl.trim();
		if (!url) {
			setError(t("setup.sources.repoNeedUrl"));
			return;
		}
		if (!isTauriRuntime()) {
			setRepoAdded({ url, name: url, signed: true, publicKey: null, pluginCount: 0, local: false });
			writeSetupDraft({ sourcesChoice: "repo", sourcesSummary: `repo:${url}` });
			return;
		}
		setBusy("repo");
		setError(null);
		setUnsignedPrompt(false);
		try {
			const repo = await reposAdd(url, confirmUnsigned);
			setRepoAdded(repo);
			writeSetupDraft({ sourcesChoice: "repo", sourcesSummary: `repo:${repo.name}` });
		} catch (cause) {
			if (!confirmUnsigned && ipcCode(cause) === "unsigned_repo") {
				setUnsignedPrompt(true);
				setError(t("setup.sources.repoUnsigned"));
			} else {
				setError(ipcMessage(cause, t("setup.sources.repoError")));
			}
		} finally {
			setBusy(null);
		}
	}

	async function testFeed(): Promise<void> {
		const url = feedUrl.trim();
		if (!url) {
			setError(t("setup.sources.feedNeedUrl"));
			return;
		}
		setBusy("test");
		setError(null);
		setFeedTest(null);
		try {
			if (!isTauriRuntime()) {
				setFeedTest({ ok: true, itemCount: 12, latencyMs: 40, note: null });
				return;
			}
			const result = await sourcesTest(url, feedType);
			setFeedTest(result);
			if (!result.ok) setError(result.note ?? t("setup.sources.feedTestFail"));
		} catch (cause) {
			setError(ipcMessage(cause, t("setup.sources.feedTestFail")));
		} finally {
			setBusy(null);
		}
	}

	async function addFeed(): Promise<void> {
		const url = feedUrl.trim();
		if (!url) {
			setError(t("setup.sources.feedNeedUrl"));
			return;
		}
		setBusy("add");
		setError(null);
		try {
			if (isTauriRuntime()) {
				await sourcesAddFeed(url, feedType, readMode());
			}
			setFeedAdded(true);
			writeSetupDraft({ sourcesChoice: "feed", sourcesSummary: "feed" });
		} catch (cause) {
			setError(ipcMessage(cause, t("setup.sources.feedAddError")));
		} finally {
			setBusy(null);
		}
	}

	async function pickMihon(): Promise<void> {
		setBusy("mihon");
		setError(null);
		setMihonNote(null);
		try {
			if (!isTauriRuntime()) {
				setMihonNote(t("setup.sources.mihonSoon"));
				writeSetupDraft({ sourcesChoice: "mihon", sourcesSummary: "mihon-pending" });
				return;
			}
			const selected = await open({
				multiple: false,
				filters: [{ name: "Mihon / Aniyomi", extensions: ["tachibk", "proto", "gz"] }],
			});
			if (typeof selected !== "string" || selected === "") return;
			// ponytail: F34 `.tachibk` import lands with M11/M01 follow-up — entry is visible now.
			setMihonNote(t("setup.sources.mihonSoon"));
			writeSetupDraft({ sourcesChoice: "mihon", sourcesSummary: "mihon-pending" });
		} catch (cause) {
			setError(ipcMessage(cause, t("setup.sources.mihonError")));
		} finally {
			setBusy(null);
		}
	}

	function changeFeedUrl(value: string): void {
		setFeedUrl(value);
		setFeedTest(null);
		setFeedAdded(false);
	}

	return (
		<div className="flex flex-col gap-5">
			<div>
				<h2 className="font-heading text-[28px] leading-[1.15] font-bold tracking-[-0.02em] text-balance">{t("setup.sources.title")}</h2>
				<p className="mt-2.5 max-w-[42ch] text-[14px] leading-relaxed text-pretty text-muted-foreground">{t("setup.sources.body")}</p>
			</div>

			<SourcesChoiceGrid choice={choice} onPick={pickChoice} />

			{choice === "repo" && (
				<SourcesRepoPanel
					repoUrl={repoUrl}
					onRepoUrlChange={setRepoUrl}
					busy={anyBusy}
					repoBusy={busy === "repo"}
					unsignedPrompt={unsignedPrompt}
					repoAdded={repoAdded}
					onAdd={(confirmUnsigned): void => void addRepo(confirmUnsigned)}
				/>
			)}

			{choice === "feed" && (
				<SourcesFeedPanel
					feedUrl={feedUrl}
					onFeedUrlChange={changeFeedUrl}
					feedType={feedType}
					onFeedTypeChange={setFeedType}
					busy={anyBusy}
					testBusy={busy === "test"}
					addBusy={busy === "add"}
					feedTest={feedTest}
					feedAdded={feedAdded}
					onTest={(): void => void testFeed()}
					onAdd={(): void => void addFeed()}
				/>
			)}

			{choice === "mihon" && (
				<SourcesMihonPanel
					busy={anyBusy}
					mihonBusy={busy === "mihon"}
					mihonNote={mihonNote}
					onPick={(): void => void pickMihon()}
				/>
			)}

			{choice === "skip" && (
				<p className="rounded-2xl border border-dashed border-border/70 bg-foreground/2.5 px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
					{t("setup.sources.skipHint")}
				</p>
			)}

			{error && (
				<p role="alert" className="text-[12.5px] text-destructive">
					{error}
				</p>
			)}

			<LegalNote />
		</div>
	);
}
