import { canFinish, finishOf, noonIn, offersFor } from "../../utils/finish.ts";
import { FIELD_CLASS, FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { dayOf, momentOf } from "../../utils/days.ts";
import { rateText, longText } from "../../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useId, useState, type ReactNode } from "react";

import type { LibraryItem } from "@/api/Library/index.ts";

/** Ten years. Further ahead it is a slip of the finger. */
const MOST_DAYS = 3652;
const NOON_MS = 12 * 3_600_000;
const DAY_MINUTES = 1440;

type FinishFieldProps = {
	item: LibraryItem;
	/** `null` takes the date away. */
	onSave: (finishBy: number | null) => void;
	className?: string;
};

/**
 * *Finish by* (part of F51): a date, and what it takes from today on. Without one, or once it has passed, it offers some.
 *
 * It is not there for a series with nothing left. It is saved when the field is left, as the other dates are.
 *
 * @example
 * ```tsx
 * <FinishField item={item} onSave={(finishBy) => edits.change(item, { finishBy })} />
 * ```
 */
export default function FinishField({ item, onSave, className }: FinishFieldProps): ReactNode {
	// State
	const [draft, setDraft] = useState<string | null>(null);
	const [wrong, setWrong] = useState<boolean>(false);

	// Hooks
	const { t, intl } = useIntl();
	const id = useId();

	// Constants
	const { finishBy, mode } = item;
	const finish = finishOf(item);
	const passed = finish !== null && finish.days <= 0;
	const offers = finish === null || passed ? offersFor(item) : [];
	const [soonest, latest] = [noonIn(0), noonIn(MOST_DAYS)];

	// Functions
	const dateText = (at: number): string => {
		const far = new Date(at).getFullYear() !== new Date().getFullYear();
		return intl.formatDate(at, { day: "numeric", month: "short", year: far ? "numeric" : undefined });
	};

	function save(): void {
		if (draft === null) return;
		const day = momentOf(draft);
		// Noon stays on its day when the computer goes to another time zone.
		const at = day === null ? null : day + NOON_MS;
		const same = draft === dayOf(finishBy);
		const bad = !same && at !== null && (dayOf(at) < dayOf(soonest) || at > latest + NOON_MS);
		setWrong(bad);
		if (bad) return;
		setDraft(null);
		if (!same) onSave(at);
	}

	function pick(at: number | null): void {
		setDraft(null);
		setWrong(false);
		onSave(at);
	}

	function renderTakes(): ReactNode {
		if (!finish) return null;
		if (passed) return t("library.finish.passed", { count: finish.left, when: dateText(finishBy ?? 0) });
		if (finish.left === 0) return t("library.finish.waiting", { mode });
		return (
			<>
				<b className="font-semibold text-foreground">
					{t("library.finish.takes", { rate: rateText(finish, finish.days, t), long: longText(finish.minutes, t) })}
				</b>
				{finish.minutes > DAY_MINUTES && ` ${t("library.finish.much")}`}
				{finish.later > 0 && ` ${t("library.finish.later", { mode, count: finish.later })}`}
				{finish.open && ` ${t("library.finish.open")}`}
			</>
		);
	}

	if (!canFinish(item)) return null;
	return (
		<section data-finish aria-labelledby={`${id}-label`} className={className}>
			<label id={`${id}-label`} htmlFor={id} className="mb-1.5 block text-[13.5px] font-semibold">
				{t("library.finish.label")}
			</label>
			<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
				<input
					id={id}
					type="date"
					onBlur={save}
					aria-invalid={wrong}
					min={dayOf(soonest)}
					max={dayOf(latest)}
					value={draft ?? dayOf(finishBy)}
					aria-describedby={`${id}-takes`}
					onChange={(event): void => {
						setWrong(false);
						setDraft(event.target.value);
					}}
					onKeyDown={(event): void => {
						if (event.key === "Enter") save();
					}}
					className={cn(FIELD_CLASS, "h-10 w-44 text-[13.5px] tabular-nums scheme-light dark:scheme-dark", wrong && "border-destructive")}
				/>
				{offers.map(({ at, rate }) => (
					<button
						key={at}
						type="button"
						data-finish-offer
						onClick={(): void => pick(at)}
						className={cn(
							FOCUS_RING,
							"h-8 rounded-full border border-border px-3 text-[12.5px] font-medium tabular-nums transition-colors hover:border-foreground/40 hover:bg-foreground/5",
						)}
					>
						{t("library.finish.offer", { rate: rate ? rateText(rate, 0, t) : t("library.finish.ends"), when: dateText(at) })}
					</button>
				))}
				{finishBy !== null && (
					<button
						type="button"
						data-finish-clear
						onClick={(): void => pick(null)}
						className={cn(FOCUS_RING, "rounded-md text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline")}
					>
						{t("library.finish.clear")}
					</button>
				)}
			</div>
			<p
				id={`${id}-takes`}
				role={wrong ? "alert" : "status"}
				className={cn("mt-2 text-[13px] text-pretty empty:hidden", wrong ? "text-destructive" : "text-muted-foreground")}
			>
				{wrong ? t("library.finish.wrong") : renderTakes()}
			</p>
		</section>
	);
}
