import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { m, useReducedMotion } from "motion/react";
import { sectionTitle } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import HomeSection from "./HomeSection.tsx";
import useSize from "../utils/useSize.ts";

import type { HomeBlock, HomeBlockItem } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";

/** `place`: the whole Home, small, with the section lit where it stands. `close`: the section alone, large enough to read. */
type View = "place" | "close";

type LivePreviewProps = {
	mode: Mode;
	blocks: ReadonlyArray<HomeBlock>;
	selected: HomeBlock;
	onSelect: (id: string) => void;
	/** What each section turned out to show (a source, a genre), by id. */
	abouts: Readonly<Record<string, string | undefined>>;
	/** Example items, by section, for the ones that have nothing of their own. */
	examples: Readonly<Record<string, ReadonlyArray<HomeBlockItem>>>;
	/** How wide Home's sections are in this window. The preview lays them out at that width and scales the result. */
	pageWidth: number;
};

/** Around the sections, in Home's own pixels. */
const MARGIN = 44;
/** Under this a close look is too small to read, so the section gets less room instead. */
const CLOSE_SCALE = 0.74;

const FADE = "[mask-image:linear-gradient(to_bottom,transparent,black_22px,black_calc(100%-22px),transparent)]";

/** A label that keeps its size while everything around it is scaled down. */
function Tag({ scale, hero, dim, children }: { scale: number; hero: boolean; dim: boolean; children: ReactNode }): ReactNode {
	return (
		<span
			style={{ transform: `scale(${1 / scale})` }}
			className={cn(
				"pointer-events-none absolute z-10 rounded-full border border-border bg-card px-2.5 py-1 text-[11.5px] leading-none font-semibold whitespace-nowrap text-foreground transition-opacity duration-300",
				dim && "opacity-45 group-hover/section:opacity-90",
				hero ? "top-5 left-6 origin-top-left" : "top-0 right-0 origin-top-right",
			)}
		>
			{children}
		</span>
	);
}

/**
 * The live preview of the section builder: a small window on the Home you are making. It is Home itself, laid out as wide as the real one
 * and scaled down, so a grid has the columns it will have. The section you are setting up is lit where it stands, the window follows it,
 * and pressing another one picks that one. *Close up* shows it alone.
 *
 * The window moves by itself only when you pick, move or change something: once you scroll it, it stays where you left it.
 *
 * @example
 * ```tsx
 * <LivePreview mode="anime" blocks={board.blocks} selected={block} onSelect={select} abouts={{}} examples={{}} pageWidth={1112} />
 * ```
 */
