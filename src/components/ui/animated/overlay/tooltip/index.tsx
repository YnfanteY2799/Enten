/**
 * Tooltip — public library entry for the shared morphing tip.
 *
 * ## Prefer this module
 * Import from `@/components/ui/animated/overlay/tooltip/index.tsx`.
 *
 * Content composition (`Tooltip` / `TooltipContent` / `openDelay`) lives in
 * `TooltipCompat.tsx`. The toolbar recipe lives in `EditorToolbarTooltip.tsx`.
 *
 * ## Composition contracts
 * 1. **One provider per tree** — wrap a page/section in `Tooltip.Provider`.
 *    Nesting a second provider creates a second tip host (usually wrong).
 * 2. **`render` for custom triggers** — Base UI style: `render={<Button />}` (or Dialog/Menu trigger nesting).
 *    Disabled / `aria-disabled` controls are auto-wrapped so hover/focus still work.
 * 3. **Tips stay light** — default tips are non-interactive (`role="tooltip"`). Put actions in the
 *    trigger, or set `interactive` for a small confirm/link tip (`role="dialog"`). Heavy UI → popover.
 * 4. **Overlay stacking** — inside drawers/dialogs, pass `portalContainer` (scoped layer) and/or raise
 *    `zIndex` so the tip paints above the host chrome.
 * 5. **Controlled ids** — when using `open` / `onOpenChange` / `show(id)`, give triggers stable `id`s.
 *
 * @example
 * ```tsx
 * <Tooltip.Provider delay={200} zIndex={60}>
 *   <Tooltip.Trigger label="Save" shortcut="⌘S" render={<Button type="button">Save</Button>} />
 * </Tooltip.Provider>
 * ```
 */
import TooltipProvider from "@/components/ui/animated/overlay/tooltip/parts/TooltipProvider.tsx";
import TooltipTrigger from "@/components/ui/animated/overlay/tooltip/parts/TooltipTrigger.tsx";
import TooltipRoot from "@/components/ui/animated/overlay/tooltip/parts/TooltipRoot.tsx";

const Tooltip = Object.assign(TooltipRoot, { Provider: TooltipProvider, Trigger: TooltipTrigger, Root: TooltipRoot });

export default Tooltip;

export { useTooltip, useOptionalTooltip } from "@/components/ui/animated/overlay/tooltip/parts/utils.ts";

export type {
	TooltipSide,
	TooltipTone,
	TooltipAlign,
	TooltipResolvedAlign,
	TooltipTriggerProps,
	TooltipFollowCursor,
	TooltipMotionPreset,
	TooltipProviderProps,
} from "@/components/ui/animated/overlay/tooltip/parts/utils.ts";
