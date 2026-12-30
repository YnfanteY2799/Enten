import { ArrowRightIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { NOTE_PILL } from "../hero/classes.ts";

import useCare, { CARE_PAGE } from "../../utils/useCare.ts";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type CarePillProps = {
	mode: Mode;
	items: ReadonlyArray<LibraryItem>;
	/** Opens one of them by its key in the address, or `check`, the list of all. */
	onOpen: (page: string) => void;
};

/**
 * What needs a look in the library: by its name when it is one thing, else how many files there are, as the way to the list. Nothing when all is well.
 *
 * @example
 * ```tsx
 * <CarePill mode="anime" items={items} onOpen={open} />
 * ```
 */
export default function CarePill({ mode, items, onOpen }: CarePillProps): ReactNode {
	// Hooks
	const t = useT();
	const cares = useCare(mode, items);

	// Constants
	const [first, ...more] = cares;
	if (!first) return null;
	const total = cares.reduce((sum, { count }) => sum + count, 0);
	const bad = first.key === "lost" || first.key === "damaged";

	return (
		<button type="button" data-care onClick={(): void => onOpen(more.length > 0 ? "check" : CARE_PAGE[first.key])} className={NOTE_PILL}>
			<span aria-hidden className={cn("size-1.5 rounded-full", bad ? "bg-amber-600 dark:bg-amber-400" : "bg-primary")} />
			{more.length > 0 ? t("library.care.line", { count: total }) : first.text}
			<ArrowRightIcon aria-hidden weight="bold" className="size-3.5 text-muted-foreground" />
		</button>
	);
}
