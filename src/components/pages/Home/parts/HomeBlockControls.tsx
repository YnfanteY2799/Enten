import { ArrowDownIcon, ArrowUpIcon, GearIcon, TrashIcon } from "@phosphor-icons/react";
import Button from "@/components/ui/animated/form/button/index.tsx";

import type { ReactNode } from "react";

type HomeBlockControlsProps = {
	isFirst: boolean;
	isLast: boolean;
	onRemove: () => void;
	onConfigure: () => void;
	onMove: (direction: -1 | 1) => void;
};

/**
 * Edit-mode buttons of a Home block: move up, move down, settings, remove.
 *
 * @example
 * ```tsx
 * <HomeBlockControls isFirst isLast={false} onMove={move} onConfigure={configure} onRemove={remove} />
 * ```
 */
export default function HomeBlockControls({ isFirst, isLast, onMove, onRemove, onConfigure }: HomeBlockControlsProps): ReactNode {
	return (
		<div className="flex shrink-0 items-center gap-1">
			<Button type="button" size="sm" variant="ghost" className="size-9 rounded-full p-0" disabled={isFirst} onClick={(): void => onMove(-1)}>
				<ArrowUpIcon weight="bold" className="size-4" />
			</Button>
			<Button type="button" size="sm" variant="ghost" className="size-9 rounded-full p-0" disabled={isLast} onClick={(): void => onMove(1)}>
				<ArrowDownIcon weight="bold" className="size-4" />
			</Button>
			<Button type="button" size="sm" variant="ghost" className="size-9 rounded-full p-0" onClick={onConfigure}>
				<GearIcon weight="bold" className="size-4" />
			</Button>
			<Button type="button" size="sm" variant="ghost" className="size-9 rounded-full p-0 text-destructive" onClick={onRemove}>
				<TrashIcon weight="bold" className="size-4" />
			</Button>
		</div>
	);
}
