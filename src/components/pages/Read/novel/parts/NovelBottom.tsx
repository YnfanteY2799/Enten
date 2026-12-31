import { useRef, useState, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { lastIndexOf } from "../utils/places.ts";

import type { NovelBook } from "@/api/Reader/index.ts";

type NovelBottomProps = {
	book: NovelBook;
	/** How many letters come before the screen. */
	at: number;
	/** The end is on the screen. */
	seen: boolean;
	/** For the rest of the chapter. `null`: nobody knows. */
	minutes: number | null;
	onSeek: (letters: number) => void;
};

/** Steps of the bar. */
const STEPS = 1000;
/** With more of them it would be one line of marks. */
const MOST_MARKS = 80;

/**
 * The bottom of the reader for a novel: how far the book is, a bar to go somewhere else with the chapters marked on it, and how long the rest of
 * the chapter takes.
 *
 * @example
 * ```tsx
 * <NovelBottom book={session.text} at={12_000} seen={false} minutes={12} onSeek={goTo} />
 * ```
 */
export default function NovelBottom({ book, at, seen, minutes, onSeek }: NovelBottomProps): ReactNode {
	// Refs
	const held = useRef<boolean>(false);

	// State
	/** Where the pointer holds the bar. The text only follows when it lets go. */
	const [aim, setAim] = useState<number | null>(null);

	// Hooks
	const t = useT();

	// Constants
	const letters = Math.max(1, book.letters);
	const now = seen ? STEPS : Math.min(STEPS, Math.round((at / letters) * STEPS));
	const step = aim ?? now;
	const said = t("reader.novel.at", { percent: Math.floor(step / 10) });
	const chapters = book.contents.filter(({ depth, from }) => depth === 0 && from > 0 && from < letters);
	const aimed = aim === null ? undefined : book.contents[lastIndexOf(book.contents, ({ from }) => from <= (aim / STEPS) * letters)];

	// Functions
	function goTo(to: number): void {
		onSeek(Math.round((to / STEPS) * letters));
	}

	function letGo(): void {
		held.current = false;
		if (aim !== null) goTo(aim);
		setAim(null);
	}

	return (
		<footer className="flex h-18 items-center gap-6 border-t border-white/10 bg-neutral-950 px-6 text-[13px] text-white/75 max-sm:gap-4 max-sm:px-4">
			<p data-novel-at className="m-0 min-w-24 shrink-0 tabular-nums max-sm:min-w-0">
				{said}
			</p>
			<div className="relative h-8 min-w-0 flex-1">
				<div aria-hidden className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-white/15">
					<div className="h-full bg-primary" style={{ width: `${String(step / 10)}%` }} />
				</div>
				{chapters.length <= MOST_MARKS &&
					chapters.map(({ part, block, from }) => (
						<span
							aria-hidden
							data-novel-tick
							key={`${String(part)}.${String(block)}`}
							style={{ left: `${String((from / letters) * 100)}%` }}
							className="pointer-events-none absolute top-1/2 h-3 w-0.5 -translate-1/2 rounded-full bg-white/45"
						/>
					))}
				<div
					aria-hidden
					style={{ left: `calc(${String(step / STEPS)} * (100% - 14px))` }}
					className="pointer-events-none absolute top-1/2 size-3.5 -translate-y-1/2 rounded-full bg-primary shadow"
				/>
				{aim !== null && (
					<p
						data-novel-aim
						style={{ left: `clamp(0px, calc(${String(aim / 10)}% - 110px), calc(100% - 220px))` }}
						className="pointer-events-none absolute bottom-10 m-0 w-55 rounded-lg border border-white/20 bg-neutral-900 px-3 py-2 text-center text-[12.5px] text-white shadow-xl"
					>
						{aimed && <span className="line-clamp-2 font-medium">{aimed.title}</span>}
						<span className="block tabular-nums opacity-80">{said}</span>
					</p>
				)}
				<input
					min={0}
					step={1}
					max={STEPS}
					type="range"
					value={step}
					data-novel-seek
					aria-label={t("reader.novel.seek")}
					aria-valuetext={said}
					onPointerDown={(): void => {
						held.current = true;
					}}
					onPointerUp={letGo}
					onPointerCancel={letGo}
					onChange={(event): void => {
						const to = Number(event.target.value);
						if (held.current) setAim(to);
						else goTo(to);
					}}
					className="peer absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0"
				/>
				<div aria-hidden className="pointer-events-none absolute -inset-x-2 inset-y-0 rounded-full peer-focus-visible:ring-2 peer-focus-visible:ring-white" />
			</div>
			{minutes !== null && (
				<p data-read-left className="m-0 shrink-0 tabular-nums max-sm:hidden">
					{t("reader.novel.left", { minutes })}
				</p>
			)}
		</footer>
	);
}
