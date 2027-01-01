import { BellIcon, BellSlashIcon, CaretRightIcon, CheckIcon } from "@phosphor-icons/react";
import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import PersonAvatar from "@/components/pages/People/parts/PersonAvatar.tsx";
import useOpenSeries from "@/components/pages/Series/utils/useOpenSeries.ts";
import { dueText, personPath } from "@/components/pages/People/utils/words.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import usePersonFollows from "../../utils/usePersonFollows.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { PersonFollow } from "@/api/Rules/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/**
 * The studios, authors and voices that are followed, with the works that are new since (F149). Nothing of them is downloaded.
 *
 * Trap: only AniList knows who made what. With another main tracker the list stays, and a sentence says that nobody looks now.
 *
 * @example
 * ```tsx
 * <PersonRows mode="anime" />
 * ```
 */
export default function PersonRows({ mode }: { mode: Mode }): ReactNode {
	// Hooks
	const t = useT();
	const { main } = useSettingsSlice("trackers").value;
	const { open, opening } = useOpenSeries();
	const { people, unfollow, setAlerts, markSeen } = usePersonFollows(mode);

	// Constants
	const asks = main === "anilist";

	// Functions
	function renderFresh(person: PersonFollow): ReactNode {
		return (
			<div className="mt-2.5 rounded-[18px] bg-primary/7 p-3">
				<div className="flex items-center justify-between gap-3">
					<p className="text-[13.5px] font-semibold">{t("following.people.fresh", { count: person.fresh.length })}</p>
					<Button
						type="button"
						variant="ghost"
						onClick={(): void => markSeen(person)}
						aria-label={`${t("following.seen")}: ${person.name}`}
						className="h-7 rounded-full px-3 text-[13px]"
					>
						<CheckIcon aria-hidden weight="bold" className="size-3.5" />
						{t("following.seen")}
					</Button>
				</div>
				<ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
					{person.fresh.map((series) => (
						<li key={seriesKey(series)}>
							<button
								type="button"
								aria-busy={opening === seriesKey(series)}
								onClick={(): void => void open(series, mode)}
								className={cn(
									FOCUS_RING,
									"flex w-full min-w-0 items-center gap-3 rounded-xl text-left transition-colors hover:bg-foreground/5 aria-busy:opacity-60",
								)}
							>
								<ShelfPicture item={series} className="h-12 w-8.5 shrink-0 rounded-lg ring-1 ring-foreground/10" />
								<span className="min-w-0">
									<span title={series.title} className="block truncate text-[14px] font-medium">
										{series.title}
									</span>
									<span className="block text-[13px] text-muted-foreground tabular-nums">{dueText(series, t)}</span>
								</span>
							</button>
						</li>
					))}
				</ul>
			</div>
		);
	}

	return (
		<section aria-labelledby="following-people" data-people>
			<div className="flex items-baseline justify-between gap-4">
				<h3 id="following-people" className="font-heading text-[19px] font-bold">
					{t("following.people", { mode })}
				</h3>
				<Link to="/People" className={cn(FOCUS_RING, "inline-flex shrink-0 items-center gap-1 rounded-md text-[13.5px] font-medium hover:underline")}>
					{t("following.people.find")}
					<CaretRightIcon aria-hidden weight="bold" className="size-3" />
				</Link>
			</div>
			<p className="text-[13.5px] text-pretty text-muted-foreground">{t(asks ? "following.people.hint" : "following.people.noAnilist")}</p>
			{people && people.length > 0 && (
				<ul className="m-0 mt-2 list-none divide-y divide-border/50 p-0">
					{people.map((person) => (
						<li key={person.id} data-person={person.id} className="py-3.5">
							<div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
								<PersonAvatar person={person} className="size-12 text-[17px]" />
								<div className="min-w-40 flex-1">
									<p className="truncate text-[15px] font-semibold">
										<Link to={personPath(person.id)} title={person.name} className={cn(FOCUS_RING, "rounded-md underline-offset-4 hover:underline")}>
											{person.name}
										</Link>
										{person.nameNative && person.nameNative !== person.name && (
											<span lang="ja" className="ml-2 text-[13px] font-normal text-muted-foreground">
												{person.nameNative}
											</span>
										)}
									</p>
									<p className="truncate text-[13.5px] text-muted-foreground">
										{[t("people.kind", { kind: person.kind }), person.inLibrary > 0 && t("people.works", { mode, count: person.inLibrary })]
											.filter(Boolean)
											.join(" · ")}
									</p>
								</div>
								<div className="ml-auto flex shrink-0 items-center gap-1">
									<button
										type="button"
										aria-pressed={person.alerts}
										title={t("people.follow.alerts")}
										onClick={(): void => setAlerts(person, !person.alerts)}
										aria-label={`${t("people.follow.alerts")}: ${person.name}`}
										className={cn(
											FOCUS_RING,
											"grid size-8 shrink-0 place-items-center rounded-full transition-colors hover:bg-foreground/8",
											person.alerts ? "text-primary" : "text-muted-foreground",
										)}
									>
										{person.alerts ? <BellIcon aria-hidden weight="fill" className="size-4.5" /> : <BellSlashIcon aria-hidden className="size-4.5" />}
									</button>
									<Button
										type="button"
										variant="ghost"
										onClick={(): void => unfollow(person)}
										aria-label={`${t("rules.unfollow")}: ${person.name}`}
										className="-mr-3.5 h-8 shrink-0 rounded-full px-3.5 text-[13px]"
									>
										{t("rules.unfollow")}
									</Button>
								</div>
							</div>
							{person.fresh.length > 0 && renderFresh(person)}
						</li>
					))}
				</ul>
			)}
			{asks && people && people.length === 0 && (
				<p className="mt-4 max-w-[52ch] text-[14px] text-pretty text-muted-foreground">{t("following.people.none", { mode })}</p>
			)}
		</section>
	);
}
