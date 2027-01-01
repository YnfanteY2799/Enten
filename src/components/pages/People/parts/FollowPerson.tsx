import usePersonFollows from "@/components/pages/Following/utils/usePersonFollows.ts";
import { BellIcon, BellSlashIcon, CheckIcon, PlusIcon } from "@phosphor-icons/react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { Person } from "@/api/People/index.ts";
import type { ReactNode } from "react";

/**
 * *Follow* on a profile: Enten looks once a day for a new work and says so (F149). It never downloads anything.
 *
 * Trap: nothing at all for a character (their series have new works, they do not), and while AniList is not the main tracker, unless they are
 * followed already.
 *
 * @example
 * ```tsx
 * <FollowPerson person={detail.person} />
 * ```
 */
export default function FollowPerson({ person }: { person: Person }): ReactNode {
	// Hooks
	const t = useT();
	const { main } = useSettingsSlice("trackers").value;
	const { people, follow, unfollow, setAlerts } = usePersonFollows(person.mode);

	// Constants
	const known = people?.find(({ id }) => id === person.id);
	if (!people || person.kind === "character" || (!known && main !== "anilist")) return null;

	return (
		<div data-follow-person className="flex flex-wrap items-center gap-2">
			<Button
				type="button"
				aria-pressed={Boolean(known)}
				title={t("people.follow.hint")}
				variant={known ? "outline" : "default"}
				onClick={(): void => (known ? unfollow(known) : follow(person))}
				className="h-10 rounded-full px-5 text-[13.5px]"
			>
				{known ? <CheckIcon aria-hidden weight="bold" className="size-4" /> : <PlusIcon aria-hidden weight="bold" className="size-4" />}
				{t(known ? "rules.following" : "rules.follow")}
			</Button>
			{known && (
				<Button
					type="button"
					variant="ghost"
					aria-pressed={known.alerts}
					onClick={(): void => setAlerts(known, !known.alerts)}
					className="h-10 rounded-full px-4 text-[13.5px]"
				>
					{known.alerts ? <BellIcon aria-hidden weight="fill" className="size-4 text-primary" /> : <BellSlashIcon aria-hidden className="size-4" />}
					{t(known.alerts ? "people.follow.alertsOn" : "people.follow.alertsOff")}
				</Button>
			)}
		</div>
	);
}
