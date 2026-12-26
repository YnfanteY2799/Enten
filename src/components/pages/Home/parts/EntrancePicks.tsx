import { ENTRANCES, ITEM, ownEntrance, paceOf, type EntranceKind } from "../utils/entrance.ts";
import { useId, useState, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { cardOf } from "../utils/catalog.ts";
import { m } from "motion/react";

import type { HomeBlock, HomeEntrance } from "@/api/Home/index.ts";

type EntrancePicksProps = { block: HomeBlock; onPick: (entrance: HomeEntrance | undefined) => void };

/** Five cards that come in the way the section would. */
function Sketch({ kind }: { kind: EntranceKind }): ReactNode {
	return (
		<m.span variants={paceOf(kind)} initial={kind === "none" ? false : "hidden"} animate="shown" className="flex h-8 items-end gap-1">
			{[0, 1, 2, 3, 4].map((place) => (
				<m.span key={place} variants={ITEM[kind]} className="block h-8 w-2 rounded-[3px] bg-foreground/30" />
			))}
		</m.span>
	);
}

/**
 * *Animation* of a section: how its cards come in when you reach it. Each choice plays itself under the pointer or the focus, and the live
 * preview plays the one you pick. *Auto* is the layout's own, and follows the layout.
 *
 * @example
 * ```tsx
 * <EntrancePicks block={block} onPick={(entrance) => onChange({ entrance })} />
 * ```
 */
export default function EntrancePicks({ block, onPick }: EntrancePicksProps): ReactNode {
	// State
	/** Which one was last pointed at, and how many times: another number plays it again. */
	const [played, setPlayed] = useState<{ at: string; times: number }>({ at: "", times: 0 });

	// Hooks
	const name = useId();
	const t = useT();

	// Constants
	const picked = block.config.entrance ?? "auto";
	const own = ownEntrance(block.config.layout, cardOf(block));

	return (
		<fieldset className="min-w-0">
			<legend className="mb-2 text-[13px] font-medium text-foreground/85">{t("home.config.entrance")}</legend>
			<div className="grid grid-cols-3 gap-1.5 @sm:grid-cols-5 @3xl:grid-cols-9">
				{(["auto", ...ENTRANCES] as const).map((value) => {
					const play = (): void => setPlayed((prev) => ({ at: value, times: prev.times + 1 }));
					return (
						<label
							key={value}
							onPointerEnter={play}
							className={cn(
								"flex min-w-0 cursor-pointer flex-col items-center gap-2 overflow-hidden rounded-[16px] border px-1 pt-3 pb-2 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-ring",
								value === picked ? "border-primary bg-primary/8" : "border-border/70 hover:border-foreground/30",
							)}
						>
							<input
								type="radio"
								name={name}
								value={value}
								onFocus={play}
								className="sr-only"
								checked={value === picked}
								onChange={(): void => onPick(value === "auto" ? undefined : value)}
							/>
							<span aria-hidden>
								<Sketch key={played.at === value ? played.times : 0} kind={value === "auto" ? own : value} />
							</span>
							<span className={cn("max-w-full truncate text-[12px] font-medium", value === picked ? "text-foreground" : "text-muted-foreground")}>
								{t(`home.entrance.${value}`)}
							</span>
						</label>
					);
				})}
			</div>
			<p className="mt-2 text-[12.5px] text-pretty text-muted-foreground">{t("home.config.entrance.hint")}</p>
		</fieldset>
	);
}
