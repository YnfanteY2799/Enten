import { Content, Dialog, Footer } from "@/components/ui/animated/overlay/dialog/index.tsx";
import type { Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import FormError from "@/components/ui/FormError.tsx";
import type { ReactNode } from "react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import SourceSheetTrySearch from "./SourceSheetTrySearch.tsx";
import { addsNothing, checkedWhen } from "../utils/index.ts";
import SourceSheetPrefs from "./SourceSheetPrefs.tsx";
import SourceSheetStatus from "./SourceSheetStatus.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SourceSheetQueue from "./SourceSheetQueue.tsx";
import SourceSheetKey from "./SourceSheetKey.tsx";
import SourceSheetIneligible from "./SourceSheetIneligible.tsx";
import SourceSheetPermissions from "./SourceSheetPermissions.tsx";
import useSourcePrefs from "../utils/useSourcePrefs.ts";
import SourceSheetHead from "./SourceSheetHead.tsx";
import SourceSheetComesBack from "./SourceSheetComesBack.tsx";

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

/** How many releases came from it, and what it adds to the other sources. */
function FoundCounts({ source }: { source: Source }): ReactNode {
	// Hooks
	const t = useT();

	return (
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

	// Hooks
	const t = useT();
	const { mode } = useLayout();
	const { value: privacy } = useSettingsSlice("security");
	const { prefs, ready, busy: prefsBusy, error: prefsError, save: savePrefs } = useSourcePrefs(source, onPrefsSaved);

	// Constants — the parent keys this sheet by source id, so what it holds starts afresh.
	const open = source !== null;
	const locked = busy || prefsBusy;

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
						<SourceSheetHead source={source} />
						<div className="flex min-h-0 min-w-0 flex-1 flex-col gap-6 overflow-y-auto px-1 pt-2 pb-3">
							{source.ineligible && (
								<SourceSheetIneligible
									reason={source.ineligible}
									disabled={locked || !ready}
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

							<FoundCounts source={source} />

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
							<SourceSheetComesBack source={source} health={health} disabled={locked} onChange={(waits): void => onEnabledChange(false, waits)} />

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
