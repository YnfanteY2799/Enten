import { SPAN, widthOf, widthsFor } from "../utils/width.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useId, type ReactNode } from "react";

import type { HomeBlock, HomeWidth } from "@/api/Home/index.ts";

type WidthPicksProps = { block: HomeBlock; onPick: (width: HomeWidth) => void };

/**
 * *Width* of a section, each as its share of a row. Two that fit share one: halves, or a third beside two thirds.
 *
 * @example
 * ```tsx
 * <WidthPicks block={block} onPick={(width) => onChange({ width })} />
 * ```
 */
export default function WidthPicks({ block, onPick }: WidthPicksProps): ReactNode {
	// Hooks
	const name = useId();
	const t = useT();

	// Constants
	const picked = widthOf(block);

	return (
		<fieldset className="min-w-0">
			<legend className="mb-2 text-[13px] font-medium text-foreground/85">{t("home.config.width")}</legend>
			<div className="grid grid-cols-2 gap-2 @md:grid-cols-4">
				{widthsFor(block.type).map((width) => (
					<label
						key={width}
						className={cn(
							"flex min-w-0 cursor-pointer flex-col gap-2 rounded-[16px] border px-3 pt-3 pb-2 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring",
							width === picked ? "border-primary bg-primary/8" : "border-border/70 hover:border-foreground/30",
						)}
					>
						<input type="radio" name={name} value={width} checked={width === picked} onChange={(): void => onPick(width)} className="sr-only" />
						<span aria-hidden className="grid h-6 grid-cols-6 gap-1">
							<span
								style={{ gridColumn: `span ${SPAN[width]}` }}
								className={cn("rounded-[5px] transition-colors", width === picked ? "bg-primary/70" : "bg-foreground/30")}
							/>
							{SPAN[width] < 6 && (
								<span style={{ gridColumn: `span ${6 - SPAN[width]}` }} className="rounded-[5px] border border-dashed border-foreground/25" />
							)}
						</span>
						<span className={cn("truncate text-center text-[12.5px] font-medium", width === picked ? "text-foreground" : "text-muted-foreground")}>
							{t(`home.width.${width}`)}
						</span>
					</label>
				))}
			</div>
			<p className="mt-2 text-[12.5px] text-pretty text-muted-foreground">{t("home.config.width.hint")}</p>
		</fieldset>
	);
}
