import { Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { sourcesMatchTitles, sourcesMoveTitles, type Source, type TitleMatch } from "@/api/Sources/index.ts";
import Checkbox from "@/components/ui/animated/form/checkbox/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { cn, ipcMessage } from "@/utils/functions/helpers.ts";
import { ArrowRightIcon } from "@phosphor-icons/react";
import { showToast } from "@/stores/undoStore.ts";
import EmptyNote from "@/components/ui/EmptyNote.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import type { Mode } from "@/types/common.ts";

type MoveTitlesDialogProps = {
	open: boolean;
	mode: Mode;
	/** The mode's sources, in Search's order. */
	sources: ReadonlyArray<Source>;
	/** The source to move from when the dialog opens. */
	fromId: string | null;
	onOpenChange: (open: boolean) => void;
	/** The move ran (after its undo toast). */
	onMoved: () => void;
};

type Matches = Readonly<Record<string, ReadonlyArray<TitleMatch> | null>>;

/** How many switched-on sources are searched to pick *To* by itself. */
const MAX_CANDIDATES = 4;

/**
 * F87 Move titles: for when a source dies or the user switches. *From* and *To*, then the followed titles that use *From*, each
 * found or not on *To*; only the found ones can be ticked. *To* starts as the switched-on source that finds the most.
 *
 * Why the search: a title moved to a source that cannot find it would stop arriving without a word. Each title is searched on *To*
 * (its first two search terms, `sources.timeout` each), and only when the user opened this dialog: the page itself asks no source.
 * The move waits for its undo toast like Remove, so Undo means nothing changed. Nothing already downloaded moves.
 *
 * @example
 * ```tsx
 * <MoveTitlesDialog open mode="anime" sources={sources} fromId="nyaa" onOpenChange={setOpen} onMoved={refreshSources} />
 * ```
 */
export default function MoveTitlesDialog({ open, mode, sources, fromId, onOpenChange, onMoved }: MoveTitlesDialogProps): ReactNode {
	// State
	const [from, setFrom] = useState<string | null>(fromId);
	/** Picked by the user; `null` lets the dialog pick the source that finds the most. */
	const [chosenTo, setChosenTo] = useState<string | null>(null);
	/** Search results by target; `null` when the search failed, so it is not asked again on every render. */
	const [matches, setMatches] = useState<Matches>({});
	const [autoTo, setAutoTo] = useState<string | null>(null);
	const [loading, setLoading] = useState<boolean>(false);
	const [error, setError] = useState<string | null>(null);
	/** Unticked found titles, by target; everything found starts ticked. */
	const [unticked, setUnticked] = useState<ReadonlySet<number>>(new Set());

	// Hooks
	const t = useT();

	// Memoized Constants
	const fromSource = useMemo(() => sources.find((source) => source.id === from) ?? null, [sources, from]);
	const targets = useMemo(() => sources.filter((source) => source.id !== from), [sources, from]);
	const candidates = useMemo(() => targets.filter((source) => source.enabled).slice(0, MAX_CANDIDATES), [targets]);

	// Constants
	const to = chosenTo ?? autoTo;
	const toSource = targets.find((source) => source.id === to) ?? null;
	const rows = to === null ? [] : (matches[to] ?? []);
	const picked = rows.filter((row) => row.found && !unticked.has(row.seriesId));
	const titleCount = fromSource?.titleCount ?? 0;

	// Effects — search the target(s) once per pair; the results stay while the dialog is open.
	useEffect(() => {
		if (!open || from === null || titleCount === 0) return;
		const wanted = chosenTo !== null ? [chosenTo] : candidates.map((source) => source.id);
		const missing = wanted.filter((id) => matches[id] === undefined);
		if (missing.length === 0) {
			if (chosenTo === null && autoTo === null) setAutoTo(best(wanted, matches));
			return;
		}
		let live = true;
		setLoading(true);
		setError(null);
		void Promise.allSettled(missing.map((id) => sourcesMatchTitles(mode, from, id))).then((results) => {
			if (!live) return;
			const next = { ...matches };
			results.forEach((result, index) => {
				const id = missing[index];
				if (id === undefined) return;
				if (result.status === "fulfilled") next[id] = result.value;
				else {
					next[id] = null;
					setError(ipcMessage(result.reason, t("sources.move.error")));
				}
			});
			setMatches(next);
			if (chosenTo === null) setAutoTo(best(wanted, next));
			setLoading(false);
		});
		return (): void => {
			live = false;
		};
	}, [open, mode, from, chosenTo, candidates, matches, autoTo, titleCount, t]);

	// Functions
	function changeFrom(id: string): void {
		setFrom(id);
		setChosenTo(null);
		setAutoTo(null);
		setMatches({});
		setUnticked(new Set());
	}

	function toggle(seriesId: number): void {
		setUnticked((prev) => {
			const next = new Set(prev);
			if (next.has(seriesId)) next.delete(seriesId);
			else next.add(seriesId);
			return next;
		});
	}

	function move(): void {
		if (from === null || to === null || toSource === null || picked.length === 0) return;
		const ids = picked.map((row) => row.seriesId);
		const name = toSource.name;
		showToast({
			key: `move-titles-${from}`,
			text: t("sources.move.moving", { count: ids.length, name }),
			// Nothing has run yet: Undo only drops the toast.
			undo: () => {},
			commit: async () => {
				try {
					const result = await sourcesMoveTitles(mode, from, to, ids);
					showToast({ key: `move-titles-done-${from}`, tone: "done", text: t("sources.move.done", { count: result.moved, name }) });
				} catch (cause) {
					showToast({ key: `move-titles-done-${from}`, tone: "error", text: ipcMessage(cause, t("sources.move.error")) });
				} finally {
					onMoved();
				}
			},
		});
		onOpenChange(false);
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="lg"
				open={open}
				dismissible
				animation="lift"
				backdrop="blur"
				showCloseButton
				onOpenChange={onOpenChange}
				className="flex max-h-[min(90dvh,640px)] flex-col"
			>
				<Header>
					<Title className="font-heading text-[24px] font-bold tracking-tight">{t("sources.move.title")}</Title>
					<Description className="text-[13.5px] text-muted-foreground">{t("sources.move.description")}</Description>
				</Header>

				<div className="mt-2 mb-4 flex flex-wrap items-end gap-3">
					<SourcePicker label={t("sources.move.from")} value={from} sources={sources} onChange={changeFrom} />
					<ArrowRightIcon aria-hidden className="mb-3 hidden size-4 shrink-0 text-muted-foreground sm:block" />
					<SourcePicker
						label={t("sources.move.to")}
						value={to}
						sources={targets}
						onChange={(id): void => {
							setChosenTo(id);
							setUnticked(new Set());
						}}
					/>
				</div>

				<div className="min-h-0 flex-1 overflow-y-auto" data-test="move-titles-list">
					{fromSource === null ? (
						<EmptyNote>{t("sources.move.pickFrom")}</EmptyNote>
					) : titleCount === 0 ? (
						<EmptyNote>{t("sources.move.none", { name: fromSource.name })}</EmptyNote>
					) : targets.length === 0 ? (
						<EmptyNote>{t("sources.move.noTarget")}</EmptyNote>
					) : to === null ? (
						<EmptyNote>{t("sources.move.pickTo")}</EmptyNote>
					) : loading ? (
						<p role="status" className="text-[13.5px] text-muted-foreground">
							{chosenTo === null
								? t("sources.move.lookingMany", { count: titleCount, sources: candidates.length })
								: t("sources.move.looking", { count: titleCount, name: toSource?.name ?? "" })}
						</p>
					) : (
						<ul className="divide-y divide-border/60 rounded-2xl border border-border/60">
							{rows.map((row) => (
								<li key={row.seriesId} className={cn("flex items-center gap-3 px-4 py-2.5", !row.found && "opacity-60")}>
									<Checkbox
										checked={row.found && !unticked.has(row.seriesId)}
										disabled={!row.found}
										label={row.title}
										onCheckedChange={(): void => toggle(row.seriesId)}
									/>
									<span className={cn("ms-auto shrink-0 text-[12.5px]", row.found ? "font-medium text-foreground/80" : "text-amber-700 dark:text-amber-400")}>
										{row.found ? t("sources.move.found", { name: toSource?.name ?? "" }) : t("sources.move.notFound", { name: toSource?.name ?? "" })}
									</span>
								</li>
							))}
						</ul>
					)}
				</div>

				<FormError className="mt-2 text-[12.5px]">{error}</FormError>

				<Footer className="justify-end gap-2">
					<Button type="button" variant="ghost" className="rounded-full" onClick={(): void => onOpenChange(false)}>
						{t("sources.move.cancel")}
					</Button>
					<Button type="button" className="rounded-full" disabled={loading || picked.length === 0} onClick={move}>
						{t("sources.move.move", { count: picked.length })}
					</Button>
				</Footer>
			</Content>
		</Dialog>
	);
}

/** The target that finds the most titles; the first in Search's order wins a tie. */
function best(ids: ReadonlyArray<string>, matches: Matches): string | null {
	let pick: string | null = null;
	let most = -1;
	for (const id of ids) {
		const found = (matches[id] ?? []).filter((row) => row.found).length;
		if (found > most) {
			most = found;
			pick = id;
		}
	}
	return pick;
}

type SourcePickerProps = {
	label: string;
	value: string | null;
	sources: ReadonlyArray<Source>;
	onChange: (id: string) => void;
};

function SourcePicker({ label, value, sources, onChange }: SourcePickerProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<label className="flex min-w-0 flex-1 basis-44 flex-col gap-1.5 text-[13px] font-medium text-foreground/80">
			{label}
			<select
				value={value ?? ""}
				onChange={(event): void => onChange(event.target.value)}
				className="h-10 rounded-xl border border-border bg-transparent px-3 text-[14px] font-medium text-foreground"
			>
				{value === null && (
					<option value="" disabled>
						{t("sources.move.pick")}
					</option>
				)}
				{sources.map((source) => (
					<option key={source.id} value={source.id}>
						{source.enabled ? source.name : t("sources.move.resting", { name: source.name })}
					</option>
				))}
			</select>
		</label>
	);
}
