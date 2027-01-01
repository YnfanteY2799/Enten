import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { NavLink, useLocation } from "react-router";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/** `only`: seasons are planned and looked back on in anime. */
const PAGES: ReadonlyArray<{ id: string; to: string; only?: Mode }> = [
	{ id: "schedule", to: "/Calendar" },
	{ id: "planner", to: "/Calendar/Planner", only: "anime" },
	{ id: "chart", to: "/Calendar/Chart" },
	{ id: "recap", to: "/Calendar/Recap", only: "anime" },
];

/**
 * The pages of the calendar, one line under the title of each of them. The one that is open is always among them.
 *
 * @example
 * ```tsx
 * <CalendarTabs mode="anime" />
 * ```
 */
export default function CalendarTabs({ mode }: { mode: Mode }): ReactNode {
	// Hooks
	const t = useT();
	const { pathname } = useLocation();

	// Constants
	const pages = PAGES.filter(({ only, to }) => only === undefined || only === mode || to === pathname);

	return (
		<nav aria-label={t("nav.calendar")} className="-mx-3 mb-5 flex [scrollbar-width:none] gap-1 overflow-x-auto py-1">
			{pages.map(({ id, to }) => (
				<NavLink
					key={id}
					end
					to={to}
					className={({ isActive }): string =>
						cn(
							FOCUS_RING,
							"relative shrink-0 rounded-full px-3 py-2 text-[15px] whitespace-nowrap transition-colors",
							isActive
								? "font-semibold text-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-full after:bg-primary"
								: "font-medium text-muted-foreground hover:text-foreground",
						)
					}
				>
					{t(`nav.calendar.${id}`)}
				</NavLink>
			))}
		</nav>
	);
}
