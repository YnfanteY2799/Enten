import { MENU_POPUP, MenuItem } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import { ArrowsSplitIcon, CaretDownIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Menu } from "@base-ui/react/menu";

import type { LibraryEdits } from "../../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type KeepApartProps = { parts: ReadonlyArray<LibraryItem>; edits: LibraryEdits; className: string };

/** *Keep one apart*: which part gets its own card, for when AniList joins too much. */
export default function KeepApart({ parts, edits, className }: KeepApartProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<Menu.Root modal={false}>
			<Menu.Trigger className={className}>
				{t("library.stack.apart")}
				<CaretDownIcon aria-hidden weight="bold" className="size-3" />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={6} className="z-50 outline-none">
					<Menu.Popup className={cn(MENU_POPUP, "max-h-80 max-w-96")}>
						{parts.map((part) => (
							<MenuItem key={part.seriesId} icon={ArrowsSplitIcon} onClick={(): void => edits.setApart(part, true)}>
								<span className="truncate">{part.title}</span>
							</MenuItem>
						))}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
