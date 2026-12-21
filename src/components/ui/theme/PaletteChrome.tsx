import { PALETTE_LABELS, type EntenPalette } from "@/utils/consts/palettes.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

export type PaletteChromeProps = {
	palette: EntenPalette;
	mode: Mode;
	dark: boolean;
	oled?: boolean;
	/**
	 * `preview` — Settings MiniApp (rich shell).
	 * `tile` — swatch strip.
	 * `compact` — Setup list chip.
	 */
	density?: "preview" | "tile" | "compact";
	className?: string;
};

function RailDot({ active = false }: { active?: boolean }): ReactNode {
	return (
		<span
			className="flex h-4 items-center gap-1.5 rounded-full px-1"
			style={active ? { background: "color-mix(in oklab, var(--sidebar-foreground) 8%, transparent)" } : undefined}
		>
			<span
				className="size-2 shrink-0 rounded-[3px]"
				style={{ background: active ? "var(--primary)" : "color-mix(in oklab, var(--sidebar-foreground) 22%, transparent)" }}
			/>
			<span
				className="h-1 flex-1 rounded-full"
				style={{
					background: active
						? "color-mix(in oklab, var(--sidebar-foreground) 35%, transparent)"
						: "color-mix(in oklab, var(--sidebar-foreground) 14%, transparent)",
				}}
			/>
		</span>
	);
}

function CoverThumb({ tint, tall }: { tint: string; tall?: boolean }): ReactNode {
	return (
		<span
			className={cn("relative shrink-0 overflow-hidden rounded-[5px]", tall ? "h-14 w-10" : "h-9 w-6.5")}
			style={{
				background: tint,
				boxShadow: "inset 0 0 0 1px color-mix(in oklab, var(--foreground) 10%, transparent)",
			}}
		>
			<span
				className="absolute inset-x-0 bottom-0 h-1/3"
				style={{ background: "linear-gradient(to top, color-mix(in oklab, var(--foreground) 18%, transparent), transparent)" }}
			/>
		</span>
	);
}

