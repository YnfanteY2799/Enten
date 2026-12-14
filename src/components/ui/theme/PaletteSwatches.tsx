import { ENTEN_PALETTES, PALETTE_LABELS, type EntenPalette } from "@/utils/consts/palettes.ts";
import { SPRING_SNAPPY, SPRING_SOFT } from "@/components/ui/animated/shared/motion-presets.ts";
import PaletteChrome from "@/components/ui/theme/PaletteChrome.tsx";
import { m, useReducedMotion } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";
import type { ReactNode } from "react";

export type PaletteSwatchesProps = {
	mode: Mode;
	dark: boolean;
	oled?: boolean;
	className?: string;
	value: EntenPalette;
	"aria-label"?: string;
	/** `tile` = Settings swatch strip; `compact` = Setup list chips. */
	density?: "tile" | "compact";
	onValueChange: (palette: EntenPalette) => void;
};

/**
 * Seventeen palette tiles. Each tile is a mini chrome in that palette; the active ring slides via `layoutId`.
 *
 * @example
 * ```tsx
 * <PaletteSwatches value={palette} onValueChange={setPalette} mode={mode} dark={resolvedDark} aria-label="Colours" />
 * ```
 */
export default function PaletteSwatches(props: PaletteSwatchesProps): ReactNode {
	// Props
	const { value, onValueChange, mode, dark, oled = false, density = "tile", className, "aria-label": ariaLabel } = props;

	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Constants
	const compact = density === "compact";

	return (
		<div
			role="listbox"
			aria-label={ariaLabel}
			className={cn(compact ? "grid grid-cols-2 gap-2 sm:grid-cols-3" : "grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6", className)}
		>
			{ENTEN_PALETTES.map((id) => {
				const selected = id === value;
				const labels = PALETTE_LABELS[id];
				return (
					<m.button
						key={id}
						type="button"
						role="option"
						aria-selected={selected}
						transition={SPRING_SOFT}
						onClick={(): void => onValueChange(id)}
						aria-label={`${labels.en} ${labels.ja}`}
						whileHover={reduce ? undefined : { y: -2 }}
						whileTap={reduce ? undefined : { y: 0, scale: 0.98 }}
						className={cn(
							/* No overflow-hidden — it clipped the selection ring / offset. */
							"group relative flex flex-col rounded-[14px] border bg-card/40 text-left outline-none",
							"focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
							selected ? "z-1 border-transparent" : "border-border/70 hover:border-border",
							compact ? "flex-row items-center gap-2.5 p-1.5 pe-2.5" : "gap-0",
						)}
					>
						{selected ? (
							<m.span
								aria-hidden
								transition={SPRING_SNAPPY}
								layoutId="settings-palette-ring"
								/* Inset only — SetupStepShell uses overflow-hidden for height, which chopped an outset ring. */
								className="pointer-events-none absolute inset-0 z-10 rounded-[14px]"
								style={{
									boxShadow: "inset 0 0 0 2px var(--primary), inset 0 0 0 3px color-mix(in oklab, var(--primary) 45%, transparent)",
								}}
							/>
						) : null}
						<div className={cn("overflow-hidden", compact ? "shrink-0 rounded-[10px]" : "rounded-t-[13px]")}>
							<PaletteChrome
								palette={id}
								mode={mode}
								dark={dark}
								oled={oled}
								density={compact ? "compact" : "tile"}
								className={cn(compact ? "size-10" : "h-18 w-full")}
							/>
						</div>
						{compact ? (
							<span className="relative min-w-0">
								<span className="block truncate text-[12.5px] leading-tight font-medium">{labels.en}</span>
								<span className="block font-heading text-[11px] leading-tight text-muted-foreground">{labels.ja}</span>
							</span>
						) : (
							<span className="relative flex items-baseline justify-between gap-2 rounded-b-[13px] px-2.5 py-2">
								<span className="font-heading text-[14px] leading-none font-semibold">{labels.ja}</span>
								<span className="truncate text-[11px] text-muted-foreground">{labels.en}</span>
							</span>
						)}
					</m.button>
				);
			})}
		</div>
	);
}
