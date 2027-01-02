import PersonTile from "@/components/pages/People/parts/PersonTile.tsx";
import { personRole } from "@/components/pages/People/utils/words.ts";
import useLoved from "@/components/pages/People/utils/useLoved.ts";
import { LISTS, lovedIn } from "@/components/pages/People/utils/loved.ts";
import { ArrowRightIcon, HeartIcon } from "@phosphor-icons/react";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import useShelfKeys from "../utils/useShelfKeys.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/**
 * Under the favorite series: the favorite studios, staff and characters in one row (F157). Nothing while there are none.
 *
 * @example
 * ```tsx
 * {tab === "favorites" && <LovedRow mode={mode} />}
 * ```
 */
export default function LovedRow({ mode }: { mode: Mode }): ReactNode {
	// Hooks
	const t = useT();
	const { people = [] } = useLoved(mode);
	const keys = useShelfKeys(people.length);

	if (people.length === 0) return null;

	return (
		<section data-loved-row aria-labelledby="library-loved" className="mt-12 min-w-0">
			<div className="flex items-center justify-between gap-4">
				<SectionTitle id="library-loved" icon={HeartIcon} mark="推し">
					{t("people.favorites.title")}
				</SectionTitle>
				<Link
					to="/People?kind=favorites"
					className={cn(FOCUS_RING, "inline-flex shrink-0 items-center gap-1.5 rounded-md text-[13px] text-muted-foreground hover:text-foreground")}
				>
					{t("people.favorites.all")}
					<ArrowRightIcon aria-hidden className="size-3.5" />
				</Link>
			</div>
			<ul
				ref={keys.ref}
				aria-labelledby="library-loved"
				onKeyDown={keys.onKeyDown}
				className="-mx-1.5 mt-2.5 mb-0 flex [scrollbar-width:thin] [scrollbar-color:var(--border)_transparent] list-none gap-2 overflow-x-auto overscroll-x-contain px-1.5 pt-1.5 pb-3"
			>
				{LISTS[mode]
					.flatMap((list) => lovedIn(people, list))
					.map((person, index) => (
						<li key={person.id} className="shrink-0">
							<PersonTile
								person={person}
								stop={index === keys.stop}
								onStop={(): void => keys.onStop(index)}
								line={person.kind === "character" ? (person.seriesTitle ?? personRole(person, t)) : personRole(person, t)}
							/>
						</li>
					))}
			</ul>
		</section>
	);
}
