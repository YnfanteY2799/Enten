import { CalendarPlusIcon, MagnifyingGlassIcon, UsersThreeIcon } from "@phosphor-icons/react";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

const ACTION = cn(
	FOCUS_RING,
	"inline-flex h-10 items-center gap-2 rounded-full border border-border px-5 text-[13.5px] font-medium transition-colors hover:bg-foreground/5",
);

type FollowingEmptyProps = {
	mode: Mode;
	/** The Calendar has more than what is the user's already. */
	offers: boolean;
};

/**
 * Nobody is followed yet, and where to find someone.
 *
 * @example
 * ```tsx
 * <FollowingEmpty mode="anime" offers />
 * ```
 */
export default function FollowingEmpty({ mode, offers }: FollowingEmptyProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<KaomojiEmpty
			key={mode}
			kind="following"
			mascot="posting"
			line={t("following.empty", { mode })}
			hint={t("following.empty.hint", { mode })}
			action={
				<div className="flex flex-wrap justify-center gap-2">
					{offers && (
						<Link to="/Calendar?list=all" className={ACTION}>
							<CalendarPlusIcon aria-hidden weight="bold" className="size-3.5" />
							{t("following.fromCalendar")}
						</Link>
					)}
					<Link to="/Search" className={ACTION}>
						<MagnifyingGlassIcon aria-hidden weight="bold" className="size-3.5" />
						{t("following.empty.search")}
					</Link>
					<Link to="/Following?tab=people" className={ACTION}>
						<UsersThreeIcon aria-hidden weight="bold" className="size-3.5" />
						{t("following.tab.people")}
					</Link>
				</div>
			}
		/>
	);
}
