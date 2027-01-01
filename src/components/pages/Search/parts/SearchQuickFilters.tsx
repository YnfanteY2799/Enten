import { ArrowCounterClockwiseIcon, BookmarkSimpleIcon, ClosedCaptioningIcon, FunnelSimpleIcon, SpeakerHighIcon } from "@phosphor-icons/react";
import { batchesFromKind, kindFromBatches, type SearchKind, type SearchSort } from "../utils/index.ts";
import { AUDIO_FILTERS, SUBS_FILTERS, type SearchFilters } from "@/api/Search/index.ts";
import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn, sourceMonogram } from "@/utils/functions/helpers.ts";
import Select from "@/components/ui/Select.tsx";
import SourcePicker, { SOURCE_TILE } from "./SourcePicker.tsx";
import GetFromSwitch from "./GetFromSwitch.tsx";
import LeaveOut from "./LeaveOut.tsx";

import type { Source } from "@/api/Sources/index.ts";
import type { Mode } from "@/types/common.ts";

type SearchQuickFiltersProps = {
	mode: Mode;
	filters: SearchFilters;
	sort: SearchSort;
	sources: ReadonlyArray<Source>;
	/** Ids of the sources to ask. Empty = all. */
	sourceFilter: ReadonlyArray<string>;
	onChange: (next: SearchFilters) => void;
	onSortChange: (sort: SearchSort) => void;
	onSourcesChange: (next: Array<string>) => void;
	/** How many filters differ from the defaults. Above 0 shows *Reset (n)* (D-76). */
	activeCount?: number;
	onReset?: () => void;
	/** *Save search* (F70). Left out when there are no words to save. `changed`: saved, but with other filters than the screen's. */
	save?: { saved: boolean; changed: boolean; busy: boolean; onToggle: () => void };
};

/** The quality steps per mode (RC-20). Anime by resolution; manga by edition, which the release name says. 480p still works from a link: it then shows as its own chip. */
const QUALITY: Record<Mode, ReadonlyArray<string>> = { anime: ["1080", "720", "2160"], manga: ["digital", "scan"] };

const KINDS: ReadonlyArray<SearchKind> = ["all", "episodes", "batches"];

const SORTS: ReadonlyArray<SearchSort> = ["seeders", "size", "date"];

/** Manga calls the two kinds chapters and volumes. */
export const KIND_LABEL: Record<Mode, Record<SearchKind, string>> = {
	anime: { all: "search.kind.all", episodes: "search.kind.episodes", batches: "search.kind.batches" },
	manga: { all: "search.kind.all", episodes: "search.kind.chapters", batches: "search.kind.volumes" },
};

/** The seeder floor the chip sets. A link can carry another floor; the chip then names it. */
const SEEDER_FLOOR = 100;

/** A quality step as its chip names it: 4K, 1080p, Digital. */
export function qualityLabel(step: string, t: (key: string) => string): string {
	if (step === "2160") return "4K";
	return /^\d+$/.test(step) ? `${step}p` : t(`search.filters.quality.${step}`);
}

type FilterChipProps = { active: boolean; onClick: () => void; children: ReactNode; label?: string; className?: string };

/** Up to this many switched-on sources get a chip each; past it, one *Sources* chip opens a list, so the hero keeps its size. */
const SOURCE_CHIPS = 5;

/** How long after the last source chip the choice goes out: picking three sources is one search, not three. */
const SOURCES_WAIT_MS = 600;

function FilterChip({ active, onClick, children, label, className }: FilterChipProps): ReactNode {
	return (
		<button
			type="button"
			aria-pressed={active}
			aria-label={label}
			onClick={onClick}
			className={cn(
				"inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] whitespace-nowrap transition-colors",
				active
					? "border-primary/35 bg-primary/12 font-medium text-foreground"
					: "border-border/70 bg-card/75 text-foreground/75 hover:border-border hover:text-foreground",
				className,
			)}
		>
			{children}
		</button>
	);
}

type LangSelectProps<T extends string> = {
	icon: ReactNode;
	label: string;
	any: string;
	value: T | null;
	options: ReadonlyArray<T>;
	optionLabel: (value: T) => string;
	onChange: (value: T | null) => void;
};

/** A chip that opens a list: audio or subtitles. Reads as the chips beside it; filled when set. */
function LangSelect<T extends string>({ icon, label, any, value, options, optionLabel, onChange }: LangSelectProps<T>): ReactNode {
	return (
		<label
			title={label}
			className={cn(
				"inline-flex h-8 items-center gap-1 rounded-full border pl-2.5 text-[13px] whitespace-nowrap transition-colors focus-within:ring-2 focus-within:ring-ring/50",
				value !== null
					? "border-primary/35 bg-primary/12 font-medium text-foreground"
					: "border-border/70 bg-card/75 text-foreground/75 hover:border-border hover:text-foreground",
			)}
		>
			{icon}
			<Select
				value={value}
				ariaLabel={label}
				onChange={onChange}
				empty={{ label: any, onPick: (): void => onChange(null) }}
				options={options.map((option) => ({ value: option, label: optionLabel(option) }))}
				className="field-sizing-content h-full appearance-none rounded-none border-0 bg-transparent pr-3 pl-0.5 text-inherit"
			/>
		</label>
	);
}

