import { ArrowDownIcon, ArrowUpIcon, EyeIcon, EyeSlashIcon, TrashIcon, type Icon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { HomeBlock } from "@/api/Home/index.ts";
import type { Board } from "../utils/useBoard.ts";
import type { ReactNode } from "react";

type SectionActionsProps = {
	board: Board;
	block: HomeBlock;
	name: string;
	/** More buttons, before Remove. */
	children?: ReactNode;
};

export const ROUND = cn(
	FOCUS_RING,
	"grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/8 hover:text-foreground disabled:pointer-events-none disabled:opacity-35",
);

/**
 * What you can do to a section where you see it: hide or show it, move it up or down, remove it (with Undo).
 *
 * @example
 * ```tsx
 * <SectionActions board={board} block={block} name="Continue watching" />
 * ```
 */
export default function SectionActions({ board, block, name, children }: SectionActionsProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const at = board.blocks.findIndex((other) => other.id === block.id);
	const hidden = block.config.hidden === true;

	const button = (key: string, ActionIcon: Icon, run: () => void, disabled = false): ReactNode => (
		<button type="button" disabled={disabled} title={t(key, { name })} aria-label={t(key, { name })} onClick={run} className={ROUND}>
			<ActionIcon aria-hidden weight="bold" className="size-4" />
		</button>
	);

	return (
		<div className="flex shrink-0 items-center">
			{button(hidden ? "home.edit.show" : "home.edit.hide", hidden ? EyeSlashIcon : EyeIcon, () => board.update(block.id, { hidden: !hidden }))}
			{button("home.edit.up", ArrowUpIcon, () => board.move(block.id, -1), at <= 0)}
			{button("home.edit.down", ArrowDownIcon, () => board.move(block.id, 1), at === board.blocks.length - 1)}
			{children}
			{button("home.edit.remove", TrashIcon, () => board.remove(block.id))}
		</div>
	);
}
