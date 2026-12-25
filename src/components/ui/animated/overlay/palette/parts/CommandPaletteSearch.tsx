import { MagnifyingGlassIcon as Search } from "@phosphor-icons/react/ssr";

import type { ReactNode, RefObject } from "react";

type CommandPaletteSearchProps = {
	uid: string;
	open: boolean;
	query: string;
	placeholder: string;
	resultCount: number;
	activeIndex: number;
	countLabel: (count: number) => string;
	closeHint: string | false;
	inputRef: RefObject<HTMLInputElement | null>;
	onQueryChange: (value: string) => void;
};

/** Query input, optional close hint, and the polite live-region result count. */
export default function CommandPaletteSearch(props: CommandPaletteSearchProps): ReactNode {
	// Props
	const { open, uid, query, placeholder, countLabel, closeHint, resultCount, activeIndex, inputRef, onQueryChange } = props;

	return (
		<>
			<div className="flex items-center gap-3 border-b border-border px-4">
				<Search aria-hidden className="h-4 w-4 text-muted-foreground" />
				<input
					value={query}
					ref={inputRef}
					role="combobox"
					aria-expanded={open}
					aria-label={placeholder}
					aria-autocomplete="list"
					tabIndex={open ? 0 : -1}
					placeholder={placeholder}
					aria-controls={`${uid}-list`}
					data-enten-focus="off"
					onChange={(event) => onQueryChange(event.target.value)}
					aria-activedescendant={resultCount > 0 ? `${uid}-opt-${activeIndex}` : undefined}
					className="h-12 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
				/>
				{closeHint !== false && (
					<kbd aria-hidden className="hidden rounded border border-border bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground sm:inline-block">
						{closeHint}
					</kbd>
				)}
			</div>
			<p className="sr-only" aria-live="polite">
				{query ? countLabel(resultCount) : ""}
			</p>
		</>
	);
}
