import { PLACEHOLDER_PIN, useSessionStore } from "@/stores/sessionStore.ts";
import { AnimatePresence, m } from "motion/react";
import ProfileAvatar from "./ProfileAvatar.tsx";
import { EASE_OUT } from "@/components/ui/sidebar/utils/motion.ts";
import { createPortal } from "react-dom";
import PinPad from "./PinPad.tsx";

import type { ReactNode } from "react";

/**
 * Full-window lock screen shown after "Lock now" (RC-12's `bG`): avatar, "Enten is
 * locked", welcome line and the PIN pad. It fades and softly blurs out on unlock.
 *
 * Portaled to `body`: the sidebar plate is transformed, which would pin a `fixed` child to it.
 * ponytail: RC-12 also has a passkey button and a "forgot PIN" card and some line art;
 * all of that waits for the Security settings screen. The placeholder PIN is 1234.
 *
 * @example
 * ```tsx
 * <LockScreen />
 * ```
 */
export default function LockScreen(): ReactNode {
	// Hooks
	const locked = useSessionStore((state) => state.locked);
	const unlock = useSessionStore((state) => state.unlock);
	const profile = useSessionStore((state) => state.profiles.find((entry) => entry.id === state.activeProfileId) ?? state.profiles[0]);

	return createPortal(
		<AnimatePresence>
			{locked && profile && (
				<m.div
					key="lock"
					role="dialog"
					aria-modal="true"
					initial={{ opacity: 0 }}
					aria-label="Enten is locked"
					exit={{ opacity: 0, transition: { duration: 0.2, ease: EASE_OUT } }}
					animate={{ opacity: 1, transition: { duration: 0.25, ease: EASE_OUT } }}
					className="fixed inset-0 z-90 grid place-items-center overflow-hidden bg-[color-mix(in_oklab,var(--primary)_7%,var(--background))] text-foreground"
				>
					<span
						aria-hidden
						className="pointer-events-none absolute -right-10 -bottom-24 font-heading text-[420px] leading-none font-bold text-foreground/5 select-none"
					>
						鍵
					</span>
					<m.div
						initial={{ y: 14, opacity: 0 }}
						animate={{ y: 0, opacity: 1, transition: { duration: 0.3, ease: EASE_OUT } }}
						className="relative flex w-85 max-w-[92vw] flex-col items-center text-center"
					>
						<ProfileAvatar profile={profile} size={76} ring />
						<div className="mt-4 text-[11.5px] font-semibold tracking-[0.25em] text-muted-foreground uppercase">Enten is locked</div>
						<h2 className="mt-1 font-heading text-[28px] font-bold">Welcome back, {profile.name}</h2>
						<p className="mt-1 max-w-[30ch] text-[12.5px] text-muted-foreground">Your library stays hidden until you unlock.</p>
						<div className="mt-7">
							<PinPad label="Enter your PIN" hint={`Placeholder PIN: ${PLACEHOLDER_PIN}`} onDone={unlock} />
						</div>
					</m.div>
				</m.div>
			)}
		</AnimatePresence>,
		document.body,
	);
}
