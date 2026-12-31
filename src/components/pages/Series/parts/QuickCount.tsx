import { MOST_UNITS } from "@/components/pages/Library/parts/editor/DoneField.tsx";
import { MinusIcon, PlusIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useRef, useState, type ReactNode } from "react";
import Rolling from "./Rolling.tsx";

import type { CountDraft } from "@/components/pages/Library/utils/useCountDraft.ts";
import type { SeriesPageModel } from "../utils/useSeriesPage.ts";

type QuickCountProps = {
	page: SeriesPageModel;
	/** From `useCountDraft`, so that what stands beside it can follow. */
	count: CountDraft;
	/** For the slim bar at the top. */
	compact?: boolean;
};

/** The field takes the place of the number that was pressed. Outside the part, so it runs once and not on every key. */
function takeOver(input: HTMLInputElement | null): void {
	input?.focus();
	input?.select();
}

/**
 * How many you have watched or read, one more or one fewer. Press the number to type another. It is one change once the pressing stops.
 *
 * @example
 * ```tsx
 * <QuickCount page={page} count={useCountDraft(page.done, page.setDone)} />
 * ```
 */
export default function QuickCount({ page, count, compact = false }: QuickCountProps): ReactNode {
	// Refs
	/** The field was closed with a key: the number that comes back takes the focus. */
	const returnRef = useRef<boolean>(false);

	// State
	const [typed, setTyped] = useState<string | null>(null);

	// Hooks
	const t = useT();

	// Constants
	const { value, setDraft, save } = count;
	const { done, total, units, detail } = page;
	const label = t(`library.editor.done.${detail.counted === "special" ? "episode" : detail.counted}`);
	const most = Math.max(done, total ?? MOST_UNITS, detail.mode === "anime" ? units.length : 0);
	const round = cn(
		FOCUS_RING,
		"grid shrink-0 place-items-center rounded-full bg-foreground/8 transition-[background-color,scale] hover:bg-foreground/15 active:scale-90 disabled:opacity-35 motion-reduce:transition-none",
		compact ? "size-8" : "size-9",
	);

	// Functions
	function put(to: number): void {
		setDraft(Math.min(most, Math.max(0, to)));
	}

	function onTyped(): void {
		const to = Number.parseInt(typed ?? "", 10);
		setTyped(null);
		if (Number.isFinite(to)) put(to);
	}

	return (
		<fieldset
			data-quick-count
			className="m-0 flex min-w-0 shrink-0 items-center gap-2 border-0 p-0"
			onBlur={(event): void => {
				if (!event.currentTarget.contains(event.relatedTarget)) save();
			}}
		>
			<legend className="sr-only">{label}</legend>
			<button
				type="button"
				title={t("series.count.less")}
				aria-label={t("series.count.less")}
				disabled={value <= 0}
				onClick={(): void => put(value - 1)}
				className={round}
			>
				<MinusIcon aria-hidden weight="bold" className="size-3.5" />
			</button>
			<span className={cn("inline-flex items-baseline gap-1 font-semibold tabular-nums", compact ? "text-[15px]" : "font-heading text-[32px] leading-none")}>
				{typed === null ? (
					<button
						ref={(button): void => {
							if (!button || !returnRef.current) return;
							returnRef.current = false;
							button.focus();
						}}
						type="button"
						title={t("series.count.type")}
						onClick={(): void => setTyped(String(value))}
						aria-label={`${label}: ${String(value)}. ${t("series.count.type")}`}
						className={cn(FOCUS_RING, "rounded-md px-1 hover:bg-foreground/8")}
					>
						<Rolling value={value} />
					</button>
				) : (
					<input
						ref={takeOver}
						type="text"
						value={typed}
						onBlur={onTyped}
						aria-label={label}
						inputMode="numeric"
						style={{ width: `${String(Math.max(2, typed.length) + 1)}ch` }}
						onChange={(event): void => setTyped(event.target.value.replace(/\D/g, "").slice(0, 4))}
						onKeyDown={(event): void => {
							if (event.key !== "Enter" && event.key !== "Escape") return;
							// Else the same Enter presses the number that comes back.
							event.preventDefault();
							returnRef.current = true;
							if (event.key === "Enter") event.currentTarget.blur();
							else setTyped(null);
						}}
						className={cn(FOCUS_RING, "rounded-md bg-foreground/8 px-1 text-center")}
					/>
				)}
				{total !== null && <span className={cn("text-muted-foreground", !compact && "font-sans text-[15px] font-medium")}>/ {total}</span>}
			</span>
			<button
				type="button"
				title={t("series.count.more")}
				aria-label={t("series.count.more")}
				disabled={value >= most}
				onClick={(): void => put(value + 1)}
				className={round}
			>
				<PlusIcon aria-hidden weight="bold" className="size-3.5" />
			</button>
		</fieldset>
	);
}
