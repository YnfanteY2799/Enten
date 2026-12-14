import { readMode } from "@/components/providers/MainAppProvider/utils/layoutMode.ts";
import { transitionTheme } from "@/components/ui/sidebar/utils/themeTransition.ts";
import { CheckIcon, DesktopIcon, MoonIcon, SunIcon } from "@phosphor-icons/react";
import { PALETTE_LABELS, type EntenPalette } from "@/utils/consts/palettes.ts";
import { applyOledPref, readUiPrefs, writeUiPrefs } from "@/utils/uiPrefs.ts";
import { writeSetupDraft } from "@/components/pages/Setup/utils/setup.ts";
import { Switch } from "@/components/ui/animated/form/switch/index.tsx";
import PaletteSwatches from "@/components/ui/theme/PaletteSwatches.tsx";
import useResolvedDark from "@/components/ui/theme/useResolvedDark.ts";
import { useTheme } from "@/components/providers/ThemeProvider.tsx";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";

import type { Icon } from "@phosphor-icons/react";
import type { Theme } from "@/types/index.ts";

type BaseOption = {
	value: Theme;
	labelKey: string;
	mark: string;
	Icon: Icon;
};

const BASE_OPTIONS: ReadonlyArray<BaseOption> = [
	{ value: "light", labelKey: "setup.look.base.light", mark: "明", Icon: SunIcon },
	{ value: "dark", labelKey: "setup.look.base.dark", mark: "暗", Icon: MoonIcon },
	{ value: "system", labelKey: "setup.look.base.system", mark: "自", Icon: DesktopIcon },
];

