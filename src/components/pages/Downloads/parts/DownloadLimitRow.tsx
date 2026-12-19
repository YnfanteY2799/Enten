import { cn } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useRef, useState, type ReactNode } from "react";

const LIMIT_PRESETS: ReadonlyArray<number> = [1, 2, 5, 10];

const PILL =
	"inline-flex h-6 shrink-0 items-center justify-center rounded-full px-2 text-[11.5px] font-medium ring-1 ring-border transition-colors disabled:pointer-events-none disabled:opacity-50";

function kbpsForMbps(mbps: number): number {
	return Math.round(mbps * 1024);
}

function matchingPreset(kbps: number | null): number | null {
	if (kbps === null || kbps === 0) return null;
	const mbps = kbps / 1024;
	return LIMIT_PRESETS.find((preset) => preset === mbps) ?? null;
}

function isCustomLimit(kbps: number | null): boolean {
	return kbps !== null && kbps !== 0 && matchingPreset(kbps) === null;
}

function mbpsLabel(kbps: number): string {
	return String(Math.round((kbps / 1024) * 100) / 100);
}

type DownloadLimitRowProps = {
	label: string;
	kbps: number | null;
	disabled: boolean;
	onChange: (kbps: number | null) => void;
};

/**
 * One speed-limit row: No limit · 1 · 2 · 5 · 10 · Custom (RC-12 pills).
 *
 * Trap: empty custom box keeps the previous limit. `0` commits no limit.
 *
 * @example
 * ```tsx
 * <DownloadLimitRow label="Download" kbps={null} disabled={false} onChange={setDown} />
 * ```
 */
export default function DownloadLimitRow({ label, kbps, disabled, onChange }: DownloadLimitRowProps): ReactNode {
	// Refs
	const inputRef = useRef<HTMLInputElement>(null);
	const customWasOpen = useRef<boolean>(false);

	// State
	const [draft, setDraft] = useState<string | null>(null);

	// Hooks
	const t = useT();

	// Constants
	const custom = isCustomLimit(kbps);
	const preset = matchingPreset(kbps);
	const showCustom = custom || draft !== null;

	// Functions
	function pick(next: number | null): void {
		setDraft(null);
		onChange(next);
	}

	function commitCustom(): void {
		if (draft === null) return;
		const parsed = Number(draft);
		if (draft.trim() !== "" && Number.isFinite(parsed) && parsed >= 0) {
			onChange(parsed === 0 ? null : kbpsForMbps(parsed));
		}
		setDraft(null);
	}

	function openCustom(): void {
		setDraft(custom && kbps !== null ? mbpsLabel(kbps) : "");
	}

	function pillClass(active: boolean): string {
		return cn(PILL, active ? "bg-foreground/10 text-foreground ring-foreground/25" : "bg-transparent text-muted-foreground hover:text-foreground");
	}

	// Effects
	useEffect(() => {
		const open = draft !== null;
		if (open && !customWasOpen.current) inputRef.current?.focus();
		customWasOpen.current = open;
	}, [draft]);

	return (
		<div className="flex flex-wrap items-center gap-x-2 gap-y-1">
			<span className="w-14 shrink-0 text-[12px] text-muted-foreground">{label}</span>
			<div className="flex flex-wrap items-center gap-1">
				<button type="button" disabled={disabled} className={pillClass(preset === null && !custom && draft === null)} onClick={(): void => pick(null)}>
					{t("downloads.controls.noLimit")}
				</button>
				{LIMIT_PRESETS.map((mbps) => (
					<button
						key={mbps}
						type="button"
						disabled={disabled}
						className={pillClass(preset === mbps && draft === null)}
						onClick={(): void => pick(kbpsForMbps(mbps))}
					>
						{String(mbps)}
					</button>
				))}
				<button type="button" disabled={disabled} className={pillClass(custom || draft !== null)} onClick={openCustom}>
					{t("downloads.controls.custom")}
				</button>
				{showCustom && (
					<input
						ref={inputRef}
						type="text"
						inputMode="decimal"
						disabled={disabled}
						onBlur={commitCustom}
						aria-label={t("downloads.controls.customLabel")}
						value={draft ?? (kbps !== null ? mbpsLabel(kbps) : "")}
						onChange={(event): void => setDraft(event.target.value)}
						className="h-6 w-14 rounded-full border border-border bg-background px-1.5 text-center text-[11.5px] tabular-nums"
						onKeyDown={(event): void => {
							if (event.key === "Enter") event.currentTarget.blur();
						}}
					/>
				)}
			</div>
		</div>
	);
}
