import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { sourcesPrefsOptions, sourcesSetPrefs, type Source, type SourceHealthSnapshot, type SourcePrefs } from "@/api/Sources/index.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import FormError from "@/components/ui/FormError.tsx";
import { useState, type ReactNode } from "react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { cn, ipcMessage, isTauriRuntime, sourceMonogram } from "@/utils/functions/helpers.ts";
import SourceSheetTrySearch from "./SourceSheetTrySearch.tsx";
import { addsNothing, checkedWhen, languageName, sourceTone } from "../utils/index.ts";
import SourceSheetPrefs from "./SourceSheetPrefs.tsx";
import SourceSheetStatus from "./SourceSheetStatus.tsx";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import SourceMonogram from "./SourceMonogram.tsx";
import SourceSheetQueue from "./SourceSheetQueue.tsx";
import SourceSheetKey from "./SourceSheetKey.tsx";
import SourceSheetIneligible from "./SourceSheetIneligible.tsx";
import SourceSheetPermissions from "./SourceSheetPermissions.tsx";

type SourceSheetProps = {
	busy: boolean;
	onTest: () => void;
	onRemove: () => void;
	source: Source | null;
	health: SourceHealthSnapshot | null;
	onPrefsSaved?: () => void;
	onOpenChange: (open: boolean) => void;
	/** `untilItAnswers` rests it only until the schedule finds it answering again. */
	onEnabledChange: (enabled: boolean, untilItAnswers?: boolean) => void;
	/** A key was stored or taken away: the source has to be read again. */
	onKeyChanged?: () => void;
	/** F87: opens Move titles from this source. */
	onMoveTitles?: () => void;
	/** *In the queue*: its 1-based place in Search's order, of how many. Leave out to hide the section. */
	queue?: { position: number; total: number };
	onAskFirst?: () => void;
	onMove?: (direction: -1 | 1) => void;
};

const TYPE_LABEL: Record<Source["type"], string> = { rss: "RSS", torznab: "Torznab", json: "JSON", html: "HTML", wasm: "WASM" };

const MODE_LABEL: Record<Source["mode"], string> = { anime: "Anime", manga: "Manga", both: "Both" };

const DEFAULT_PREFS: SourcePrefs = {
	pin: false,
	useFor: "both",
	lang: "any",
	quality: "any",
	groups: [],
	allowNsfw: false,
	rateRps: null,
	trustedOnly: false,
	minSeeders: 0,
	categories: [],
};

function Chip({ children }: { children: ReactNode }): ReactNode {
	return (
		<span className="inline-flex h-7 items-center rounded-full bg-foreground/5 px-3 text-[12px] font-medium text-foreground/70 ring-1 ring-border/55">
			{children}
		</span>
	);
}

/**
 * Per-source right sheet: status, try-search, its place in the queue, prefs, what it may do, titles, remove.
 * Prefs save on each change.
 *
 * @example
 * ```tsx
 * <SourceSheet source={selected} busy={false} health={null} onOpenChange={close} onTest={test} onRemove={remove} onEnabledChange={setOn} />
 * ```
 */
