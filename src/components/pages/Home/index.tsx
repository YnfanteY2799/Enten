import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { useAmbientStore, type AmbientLevel } from "@/stores/ambient.ts";
import { useLayout } from "@/components/providers/MainAppProvider/utils/useLayout.ts";
import { PALETTE_LABELS } from "@/utils/consts/palettes.ts";
import type { ReactNode } from "react";

/**
 * Home is still M07 content — this page is the Ambient calm/hero playground so the
 * wash behind `main` is obvious: mesh tinted by mode ink, veil, grain, pointer parallax.
 *
 * @example
 * ```tsx
 * <Route path="/" element={<HomePage />} />
 * ```
 */
export default function HomePage(): ReactNode {
	// Hooks
	const level = useAmbientStore((s) => s.level);
	const setLevel = useAmbientStore((s) => s.setLevel);
	const { mode, setMode, palette } = useLayout();
	useAmbientFocus(null, "calm");

	// Constants
	const label = PALETTE_LABELS[palette];
	const nextMode = mode === "anime" ? "manga" : "anime";

	// Functions
	function pickLevel(next: AmbientLevel): void {
		setLevel(next);
	}

	return (
		<div className="relative z-10 mx-auto flex min-h-full w-full max-w-3xl flex-col gap-8 px-8 py-10 max-md:px-5 max-md:py-8">
			<header className="space-y-3">
				<p className="text-[11.5px] font-semibold tracking-[0.2em] text-muted-foreground uppercase">Ambient · {level}</p>
				<h1 className="font-heading text-4xl leading-tight font-bold text-balance max-md:text-3xl">The wash behind the page</h1>
				<p className="max-w-[52ch] text-[15px] leading-relaxed text-muted-foreground">
					This is the calm backdrop for Search, Library, Settings, Sources — not the sidebar city scene. Soft primary/manga/anime blobs
					drift, a veil keeps text readable, grain sits on top. Move the pointer for a slight parallax.
				</p>
			</header>

			<section className="flex flex-wrap gap-2">
				<button
					type="button"
					onClick={(): void => pickLevel("calm")}
					className={`rounded-full px-4 py-2 text-sm font-medium ${level === "calm" ? "bg-primary text-primary-foreground" : "bg-card/80 text-foreground ring-1 ring-border"}`}
				>
					Calm
				</button>
				<button
					type="button"
					onClick={(): void => pickLevel("hero")}
					className={`rounded-full px-4 py-2 text-sm font-medium ${level === "hero" ? "bg-primary text-primary-foreground" : "bg-card/80 text-foreground ring-1 ring-border"}`}
				>
					Hero
				</button>
				<button
					type="button"
					onClick={(): void => setMode(nextMode)}
					className="rounded-full bg-card/80 px-4 py-2 text-sm font-medium text-foreground ring-1 ring-border"
				>
					Switch to {nextMode} (re-inks mesh)
				</button>
			</section>

			<div className="grid gap-4 sm:grid-cols-2">
				<article className="rounded-3xl bg-card/75 p-5 shadow-sm ring-1 ring-border/70 backdrop-blur-[2px]">
					<h2 className="font-heading text-lg font-semibold">What you should notice</h2>
					<ul className="mt-3 space-y-2 text-[14px] leading-relaxed text-muted-foreground">
						<li>Coloured haze behind these cards (not a flat `background`).</li>
						<li>
							<strong className="font-medium text-foreground">Hero</strong> pushes the wash; <strong className="font-medium text-foreground">Calm</strong> pulls the veil up.
						</li>
						<li>Mode switch retints the mesh through `--primary`.</li>
						<li>
							Palette now: {label.en} {label.ja} — change it in ⌘K → Colours.
						</li>
					</ul>
				</article>
				<article className="rounded-3xl bg-card/75 p-5 shadow-sm ring-1 ring-border/70 backdrop-blur-[2px]">
					<h2 className="font-heading text-lg font-semibold">Vs the sidebar</h2>
					<p className="mt-3 text-[14px] leading-relaxed text-muted-foreground">
						Jazz / Tokyo scenes live only in the rail. Ambient lives in the content column. Translucent cards let the wash show through; solid
						full-bleed pages would hide it.
					</p>
				</article>
			</div>

			<p className="text-[12.5px] text-muted-foreground">
				Sources already sits on this same layer — open <span className="font-medium text-foreground">#/Sources</span> and look in the page
				margins around the hero.
			</p>
		</div>
	);
}
