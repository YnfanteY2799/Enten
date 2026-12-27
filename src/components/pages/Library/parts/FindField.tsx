import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useRef, type ReactNode } from "react";

/**
 * *Find in your library*, before the filters: by any title of a series, or by the user's own tags. Escape empties it.
 *
 * @example
 * ```tsx
 * <FindField value={filter.query} onChange={(query) => change({ query })} />
 * ```
 */
export default function FindField({ value, onChange, className }: { value: string; onChange: (value: string) => void; className?: string }): ReactNode {
	// Refs
	const inputRef = useRef<HTMLInputElement>(null);

	// Hooks
	const t = useT();

	// Functions
	function empty(): void {
		onChange("");
		inputRef.current?.focus();
	}

	return (
		<search
			className={cn(
				"relative flex h-9 items-center gap-2 rounded-full border border-border/70 bg-card/75 pr-1.5 pl-3.5 transition-colors focus-within:border-primary hover:border-foreground/30",
				className,
			)}
		>
			<MagnifyingGlassIcon aria-hidden weight="bold" className="size-4 shrink-0 text-muted-foreground" />
			<input
				type="text"
				ref={inputRef}
				value={value}
				maxLength={100}
				autoComplete="off"
				spellCheck={false}
				enterKeyHint="search"
				aria-label={t("library.find")}
				placeholder={t("library.find")}
				onChange={(event): void => onChange(event.target.value)}
				onKeyDown={(event): void => {
					if (event.key !== "Escape" || value === "") return;
					event.preventDefault();
					event.stopPropagation();
					empty();
				}}
				className="h-full w-full min-w-0 bg-transparent text-[13.5px] outline-none placeholder:text-muted-foreground"
			/>
			{value !== "" && (
				<button
					type="button"
					onClick={empty}
					aria-label={t("library.find.clear")}
					className={cn(FOCUS_RING, "grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-foreground/12 hover:text-foreground")}
				>
					<XIcon aria-hidden weight="bold" className="size-3" />
				</button>
			)}
		</search>
	);
}
