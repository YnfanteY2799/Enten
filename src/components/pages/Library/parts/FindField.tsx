import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useRef, type ReactNode } from "react";

type FindFieldProps = {
	value: string;
	onChange: (value: string) => void;
	/** What it finds. *Find in your library* by default. */
	label?: string;
	className?: string;
};

/**
 * *Find in your library*, over the filters: by any title of a series, or by the user's own tags. Escape empties it.
 *
 * @example
 * ```tsx
 * <FindField value={filter.query} onChange={(query) => change({ query })} />
 * ```
 */
export default function FindField({ value, onChange, label, className }: FindFieldProps): ReactNode {
	// Refs
	const inputRef = useRef<HTMLInputElement>(null);

	// Hooks
	const t = useT();
	const says = label ?? t("library.find");

	// Functions
	function empty(): void {
		onChange("");
		inputRef.current?.focus();
	}

	return (
		<search
			className={cn(
				"relative flex h-12 items-center gap-3 rounded-full border border-border/70 bg-card/85 pr-2.5 pl-5 transition-colors focus-within:border-primary hover:border-foreground/30",
				className,
			)}
		>
			<MagnifyingGlassIcon aria-hidden weight="bold" className="size-5 shrink-0 text-muted-foreground" />
			<input
				type="text"
				ref={inputRef}
				value={value}
				maxLength={100}
				autoComplete="off"
				spellCheck={false}
				enterKeyHint="search"
				aria-label={says}
				placeholder={says}
				onChange={(event): void => onChange(event.target.value)}
				onKeyDown={(event): void => {
					if (event.key !== "Escape" || value === "") return;
					event.preventDefault();
					event.stopPropagation();
					empty();
				}}
				className="h-full w-full min-w-0 bg-transparent text-[15.5px] outline-none placeholder:text-muted-foreground"
			/>
			{value !== "" && (
				<button
					type="button"
					onClick={empty}
					aria-label={t("library.find.clear")}
					className={cn(FOCUS_RING, "grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-foreground/12 hover:text-foreground")}
				>
					<XIcon aria-hidden weight="bold" className="size-3.5" />
				</button>
			)}
		</search>
	);
}
