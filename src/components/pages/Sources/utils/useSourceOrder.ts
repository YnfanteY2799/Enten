import { useRef, useState, type FocusEvent, type KeyboardEvent } from "react";

type UseSourceOrderOptions = {
	/** Saved order, memoized: a new array means the server list changed. */
	orderIds: Array<string>;
	/** Save a new order. Called once per drop, never mid-move. */
	onReorder: (ids: ReadonlyArray<string>) => void;
};

type LocalOrder = {
	ids: Array<string>;
	/** Saved order this replaces. */
	base: ReadonlyArray<string>;
	/** Row being moved by pointer or keyboard; `null` once dropped. */
	heldId: string | null;
};

type PendingMove = {
	ids: Array<string>;
	heldId: string;
};

export type SourceOrder = {
	/** Order to show. Pass it to `Reorder.Group` as is: Motion reads a new array as a new order. */
	ids: Array<string>;
	onDragEnd: () => void;
	onDragStart: (id: string) => void;
	/** Spread on `Reorder.Group`. */
	groupProps: {
		onBlur: (event: FocusEvent) => void;
		onKeyDown: (event: KeyboardEvent) => void;
		onReorder: (ids: Array<string>, movedId: string) => void;
	};
};

/** Local order while it still applies: a row is held, or the saved order it replaces has not changed yet. */
function liveIds(local: LocalOrder | null, orderIds: ReadonlyArray<string>): Array<string> | null {
	if (!local) return null;
	const applies = local.heldId === null ? local.base === orderIds : orderIds.includes(local.heldId);
	return applies ? local.ids : null;
}

/**
 * Order of the installed sources while one is moved by pointer or keyboard, saved once on drop.
 *
 * Trap: Motion fires no drag start/end for keyboard moves. The group's key and blur handlers stand in for them; they run after
 * the row's own, so Motion has already dropped the row (Space, focus leaving) or put the order back (Escape).
 *
 * @example
 * ```tsx
 * const order = useSourceOrder({ orderIds, onReorder });
 * <Reorder.Group axis="y" values={order.ids} {...order.groupProps}>{rows}</Reorder.Group>
 * ```
 */
export default function useSourceOrder({ orderIds, onReorder }: UseSourceOrderOptions): SourceOrder {
	// Refs
	const draggingRef = useRef<boolean>(false);
	const pendingRef = useRef<PendingMove | null>(null);

	// State
	const [local, setLocal] = useState<LocalOrder | null>(null);

	// Constants
	const activeIds = liveIds(local, orderIds);

	// Functions
	function handleReorder(ids: Array<string>, movedId: string): void {
		pendingRef.current = { ids, heldId: movedId };
		setLocal((prev) => ({ ids, heldId: movedId, base: prev?.heldId === movedId ? prev.base : orderIds }));
	}

	function drop(): void {
		const pending = pendingRef.current;
		pendingRef.current = null;
		// The held source was removed mid-move, so nothing ever dropped it.
		if (pending && !orderIds.includes(pending.heldId)) {
			setLocal(null);
			return;
		}
		setLocal((prev) => prev && { ...prev, base: orderIds, heldId: null });
		if (!pending) return;
		const same = pending.ids.length === orderIds.length && pending.ids.every((id, i) => id === orderIds[i]);
		if (!same) onReorder(pending.ids);
	}

	function handleDragStart(id: string): void {
		// WebKit does not focus a pressed button, so a row held by keyboard may not have blurred. Settle it first.
		if (pendingRef.current) drop();
		draggingRef.current = true;
		setLocal(activeIds && { ids: activeIds, base: orderIds, heldId: id });
	}

	function handleDragEnd(): void {
		draggingRef.current = false;
		drop();
	}

	function handleKeyDown(event: KeyboardEvent): void {
		// Motion prevents the default of every key it acts on, so Ctrl+Space or a key from a button inside the row is left alone.
		if (draggingRef.current || !pendingRef.current || !event.defaultPrevented) return;
		if (event.key === " " && !event.repeat) drop();
		else if (event.key === "Escape") {
			pendingRef.current = null;
			// Keep `base`: if the server order changed while the row was held, follow the server.
			setLocal((prev) => prev && { ...prev, heldId: null });
		}
	}

	function handleBlur(): void {
		if (!draggingRef.current && pendingRef.current) drop();
	}

	return {
		ids: activeIds ?? orderIds,
		onDragEnd: handleDragEnd,
		onDragStart: handleDragStart,
		groupProps: { onBlur: handleBlur, onKeyDown: handleKeyDown, onReorder: handleReorder },
	};
}
