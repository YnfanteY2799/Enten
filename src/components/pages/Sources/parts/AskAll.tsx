import { ArrowRightIcon, MagnifyingGlassIcon, UsersThreeIcon } from "@phosphor-icons/react";
import { MOTION_EASE_OUT, SPRING_LAYOUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { askedRows, askSummary, type AskSummary } from "../utils/askAll.ts";
import Checkbox from "@/components/ui/animated/form/checkbox/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import Input from "@/components/ui/animated/form/input/index.tsx";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useMemo, useState, type ReactNode } from "react";
import useAskAll from "../utils/useAskAll.ts";
import { Link } from "react-router";
import AskAllRow from "./AskAllRow.tsx";

import type { MessageValues } from "@/utils/i18n/types.ts";
import type { Source } from "@/api/Sources/index.ts";

type AskAllProps = {
	/** Every source of the mode, resting ones too. */
	sources: ReadonlyArray<Source>;
	onOpenSource: (id: string) => void;
};

function summaryText({ asked, found, most, alone }: AskSummary, t: (id: string, values?: MessageValues) => string): string {
	if (found === 0) return t("sources.ask.summary.none", { asked });
	const parts = [t("sources.ask.summary.found", { found, asked })];
	if (most && most.id === alone?.source.id) return [...parts, t("sources.ask.summary.both", { name: most.name, count: alone.count })].join(" ");
	if (most) parts.push(t("sources.ask.summary.most", { name: most.name }));
	if (alone) parts.push(t("sources.ask.summary.alone", { name: alone.source.name, count: alone.count }));
	return parts.join(" ");
}

/**
 * *Ask them all*: one title, asked of every source at once, and their answers side by side: how many releases each has, how many of those
 * nobody else has, in what quality, how fast. It is what the order, a source to rest or a new one is decided on.
 *
 * Trap: it searches for real, so it waits for the button (or Enter). Resting sources are only asked when their box is ticked.
 *
 * @example
 * ```tsx
 * <AskAll key={mode} sources={sources} onOpenSource={openSheet} />
 * ```
 */
export default function AskAll({ sources, onOpenSource }: AskAllProps): ReactNode {
	// State
	const [title, setTitle] = useState<string>("");
	const [withResting, setWithResting] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const reduceMotion = useReducedMotion() === true;
	const { asking, ask, clear } = useAskAll();

	// Memoized Constants
	// One the 18+ filter keeps out cannot be asked, not even with the resting ones.
	const ordered = useMemo(() => sources.filter((source) => !source.ineligible).sort((a, b) => a.priority - b.priority), [sources]);
	const rows = useMemo(() => {
		if (!asking) return [];
		const ids = new Set(asking.ids);
		return askedRows(
			ordered.filter((source) => ids.has(source.id)),
			asking.results,
			asking.running,
		);
	}, [ordered, asking]);

	// Constants
	const resting = ordered.filter((source) => !source.enabled).length;
	const targets = withResting ? ordered : ordered.filter((source) => source.enabled);
	const running = asking?.running ?? false;
	const answered = Object.keys(asking?.results ?? {}).length;
	const most = Math.max(1, ...rows.map((row) => row.result?.total ?? 0));

	// Functions
	function run(): void {
		void ask(title.trim(), targets);
	}

	return (
		<section
			aria-labelledby="sources-ask"
			data-test="ask-all"
			className="@container mt-6 mb-7 rounded-3xl bg-card/70 p-2 pt-3 ring-1 ring-border/70 sm:p-3 sm:pt-4"
		>
			<div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-3 pt-1 pb-3">
				<div className="min-w-0 flex-1 basis-64">
					<SectionTitle id="sources-ask" icon={UsersThreeIcon} mark="聞き比べ" size="sm">
						{t("sources.ask.title")}
					</SectionTitle>
					<p className="m-0 mt-1.5 ps-12 text-[14px] text-foreground/75">{t("sources.ask.hint")}</p>
				</div>
				<div className="flex min-w-0 flex-[1.6] basis-88 flex-wrap items-center justify-end gap-x-4 gap-y-2.5">
					{resting > 0 && (
						// biome-ignore lint/a11y/noLabelWithoutControl: the checkbox inside is the control.
						<label className="flex items-center gap-2 text-[14px] text-foreground/75">
							<Checkbox checked={withResting} disabled={running} onCheckedChange={(checked): void => setWithResting(checked === true)} />
							{t("sources.ask.resting", { count: resting })}
						</label>
					)}
					<div className="flex max-w-110 min-w-0 flex-1 basis-80 items-center gap-2">
						<div className="min-w-0 flex-1">
							<Input
								isClearable
								value={title}
								isDisabled={running}
								onValueChange={setTitle}
								onClear={clear}
								className="[&_input]:h-10 [&_input]:text-[14px]"
								aria-label={t("sources.ask.field")}
								placeholder={t("sources.ask.placeholder")}
								startContent={<MagnifyingGlassIcon className="size-4 text-muted-foreground" />}
								onKeyDown={(event): void => {
									if (event.key === "Enter" && !event.nativeEvent.isComposing) run();
								}}
							/>
						</div>
						<Button
							type="button"
							size="sm"
							disabled={running || title.trim() === "" || targets.length === 0}
							className="h-10 shrink-0 rounded-full px-4 text-[14px] tabular-nums"
							onClick={run}
						>
							{running ? t("sources.ask.running", { done: answered, total: asking?.ids.length ?? 0 }) : t("sources.ask.run", { count: targets.length })}
						</Button>
					</div>
				</div>
			</div>

			<AnimatePresence initial={false}>
				{asking && (
					<m.div
						key="answers"
						className="overflow-clip"
						initial={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
						animate={reduceMotion ? { opacity: 1 } : { height: "auto", opacity: 1 }}
						exit={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
						transition={{ duration: 0.28, ease: MOTION_EASE_OUT }}
					>
						<div className="border-t border-border/60 px-3 pt-4 pb-2">
							<div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
								<p role="status" className="m-0 min-w-0 flex-1 basis-80 text-[15.5px] leading-snug text-foreground">
									<span className="font-heading text-[17px] font-semibold">{asking.title}</span>
									{" · "}
									{running ? t("sources.ask.asking") : summaryText(askSummary(rows), t)}
								</p>
								<Link
									to={`/Search?q=${encodeURIComponent(asking.title)}`}
									className="inline-flex items-center gap-1.5 rounded-sm text-[14px] font-medium text-foreground/80 underline-offset-4 hover:text-primary hover:underline"
								>
									{t("sources.ask.openSearch")}
									<ArrowRightIcon aria-hidden weight="bold" className="size-3.5" />
								</Link>
							</div>
							<p className="m-0 mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-foreground/70">
								<span className="inline-flex items-center gap-2">
									<span aria-hidden className="h-2 w-4 rounded-full bg-primary" />
									{t("sources.ask.legend.only")}
								</span>
								<span className="inline-flex items-center gap-2">
									<span aria-hidden className="h-2 w-4 rounded-full bg-primary/30" />
									{t("sources.ask.legend.shared")}
								</span>
							</p>
						</div>
						<ul className="m-0 list-none p-0">
							{rows.map((row) => (
								<m.li
									key={row.source.id}
									layout={reduceMotion ? false : "position"}
									transition={SPRING_LAYOUT}
									className="relative rounded-2xl px-3 py-3 after:absolute after:inset-x-3 after:bottom-0 after:h-px after:bg-border/60 last:after:hidden"
								>
									<AskAllRow row={row} most={most} onOpen={(): void => onOpenSource(row.source.id)} />
								</m.li>
							))}
						</ul>
					</m.div>
				)}
			</AnimatePresence>
		</section>
	);
}
