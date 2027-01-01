import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { personRole } from "../utils/words.ts";
import HeartButton from "@/components/pages/Library/parts/HeartButton.tsx";
import FollowPerson from "./FollowPerson.tsx";
import PersonAvatar from "./PersonAvatar.tsx";
import useLoved from "../utils/useLoved.ts";

import type { PersonDetail } from "@/api/People/index.ts";
import type { SeriesCard } from "@/api/Search/index.ts";

/** What shows of a long text before *Read more*. */
const FOLDED_PX = 104;

/** The art of one of their series, across the top of the page. */
function Backdrop({ series }: { series: SeriesCard }): ReactNode {
	// State
	const [broken, setBroken] = useState<boolean>(false);

	// Constants
	const src = series.banner ?? series.cover;
	if (!src || broken) return null;

	return (
		<div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-75 overflow-clip">
			<img
				src={src}
				alt=""
				decoding="async"
				draggable={false}
				referrerPolicy="no-referrer"
				onError={(): void => setBroken(true)}
				className={cn(
					"size-full mask-[linear-gradient(to_bottom,black_30%,transparent)] object-cover object-[50%_25%] opacity-55",
					!series.banner && "scale-110 blur-2xl",
				)}
			/>
		</div>
	);
}

function Bio({ text }: { text: string }): ReactNode {
	// Refs
	const textRef = useRef<HTMLParagraphElement>(null);

	// State
	const [open, setOpen] = useState<boolean>(false);
	const [long, setLong] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Effects
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new text is measured again.
	useLayoutEffect(() => {
		setLong((textRef.current?.scrollHeight ?? 0) > FOLDED_PX + 24);
	}, [text]);

	return (
		<div className="mt-6">
			<p
				ref={textRef}
				style={{ maxHeight: long && !open ? FOLDED_PX : undefined }}
				className={cn(
					"max-w-[70ch] overflow-hidden text-[15px] leading-[1.7] whitespace-pre-line text-foreground/85",
					long && !open && "mask-[linear-gradient(to_bottom,black_45%,transparent)]",
				)}
			>
				{text}
			</p>
			{long && (
				<button
					type="button"
					aria-expanded={open}
					onClick={(): void => setOpen((prev) => !prev)}
					className={cn(FOCUS_RING, "mt-1.5 rounded-md text-[14px] font-semibold text-primary")}
				>
					{t(open ? "series.synopsis.less" : "series.synopsis.more")}
				</button>
			)}
		</div>
	);
}

/**
 * The top of a profile: initials, what they are, both names and what AniList says about them, over the art of one of their series.
 *
 * @example
 * ```tsx
 * <ProfileHero detail={detail} art={mine[0]?.series ?? null} />
 * ```
 */
export default function ProfileHero({ detail, art }: { detail: PersonDetail; art: SeriesCard | null }): ReactNode {
	// Hooks
	const t = useT();
	const { has, set } = useLoved(detail.person.mode);

	// Constants
	const { person, bio, anilist } = detail;
	const kind = t("people.kind", { kind: person.kind });
	const role = personRole(person, t);

	return (
		<header>
			{art && <Backdrop key={seriesKey(art)} series={art} />}
			<div className="relative pt-32 max-md:pt-24">
				<div className="flex items-end gap-6 max-md:gap-4">
					<PersonAvatar person={person} className="size-32 text-[46px] ring-4 ring-background max-md:size-24 max-md:text-[34px]" />
					<div className="min-w-0 pb-1">
						<p className="mb-1.5 text-[11.5px] font-semibold tracking-[0.14em] text-foreground/80 uppercase">{role === kind ? kind : `${kind} · ${role}`}</p>
						<h1 className="font-heading text-[40px] leading-[1.08] font-bold tracking-[-0.015em] text-balance max-md:text-[28px]">
							{person.name}
							{person.nameNative && person.nameNative !== person.name && (
								<span lang="ja" className="ml-3 inline-block text-[18px] font-semibold tracking-normal text-primary max-md:ml-2 max-md:text-[15px]">
									{person.nameNative}
								</span>
							)}
							<HeartButton
								title={person.name}
								on={has(person.id)}
								onChange={(on): void => set(person, on)}
								className="ml-3 inline-grid size-10 bg-foreground/8 align-middle tracking-normal hover:bg-foreground/14"
							/>
						</h1>
					</div>
				</div>
				<div className="mt-5">
					<FollowPerson person={person} />
				</div>
				{bio && <Bio text={bio} />}
				{anilist === "failed" && <p className="mt-6 text-[14.5px] text-muted-foreground">{t("people.anilist.failed")}</p>}
			</div>
		</header>
	);
}
