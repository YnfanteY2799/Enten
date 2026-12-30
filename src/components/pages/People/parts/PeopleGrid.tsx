import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import { personLine, personPath } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";
import HeartButton from "@/components/pages/Library/parts/HeartButton.tsx";
import PersonAvatar from "./PersonAvatar.tsx";
import useLoved from "../utils/useLoved.ts";
import { Link } from "react-router";

import type { Person } from "@/api/People/index.ts";

type PeopleGridProps = {
	people: ReadonlyArray<Person>;
	/** The list's name for screen readers, or the id of its heading. */
	label?: string;
	labelledBy?: string;
};

/** A big library has thousands of characters. */
const STEP = 60;

/**
 * Cards of people, each a link to their profile: initials, both names, what they do and how many works of yours they are in, and a heart. A
 * long list grows with *Show more*.
 *
 * Trap: give it a `key` when the list changes to another one, or it stays as long as it was.
 *
 * @example
 * ```tsx
 * <PeopleGrid key={kind} label="Studios" people={people} />
 * ```
 */
export default function PeopleGrid({ people, label, labelledBy }: PeopleGridProps): ReactNode {
	// State
	const [limit, setLimit] = useState<number>(STEP);

	// Hooks
	const t = useT();
	const shown = people.slice(0, limit);
	const keys = useShelfKeys(shown.length);
	const { has, set } = useLoved(people[0]?.mode ?? "anime");

	// Constants
	const left = people.length - shown.length;

	return (
		<>
			<ul
				ref={keys.ref}
				data-people
				aria-label={label}
				aria-labelledby={labelledBy}
				onKeyDown={keys.onKeyDown}
				className="m-0 grid list-none grid-cols-3 gap-3 p-0 max-xl:grid-cols-2 max-md:grid-cols-1"
			>
				{shown.map((person, index) => (
					<li key={person.id} className="group/person relative min-w-0">
						<Link
							data-shelf-link
							to={personPath(person.id)}
							tabIndex={index === keys.stop ? 0 : -1}
							onFocus={(): void => keys.onStop(index)}
							className={cn(
								FOCUS_RING,
								"flex items-center gap-3 rounded-2xl border border-border/70 bg-card p-3 pr-12 transition-colors hover:border-primary/45 focus-visible:border-primary/45",
							)}
						>
							<PersonAvatar person={person} className="size-13 text-[19px]" />
							<span className="min-w-0 flex-1">
								<span className="flex min-w-0 items-baseline gap-2">
									<span className="truncate text-[14.5px] font-semibold">{person.name}</span>
									{person.nameNative && person.nameNative !== person.name && (
										<span lang="ja" className="max-w-[45%] shrink-0 truncate font-heading text-[12px] text-muted-foreground">
											{person.nameNative}
										</span>
									)}
								</span>
								<span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground">{personLine(person, t)}</span>
							</span>
						</Link>
						<HeartButton
							title={person.name}
							on={has(person.id)}
							tabIndex={index === keys.stop ? 0 : -1}
							onChange={(on): void => set(person, on)}
							className={cn(
								"absolute top-1/2 right-2.5 -translate-y-1/2 transition-[opacity,background-color] group-hover/person:opacity-100 focus-visible:opacity-100",
								!has(person.id) && "opacity-0 group-focus-within/person:opacity-100",
							)}
						/>
					</li>
				))}
			</ul>
			{left > 0 && (
				<button
					type="button"
					onClick={(): void => setLimit(limit + STEP)}
					className={cn(
						FOCUS_RING,
						"mx-auto mt-6 flex h-10 items-center rounded-full border border-border px-5 text-[13.5px] font-medium transition-colors hover:bg-foreground/5",
					)}
				>
					{t("people.more", { count: left })}
				</button>
			)}
		</>
	);
}
