import { DEFAULT_SAFE } from "@/components/ui/animated/backgrounds/asciiEnten/utils/presets.ts";
import AsciiSharks from "@/components/ui/animated/backgrounds/asciiEnten/index.tsx";
import EntenIcon from "@/components/ui/animated/Icons/Brand/EntenIcon.tsx";
import { FingerprintIcon, WarningCircleIcon } from "@phosphor-icons/react";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { EASE_OUT } from "@/components/ui/sidebar/utils/motion.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import ForgotPinPanel from "./ForgotPinPanel.tsx";
import { createPortal } from "react-dom";
import PinPad from "./PinPad.tsx";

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
	// Refs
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
						<m.div ref={markRef} variants={reduce ? undefined : enter} className="relative mb-6 flex size-40 items-center justify-center">
							{!reduce && (
								<m.span
									aria-hidden
									className="absolute inset-0 rounded-full"
									animate={{
										opacity: [0.55, 0.95, 0.55],
										scale: [1, 1.04, 1],
										backgroundColor: errored
											? "color-mix(in oklab, var(--destructive, #ef4444) 18%, transparent)"
											: "color-mix(in oklab, var(--primary) 12%, transparent)",
									}}
									transition={{ duration: 4.2, ease: "easeInOut", repeat: Infinity }}
								/>
							)}
							{reduce && (
								<span aria-hidden className={errored ? "absolute inset-0 rounded-full bg-red-500/18" : "absolute inset-0 rounded-full bg-primary/12"} />
							)}
							<span
								aria-hidden
								className={
									errored
										? "absolute inset-0 rounded-full shadow-[0_0_0_1px_color-mix(in_oklab,#ef4444_45%,transparent),0_0_56px_-10px_color-mix(in_oklab,#ef4444_50%,transparent)]"
										: "absolute inset-0 rounded-full shadow-[0_0_0_1px_color-mix(in_oklab,var(--primary)_32%,transparent),0_0_56px_-10px_color-mix(in_oklab,var(--primary)_42%,transparent)]"
								}
							/>
							<span aria-hidden className="absolute inset-3 rounded-full bg-[#07090e]/8 ring-1 ring-foreground/[0.07]" />
							<div className="relative flex size-32 items-center justify-center overflow-hidden rounded-full">
								{/* Keep Enten mounted under the error glyph so a success click isn't blocked by a remounted intro. */}
								<m.div
									aria-hidden
									animate={{ opacity: errored ? 0 : 1, scale: errored ? 0.92 : 1 }}
									transition={{ duration: 0.18, ease: EASE_OUT }}
									className="pointer-events-none absolute inset-0 grid place-items-center"
								>
									<EntenIcon
										size="4xl"
										entranceAnimation="scenicUkiyoE"
										animateInView
										transparentBg
										className="text-primary"
										aria-hidden
										breakLoop
										clickAnimation="lg"
										title={null}
									/>
								</m.div>
								<AnimatePresence>
									{errored && (
										<m.span
											key="error"
											initial={reduce ? false : { opacity: 0, scale: 0.72, filter: "blur(4px)" }}
											animate={{ opacity: 1, scale: 1, filter: "blur(0px)", transition: { duration: 0.22, ease: EASE_OUT } }}
											exit={reduce ? undefined : { opacity: 0, scale: 0.85, filter: "blur(4px)", transition: { duration: 0.14, ease: EASE_OUT } }}
											className="relative z-1 grid size-full place-items-center text-red-400"
										>
											<WarningCircleIcon className="size-16" weight="duotone" aria-hidden />
										</m.span>
									)}
								</AnimatePresence>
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
										<h2 className="mt-2.5 font-heading text-[26px] leading-tight font-bold tracking-tight text-balance">{t("session.lock.title")}</h2>
										<p className="mt-1.5 max-w-[28ch] text-[13px] leading-relaxed text-pretty text-muted-foreground/95">{t("session.lock.body")}</p>

										<div className="mt-6 w-full">
											<PinPad label={t("session.lock.pinLabel")} hint={hint} wrongLabel={t("session.lock.wrong")} onDone={onUnlock} />
										</div>

										{passkey && (
											<Button
												type="button"
												size="sm"
												variant="outline"
												onClick={(): void => void onHello()}
												state={helloBusy ? "loading" : undefined}
												loadingText={t("session.lock.helloWaiting")}
												className="mt-5 min-w-52 gap-2 rounded-full border-foreground/10 bg-foreground/[0.035] hover:bg-foreground/[0.07]"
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
