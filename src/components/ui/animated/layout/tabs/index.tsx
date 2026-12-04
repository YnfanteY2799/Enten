import { useEffectEvent, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import TabsContent, { type TabsContentProps } from "./parts/TabsContent.tsx";
import TabsTrigger, { type TabsTriggerProps } from "./parts/TabsTrigger.tsx";
import { isTabDisabled, TabsProvider } from "./parts/utils.ts";
import { selectSound } from "@/utils/sound/sounds/select.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useSound } from "@/utils/sound/index.tsx";
import { useReducedMotion } from "motion/react";
import TabsList from "./parts/TabsList.tsx";

import type { TabsActivation, TabsListProps, TabsOrientation, TabsSize, TabsVariant } from "./parts/utils.ts";

export type TabsProps = {
	onValueChange?: (value: string) => void;
	/** Called when a closable trigger’s close control (or Delete) fires. */
	onClose?: (value: string) => void;

	/** List axis — vertical uses Up/Down and a start/end indicator edge. @default `"horizontal"` */
	orientation?: TabsOrientation;

	variant?: TabsVariant;

	defaultValue?: string;

	/**
	 * `automatic` activates on arrow focus; `manual` needs Enter/Space (or click).
	 * @default `"automatic"`
	 */
	activation?: TabsActivation;

	/**
	 * Mount panels only while selected (unmount when inactive). Per-content `lazy` / `forceMount` override.
	 * @default `false`
	 */
	lazy?: boolean;

	children: ReactNode;

	className?: string;

	/** `false` snaps the indicator and panels with no spring. @default `true` */
	animate?: boolean;

	value?: string;

	/** Density — `sm` for toolbars / dense chrome. @default `"md"` */
	size?: TabsSize;

	/** Play a soft tick when the user picks another tab. Off by default; a `SoundProvider` can mute it app-wide. */
	sound?: boolean;
};

/**
 * Compound tabs with a measured spring indicator — use `Tabs.List`, `Tabs.Trigger`, and `Tabs.Content`.
 *
 * Pass `lazy` to mount panels only while selected; `closable` + `onClose` for dismissible triggers
 * (Delete closes the focused closable tab). Compose icons/badges as `Trigger` children — no extra props.
 *
 * @example
 * ```tsx
 * <Tabs lazy onClose={removeTab} value={tab} onValueChange={setTab}>
 *   <Tabs.List aria-label="Files">
 *     <Tabs.Trigger value="a" closable>
 *       <FileIcon /> a.tsx
 *     </Tabs.Trigger>
 *   </Tabs.List>
 *   <Tabs.Content value="a">…</Tabs.Content>
 * </Tabs>
 * ```
 */
function TabsRoot(props: TabsProps): ReactNode {
	// Props
	const {
		orientation = "horizontal",
		activation = "automatic",
		defaultValue = "",
		variant = "pill",
		animate = true,
		lazy = false,
		onValueChange,
		onClose,
		size = "md",
		className,
		children,
		value,
		sound = false,
	} = props;

	// Refs
	const listRef = useRef<HTMLDivElement | null>(null);
	const pendingCloseFocusRef = useRef<string | null>(null);
	// State
	const [direction, setDirection] = useState<1 | -1>(1);
	const [internal, setInternal] = useState<string>(defaultValue);
	const [rovingFocus, setFocusedValue] = useState<string>(value ?? defaultValue);
	const [indicatorClassName, setIndicatorClassName] = useState<string | undefined>(undefined);

	// Hooks
	const baseId = useId();
	const reduce = Boolean(useReducedMotion());
	const play = useSound(selectSound, { enabled: sound });

	// Constants
	const controlled = value !== undefined;
	const current = controlled ? value : internal;
	// Automatic activation keeps focus on the selected tab — derive, don't sync via effect.
	const focusedValue = activation === "automatic" ? current : rovingFocus;

	// Functions
	/** Resolve travel direction from tab DOM order, then commit — refuses aria-disabled targets. */
	function setValue(next: string): void {
		const list = listRef.current;

		if (list) {
			const tabs = Array.from(list.querySelectorAll<HTMLElement>("[data-tab-value]"));

			const target = tabs.find((tab) => tab.dataset.tabValue === next);
			if (target && isTabDisabled(target)) return;

			const from = tabs.findIndex((tab) => tab.dataset.tabValue === current);
			const to = tabs.findIndex((tab) => tab.dataset.tabValue === next);

			if (from !== -1 && to !== -1 && from !== to) setDirection(to > from ? 1 : -1);
		}

		if (next !== current) play();
		setFocusedValue(next);
		if (!controlled) setInternal(next);
		onValueChange?.(next);
	}

	/** Snapshot the following (else preceding) tab before `onClose` removes this one from the DOM. */
	function armCloseFocus(closedValue: string): void {
		const list = listRef.current;
		if (!list) {
			pendingCloseFocusRef.current = null;
			return;
		}

		const tabs = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]'));
		const index = tabs.findIndex((tab) => tab.dataset.tabValue === closedValue);
		if (index === -1) {
			pendingCloseFocusRef.current = null;
			return;
		}

		const neighbor = tabs[index + 1] ?? tabs[index - 1];
		pendingCloseFocusRef.current = neighbor?.dataset.tabValue ?? null;
	}

	/** Empty / missing / disabled selection → first enabled tab (controlled via onValueChange). */
	const reconcileSelection = useEffectEvent((): void => {
		const list = listRef.current;
		if (!list) return;

		const tabs = Array.from(list.querySelectorAll<HTMLElement>("[data-tab-value]"));
		if (tabs.length === 0) return;

		const selected = tabs.find((tab) => tab.dataset.tabValue === current);
		if (selected && !isTabDisabled(selected)) return;

		const firstEnabled = tabs.find((tab) => !isTabDisabled(tab));
		const fallback = firstEnabled?.dataset.tabValue;
		if (fallback === undefined || fallback === current) return;

		setFocusedValue(fallback);
		if (!controlled) setInternal(fallback);
		else onValueChange?.(fallback);
	});

	// Effects
	/** Watch the list DOM — `children` identity churn must not re-scan every parent render. */
	useLayoutEffect(() => {
		const list = listRef.current;
		if (!list) return;

		reconcileSelection();

		const mutation = new MutationObserver(reconcileSelection);
		mutation.observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-disabled"] });

		return () => mutation.disconnect();
	}, []);

	/** After close unmounts a tab, move focus to the armed neighbor (APG Delete). */
	useLayoutEffect(() => {
		const pending = pendingCloseFocusRef.current;
		if (pending === null) return;

		const list = listRef.current;
		if (!list) return;

		const tab = list.querySelector<HTMLElement>(`[role="tab"][data-tab-value="${CSS.escape(pending)}"]`);
		if (!tab) return;

		pendingCloseFocusRef.current = null;
		if (isTabDisabled(tab)) return;

		tab.focus();
		setFocusedValue(pending);
	});

	return (
		<TabsProvider
			value={{
				size,
				lazy,
				baseId,
				reduce,
				variant,
				listRef,
				animate,
				onClose,
				setValue,
				direction,
				activation,
				orientation,
				focusedValue,
				armCloseFocus,
				value: current,
				setFocusedValue,
				indicatorClassName,
				setIndicatorClassName,
			}}
		>
			<div className={cn(orientation === "vertical" ? "flex items-start gap-0" : null, className)}>{children}</div>
		</TabsProvider>
	);
}

const Tabs = Object.assign(TabsRoot, { List: TabsList, Trigger: TabsTrigger, Content: TabsContent });

export default Tabs;

// Re-Exports
export type { TabsActivation, TabsContentProps, TabsListProps, TabsOrientation, TabsSize, TabsTriggerProps, TabsVariant };
