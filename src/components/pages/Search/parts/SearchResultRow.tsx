import { CheckCircleIcon, CheckIcon, DownloadSimpleIcon, LinkSimpleIcon, SealCheckIcon, StackIcon, ArrowSquareOutIcon } from "@phosphor-icons/react";
import { formatAge, formatUnitTag, qualityTags, sourceMonogram, type GetPhase } from "../utils/index.ts";
import LanguageBadges from "./LanguageBadges.tsx";
import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import SearchRowDetails from "./SearchRowDetails.tsx";
import { ROW_VARIANTS } from "../utils/motion.ts";

import type { ParsedRelease } from "@/api/Parse/index.ts";
import type { SearchHit } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

type SearchResultRowProps = {
	mode: Mode;
	hit: SearchHit;
	expanded: boolean;
	onGet: () => void;
	inLibrary: boolean;
	getPhase: GetPhase;
	/** Why Get failed, shown under the row. */
	getError: string | null;
	/** What a loading Get waits on. */
	getNote?: string | null;
	onToggle: () => void;
	parsed: ParsedRelease | null;
	sourceNames: Readonly<Record<string, string>>;
	/** The searched words, marked in the release name. */
	terms: ReadonlyArray<string>;
	/** `AnimatePresence mode="popLayout"` measures the row through this. */
	ref?: Ref<HTMLLIElement>;
	/** The row's key, for the list's keys (`data-row-key`). */
	rowKey?: string;
	/** The row's title took the focus. */
	onFocusRow?: () => void;
};

/** Seeder health, by count: plenty, fine, thin, none. */
function seedTone(seeders: number | null): string {
	if (seeders === null) return "text-muted-foreground";
	if (seeders === 0) return "text-red-600 dark:text-red-400";
	if (seeders < 5) return "text-amber-700 dark:text-amber-300";
	if (seeders >= 50) return "text-emerald-700 dark:text-emerald-300";
	return "text-foreground/85";
}

