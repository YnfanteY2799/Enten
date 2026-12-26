import { StarHalfIcon, StarIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type StarScoreProps = {
	title: string;
	/** 0–10. */
	score: number | null;
	onChange: (score: number | null) => void;
	/** On the page's own background instead of the dark panel of quick edit. */
	plain?: boolean;
	className?: string;
};

const STARS = [2, 4, 6, 8, 10] as const;

/**
 * The user's score as five stars, each worth 2 of 10. A score from elsewhere can be in between, so a star can be half. The star that is the
 * score already takes it away.
 *
 * @example
 * ```tsx
 * <StarScore title="Frieren" score={9} onChange={(score) => edits.setScore(item, score)} />
 * ```
 */
export default function StarScore({ title, score, onChange, plain = false, className }: StarScoreProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const tone = plain ? { on: "text-primary", off: "text-muted-foreground" } : { on: "text-amber-300", off: "text-white/70" };

	return (
		<fieldset className={cn("m-0 flex min-w-0 border-0 p-0", className)}>
			<legend className="sr-only">
				{score === null ? t("library.score.none", { name: title }) : t("library.score.now", { name: title, n: intl.formatNumber(score) })}
			</legend>
			{STARS.map((value) => {
				const full = score !== null && score >= value - 0.5;
				const half = !full && score !== null && score >= value - 1.5;
				const Glyph = half ? StarHalfIcon : StarIcon;
				return (
					<button
						key={value}
						type="button"
						aria-pressed={score === value}
						aria-label={t("library.score.set", { n: value })}
						title={t(score === value ? "library.score.clear" : "library.score.set", { n: value })}
						onClick={(): void => onChange(score === value ? null : value)}
						className={cn(FOCUS_RING, "grid h-8 min-w-6 flex-1 place-items-center rounded-lg", plain ? "hover:bg-foreground/8" : "hover:bg-white/12")}
					>
						<Glyph aria-hidden weight={full || half ? "fill" : "bold"} className={cn("size-4", full || half ? tone.on : tone.off)} />
					</button>
				);
			})}
		</fieldset>
	);
}
