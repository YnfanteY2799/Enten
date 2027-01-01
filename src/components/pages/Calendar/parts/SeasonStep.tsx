import { seasonAt, weekIn } from "@/components/pages/Home/utils/season.ts";
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { STEP_BUTTON } from "@/components/pages/Home/utils/looks.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

type SeasonStepProps = {
	now: number;
	/** How many seasons from now. */
	step: number;
	/** The first and the last one it goes to. */
	reach: readonly [number, number];
	onStep: (step: number) => void;
};

const WAYS = [
	{ by: -1, key: "calendar.season.back", icon: CaretLeftIcon },
	{ by: 1, key: "calendar.season.on", icon: CaretRightIcon },
] as const;

/**
 * Which season is shown, with the one before and the one after it.
 *
 * @example
 * ```tsx
 * <SeasonStep now={now} step={-1} reach={[-4, 0]} onStep={go} />
 * ```
 */
export default function SeasonStep({ now, step, reach: [first, last], onStep }: SeasonStepProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const span = seasonAt(now, step);

	return (
		<div className="flex h-11 shrink-0 items-center rounded-full border border-border px-1.5">
			<div aria-live="polite" className="order-2 min-w-34 px-2 text-center">
				<h2 id="season-shown" className="text-[14px] leading-tight font-semibold">
					{t(`home.widget.season.${span.season}`, { year: String(span.year) })}
				</h2>
				{step === 0 && (
					<p className="text-[12px] leading-tight text-muted-foreground tabular-nums">{t("home.widget.season.week", { week: weekIn(span, now) })}</p>
				)}
			</div>
			{WAYS.map(({ by, key, icon: Glyph }) => (
				<button
					key={by}
					type="button"
					title={t(key)}
					aria-label={t(key)}
					disabled={step + by < first || step + by > last}
					onClick={(): void => onStep(step + by)}
					className={by < 0 ? STEP_BUTTON : `${STEP_BUTTON} order-3`}
				>
					<Glyph aria-hidden weight="bold" className="size-4" />
				</button>
			))}
		</div>
	);
}
