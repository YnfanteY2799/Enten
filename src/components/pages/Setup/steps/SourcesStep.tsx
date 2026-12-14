import {
	readSetupDraft,
	writeSetupDraft,
	type SetupSourcesChoice,
} from "@/components/pages/Setup/utils/setup.ts";
import { readMode } from "@/components/providers/MainAppProvider/utils/layoutMode.ts";
import LegalNote from "@/components/pages/Sources/parts/LegalNote.tsx";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { CheckIcon, FloppyDiskIcon, GlobeHemisphereEastIcon, LinkSimpleIcon, SkipForwardIcon } from "@phosphor-icons/react";
import { isTauriRuntime, cn } from "@/utils/functions/helpers.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { open } from "@tauri-apps/plugin-dialog";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { invoke } from "@tauri-apps/api/core";
import { useState, type ReactNode } from "react";

type SourcesStepProps = {
	/** Deep link from Welcome "Import my list" (`?src=mihon`). */
	initialChoice?: SetupSourcesChoice;
};

type ChoiceOption = {
	value: SetupSourcesChoice;
	mark: string;
	titleKey: string;
	bodyKey: string;
	Icon: typeof GlobeHemisphereEastIcon;
};

type FeedType = "rss" | "torznab";

type TestResult = {
	ok: boolean;
	itemCount: number;
	latencyMs: number;
	note?: string | null;
};

type RepoResult = {
	name: string;
	signed: boolean;
	pluginCount: number;
};

