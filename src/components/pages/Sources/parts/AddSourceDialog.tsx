import { Content, Description, Dialog, Footer, Header, Title, Close } from "@/components/ui/animated/overlay/dialog/index.tsx";
import {
	sourcesAddFeed,
	sourcesAddLocalRepo,
	sourcesImportManifest,
	sourcesTest,
	sourcesWatchLocal,
	type SourcesTestResult,
} from "@/api/Sources/index.ts";
import { FileJsIcon, FolderOpenIcon, KeyIcon, LinkSimpleIcon, type Icon } from "@phosphor-icons/react";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { isTauriRuntime, cn } from "@/utils/functions/helpers.ts";
import useAutoHeight from "@/utils/hooks/useAutoHeight.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { AnimatePresence, LayoutGroup, m, useReducedMotion } from "motion/react";
import { ipcMessage } from "../utils/index.ts";
import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useRef, useState, type ReactNode } from "react";

import type { Transition } from "motion/react";
import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";

/** Same family as SetupStepShell — interruptible height so RSS ↔ Torznab ↔ Local doesn’t flash a scrollbar. */
const PANEL_HEIGHT_SPRING = { type: "spring", stiffness: 200, damping: 28, mass: 0.95, restDelta: 0.5, restSpeed: 10 } as const satisfies Transition;

type AddKind = "rss" | "torznab" | "local";
type LocalPick = "manifest" | "folder";

type AddSourceDialogProps = {
	open: boolean;
	mode: Mode;
	onOpenChange: (open: boolean) => void;
	onAdded: () => void;
};

type LocalPickTileProps = {
	value: LocalPick;
	selected: boolean;
	disabled: boolean;
	title: string;
	hint: string;
	mark: string;
	Icon: Icon;
	reduceMotion: boolean;
	onSelect: (value: LocalPick) => void;
};

function LocalPickTile({ value, selected, disabled, title, hint, mark, Icon, reduceMotion, onSelect }: LocalPickTileProps): ReactNode {
	return (
		<m.button
			type="button"
			disabled={disabled}
			onClick={(): void => onSelect(value)}
			whileTap={reduceMotion || disabled ? undefined : { scale: 0.98 }}
			transition={{ type: "spring", duration: 0.3, bounce: 0 }}
			className={cn(
				"relative flex min-h-[6.75rem] flex-col items-start gap-3 overflow-hidden rounded-[20px] border px-4 py-3.5 text-left",
				"transition-colors duration-200 ease-out",
				"focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card focus-visible:outline-none",
				selected
					? "border-primary/45 bg-card shadow-[0_0_0_1px_color-mix(in_oklab,var(--primary)_28%,transparent)]"
					: "border-border/60 bg-foreground/[0.02] hover:border-border hover:bg-foreground/[0.04]",
			)}
		>
			<span aria-hidden className="pointer-events-none absolute -right-1 -bottom-3 font-heading text-[2.75rem] leading-none font-bold text-foreground/[0.055] select-none">
				{mark}
			</span>
			<div className="relative flex w-full items-center justify-between gap-2">
				<span
					className={cn(
						"grid size-9 place-items-center rounded-full transition-colors duration-200",
						selected ? "bg-primary text-primary-foreground" : "bg-foreground/[0.07] text-muted-foreground",
					)}
				>
					<Icon className="size-4" weight="bold" aria-hidden />
				</span>
				{selected && (
					<m.span
						layoutId="local-pick-dot"
						className="size-2 rounded-full bg-primary"
						transition={reduceMotion ? { duration: 0.01 } : { type: "spring", duration: 0.35, bounce: 0 }}
					/>
				)}
			</div>
			<div className="relative min-w-0">
				<p className="font-heading text-[16px] leading-tight font-bold tracking-tight text-foreground">{title}</p>
				<p className="mt-1 text-[12.5px] leading-snug text-pretty text-muted-foreground">{hint}</p>
			</div>
		</m.button>
	);
}

