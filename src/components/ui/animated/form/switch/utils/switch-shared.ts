export const SIZES = {
	default: { track: "h-7 w-12", thumb: "top-1 left-1 h-5 w-5", travel: 20, icon: "size-3", iconInset: "px-1.5", loader: 12 },
	sm: { track: "h-5 w-9", thumb: "top-[3px] left-[3px] h-3.5 w-3.5", travel: 16, icon: "size-2.5", iconInset: "px-1", loader: 10 },
	lg: { track: "h-8 w-14", thumb: "top-1 left-1 h-6 w-6", travel: 24, icon: "size-3.5", iconInset: "px-1.5", loader: 14 },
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
