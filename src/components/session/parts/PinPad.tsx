import { EASE_OUT } from "@/components/ui/sidebar/utils/motion.ts";
import { useEffect, useEffectEvent, useState } from "react";
import { BackspaceIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { m } from "motion/react";

import type { ReactNode } from "react";

type PinPadProps = {
	label: string;
	hint?: string;
	/** Shown when `onDone` returns false. */
	wrongLabel?: string;
	/** Return false for a wrong PIN: the dots shake and clear. May be async (lock IPC). */
	onDone: (pin: string) => boolean | Promise<boolean>;
	size?: "sm" | "md";
};

const KEYS: ReadonlyArray<string> = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];
const LENGTH = 4;

/**
 * Four-dot PIN pad: number keys or the keyboard, a short shake on a wrong PIN.
 * Used by the lock screen and Setup's Lock step.
 *
 * Trap: the check runs 160ms after the fourth digit so the last dot is seen filling.
 *
 * @example
 * ```tsx
 * <PinPad label="Enter your PIN" onDone={unlock} />
 * ```
 */
export default function PinPad({ label, hint, wrongLabel = "That's not it. Try again.", onDone, size = "md" }: PinPadProps): ReactNode {
	// State
	const [pin, setPin] = useState<string>("");
	const [busy, setBusy] = useState<boolean>(false);
	const [wrong, setWrong] = useState<boolean>(false);

	// Memoized Functions
	const onKeyPress = useEffectEvent((key: string): void => press(key));

	// Constants
	const big = size === "md";

	// Functions
	function press(key: string): void {
		if (busy) return;
		setWrong(false);
		if (key === "⌫") {
			setPin((prev) => prev.slice(0, -1));
			return;
		}
		const next = (pin + key).slice(0, LENGTH);
		setPin(next);
		if (next.length < LENGTH) return;
		setBusy(true);
		window.setTimeout((): void => {
			void Promise.resolve(onDone(next)).then((ok) => {
				if (!ok) setWrong(true);
				setPin("");
				setBusy(false);
			});
		}, 160);
	}

	// Effects
	useEffect(() => {
		function onKey(e: KeyboardEvent): void {
			if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
			if (/^[0-9]$/.test(e.key)) {
				e.preventDefault();
				onKeyPress(e.key);
			} else if (e.key === "Backspace") {
				e.preventDefault();
				onKeyPress("⌫");
			}
		}
		window.addEventListener("keydown", onKey);
		return (): void => window.removeEventListener("keydown", onKey);
	}, []);

	return (
		<fieldset aria-label={label} className="m-0 flex min-w-0 flex-col items-center border-0 p-0">
			<div className="text-[13px] font-medium tracking-wide text-muted-foreground">{label}</div>
			<m.div
				aria-live="polite"
				className="mt-4 flex gap-3.5"
				transition={{ duration: 0.45, ease: EASE_OUT }}
				animate={wrong ? { x: [0, -12, 11, -8, 6, -3, 0] } : { x: 0 }}
				aria-label={`${String(pin.length)} of ${String(LENGTH)} digits`}
			>
				{[0, 1, 2, 3].map((i) => (
					<m.span
						key={i}
						animate={{ scale: pin.length > i ? 1.18 : 1 }}
						transition={{ type: "spring", duration: 0.28, bounce: 0 }}
						className={cn(
							"size-3.5 rounded-full",
							wrong ? "bg-red-500" : pin.length > i ? "bg-primary shadow-[0_0_12px_-2px_color-mix(in_oklab,var(--primary)_55%,transparent)]" : "bg-foreground/14 ring-1 ring-foreground/8",
						)}
					/>
				))}
			</m.div>
			<div className={cn("mt-2 min-h-4.5 text-[12px] tabular-nums", wrong ? "text-red-700 dark:text-red-300" : "text-muted-foreground")}>{wrong ? wrongLabel : hint}</div>
			<div className={cn("mt-4 grid grid-cols-3", big ? "gap-2.5" : "gap-2")}>
				{KEYS.map((key, i) =>
					key === "" ? (
						<span key={`gap-${String(i)}`} />
					) : (
						<m.button
							key={key}
							type="button"
							whileTap={{ scale: 0.96 }}
							aria-label={key === "⌫" ? "Delete" : key}
							onClick={(): void => press(key)}
							className={cn(
								"grid place-items-center rounded-full font-heading font-medium tabular-nums",
								big ? "size-[3.85rem] text-[21px]" : "size-12 text-[18px]",
								key === "⌫"
									? "text-muted-foreground hover:bg-foreground/8"
									: "bg-foreground/[0.055] ring-1 ring-foreground/[0.06] hover:bg-foreground/[0.1]",
							)}
						>
							{key === "⌫" ? <BackspaceIcon className="size-5" /> : key}
						</m.button>
					),
				)}
			</div>
		</fieldset>
	);
}
