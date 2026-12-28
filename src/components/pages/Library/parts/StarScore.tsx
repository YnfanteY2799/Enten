import { StarHalfIcon, StarIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";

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
 * score already takes it away. Pointing at a star shows what it would be.
 *
 * @example
 * ```tsx
 * <StarScore title="Frieren" score={9} onChange={(score) => edits.setScore(item, score)} />
 * ```
 */
export default function StarScore({ title, score, onChange, plain = false, className }: StarScoreProps): ReactNode {
	// State
	const [aimed, setAimed] = useState<number | null>(null);

	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const drawn = aimed ?? score;
	const tone = plain ? { on: "text-primary", off: "text-muted-foreground" } : { on: "text-amber-300", off: "text-white/70" };

	return (
		<fieldset onPointerLeave={(): void => setAimed(null)} className={cn("m-0 flex min-w-0 border-0 p-0", className)}>
			<legend className="sr-only">
				{score === null ? t("library.score.none", { name: title }) : t("library.score.now", { name: title, n: intl.formatNumber(score) })}
			</legend>
			{STARS.map((value) => {
				const full = drawn !== null && drawn >= value - 0.5;
				const half = !full && drawn !== null && drawn >= value - 1.5;
				const Glyph = half ? StarHalfIcon : StarIcon;
				return (
					<button
						key={value}
						type="button"
						aria-pressed={score === value}
						aria-label={t("library.score.set", { n: value })}
						title={t(score === value ? "library.score.clear" : "library.score.set", { n: value })}
						onClick={(): void => {
							setAimed(null);
							onChange(score === value ? null : value);
						}}
						onPointerEnter={({ pointerType }): void => setAimed(pointerType === "mouse" && value !== score ? value : null)}
						className={cn(FOCUS_RING, "grid h-8 min-w-6 flex-1 place-items-center rounded-lg", plain ? "hover:bg-foreground/8" : "hover:bg-white/12")}
					>
						<Glyph
							aria-hidden
							weight={full || half ? "fill" : "bold"}
							className={cn(
								"size-4 transition-[scale,color] duration-150 motion-reduce:transition-none",
								full || half ? tone.on : tone.off,
								aimed === value && "scale-125",
							)}
						/>
					</button>
				);
			})}
		</fieldset>
	);
}
