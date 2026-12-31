import { useRef, useState, type ReactNode } from "react";
import { pagesText, wayKey } from "../utils/words.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

type ReadBottomProps = {
	/** `null`: the pages still arrive, and a look at one would hold up the one that is read. */
	address: string | null;
	/** The pages on the screen, from 0. */
	shown: ReadonlyArray<number>;
	count: number;
	rtl: boolean;
	webtoon: boolean;
	/** For the rest of the chapter. `null`: nobody knows. */
	minutes: number | null;
	onSeek: (page: number) => void;
};

const WAYS = { rtl: "右 → 左", ltr: "左 → 右", down: "上 → 下" };

/**
 * The bottom of the reader: which pages these are, how long the rest takes, and a bar to go to another page, with a small picture of it. The bar
 * runs as the pages do.
 *
 * @example
 * ```tsx
 * <ReadBottom address={session.address} shown={[5, 6]} count={21} rtl webtoon={false} minutes={6} onSeek={goTo} />
 * ```
 */
export default function ReadBottom({ address, shown, count, rtl, webtoon, minutes, onSeek }: ReadBottomProps): ReactNode {
	// Refs
	const held = useRef<boolean>(false);

	// State
	/** Where the pointer holds the bar. The pages only follow when it lets go. */
	const [aim, setAim] = useState<number | null>(null);

	// Hooks
	const t = useT();

	// Constants
	const last = Math.max(1, count - 1);
	const page = aim ?? shown[shown.length - 1] ?? 0;
	const part = count === 1 ? 1 : page / last;
	const way = wayKey(webtoon, rtl);
	const from = rtl ? "right" : "left";

	// Functions
	function letGo(): void {
		held.current = false;
		if (aim !== null) onSeek(aim);
		setAim(null);
	}

	return (
		<footer className="flex h-18 items-center gap-6 border-t border-white/10 bg-neutral-950 px-6 text-[13px] text-white/75 max-sm:gap-4 max-sm:px-4">
			<p className="m-0 min-w-28 shrink-0 tabular-nums max-sm:min-w-0">{pagesText(aim === null ? shown : [aim], count, t)}</p>
			<div className="relative h-8 min-w-0 flex-1">
				<div aria-hidden className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-white/15">
					<div className={cn("h-full bg-primary", rtl && "ml-auto")} style={{ width: `${String(part * 100)}%` }} />
				</div>
				<div
					aria-hidden
					className="pointer-events-none absolute top-1/2 size-3.5 -translate-y-1/2 rounded-full bg-primary shadow"
					style={{ [from]: `calc(${String(part)} * (100% - 14px))` }}
				/>
				{aim !== null && (
					<div
						data-read-preview
						className="pointer-events-none absolute bottom-10 w-24 overflow-hidden rounded-lg border border-white/20 bg-neutral-900 shadow-xl"
						style={{ [from]: `clamp(0px, calc(${String(part)} * 100% - 48px), calc(100% - 96px))` }}
					>
						{address !== null && <img alt="" src={`${address}${String(aim)}`} className="h-36 w-full object-contain" />}
						<span className="block py-1 text-center text-[12px] font-medium text-white tabular-nums">{aim + 1}</span>
					</div>
				)}
				<input
					min={0}
					step={1}
					type="range"
					value={page}
					data-read-seek
					max={count - 1}
					disabled={count < 2}
					dir={rtl ? "rtl" : "ltr"}
					aria-label={t("reader.seek")}
					aria-valuetext={pagesText(aim === null ? shown : [aim], count, t)}
					onPointerDown={(): void => {
						held.current = true;
					}}
					onPointerUp={letGo}
					onPointerCancel={letGo}
					onChange={(event): void => {
						const to = Number(event.target.value);
						if (held.current) setAim(to);
						else onSeek(to);
					}}
					className="peer absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0"
				/>
				<div aria-hidden className="pointer-events-none absolute -inset-x-2 inset-y-0 rounded-full peer-focus-visible:ring-2 peer-focus-visible:ring-white" />
			</div>
			{minutes !== null && (
				<p data-read-left className="m-0 shrink-0 tabular-nums max-sm:hidden">
					{t("reader.left", { minutes })}
				</p>
			)}
			<p className="m-0 shrink-0 max-lg:hidden">
				<span aria-hidden>{WAYS[way]} · </span>
				{t(`reader.way.${way}`)}
			</p>
		</footer>
	);
}