export default function SourceSheet(props: SourceSheetProps): ReactNode {
	// Props
	const { source, busy, health, onOpenChange, onTest, onRemove, onEnabledChange, onPrefsSaved, onKeyChanged, onMoveTitles, queue, onAskFirst, onMove } = props;

	// State
	const [prefsBusy, setPrefsBusy] = useState<boolean>(false);
	const [demoPrefs, setDemoPrefs] = useState<SourcePrefs>(DEFAULT_PREFS);
	const [prefsError, setPrefsError] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const { locale } = useIntl();
	const { mode } = useLayout();
	const { value: privacy } = useSettingsSlice("security");
	const scheduled = useSettingsSlice("sources").value.checkEvery !== "never";
	const sourceId = source?.id ?? "";
	const queryClient = useQueryClient();
	const { data: remotePrefs } = useQuery({ ...sourcesPrefsOptions(sourceId), enabled: isTauriRuntime() && sourceId.length > 0 });

	// Constants — prefs come from the query (or demo state); parent keys this sheet by source id.
	const open = source !== null;
	const locked = busy || prefsBusy;
	const prefs = isTauriRuntime() ? (remotePrefs ?? DEFAULT_PREFS) : demoPrefs;
	/** Offered while it is resting and did not answer last: one that answers would be back at the next check. */
	const mayComeBack = source !== null && !source.enabled && (source.waitsToAnswer || source.health === "failing" || health?.lastOk === false);
	/** The source's own language (its manifest), not the *Language* preference below. */
	const langChip = source?.lang ? (languageName(source.lang, locale) ?? t("sources.lang.multi")) : null;

	// Functions
	async function savePrefs(next: SourcePrefs): Promise<void> {
		if (!isTauriRuntime()) {
			setDemoPrefs(next);
			return;
		}
		if (!source) return;
		setPrefsBusy(true);
		setPrefsError(null);
		const { queryKey } = sourcesPrefsOptions(source.id);
		queryClient.setQueryData(queryKey, next);
		try {
			const saved = await sourcesSetPrefs(source.id, next);
			queryClient.setQueryData(queryKey, saved);
			void queryClient.invalidateQueries({ queryKey });
			onPrefsSaved?.();
		} catch (cause) {
			void queryClient.invalidateQueries({ queryKey });
			setPrefsError(ipcMessage(cause, t("sources.sheet.prefs.saveError")));
		} finally {
			setPrefsBusy(false);
		}
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="lg"
				open={open}
				dismissible
				backdrop="blur"
				showCloseButton
				position="right"
				onOpenChange={onOpenChange}
				className="flex max-h-dvh flex-col"
			>
				{source && (
					<>
						<Header className="gap-4 pb-5">
							<div className="flex min-w-0 items-center gap-3.5 pe-8">
								<SourceMonogram label={sourceMonogram(source.name)} tone={sourceTone(source)} size="lg" />
								<div className="flex min-w-0 flex-1 flex-col justify-center gap-2.5">
									<Title className="font-heading text-[24px] leading-none font-bold tracking-tight">{source.name}</Title>
									<Description className="sr-only">
										{TYPE_LABEL[source.type]} · {MODE_LABEL[source.mode]}
										{source.repoUrl ? ` · ${source.repoUrl}` : ""}
									</Description>
									<div className="flex flex-wrap gap-1.5">
										<Chip>{TYPE_LABEL[source.type]}</Chip>
										{langChip && <Chip>{langChip}</Chip>}
										<Chip>{MODE_LABEL[source.mode]}</Chip>
										{source.version && <Chip>v{source.version}</Chip>}
										{source.nsfw && <Chip>18+</Chip>}
										{source.unsigned && <Chip>{t("setup.sources.unsigned")}</Chip>}
									</div>
								</div>
							</div>
						</Header>
						<div className="flex min-h-0 min-w-0 flex-1 flex-col gap-6 overflow-y-auto px-1 pt-2 pb-3">
							{source.ineligible && (
								<SourceSheetIneligible
									reason={source.ineligible}
									// Saving sends every preference, so it waits for the stored ones.
									disabled={locked || (isTauriRuntime() && remotePrefs === undefined)}
									onAllow={(): void => void savePrefs({ ...prefs, allowNsfw: true })}
								/>
							)}
							<SourceSheetStatus source={source} busy={busy} health={health} onCheck={onTest} />

							{source.keys.map((field) => (
								<SourceSheetKey
									key={field.key}
									source={source}
									field={field}
									disabled={locked}
									refused={field.set && health?.lastOk === false && health.lastReason?.kind === "badKey"}
									onForgotten={(): void => onKeyChanged?.()}
									onSaved={(): void => {
										onKeyChanged?.();
										onTest();
									}}
								/>
							))}

							{/* It would show what the filter hides; Rust refuses it as well. */}
							{!source.ineligible && <SourceSheetTrySearch sourceId={source.id} disabled={locked} />}

							<section data-test="sheet-found">
								<div className="text-[14px] font-medium">{t("sources.sheet.found")}</div>
								<p className="text-[12.5px] text-muted-foreground">
									{t("sources.sheet.foundHint", { count: source.foundCount, when: source.foundAt ? checkedWhen(source.foundAt, t) : "" })}
								</p>
								{source.searchesCompared > 0 && (
									<p className={cn("text-[12.5px]", addsNothing(source) ? "text-amber-800 dark:text-amber-400" : "text-muted-foreground")}>
										{t("sources.sheet.adds", { added: source.searchesAdded, compared: source.searchesCompared })}
									</p>
								)}
							</section>

							{queue && queue.total > 1 && (
								<SourceSheetQueue
									position={queue.position}
									total={queue.total}
									disabled={locked}
									onAskFirst={(): void => onAskFirst?.()}
									onMoveUp={(): void => onMove?.(-1)}
									onMoveDown={(): void => onMove?.(1)}
								/>
							)}

							<section className="flex items-center justify-between gap-3">
								<div>
									<div className="text-[14px] font-medium">{t("sources.sheet.use")}</div>
									<p className="text-[12.5px] text-muted-foreground">{t("sources.sheet.useHint")}</p>
								</div>
								<Switch
									checked={source.enabled}
									disabled={locked}
									ariaLabel={t("sources.sheet.use")}
									onCheckedChange={(enabled): void => onEnabledChange(enabled)}
								/>
							</section>
							{mayComeBack && (
								<section className="-mt-2 flex items-center justify-between gap-3" data-test="sheet-comes-back">
									<div>
										<div className="text-[14px] font-medium">{t("sources.sheet.comesBack")}</div>
										<p className="text-[12.5px] text-muted-foreground">{t(scheduled ? "sources.sheet.comesBackHint" : "sources.sheet.comesBackNever")}</p>
									</div>
									<Switch
										checked={source.waitsToAnswer}
										disabled={locked || (!scheduled && !source.waitsToAnswer)}
										ariaLabel={t("sources.sheet.comesBack")}
										onCheckedChange={(waits): void => onEnabledChange(false, waits)}
									/>
								</section>
							)}

							<SourceSheetPrefs prefs={prefs} mode={mode} hide18={privacy.hide18} disabled={locked} onChange={(next): void => void savePrefs(next)} />
							<FormError>{prefsError}</FormError>
							<SourceSheetPermissions source={source} />
							<section className="flex items-center justify-between gap-3" data-test="sheet-titles">
								<div>
									<div className="text-[14px] font-medium">{t("sources.sheet.titles")}</div>
									<p className="text-[12.5px] text-muted-foreground">{t("sources.sheet.titlesHint", { count: source.titleCount })}</p>
								</div>
								<Button type="button" size="sm" variant="outline" disabled={locked || !onMoveTitles} className="shrink-0 rounded-full" onClick={onMoveTitles}>
									{t("sources.move.open")}
								</Button>
							</section>
						</div>
						<Footer className="justify-between">
							<Button type="button" variant="ghost" disabled={locked} className="rounded-full text-destructive" onClick={onRemove}>
								{t("sources.sheet.remove")}
							</Button>
							<Button type="button" className="rounded-full" onClick={(): void => onOpenChange(false)}>
								{t("sources.sheet.done")}
							</Button>
						</Footer>
					</>
				)}
			</Content>
		</Dialog>
	);
}