function PreviewChrome({ mode, palette }: { mode: Mode; palette: EntenPalette }): ReactNode {
	const mark = PALETTE_LABELS[palette].ja;
	const modeMark = mode === "anime" ? "動" : "画";

	return (
		<div className="flex h-full w-full flex-col" style={{ background: "var(--background)", color: "var(--foreground)" }}>
			{/* Window chrome */}
			<div
				className="flex h-7 shrink-0 items-center gap-2 border-b px-2.5"
				style={{ background: "color-mix(in oklab, var(--card) 70%, var(--background))", borderColor: "var(--border)" }}
				aria-hidden
			>
				<span className="flex gap-1">
					<span className="size-1.5 rounded-full" style={{ background: "color-mix(in oklab, var(--foreground) 22%, transparent)" }} />
					<span className="size-1.5 rounded-full" style={{ background: "color-mix(in oklab, var(--foreground) 14%, transparent)" }} />
					<span className="size-1.5 rounded-full" style={{ background: "color-mix(in oklab, var(--foreground) 10%, transparent)" }} />
				</span>
				<span className="ms-1 font-heading text-[10px] font-semibold tracking-[0.18em] opacity-70">ENTEN</span>
				<span
					className="ms-auto rounded-full px-1.5 py-0.5 text-[8px] font-semibold tracking-[0.2em]"
					style={{ background: "color-mix(in oklab, var(--primary) 16%, transparent)", color: "var(--primary)" }}
				>
					{modeMark}
				</span>
			</div>

			<div className="flex min-h-0 flex-1">
				<aside
					className="flex w-14.5 shrink-0 flex-col gap-1 border-e p-1.5"
					style={{ background: "var(--sidebar)", borderColor: "var(--sidebar-border)" }}
					aria-hidden
				>
					<span className="mb-1 px-1 font-heading text-[9px] font-bold tracking-[0.12em]" style={{ color: "var(--sidebar-foreground)" }}>
						淵天
					</span>
					<RailDot active />
					<RailDot />
					<RailDot />
					<RailDot />
					<span
						className="mt-auto flex size-5 items-center justify-center rounded-full"
						style={{ background: "var(--primary)", color: "var(--primary-foreground)" }}
					>
						<span className="size-1.5 rounded-full" style={{ background: "currentColor", opacity: 0.85 }} />
					</span>
				</aside>

				<main className="relative min-w-0 flex-1 overflow-hidden p-2.5" style={{ background: "var(--paper)" }} aria-hidden>
					{/* Soft mode wash */}
					<span
						className="pointer-events-none absolute -top-8 -right-6 size-28 rounded-full opacity-70"
						style={{ background: "radial-gradient(circle, color-mix(in oklab, var(--primary) 28%, transparent), transparent 70%)" }}
					/>
					<span
						aria-hidden
						className="pointer-events-none absolute right-2 bottom-1 font-heading text-[56px] leading-none font-bold select-none"
						style={{ color: "color-mix(in oklab, var(--foreground) 4%, transparent)" }}
					>
						{mark}
					</span>

					<div className="relative mb-2 flex items-baseline gap-1.5">
						<span className="font-heading text-[13px] leading-none font-bold tracking-[-0.02em]">続きから</span>
						<span className="text-[8px] font-semibold tracking-[0.18em]" style={{ color: "var(--primary)" }}>
							新着
						</span>
					</div>

					{/* Continue card */}
					<div
						className="relative mb-2 flex gap-2 rounded-[10px] p-1.5"
						style={{
							background: "color-mix(in oklab, var(--primary) 9%, var(--card))",
							boxShadow: "inset 0 0 0 1px color-mix(in oklab, var(--foreground) 6%, transparent)",
						}}
					>
						<CoverThumb tint="color-mix(in oklab, var(--primary) 35%, var(--card))" tall />
						<div className="flex min-w-0 flex-1 flex-col justify-center gap-1 py-0.5">
							<span className="h-1.5 w-[72%] rounded-full" style={{ background: "color-mix(in oklab, var(--foreground) 78%, transparent)" }} />
							<span className="h-1 w-[48%] rounded-full" style={{ background: "color-mix(in oklab, var(--muted-foreground) 50%, transparent)" }} />
							<span className="mt-1 h-1 w-full overflow-hidden rounded-full" style={{ background: "color-mix(in oklab, var(--foreground) 8%, transparent)" }}>
								<span className="block h-full w-[62%] rounded-full" style={{ background: "var(--primary)" }} />
							</span>
						</div>
					</div>

					{/* Cover row */}
					<div className="relative mb-2 flex gap-1.5">
						<CoverThumb tint="color-mix(in oklab, var(--anime) 30%, var(--card))" />
						<CoverThumb tint="color-mix(in oklab, var(--manga) 28%, var(--card))" />
						<CoverThumb tint="color-mix(in oklab, var(--primary) 18%, var(--card))" />
						<CoverThumb tint="var(--card)" />
					</div>

					<span
						className="relative inline-flex h-5 items-center rounded-full px-2.5 text-[9px] font-semibold"
						style={{ background: "var(--primary)", color: "var(--primary-foreground)" }}
					>
						Continue
					</span>
				</main>
			</div>
		</div>
	);
}

