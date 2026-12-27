import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { SCENE } from "../../utils/sticks.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { Dialog } from "@base-ui/react/dialog";
import PickTable from "./PickTable.tsx";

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

/** What is in the dialog: one round after the other. */
function Rounds({
	mode,
	pool,
	last,
	onTaken,
	onClose,
}: Omit<PickBoxProps, "open"> & { last: () => number | null; onTaken: (seriesId: number) => void }): ReactNode {
	// State
	const [round, setRound] = useState<{ id: number; sticks: ReadonlyArray<LibraryItem> }>(() => ({ id: 0, sticks: deal(pool, last()) }));
	const [scale, setScale] = useState<number>(fit);

	// Effects
	useEffect(() => {
		const onResize = (): void => setScale(fit());
		window.addEventListener("resize", onResize);
		return (): void => window.removeEventListener("resize", onResize);
	}, []);

	return (
		<div className="relative" style={{ width: SCENE.width * scale, height: SCENE.height * scale }}>
			<div className="absolute top-0 left-0 origin-top-left" style={{ width: SCENE.width, height: SCENE.height, transform: `scale(${scale})` }}>
				<PickTable
					key={round.id}
					mode={mode}
					scale={scale}
					onClose={onClose}
					onTaken={onTaken}
					from={pool.length}
					sticks={round.sticks}
					onBack={(): void => setRound(({ id }) => ({ id: id + 1, sticks: deal(pool, last()) }))}
				/>
			</div>
		</div>
	);
}

/**
 * *Pick for me* (D-80): a box of sticks, as at a shrine. Shake it, grab it and shake it yourself, or pull a stick out: it opens as a slip with
 * the name of a series.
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
					<Rounds mode={mode} pool={pool} last={last} onTaken={onTaken} onClose={onClose} />
				</Dialog.Popup>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
