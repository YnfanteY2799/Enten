import { boxIn, MOST_ZOOM, moved, type Placing } from "../../utils/picture.ts";
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

type CoverPlaceProps = {
	picture: HTMLImageElement;
	onUse: (place: Placing) => void;
	onCancel: () => void;
};

/** The frame on the page, in pixels. */
const WIDE = 176;
const HIGH = 264;
/** How far an arrow moves it, in pixels. With Shift, five times that. */
const STEP = 6;
const ZOOM_STEP = 0.05;

const ARROWS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/**
 * Places a picture in the frame of a cover (F128): drag it, or use the arrows, and make it larger with the slider, the wheel or `+` and `-`.
 *
 * @example
 * ```tsx
 * <CoverPlace picture={picture} onUse={save} onCancel={close} />
 * ```
 */
export default function CoverPlace({ picture, onUse, onCancel }: CoverPlaceProps): ReactNode {
	// Refs
	const wrapRef = useRef<HTMLDivElement>(null);
	const frameRef = useRef<HTMLButtonElement>(null);
	const pictureRef = useRef<HTMLSpanElement>(null);
	const gripRef = useRef<{ x: number; y: number } | null>(null);

	// State
	// A little above the middle: that is where faces are.
	const [place, setPlace] = useState<Placing>({ x: 0.5, y: 0.25, zoom: 1 });

	// Hooks
	const t = useT();
	const id = useId();

	// Constants
	const { naturalWidth: width, naturalHeight: height } = picture;
	const box = boxIn(width, height, WIDE, HIGH, place);

	// Functions
	function move(dx: number, dy: number): void {
		setPlace((now) => moved(now, boxIn(width, height, WIDE, HIGH, now), WIDE, HIGH, dx, dy));
	}

	function zoomBy(by: number): void {
		setPlace((now) => ({ ...now, zoom: Math.min(MOST_ZOOM, Math.max(1, now.zoom + by)) }));
	}

	function onPointerDown(event: PointerEvent<HTMLButtonElement>): void {
		if (event.button !== 0) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		gripRef.current = { x: event.clientX, y: event.clientY };
	}

	function onPointerMove(event: PointerEvent<HTMLButtonElement>): void {
		const grip = gripRef.current;
		if (!grip) return;
		gripRef.current = { x: event.clientX, y: event.clientY };
		move(event.clientX - grip.x, event.clientY - grip.y);
	}

	function letGo(): void {
		gripRef.current = null;
	}

	function onKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const arrow = ARROWS[event.key];
		const by = event.key === "+" || event.key === "=" ? ZOOM_STEP : event.key === "-" ? -ZOOM_STEP : 0;
		if (!arrow && by === 0) return;
		event.preventDefault();
		if (arrow) move(arrow[0] * STEP * (event.shiftKey ? 5 : 1), arrow[1] * STEP * (event.shiftKey ? 5 : 1));
		else zoomBy(by);
	}

	// Effects
	// The opened picture itself: its address is gone by now.
	useLayoutEffect(() => pictureRef.current?.replaceChildren(picture), [picture]);

	useEffect(() => frameRef.current?.focus(), []);

	const onEscape = useEffectEvent((event: globalThis.KeyboardEvent): void => {
		if (event.key !== "Escape") return;
		// Only the picture is put away: the panel hears Escape on the document, and would close.
		event.stopPropagation();
		onCancel();
	});

	useEffect(() => {
		const wrap = wrapRef.current;
		const listen = (event: globalThis.KeyboardEvent): void => onEscape(event);
		wrap?.addEventListener("keydown", listen);
		return (): void => wrap?.removeEventListener("keydown", listen);
	}, []);

	useEffect(() => {
		const frame = frameRef.current;
		// React listens to the wheel passively, and the panel would scroll along.
		const onWheel = (event: WheelEvent): void => {
			event.preventDefault();
			const by = event.deltaY < 0 ? ZOOM_STEP * 2 : -ZOOM_STEP * 2;
			setPlace((now) => ({ ...now, zoom: Math.min(MOST_ZOOM, Math.max(1, now.zoom + by)) }));
		};
		frame?.addEventListener("wheel", onWheel, { passive: false });
		return (): void => frame?.removeEventListener("wheel", onWheel);
	}, []);

	return (
		<div ref={wrapRef} data-cover-place className="flex gap-5 max-sm:flex-col">
			<button
				type="button"
				ref={frameRef}
				onKeyDown={onKeyDown}
				onPointerUp={letGo}
				onPointerCancel={letGo}
				onPointerDown={onPointerDown}
				onPointerMove={onPointerMove}
				aria-describedby={`${id}-hint`}
				aria-label={t("library.cover.frame")}
				style={{ width: WIDE, height: HIGH }}
				className={cn(
					FOCUS_RING,
					"relative shrink-0 cursor-grab touch-none overflow-hidden rounded-[12px] bg-white ring-1 ring-foreground/15 active:cursor-grabbing",
				)}
			>
				<span
					aria-hidden
					ref={pictureRef}
					style={{ width: box.width, height: box.height, transform: `translate(${box.left}px, ${box.top}px)` }}
					className="pointer-events-none absolute top-0 left-0 block select-none *:size-full *:max-w-none"
				/>
			</button>
			<div className="flex min-w-0 flex-1 flex-col">
				<p id={`${id}-hint`} className="text-[13px] text-pretty text-muted-foreground">
					{t("library.cover.frame.hint")}
				</p>
				<label htmlFor={`${id}-zoom`} className="mt-4 mb-1 text-[13px] font-semibold">
					{t("library.cover.size")}
				</label>
				<input
					min={1}
					type="range"
					step={0.01}
					max={MOST_ZOOM}
					id={`${id}-zoom`}
					value={place.zoom}
					aria-valuetext={`${Math.round(place.zoom * 100)} %`}
					onChange={(event): void => setPlace((now) => ({ ...now, zoom: Number(event.target.value) }))}
					className={cn(FOCUS_RING, "h-6 w-full max-w-56 cursor-pointer accent-primary")}
				/>
				<div className="mt-auto flex flex-wrap gap-2 pt-4">
					<Button type="button" data-cover-use onClick={(): void => onUse(place)} className="h-9 rounded-full px-4 text-[13px]">
						{t("library.cover.use")}
					</Button>
					<Button type="button" variant="ghost" onClick={onCancel} className="h-9 rounded-full px-4 text-[13px]">
						{t("library.cover.cancel")}
					</Button>
				</div>
			</div>
		</div>
	);
}
