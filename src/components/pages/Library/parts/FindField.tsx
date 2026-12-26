import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { FIELD_CLASS, FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useRef, type ReactNode } from "react";

/**
 * *Find in your library*: by any title of a series, or by the user's own tags. Escape empties it.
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
		<search className={cn("relative block", className)}>
			<MagnifyingGlassIcon aria-hidden weight="bold" className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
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
				className={cn(FIELD_CLASS, "h-9.5 w-full px-10 text-[13.5px]")}
			/>
			{value !== "" && (
				<button
					type="button"
					onClick={empty}
					aria-label={t("library.find.clear")}
					className={cn(
						FOCUS_RING,
						"absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-foreground/8 hover:text-foreground",
					)}
				>
					<XIcon aria-hidden weight="bold" className="size-3.5" />
				</button>
			)}
		</search>
	);
}
