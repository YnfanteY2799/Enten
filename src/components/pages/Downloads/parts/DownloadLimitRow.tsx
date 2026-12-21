import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { limitHintKey, limitLabel, transferTime } from "../utils/limits.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { cn } from "@/utils/functions/helpers.ts";

const LIMIT_PRESETS: ReadonlyArray<number> = [1, 2, 5, 10];

const PILL =
	"inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full px-2.5 text-[12.5px] font-medium transition-colors disabled:pointer-events-none disabled:opacity-50";

function kbpsForMbps(mbps: number): number {
	return Math.round(mbps * 1024);
}

function matchingPreset(kbps: number | null): number | null {
	return kbps === null || kbps === 0 ? null : (LIMIT_PRESETS.find((preset) => preset === kbps / 1024) ?? null);
}

function isCustomLimit(kbps: number | null): boolean {
	return kbps !== null && kbps !== 0 && matchingPreset(kbps) === null;
}

/** What was typed as MB/s, or `null` when it is not a speed. Spanish keyboards write `1,5`. */
function parseMbps(draft: string): number | null {
	const value = Number(draft.trim().replace(",", "."));
	return draft.trim() !== "" && Number.isFinite(value) && value >= 0 ? value : null;
}

type DownloadLimitRowProps = {
	label: string;
	/** There is a title over it already: the label is only the accessible name. */
	hideLabel?: boolean;
	disabled: boolean;
	kbps: number | null;
	direction: "down" | "up";
	onChange: (kbps: number | null) => void;
};

/**
 * One speed limit: No limit · 1 · 2 · 5 · 10 MB/s · Custom, and what the number means in plain words over it.
 *
 * Why the sentence: "5" says nothing unless you know what a megabyte per second feels like, so it is told as the time one episode or volume takes.
 * Pointing at a choice (or reaching it with the keyboard) previews its sentence before you pick it.
 * Trap: empty custom box keeps the previous limit. `0` commits no limit. A comma works as the decimal point.
 *
 * @example
 * ```tsx
 * <DownloadLimitRow direction="down" label="Download limit" kbps={null} disabled={false} onChange={setDown} />
 * ```
 */
export default function DownloadLimitRow({ label, hideLabel = false, kbps, disabled, direction, onChange }: DownloadLimitRowProps): ReactNode {
	// Refs
	const inputRef = useRef<HTMLInputElement>(null);
	const customWasOpen = useRef<boolean>(false);

	// State
	const [draft, setDraft] = useState<string | null>(null);
	/** The choice under the pointer or the focus, in MB/s. `0` is no limit, `null` is none of them. */
	const [preview, setPreview] = useState<number | null>(null);

	// Hooks
	const hintId = useId();
	const { mode } = useLayout();
	const { t, locale } = useIntl();

	// Constants
	const custom = isCustomLimit(kbps);
	const preset = matchingPreset(kbps);
	const showCustom = custom || draft !== null;
	const typed = draft === null ? null : parseMbps(draft);
	const mbps = preview ?? typed ?? (kbps ?? 0) / 1024;
	const hint = t(limitHintKey(direction, mode, mbps), { n: limitLabel(mbps * 1024), time: transferTime(mode, mbps, locale) });

	// Functions
	function pick(next: number | null): void {
		setDraft(null);
		onChange(next);
	}

	function commitCustom(): void {
		if (typed !== null) onChange(typed === 0 ? null : kbpsForMbps(typed));
		setDraft(null);
	}

	function pillClass(active: boolean): string {
		return cn(PILL, active ? "bg-foreground text-background" : "text-foreground/80 hover:bg-foreground/8 hover:text-foreground");
	}

	function previewProps(value: number): Pick<ComponentProps<"button">, "onFocus" | "onBlur" | "onPointerEnter" | "onPointerLeave"> {
		const show = (): void => setPreview(value);
		const clear = (): void => setPreview(null);
		return { onFocus: show, onBlur: clear, onPointerEnter: show, onPointerLeave: clear };
	}

	// Effects
	useEffect(() => {
		const open = draft !== null;
		if (open && !customWasOpen.current) inputRef.current?.focus();
		customWasOpen.current = open;
	}, [draft]);

	return (
		<fieldset className="m-0 min-w-[min(100%,20.5rem)] border-0 p-0" aria-label={label} aria-describedby={hintId}>
			{/* One line, always: a sentence that wraps pushes the choices away from the pointer, which changes the sentence, and so on forever. */}
			<p className="mb-1.5 flex w-0 min-w-full items-baseline gap-x-2 px-1 text-[12.5px] @max-[22rem]:flex-col">
				{!hideLabel && <span className="shrink-0 font-medium">{label}</span>}
				<span id={hintId} className="max-w-full truncate text-muted-foreground tabular-nums @max-[22rem]:min-h-[2lh] @max-[22rem]:whitespace-normal">
					{hint}
				</span>
			</p>
			<div className="inline-flex flex-wrap items-center gap-0.5 rounded-full bg-foreground/6 p-0.5 max-sm:rounded-2xl">
				<button
					type="button"
					disabled={disabled}
					{...previewProps(0)}
					onClick={(): void => pick(null)}
					className={pillClass(preset === null && !showCustom)}
					aria-pressed={preset === null && !showCustom}
				>
					{t("downloads.controls.noLimit")}
				</button>
				{LIMIT_PRESETS.map((value) => (
					<button
						key={value}
						type="button"
						disabled={disabled}
						{...previewProps(value)}
						onClick={(): void => pick(kbpsForMbps(value))}
						aria-pressed={preset === value && draft === null}
						aria-label={t("downloads.controls.mbps", { n: value })}
						className={pillClass(preset === value && draft === null)}
					>
						{String(value)}
					</button>
				))}
				<span aria-hidden className="pr-2 pl-0.5 text-[12px] text-muted-foreground">
					MB/s
				</span>
				{showCustom ? (
					<label className={cn(pillClass(true), "cursor-text gap-1 focus-within:ring-2 focus-within:ring-foreground/35")}>
						<input
							ref={inputRef}
							type="text"
							placeholder="3"
							inputMode="decimal"
							disabled={disabled}
							onBlur={commitCustom}
							aria-label={t("downloads.controls.customLabel")}
							value={draft ?? (kbps !== null ? limitLabel(kbps) : "")}
							onChange={(event): void => setDraft(event.target.value)}
							className="w-8 bg-transparent text-center tabular-nums outline-none placeholder:text-background/50"
							onKeyDown={(event): void => {
								if (event.key === "Enter") event.currentTarget.blur();
							}}
						/>
						<span aria-hidden>MB/s</span>
					</label>
				) : (
					<button type="button" disabled={disabled} className={pillClass(false)} onClick={(): void => setDraft("")}>
						{t("downloads.controls.custom")}
					</button>
				)}
			</div>
		</fieldset>
	);
}
