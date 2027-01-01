import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { BellSimpleIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { offsetText } from "../utils/shown.ts";
import { Link } from "react-router";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/**
 * Page title row: "Calendar 暦", whose clock the times are in, and the way to Following.
 *
 * @example
 * ```tsx
 * <CalendarHeader mode="anime" now={now} />
 * ```
 */
export default function CalendarHeader({ mode, now }: { mode: Mode; now: number }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const zone = Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, " ");

	return (
		<PageHeader mark="暦" title={t("nav.calendar")} className="flex-wrap gap-y-4 pb-4" eyebrow={t("calendar.eyebrow", { mode, zone, offset: offsetText(now) })}>
			<Link
				to="/Following"
				className={cn(
					FOCUS_RING,
					"inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-border px-4 text-[13.5px] font-medium transition-colors hover:bg-foreground/5",
				)}
			>
				<BellSimpleIcon aria-hidden weight="bold" className="size-4" />
				{t("nav.following")}
			</Link>
		</PageHeader>
	);
}
