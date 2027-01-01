import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { BellSimpleIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { ReactNode } from "react";

type FollowMarkProps = { series: SeriesCard; followed: boolean; opening: string | null; onClick: () => void; className?: string };

/**
 * *Follow* on a card: a bell, filled once the series is followed. Both open the rule.
 *
 * @example
 * ```tsx
 * <FollowMark series={series} followed={false} opening={null} onClick={edit} />
 * ```
 */
export default function FollowMark({ series, followed, opening, onClick, className }: FollowMarkProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const label = followed ? t("rules.edit.title", { name: series.title }) : t("rules.new.title", { name: series.title });

	return (
		<button
			type="button"
			title={label}
			data-follow-mark
			onClick={onClick}
			aria-label={label}
			disabled={opening !== null}
			aria-busy={opening === seriesKey(series)}
			className={cn(
				FOCUS_RING,
				"grid size-8 cursor-pointer place-items-center rounded-full ring-1 transition-colors aria-busy:animate-pulse",
				followed ? "bg-primary text-primary-foreground ring-transparent" : "bg-card/92 text-foreground ring-foreground/12 hover:bg-card hover:text-primary",
				className,
			)}
		>
			<BellSimpleIcon aria-hidden weight={followed ? "fill" : "bold"} className="size-4" />
		</button>
	);
}
