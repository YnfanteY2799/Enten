import { getSetupPinMemory, readSetupDraft, setSetupPinMemory, writeSetupDraft, type SetupLockMethod } from "@/components/pages/Setup/utils/setup.ts";
import { CheckIcon, LockKeyIcon, LockKeyOpenIcon } from "@phosphor-icons/react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import PinPad from "@/components/session/parts/PinPad.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

type LockPhase = "enter" | "confirm";

/** Parent disables Continue until a PIN choice is finished (or No lock). */
type LockStepProps = { onReadyChange: (ready: boolean) => void };

type MethodOption = { mark: string; bodyKey: string; titleKey: string; value: SetupLockMethod; Icon: typeof LockKeyIcon };

const METHOD_OPTIONS: ReadonlyArray<MethodOption> = [
	{ value: "none", mark: "開", titleKey: "setup.lock.none", bodyKey: "setup.lock.noneBody", Icon: LockKeyOpenIcon },
	{ value: "pin", mark: "鍵", titleKey: "setup.lock.pin", bodyKey: "setup.lock.pinBody", Icon: LockKeyIcon },
];

/**
 * Setup step 4 — optional app lock (F90). No lock / PIN; confirm with PinPad.
 * Choice survives reload; the PIN itself stays in memory until Finish.
 *
 * Trap: lock never engages during Setup. Mismatch restarts at the first PIN.
 *
 * @example
 * ```tsx
 * <LockStep onReadyChange={setLockReady} />
 * ```
 */
