import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { fitting, longerTime, type Time } from "../../utils/evening.ts";
import { SCENE } from "../../utils/sticks.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { Dialog } from "@base-ui/react/dialog";
import PickTable from "./PickTable.tsx";
import PickNone from "./PickNone.tsx";
import PickTime from "./PickTime.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

type PickBoxProps = {
	mode: Mode;
	/** Every unfinished series on the shelf now. */
	pool: ReadonlyArray<LibraryItem>;
	open: boolean;
	onClose: () => void;
};

/** More sticks than this do not fit in the box. */
const MOST = 15;
/** What stays free around the scene. */
const EDGE = 40;

/** Some of them, in any order, and never the one that came out last. */
function deal(pool: ReadonlyArray<LibraryItem>, last: number | null): ReadonlyArray<LibraryItem> {
	const others = pool.length > 1 ? pool.filter(({ seriesId }) => seriesId !== last) : pool;
	return others
		.map((item) => ({ item, at: Math.random() }))
		.sort((a, b) => a.at - b.at)
		.slice(0, MOST)
		.map(({ item }) => item);
}

function fit(): number {
	return Math.min(1, (window.innerWidth - EDGE) / SCENE.width, (window.innerHeight - EDGE) / SCENE.height);
}

type RoundsProps = Omit<PickBoxProps, "open"> & {
	time: Time;
	onTime: (time: Time) => void;
	last: () => number | null;
	onTaken: (seriesId: number) => void;
};

/** What is in the dialog: one round after the other. */
function Rounds({ mode, pool, time, onTime, last, onTaken, onClose }: RoundsProps): ReactNode {
	// Memoized Constants
	const fits = useMemo(() => (time === null ? pool : pool.filter((item) => fitting(item, time))), [pool, time]);

	// State
	/** `time`: what this round was dealt for. */
	const [round, setRound] = useState<{ id: number; time: Time; sticks: ReadonlyArray<LibraryItem> }>(() => ({
		id: 0,
		time,
		sticks: deal(fits, last()),
	}));
	const [scale, setScale] = useState<number>(fit);
	if (round.time !== time) setRound({ id: round.id + 1, time, sticks: deal(fits, last()) });

	// Effects
	useEffect(() => {
		const onResize = (): void => setScale(fit());
		window.addEventListener("resize", onResize);
		return (): void => window.removeEventListener("resize", onResize);
	}, []);

	return (
		<div className="relative" style={{ width: SCENE.width * scale, height: SCENE.height * scale }}>
			<div className="absolute top-0 left-0 origin-top-left" style={{ width: SCENE.width, height: SCENE.height, transform: `scale(${scale})` }}>
				{round.sticks.length > 0 ? (
					<PickTable
						key={round.id}
						mode={mode}
						scale={scale}
						time={round.time}
						onClose={onClose}
						onTaken={onTaken}
						from={fits.length}
						sticks={round.sticks}
						onBack={(): void => setRound(({ id }) => ({ id: id + 1, time, sticks: deal(fits, last()) }))}
					/>
				) : (
					time !== null && (
						<PickNone mode={mode} time={time} next={longerTime(pool, time)} here={pool.some(({ ready }) => ready > 0)} onTime={onTime} onClose={onClose} />
					)
				)}
				<PickTime time={time} onTime={onTime} />
			</div>
		</div>
	);
}

/**
 * *Pick for me* (D-80): a box of sticks, as at a shrine. Shake it, grab it and shake it yourself, or pull a stick out: it opens as a slip with
 * the name of a series. With *How long do you have?* (D-87) it only holds what is on this computer and fits, and the slip says what.
 *
 * Trap: what the box is filled with is decided when it opens. The shelf can change under it.
 *
 * @example
 * ```tsx
 * <PickBox mode="anime" pool={unfinished} open={picking} onClose={close} />
 * ```
 */
export default function PickBox({ mode, pool, open, onClose }: PickBoxProps): ReactNode {
	// Refs
	/** The one that came out last. */
	const lastRef = useRef<number | null>(null);

	// State
	/** Kept while the page is open. */
	const [time, setTime] = useState<Time>(null);

	// Hooks
	const t = useT();

	// Memoized Functions
	const onTaken = useCallback((seriesId: number): void => {
		lastRef.current = seriesId;
	}, []);
	const last = useCallback((): number | null => lastRef.current, []);

	return (
		<Dialog.Root open={open} onOpenChange={(next): void => (next ? undefined : onClose())}>
			<Dialog.Portal>
				<Dialog.Backdrop className="fixed inset-0 z-50 bg-background/97 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none" />
				<Dialog.Popup
					aria-label={t("library.pick")}
					className="fixed inset-0 z-50 grid place-items-center overflow-hidden text-foreground transition-opacity duration-200 outline-none data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none"
				>
					<Rounds mode={mode} pool={pool} time={time} onTime={setTime} last={last} onTaken={onTaken} onClose={onClose} />
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