function TileChrome(): ReactNode {
	return (
		<div className="flex h-full w-full" style={{ background: "var(--background)", color: "var(--foreground)" }}>
			<aside
				className="flex w-[22%] shrink-0 flex-col gap-1 border-e p-1.5"
				style={{ background: "var(--sidebar)", borderColor: "var(--sidebar-border)" }}
				aria-hidden
			>
				<span className="h-1 w-[70%] rounded-full" style={{ background: "color-mix(in oklab, var(--sidebar-foreground) 28%, transparent)" }} />
				<span className="h-1 w-[45%] rounded-full" style={{ background: "color-mix(in oklab, var(--sidebar-foreground) 16%, transparent)" }} />
				<span className="mt-auto size-2 rounded-full" style={{ background: "var(--primary)" }} />
			</aside>
			{/* The wash and the tinted covers carry the palette: in OLED every surface is black, and the tiles would all look alike */}
			<div
				aria-hidden
				className="flex min-w-0 flex-1 flex-col gap-1.5 p-2"
				style={{ background: "radial-gradient(120% 120% at 100% 0%, color-mix(in oklab, var(--primary) 34%, transparent), transparent 62%), var(--paper)" }}
			>
				<span className="h-1.5 w-[42%] rounded-full" style={{ background: "color-mix(in oklab, var(--foreground) 80%, transparent)" }} />
				<span className="h-1 w-[58%] rounded-full" style={{ background: "color-mix(in oklab, var(--muted-foreground) 45%, transparent)" }} />
				<div className="mt-auto flex gap-1">
					<span
						className="h-6 w-4.5 rounded-[3px]"
						style={{
							background: "var(--primary)",
							boxShadow: "inset 0 0 0 1px color-mix(in oklab, var(--foreground) 8%, transparent)",
						}}
					/>
					<span
						className="h-6 w-4.5 rounded-[3px]"
						style={{
							background: "color-mix(in oklab, var(--primary) 45%, var(--card))",
							boxShadow: "inset 0 0 0 1px color-mix(in oklab, var(--foreground) 8%, transparent)",
						}}
					/>
					<span
						className="h-6 w-4.5 rounded-[3px]"
						style={{
							background: "color-mix(in oklab, var(--manga) 55%, var(--card))",
							boxShadow: "inset 0 0 0 1px color-mix(in oklab, var(--foreground) 8%, transparent)",
						}}
					/>
				</div>
			</div>
		</div>
	);
}

function CompactChrome(): ReactNode {
	return (
		<div className="flex h-full w-full" style={{ background: "var(--background)", color: "var(--foreground)" }}>
			<aside
				className="flex w-[28%] shrink-0 flex-col gap-1 border-e p-1"
				style={{ background: "var(--sidebar)", borderColor: "var(--sidebar-border)" }}
				aria-hidden
			>
				<span className="h-1 w-[70%] rounded-full" style={{ background: "color-mix(in oklab, var(--sidebar-foreground) 28%, transparent)" }} />
				<span className="h-1 w-[45%] rounded-full" style={{ background: "color-mix(in oklab, var(--sidebar-foreground) 16%, transparent)" }} />
				<span className="mt-auto size-1.5 rounded-full" style={{ background: "var(--primary)" }} />
			</aside>
			<div className="flex min-w-0 flex-1 flex-col gap-1 p-1.5" style={{ background: "var(--paper)" }} aria-hidden>
				<span className="h-1.5 w-[42%] rounded-full" style={{ background: "color-mix(in oklab, var(--foreground) 82%, transparent)" }} />
				<span className="h-1 w-[58%] rounded-full" style={{ background: "color-mix(in oklab, var(--muted-foreground) 45%, transparent)" }} />
				<span className="mt-auto flex gap-1">
					<span className="size-1.5 rounded-full" style={{ background: "var(--anime)" }} />
					<span className="size-1.5 rounded-full" style={{ background: "var(--manga)" }} />
				</span>
			</div>
		</div>
	);
}

/**
 * Tiny Enten chrome painted with the real palette tokens.
 *
 * Trap: use `var(--background)` etc., not Tailwind `bg-background` — theme aliases
 * resolve against `:root`, so a nested `data-palette` would otherwise stay on the live theme.
 *
 * @example
 * ```tsx
 * <PaletteChrome palette="shu" mode="anime" dark density="preview" className="h-full" />
 * ```
 */
export default function PaletteChrome({ palette, mode, dark, oled = false, density = "tile", className }: PaletteChromeProps): ReactNode {
	return (
		<div
			data-palette={palette}
			data-mode={mode}
			className={cn(dark && "dark", oled && dark && "oled", "overflow-hidden", className)}
			style={{ colorScheme: dark ? "dark" : "light" }}
		>
			{density === "preview" ? <PreviewChrome mode={mode} palette={palette} /> : null}
			{density === "tile" ? <TileChrome /> : null}
			{density === "compact" ? <CompactChrome /> : null}
		</div>
	);
}
