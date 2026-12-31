import { useEffect, useState, type ReactNode } from "react";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { nextWhen } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { CARD, EYEBROW } from "./card.ts";

import type { NextAiring } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

type CountdownProps = { mode: Mode; next: NextAiring; className?: string };

/** How long is left, as days, hours, minutes and seconds. */
function split(ms: number): Array<{ unit: "d" | "h" | "m" | "s"; value: number }> {
	const seconds = Math.max(0, Math.floor(ms / 1000));
	return [
		{ unit: "d", value: Math.floor(seconds / 86_400) },
		{ unit: "h", value: Math.floor(seconds / 3600) % 24 },
		{ unit: "m", value: Math.floor(seconds / 60) % 60 },
		{ unit: "s", value: seconds % 60 },
	];
}

/** The unit, its date and the digits, without a card around them. What is only about right has no minutes and seconds. */
export function CountdownBody({ mode, next }: Omit<CountdownProps, "className">): ReactNode {
	const { at, unit, about } = next;

	// State
	const [now, setNow] = useState<number>(() => Date.now());

	// Hooks
	const words = useIntl();

	// Constants
	const { t } = words;
	const left = split(at - now);
	const shown = about ? left.slice(0, 2) : left;

	// Effects
	useEffect(() => {
		const id = window.setInterval(() => setNow(Date.now()), 1000);
		return (): void => window.clearInterval(id);
	}, []);

	return (
		<>
			<p className="text-[14px] text-muted-foreground">
				<span className="font-heading text-[16px] font-semibold text-foreground">
					{t(`library.unit.${mode === "anime" ? "episode" : "chapter"}`, { n: unit })}
				</span>
				{" · "}
				{nextWhen(next, words)}
			</p>
			{at > now ? (
				<p aria-hidden className="mt-2.5 flex items-baseline gap-2.5 font-heading tabular-nums">
					{shown.map((part) => (
						<span key={part.unit} className="flex items-baseline gap-1">
							<span className="text-[32px] leading-none font-semibold">{part.unit === "d" ? part.value : String(part.value).padStart(2, "0")}</span>
							<span className="font-sans text-[11.5px] font-medium text-muted-foreground uppercase">{t(`series.next.${part.unit}`)}</span>
						</span>
					))}
				</p>
			) : (
				<p className="mt-2.5 text-[14px]">{t(about ? "series.next.nowAbout" : "series.next.now")}</p>
			)}
		</>
	);
}

/**
 * When the next episode or chapter comes out, counting down. In the column beside the series it goes in a card that folds (`CountdownBody`).
 *
 * Trap: a screen reader gets the date only. The digits change every second.
 *
 * @example
 * ```tsx
 * <Countdown mode="anime" next={nextAiring} />
 * ```
 */
export default function Countdown({ className, ...rest }: CountdownProps): ReactNode {
	const { t } = useIntl();
	const label = t("series.next.label", { mode: rest.mode });
	return (
		<section aria-label={label} className={cn(CARD, "p-4", className)}>
			<h2 className={cn(EYEBROW, "mb-1")}>{label}</h2>
			<CountdownBody {...rest} />
		</section>
	);
}
