import { pickState, pressed } from "../../utils/filter.ts";
import { pickName } from "../../utils/drawerWords.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { pickLabel } from "./PickChip.tsx";

import type { TrayProps } from "./Tray.tsx";
import type { ReactNode } from "react";

type DrawPickProps = TrayProps & {
	pick: "len" | "far" | "season";
	choices: ReadonlyArray<{ value: string; drawing: ReactNode; hint?: string }>;
	/** Lower, for small drawings. */
	low?: boolean;
};

/** Choices that are better seen than read: a drawing each, with its name and what it would leave under it. */
export default function DrawPick({ pick, choices, low = false, mode, filter, names, left, onChange }: DrawPickProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="flex flex-wrap gap-2.5">
			{choices.map(({ value, drawing, hint }) => {
				const state = pickState(filter[pick], value);
				const count = left(pick, value);
				const name = pickName(pick, value, mode, t, names);
				return (
					<button
						key={value}
						type="button"
						aria-pressed={state !== null}
						data-pick={state === null ? "any" : state ? "with" : "without"}
						aria-label={t(pickLabel(state), { name: hint ? `${name}, ${hint}` : name, count })}
						onClick={(): void => onChange({ [pick]: pressed(filter[pick], value) })}
						className={cn(
							FOCUS_RING,
							"min-w-24 flex-1 rounded-[16px] border px-3 text-center text-[13.5px] transition-colors",
							state === null ? "border-border/70 hover:border-foreground/40 hover:bg-foreground/5" : "border-primary",
							state === true && "bg-primary/12",
							low ? "pt-3 pb-2.5" : "pt-4 pb-3",
						)}
					>
						<span aria-hidden className={cn("flex items-end justify-center", low ? "mb-1.5 h-9" : "mb-3 h-12", state === null && count === 0 && "opacity-45")}>
							{drawing}
						</span>
						<span className={cn("block font-semibold", state !== null && "text-primary", state === false && "line-through decoration-2")}>{name}</span>
						<span className="text-[12.5px] text-muted-foreground tabular-nums">{hint ? `${hint} · ${count}` : count}</span>
					</button>
				);
			})}
		</div>
	);
}