export default function LockStep({ onReadyChange }: LockStepProps): ReactNode {
	// State
	const [padKey, setPadKey] = useState<number>(0);
	const [phase, setPhase] = useState<LockPhase>("enter");
	const [method, setMethod] = useState<SetupLockMethod>(() => readSetupDraft().lockMethod ?? "none");
	const [confirmed, setConfirmed] = useState<boolean>(() => getSetupPinMemory() !== null && (readSetupDraft().lockMethod ?? "none") === "pin");

	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());

	// Constants
	const ready = method === "none" || confirmed;

	// Functions
	function pickMethod(next: SetupLockMethod): void {
		setMethod(next);
		writeSetupDraft({ lockMethod: next });
		setSetupPinMemory(null);
		setConfirmed(false);
		setPhase("enter");
		setPadKey((key) => key + 1);
	}

	function onEnterDone(pin: string): boolean {
		setSetupPinMemory(pin);
		setConfirmed(false);
		setPhase("confirm");
		setPadKey((key) => key + 1);
		return true;
	}

	function onConfirmDone(pin: string): boolean {
		if (pin !== getSetupPinMemory()) {
			// Show the mismatch line, then restart at the first PIN (F90).
			window.setTimeout((): void => {
				setSetupPinMemory(null);
				setConfirmed(false);
				setPhase("enter");
				setPadKey((key) => key + 1);
			}, 700);
			return false;
		}
		setConfirmed(true);
		return true;
	}

	function restartPin(): void {
		setSetupPinMemory(null);
		setConfirmed(false);
		setPhase("enter");
		setPadKey((key) => key + 1);
	}

	// Effects
	useEffect(() => onReadyChange(ready), [onReadyChange, ready]);

	useEffect(() => {
		return (): void => {
			onReadyChange(true);
		};
	}, [onReadyChange]);

	return (
		<div className="flex flex-col gap-5">
			<div>
				<h2 className="font-heading text-[28px] leading-[1.15] font-bold tracking-[-0.02em] text-balance">{t("setup.lock.title")}</h2>
				<p className="mt-2.5 max-w-[42ch] text-[14px] leading-relaxed text-pretty text-muted-foreground">{t("setup.lock.body")}</p>
			</div>

			<fieldset className="m-0 grid grid-cols-2 gap-2.5 border-0 p-0">
				<legend className="sr-only">{t("setup.lock.title")}</legend>
				{METHOD_OPTIONS.map((option) => {
					const selected = method === option.value;
					const Icon = option.Icon;
					return (
						<label
							key={option.value}
							className={cn(
								"relative flex min-h-36 cursor-pointer flex-col items-start overflow-hidden rounded-2xl border p-4 text-left",
								"transition-colors duration-200 ease-out",
								"has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-card has-focus-visible:outline-none",
								selected
									? "border-primary/40 bg-primary/8 shadow-[0_0_0_1px_color-mix(in_oklab,var(--primary)_35%,transparent)]"
									: "border-border/70 bg-foreground/2.5 hover:border-border hover:bg-foreground/4",
							)}
						>
							<input
								type="radio"
								checked={selected}
								className="sr-only"
								value={option.value}
								name="setup-lock-method"
								onChange={(): void => pickMethod(option.value)}
							/>

							<span
								aria-hidden
								className="pointer-events-none absolute -right-1 -bottom-3 font-heading text-[4.5rem] leading-none font-bold text-foreground/6 select-none"
							>
								{option.mark}
							</span>

							<AnimatePresence initial={false}>
								{selected && (
									<m.span
										key="check"
										animate={{ opacity: 1, scale: 1 }}
										initial={reduce ? false : { opacity: 0, scale: 0.25 }}
										exit={reduce ? undefined : { opacity: 0, scale: 0.25 }}
										transition={{ type: "spring", duration: 0.28, bounce: 0 }}
										className="absolute top-3 right-3 z-10 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground"
									>
										<CheckIcon size={12} weight="bold" aria-hidden />
									</m.span>
								)}
							</AnimatePresence>

							<span
								className={cn(
									"relative flex size-9 items-center justify-center rounded-full",
									selected ? "bg-primary text-primary-foreground" : "bg-foreground/7 text-muted-foreground",
								)}
							>
								<Icon size={18} weight={selected ? "fill" : "duotone"} aria-hidden />
							</span>

							<span className="relative mt-auto pt-5">
								<span className="block font-heading text-[18px] leading-none font-bold tracking-[-0.02em]">{t(option.titleKey)}</span>
								<span className="mt-2 block text-[12.5px] leading-snug text-pretty text-muted-foreground">{t(option.bodyKey)}</span>
							</span>
						</label>
					);
				})}
			</fieldset>

			{method === "pin" && (
				<div className="relative overflow-hidden rounded-2xl border border-border/70 bg-foreground/2.5 px-3 py-5 sm:px-5">
					<span
						aria-hidden
						className="pointer-events-none absolute -right-1 -bottom-6 font-heading text-[5.5rem] leading-none font-bold text-foreground/5 select-none"
					>
						鍵
					</span>

					{confirmed ? (
						<div className="relative flex flex-col items-center gap-3 py-4 text-center">
							<span className="flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground">
								<CheckIcon size={22} weight="bold" aria-hidden />
							</span>
							<p className="font-heading text-[18px] font-bold tracking-[-0.02em]">{t("setup.lock.ready")}</p>
							<p className="max-w-[36ch] text-[13px] leading-snug text-muted-foreground">{t("setup.lock.readyBody")}</p>
							<button
								type="button"
								onClick={restartPin}
								className="mt-1 text-[12.5px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
							>
								{t("setup.lock.changePin")}
							</button>
						</div>
					) : (
						<div className="relative">
							<PinPad
								size="sm"
								key={padKey}
								wrongLabel={t("setup.lock.mismatch")}
								onDone={phase === "enter" ? onEnterDone : onConfirmDone}
								label={phase === "enter" ? t("setup.lock.enter") : t("setup.lock.confirm")}
								hint={phase === "enter" ? t("setup.lock.enterHint") : t("setup.lock.confirmHint")}
							/>
						</div>
					)}
				</div>
			)}

			<p className="text-[12.5px] leading-relaxed text-pretty text-muted-foreground">{t("setup.lock.note")}</p>
		</div>
	);
}