/** Normalize `open()` return (string | string[] | null) to one path. */
function pickedPath(selected: string | Array<string> | null): string | null {
	if (typeof selected === "string" && selected !== "") return selected;
	if (Array.isArray(selected) && typeof selected[0] === "string" && selected[0] !== "") return selected[0];
	return null;
}

function isRepoIndexFile(path: string): boolean {
	const name = path.replace(/\\/g, "/").split("/").pop()?.toLowerCase() ?? "";
	return name === "index.min.json" || name === "index.json";
}

function parentDir(path: string): string {
	const normalized = path.replace(/\\/g, "/");
	const cut = normalized.lastIndexOf("/");
	return cut <= 0 ? path : path.slice(0, cut);
}

/**
 * Add RSS, Torznab, or a local plugin (manifest / folder). Matches the Sources add sheet.
 *
 * Trap: optional Name is display-only until add — feeds pass it to `sources_add_feed`. Local has no Test.
 *
 * @example
 * ```tsx
 * <AddSourceDialog open={addOpen} mode={mode} onOpenChange={setAddOpen} onAdded={invalidate} />
 * ```
 */
export default function AddSourceDialog({ open: dialogOpen, mode, onOpenChange, onAdded }: AddSourceDialogProps): ReactNode {
	// Refs
	const heldPanelHeightRef = useRef<number>(0);

	// State
	const [kind, setKind] = useState<AddKind>("rss");
	const [feedMode, setFeedMode] = useState<Mode>(mode);
	const [busy, setBusy] = useState<"test" | "add" | null>(null);
	const [feedTest, setFeedTest] = useState<SourcesTestResult | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [feedUrl, setFeedUrl] = useState<string>("");
	const [apiKey, setApiKey] = useState<string>("");
	const [displayName, setDisplayName] = useState<string>("");
	const [localPick, setLocalPick] = useState<LocalPick>("manifest");
	const [localPath, setLocalPath] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const reduceMotion = useReducedMotion() === true;

	// Constants
	const anyBusy = busy !== null;
	const urlReady = feedUrl.trim().length > 0;
	const localReady = localPath !== null && localPath !== "";
	const panelLayoutKey = `${kind}:${localPick}:${localPath !== null}:${feedTest?.ok === true}:${error !== null}`;
	const kindOptions = [
		{ value: "rss" as const, label: t("sources.add.kindRss") },
		{ value: "torznab" as const, label: t("sources.add.kindTorznab") },
		{ value: "local" as const, label: t("sources.add.kindLocal") },
	];
	const modeOptions = [
		{ value: "anime" as const, label: t("sources.add.modeAnime") },
		{ value: "manga" as const, label: t("sources.add.modeManga") },
	];
	const panelMotion = reduceMotion
		? { initial: false as const, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.01 } }
		: {
				initial: { opacity: 0 },
				animate: { opacity: 1 },
				exit: { opacity: 0 },
				transition: { duration: 0.14 },
			};

	// Dependant Hooks
	const { ref: panelRef, height: panelHeight } = useAutoHeight<HTMLDivElement>([panelLayoutKey], {
		includeParentBox: false,
		includeSelfBox: false,
	});

	// Constants
	const panelTargetHeight = panelHeight > 0 ? panelHeight : heldPanelHeightRef.current;

	// Effects
	useEffect(() => {
		if (panelHeight > 0) heldPanelHeightRef.current = panelHeight;
	}, [panelHeight]);

	// Functions
	function resetFeedback(): void {
		setError(null);
		setFeedTest(null);
	}

	function resetForm(nextMode: Mode = mode): void {
		setKind("rss");
		setFeedMode(nextMode);
		setBusy(null);
		setFeedUrl("");
		setApiKey("");
		setDisplayName("");
		setLocalPick("manifest");
		setLocalPath(null);
		resetFeedback();
	}

	function handleOpenChange(next: boolean): void {
		if (!next) resetForm(mode);
		onOpenChange(next);
	}

	function changeKind(next: AddKind): void {
		setKind(next);
		resetFeedback();
		setLocalPath(null);
	}

	function changeUrl(value: string): void {
		setFeedUrl(value);
		resetFeedback();
	}

	function selectLocalPick(next: LocalPick): void {
		setError(null);
		if (localPick !== next) setLocalPath(null);
		setLocalPick(next);
	}

	async function browseLocal(): Promise<void> {
		setError(null);
		try {
			if (!isTauriRuntime()) {
				setLocalPath(localPick === "manifest" ? "~/Downloads/enten-plugin.json" : "~/Projects/my-plugin");
				return;
			}
			const selected =
				localPick === "manifest"
					? await open({ multiple: false, filters: [{ name: "Plugin manifest", extensions: ["json"] }] })
					: await open({ directory: true, multiple: false });
			const path = pickedPath(selected);
			if (path === null) return;
			setLocalPath(path);
		} catch (cause) {
			setError(ipcMessage(cause, t("sources.add.localError")));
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
			const type = kind === "torznab" ? "torznab" : "rss";
			const result = await sourcesTest(url, type, kind === "torznab" ? apiKey.trim() || undefined : undefined);
			setFeedTest(result);
			if (!result.ok) setError(result.note ?? t("setup.sources.feedTestFail"));
		} catch (cause) {
			setError(ipcMessage(cause, t("setup.sources.feedTestFail")));
		} finally {
			setBusy(null);
		}
	}

	async function submitFeed(): Promise<void> {
		const url = feedUrl.trim();
		if (!url) {
			setError(t("setup.sources.feedNeedUrl"));
			return;
		}
		setBusy("add");
		setError(null);
		try {
			if (isTauriRuntime()) {
				const type = kind === "torznab" ? "torznab" : "rss";
				await sourcesAddFeed(url, type, feedMode, kind === "torznab" ? apiKey.trim() || undefined : undefined, displayName.trim() || undefined);
			}
			onAdded();
			handleOpenChange(false);
		} catch (cause) {
			setError(ipcMessage(cause, t("setup.sources.feedAddError")));
		} finally {
			setBusy(null);
		}
	}

	async function submitLocal(): Promise<void> {
		if (!localPath) {
			setError(t("sources.add.localNeedPick"));
			return;
		}
		setBusy("add");
		setError(null);
		try {
			if (isTauriRuntime()) {
				if (localPick === "manifest" && !isRepoIndexFile(localPath)) {
					await sourcesImportManifest(localPath, feedMode);
				} else {
					const folder = localPick === "manifest" ? parentDir(localPath) : localPath;
					await sourcesAddLocalRepo(folder, true);
					// Best-effort hot reload while writing the plugin; ignore if unavailable.
					try {
						await sourcesWatchLocal(folder, true);
					} catch {
						/* ponytail: watch is desktop/dev; install already succeeded. */
					}
				}
			}
			onAdded();
			handleOpenChange(false);
		} catch (cause) {
			setError(ipcMessage(cause, t("sources.add.localError")));
		} finally {
			setBusy(null);
		}
	}

	const panelBody = (
		<>
			<div className="flex flex-col items-start gap-3.5">
				<Segmented size="md" value={kind} options={kindOptions} aria-label={t("sources.add.kind")} onValueChange={changeKind} className="self-start" />
				<Segmented size="sm" value={feedMode} options={modeOptions} aria-label={t("sources.add.mode")} onValueChange={setFeedMode} className="self-start" />
			</div>

			<AnimatePresence mode="wait" initial={false}>
				{kind === "local" ? (
					<m.div key="local" {...panelMotion} className="flex flex-col gap-4">
						<section className="relative overflow-hidden rounded-[22px] border border-border/70 bg-foreground/[0.02] p-3">
							<span
								aria-hidden
								className="pointer-events-none absolute -right-2 -bottom-6 font-heading text-[6rem] leading-none font-bold text-foreground/[0.04] select-none"
							>
								装
							</span>
							<LayoutGroup id="local-pick">
								<div className="relative grid grid-cols-1 gap-2.5 sm:grid-cols-2">
									<LocalPickTile
										value="manifest"
										selected={localPick === "manifest"}
										disabled={anyBusy}
										title={t("sources.add.local.manifest")}
										hint={t("sources.add.local.manifestHint")}
										mark={t("sources.add.local.manifestMark")}
										Icon={FileJsIcon}
										reduceMotion={reduceMotion}
										onSelect={selectLocalPick}
									/>
									<LocalPickTile
										value="folder"
										selected={localPick === "folder"}
										disabled={anyBusy}
										title={t("sources.add.local.folder")}
										hint={t("sources.add.local.folderHint")}
										mark={t("sources.add.local.folderMark")}
										Icon={FolderOpenIcon}
										reduceMotion={reduceMotion}
										onSelect={selectLocalPick}
									/>
								</div>
							</LayoutGroup>
						</section>

						<div className="flex flex-col gap-2.5">
							<div className="flex items-end gap-2.5">
								<Input
									value={localPath ?? ""}
									autoComplete="off"
									spellCheck={false}
									radius="lg"
									size="lg"
									labelPlacement="outside-top"
									onValueChange={(value: string): void => {
										setError(null);
										setLocalPath(value.trim() === "" ? null : value);
									}}
									label={t("sources.add.local.path")}
									placeholder={t(localPick === "manifest" ? "sources.add.local.pathPlaceholder.manifest" : "sources.add.local.pathPlaceholder.folder")}
									startContent={
										localPick === "folder" ? (
											<FolderOpenIcon className="size-4 shrink-0 text-muted-foreground" weight="bold" />
										) : (
											<FileJsIcon className="size-4 shrink-0 text-muted-foreground" weight="bold" />
										)
									}
									className="min-w-0 flex-1 font-mono text-[12.5px] **:data-[slot=input]:truncate"
								/>
								<Button
									type="button"
									variant="secondary"
									size="lg"
									disabled={anyBusy}
									className="h-11 shrink-0 rounded-full px-4"
									onClick={(): void => void browseLocal()}
								>
									<FolderOpenIcon className="size-4" weight="duotone" aria-hidden />
									{t("sources.add.local.browse")}
								</Button>
							</div>
							{localPath ? (
								<div className="rounded-[16px] border border-border/60 bg-card/60 px-3.5 py-3">
									<p className="flex items-center gap-2 text-[13px] font-medium text-foreground">
										<span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
										{t("sources.add.local.previewReady")}
									</p>
									<p className="mt-1 text-[12px] leading-snug text-muted-foreground">{t("sources.add.local.signature")}</p>
								</div>
							) : (
								<p className="text-[12.5px] leading-relaxed text-muted-foreground">{t("sources.add.local.idle")}</p>
							)}
						</div>
					</m.div>
				) : (
					<m.div key={kind} {...panelMotion} className="flex flex-col gap-5">
						<Input
							value={feedUrl}
							autoComplete="off"
							spellCheck={false}
							radius="lg"
							size="lg"
							labelPlacement="outside-top"
							onValueChange={changeUrl}
							label={kind === "torznab" ? t("sources.add.torznabUrl") : t("sources.add.feedUrl")}
							placeholder={kind === "torznab" ? t("sources.add.torznabPlaceholder") : t("sources.add.feedPlaceholder")}
							startContent={<LinkSimpleIcon className="size-4 shrink-0 text-muted-foreground" weight="bold" />}
						/>
						{kind === "torznab" && (
							<Input
								value={apiKey}
								autoComplete="off"
								spellCheck={false}
								radius="lg"
								size="lg"
								type="password"
								labelPlacement="outside-top"
								onValueChange={setApiKey}
								label={t("sources.add.apiKey")}
								placeholder={t("sources.add.apiKeyPlaceholder")}
								description={t("sources.add.apiKeyHint")}
								startContent={<KeyIcon className="size-4 shrink-0 text-muted-foreground" weight="bold" />}
							/>
						)}
						<Input
							value={displayName}
							autoComplete="off"
							spellCheck={false}
							radius="lg"
							size="lg"
							labelPlacement="outside-top"
							onValueChange={setDisplayName}
							label={t("sources.add.name")}
							placeholder={t("sources.add.namePlaceholder")}
						/>
						{feedTest?.ok && (
							<p role="status" className="text-[13px] leading-relaxed text-foreground">
								{t("setup.sources.feedTestOk", { count: feedTest.itemCount, ms: feedTest.latencyMs })}
							</p>
						)}
					</m.div>
				)}
			</AnimatePresence>

			{error && (
				<p role="alert" className="text-[12.5px] text-destructive">
					{error}
				</p>
			)}
		</>
	);

	return (
		<Dialog open={dialogOpen} onOpenChange={handleOpenChange}>
			<Content
				open={dialogOpen}
				onOpenChange={handleOpenChange}
				position="center"
				size="xl"
				showCloseButton
				dismissible
				backdrop="blur"
				// Shell clips; the body below scrolls so kind-height springs never flash a gutter on the card.
				className="flex max-h-[min(90dvh,720px)] min-h-0 flex-col overflow-hidden"
			>
				<Header className="shrink-0 gap-0">
					<Title className="font-heading text-[28px] leading-[1.1] font-bold tracking-tight text-balance text-foreground">{t("sources.add.title")}</Title>
					{/* Full header width — same run as the title, not a short hero measure. */}
					<Description className="mt-3 mb-4 w-full text-[15px] leading-relaxed text-pretty text-muted-foreground">
						{kind === "local" ? t("sources.add.local.body") : t("sources.add.body")}
					</Description>
				</Header>

				<div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
					{reduceMotion ? (
						<div className="flex flex-col gap-6 px-1 py-1">{panelBody}</div>
					) : (
						<m.div
							// Measured accordion — real height so kind switches don’t flash a scrollbar gutter.
							// react-doctor-disable-next-line react-doctor/no-layout-property-animation
							animate={{ height: panelTargetHeight > 0 ? panelTargetHeight : "auto" }}
							transition={{ height: PANEL_HEIGHT_SPRING }}
							className="w-full overflow-hidden"
							initial={false}
						>
							<div ref={panelRef} className="flex flex-col gap-6 px-1 py-1">
								{panelBody}
							</div>
						</m.div>
					)}
				</div>

				<Footer className="shrink-0 items-center justify-between gap-3 pt-7">
					{kind === "local" ? (
						<>
							<Close
								render={
									<Button type="button" variant="ghost" className="rounded-full px-3">
										{t("sources.add.cancel")}
									</Button>
								}
							/>
							<Button type="button" size="lg" disabled={anyBusy || !localReady} className="h-11 rounded-full px-6" onClick={(): void => void submitLocal()}>
								{busy === "add" ? t("sources.add.localBusy") : t("sources.add.localInstall")}
							</Button>
						</>
					) : (
						<>
							<Button type="button" variant="secondary" disabled={anyBusy || !urlReady} className="rounded-full" onClick={(): void => void testFeed()}>
								{busy === "test" ? t("setup.sources.feedTesting") : t("setup.sources.feedTest")}
							</Button>
							<div className="flex items-center gap-2">
								<Close
									render={
										<Button type="button" variant="ghost" className="rounded-full px-3">
											{t("sources.add.cancel")}
										</Button>
									}
								/>
								<Button
									type="button"
									size="lg"
									disabled={anyBusy || !urlReady || (feedTest !== null && !feedTest.ok)}
									className="h-11 rounded-full px-6"
									onClick={(): void => void submitFeed()}
								>
									{busy === "add" ? t("setup.sources.feedAdding") : t("sources.add.submit")}
								</Button>
							</div>
						</>
					)}
				</Footer>
			</Content>
		</Dialog>
	);
}
