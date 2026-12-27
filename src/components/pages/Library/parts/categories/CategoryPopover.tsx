import { MENU_POPUP } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import CategoryPicks, { type CategoryPicksProps } from "./CategoryPicks.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Popover } from "@base-ui/react/popover";
import { useRef, type ReactNode } from "react";

type CategoryPopoverProps = CategoryPicksProps & {
	/** What the button is called, for screen readers. */
	label: string;
	disabled?: boolean;
	side?: "top" | "bottom";
	className?: string;
	/** What is on the button. */
	children: ReactNode;
	/** It is there now. */
	onOpened?: (list: HTMLElement) => void;
	/** It is gone. `from`: the button. */
	onClosed?: (from: HTMLElement) => void;
};

/**
 * A button that opens the categories of one series, or of several.
 *
 * @example
 * ```tsx
 * <CategoryPopover mode="anime" items={[item]} edits={edits} label="Categories of Frieren"><BooksIcon /></CategoryPopover>
 * ```
 */
export default function CategoryPopover(props: CategoryPopoverProps): ReactNode {
	// Props
	const { label, disabled, side = "bottom", className, children, onOpened, onClosed, ...picks } = props;

	// Refs
	const triggerRef = useRef<HTMLButtonElement>(null);
	const listRef = useRef<HTMLDivElement>(null);

	// Hooks
	const t = useT();

	return (
		<Popover.Root
			onOpenChangeComplete={(open): void => {
				if (open && listRef.current) onOpened?.(listRef.current);
				const from = triggerRef.current;
				// The focus comes back to the button after this, and the one who asks wants to know whether it did.
				if (!open && from && onClosed) window.setTimeout(() => onClosed(from), 50);
			}}
		>
			<Popover.Trigger ref={triggerRef} disabled={disabled} title={t("library.cat.title")} aria-label={label} data-category-button className={className}>
				{children}
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner side={side} sideOffset={8} collisionPadding={12} className="z-50 outline-none">
					<Popover.Popup ref={listRef} className={cn(MENU_POPUP, "w-72 p-3")}>
						<Popover.Title className="mb-2 px-1 text-[13.5px] font-semibold">{t("library.cat.title")}</Popover.Title>
						<CategoryPicks {...picks} />
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
