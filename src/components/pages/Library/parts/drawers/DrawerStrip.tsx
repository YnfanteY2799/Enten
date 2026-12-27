import { DRAWER_KEYS, emptied, isDrawerSet, type DrawerKey, type ShelfFilter } from "../../utils/filter.ts";
import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { drawerWords } from "../../utils/drawerWords.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { countLeft } from "../../utils/counts.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useMemo, useRef, type ReactNode } from "react";
import { XIcon } from "@phosphor-icons/react";
import FindField from "../FindField.tsx";
import Tray from "./Tray.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

type DrawerStripProps = {
	mode: Mode;
	/** What is on the open tab, whatever is filtered. */
	items: ReadonlyArray<LibraryItem>;
	filter: ShelfFilter;
	onChange: (next: Partial<ShelfFilter>) => void;
	open: DrawerKey | null;
	onOpen: (drawer: DrawerKey | null) => void;
	/** At the top of the window, over the shelf: lower. */
	stuck: boolean;
};

/**
 * The filter as the drawers of a catalogue cabinet (D-80): *find*, then one for each thing to look by. A drawer that is set says to what, in
 * ink. Esc closes the open one.
 *
 * @example
 * ```tsx
 * <DrawerStrip mode="anime" items={items} filter={filter} onChange={change} open={open} onOpen={setOpen} stuck={false} />
 * ```
 */
export default function DrawerStrip({ mode, items, filter, onChange, open, onOpen, stuck }: DrawerStripProps): ReactNode {
	// Refs
	const rootRef = useRef<HTMLDivElement>(null);
	/** The drawer that was open before, for the side the next one comes from. */
	const lastRef = useRef<DrawerKey | null>(open);

	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());

	// Memoized Constants
	const left = useMemo(() => countLeft(items, filter), [items, filter]);

	// Constants
	const last = lastRef.current;
	const side = open && last ? Math.sign(DRAWER_KEYS.indexOf(open) - DRAWER_KEYS.indexOf(last)) : 0;

	// Functions
	function show(drawer: DrawerKey | null): void {
		lastRef.current = open;
		onOpen(drawer);
	}

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: Esc closes the drawer from any control in it.
		<div
			ref={rootRef}
			data-drawers
			onKeyDown={(event): void => {
				if (event.key !== "Escape" || open === null || event.defaultPrevented) return;
				event.preventDefault();
				rootRef.current?.querySelector<HTMLElement>(`[data-drawer="${open}"]`)?.focus();
				show(null);
			}}
		>
			<div className={cn("flex rounded-[6px] border border-border bg-card max-lg:flex-col", stuck ? "mt-2 h-11 max-lg:h-auto" : "mt-4 h-15.5 max-lg:h-auto")}>
				<FindField
					value={filter.query}
					onChange={(query): void => onChange({ query })}
					className="w-44 shrink-0 max-lg:h-11 max-lg:w-full max-lg:border-b max-lg:border-border"
				/>
				<div className={cn("grid min-w-0 flex-1 grid-cols-7", stuck ? "max-lg:h-11" : "max-lg:h-14")}>
					{DRAWER_KEYS.map((drawer) => {
						const words = isDrawerSet(filter, drawer) ? drawerWords(drawer, filter, mode, t) : [];
						const name = t(`library.drawer.${drawer}`);
						const set = words.length > 0;
						return (
							<div
								key={drawer}
								data-set={set}
								data-open={drawer === open}
								className="lib-cell relative min-w-0 border-l border-border hover:bg-foreground/5 data-[open=true]:bg-foreground/9 max-lg:first:border-l-0"
							>
								<button
									type="button"
									data-drawer={drawer}
									title={words.join(", ")}
									aria-expanded={drawer === open}
									aria-label={set ? `${name}: ${words.join(", ")}` : name}
									onClick={(): void => show(drawer === open ? null : drawer)}
									className={cn(FOCUS_RING, "relative flex size-full min-w-0 flex-col justify-center pr-2.5 pb-2 pl-3.5 text-left max-lg:pr-1 max-lg:pl-2")}
								>
									{!(set && stuck) && (
										<span
											className={cn(
												"truncate leading-tight",
												set ? "text-[12.5px] text-muted-foreground" : "font-heading text-[16px] font-semibold",
												stuck && "text-[15px]",
												!set && "max-lg:text-[13.5px]",
											)}
										>
											{name}
										</span>
									)}
									{set && (
										<span className={cn("truncate text-[13.5px] leading-snug font-bold text-primary", stuck && "pr-4")}>
											{words.length > 1 ? `${words[0]} +${words.length - 1}` : words[0]}
										</span>
									)}
									<span
										aria-hidden
										className={cn(
											"lib-pull absolute left-1/2 -ml-3.25 w-6.5 rounded-t-[2px] rounded-b-[7px]",
											stuck ? "bottom-0.75 h-1 max-lg:hidden" : "bottom-1.5 h-1.5",
											set && "max-lg:hidden",
										)}
									/>
								</button>
								{set && (
									<button
										type="button"
										aria-label={t("library.drawer.clear", { name })}
										onClick={(): void => onChange(emptied(drawer))}
										className={cn(
											FOCUS_RING,
											"absolute right-0.75 grid size-6.5 place-items-center rounded-[5px] text-muted-foreground hover:bg-foreground/12 hover:text-foreground",
											stuck ? "top-1.5" : "top-0.75",
										)}
									>
										<XIcon aria-hidden weight="bold" className="size-3.5" />
									</button>
								)}
							</div>
						);
					})}
				</div>
			</div>
			<AnimatePresence initial={false}>
				{open && (
					<m.div
						key="tray"
						animate={{ clipPath: "inset(0% 0% 0% 0%)" }}
						initial={reduce ? false : { clipPath: "inset(0% 0% 100% 0%)" }}
						transition={{ duration: 0.34, ease: MOTION_EASE_OUT }}
						className="max-h-[55vh] overflow-x-hidden overflow-y-auto"
					>
						<m.div
							key={open}
							data-tray={open}
							animate={{ opacity: 1, x: 0, y: 0 }}
							transition={{ duration: 0.32, ease: MOTION_EASE_OUT }}
							initial={reduce ? false : { opacity: 0, x: side * 44, y: side === 0 ? -12 : 0 }}
							className="grid min-h-43 grid-cols-12 content-start gap-x-10 gap-y-5 px-0.5 pt-5 pb-5.5 max-md:*:col-span-12"
						>
							<Tray drawer={open} mode={mode} items={items} filter={filter} left={left} onChange={onChange} />
						</m.div>
					</m.div>
				)}
			</AnimatePresence>
		</div>
	);
}
