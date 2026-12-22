import { KeyReturnIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

/** A key press that types somewhere else, or holds a modifier, is not a `/` for the field. */
function typesElsewhere(event: globalThis.KeyboardEvent): boolean {
	const target = event.target;
	const editable = target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select") !== null);
	return editable || event.ctrlKey || event.metaKey || event.altKey;
}

type SearchFieldProps = {
	query: string;
	busy: boolean;
	disabled: boolean;
	onQueryChange: (value: string) => void;
	onSubmit: () => void;
	/** Empties the box and drops the current search. */
	onClear: () => void;
};

/**
 * The hero's search box: the strongest thing in it. A tall filled pill with the Enter key as its button.
 *
 * Why not the shared `Input`: its wrapper goes click-through (`has-disabled:pointer-events-none`) when anything inside is disabled, and the
 * Enter key is disabled while the box is empty. The key here uses `aria-disabled` instead, so the box always takes a click.
 * `/` anywhere on the page puts the caret in it, the way search fields on the web do.
 * Trap: a `<search>` landmark with its own Enter handling, not a `<form>` (RC-11). Enter while an IME composes belongs to the IME.
 *
 * @example
 * ```tsx
 * <SearchField query={q} busy={false} disabled={false} onQueryChange={setQ} onSubmit={run} onClear={reset} />
 * ```
 */
export default function SearchField({ query, busy, disabled, onQueryChange, onSubmit, onClear }: SearchFieldProps): ReactNode {
	// Refs
	const inputRef = useRef<HTMLInputElement>(null);

	// State
	const [focused, setFocused] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Constants
	const ready = !disabled && !busy && query.trim() !== "";

	// Effects
	useEffect(() => {
		if (disabled) return;
		function onSlash(event: globalThis.KeyboardEvent): void {
			if (event.key !== "/" || event.defaultPrevented || typesElsewhere(event)) return;
			event.preventDefault();
			inputRef.current?.focus();
			inputRef.current?.select();
		}
		window.addEventListener("keydown", onSlash);
		return (): void => window.removeEventListener("keydown", onSlash);
	}, [disabled]);

	// Functions
	function clear(): void {
		onClear();
		inputRef.current?.focus();
	}

	function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
		if (event.nativeEvent.isComposing) return;
		if (event.key === "Escape" && query !== "") {
			event.preventDefault();
			clear();
			return;
		}
		if (event.key !== "Enter") return;
		event.preventDefault();
		if (ready) onSubmit();
	}

	return (
		<search aria-label={t("search.query.label")} className="relative">
			<MagnifyingGlassIcon aria-hidden weight="bold" className="pointer-events-none absolute top-1/2 left-5 size-5 -translate-y-1/2 text-muted-foreground" />
			<input
				ref={inputRef}
				type="text"
				value={query}
				disabled={disabled}
				spellCheck={false}
				autoComplete="off"
				enterKeyHint="search"
				aria-label={t("search.query.label")}
				placeholder={t("search.query.placeholder")}
				onKeyDown={onKeyDown}
				onFocus={(): void => setFocused(true)}
				onBlur={(): void => setFocused(false)}
				onChange={(event): void => onQueryChange(event.target.value)}
				className={cn(
					"h-14 w-full rounded-full border border-border/70 pr-44 pl-13 text-[16px] text-foreground outline-none",
					"bg-card shadow-[0_1px_2px_rgb(0_0_0/0.05),0_10px_28px_-16px_rgb(0_0_0/0.35)] dark:bg-[color-mix(in_oklab,var(--card)_88%,var(--foreground))]",
					"transition-[border-color,box-shadow] placeholder:text-muted-foreground hover:border-foreground/25",
					"focus-visible:border-primary/60 focus-visible:ring-4 focus-visible:ring-primary/20",
					"disabled:cursor-not-allowed disabled:opacity-60",
				)}
			/>
			<span className="absolute top-1/2 right-2.5 flex -translate-y-1/2 items-center gap-1">
				{query === "" && !focused && !disabled && (
					<span aria-hidden title={t("search.query.slash")} className="mr-1 flex items-center gap-1.5 text-[12px] text-muted-foreground max-sm:hidden">
						<kbd className="grid h-6 min-w-6 place-items-center rounded-md border border-border/80 bg-background/70 px-1.5 font-mono text-[12px] text-foreground/80">
							/
						</kbd>
					</span>
				)}
				{query !== "" && !disabled && (
					<button
						type="button"
						aria-label={t("search.query.clear")}
						onClick={clear}
						className="grid size-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
					>
						<XIcon aria-hidden weight="bold" className="size-4" />
					</button>
				)}
				{busy ? (
					<span className="mr-2 text-[13px] text-muted-foreground">{t("search.query.searching")}</span>
				) : (
					<button
						type="button"
						aria-disabled={!ready}
						aria-label={t("search.query.submit")}
						onClick={(): void => {
							if (ready) onSubmit();
						}}
						className={cn(
							"inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[12.5px] font-medium transition-colors",
							ready
								? "border-primary/40 bg-primary text-primary-foreground hover:bg-primary/90"
								: "cursor-default border-border/80 bg-background/60 text-muted-foreground",
						)}
					>
						{t("search.query.enter")}
						<KeyReturnIcon aria-hidden weight="bold" className="size-3.5" />
					</button>
				)}
			</span>
		</search>
	);
}
