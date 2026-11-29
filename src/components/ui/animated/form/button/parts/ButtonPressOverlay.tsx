import { ButtonRipples, type Ripple } from "@/components/ui/animated/form/button/parts/ButtonRipples.tsx";

import type { ReactNode, RefObject } from "react";

export type ButtonPressOverlayProps = {
	overlayRef: RefObject<HTMLElement | null>;
	onRippleComplete: (id: number) => void;
	holdAnnouncement: string;
	ripples: Array<Ripple>;
	rippleActive: boolean;
	holdEnabled: boolean;
	holdHintId: string;
};

/** Hold fill + a11y copy while holding; ink ripples while rippling. */
export function ButtonPressOverlay(props: ButtonPressOverlayProps): ReactNode {
	// Props
	const { holdEnabled, rippleActive, overlayRef, holdHintId, holdAnnouncement, ripples, onRippleComplete } = props;

	return (
		<>
			{holdEnabled ? (
				<>
					<span
						aria-hidden
						ref={overlayRef}
						style={{ transform: "scaleX(0)" }}
						className="pointer-events-none absolute inset-0 origin-left bg-current opacity-20"
					/>
					<span id={holdHintId} className="sr-only">
						Press and hold to confirm
					</span>
					<span aria-live="polite" className="sr-only">
						{holdAnnouncement}
					</span>
				</>
			) : null}
			{rippleActive ? <ButtonRipples ripples={ripples} onComplete={onRippleComplete} /> : null}
		</>
	);
}
