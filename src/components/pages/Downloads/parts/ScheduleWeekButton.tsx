import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import CalendarIcon from "@/components/ui/animated/Icons/CalendarIcon.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";

/**
 * Opens the weekly schedule in Settings. The calendar turns a page when you point at it, and the name is in the tooltip.
 *
 * Trap: a real link, so it has an address and a middle click works. The icon is `decorative`, or there would be a button inside the link.
 *
 * @example
 * ```tsx
 * <ScheduleWeekButton />
 * ```
 */
export default function ScheduleWeekButton(): ReactNode {
	// State
	const [plays, setPlays] = useState<number>(0);

	// Hooks
	const t = useT();

	// Constants
	const label = t("downloads.controls.week");

	// Functions
	function turnPage(): void {
		setPlays((count) => count + 1);
	}

	return (
		<Tooltip.Provider delay={200} side="top" sideOffset={8} preset="snappy">
			<Tooltip.Trigger
				label={label}
				render={
					<Link
						aria-label={label}
						onFocus={turnPage}
						onPointerEnter={turnPage}
						to="/Settings?g=downloads"
						className={cn(
							FOCUS_RING,
							"inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground/8 transition-colors hover:bg-foreground/15",
						)}
					>
						<CalendarIcon decorative size={19} plays={plays} />
					</Link>
				}
			/>
		</Tooltip.Provider>
	);
}
