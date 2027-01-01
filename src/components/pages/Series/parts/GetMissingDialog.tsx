import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { CheckIcon, SpinnerGapIcon, WarningIcon } from "@phosphor-icons/react";
import useMissingPlan, { type MissingWay } from "../utils/useMissingPlan.ts";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { qualityTags } from "@/components/pages/Search/utils/index.ts";
import GetConfirmDialog from "@/components/ui/safety/GetConfirmDialog.tsx";
import { formatSizeBytes, ipcMessage } from "@/utils/functions/helpers.ts";
import { addInspectedTorrent, type PendingTorrent } from "@/utils/functions/addTorrent.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import addRelease from "../utils/addRelease.ts";
import { useRef, useState, type ReactNode } from "react";
import { unitLabel } from "../utils/words.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { Release } from "../utils/releases.ts";
import type { Unit } from "@/api/Library/index.ts";

type GetMissingDialogProps = {
	page: SeriesPageModel;
	open: boolean;
	/** Only these, whatever else is missing: files that were lost (F60). */
	only?: ReadonlyArray<Unit> | null;
	onClose: () => void;
};
type Outcome = "adding" | "added" | "failed" | "look";
type GetMissingBodyProps = {
	page: SeriesPageModel;
	only: ReadonlyArray<Unit> | null;
	/** How each release went, by its key. */
	outcomes: Readonly<Record<string, Outcome>>;
	working: boolean;
	error: string | null;
	onStart: (left: ReadonlyArray<Release>) => void;
};

/** What it found, and the button that gets it. It is mounted anew each time the dialog opens, so every opening reads what is missing then. */
function GetMissingBody({ page, only, outcomes, working, error, onStart }: GetMissingBodyProps): ReactNode {
	const { mode, counted } = page.detail;

	// Hooks
	const t = useT();
	const plan = useMissingPlan(page, only);

	// Constants
	const { way, pack, rows, looking, total } = plan;
	const singles = rows.flatMap(({ release }) => (release ? [release] : []));
	const chosen: ReadonlyArray<Release> = way === "pack" ? (pack ? [pack.release] : []) : singles;
	const left = chosen.filter(({ key }) => outcomes[key] !== "added" && outcomes[key] !== "look");
	const bytes = chosen.reduce((sum, { hit }) => sum + (hit.sizeBytes ?? 0), 0);

	// Functions
	function lead(): string {
		if (page.releasesState === "off") return t("series.releases.off", { mode });
		if (way === "pack" && pack) return t("series.missing.pack", { kind: counted, count: pack.holds, total });
		if (looking) return t("series.missing.looking", { done: rows.length, total });
		return t("series.missing.found", { kind: counted, count: singles.length, total });
	}

	function renderOutcome(release: Release): ReactNode {
		switch (outcomes[release.key]) {
			case "adding":
				return <SpinnerGapIcon aria-label={t("search.row.getting")} weight="bold" className="size-4 motion-safe:animate-spin" />;
			case "added":
				return <CheckIcon aria-label={t("search.row.queued")} weight="bold" className="size-4 text-primary" />;
			case "failed":
				return <WarningIcon aria-label={t("series.missing.failed")} weight="fill" className="size-4 text-destructive" />;
			case "look":
				return <WarningIcon aria-label={t("series.missing.look")} weight="bold" className="size-4 text-amber-700 dark:text-amber-400" />;
			default:
				return null;
		}
	}

	function renderRelease(release: Release): ReactNode {
		const { hit, parsed } = release;
		return (
			<>
				<span className="min-w-0 flex-1">
					<span title={hit.title} className="block truncate text-[14px]">
						<span className="font-semibold">{parsed.group ?? hit.title}</span>
						<span className="text-muted-foreground"> {qualityTags(parsed).join(" · ")}</span>
					</span>
				</span>
				<span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">{hit.sizeBytes === null ? "" : formatSizeBytes(hit.sizeBytes)}</span>
				<span className="grid size-5 shrink-0 place-items-center">{renderOutcome(release)}</span>
			</>
		);
	}

	return (
		<>
			<Header className="shrink-0 gap-0">
				<Title className="font-heading text-[23px] leading-tight font-bold tracking-tight">{t("series.missing.title", { kind: counted, count: total })}</Title>
				<Description role="status" className="mt-2 text-[14px] leading-relaxed text-muted-foreground tabular-nums">
					{lead()}
				</Description>
			</Header>
			{pack && (
				<Segmented<MissingWay>
					value={way}
					disabled={working}
					onValueChange={plan.setWay}
					aria-label={t("series.missing.way")}
					className="mt-4 shrink-0 self-start"
					options={[
						{ value: "single", label: t("series.missing.way.single") },
						{ value: "pack", label: t("series.missing.way.pack") },
					]}
				/>
			)}
			{plan.aside.count > 0 && (
				<div className="mt-4 flex shrink-0 items-center justify-between gap-4 text-[14px]">
					<span aria-hidden>{t("series.missing.filler", { count: plan.aside.count })}</span>
					<Switch
						disabled={working}
						checked={plan.aside.on}
						onCheckedChange={plan.aside.set}
						ariaLabel={t("series.missing.filler", { count: plan.aside.count })}
					/>
				</div>
			)}
			<ul
				aria-label={t("series.missing.list")}
				className="m-0 mt-4 min-h-24 flex-1 list-none divide-y divide-border/50 overflow-y-auto rounded-[18px] border border-border/60 px-4 py-1"
			>
				{way === "pack" && pack ? (
					<li className="flex items-center gap-4 py-3">{renderRelease(pack.release)}</li>
				) : (
					rows.map(({ unit, release }) => (
						<li key={unit.id} className="flex items-center gap-4 py-2.5">
							<span className="w-26 shrink-0 text-[14px] font-medium tabular-nums">{unitLabel(unit, t)}</span>
							{release ? renderRelease(release) : <span className="text-[14px] text-muted-foreground">{t("series.missing.nothing")}</span>}
						</li>
					))
				)}
				{looking && (
					<li className="flex items-center gap-2.5 py-3 text-[14px] text-muted-foreground">
						<SpinnerGapIcon aria-hidden weight="bold" className="size-4 motion-safe:animate-spin" />
						{t("series.releases.asking")}
					</li>
				)}
			</ul>
			<FormError>{error}</FormError>
			<Footer className="shrink-0 items-center justify-end gap-2">
				{bytes > 0 && (
					<span className="mr-auto text-[13.5px] text-muted-foreground tabular-nums">{t("series.missing.size", { size: formatSizeBytes(bytes) })}</span>
				)}
				<Close
					render={
						<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
							{t(working ? "series.missing.stop" : "series.cancel")}
						</Button>
					}
				/>
				<Button
					type="button"
					disabled={working || looking || left.length === 0}
					className="h-9 rounded-full px-5 text-[13px]"
					onClick={(): void => onStart(left)}
				>
					{t(working ? "series.missing.working" : way === "pack" ? "series.missing.startPack" : "series.missing.start", { count: left.length })}
				</Button>
			</Footer>
		</>
	);
}

