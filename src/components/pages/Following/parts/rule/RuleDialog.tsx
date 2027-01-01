import { Close, Content, Description, Dialog, Footer, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { rulesDryRun, type FollowRule, type ReleasePrefs, type RuleDecision } from "@/api/Rules/index.ts";
import { ArrowLeftIcon, CaretDownIcon, DownloadSimpleIcon, SpinnerGapIcon } from "@phosphor-icons/react";
import { cn, ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { effective, ownPrefs, saysNothing } from "../../utils/prefs.ts";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import NumberStepper from "@/components/ui/settings/NumberStepper.tsx";
import { sourcesListOptions } from "@/api/Sources/index.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import Fold from "@/components/pages/Search/parts/Fold.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useId, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { MainPrefs, MorePrefs } from "./PrefsFields.tsx";
import { ruleText } from "../../utils/words.ts";
import DecisionList from "./DecisionList.tsx";
import WordsField from "./WordsField.tsx";

import type { UnitKind } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";
import type { RuleModel } from "../../utils/useRule.ts";

export type RuleDialogProps = {
	mode: Mode;
	seriesId: number;
	name: string;
	follow: RuleModel;
	/** What comes out next, for the sentence. */
	next: { kind: UnitKind; number: number | null } | null;
	/** Groups that have brought out this series. */
	groups: ReadonlyArray<string>;
	/** Not in the library yet: following puts it there. */
	joins: boolean;
	/** The numbers that are out and not here. Those before the start are not the rule's: *Get missing* gets them. */
	missing: ReadonlyArray<number>;
	onGetMissing: () => void;
	open: boolean;
	onClose: () => void;
};

type FormProps = Omit<RuleDialogProps, "open"> & { base: ReleasePrefs };

/** The dry run asks every source, so it is told apart from "nothing found". */
type Tried = { state: "asking" } | { state: "failed"; error: string } | { state: "done"; decisions: ReadonlyArray<RuleDecision> };

function RuleForm(props: FormProps): ReactNode {
	// Props
	const { mode, seriesId, name, follow, base, next, groups, joins, missing, onGetMissing, onClose } = props;

	// Refs
	/** The dry run that counts: an older one that answers late is not shown. */
	const runRef = useRef<number>(0);

	// State
	const [rule, setRule] = useState<FollowRule>(
		() => follow.rule ?? { seriesId, enabled: true, names: [], sourceIds: [], backupSourceIds: [], startFrom: null, prefs: null },
	);
	const [prefs, setPrefs] = useState<ReleasePrefs>(() => follow.rule?.prefs ?? ownPrefs(base, seriesId));
	const [more, setMore] = useState<boolean>(false);
	const [tried, setTried] = useState<Tried | null>(null);
	const [busy, setBusy] = useState<boolean>(false);
	const [error, setError] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const moreId = useId();
	const { data: installed = [] } = useQuery({ ...sourcesListOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const follows = Boolean(follow.rule);
	const from = rule.startFrom;
	const sources = installed.filter((source) => source.enabled || rule.sourceIds.includes(source.id));
	const whole: FollowRule = { ...rule, prefs: saysNothing(prefs, base) ? null : prefs };
	const want = effective(prefs, base);
	const older = missing.filter((number) => from === null || number < from).length;

	// Functions
	function patch(change: Partial<ReleasePrefs>): void {
		setPrefs((prev) => ({ ...prev, ...change }));
	}

	function toggleSource(id: string): void {
		const picked = rule.sourceIds.includes(id) ? rule.sourceIds.filter((one) => one !== id) : [...rule.sourceIds, id];
		setRule({ ...rule, sourceIds: picked });
	}

	async function tryIt(): Promise<void> {
		runRef.current += 1;
		const run = runRef.current;
		setTried({ state: "asking" });
		const answer = await rulesDryRun(whole).then(
			(decisions): Tried => ({ state: "done", decisions }),
			(cause: unknown): Tried => ({
				state: "failed",
				error: ipcCode(cause) === "no_source" ? t("rules.error.no_source") : ipcMessage(cause, t("undo.failed")),
			}),
		);
		if (runRef.current === run) setTried(answer);
	}

	function back(): void {
		runRef.current += 1;
		setTried(null);
	}

	async function save(): Promise<void> {
		setBusy(true);
		setError(null);
		try {
			await follow.save(whole);
			onClose();
		} catch (cause) {
			setError(ipcMessage(cause, t("undo.failed")));
		}
		setBusy(false);
	}

	function renderTried(now: Tried): ReactNode {
		if (now.state === "asking") {
			return (
				<p role="status" className="flex items-center gap-2.5 py-6 text-[14px] text-muted-foreground">
					<SpinnerGapIcon aria-hidden weight="bold" className="size-4 motion-safe:animate-spin" />
					{t("rules.try.asking")}
				</p>
			);
		}
		if (now.state === "failed") return <FormError className="py-6 text-[13.5px]">{now.error}</FormError>;
		if (now.decisions.length === 0) return <p className="py-6 text-[14px] text-pretty text-muted-foreground">{t("rules.try.nothing")}</p>;
		return <DecisionList when="published" decisions={now.decisions} label={t("rules.try.title")} />;
	}

	return (
		<>
			<Header className="shrink-0 gap-0">
				<Title className="line-clamp-2 pr-10 font-heading text-[23px] leading-tight font-bold tracking-tight">
					{tried ? t("rules.try.title") : t(follows ? "rules.edit.title" : "rules.new.title", { name })}
				</Title>
				<Description className="mt-2 text-[14px] leading-relaxed text-pretty text-muted-foreground">
					{tried ? t("rules.try.body") : ruleText(want, mode, next, t)}
				</Description>
			</Header>
			<div data-rule-body className="-mx-2 mt-2 min-h-0 flex-1 [scrollbar-width:thin] overflow-x-hidden overflow-y-auto px-2">
				{tried ? (
					renderTried(tried)
				) : (
					<>
						<section className="border-b border-border/50 py-3.5">
							<h3 className="text-[13.5px] font-medium">{t("rules.start")}</h3>
							<p className="mt-0.5 mb-3 text-[12px] leading-snug text-muted-foreground">
								{t(from === null ? "rules.start.now.hint" : "rules.start.at.hint", { mode })}
							</p>
							<div className="flex flex-wrap items-center gap-3">
								<Segmented<"now" | "at">
									aria-label={t("rules.start")}
									value={from === null ? "now" : "at"}
									onValueChange={(value): void => setRule({ ...rule, startFrom: value === "now" ? null : (follow.rule?.startFrom ?? next?.number ?? 1) })}
									options={[
										{ value: "now", label: t("rules.start.now") },
										{ value: "at", label: t("rules.start.at", { mode }) },
									]}
								/>
								{from !== null && (
									<NumberStepper
										min={0}
										step={1}
										max={9999}
										value={from}
										ariaLabel={t("rules.start.at", { mode })}
										onChange={(startFrom): void => setRule({ ...rule, startFrom })}
									/>
								)}
							</div>
						</section>
						{older > 0 && (
							<div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 py-3.5">
								<p className="min-w-0 flex-1 text-[13.5px] text-pretty text-foreground/85">{t("rules.missing", { mode, count: older })}</p>
								<Button type="button" variant="outline" onClick={onGetMissing} className="h-9 rounded-full px-4 text-[13px]">
									<DownloadSimpleIcon aria-hidden weight="bold" className="size-4" />
									{t("rules.missing.get")}
								</Button>
							</div>
						)}
						<MainPrefs prefs={prefs} base={base} known={groups} onChange={patch} />
						<button
							type="button"
							data-rule-more
							aria-expanded={more}
							aria-controls={more ? moreId : undefined}
							onClick={(): void => setMore(!more)}
							className={cn(
								FOCUS_RING,
								"-mx-2 my-2 flex h-10 w-[calc(100%+1rem)] items-center justify-between rounded-xl px-2 text-[14px] font-semibold hover:bg-foreground/6",
							)}
						>
							{t("rules.more")}
							<CaretDownIcon
								aria-hidden
								weight="bold"
								className={cn("size-4 transition-transform duration-300 motion-reduce:transition-none", more && "rotate-180")}
							/>
						</button>
						<Fold open={more}>
							<div id={moreId}>
								<WordsField
									words={rule.names}
									label={t("rules.names")}
									hint={t("rules.names.hint")}
									placeholder={t("rules.names.add")}
									onChange={(names): void => setRule({ ...rule, names })}
								/>
								{sources.length > 1 && (
									<fieldset className="m-0 border-0 border-b border-border/50 p-0 py-3.5">
										<legend className="float-left w-full p-0 text-[13.5px] font-medium">{t("rules.sources")}</legend>
										<p className="clear-both mt-0.5 text-[12px] leading-snug text-muted-foreground">
											{t(rule.sourceIds.length === 0 ? "rules.sources.all" : "rules.sources.some")}
										</p>
										<div className="mt-2 flex flex-wrap gap-2">
											{sources.map((source) => {
												const on = rule.sourceIds.includes(source.id);
												return (
													<button
														type="button"
														key={source.id}
														aria-pressed={on}
														onClick={(): void => toggleSource(source.id)}
														className={cn(
															FOCUS_RING,
															"h-8 max-w-full truncate rounded-full border px-3.5 text-[13px] font-medium transition-colors",
															on ? "border-primary bg-primary text-primary-foreground" : "border-border/70 hover:bg-foreground/8",
														)}
													>
														{source.name}
													</button>
												);
											})}
										</div>
									</fieldset>
								)}
								<MorePrefs prefs={prefs} base={base} onChange={patch} />
							</div>
						</Fold>
					</>
				)}
			</div>
			<FormError className="shrink-0 pt-3">{error}</FormError>
			{!tried && joins && <p className="shrink-0 pt-3 text-[12.5px] text-muted-foreground">{t("rules.joins")}</p>}
			<Footer className="shrink-0 flex-row flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-4">
				{tried ? (
					<Button type="button" variant="outline" onClick={back} className="mr-auto h-9 rounded-full px-4 text-[13px]">
						<ArrowLeftIcon aria-hidden weight="bold" className="size-4" />
						{t("rules.try.back")}
					</Button>
				) : (
					<Button
						type="button"
						variant="outline"
						disabled={busy}
						data-rule-try
						onClick={(): void => void tryIt()}
						className="mr-auto h-9 rounded-full px-4 text-[13px]"
					>
						{t("rules.try")}
					</Button>
				)}
				<Close
					render={
						<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]">
							{t("series.cancel")}
						</Button>
					}
				/>
				<Button type="button" disabled={busy} data-rule-save onClick={(): void => void save()} className="h-9 rounded-full px-5 text-[13px]">
					{t(follows ? "rules.save" : "rules.follow")}
				</Button>
			</Footer>
		</>
	);
}

/**
 * *Follow* a series, or change how (`trackers-rules.md` §5): the rule as a sentence, the groups in order and how it has to look, the rest
 * behind *More*, and *Try it* with what is not saved yet.
 *
 * @example
 * ```tsx
 * <RuleDialog mode="anime" seriesId={7} name="Frieren" follow={follow} open={open} onClose={close} … />
 * ```
 */
export default function RuleDialog({ open, ...props }: RuleDialogProps): ReactNode {
	const { onClose, follow } = props;

	// Functions
	function onOpenChange(next: boolean): void {
		if (!next) onClose();
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<Content
				size="lg"
				open={open}
				dismissible
				showCloseButton
				backdrop="blur"
				position="center"
				onOpenChange={onOpenChange}
				className="max-h-[min(780px,88dvh)]"
			>
				{follow.base && follow.rule !== undefined && <RuleForm {...props} base={follow.base} />}
			</Content>
		</Dialog>
	);
}
