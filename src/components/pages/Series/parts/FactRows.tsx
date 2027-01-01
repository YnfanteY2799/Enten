import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { EYEBROW } from "./card.ts";

import type { Row } from "../utils/detailRows.ts";
import type { ReactNode } from "react";

/**
 * Facts as lines: what each is on the left, and its value on the right. Nothing when none of them has a value.
 *
 * @example
 * ```tsx
 * <FactRows title={t("series.info.about")} rows={aboutRows(page, words)} />
 * ```
 */
export default function FactRows({ title, rows }: { title?: string; rows: ReadonlyArray<Row> }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const shown = rows.filter(([, value]) => value !== null && value !== "" && value !== undefined);

	if (shown.length === 0) return null;
	return (
		<div>
			{title && <h3 className={cn(EYEBROW, "mb-1")}>{title}</h3>}
			<dl className="m-0 text-[13.5px]">
				{shown.map(([name, value]) => (
					<div key={name} className="flex items-baseline justify-between gap-4 border-b border-border/40 py-2 last:border-b-0">
						<dt className="shrink-0 text-muted-foreground">{t(`series.info.${name}`)}</dt>
						<dd className="m-0 min-w-0 text-right font-medium text-pretty wrap-anywhere tabular-nums">{value}</dd>
					</div>
				))}
			</dl>
		</div>
	);
}
