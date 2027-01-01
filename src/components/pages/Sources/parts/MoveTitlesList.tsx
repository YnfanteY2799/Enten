import Checkbox from "@/components/ui/animated/form/checkbox/index.tsx";
import EmptyNote from "@/components/ui/EmptyNote.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { Source, TitleMatch } from "@/api/Sources/index.ts";
import type { ReactNode } from "react";

type MoveTitlesListProps = {
	from: Source | null;
	/** There is a source to move to. */
	hasTarget: boolean;
	to: string | null;
	/** The name of the one they move to. */
	toName: string;
	/** How many sources are searched to pick *To*. 0: the user picked it. */
	candidates: number;
	loading: boolean;
	rows: ReadonlyArray<TitleMatch>;
	unticked: ReadonlySet<number>;
	onToggle: (seriesId: number) => void;
};

/**
 * The followed titles of *From*, each found or not on *To*; before that, what is missing to look for them.
 *
 * @example
 * ```tsx
 * <MoveTitlesList from={fromSource} hasTarget to="other" toName="Other" candidates={0} loading={false} rows={rows} unticked={unticked} onToggle={toggle} />
 * ```
 */
export default function MoveTitlesList(props: MoveTitlesListProps): ReactNode {
	// Props
	const { from, hasTarget, to, toName, candidates, loading, rows, unticked, onToggle } = props;

	// Hooks
	const t = useT();

	if (from === null) return <EmptyNote>{t("sources.move.pickFrom")}</EmptyNote>;
	if (from.titleCount === 0) return <EmptyNote>{t("sources.move.none", { name: from.name })}</EmptyNote>;
	if (!hasTarget) return <EmptyNote>{t("sources.move.noTarget")}</EmptyNote>;
	if (to === null) return <EmptyNote>{t("sources.move.pickTo")}</EmptyNote>;
	if (loading) {
		return (
			<p role="status" className="text-[13.5px] text-muted-foreground">
				{candidates > 0
					? t("sources.move.lookingMany", { count: from.titleCount, sources: candidates })
					: t("sources.move.looking", { count: from.titleCount, name: toName })}
			</p>
		);
	}
	return (
		<ul className="divide-y divide-border/60 rounded-2xl border border-border/60">
			{rows.map((row) => (
				<li key={row.seriesId} className={cn("flex items-center gap-3 px-4 py-2.5", !row.found && "opacity-60")}>
					<Checkbox
						checked={row.found && !unticked.has(row.seriesId)}
						disabled={!row.found}
						label={row.title}
						onCheckedChange={(): void => onToggle(row.seriesId)}
					/>
					<span className={cn("ms-auto shrink-0 text-[12.5px]", row.found ? "font-medium text-foreground/80" : "text-amber-700 dark:text-amber-400")}>
						{row.found ? t("sources.move.found", { name: toName }) : t("sources.move.notFound", { name: toName })}
					</span>
				</li>
			))}
		</ul>
	);
}