function resolvesDark(theme: Theme): boolean {
	if (theme === "dark") return true;
	if (theme === "light") return false;
	return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function applyBaseClass(theme: Theme): void {
	const isDark = resolvesDark(theme);
	const root = document.documentElement;
	root.classList.toggle("dark", isDark);
	root.classList.toggle("light", !isDark);
	root.dataset.theme = theme;
}

/**
 * Setup step 3 — base + OLED + 17 palettes. Base flips use the same circular
 * reveal as the sidebar theme toggle (`transitionTheme`).
 *
 * Trap: apply `dark`/`light` inside the View Transition callback — the ThemeProvider
 * effect is too late for the new frame capture.
 *
 * @example
 * ```tsx
 * <LookStep />
 * ```
 */
export default function LookStep(): ReactNode {
	// State
	const [oled, setOledState] = useState<boolean>(() => Boolean(readUiPrefs().oled));

	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());
	const { theme, setTheme, palette, setPalette } = useTheme();
	const resolvedDark = useResolvedDark(theme);

	// Constants
	const mode = readMode();
	const labels = PALETTE_LABELS[palette];

	// Functions
	function pickBase(next: Theme, host: HTMLElement | null): void {
		if (next === theme) return;

		const wasDark = resolvesDark(theme);
		const willDark = resolvesDark(next);

		function apply(): void {
			applyBaseClass(next);
			setTheme(next);
			writeSetupDraft({ look: { base: next, palette, oled } });
		}

		if (wasDark === willDark) {
			apply();
			return;
		}

		let origin: { x: number; y: number } | undefined;
		if (host !== null) {
			const rect = host.getBoundingClientRect();
			origin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
		}

		transitionTheme(apply, origin);
	}

	function pickPalette(next: EntenPalette): void {
		setPalette(next);
		writeSetupDraft({ look: { base: theme, palette: next, oled } });
	}

	function pickOled(next: boolean): void {
		writeUiPrefs({ oled: next });
		applyOledPref(next);
		setOledState(next);
		writeSetupDraft({ look: { base: theme, palette, oled: next } });
	}

	return (
		<div className="flex flex-col gap-5">
			<div>
				<h2 className="font-heading text-[28px] leading-[1.15] font-bold tracking-[-0.02em] text-balance">{t("setup.look.title")}</h2>
				<p className="mt-2.5 max-w-[42ch] text-[14px] leading-relaxed text-pretty text-muted-foreground">{t("setup.look.body")}</p>
			</div>

			<section className="relative overflow-hidden rounded-2xl border border-border/70 bg-foreground/2.5">
				<span
					aria-hidden
					className="pointer-events-none absolute -right-1 -bottom-5 font-heading text-[5.5rem] leading-none font-bold text-foreground/5 select-none"
				>
					色
				</span>

				<fieldset className="relative m-0 grid grid-cols-3 gap-2 border-0 p-3 pb-2.5">
					<legend className="sr-only">{t("setup.look.base")}</legend>
					{BASE_OPTIONS.map((option) => {
						const selected = theme === option.value;
						const Icon = option.Icon;
						return (
							<label
								key={option.value}
								className={cn(
									"relative flex cursor-pointer flex-col items-start gap-3 overflow-hidden rounded-xl border px-3 py-3 text-left",
									"transition-colors duration-200 ease-out",
									"has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-card has-focus-visible:outline-none",
									selected
										? "border-primary/45 bg-card shadow-[0_0_0_1px_color-mix(in_oklab,var(--primary)_30%,transparent)]"
										: "border-border/60 bg-card/40 hover:border-border hover:bg-card/70",
								)}
							>
								<input
									type="radio"
									checked={selected}
									className="sr-only"
									value={option.value}
									name="setup-look-base"
									onChange={(event): void => pickBase(option.value, event.currentTarget.closest("label"))}
								/>

								<span
									aria-hidden
									className="pointer-events-none absolute -right-1 -bottom-3 font-heading text-[2.75rem] leading-none font-bold text-foreground/6 select-none"
								>
									{option.mark}
								</span>

								<div className="relative flex w-full items-center justify-between gap-2">
									<span
										className={cn(
											"flex size-8 items-center justify-center rounded-full transition-colors duration-200",
											selected ? "bg-primary text-primary-foreground" : "bg-foreground/7 text-muted-foreground",
										)}
									>
										<Icon size={16} weight={selected ? "fill" : "duotone"} aria-hidden />
									</span>
									<AnimatePresence initial={false}>
										{selected && (
											<m.span
												key="check"
												initial={reduce ? false : { opacity: 0, scale: 0.25 }}
												animate={{ opacity: 1, scale: 1 }}
												exit={reduce ? undefined : { opacity: 0, scale: 0.25 }}
												transition={{ type: "spring", duration: 0.28, bounce: 0 }}
												className="flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground"
											>
												<CheckIcon size={10} weight="bold" aria-hidden />
											</m.span>
										)}
									</AnimatePresence>
								</div>

								<span className={cn("relative text-[13px] leading-none font-medium", selected ? "text-foreground" : "text-muted-foreground")}>
									{t(option.labelKey)}
								</span>
							</label>
						);
					})}
				</fieldset>

				<div
					className={cn(
						"relative mx-3 mb-3 flex items-center justify-between gap-4 rounded-xl border border-border/50 bg-card/50 px-3.5 py-3",
						!resolvedDark && "opacity-65",
					)}
				>
					<div className="min-w-0">
						<p className="text-[13px] leading-none font-medium text-foreground">{t("setup.look.oled")}</p>
						<p className="mt-1.5 text-[12px] leading-snug text-pretty text-muted-foreground">{t("setup.look.oledHint")}</p>
					</div>
					<Switch checked={oled} onCheckedChange={pickOled} ariaLabel={t("setup.look.oled")} />
				</div>
			</section>

			<section className="flex flex-col gap-3">
				<div className="flex items-end justify-between gap-3">
					<div className="min-w-0">
						<p className="text-[13px] font-medium text-foreground">{t("setup.look.palette")}</p>
						<p className="mt-1 text-[12px] text-muted-foreground">{t("setup.look.paletteHint")}</p>
					</div>
					<p className="shrink-0 truncate text-[12.5px] text-muted-foreground">
						<span className="font-heading text-foreground">{labels.ja}</span>
						<span className="mx-1.5 text-border">·</span>
						<span>{labels.en}</span>
					</p>
				</div>
				{/* Padding keeps the selection ring inside SetupStepShell's overflow-hidden. */}
				<div className="p-1.5">
					<PaletteSwatches
						mode={mode}
						oled={oled}
						value={palette}
						density="compact"
						dark={resolvedDark}
						onValueChange={pickPalette}
						aria-label={t("setup.look.palette")}
						className="grid-cols-3 gap-3 sm:grid-cols-4 sm:gap-3.5"
					/>
				</div>
			</section>

			<p className="text-[12.5px] leading-relaxed text-pretty text-muted-foreground">{t("setup.look.hint")}</p>
		</div>
	);
}
