/**
 * Track / thumb use rem; travel is rem too. Thumb is inset-y + aspect-square
 * (not top+height) so fractional root font-size can't leave uneven vertical gaps.
 */
export const SIZES = {
	default: { track: "h-7 w-12", thumb: "inset-y-1 left-1 aspect-square", travel: "1.25rem", icon: "size-3", iconInset: "px-1.5", loader: 12 },
	sm: { track: "h-5 w-9", thumb: "inset-y-[0.1875rem] left-[0.1875rem] aspect-square", travel: "1rem", icon: "size-2.5", iconInset: "px-1", loader: 10 },
	lg: { track: "h-8 w-14", thumb: "inset-y-1 left-1 aspect-square", travel: "1.5rem", icon: "size-3.5", iconInset: "px-1.5", loader: 14 },
} as const;

export type SwitchSize = keyof typeof SIZES;

export const SWITCH_TONES = ["default", "destructive"] as const;

export type SwitchTone = (typeof SWITCH_TONES)[number];

export function toneCheckedTrackClass(tone: SwitchTone): string {
	return tone === "destructive" ? "bg-destructive" : "bg-primary";
}

export function toneCheckedIconClass(tone: SwitchTone): string {
	return tone === "destructive" ? "text-destructive-foreground" : "text-primary-foreground";
}
