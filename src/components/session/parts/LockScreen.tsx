import { DEFAULT_SAFE } from "@/components/ui/animated/backgrounds/asciiEnten/utils/presets.ts";
import AsciiSharks from "@/components/ui/animated/backgrounds/asciiEnten/index.tsx";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { EASE_OUT_STRONG } from "@/utils/consts/ease.ts";
import { lockClearBypass } from "@/api/Lock/index.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import useSoleLayer from "@/utils/hooks/useSoleLayer.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import LockAuthSheet from "./LockAuthSheet.tsx";
import LockMark from "./LockMark.tsx";
import { createPortal } from "react-dom";

type MarkMood = "idle" | "error" | "success";

/** Hold the lock overlay long enough for the Enten click (`lg` ≈ 0.9s) to read. */
const SUCCESS_HOLD_MS = 900;
const ERROR_HOLD_MS = 900;

const STAGGER = {
	hidden: {},
	show: {
		transition: { staggerChildren: 0.09, delayChildren: 0.06 },
	},
} as const;

const FADE_UP = {
	hidden: { opacity: 0, y: 14, filter: "blur(6px)" },
	show: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.38, ease: EASE_OUT_STRONG } },
} as const;

const FADE_UP_PLAIN = {
	hidden: { opacity: 0, y: 14 },
	show: { opacity: 1, y: 0, transition: { duration: 0.32, ease: EASE_OUT_STRONG } },
} as const;

/**
 * Full-window lock screen: night ASCII pond, soft mode wash, 鍵 watermark, brand mark, one glass sheet for PIN / Hello / Forgot.
 * No name or avatar (D-55).
 *
 * Portaled to `body` — the sidebar plate is transformed and would pin a `fixed` child.
 *
 * @example
 * ```tsx
 * <LockScreen />
 * ```
 */
export default function LockScreen(): ReactNode {
	// Refs
	const layerRef = useRef<HTMLDivElement>(null);
	const markRef = useRef<HTMLDivElement>(null);

	// State
	const [forgot, setForgot] = useState<boolean>(false);
	const [wrongTries, setWrongTries] = useState<number>(0);
	const [helloBusy, setHelloBusy] = useState<boolean>(false);
	const [mood, setMood] = useState<MarkMood>("idle");
	/** Keeps the overlay up after unlock so the logo click can finish before exit. */
	const [hold, setHold] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());
	const locked = useSessionStore((state) => state.locked);
	const waitS = useSessionStore((state) => state.lockWaitS);
	const passkey = useSessionStore((state) => state.passkey);
	const unlock = useSessionStore((state) => state.unlock);
	const unlockWithOs = useSessionStore((state) => state.unlockWithOs);
	const hydrateLock = useSessionStore((state) => state.hydrateLock);

	// Constants
	const enter = reduce ? FADE_UP_PLAIN : FADE_UP;
	const open = locked || hold;
	const errored = mood === "error";
	const hint = waitS > 0 ? t("session.lock.wait", { seconds: waitS }) : wrongTries >= 3 ? t("session.lock.hintForgot") : t("session.lock.hint");

	useSoleLayer(layerRef, open);

	// Functions
	function playLogoClick(): void {
		markRef.current?.querySelector<HTMLElement>(".enten-icon")?.click();
	}

	function flashError(): void {
		setMood("error");
		window.setTimeout((): void => {
			setMood((cur) => (cur === "error" ? "idle" : cur));
		}, ERROR_HOLD_MS);
	}

	async function celebrateUnlock(): Promise<void> {
		setMood("success");
		setForgot(false);
		setWrongTries(0);
		// Next paint so the mark is Enten again (not the error glyph) before the click fires.
		await new Promise<void>((resolve) => {
			window.requestAnimationFrame((): void => {
				playLogoClick();
				resolve();
			});
		});
		await new Promise<void>((resolve) => {
			window.setTimeout(resolve, reduce ? 120 : SUCCESS_HOLD_MS);
		});
		setHold(false);
		setMood("idle");
	}

	async function onUnlock(pin: string): Promise<boolean> {
		setHold(true);
		const ok = await unlock(pin);
		if (!ok) {
			setHold(false);
			flashError();
			setWrongTries((n) => n + 1);
			return false;
		}
		await celebrateUnlock();
		return true;
	}

	function onForgotDone(): void {
		setForgot(false);
		setWrongTries(0);
		setMood("idle");
		void hydrateLock();
	}

	function leaveForgot(): void {
		if (isTauriRuntime()) void lockClearBypass();
		setForgot(false);
	}

	async function onHello(): Promise<void> {
		setHelloBusy(true);
		setHold(true);
		try {
			const ok = await unlockWithOs();
			if (!ok) {
				setHold(false);
				flashError();
				return;
			}
			await celebrateUnlock();
		} finally {
			setHelloBusy(false);
		}
	}

	// Effects
	useEffect(() => {
		if (!locked && !hold) {
			setForgot(false);
			setWrongTries(0);
			setMood("idle");
		}
	}, [locked, hold]);

	return createPortal(
		<AnimatePresence>
			{open && (
				<m.div
					key="lock"
					ref={layerRef}
					tabIndex={-1}
					role="dialog"
					aria-modal="true"
					initial={{ opacity: 0 }}
					aria-label={t("session.lock.aria")}
					exit={{ opacity: 0, transition: { duration: 0.22, ease: EASE_OUT_STRONG } }}
					animate={{ opacity: 1, transition: { duration: 0.3, ease: EASE_OUT_STRONG } }}
					className="fixed inset-0 z-400 grid place-items-center overflow-hidden bg-[#07090e] text-foreground outline-none"
				>
					<div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden>
						<AsciiSharks
							grabbable={true}
							appColors={false}
							easterEgg={false}
							colorScheme="dark"
							interactive={false}
							safeArea={DEFAULT_SAFE}
							decorations="medium"
							background="#07090e"
							className="size-full"
							variant="progressive"
							introAnimation={!reduce}
							paused={reduce}
							backdrop="xl"
						/>
						{/* Mode wash on top of the pond vignette. */}
						<div className="absolute inset-0 bg-[color-mix(in_oklab,var(--primary)_6%,transparent)]" />
					</div>

					<span
						aria-hidden
						className="pointer-events-none absolute top-[12%] -left-6 z-0 font-heading text-[min(48vw,380px)] leading-none font-bold text-foreground/[0.035] select-none"
					>
						鍵
					</span>

					<m.div
						variants={reduce ? undefined : STAGGER}
						initial={reduce ? false : "hidden"}
						animate={reduce ? undefined : "show"}
						className="relative z-10 flex w-[min(100%,21.5rem)] max-w-[92vw] flex-col items-center px-2 text-center"
					>
						<LockMark markRef={markRef} reduce={reduce} errored={errored} enter={enter} />
						<LockAuthSheet
							reduce={reduce}
							forgot={forgot}
							passkey={passkey}
							helloBusy={helloBusy}
							hint={hint}
							enter={enter}
							onUnlock={onUnlock}
							onHello={(): void => void onHello()}
							onForgot={(): void => setForgot(true)}
							onForgotBack={leaveForgot}
							onForgotDone={onForgotDone}
						/>
					</m.div>
				</m.div>
			)}
		</AnimatePresence>,
		document.body,
	);
}