function Divider(): ReactNode {
	return <span aria-hidden className="mx-0.5 h-5 w-px bg-border max-sm:hidden" />;
}

/**
 * The search filters, always in view (F176, D-76): quality, kind, trusted, a seeder floor, the group, what to leave out, audio and subtitles; then sort, where
 * Get starts from (`.torrent` or magnet) and the sources.
 * Audio and subtitles also widen what Nyaa is asked (`sources/request.rs`), so a dub turns up even when the newest releases hold none.
 * Two rows in both states of the hero, with *Reset (n)* and *Save search* at the end.
 *
 * With more than five sources the chips fold into one *Sources* list (`SourcePicker`).
 * The sources picked are the only ones asked. Trap: a pick can start a search, so the chips tick at once and the choice goes out a moment
 * after the last one (the list does it when it closes).
 *
 * @example
 * ```tsx
 * <SearchQuickFilters mode="anime" filters={f} sort="seeders" sources={sources} sourceFilter={[]} onChange={setF} onSortChange={setSort} onSourcesChange={setSrc} />
 * ```
 */
export default function SearchQuickFilters({
	mode,
	filters,
	sort,
	sources,
	sourceFilter,
	onChange,
	onSortChange,
	onSourcesChange,
	activeCount = 0,
	onReset,
	save,
}: SearchQuickFiltersProps): ReactNode {
	// State
	const [groupDraft, setGroupDraft] = useState<string>(filters.group ?? "");
	/** Source chips ticked and not sent yet. */
	const [sourcesDraft, setSourcesDraft] = useState<Array<string> | null>(null);

	// Hooks
	const t = useT();

	// Constants
	const resolution = filters.resolution ?? null;
	const kind = kindFromBatches(filters.batches);
	const floor = filters.minSeeders ?? 0;
	const enabled = sources.filter((source) => source.enabled);
	const picked = new Set(sourcesDraft ?? sourceFilter);
	const allSources = picked.size === 0;
	const quality = resolution !== null && !QUALITY[mode].includes(resolution) ? [...QUALITY[mode], resolution] : QUALITY[mode];

	// Memoized Functions
	const commitGroup = useEffectEvent((value: string): void => {
		const trimmed = value.trim();
		if (trimmed === (filters.group?.trim() ?? "")) return;
		onChange({ ...filters, group: trimmed || null });
	});

	const commitSources = useEffectEvent((next: Array<string>): void => {
		setSourcesDraft(null);
		if (next.join() !== sourceFilter.join()) onSourcesChange(next);
	});

	// Effects
	useEffect(() => {
		const id = window.setTimeout((): void => commitGroup(groupDraft), 350);
		return (): void => window.clearTimeout(id);
	}, [groupDraft]);

	useEffect(() => {
		if (sourcesDraft === null) return;
		const id = window.setTimeout((): void => commitSources(sourcesDraft), SOURCES_WAIT_MS);
		return (): void => window.clearTimeout(id);
	}, [sourcesDraft]);

	// Functions
	function toggleSource(id: string): void {
		const next = enabled.map((source) => source.id).filter((item) => (item === id ? !picked.has(item) : picked.has(item)));
		// Every source ticked is the same as none: ask all, so a source added later is asked too.
		setSourcesDraft(next.length === enabled.length ? [] : next);
	}

	return (
		<div className="flex flex-wrap items-center gap-x-1.5 gap-y-2.5">
			<fieldset aria-label={t("search.filters")} className="m-0 flex min-w-0 flex-wrap items-center gap-1.5 border-0 p-0">
				<FunnelSimpleIcon aria-hidden weight="bold" className="mr-1 size-4 text-muted-foreground" />
				<FilterChip active={resolution === null} onClick={(): void => onChange({ ...filters, resolution: null })}>
					{t("search.filters.anyQuality")}
				</FilterChip>
				{quality.map((step) => (
					<FilterChip key={step} active={resolution === step} onClick={(): void => onChange({ ...filters, resolution: step })}>
						{qualityLabel(step, t)}
					</FilterChip>
				))}
				<Divider />
				{KINDS.map((value) => (
					<FilterChip key={value} active={kind === value} onClick={(): void => onChange({ ...filters, batches: batchesFromKind(value) })}>
						{t(KIND_LABEL[mode][value])}
					</FilterChip>
				))}
				<Divider />
				{/* Audio is anime only; for manga the subtitle list is the translation's language. */}
				{mode === "anime" && (
					<LangSelect
						icon={<SpeakerHighIcon aria-hidden weight="bold" className="size-3.5 shrink-0" />}
						label={t("search.lang.audio")}
						any={t("search.filters.audio.any")}
						value={filters.audio ?? null}
						options={AUDIO_FILTERS}
						optionLabel={(value): string => t(`search.filters.audio.${value}`)}
						onChange={(audio): void => onChange({ ...filters, audio })}
					/>
				)}
				<LangSelect
					icon={<ClosedCaptioningIcon aria-hidden weight="bold" className="size-3.5 shrink-0" />}
					label={t(mode === "anime" ? "search.lang.subs" : "search.lang.translation")}
					any={t(mode === "anime" ? "search.filters.subs.any" : "search.filters.translation.any")}
					value={filters.subs ?? null}
					options={SUBS_FILTERS}
					optionLabel={(value): string => t(`search.filters.subs.${value}`)}
					onChange={(subs): void => onChange({ ...filters, subs })}
				/>
			</fieldset>
			{/* Two rows: what you want (quality, kind, languages), then how picky (trust, seeders, group), the order, Get and the sources. */}
			{/* The second row's parts wrap on their own (`contents`), so Reset and Save stay on the last line instead of taking one of their own. */}
			<span aria-hidden className="basis-full" />
			<div className="contents">
				<FilterChip
					active={filters.trustedOnly === true}
					onClick={(): void => onChange({ ...filters, trustedOnly: filters.trustedOnly === true ? null : true })}
				>
					{t("search.filters.trusted")}
				</FilterChip>
				<FilterChip active={floor > 0} onClick={(): void => onChange({ ...filters, minSeeders: floor > 0 ? null : SEEDER_FLOOR })}>
					{t("search.filters.seederFloor", { n: floor > 0 ? floor : SEEDER_FLOOR })}
				</FilterChip>
				<input
					value={groupDraft}
					spellCheck={false}
					autoComplete="off"
					aria-label={t("search.filters.group")}
					placeholder={t("search.filters.groupShort")}
					onChange={(event): void => setGroupDraft(event.target.value)}
					className={cn(
						"h-8 w-32 rounded-full border bg-card/75 px-3 text-[13px] text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
						groupDraft.trim() ? "border-primary/35 bg-primary/12" : "border-border/80",
					)}
				/>
				<LeaveOut words={filters.exclude ?? []} onChange={(exclude): void => onChange({ ...filters, exclude: exclude.length > 0 ? exclude : null })} />
				<Divider />
				<label className="mr-1 flex items-center gap-2 text-[13px] text-muted-foreground">
					{t("search.filters.sort")}
					<Select
						value={sort}
						onChange={onSortChange}
						className="bg-card/75"
						options={SORTS.map((value) => ({ value, label: t(`search.filters.sort.${value}`) }))}
					/>
				</label>
				<Divider />
				<GetFromSwitch />
				{enabled.length > SOURCE_CHIPS && (
					<>
						<Divider />
						<SourcePicker sources={enabled} sourceFilter={sourceFilter} onSourcesChange={onSourcesChange} />
					</>
				)}
				{enabled.length > 1 && enabled.length <= SOURCE_CHIPS && (
					<>
						<Divider />
						<fieldset
							aria-label={t("search.sources.label")}
							title={t("search.sources.askedHint")}
							className="m-0 flex min-w-0 flex-wrap items-center gap-1.5 border-0 p-0"
						>
							<FilterChip active={allSources} onClick={(): void => setSourcesDraft([])} className="rounded-lg">
								{t("search.sources.all")}
							</FilterChip>
							{enabled.map((source) => {
								const unwell = source.health !== "ok";
								return (
									<FilterChip
										key={source.id}
										active={picked.has(source.id)}
										onClick={(): void => toggleSource(source.id)}
										label={unwell ? `${source.name}, ${t(`search.sources.${source.health}`)}` : undefined}
										className="rounded-lg pl-1.5"
									>
										<span
											aria-hidden
											className={cn(
												"grid size-5 shrink-0 place-items-center rounded-[5px] font-heading text-[9.5px] font-bold tracking-wide",
												SOURCE_TILE[source.health],
											)}
										>
											{sourceMonogram(source.name)}
										</span>
										{source.name}
									</FilterChip>
								);
							})}
						</fieldset>
					</>
				)}
			</div>
			{(activeCount > 0 || save !== undefined) && (
				<div className="ml-auto flex items-center gap-1.5">
					{activeCount > 0 && onReset !== undefined && (
						<button
							type="button"
							onClick={(): void => {
								setSourcesDraft(null);
								onReset();
							}}
							className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
						>
							<ArrowCounterClockwiseIcon aria-hidden weight="bold" className="size-3.5" />
							{t("search.filters.reset", { n: activeCount })}
						</button>
					)}
					{save !== undefined && (
						<button
							type="button"
							aria-pressed={save.changed ? undefined : save.saved}
							aria-disabled={save.busy}
							onClick={(): void => {
								if (!save.busy) save.onToggle();
							}}
							className={cn(
								"inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium whitespace-nowrap transition-colors",
								save.saved && !save.changed
									? "border-primary/35 bg-primary/12 text-foreground"
									: "border-border/80 bg-card/60 text-foreground hover:border-border",
							)}
						>
							<BookmarkSimpleIcon aria-hidden weight={save.saved ? "fill" : "bold"} className={cn("size-3.5", save.saved && "text-primary")} />
							{t(save.changed ? "search.saved.update" : save.saved ? "search.saved.saved" : "search.saved.save")}
						</button>
					)}
				</div>
			)}
		</div>
	);
}