const CHOICES: ReadonlyArray<ChoiceOption> = [
	{
		value: "repo",
		mark: "庫",
		titleKey: "setup.sources.repo",
		bodyKey: "setup.sources.repoBody",
		Icon: GlobeHemisphereEastIcon,
	},
	{
		value: "feed",
		mark: "線",
		titleKey: "setup.sources.feed",
		bodyKey: "setup.sources.feedBody",
		Icon: LinkSimpleIcon,
	},
	{
		value: "mihon",
		mark: "移",
		titleKey: "setup.sources.mihon",
		bodyKey: "setup.sources.mihonBody",
		Icon: FloppyDiskIcon,
	},
	{
		value: "skip",
		mark: "後",
		titleKey: "setup.sources.skip",
		bodyKey: "setup.sources.skipBody",
		Icon: SkipForwardIcon,
	},
];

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
	const [repoUrl, setRepoUrl] = useState<string>("");
	const [feedUrl, setFeedUrl] = useState<string>("");
	const [feedType, setFeedType] = useState<FeedType>("rss");
	const [busy, setBusy] = useState<"repo" | "test" | "add" | "mihon" | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [repoAdded, setRepoAdded] = useState<RepoResult | null>(null);
	const [feedTest, setFeedTest] = useState<TestResult | null>(null);
	const [feedAdded, setFeedAdded] = useState<boolean>(false);
	const [unsignedPrompt, setUnsignedPrompt] = useState<boolean>(false);
	const [mihonNote, setMihonNote] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());

	// Functions
	function pickChoice(next: SetupSourcesChoice): void {
		setChoice(next);
		setError(null);
		writeSetupDraft({
			sourcesChoice: next,
			sourcesSummary:
				next === "skip"
					? "skip"
					: next === "repo" && repoAdded
						? `repo:${repoAdded.name}`
						: next === "feed" && feedAdded
							? "feed"
							: next,
		});
	}

	async function addRepo(confirmUnsigned: boolean): Promise<void> {
		const url = repoUrl.trim();
		if (!url) {
			setError(t("setup.sources.repoNeedUrl"));
			return;
		}
		if (!isTauriRuntime()) {
			setRepoAdded({ name: url, signed: true, pluginCount: 0 });
			writeSetupDraft({ sourcesChoice: "repo", sourcesSummary: `repo:${url}` });
			return;
		}
		setBusy("repo");
		setError(null);
		setUnsignedPrompt(false);
		try {
			const repo = await invoke<RepoResult>("repos_add", { url, confirmUnsigned });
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
			const result = await invoke<TestResult>("sources_test", { url, type: feedType });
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
				await invoke("sources_add_feed", { url, type: feedType, mode: readMode() });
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

	return (
		<div className="flex flex-col gap-5">
			<div>
				<h2 className="font-heading text-[28px] leading-[1.15] font-bold tracking-[-0.02em] text-balance">{t("setup.sources.title")}</h2>
				<p className="mt-2.5 max-w-[42ch] text-[14px] leading-relaxed text-pretty text-muted-foreground">{t("setup.sources.body")}</p>
			</div>

			<fieldset className="m-0 grid grid-cols-2 gap-2.5 border-0 p-0">
				<legend className="sr-only">{t("setup.sources.title")}</legend>
				{CHOICES.map((option) => {
					const selected = choice === option.value;
					const Icon = option.Icon;
					return (
						<label
							key={option.value}
							className={cn(
								"relative flex min-h-32 cursor-pointer flex-col items-start overflow-hidden rounded-2xl border p-3.5 text-left",
								"transition-colors duration-200 ease-out",
								"has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-card has-focus-visible:outline-none",
								selected
									? "border-primary/40 bg-primary/8 shadow-[0_0_0_1px_color-mix(in_oklab,var(--primary)_35%,transparent)]"
									: "border-border/70 bg-foreground/2.5 hover:border-border hover:bg-foreground/4",
							)}
						>
							<input
								type="radio"
								name="setup-sources-choice"
								value={option.value}
								checked={selected}
								onChange={(): void => pickChoice(option.value)}
								className="sr-only"
							/>
							<span aria-hidden className="pointer-events-none absolute -right-1 -bottom-3 font-heading text-[3.75rem] leading-none font-bold text-foreground/6 select-none">
								{option.mark}
							</span>
							<AnimatePresence initial={false}>
								{selected && (
									<m.span
										key="check"
										initial={reduce ? false : { opacity: 0, scale: 0.25 }}
										animate={{ opacity: 1, scale: 1 }}
										exit={reduce ? undefined : { opacity: 0, scale: 0.25 }}
										transition={{ type: "spring", duration: 0.28, bounce: 0 }}
										className="absolute top-2.5 right-2.5 z-10 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground"
									>
										<CheckIcon size={12} weight="bold" aria-hidden />
									</m.span>
								)}
							</AnimatePresence>
							<span
								className={cn(
									"relative flex size-8 items-center justify-center rounded-full",
									selected ? "bg-primary text-primary-foreground" : "bg-foreground/7 text-muted-foreground",
								)}
							>
								<Icon size={16} weight={selected ? "fill" : "duotone"} aria-hidden />
							</span>
							<span className="relative mt-auto pt-4">
								<span className="block text-[13.5px] leading-none font-semibold">{t(option.titleKey)}</span>
								<span className="mt-1.5 block text-[12px] leading-snug text-pretty text-muted-foreground">{t(option.bodyKey)}</span>
							</span>
						</label>
					);
				})}
			</fieldset>

			{choice === "repo" && (
				<div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-foreground/2.5 p-4">
					<Input
						label={t("setup.sources.repoUrl")}
						labelPlacement="outside-top"
						value={repoUrl}
						onValueChange={setRepoUrl}
						placeholder="https://…"
						autoComplete="off"
						spellCheck={false}
					/>
					<div className="flex flex-wrap gap-2">
						<Button type="button" disabled={busy !== null} onClick={(): void => void addRepo(false)}>
							{busy === "repo" ? t("setup.sources.repoBusy") : t("setup.sources.repoAdd")}
						</Button>
						{unsignedPrompt && (
							<Button type="button" variant="secondary" disabled={busy !== null} onClick={(): void => void addRepo(true)}>
								{t("setup.sources.repoConfirmUnsigned")}
							</Button>
						)}
					</div>
					{repoAdded && (
						<p role="status" className="text-[13px] text-foreground">
							{t("setup.sources.repoAdded", {
								name: repoAdded.name,
								signed: repoAdded.signed ? t("setup.sources.signed") : t("setup.sources.unsigned"),
								count: repoAdded.pluginCount,
							})}
						</p>
					)}
				</div>
			)}

			{choice === "feed" && (
				<div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-foreground/2.5 p-4">
					<Input
						label={t("setup.sources.feedUrl")}
						labelPlacement="outside-top"
						value={feedUrl}
						onValueChange={(value): void => {
							setFeedUrl(value);
							setFeedTest(null);
							setFeedAdded(false);
						}}
						placeholder="https://…"
						autoComplete="off"
						spellCheck={false}
					/>
					<div className="flex items-center justify-between gap-3">
						<p id="setup-feed-type" className="text-[13px] text-muted-foreground">
							{t("setup.sources.feedType")}
						</p>
						<Segmented
							size="sm"
							value={feedType}
							aria-labelledby="setup-feed-type"
							onValueChange={(next): void => setFeedType(next)}
							options={[
								{ value: "rss", label: "RSS" },
								{ value: "torznab", label: "Torznab" },
							]}
						/>
					</div>
					<div className="flex flex-wrap gap-2">
						<Button type="button" variant="secondary" disabled={busy !== null} onClick={(): void => void testFeed()}>
							{busy === "test" ? t("setup.sources.feedTesting") : t("setup.sources.feedTest")}
						</Button>
						<Button type="button" disabled={busy !== null || (feedTest !== null && !feedTest.ok)} onClick={(): void => void addFeed()}>
							{busy === "add" ? t("setup.sources.feedAdding") : t("setup.sources.feedAdd")}
						</Button>
					</div>
					{feedTest && (
						<p role="status" className={cn("text-[13px]", feedTest.ok ? "text-foreground" : "text-destructive")}>
							{feedTest.ok
								? t("setup.sources.feedTestOk", { count: feedTest.itemCount, ms: feedTest.latencyMs })
								: (feedTest.note ?? t("setup.sources.feedTestFail"))}
						</p>
					)}
					{feedAdded && (
						<p role="status" className="text-[13px] text-foreground">
							{t("setup.sources.feedAdded")}
						</p>
					)}
				</div>
			)}

			{choice === "mihon" && (
				<div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-foreground/2.5 p-4">
					<p className="text-[13px] leading-relaxed text-muted-foreground">{t("setup.sources.mihonHint")}</p>
					<Button type="button" disabled={busy !== null} onClick={(): void => void pickMihon()}>
						{busy === "mihon" ? t("setup.sources.mihonBusy") : t("setup.sources.mihonPick")}
					</Button>
					{mihonNote && (
						<p role="status" className="text-[13px] text-muted-foreground">
							{mihonNote}
						</p>
					)}
				</div>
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
