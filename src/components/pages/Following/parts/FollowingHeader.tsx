import { ArrowsClockwiseIcon, CalendarPlusIcon } from "@phosphor-icons/react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import RefreshIcon from "@/components/ui/dither/RefreshIcon.tsx";
import { relative } from "@/components/pages/Home/utils/words.ts";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type FollowingHeaderProps = {
	mode: Mode;
	now: number;
	/** `null` until it is known. */
	count: number | null;
	/** There are rules or groups to look for. */
	looks: boolean;
	/** The Calendar also has series that are not the user's. */
	offers: boolean;
	lastLookAt: number | null;
	looking: boolean;
	onRun: () => void;
};

/**
 * Page title row: "Following 追跡", how many and when the sources were last asked, *Run now* and the way to the Calendar.
 *
 * @example
 * ```tsx
 * <FollowingHeader mode="anime" now={now} count={5} looks offers lastLookAt={at} looking={false} onRun={run} />
 * ```
 */
export default function FollowingHeader({ mode, now, count, looks, offers, lastLookAt, looking, onRun }: FollowingHeaderProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const checked = lastLookAt === null ? null : t("following.checked", { when: relative(Math.min(lastLookAt, now), intl, now) });

	return (
		<PageHeader
			mark="追跡"
			title={t("nav.following")}
			className="flex-wrap gap-y-4"
			eyebrow={[count !== null && t("following.eyebrow", { mode, count }), looks && checked].filter(Boolean).join(" · ")}
		>
			<div className="flex flex-wrap gap-2">
				{looks && (
					<Button size="lg" data-run-now onClick={onRun} disabled={looking} className="h-10 shrink-0 rounded-full px-5 text-[13.5px]">
						<RefreshIcon icon={ArrowsClockwiseIcon} busy={looking} className="size-4" />
						{t(looking ? "following.running" : "following.run")}
					</Button>
				)}
				{count !== 0 && (
					<Link
						to={offers ? "/Calendar?list=all" : "/Calendar"}
						className={cn(
							FOCUS_RING,
							"inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-border px-4 text-[13.5px] font-medium transition-colors hover:bg-foreground/5",
						)}
					>
						<CalendarPlusIcon aria-hidden weight="bold" className="size-4" />
						{t(offers ? "following.fromCalendar" : "nav.calendar")}
					</Link>
				)}
			</div>
		</PageHeader>
	);
}