function escapeRegExp(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The release name with the searched words marked. */
function Marked({ text, terms }: { text: string; terms: ReadonlyArray<string> }): ReactNode {
	if (terms.length === 0) return text;
	const pattern = new RegExp(`(${terms.map(escapeRegExp).join("|")})`, "gi");
	return text.split(pattern).map((part, index) =>
		index % 2 === 1 ? (
			// biome-ignore lint/suspicious/noArrayIndexKey: the pieces of one string never move.
			<mark key={index} className="rounded-[3px] bg-primary/15 px-0.5 text-foreground">
				{part}
			</mark>
		) : (
			part
		),
	);
}

function Dot(): ReactNode {
	return (
		<span aria-hidden className="text-border">
			·
		</span>
	);
}

function GetButton({ phase, disabled, onGet }: { phase: GetPhase; disabled: boolean; onGet: () => void }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const label =
		phase === "loading"
			? t("search.row.getting")
			: phase === "queued"
				? t("search.row.queued")
				: phase === "error"
					? t("search.row.retry")
					: t("search.row.get");

	return (
		<Button
			size="sm"
			type="button"
			onClick={onGet}
			disabled={disabled || phase === "loading" || phase === "queued"}
			variant={phase === "queued" ? "secondary" : "outline"}
			className={cn("h-9 min-w-[4.5rem] shrink-0 rounded-full px-4 font-semibold", phase === "queued" && "opacity-80")}
		>
			{phase === "queued" && <CheckIcon aria-hidden weight="bold" className="size-3.5" />}
			{label}
		</Button>
	);
}

type RowActionsProps = { hit: SearchHit; open: boolean };

/** Copy the magnet, open the source's page. Shown on hover, focus, or while the row is open. */
function RowActions({ hit, open }: RowActionsProps): ReactNode {
	// State
	const [copied, setCopied] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Constants
	const page = hit.detailsUrl && /^https?:\/\//i.test(hit.detailsUrl) ? hit.detailsUrl : null;
	const action =
		"grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

	// Effects
	useEffect(() => {
		if (!copied) return;
		const id = window.setTimeout((): void => setCopied(false), 1600);
		return (): void => window.clearTimeout(id);
	}, [copied]);

	// Functions
	async function copyMagnet(): Promise<void> {
		if (!hit.magnet) return;
		try {
			await navigator.clipboard.writeText(hit.magnet);
			setCopied(true);
		} catch {
			/* the clipboard can refuse; nothing to undo */
		}
	}

	return (
		<div
			className={cn(
				"flex items-center transition-opacity duration-200 max-sm:hidden",
				open ? "opacity-100" : "opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100",
			)}
		>
			{hit.magnet && (
				<button type="button" onClick={(): void => void copyMagnet()} aria-label={t(copied ? "search.row.copied" : "search.row.copyMagnet")} className={action}>
					{copied ? <CheckIcon aria-hidden weight="bold" className="size-4 text-primary" /> : <LinkSimpleIcon aria-hidden weight="bold" className="size-4" />}
				</button>
			)}
			{page && (
				<button type="button" onClick={(): void => void openUrl(page).catch(() => undefined)} aria-label={t("search.row.openPage")} className={action}>
					<ArrowSquareOutIcon aria-hidden weight="bold" className="size-4" />
				</button>
			)}
			<span role="status" className="sr-only">
				{copied ? t("search.row.copied") : ""}
			</span>
		</div>
	);
}

type DetailsFoldProps = { id: string; reduced: boolean; children: ReactNode };

/**
 * The open part of a row. It opens to its content's height and keeps following it: when the file list arrives after the placeholder
 * lines, the card grows on the same curve instead of jumping.
 */
function DetailsFold({ id, reduced, children }: DetailsFoldProps): ReactNode {
	// Refs
	const innerRef = useRef<HTMLDivElement>(null);

	// State
	const [height, setHeight] = useState<number | "auto">("auto");

	// Effects
	useEffect(() => {
		const inner = innerRef.current;
		if (!inner) return;
		const observer = new ResizeObserver(([entry]) => setHeight(entry?.borderBoxSize[0]?.blockSize ?? inner.offsetHeight));
		observer.observe(inner);
		return (): void => observer.disconnect();
	}, []);

	return (
		<m.div
			id={id}
			initial={{ height: 0, opacity: 0 }}
			animate={{ height, opacity: 1 }}
			exit={{ height: 0, opacity: 0 }}
			transition={reduced ? { duration: 0 } : { duration: 0.32, ease: MOTION_EASE_SMOOTH }}
			className="overflow-clip"
		>
			<div ref={innerRef}>{children}</div>
		</m.div>
	);
}

/**
 * One merged release (RC-11 rows, given more to do): a tile for what it is (a batch, already yours, a single), the release name with the
 * searched words marked, and one line of facts: where it is from (+N more sources), group, episode, quality, size, seeder health, age.
 * Copy magnet and the source's page sit beside Get; the row opens for the raw name, the parse and the files.
 *
 * @example
 * ```tsx
 * <SearchResultRow hit={hit} mode="anime" parsed={parsed} sourceNames={{}} terms={["frieren"]} inLibrary={false} expanded={false} getPhase="idle" onToggle={toggle} onGet={get} />
 * ```
 */
export default function SearchResultRow(props: SearchResultRowProps): ReactNode {
	const { hit, mode, parsed, sourceNames, terms, inLibrary, expanded, getPhase, getError, getNote = null, onToggle, onGet, ref, rowKey, onFocusRow } = props;

	// Hooks
	const t = useT();
	const { intl } = useIntl();
	const detailsId = useId();
	const reduced = Boolean(useReducedMotion());

	// Constants
	const primary = sourceNames[hit.sourceId] ?? hit.sourceId;
	const others = hit.alsoOn.map((id) => sourceNames[id] ?? id);
	const unit = formatUnitTag(parsed, mode);
	const tags = qualityTags(parsed);
	const age = formatAge(hit.publishedUnix, Math.floor(Date.now() / 1000));
	const dead = hit.seeders === 0;
	const batch = parsed?.isBatch === true;
	const Tile = inLibrary ? CheckCircleIcon : batch ? StackIcon : DownloadSimpleIcon;

	return (
		<m.li
			ref={ref}
			layout={reduced ? false : "position"}
			// Takes hidden / shown from its page, which staggers the rows; one that streams in later comes in on its own at once.
			variants={ROW_VARIANTS}
			exit={{ opacity: 0, transition: { duration: reduced ? 0 : 0.15 } }}
			transition={{ duration: 0.3, ease: MOTION_EASE_SMOOTH }}
			data-row-key={rowKey}
			className="group/row border-b border-border/50 last:border-b-0"
		>
			<div
				className={cn(
					"-mx-2 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl px-2 py-3 transition-colors",
					// The keys move the focus row by row: the whole row shows it, the way Downloads does.
					"has-[[data-row-open]:focus-visible]:bg-primary/6 has-[[data-row-open]:focus-visible]:outline-2 has-[[data-row-open]:focus-visible]:-outline-offset-2 has-[[data-row-open]:focus-visible]:outline-ring/60",
					expanded ? "bg-foreground/[0.035]" : "hover:bg-foreground/[0.025]",
				)}
			>
				<span
					aria-hidden
					className={cn(
						"grid size-10 place-items-center rounded-[12px]",
						inLibrary ? "bg-sky-500/12 text-sky-700 dark:text-sky-300" : batch ? "bg-primary/12 text-primary" : "bg-foreground/[0.05] text-muted-foreground",
					)}
				>
					<Tile weight={inLibrary || batch ? "duotone" : "bold"} className="size-[18px]" />
				</span>
				<button
					type="button"
					data-row-open
					aria-expanded={expanded}
					aria-controls={detailsId}
					onClick={onToggle}
					onFocus={onFocusRow}
					className="min-w-0 rounded-lg text-left outline-none"
				>
					<span title={hit.title} className={cn("block truncate font-mono text-[13.5px]", dead ? "text-muted-foreground" : "text-foreground")}>
						<Marked text={hit.title} terms={terms} />
					</span>
					<span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted-foreground tabular-nums">
						<span className="inline-flex items-center gap-1.5 rounded-full bg-foreground/[0.05] py-0.5 pr-2 pl-0.5 text-foreground/85">
							<span className="grid size-[18px] place-items-center rounded-full bg-primary/15 font-heading text-[8.5px] font-bold text-primary">
								{sourceMonogram(primary)}
							</span>
							{primary}
							{others.length > 0 && (
								<span title={others.join(", ")} className="rounded-full bg-primary/12 px-1.5 text-[11px] font-semibold text-primary">
									{t("search.row.alsoOn", { count: others.length })}
								</span>
							)}
						</span>
						{parsed?.group && <span className="font-semibold text-foreground/90">{parsed.group}</span>}
						{unit && <span className="rounded-md bg-primary/10 px-1.5 font-medium text-primary">{unit}</span>}
						{tags.length > 0 && <span>{tags.join(" · ")}</span>}
						<LanguageBadges languages={parsed?.languages} />
						{hit.sizeBytes !== null && (
							<>
								<Dot />
								<span>{formatSizeBytes(hit.sizeBytes)}</span>
							</>
						)}
						<Dot />
						<span
							className={cn("font-medium", seedTone(hit.seeders))}
							title={t("search.row.peers", { seeders: hit.seeders ?? 0, leechers: hit.leechers ?? 0 })}
						>
							{dead ? t("search.row.dead") : `↑ ${intl.formatNumber(hit.seeders ?? 0)}`}
							{!dead && hit.leechers !== null && hit.leechers > 0 && (
								<span className="ml-1.5 font-normal text-muted-foreground">↓ {intl.formatNumber(hit.leechers)}</span>
							)}
						</span>
						{age && (
							<>
								<Dot />
								<span>{age}</span>
							</>
						)}
						{hit.trusted && (
							<span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
								<SealCheckIcon aria-hidden weight="fill" className="size-3.5" />
								{t("search.row.trusted")}
							</span>
						)}
						{hit.remake && <span className="rounded-md bg-amber-500/12 px-1.5 font-medium text-amber-800 dark:text-amber-300">{t("search.row.remake")}</span>}
						{inLibrary && <span className="rounded-md bg-sky-500/12 px-1.5 font-medium text-sky-700 dark:text-sky-300">{t("search.row.inLibrary")}</span>}
					</span>
				</button>
				<div className="flex items-center gap-1">
					<RowActions hit={hit} open={expanded} />
					<GetButton phase={getPhase} disabled={!hit.magnet && !hit.torrentUrl} onGet={onGet} />
				</div>
			</div>
			{/* Get speaks on its row: a magnet can wait on peers for a while, and a failure has to say why. */}
			<AnimatePresence initial={false}>
				{(getPhase === "loading" || (getPhase === "error" && getError !== null)) && (
					<m.p
						key={getPhase}
						role="status"
						initial={reduced ? false : { height: 0, opacity: 0 }}
						animate={{ height: "auto", opacity: 1 }}
						exit={{ height: 0, opacity: 0 }}
						transition={{ duration: reduced ? 0 : 0.25, ease: MOTION_EASE_SMOOTH }}
						className={cn("overflow-hidden pl-[3.25rem] text-[12.5px] max-sm:pl-0", getPhase === "error" ? "text-destructive" : "text-muted-foreground")}
					>
						<span className="block pb-3">{getPhase === "error" ? getError : (getNote ?? t("search.row.asking"))}</span>
					</m.p>
				)}
			</AnimatePresence>
			<AnimatePresence initial={false}>
				{expanded && (
					<DetailsFold key="details" id={detailsId} reduced={reduced}>
						<SearchRowDetails hit={hit} mode={mode} parsed={parsed} sources={[primary, ...others]} />
					</DetailsFold>
				)}
			</AnimatePresence>
		</m.li>
	);
}
