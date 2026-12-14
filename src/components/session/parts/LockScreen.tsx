import { DEFAULT_SAFE } from "@/components/ui/animated/backgrounds/asciiEnten/utils/presets.ts";
import AsciiSharks from "@/components/ui/animated/backgrounds/asciiEnten/index.tsx";
import EntenIcon from "@/components/ui/animated/Icons/Brand/EntenIcon.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import ForgotPinPanel from "./ForgotPinPanel.tsx";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { EASE_OUT } from "@/components/ui/sidebar/utils/motion.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import PinPad from "./PinPad.tsx";

const STAGGER = {
	hidden: {},
	show: {
		transition: { staggerChildren: 0.07, delayChildren: 0.08 },
	},
} as const;

const FADE_UP = {
	hidden: { opacity: 0, y: 12 },
	show: { opacity: 1, y: 0, transition: { duration: 0.32, ease: EASE_OUT } },
} as const;

/**
 * Full-window lock screen: night ASCII pond, mode wash, 鍵 watermark, mark in a ring, PIN pad.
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
	// State
	const [forgot, setForgot] = useState<boolean>(false);
	const [wrongTries, setWrongTries] = useState<number>(0);
	const [helloBusy, setHelloBusy] = useState<boolean>(false);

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
	const hint =
		waitS > 0 ? t("session.lock.wait", { seconds: waitS }) : wrongTries >= 3 ? t("session.lock.hintForgot") : t("session.lock.hint");

	// Effects
	useEffect(() => {
		if (!locked) {
			setForgot(false);
			setWrongTries(0);
		}
	}, [locked]);

	// Functions
	async function onUnlock(pin: string): Promise<boolean> {
		const ok = await unlock(pin);
		if (ok) {
			setWrongTries(0);
			setForgot(false);
			return true;
		}
		setWrongTries((n) => n + 1);
		return false;
	}

	function onForgotDone(): void {
		setForgot(false);
		setWrongTries(0);
		void hydrateLock();
	}

	async function onHello(): Promise<void> {
		setHelloBusy(true);
		try {
			const ok = await unlockWithOs();
			if (ok) {
				setWrongTries(0);
				setForgot(false);
			}
		} finally {
			setHelloBusy(false);
		}
	}

	return createPortal(
		<AnimatePresence>
			{locked && (
				<m.div
					key="lock"
					role="dialog"
					aria-modal="true"
					initial={{ opacity: 0 }}
					aria-label={t("session.lock.aria")}
					exit={{ opacity: 0, transition: { duration: 0.22, ease: EASE_OUT } }}
					animate={{ opacity: 1, transition: { duration: 0.28, ease: EASE_OUT } }}
					className="fixed inset-0 z-90 grid place-items-center overflow-hidden bg-[#07090e] text-foreground"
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
						/>
						{/* Mode wash (~7%) + radial well so the pad stays readable over the pond. */}
						<div className="absolute inset-0 bg-[color-mix(in_oklab,var(--primary)_7%,transparent)]" />
						<div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.62)_0%,rgba(0,0,0,0.32)_40%,transparent_72%)]" />
					</div>

					<span
						aria-hidden
						className="pointer-events-none absolute -right-8 -bottom-20 z-0 font-heading text-[min(52vw,420px)] leading-none font-bold text-foreground/[0.045] select-none"
					>
						鍵
					</span>

					<m.div
						variants={reduce ? undefined : STAGGER}
						initial={reduce ? false : "hidden"}
						animate={reduce ? undefined : "show"}
						className="relative z-10 flex w-[min(100%,22rem)] max-w-[92vw] flex-col items-center px-2 text-center"
					>
						<m.div variants={reduce ? undefined : FADE_UP} className="relative flex size-28 items-center justify-center">
							<span
								aria-hidden
								className="absolute inset-0 rounded-full bg-primary/10 shadow-[0_0_0_1px_color-mix(in_oklab,var(--primary)_28%,transparent),0_0_48px_-8px_color-mix(in_oklab,var(--primary)_35%,transparent)]"
							/>
							<span aria-hidden className="absolute inset-2 rounded-full bg-[#07090e]/75 ring-1 ring-foreground/8" />
							<div className="relative flex items-center justify-center overflow-hidden">
								<EntenIcon size="5xl" entranceAnimation="scenicUkiyoE" animateInView transparentBg className="text-primary" aria-hidden breakLoop />
							</div>
						</m.div>

						<m.div
							variants={reduce ? undefined : FADE_UP}
							className="mt-5 text-[11px] font-semibold tracking-[0.28em] text-muted-foreground/90 uppercase"
						>
							{t("session.lock.eyebrow")}
						</m.div>

						<div className="mt-5 w-full">
							<AnimatePresence mode="wait" initial={false}>
								{forgot ? (
									<m.div
										key="forgot"
										initial={reduce ? false : { opacity: 0, y: 10 }}
										animate={{ opacity: 1, y: 0, transition: { duration: 0.28, ease: EASE_OUT } }}
										exit={reduce ? undefined : { opacity: 0, y: -8, transition: { duration: 0.18, ease: EASE_OUT } }}
										className="w-full rounded-3xl bg-foreground/[0.04] px-5 py-6 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] ring-1 ring-foreground/8"
									>
										<ForgotPinPanel onBack={(): void => setForgot(false)} onDone={onForgotDone} />
									</m.div>
								) : (
									<m.div
										key="pin"
										initial={reduce ? false : { opacity: 0, y: 10 }}
										animate={{ opacity: 1, y: 0, transition: { duration: 0.28, ease: EASE_OUT } }}
										exit={reduce ? undefined : { opacity: 0, y: -8, transition: { duration: 0.18, ease: EASE_OUT } }}
										className="flex w-full flex-col items-center"
									>
										<h2 className="font-heading text-[28px] leading-tight font-bold tracking-[-0.02em] text-balance">{t("session.lock.title")}</h2>
										<p className="mt-1.5 max-w-[30ch] text-[13px] leading-relaxed text-pretty text-muted-foreground">{t("session.lock.body")}</p>

										<div className="mt-6 w-full rounded-3xl bg-foreground/[0.04] px-4 py-6 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] ring-1 ring-foreground/8 sm:px-6">
											<PinPad label={t("session.lock.pinLabel")} hint={hint} wrongLabel={t("session.lock.wrong")} onDone={onUnlock} />
										</div>

										{passkey && (
											<Button
												type="button"
												size="sm"
												variant="outline"
												className="mt-4 min-w-[12.5rem] rounded-full border-foreground/12 bg-foreground/[0.04] hover:bg-foreground/[0.08]"
												state={helloBusy ? "loading" : undefined}
												loadingText={t("session.lock.helloWaiting")}
												onClick={(): void => void onHello()}
											>
												{t("session.lock.hello")}
											</Button>
										)}

										<button
											type="button"
											className="mt-3.5 text-[12.5px] text-muted-foreground/90 underline-offset-4 transition-colors hover:text-foreground hover:underline"
											onClick={(): void => setForgot(true)}
										>
											{t("session.lock.forgotLink")}
										</button>
									</m.div>
								)}
							</AnimatePresence>
						</div>
					</m.div>
				</m.div>
			)}
		</AnimatePresence>,
		document.body,
	);
}