export default function LivePreview({ mode, blocks, selected, onSelect, abouts, examples, pageWidth }: LivePreviewProps): ReactNode {
	// Refs
	const frameRef = useRef<HTMLDivElement>(null);
	/** The user scrolled the window: leave it there. */
	const heldRef = useRef<boolean>(false);
	const shownRef = useRef<boolean>(false);

	// State
	const [view, setView] = useState<View>("place");
	const [filled, setFilled] = useState<boolean>(true);

	// Hooks
	const t = useT();
	const reduced = Boolean(useReducedMotion());
	const [roomRef, room] = useSize<HTMLDivElement>();
	const [stageRef, stage] = useSize<HTMLDivElement>();

	// Constants
	const place = view === "place";
	const fit = Math.min(1, room.width / (pageWidth + MARGIN * 2));
	const scale = place ? fit : Math.max(fit, CLOSE_SCALE);
	const ready = room.width > 0 && pageWidth > 0;
	// A hidden section is not on Home. It is here only while you set it up.
	const shown = place ? blocks.filter((block) => block.config.hidden !== true || block.id === selected.id) : [selected];
	const lacking = shown.some((block) => examples[block.id] !== undefined);
	/** Changes when the window has a reason to move. */
	const reason = [view, selected.id, ...shown.map((block) => block.id)].join(" ");

	// Effects
	useEffect(() => {
		void reason;
		heldRef.current = false;
	}, [reason]);

	useEffect(() => {
		void reason;
		const frame = frameRef.current;
		const target = frame?.querySelector<HTMLElement>(`[data-section="${CSS.escape(selected.id)}"]`);
		if (!frame || !target || !ready || stage.height === 0 || heldRef.current) return;
		const height = target.offsetHeight * scale;
		// In the middle, or from its top when it is taller than the window.
		const above = Math.max(28, (frame.clientHeight - height) / 2);
		frame.scrollTo({ top: target.offsetTop * scale - above, behavior: shownRef.current && !reduced ? "smooth" : "auto" });
		shownRef.current = true;
	}, [reason, selected.id, scale, stage.height, ready, reduced]);

	// Functions
	function hold(): void {
		heldRef.current = true;
	}

	return (
		<section aria-label={t("home.builder.preview")} className="min-w-0">
			<div className="mb-2.5 flex min-h-8 flex-wrap items-center gap-x-4 gap-y-2">
				<h2 className="mr-auto text-[12px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">{t("home.builder.preview")}</h2>
				{lacking && (
					<div className="flex items-center gap-2.5 text-[13px] font-medium text-muted-foreground">
						<span aria-hidden>{t("home.preview.examples")}</span>
						<Switch size="sm" checked={filled} onCheckedChange={setFilled} ariaLabel={t("home.preview.examples")} />
					</div>
				)}
				<Segmented
					size="xs"
					value={view}
					onValueChange={setView}
					aria-label={t("home.preview.view")}
					options={[
						{ value: "place", label: t("home.preview.place") },
						{ value: "close", label: t("home.preview.close") },
					]}
				/>
			</div>
			<div className="overflow-hidden rounded-[26px] border border-border bg-background/75 shadow-[inset_0_1px_14px_rgb(0_0_0/0.12)]">
				<div
					ref={frameRef}
					onWheel={hold}
					onTouchMove={hold}
					className={cn(
						"scrollbar-none overflow-x-hidden overflow-y-auto select-none",
						FADE,
						place ? "h-(--window)" : "max-h-(--window)",
						"[--window:clamp(22rem,calc(100dvh-29rem),46rem)]",
					)}
				>
					<div ref={roomRef} style={{ height: ready ? stage.height * scale : undefined }} className="relative overflow-hidden">
						{ready && (
							<div
								ref={stageRef}
								style={{ width: room.width / scale, padding: MARGIN, transform: `scale(${scale})` }}
								className="absolute top-0 left-0 flex origin-top-left flex-col gap-11"
							>
								{place && (
									<div aria-hidden inert className="-mb-10 opacity-45">
										<PageHeader title={t("home.title")} mark="家" eyebrow={t(`home.eyebrow.${mode}`)} />
									</div>
								)}
								{shown.map((block) => {
									const lit = block.id === selected.id;
									const hidden = block.config.hidden === true;
									const hero = block.type === "hero";
									const example = filled ? examples[block.id] : undefined;
									const name = sectionTitle(block, abouts[block.id], t);
									return (
										<div key={block.id} data-section={block.id} className="group/section relative">
											<div className={cn("transition-opacity duration-300", !lit ? "opacity-40 group-hover/section:opacity-80" : hidden && "opacity-55")}>
												{/* Another layout fades in, so the change is seen and not only its result. */}
												<m.div
													key={block.config.layout}
													inert
													initial={{ opacity: 0 }}
													animate={{ opacity: 1 }}
													transition={{ duration: 0.35, ease: "easeOut" }}
												>
													<HomeSection quiet block={block} example={example} />
												</m.div>
											</div>
											{hidden ? (
												<Tag scale={scale} hero={hero} dim={false}>
													{t("home.builder.hidden")}
												</Tag>
											) : (
												example !== undefined && (
													<Tag scale={scale} hero={hero} dim={!lit}>
														{t("home.ready.example")}
													</Tag>
												)
											)}
											{place && (
												<button
													type="button"
													aria-current={lit}
													title={lit ? undefined : t("home.edit.settings", { name })}
													aria-label={t("home.edit.settings", { name })}
													onClick={(): void => onSelect(block.id)}
													style={{ outlineWidth: 2 / scale }}
													className={cn(
														"absolute -inset-5 cursor-pointer rounded-[36px] outline-transparent transition-[outline-color] duration-300",
														hidden ? "outline-dashed" : "outline-solid",
														lit ? "cursor-default outline-primary/75" : "hover:outline-foreground/25 focus-visible:outline-ring",
													)}
												/>
											)}
										</div>
									);
								})}
							</div>
						)}
					</div>
				</div>
			</div>
			{lacking && filled && <p className="mt-2 text-[12.5px] text-pretty text-muted-foreground">{t("home.builder.example")}</p>}
		</section>
	);
}
