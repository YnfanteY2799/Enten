import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { KeyReturnIcon, MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import Spinner from "@/components/ui/animated/Icons/loaders/variants/spinner.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { m, useReducedMotion } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";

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
	/** What the button, and Enter, do when there is no search in the box but a link. */
	action?: string;
};

type SubmitButtonProps = Pick<SearchFieldProps, "busy" | "action" | "onSubmit"> & {
	/** There is something to search, and no search is running. */
	ready: boolean;
};

/** *Search*, or what the link in the box asks for. It turns while the sources are out. */
function SubmitButton({ busy, ready, action, onSubmit }: SubmitButtonProps): ReactNode {
	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());

	// Constants
	const label = action ?? t("search.query.submit");

	return (
		<button
			type="button"
			aria-disabled={!ready}
			aria-label={busy ? t("search.query.searching") : label}
			onClick={(): void => {
				if (ready) onSubmit();
			}}
			className={cn(
				"inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-5 text-[14px] font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-card focus-visible:outline-none",
				ready ? "bg-primary text-primary-foreground hover:bg-primary/90" : "cursor-default bg-foreground/7 text-foreground/60",
			)}
		>
			{busy ? (
				<>
					<Spinner size={15} speed={0.8} reduce={reduce} />
					{t("search.query.searching")}
				</>
			) : (
				<>
					{label}
					<KeyReturnIcon aria-hidden weight="bold" className="size-4 opacity-75" />
				</>
			)}
		</button>
	);
}

/**
 * The hero's search box: the strongest thing in it. A tall filled pill: the glass turns koi red once there are words, and the Search
 * button fills with it when Enter would run. While the sources are out the button spins and a stroke of ink runs along the pill's foot.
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
export default function SearchField({ query, busy, disabled, onQueryChange, onSubmit, onClear, action }: SearchFieldProps): ReactNode {
	// Refs
	const inputRef = useRef<HTMLInputElement>(null);

	// State
	const [focused, setFocused] = useState<boolean>(false);

	// Hooks
	const inputId = useId();
	const t = useT();
	const reduce = Boolean(useReducedMotion());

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
		<search aria-label={t("search.query.label")}>
			<div
				className={cn(
					"relative isolate flex h-14 cursor-text items-center gap-1 overflow-hidden rounded-full border pr-2",
					"border-border/70 bg-card shadow-[inset_0_1px_0_rgb(255_255_255/0.6),0_1px_2px_rgb(0_0_0/0.05),0_14px_32px_-18px_rgb(0_0_0/0.4)]",
					"dark:bg-[color-mix(in_oklab,var(--card)_88%,var(--foreground))] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.06),0_14px_32px_-18px_rgb(0_0_0/0.7)]",
					"transition-[border-color,box-shadow] hover:border-foreground/25",
					"has-focus-visible:border-primary/55 has-focus-visible:ring-4 has-focus-visible:ring-primary/15",
					disabled && "cursor-not-allowed opacity-60",
				)}
			>
				{/* The box begins at the edge of the pill, under the glass. Its name fills what is left around the buttons, so a click there goes to the box, too. */}
				<label htmlFor={inputId} className="absolute inset-0 -z-1">
					<span className="sr-only">{t("search.query.label")}</span>
				</label>
				<MagnifyingGlassIcon
					aria-hidden
					weight="bold"
					className={cn("pointer-events-none absolute left-5 size-5 transition-colors", focused || query !== "" ? "text-primary" : "text-muted-foreground")}
				/>
				<input
					id={inputId}
					ref={inputRef}
					type="text"
					value={query}
					disabled={disabled}
					spellCheck={false}
					autoComplete="off"
					enterKeyHint="search"
					placeholder={t("search.query.placeholder")}
					onKeyDown={onKeyDown}
					onFocus={(): void => setFocused(true)}
					onBlur={(): void => setFocused(false)}
					onChange={(event): void => onQueryChange(event.target.value)}
					// The pill shows the ring. The stronger one is drawn here, and the pill cuts what is outside.
					className="h-full min-w-0 flex-1 rounded-full bg-transparent pr-2 pl-13 text-[16px] text-foreground outline-none [--enten-focus-offset:-3px] placeholder:text-muted-foreground disabled:cursor-not-allowed"
				/>
				{query === "" && !focused && !disabled && (
					<kbd
						aria-hidden
						title={t("search.query.slash")}
						className="mr-1.5 grid h-7 min-w-7 place-items-center rounded-lg border border-border/80 bg-background/70 px-1.5 font-mono text-[12.5px] text-foreground/75 max-sm:hidden"
					>
						/
					</kbd>
				)}
				{query !== "" && !disabled && (
					<button
						type="button"
						aria-label={t("search.query.clear")}
						onClick={clear}
						className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
					>
						<XIcon aria-hidden weight="bold" className="size-4" />
					</button>
				)}
				<SubmitButton busy={busy} ready={ready} action={action} onSubmit={onSubmit} />
				{/* While the sources are out, a stroke of ink runs along the bottom of the pill. */}
				{busy && (
					<span aria-hidden className="pointer-events-none absolute inset-x-8 bottom-0 -z-1 h-0.5 overflow-hidden">
						<m.span
							initial={{ x: "-100%" }}
							animate={reduce ? { x: "0%" } : { x: "250%" }}
							transition={reduce ? { duration: 0 } : { duration: 1.3, ease: "easeInOut", repeat: Infinity }}
							className="block h-full w-2/5 rounded-full bg-primary/70"
						/>
					</span>
				)}
			</div>
		</search>
	);
}
