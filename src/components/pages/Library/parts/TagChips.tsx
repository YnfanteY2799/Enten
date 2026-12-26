import { HashIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { genreName } from "@/utils/i18n/genre.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

/**
 * Genres and the user's own tags as filters, one at a time. The one that is on takes it off again.
 *
 * @example
 * ```tsx
 * <TagChips tags={["Drama", "Fantasy"]} picked="Drama" onPick={setTag} />
 * ```
 */
export default function TagChips({
	tags,
	picked,
	onPick,
}: {
	tags: ReadonlyArray<string>;
	picked: string | null;
	onPick: (tag: string | null) => void;
}): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const on = picked?.toLowerCase();
	// A tag from a link that is not among the most common ones still has to be seen, to be taken off.
	const shown = picked !== null && !tags.some((tag) => tag.toLowerCase() === on) ? [picked, ...tags] : tags;
	if (shown.length === 0) return null;

	return (
		<fieldset className="m-0 flex min-w-0 flex-wrap items-center gap-1.5 border-0 p-0">
			<legend className="float-left mr-1.5 inline-flex h-8 items-center gap-1 text-[12.5px] font-medium text-muted-foreground">
				<HashIcon aria-hidden weight="bold" className="size-3.5" />
				{t("library.tags")}
			</legend>
			{shown.map((tag) => {
				const active = tag.toLowerCase() === on;
				return (
					<button
						key={tag}
						type="button"
						aria-pressed={active}
						onClick={(): void => onPick(active ? null : tag)}
						className={cn(
							FOCUS_RING,
							"h-8 rounded-full px-3.5 text-[13px] font-medium transition-colors",
							active ? "bg-foreground text-background" : "bg-foreground/7 text-foreground/85 hover:bg-foreground/12",
						)}
					>
						{genreName(tag, t)}
					</button>
				);
			})}
		</fieldset>
	);
}
