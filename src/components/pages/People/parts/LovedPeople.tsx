import SortLines from "@/components/pages/Library/parts/SortLines.tsx";
import { ArrowsDownUpIcon, CheckIcon } from "@phosphor-icons/react";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { LISTS, lovedIn } from "../utils/loved.ts";
import { personLine } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";
import PeopleLoading from "./PeopleLoading.tsx";
import PersonAvatar from "./PersonAvatar.tsx";
import useLoved from "../utils/useLoved.ts";
import PeopleGrid from "./PeopleGrid.tsx";

import type { FavoriteKind, Person } from "@/api/People/index.ts";
import type { Mode } from "@/types/common.ts";

type LovedPeopleProps = {
	mode: Mode;
	/** The ones the search leaves. */
	filter: (person: Person) => boolean;
	searching: boolean;
	/** For an empty search. */
	nobody: ReactNode;
};

/**
 * The *Favorites* tab of People (F157): each kind of people in the user's order. *Change order* turns one of them into a list to drag.
 *
 * @example
 * ```tsx
 * <LovedPeople mode={mode} searching={false} filter={() => true} nobody={null} />
 * ```
 */
export default function LovedPeople({ mode, filter, searching, nobody }: LovedPeopleProps): ReactNode {
	// State
	const [ordering, setOrdering] = useState<FavoriteKind | null>(null);

	// Hooks
	const t = useT();
	const { people, order } = useLoved(mode);

	if (!people) return <PeopleLoading />;
	if (people.length === 0)
		return (
			<KaomojiEmpty
				kind="people-favorites"
				faces={["(♡˙︶˙♡)", "( ˘ ³˘)♥", "(｡♥‿♥｡)"]}
				line={t("people.favorites.none")}
				hint={t("people.favorites.none.hint")}
			/>
		);
	if (!people.some(filter)) return nobody;

	return (
		<div data-loved-people className="flex flex-col gap-9">
			{LISTS[mode].map((list) => {
				const all = lovedIn(people, list);
				const shown = all.filter(filter);
				if (shown.length === 0) return null;
				const sorts = ordering === list && !searching && all.length > 1;
				const id = `loved-${list}`;
				return (
					<section key={list} aria-labelledby={id}>
						<div className="mb-4 flex min-h-9 items-center justify-between gap-4">
							<h2 id={id} className="font-heading text-[22px] leading-tight font-bold">
								{t("people.favorites.list", { kind: list })}
							</h2>
							{all.length > 1 && !searching && (
								<button
									type="button"
									aria-pressed={sorts}
									onClick={(): void => setOrdering(sorts ? null : list)}
									className={cn(
										FOCUS_RING,
										"inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border/70 px-3.5 text-[13px] font-semibold transition-colors hover:bg-foreground/8 aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background",
									)}
								>
									{sorts ? <CheckIcon aria-hidden weight="bold" className="size-3.5" /> : <ArrowsDownUpIcon aria-hidden weight="bold" className="size-3.5" />}
									{t(sorts ? "people.favorites.done" : "library.favorites.order")}
								</button>
							)}
						</div>
						{sorts ? (
							<SortLines
								hint={t("people.favorites.hint")}
								label={t("library.favorites.order")}
								onReorder={(ids): void => order(list, ids)}
								lines={all.map((person) => ({
									id: person.id,
									title: person.name,
									facts: personLine(person, t),
									picture: <PersonAvatar person={person} className="size-14 text-[19px]" />,
								}))}
							/>
						) : (
							<PeopleGrid labelledBy={id} people={shown} />
						)}
					</section>
				);
			})}
		</div>
	);
}
