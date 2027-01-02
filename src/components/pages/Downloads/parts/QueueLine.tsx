import { Reorder } from "motion/react-m";
import { useDragControls } from "motion/react";
import { DotsSixVerticalIcon } from "@phosphor-icons/react";
import useDropOrder from "@/utils/hooks/useDropOrder.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useMemo, type ReactNode } from "react";

import type { Torrent } from "@/api/Torrents/index.ts";

type QueueLineProps = {
	/** Queued rows next to each other, in line order. */
	rows: ReadonlyArray<Torrent>;
	/** Called once per drop with the new order of these rows. */
	onMove: (ids: ReadonlyArray<number>) => void;
	renderRow: (torrent: Torrent, handle: ReactNode) => ReactNode;
};

type QueueLineItemProps = {
	id: string;
	onDragEnd: () => void;
	onDragStart: () => void;
	children: (handle: ReactNode) => ReactNode;
};

function QueueLineItem({ id, onDragEnd, onDragStart, children }: QueueLineItemProps): ReactNode {
	// Hooks
	const t = useT();
	const controls = useDragControls();

	// Constants
	const label = t("downloads.row.drag");

	// Memoized Constants
	// The same element on every render: the row it is given to is memoized, and a new handle would draw it again each time.
	const handle = useMemo(
		() => (
			<button
				type="button"
				tabIndex={-1}
				title={label}
				aria-label={label}
				onPointerDown={(event): void => controls.start(event)}
				className="relative z-10 grid h-11 w-full cursor-grab touch-none place-items-center rounded-lg text-foreground/40 hover:text-foreground active:cursor-grabbing"
			>
				<DotsSixVerticalIcon weight="bold" className="size-4.5" />
			</button>
		),
		[controls, label],
	);

	return (
		<Reorder.Item
			as="li"
			value={id}
			dragListener={false}
			dragControls={controls}
			onDragEnd={onDragEnd}
			onDragStart={onDragStart}
			whileDrag={{ zIndex: 20, backgroundColor: "var(--card)", boxShadow: "0 12px 32px -16px rgba(0,0,0,0.35)" }}
			className="relative rounded-2xl outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid"
		>
			{children(handle)}
		</Reorder.Item>
	);
}

/**
 * Queued rows that can change places: drag the handle, or focus a row and press Space, the arrow keys, then Space again.
 *
 * Trap: the handle is as wide as the box the row puts it in.
 *
 * Trap: stats arrive every second and make a new `rows` array each time. `orderIds` only changes with the order itself, or every tick would undo a drag.
 *
 * @example
 * ```tsx
 * <QueueLine rows={queued} onMove={saveOrder} renderRow={(torrent, handle) => <DownloadsRow torrent={torrent} handle={handle} … />} />
 * ```
 */
export default function QueueLine({ rows, onMove, renderRow }: QueueLineProps): ReactNode {
	// Constants
	const joined = rows.map((row) => row.id).join(",");

	// Memoized Constants
	const orderIds = useMemo(() => joined.split(","), [joined]);

	// Order
	const order = useDropOrder({ orderIds, onReorder: (ids): void => onMove(ids.map(Number)) });

	return (
		<Reorder.Group as="ul" axis="y" values={order.ids} className="m-0 list-none p-0" {...order.groupProps}>
			{order.ids.map((id) => {
				const torrent = rows.find((row) => String(row.id) === id);
				if (!torrent) return null;
				return (
					<QueueLineItem key={id} id={id} onDragEnd={order.onDragEnd} onDragStart={(): void => order.onDragStart(id)}>
						{(handle) => renderRow(torrent, handle)}
					</QueueLineItem>
				);
			})}
		</Reorder.Group>
	);
}
