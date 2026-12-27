import { pickState, pressed } from "../../utils/filter.ts";
import { pickName } from "../../utils/drawerWords.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { pickLabel } from "./PickChip.tsx";

import type { TrayProps } from "./Tray.tsx";
import type { ReactNode } from "react";

type DrawPickProps = TrayProps & {
	pick: "len" | "far";
	choices: ReadonlyArray<{ value: string; drawing: ReactNode; hint?: string }>;
};

/** Choices that are better seen than read: a drawing each, with its name and what it would leave under it. */
export default function DrawPick({ pick, choices, mode, filter, left, onChange }: DrawPickProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<div className="flex flex-wrap gap-2.5">
			{choices.map(({ value, drawing, hint }) => {
				const state = pickState(filter[pick], value);
				const count = left(pick, value);
				const name = pickName(pick, value, mode, t);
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
							"min-w-24 flex-1 rounded-[6px] border px-2 pt-3 pb-2.75 text-center transition-[border-color,transform] duration-200 hover:-translate-y-0.75 motion-reduce:transform-none",
							state === null ? "border-border hover:border-foreground" : "border-primary",
							state === true && "bg-primary/14",
						)}
					>
						<span aria-hidden className={cn("mb-2.25 flex h-19 items-end justify-center", state === null && count === 0 && "opacity-45")}>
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
