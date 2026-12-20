import { useEffect, useRef, useState, type ReactNode } from "react";
import PinPad from "./PinPad.tsx";

type PinStepCopy = { label: string; hint: string };
type PinStep = "enter" | "confirm";

type NewPinPadProps = {
	size?: "sm" | "md";
	enter: PinStepCopy;
	confirm: PinStepCopy;
	/** Shown when the two PINs differ, or when `onMatch` returns false. */
	wrongLabel: string;
	/** The two PINs differed. Runs as the pad goes back to the first one. */
	onMismatch?: () => void;
	/** Both PINs agree. Return false if it could not be saved: the pad stays on the confirm step. */
	onMatch: (pin: string) => boolean | Promise<boolean>;
};

/** Long enough to read the mismatch line before the pad starts over. */
const RESTART_DELAY_MS = 700;

/**
 * Choose a new PIN: type it, then type it again. Two different PINs start over.
 *
 * Trap: an unconfirmed PIN never leaves this component. Unmount it to cancel; that also drops a pending restart.
 *
 * @example
 * ```tsx
 * <NewPinPad enter={{ label: "New PIN", hint: "Four digits" }} confirm={{ label: "Again", hint: "Same PIN" }} wrongLabel="They differ." onMatch={save} />
 * ```
 */
export default function NewPinPad({ size, enter, confirm, wrongLabel, onMatch, onMismatch }: NewPinPadProps): ReactNode {
	// Refs
	const pendingRef = useRef<string>("");
	const restartTimerRef = useRef<number | undefined>(undefined);

	// State
	const [step, setStep] = useState<PinStep>("enter");

	// Constants
	const copy = step === "enter" ? enter : confirm;

	// Functions
	function onEnter(pin: string): boolean {
		pendingRef.current = pin;
		setStep("confirm");
		return true;
	}

	function onConfirm(pin: string): boolean | Promise<boolean> {
		if (pin === pendingRef.current) return onMatch(pin);
		restartTimerRef.current = window.setTimeout((): void => {
			pendingRef.current = "";
			setStep("enter");
			onMismatch?.();
		}, RESTART_DELAY_MS);
		return false;
	}

	// Effects
	useEffect(() => (): void => window.clearTimeout(restartTimerRef.current), []);

	return <PinPad key={step} size={size} label={copy.label} hint={copy.hint} wrongLabel={wrongLabel} onDone={step === "enter" ? onEnter : onConfirm} />;
}
