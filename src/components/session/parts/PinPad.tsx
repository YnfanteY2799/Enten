import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { isTypingTarget, cn } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useEffectEvent, useState } from "react";
import { EASE_OUT_STRONG } from "@/utils/consts/ease.ts";
import { BackspaceIcon } from "@phosphor-icons/react";

import type { ReactNode } from "react";

type PinPadProps = {
	label: string;
	hint?: string;
	/** Shown when `onDone` returns false. */
	wrongLabel: string;
	/** Return false for a wrong PIN: the dots shake and clear. May be async (lock IPC). */
	onDone: (pin: string) => boolean | Promise<boolean>;
	size?: "sm" | "md";
};

const KEYS: ReadonlyArray<string> = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];
const LENGTH = 4;
const SPRING = { type: "spring", duration: 0.32, bounce: 0 } as const;
const TAP = { type: "spring", duration: 0.22, bounce: 0 } as const;

/**
 * Four-dot PIN pad: number keys or the keyboard, a short shake on a wrong PIN.
 * Used by the lock screen and Setup's Lock step.
 *
 * Trap: the check runs 180ms after the fourth digit so the last dot is seen filling.
 *
 * @example
 * ```tsx
 * <PinPad label={t("session.lock.pinLabel")} wrongLabel={t("session.lock.wrong")} onDone={unlock} />
 * ```
 */
export default function PinPad({ label, hint, wrongLabel, onDone, size = "md" }: PinPadProps): ReactNode {
	// State
	const [pin, setPin] = useState<string>("");
	const [busy, setBusy] = useState<boolean>(false);
	const [wrong, setWrong] = useState<boolean>(false);
	const [flashKey, setFlashKey] = useState<string | null>(null);

	// Hooks
	const reduce = Boolean(useReducedMotion());
	const t = useT();

	// Memoized Functions
	const onKeyPress = useEffectEvent((key: string): void => press(key));

	// Constants
	const big = size === "md";
	const filled = pin.length;
	const complete = filled === LENGTH;

	// Functions
	function flash(key: string): void {
		if (reduce) return;
		setFlashKey(key);
		window.setTimeout((): void => setFlashKey((cur) => (cur === key ? null : cur)), 140);
	}

	function press(key: string): void {
		if (busy) return;
		setWrong(false);
		flash(key);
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
				if (!ok) {
					setWrong(true);
					// Hold the filled dots so the red shake reads before they clear.
					window.setTimeout((): void => {
						setPin("");
						setBusy(false);
					}, 480);
					return;
				}
				setPin("");
				setBusy(false);
			});
		}, 180);
	}

	// Effects
	useEffect(() => {
		function onKey(e: KeyboardEvent): void {
			if (isTypingTarget(e.target)) return;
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
				className="mt-4 flex items-center justify-center gap-3.5"
				transition={{ duration: 0.42, ease: EASE_OUT_STRONG }}
				animate={wrong ? { x: reduce ? 0 : [0, -11, 10, -7, 5, -2, 0] } : complete && !reduce ? { scale: [1, 1.04, 1] } : { x: 0, scale: 1 }}
				aria-label={t("session.lock.digits", { filled, total: LENGTH })}
			>
				{[0, 1, 2, 3].map((i) => {
					const on = filled > i;
					return (
						<span key={i} className={cn("relative grid place-items-center", big ? "size-[1.05rem]" : "size-3.5")}>
							<span
								aria-hidden
								className={cn(
									"absolute inset-0 rounded-full bg-foreground/4 ring-2",
									wrong ? "ring-red-500/50" : on ? "ring-primary/40" : "ring-foreground/22",
								)}
							/>
							<AnimatePresence>
								{on && (
									<m.span
										key={`dot-${String(i)}`}
										aria-hidden
										initial={reduce ? false : { scale: 0.35, opacity: 0 }}
										animate={{ scale: 1, opacity: 1 }}
										exit={reduce ? undefined : { scale: 0.45, opacity: 0, transition: { duration: 0.14, ease: EASE_OUT_STRONG } }}
										transition={SPRING}
										className={cn(
											"absolute inset-0.5 rounded-full",
											wrong
												? "bg-red-500 shadow-[0_0_14px_-2px_rgba(239,68,68,0.55)]"
												: "bg-primary shadow-[0_0_14px_-2px_color-mix(in_oklab,var(--primary)_60%,transparent)]",
										)}
									/>
								)}
							</AnimatePresence>
						</span>
					);
				})}
			</m.div>

			<div className="relative mt-2 min-h-4.5 w-full text-center text-[12px] tabular-nums">
				<AnimatePresence mode="wait" initial={false}>
					<m.div
						key={wrong ? "wrong" : (hint ?? "hint")}
						initial={reduce ? false : { opacity: 0, y: 4 }}
						animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: EASE_OUT_STRONG } }}
						exit={reduce ? undefined : { opacity: 0, y: -3, transition: { duration: 0.12, ease: EASE_OUT_STRONG } }}
						className={wrong ? "text-red-700 dark:text-red-300" : "text-muted-foreground"}
					>
						{wrong ? wrongLabel : hint}
					</m.div>
				</AnimatePresence>
			</div>

			<div className={cn("mt-4 grid grid-cols-3", big ? "gap-3" : "gap-2")}>
				{KEYS.map((key, i) =>
					key === "" ? (
						<span key={`gap-${String(i)}`} />
					) : (
						<m.button
							key={key}
							type="button"
							disabled={busy}
							whileHover={reduce || busy ? undefined : { scale: 1.04, y: -1 }}
							whileTap={reduce || busy ? undefined : { scale: 0.96, y: 1 }}
							transition={TAP}
							aria-label={key === "⌫" ? t("session.lock.delete") : key}
							onClick={(): void => press(key)}
							className={cn(
								"relative grid place-items-center overflow-hidden rounded-full font-sans font-semibold tracking-tight text-foreground tabular-nums disabled:opacity-55",
								"bg-[color-mix(in_oklab,var(--background)_55%,var(--foreground)_12%)]",
								"shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12),inset_0_-1px_0_0_rgba(0,0,0,0.35),0_6px_14px_-6px_rgba(0,0,0,0.55)]",
								"ring-1 ring-foreground/14",
								big ? "size-16 text-[22px]" : "size-12 text-[17px]",
								key === "⌫" && "text-muted-foreground",
							)}
						>
							{!reduce && (
								<m.span
									aria-hidden
									className={cn("pointer-events-none absolute inset-0 rounded-full", key === "⌫" ? "bg-foreground/16" : "bg-primary/28")}
									initial={false}
									animate={{
										opacity: flashKey === key ? 1 : 0,
										scale: flashKey === key ? 1 : 0.78,
									}}
									transition={{ duration: 0.18, ease: EASE_OUT_STRONG }}
								/>
							)}
							<span className="relative z-1 drop-shadow-[0_1px_0_rgba(0,0,0,0.35)]">
								{key === "⌫" ? <BackspaceIcon className="size-5" weight="bold" /> : key}
							</span>
						</m.button>
					),
				)}
			</div>
		</fieldset>
	);
}
