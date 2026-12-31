import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import RoundButton from "@/components/pages/Watch/parts/RoundButton.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { XIcon } from "@phosphor-icons/react";
import { Pieces } from "./NovelText.tsx";

import type { NovelBlock, NovelSpan } from "@/api/Reader/index.ts";

/** Where the number of the note is, inside of the reader. */
export type NoteAt = { left: number; top: number; bottom: number };

type NoteCardProps = {
	/** `null`: it is on its way. */
	blocks: ReadonlyArray<NovelBlock> | null;
	at: NoteAt;
	address: string;
	onClose: () => void;
};

const WIDTH = 400;
const SPACE = 10;

/** A note leads back to its number, and one is there already. */
function plain(spans: ReadonlyArray<NovelSpan>): ReadonlyArray<NovelSpan> {
	return spans.map(({ to: _to, note: _note, ...span }) => span);
}

/**
 * A note of a novel, in a small card beside its number. A click somewhere else closes it, and so do Esc and scrolling on.
 *
 * @example
 * ```tsx
 * <NoteCard blocks={blocks} at={{ left: 300, top: 200, bottom: 220 }} address={address} onClose={close} />
 * ```
 */
export default function NoteCard({ blocks, at, address, onClose }: NoteCardProps): ReactNode {
	// Refs
	const root = useRef<HTMLElement>(null);

	// State
	const [place, setPlace] = useState<{ left: number; top: number } | null>(null);

	// Hooks
	const t = useT();

	// Memoized Functions
	const measure = useEffectEvent((): void => {
		const card = root.current;
		const room = card?.offsetParent;
		if (!card || !room) return;
		const under = at.bottom + SPACE;
		const fits = under + card.offsetHeight <= room.clientHeight - SPACE;
		setPlace({
			left: Math.max(SPACE, Math.min(at.left - card.offsetWidth / 2, room.clientWidth - card.offsetWidth - SPACE)),
			top: fits ? under : Math.max(SPACE, at.top - SPACE - card.offsetHeight),
		});
	});
	const close = useEffectEvent(onClose);

	// Effects
	useLayoutEffect(() => {
		void blocks;
		void at;
		measure();
	}, [blocks, at]);

	useEffect(() => {
		root.current?.focus({ preventScroll: true });
		const onPointer = ({ target }: PointerEvent): void => {
			if (target instanceof Node && !root.current?.contains(target)) close();
		};
		const onWheel = ({ target }: WheelEvent): void => {
			if (target instanceof Node && !root.current?.contains(target)) close();
		};
		window.addEventListener("pointerdown", onPointer);
		window.addEventListener("wheel", onWheel, { passive: true });
		return (): void => {
			window.removeEventListener("pointerdown", onPointer);
			window.removeEventListener("wheel", onWheel);
		};
	}, []);

	// Functions
	function renderBlock(block: NovelBlock, key: number): ReactNode {
		if (!("spans" in block)) return null;
		return (
			<p key={key} className="mt-0 mb-2 whitespace-pre-line last:mb-0">
				{block.kind === "item" && block.mark !== null && `${block.mark} `}
				<Pieces spans={plain(block.spans)} address={address} onLink={(): void => undefined} onNote={(): void => undefined} />
			</p>
		);
	}

	return (
		<section
			ref={root}
			tabIndex={-1}
			data-novel-card
			aria-label={t("reader.novel.note")}
			style={{ width: `min(${String(WIDTH)}px, calc(100% - ${String(SPACE * 2)}px))`, ...place, visibility: place ? undefined : "hidden" }}
			className="absolute z-20 flex max-h-[45%] items-start gap-1 overflow-y-auto rounded-2xl border border-white/20 bg-neutral-900 py-3 ps-4 pe-2 text-[14.5px] leading-relaxed text-white shadow-xl outline-none"
		>
			<div className="min-w-0 flex-1 py-0.5 wrap-anywhere select-text">{blocks ? blocks.map(renderBlock) : t("reader.novel.note.coming")}</div>
			<RoundButton icon={XIcon} label={t("reader.novel.note.close")} onClick={onClose} className="sticky top-0 size-8" />
		</section>
	);
}
