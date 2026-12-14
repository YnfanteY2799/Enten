import { DEFAULT_SAFE } from "@/components/ui/animated/backgrounds/asciiEnten/utils/presets.ts";
import AsciiSharks from "@/components/ui/animated/backgrounds/asciiEnten/index.tsx";
import EntenIcon from "@/components/ui/animated/Icons/Brand/EntenIcon.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import ForgotPinPanel from "./ForgotPinPanel.tsx";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { EASE_OUT } from "@/components/ui/sidebar/utils/motion.ts";
import { FingerprintIcon } from "@phosphor-icons/react";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import PinPad from "./PinPad.tsx";

const STAGGER = {
	hidden: {},
	show: {
		transition: { staggerChildren: 0.09, delayChildren: 0.06 },
	},
} as const;

const FADE_UP = {
	hidden: { opacity: 0, y: 14, filter: "blur(6px)" },
	show: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.38, ease: EASE_OUT } },
} as const;

const FADE_UP_PLAIN = {
	hidden: { opacity: 0, y: 14 },
	show: { opacity: 1, y: 0, transition: { duration: 0.32, ease: EASE_OUT } },
} as const;

const SHEET =
	"w-full rounded-[1.75rem] bg-foreground/[0.045] px-5 py-7 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.055),0_24px_64px_-28px_rgba(0,0,0,0.65)] ring-1 ring-foreground/[0.09] backdrop-blur-[2px] sm:px-7";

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
	const enter = reduce ? FADE_UP_PLAIN : FADE_UP;
	const hint =
		waitS > 0 ? t("session.lock.wait", { seconds: waitS }) : wrongTries >= 3 ? t("session.lock.hintForgot") : t("session.lock.hint");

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

	// Effects
	useEffect(() => {
		if (!locked) {
			setForgot(false);
			setWrongTries(0);
		}
	}, [locked]);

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
					animate={{ opacity: 1, transition: { duration: 0.3, ease: EASE_OUT } }}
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
						{/* Mode wash + deep vignette so the sheet reads over the pond. */}
						<div className="absolute inset-0 bg-[color-mix(in_oklab,var(--primary)_6%,transparent)]" />
						<div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_42%,rgba(0,0,0,0.28)_0%,rgba(0,0,0,0.55)_48%,rgba(0,0,0,0.82)_100%)]" />
					</div>

					<span
						aria-hidden
						className="pointer-events-none absolute -left-6 top-[12%] z-0 font-heading text-[min(48vw,380px)] leading-none font-bold text-foreground/[0.035] select-none"
					>
						鍵
					</span>

					<m.div
						variants={reduce ? undefined : STAGGER}
						initial={reduce ? false : "hidden"}
						animate={reduce ? undefined : "show"}
						className="relative z-10 flex w-[min(100%,21.5rem)] max-w-[92vw] flex-col items-center px-2 text-center"
					>
						<m.div variants={reduce ? undefined : enter} className="relative mb-6 flex size-[6.75rem] items-center justify-center">
							{!reduce && (
								<m.span
									aria-hidden
									className="absolute inset-0 rounded-full bg-primary/12"
									animate={{ opacity: [0.55, 0.95, 0.55], scale: [1, 1.04, 1] }}
									transition={{ duration: 4.2, ease: "easeInOut", repeat: Infinity }}
								/>
							)}
							{reduce && <span aria-hidden className="absolute inset-0 rounded-full bg-primary/12" />}
							<span
								aria-hidden
								className="absolute inset-0 rounded-full shadow-[0_0_0_1px_color-mix(in_oklab,var(--primary)_32%,transparent),0_0_56px_-10px_color-mix(in_oklab,var(--primary)_42%,transparent)]"
							/>
							<span aria-hidden className="absolute inset-[7px] rounded-full bg-[#07090e]/8 ring-1 ring-foreground/[0.07]" />
							<div className="relative flex items-center justify-center overflow-hidden">
								<EntenIcon size="5xl" entranceAnimation="scenicUkiyoE" animateInView transparentBg className="text-primary" aria-hidden breakLoop />
							</div>
						</m.div>

						<m.div variants={reduce ? undefined : enter} className={SHEET}>
							<AnimatePresence mode="wait" initial={false}>
								{forgot ? (
									<m.div
										key="forgot"
										initial={reduce ? false : { opacity: 0, y: 8 }}
										animate={{ opacity: 1, y: 0, transition: { duration: 0.26, ease: EASE_OUT } }}
										exit={reduce ? undefined : { opacity: 0, y: -6, transition: { duration: 0.16, ease: EASE_OUT } }}
									>
										<ForgotPinPanel onBack={(): void => setForgot(false)} onDone={onForgotDone} />
									</m.div>
								) : (
									<m.div
										key="pin"
										initial={reduce ? false : { opacity: 0, y: 8 }}
										animate={{ opacity: 1, y: 0, transition: { duration: 0.26, ease: EASE_OUT } }}
										exit={reduce ? undefined : { opacity: 0, y: -6, transition: { duration: 0.16, ease: EASE_OUT } }}
										className="flex flex-col items-center"
									>
										<p className="text-[11px] font-semibold tracking-[0.26em] text-muted-foreground/85 uppercase">{t("session.lock.eyebrow")}</p>
										<h2 className="mt-2.5 font-heading text-[26px] leading-tight font-bold tracking-[-0.025em] text-balance">{t("session.lock.title")}</h2>
										<p className="mt-1.5 max-w-[28ch] text-[13px] leading-relaxed text-pretty text-muted-foreground/95">{t("session.lock.body")}</p>

										<div className="mt-6 w-full">
											<PinPad label={t("session.lock.pinLabel")} hint={hint} wrongLabel={t("session.lock.wrong")} onDone={onUnlock} />
										</div>

										{passkey && (
											<Button
												type="button"
												size="sm"
												variant="outline"
												className="mt-5 min-w-[13rem] gap-2 rounded-full border-foreground/10 bg-foreground/[0.035] hover:bg-foreground/[0.07]"
												state={helloBusy ? "loading" : undefined}
												loadingText={t("session.lock.helloWaiting")}
												onClick={(): void => void onHello()}
											>
												<FingerprintIcon className="size-4 opacity-80" weight="duotone" aria-hidden />
												{t("session.lock.hello")}
											</Button>
										)}

										<button
											type="button"
											className="mt-4 text-[12.5px] text-muted-foreground/80 underline-offset-4 hover:text-foreground hover:underline"
											onClick={(): void => setForgot(true)}
										>
											{t("session.lock.forgotLink")}
										</button>
									</m.div>
								)}
							</AnimatePresence>
						</m.div>
					</m.div>
				</m.div>
			)}
		</AnimatePresence>,
		document.body,
	);
}
