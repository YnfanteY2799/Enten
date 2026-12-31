import { readSetupDraft, writeSetupDraft, type SetupSourcesChoice } from "@/components/pages/Setup/utils/setup.ts";
import SetupStepHeader from "@/components/pages/Setup/parts/SetupStepHeader.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { readMode } from "@/utils/uiPrefs.ts";
import SourcesChoiceGrid from "@/components/pages/Setup/parts/SourcesChoiceGrid.tsx";
import SourcesRepoPanel from "@/components/pages/Setup/parts/SourcesRepoPanel.tsx";
import SourcesFeedPanel from "@/components/pages/Setup/parts/SourcesFeedPanel.tsx";
import SourcesMihonPanel from "@/components/pages/Setup/parts/SourcesMihonPanel.tsx";
import TrackerChoice from "@/components/pages/Setup/parts/TrackerChoice.tsx";
import LegalNote from "@/components/ui/LegalNote.tsx";
import { reposAdd, type RepoAddResult, type SourcesFeedType } from "@/api/Sources/index.ts";
import { ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import useFeedForm from "@/utils/hooks/useFeedForm.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState, type ReactNode } from "react";
import { open } from "@tauri-apps/plugin-dialog";

/** Deep link from Welcome "Import my list" (`?src=mihon`). */
type SourcesStepProps = { initialChoice?: SetupSourcesChoice };

/**
 * Setup step 5 — optional sources (F16): repository, feed (+ Test), Mihon import stub, or skip. Below them, who tells Enten about series.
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
	const [busy, setBusy] = useState<"repo" | "mihon" | null>(null);
	const [unsignedPrompt, setUnsignedPrompt] = useState<boolean>(false);
	const [repoAdded, setRepoAdded] = useState<RepoAddResult | null>(null);
	const [mihonNote, setMihonNote] = useState<string | null>(null);
	const [feedAdded, setFeedAdded] = useState<boolean>(false);
	const [feedType, setFeedType] = useState<SourcesFeedType>("rss");
	const [error, setError] = useState<string | null>(null);
	const [repoUrl, setRepoUrl] = useState<string>("");

	// Hooks
	const t = useT();
	const feed = useFeedForm({ type: feedType, mode: readMode(), onAdded: onFeedAdded });

	// Constants
	const anyBusy = busy !== null || feed.busy !== null;

	// Functions
	function pickChoice(next: SetupSourcesChoice): void {
		setChoice(next);
		setError(null);
		feed.clearError();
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
			setRepoAdded({ url, name: url, signed: true, publicKey: null, pluginCount: 0, local: false, fetchedAt: null, autoUpdate: null });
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

	function onFeedAdded(): void {
		setFeedAdded(true);
		writeSetupDraft({ sourcesChoice: "feed", sourcesSummary: "feed" });
	}

	function changeFeedUrl(value: string): void {
		feed.changeUrl(value);
		setFeedAdded(false);
	}

	function changeFeedType(next: SourcesFeedType): void {
		setFeedType(next);
		feed.clearFeedback();
		setFeedAdded(false);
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

	return (
		<div className="flex flex-col gap-5">
			<SetupStepHeader title={t("setup.sources.title")} body={t("setup.sources.body")} />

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
				<SourcesFeedPanel feed={feed} type={feedType} busy={anyBusy} added={feedAdded} onUrlChange={changeFeedUrl} onTypeChange={changeFeedType} />
			)}

			{choice === "mihon" && <SourcesMihonPanel busy={anyBusy} mihonBusy={busy === "mihon"} mihonNote={mihonNote} onPick={(): void => void pickMihon()} />}

			{choice === "skip" && (
				<p className="rounded-2xl border border-dashed border-border/70 bg-foreground/2.5 px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
					{t("setup.sources.skipHint")}
				</p>
			)}

			<FormError>{choice === "feed" ? feed.error : error}</FormError>

			<LegalNote />

			<TrackerChoice />
		</div>
	);
}
