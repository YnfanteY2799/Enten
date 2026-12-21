import { upcomingFestival } from "@/components/ui/animated/backgrounds/seasonal/utils/getSeasonalTheme.ts";
import { SPRING_SNAPPY, SPRING_SOFT } from "@/components/ui/animated/shared/motion-presets.ts";
import SeasonalLayer from "@/components/ui/animated/backgrounds/seasonal/index.tsx";
import { RadioGroup } from "@base-ui/react/radio-group";
import { PALETTE_LABELS } from "@/utils/consts/palettes.ts";
import { m, useReducedMotion } from "motion/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { CheckIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { Radio } from "@base-ui/react/radio";
import { useState } from "react";

import type { SceneId } from "@/components/ui/animated/backgrounds/seasonal/utils/types.ts";
import type { EntenPalette } from "@/utils/consts/palettes.ts";
import type { HTMLMotionProps } from "motion/react";
import type { ReactNode } from "react";

/** The three answers offered here. The store also accepts a fixed scene id, which only the debug handle sets. */
export type SceneChoice = "auto" | "theme" | "off";

type SceneCardsProps = {
	value: SceneChoice;
	palette: EntenPalette;
	onChange: (value: SceneChoice) => void;
};

type SceneCard = { value: SceneChoice; scene: SceneId | null; caption: string };

/**
 * "Sidebar background" as three small sidebars, each painted with the scene that choice gives you. The festival
 * card shows the festival that is on, or the next one.
 *
 * Trap: the layer is taller than the card and shifted up. Scenes keep their subject in the lower half of a tall
 * panel, so a card-sized canvas would shrink it to a speck.
 *
 * @example
 * ```tsx
 * <SceneCards value="auto" palette="tokyo" onChange={setScene} />
 * ```
 */
export default function SceneCards({ value, palette, onChange }: SceneCardsProps): ReactNode {
	// State
	const [festival] = useState(() => upcomingFestival(new Date()));

	// Hooks
	const reduce = Boolean(useReducedMotion());
	const t = useT();

	// Constants
	const festivalName = t(`settings.appearance.festival.${festival.id}`);
	const cards: ReadonlyArray<SceneCard> = [
		{
			value: "auto",
			scene: festival.id,
			caption: t(festival.now ? "settings.appearance.scene.autoNow" : "settings.appearance.scene.autoNext", { name: festivalName }),
		},
		{ value: "theme", scene: palette, caption: t("settings.appearance.scene.themeAlways", { name: PALETTE_LABELS[palette].en }) },
		{ value: "off", scene: null, caption: t("settings.appearance.scene.offPlain") },
	];

	return (
		<div className="border-b border-border/50 py-4 last:border-b-0">
			<div className="mb-3">
				<div id="settings-scene-title" className="text-[13.5px] font-medium text-foreground">
					{t("settings.appearance.scene")}
				</div>
				<p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{t("settings.appearance.sceneHint")}</p>
			</div>
			<RadioGroup
				value={value}
				aria-labelledby="settings-scene-title"
				className="grid max-w-180 grid-cols-3 gap-2.5"
				onValueChange={(next): void => onChange(next as SceneChoice)}
			>
				{cards.map((card) => {
					const selected = card.value === value;
					return (
						<Radio.Root
							nativeButton
							key={card.value}
							value={card.value}
							aria-label={`${t(`settings.appearance.scene.${card.value}`)}. ${card.caption}`}
							className={cn(
								"relative flex cursor-pointer flex-col rounded-[14px] border bg-card/40 text-left outline-none",
								"focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
								selected ? "border-transparent" : "border-border/70 hover:border-border",
							)}
							render={(renderProps) => (
								<m.button
									{...(renderProps as HTMLMotionProps<"button">)}
									transition={SPRING_SOFT}
									whileHover={reduce ? undefined : { y: -2 }}
									whileTap={reduce ? undefined : { y: 0, scale: 0.98 }}
								/>
							)}
						>
							{selected && (
								<m.span
									aria-hidden
									transition={SPRING_SNAPPY}
									layoutId="settings-scene-ring"
									className="pointer-events-none absolute inset-0 z-10 rounded-[14px] shadow-[inset_0_0_0_2px_var(--primary)]"
								/>
							)}
							<span aria-hidden className="relative block h-36 w-full overflow-hidden rounded-t-[13px] bg-sidebar">
								{card.scene && <SeasonalLayer enabled reducedMotion id={card.scene} className="absolute inset-x-0 -top-36 h-85" />}
								<SidebarRows />
							</span>
							<span className="flex items-center gap-2 px-3 py-2.5">
								<span className="min-w-0 flex-1">
									<span className="block text-[13px] leading-tight font-medium text-foreground">{t(`settings.appearance.scene.${card.value}`)}</span>
									<span className="mt-0.5 block text-[11.5px] leading-tight text-muted-foreground">{card.caption}</span>
								</span>
								<span
									aria-hidden
									className={cn(
										"grid size-4.5 shrink-0 place-items-center rounded-full",
										selected ? "bg-primary text-primary-foreground" : "shadow-[inset_0_0_0_1.5px_var(--border)]",
									)}
								>
									{selected && <CheckIcon weight="bold" className="size-2.5" />}
								</span>
							</span>
						</Radio.Root>
					);
				})}
			</RadioGroup>
		</div>
	);
}

/** Nav rows in miniature, so the picture reads as the sidebar and not as wallpaper. */
function SidebarRows(): ReactNode {
	return (
		<span className="absolute top-3.5 left-3 flex flex-col gap-2.5">
			{["w-9", "w-7", "w-10", "w-6"].map((width, i) => (
				<span key={width} className="flex items-center gap-1.5">
					<span className={cn("size-2 rounded-[3px]", i === 0 ? "bg-primary" : "bg-sidebar-foreground/25")} />
					<span className={cn("h-1 rounded-full", width, i === 0 ? "bg-sidebar-foreground/45" : "bg-sidebar-foreground/20")} />
				</span>
			))}
		</span>
	);
}
