import PersonAvatar from "@/components/pages/People/parts/PersonAvatar.tsx";
import { personPath, roleText } from "@/components/pages/People/utils/words.ts";
import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import { ArrowRightIcon, UsersThreeIcon } from "@phosphor-icons/react";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import DitherCard from "@/components/ui/dither/DitherCard.tsx";
import { seriesCreditsOptions } from "@/api/People/index.ts";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useQuery } from "@tanstack/react-query";
import { useMemo, type ReactNode } from "react";
import { Link } from "react-router";

import type { Person, SeriesCredit } from "@/api/People/index.ts";
import type { SeriesDetail } from "@/api/Library/index.ts";

type Credited = { person: Person; roles: string; characters: Array<string> };

/** One entry for each person: a director who also wrote it, or a voice with two characters, is there once. */
function byPerson(credits: ReadonlyArray<SeriesCredit>): Array<Credited> {
	const all = new Map<number, Credited>();
	for (const { person, role, character } of credits) {
		const had = all.get(person.id);
		if (!had) all.set(person.id, { person, roles: role, characters: character ? [character.name] : [] });
		else if (character) had.characters.push(character.name);
		else had.roles = `${had.roles}, ${role}`;
	}
	return [...all.values()];
}

/**
 * Who made the series and who is in it, in one row: the studio, the staff, then the characters and their voices. Each opens a profile.
 *
 * @example
 * ```tsx
 * <CreditsRow detail={detail} />
 * ```
 */
export default function CreditsRow({ detail }: { detail: SeriesDetail }): ReactNode {
	const { mode, series } = detail;
	const id = series.seriesId ?? 0;

	// Hooks
	const t = useT();
	const { data, error, isPending, isFetching, refetch } = useQuery({ ...seriesCreditsOptions(mode, id), enabled: id > 0 && isTauriRuntime() });

	// Memoized Constants
	const credited = useMemo(() => byPerson(data ?? []), [data]);

	// Hooks
	const keys = useShelfKeys(credited.length);

	if (id === 0 || (data && credited.length === 0)) return null;

	// Functions
	function renderRow(): ReactNode {
		if (isPending)
			return (
				<div role="status" aria-label={t("people.credits.asking")} className="mt-4 flex gap-3 overflow-hidden">
					{Array.from({ length: 6 }, (_, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
						<DitherCard key={index} index={index} className="aspect-auto h-31 w-31 shrink-0 rounded-2xl" />
					))}
				</div>
			);
		if (error && !data)
			return (
				<p role="status" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14.5px] text-muted-foreground">
					{t("people.credits.failed")}
					<button
						type="button"
						disabled={isFetching}
						onClick={(): void => void refetch()}
						className={cn(FOCUS_RING, "rounded-md font-semibold text-primary disabled:opacity-60")}
					>
						{t("page.error.retry")}
					</button>
				</p>
			);
		return (
			<ul
				ref={keys.ref}
				aria-labelledby="series-credits"
				onKeyDown={keys.onKeyDown}
				className="-mx-1 mt-3 mb-0 flex [scrollbar-width:thin] [scrollbar-color:var(--border)_transparent] list-none gap-2 overflow-x-auto overscroll-x-contain px-1 pt-1 pb-3"
			>
				{credited.map(({ person, roles, characters }, index) => (
					<li key={person.id} className="shrink-0">
						<Link
							data-shelf-link
							to={personPath(person.id)}
							tabIndex={index === keys.stop ? 0 : -1}
							onFocus={(): void => keys.onStop(index)}
							className={cn(FOCUS_RING, "flex w-31 flex-col items-center gap-2 rounded-2xl p-2 text-center transition-colors hover:bg-foreground/5")}
						>
							<PersonAvatar person={person} className="size-18 text-[26px]" />
							<span className="w-full min-w-0">
								<span title={person.name} className="line-clamp-2 text-[13px] leading-snug font-semibold">
									{person.name}
								</span>
								<span className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-muted-foreground">
									{characters.length > 0 ? t("people.credits.as", { name: characters.join(", ") }) : roleText(roles, t)}
								</span>
							</span>
						</Link>
					</li>
				))}
			</ul>
		);
	}

	return (
		<section data-credits aria-labelledby="series-credits" className="min-w-0">
			<div className="flex items-center justify-between gap-4">
				<SectionTitle id="series-credits" icon={UsersThreeIcon} mark="クレジット">
					{t("people.credits")}
				</SectionTitle>
				<Link
					to="/People"
					className={cn(FOCUS_RING, "inline-flex shrink-0 items-center gap-1.5 rounded-md text-[13px] text-muted-foreground hover:text-foreground")}
				>
					{t("people.all")}
					<ArrowRightIcon aria-hidden className="size-3.5" />
				</Link>
			</div>
			{renderRow()}
		</section>
	);
}
