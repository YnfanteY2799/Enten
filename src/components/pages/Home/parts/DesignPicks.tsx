import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { DESIGNS } from "../utils/design.ts";

import type { HomeDesign } from "@/stores/settingsStore.ts";
import type { ReactNode } from "react";

const INK = "block bg-foreground/18";

/** Each design as a page seen from far away. */
const SKETCH: Record<HomeDesign, ReactNode> = {
	original: (
		<span className="flex h-full flex-col gap-1.5">
			<span className={cn(INK, "h-2 w-7 rounded-full bg-foreground/45")} />
			<span className={cn(INK, "h-6 rounded-[5px]")} />
			<span className="flex flex-1 gap-1.5">
				{[0, 1, 2, 3].map((place) => (
					<span key={place} className={cn(INK, "flex-1 rounded-[4px]")} />
				))}
			</span>
		</span>
	),
	bento: (
		<span className="grid h-full grid-cols-3 grid-rows-2 gap-1 rounded-[9px] bg-primary/45 p-1">
			<span className="col-span-2 rounded-[5px] bg-card" />
			<span className="rounded-[5px] bg-card" />
			<span className="rounded-[5px] bg-card" />
			<span className="col-span-2 rounded-[5px] bg-card" />
		</span>
	),
	magazine: (
		<span className="flex h-full flex-col gap-1.5">
			<span className="block h-0.75 bg-foreground/70" />
			<span className={cn(INK, "h-4.5 w-3/5 bg-foreground/55")} />
			<span className="block h-px bg-foreground/60" />
			<span className="flex flex-1 gap-2">
				<span className={cn(INK, "flex-2")} />
				<span className="flex flex-1 flex-col gap-1 border-t-2 border-foreground/60 pt-1">
					<span className={cn(INK, "h-1 w-full")} />
					<span className={cn(INK, "h-1 w-4/5")} />
					<span className={cn(INK, "h-1 w-full")} />
				</span>
			</span>
		</span>
	),
};

/**
 * *Design*: how the whole of this mode's Home looks. The sections stay as they are.
 *
 * @example
 * ```tsx
 * <DesignPicks picked="bento" onPick={(design) => save(design)} />
 * ```
 */
export default function DesignPicks({ picked, onPick }: { picked: HomeDesign; onPick: (design: HomeDesign) => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<fieldset aria-label={t("home.design")} className="min-w-0">
			<span aria-hidden className="mb-2.5 block text-[12px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
				{t("home.design")}
			</span>
			<div className="grid gap-3 @xl:grid-cols-3">
				{DESIGNS.map((design) => {
					const on = design === picked;
					return (
						<button
							key={design}
							type="button"
							aria-pressed={on}
							onClick={(): void => {
								if (!on) onPick(design);
							}}
							className={cn(
								FOCUS_RING,
								"flex min-w-0 items-center gap-4 rounded-[22px] border p-3 text-left transition-colors",
								on ? "border-primary/60 bg-primary/10" : "border-border bg-card/75 hover:border-foreground/30 hover:bg-card",
							)}
						>
							<span aria-hidden className="block h-16 w-24 shrink-0 rounded-[12px] bg-background p-2 ring-1 ring-foreground/12 ring-inset">
								{SKETCH[design]}
							</span>
							<span className="min-w-0">
								<span className="block text-[14px] font-semibold text-foreground">{t(`home.design.${design}`)}</span>
								<span className="block text-[12.5px] text-pretty text-muted-foreground">{t(`home.design.${design}.say`)}</span>
							</span>
						</button>
					);
				})}
			</div>
		</fieldset>
	);
}