/**
 * *Get missing* (F7): finds a release for every episode or chapter that is out and not here, or one pack with all of them, shows the list,
 * and gets it on one press. What Safety has a question about is asked one by one afterwards.
 *
 * @example
 * ```tsx
 * <GetMissingDialog page={page} open={getting} onClose={() => setGetting(false)} />
 * ```
 */
export default function GetMissingDialog({ page, open, only = null, onClose }: GetMissingDialogProps): ReactNode {
	const { detail } = page;
	const { mode, series } = detail;

	// Refs
	const stopRef = useRef<boolean>(false);

	// State
	const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
	const [questions, setQuestions] = useState<ReadonlyArray<{ key: string; torrent: PendingTorrent }>>([]);
	const [working, setWorking] = useState<boolean>(false);
	const [answering, setAnswering] = useState<boolean>(false);
	const [error, setError] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const { value: downloads } = useSettingsSlice("downloads");

	// Constants
	const question = questions[0] ?? null;

	// Functions
	function mark(key: string, outcome: Outcome): void {
		setOutcomes((prev) => ({ ...prev, [key]: outcome }));
	}

	function close(): void {
		stopRef.current = true;
		setOutcomes({});
		setQuestions([]);
		setError(null);
		onClose();
	}

	async function start(left: ReadonlyArray<Release>): Promise<void> {
		stopRef.current = false;
		setWorking(true);
		setError(null);
		let added = 0;
		let failed = 0;
		let asked = 0;
		// One by one: each is read from its source or its peers, and Safety looks at it.
		for (const { key, hit } of left) {
			if (stopRef.current) break;
			mark(key, "adding");
			try {
				const torrent = await addRelease(hit, { mode, seriesId: series.seriesId ?? 0, getFrom: downloads.getFrom });
				if (torrent) {
					asked += 1;
					mark(key, "look");
					setQuestions((prev) => [...prev, { key, torrent }]);
				} else {
					added += 1;
					mark(key, "added");
				}
			} catch (cause) {
				failed += 1;
				mark(key, "failed");
				setError(ipcMessage(cause, t("search.get.error")));
			}
		}
		setWorking(false);
		if (added > 0) showToast({ key: "series-missing", tone: "done", text: t("series.missing.added", { name: series.title, count: added }) });
		if (failed === 0 && asked === 0 && !stopRef.current) close();
	}

	async function answer(yes: boolean): Promise<void> {
		if (!question) return;
		const { key, torrent } = question;
		setAnswering(true);
		try {
			if (yes) await addInspectedTorrent(torrent);
			mark(key, yes ? "added" : "failed");
		} catch (cause) {
			mark(key, "failed");
			setError(ipcMessage(cause, t("search.get.error")));
		}
		setAnswering(false);
		setQuestions((prev) => prev.slice(1));
	}

	return (
		<>
			<Dialog open={open} onOpenChange={(next): void => (next ? undefined : close())}>
				<Content
					open={open}
					onOpenChange={(next): void => (next ? undefined : close())}
					position="center"
					size="lg"
					dismissible
					backdrop="blur"
					className="max-h-[min(720px,85dvh)]"
				>
					<GetMissingBody page={page} only={only} outcomes={outcomes} working={working} error={error} onStart={(left): void => void start(left)} />
				</Content>
			</Dialog>
			<GetConfirmDialog
				error={null}
				busy={answering}
				pending={working ? null : (question?.torrent ?? null)}
				onConfirm={(): void => void answer(true)}
				onCancel={(): void => void answer(false)}
			/>
		</>
	);
}
