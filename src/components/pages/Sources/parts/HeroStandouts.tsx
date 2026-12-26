import { latencyText, sourceTone } from "../utils/index.ts";
import { cn, sourceMonogram } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SourceSeal from "./SourceSeal.tsx";

import type { Standout } from "../utils/standouts.ts";
import type { MessageValues } from "@/utils/i18n/types.ts";
import type { ReactNode } from "react";

type HeroStandoutsProps = {
	standouts: ReadonlyArray<Standout>;
	onOpenSource: (id: string) => void;
	/** `panel`: a panel of its own under the sentence, with seals. `foot`: plain lines at the foot of the board. */
	look: "panel" | "foot";
};

const LABEL_KEY: Record<Standout["kind"], string> = {
	fastest: "sources.board.fastest",
	mostFound: "sources.board.mostFound",
	addsNothing: "sources.board.addsNothing",
	first: "sources.board.first",
};

function figureOf({ kind, source, medianMs, answered }: Standout, t: (id: string, values?: MessageValues) => string): string {
	if (kind === "mostFound") return t("sources.board.foundValue", { count: source.foundCount });
	if (kind === "addsNothing") return t("sources.board.addsNothingValue", { count: source.searchesCompared });
	if (kind === "first") return answered === null ? "" : t("sources.board.firstValue", { pct: Math.round(answered * 100) });
	return medianMs === null ? "" : latencyText(medianMs, t);
}

/**
 * The sources that stand out (`standoutsOf`), each with its figure. A name opens the source's sheet.
 *
 * Why two looks: they fill the hero's shorter side. That is the left one while little is wrong, and the board's foot when the left lists
 * what needs a look.
 *
 * @example
 * ```tsx
 * <HeroStandouts look="panel" standouts={standoutsOf(sources, healthById)} onOpenSource={open} />
 * ```
 */
export default function HeroStandouts({ standouts, onOpenSource, look }: HeroStandoutsProps): ReactNode {
	// Hooks
	const t = useT();

	if (standouts.length === 0) return null;

	const rows = standouts.map((standout) => {
		const { kind, source, more, answered } = standout;
		const label = t(LABEL_KEY[kind]);
		const value = figureOf(standout, t);
		const valueTone = kind === "addsNothing" ? "text-amber-800 dark:text-amber-400" : "text-foreground/75";
		const name = (
			<button
				type="button"
				onClick={(): void => onOpenSource(source.id)}
				className="rounded-sm font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline"
			>
				{more > 0 ? t("sources.board.andMore", { name: source.name, count: more }) : source.name}
			</button>
		);

		if (look === "foot") {
			return (
				<div
					key={kind}
					className="grid min-w-0 grid-cols-[9.5rem_minmax(0,1fr)_auto] items-baseline gap-x-3 py-2 text-[14px] @max-[26rem]:grid-cols-[minmax(0,1fr)_auto] @max-[20rem]:grid-cols-1"
				>
					<dt className="truncate text-foreground/75 @max-[26rem]:col-span-2 @max-[20rem]:col-span-1">{label}</dt>
					<dd className="m-0 min-w-0 truncate">{name}</dd>
					<dd className={cn("m-0 text-end tabular-nums @max-[20rem]:text-start", valueTone)}>{value}</dd>
				</div>
			);
		}

		return (
			<div key={kind} className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3.5 py-2">
				<dt className="col-start-2 row-start-1 truncate text-[13px] leading-snug text-foreground/75">{label}</dt>
				<dd className="col-start-2 row-start-2 m-0 min-w-0 truncate text-[15px] leading-snug">{name}</dd>
				<dd
					className={cn(
						"col-start-3 row-span-2 row-start-1 m-0 text-end text-[14px] tabular-nums @max-[22rem]:col-start-2 @max-[22rem]:row-span-1 @max-[22rem]:row-start-3 @max-[22rem]:text-start",
						valueTone,
					)}
				>
					{value}
				</dd>
				<dd aria-hidden className="col-start-1 row-span-2 row-start-1 m-0 @max-[22rem]:row-span-3">
					<SourceSeal id={source.id} size="sm" label={sourceMonogram(source.name)} tone={sourceTone(source)} answered={answered} />
				</dd>
			</div>
		);
	});

	return look === "foot" ? (
		<dl className="m-0 divide-y divide-border/50 bg-foreground/[0.035] px-5 py-1 @max-[26rem]:px-4">{rows}</dl>
	) : (
		// Solid like the board: the text is small and the sky prints behind it.
		<dl
			data-hero-standouts
			className="@container m-0 divide-y divide-border/60 rounded-2xl bg-[color-mix(in_srgb,var(--ink-surface)_94%,transparent)] px-4 py-1 ring-1 ring-border/60"
		>
			{rows}
		</dl>
	);
}
