import { ipcCode, ipcMessage, isTauriRuntime, cn } from "@/utils/functions/helpers.ts";
import { ArrowLeftIcon, ArrowRightIcon } from "@phosphor-icons/react";
import { Link, useNavigate, useParams } from "react-router";
import { libraryListOptions } from "@/api/Library/index.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { personOptions } from "@/api/People/index.ts";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import PeopleLoading from "./parts/PeopleLoading.tsx";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import ProfileHero from "./parts/ProfileHero.tsx";
import PeopleGrid from "./parts/PeopleGrid.tsx";
import ComingNext from "./parts/ComingNext.tsx";
import { useQuery } from "@tanstack/react-query";
import { useMemo, type ReactNode } from "react";
import WorkGrid from "./parts/WorkGrid.tsx";

import type { Person, PersonDetail } from "@/api/People/index.ts";
import type { Mode } from "@/types/common.ts";

const PILL_LINK = cn(
	FOCUS_RING,
	"inline-flex h-9 items-center gap-2 rounded-full border border-border/70 bg-card/80 px-4 text-[14px] font-semibold transition-colors hover:bg-foreground/8",
);

function PeopleSection({ id, title, people }: { id: string; title: string; people: ReadonlyArray<Person> }): ReactNode {
	if (people.length === 0) return null;
	return (
		<section aria-labelledby={id}>
			<h2 id={id} className="mb-4 font-heading text-[22px] leading-tight font-bold">
				{title}
			</h2>
			<PeopleGrid labelledBy={id} people={people} />
		</section>
	);
}

/** The page once the person is known. */
function ProfileView({ detail }: { detail: PersonDetail }): ReactNode {
	// Hooks
	const t = useT();
	const { person, works, upcoming, workedWith } = detail;
	const { kind, mode } = person;
	const { data: library } = useQuery({ ...libraryListOptions(mode), enabled: isTauriRuntime() });

	// Memoized Constants
	const owned = useMemo(() => new Set((library ?? []).map(seriesKey)), [library]);

	// Constants
	const mine = works.filter((work) => owned.has(seriesKey(work.series)));
	const others = works.filter((work) => !owned.has(seriesKey(work.series)));
	// A character's list holds their voices, and a voice actor's starts with their characters.
	const cast = kind === "character" ? workedWith : workedWith.filter((one) => one.kind === "character");
	const colleagues = kind === "character" ? [] : workedWith.filter((one) => one.kind !== "character");
	const art = [...mine, ...others].find((work) => work.series.banner)?.series ?? mine[0]?.series ?? null;

	return (
		<>
			<PageShell.Item>
				<ProfileHero detail={detail} art={art} />
			</PageShell.Item>
			<PageShell.Item className="relative mt-10 flex flex-col gap-10">
				<ComingNext mode={mode} items={upcoming} />
				<WorkGrid id="person-mine" mode={mode} works={mine} title={t("people.mine", { mode, kind })} />
				<PeopleSection id="person-cast" people={cast} title={t(kind === "character" ? "people.voiced" : "people.characters")} />
				<PeopleSection id="person-colleagues" people={colleagues} title={t("people.worked")} />
				{/* While the library is read nothing can be called missing from it. */}
				{library && <WorkGrid id="person-others" mode={mode} works={others} title={t("people.others", { mode })} />}
				<Link
					to={`/People?kind=${kind}`}
					className={cn(FOCUS_RING, "inline-flex items-center gap-1.5 self-start rounded-md text-[13.5px] text-muted-foreground hover:text-foreground")}
				>
					{t("people.all")}
					<ArrowRightIcon aria-hidden className="size-3.5" />
				</Link>
			</PageShell.Item>
		</>
	);
}

/** Someone of the other mode: their page stays closed until the user switches. */
function OtherMode({ mode, onSwitch }: { mode: Mode; onSwitch: () => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<KaomojiEmpty
			kind="people-other"
			className="pt-28"
			faces={["(・・ )?", "(￣ω￣;)", "(¬_¬ )"]}
			line={t("people.other", { mode })}
			action={
				<button type="button" onClick={onSwitch} className={PILL_LINK}>
					{t("people.other.switch", { mode })}
				</button>
			}
		/>
	);
}

/**
 * One studio, staff member, author, artist, voice actor or character (`/People/:id`, F149): who they are, what comes next, their works in
 * the library and beyond it, and who they work with.
 *
 * Trap: a person belongs to one mode. In the other one the page only offers to switch.
 *
 * @example
 * ```tsx
 * <Route path="/People/:id" element={<ProfilePage />} />
 * ```
 */
export default function ProfilePage(): ReactNode {
	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const { id: rawId } = useParams();
	const { mode, setMode } = useLayout();
	const id = Number(rawId);
	const known = Number.isInteger(id) && id > 0;
	const { data, error, isPending } = useQuery({ ...personOptions(mode, id), enabled: known && isTauriRuntime() });

	// Functions
	function goBack(): void {
		// The first entry of the window has nothing behind it.
		if (window.history.state?.idx > 0) void navigate(-1);
		else void navigate("/People");
	}

	function renderBody(): ReactNode {
		if (data && data.person.mode !== mode) return <OtherMode mode={data.person.mode} onSwitch={(): void => setMode(data.person.mode)} />;
		if (data) return <ProfileView key={id} detail={data} />;
		if (known && isPending) return <PeopleLoading profile />;
		const gone = !known || ipcCode(error) === "not_found";
		return (
			<KaomojiEmpty
				kind="people-gone"
				className="pt-28"
				faces={["(・・ )?", "ʅ(°‿°)ʃ", "(⊙_⊙)"]}
				line={t(gone ? "people.gone" : "people.error")}
				hint={gone ? t("people.gone.hint") : ipcMessage(error, t("undo.failed"))}
				action={
					<Link to="/People" className={PILL_LINK}>
						{t("people.all")}
					</Link>
				}
			/>
		);
	}

	return (
		<PageShell className="relative min-h-dvh">
			<div className="absolute top-6 z-20 max-md:top-3">
				<button type="button" onClick={goBack} className={PILL_LINK}>
					<ArrowLeftIcon aria-hidden weight="bold" className="size-4" />
					{t("series.back")}
				</button>
			</div>
			{renderBody()}
		</PageShell>
	);
}
