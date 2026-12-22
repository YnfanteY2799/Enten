import { SPRING_LAYOUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { RadioGroup } from "@base-ui/react/radio-group";
import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { SPRING_PRESS } from "@/utils/consts/ease.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { Radio } from "@base-ui/react/radio";
import { m, useReducedMotion } from "motion/react";

import type { HTMLMotionProps, Transition } from "motion/react";
import type { KeyboardEvent, ReactNode } from "react";

export type SegmentedOption<T extends string = string> = {
	value: T;
	label: ReactNode;
	disabled?: boolean;
};

export type SegmentedSize = "xs" | "sm" | "md";

export type SegmentedProps<T extends string = string> = {
	options: Array<SegmentedOption<T>>;
	value?: T;
	defaultValue?: T;
	onValueChange?: (value: T) => void;
	/** Accessible name when no visible label is tied to the group. */
	"aria-label"?: string;
	"aria-labelledby"?: string;
	disabled?: boolean;
	name?: string;
	className?: string;
	/** `xs` is as tall as a filter chip (32 px in all); `sm` matches the compact RC-13 chrome (32 px pills). @default `"sm"` */
	size?: SegmentedSize;
};

type ThumbBox = { x: number; y: number; width: number; height: number };

const SIZE_CLASS: Record<SegmentedSize, { group: string; item: string }> = {
	xs: { group: "p-[2px]", item: "h-[26px] px-3 text-[13px] leading-none" },
	sm: { group: "p-[3px]", item: "h-8 px-3.5 text-[13px] leading-none" },
	md: { group: "p-1", item: "h-10 px-[14px] text-[13px] leading-none tracking-[-0.01em]" },
};

/** Thumb glide. No `layout`: it fights translate and leaves a wrong-sized pill. */
const SEGMENT_THUMB_TRANSITION = { clipPath: SPRING_LAYOUT } as const satisfies Transition;

const SEGMENT_TAP = { scale: 0.97 } as const;

function readThumbBox(host: HTMLElement, value: string): ThumbBox | null {
	const item = host.querySelector<HTMLElement>(`:scope > [data-segmented-value="${CSS.escape(value)}"]`);
	if (!item) return null;
	return { x: item.offsetLeft, y: item.offsetTop, width: item.offsetWidth, height: item.offsetHeight };
}

/** Cut the pill out of a layer that fills the group, so moving or resizing it repaints without a new layout. */
function thumbClip({ x, y, width, height }: ThumbBox): string {
	return `inset(${String(y)}px calc(100% - ${String(x + width)}px) calc(100% - ${String(y + height)}px) ${String(x)}px round 9999px)`;
}

function SegmentedThumb({ box, animate }: { box: ThumbBox; animate: boolean }): ReactNode {
	// Constants
	const clipPath = thumbClip(box);
	const className = "pointer-events-none absolute inset-0 z-0 bg-foreground";

	return animate ? (
		<m.span aria-hidden initial={false} animate={{ clipPath }} transition={SEGMENT_THUMB_TRANSITION} className={className} />
	) : (
		<span aria-hidden className={className} style={{ clipPath }} />
	);
}

/**
 * A compact radio group with a sliding thumb: one choice among a short list, like "All at once / In order".
 *
 * Trap: arrow keys snap the thumb with no spring. This is a frequent keyboard action, so animating it would lag behind the hand.
 * The thumb is measured from the selected option, not shared layout, so two groups on one screen never steal each other's pill.
 *
 * @example
 * ```tsx
 * <Segmented
 *   aria-label="Search asks"
 *   value={searchAsks}
 *   onValueChange={setSearchAsks}
 *   options={[
 *     { value: "all", label: "All at once" },
 *     { value: "ordered", label: "In order" },
 *   ]}
 * />
 * ```
 */
export default function Segmented<T extends string>(props: SegmentedProps<T>): ReactNode {
	// Props
	const {
		options,
		value,
		defaultValue,
		onValueChange,
		"aria-label": ariaLabel,
		"aria-labelledby": ariaLabelledBy,
		disabled = false,
		name,
		className,
		size = "sm",
	} = props;

	// Refs
	const hostRef = useRef<HTMLDivElement | null>(null);
	const inputRef = useRef<"pointer" | "keyboard">("pointer");

	// State
	const [box, setBox] = useState<ThumbBox | null>(null);
	const [animateThumb, setAnimateThumb] = useState<boolean>(false);

	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Constants
	const selected = value ?? defaultValue ?? options[0]?.value;
	const metrics = SIZE_CLASS[size];
	const motionOn = animateThumb && !reduce;

	// Functions
	function measure(): void {
		const host = hostRef.current;
		if (!host || selected === undefined) return;
		const next = readThumbBox(host, selected);
		if (!next) return;
		setBox((prev) => (prev && prev.x === next.x && prev.y === next.y && prev.width === next.width && prev.height === next.height ? prev : next));
	}

	function markPointer(): void {
		inputRef.current = "pointer";
	}

	function markKeyboard(event: KeyboardEvent<HTMLDivElement>): void {
		if (
			event.key === "ArrowLeft" ||
			event.key === "ArrowRight" ||
			event.key === "ArrowUp" ||
			event.key === "ArrowDown" ||
			event.key === "Home" ||
			event.key === "End"
		) {
			inputRef.current = "keyboard";
		}
	}

	function handleValueChange(next: T): void {
		setAnimateThumb(!reduce && inputRef.current === "pointer");
		onValueChange?.(next);
	}

	// Dependant Hooks
	const measureEvent = useEffectEvent(measure);

	// Effects
	useLayoutEffect(() => {
		if (selected === undefined) return;
		measureEvent();
	}, [selected]);

	useLayoutEffect(() => {
		const host = hostRef.current;
		if (!host) return;

		const resize = new ResizeObserver(() => {
			measureEvent();
		});

		function observeItems(): void {
			const root = hostRef.current;
			if (!root) return;
			resize.disconnect();
			resize.observe(root);
			for (const item of root.querySelectorAll("[data-segmented-value]")) resize.observe(item);
		}

		observeItems();
		const mutation = new MutationObserver(observeItems);
		mutation.observe(host, { childList: true });
		return () => {
			resize.disconnect();
			mutation.disconnect();
		};
	}, []);

	return (
		<RadioGroup
			name={name}
			value={value}
			ref={hostRef}
			disabled={disabled}
			aria-label={ariaLabel}
			onKeyDown={markKeyboard}
			defaultValue={defaultValue}
			onPointerDown={markPointer}
			aria-labelledby={ariaLabelledBy}
			onValueChange={(next) => {
				if (typeof next === "string") handleValueChange(next as T);
			}}
			className={cn("relative inline-flex rounded-full border border-border bg-background/50", metrics.group, className)}
		>
			{box ? <SegmentedThumb box={box} animate={motionOn} /> : null}
			{options.map((option) => {
				const active = option.value === selected;
				const itemDisabled = disabled || Boolean(option.disabled);
				return (
					<Radio.Root
						nativeButton
						key={option.value}
						value={option.value}
						disabled={option.disabled}
						data-segmented-value={option.value}
						className={cn(
							"relative z-10 inline-flex cursor-pointer items-center justify-center rounded-full font-medium whitespace-nowrap outline-none",
							"transition-colors duration-200 ease-out",
							"focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
							"data-disabled:cursor-not-allowed data-disabled:opacity-40",
							active ? "text-background" : "text-foreground/55 hover:text-foreground",
							metrics.item,
						)}
						render={(renderProps) => (
							<m.button {...(renderProps as HTMLMotionProps<"button">)} whileTap={itemDisabled || reduce ? undefined : SEGMENT_TAP} transition={SPRING_PRESS} />
						)}
					>
						{option.label}
					</Radio.Root>
				);
			})}
		</RadioGroup>
	);
}
