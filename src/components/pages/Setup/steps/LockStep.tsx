import { getSetupPinMemory, readSetupDraft, setSetupPinMemory, writeSetupDraft, type SetupLockMethod } from "@/components/pages/Setup/utils/setup.ts";
import SetupStepHeader from "@/components/pages/Setup/parts/SetupStepHeader.tsx";
import ChoiceCard from "@/components/pages/Setup/parts/ChoiceCard.tsx";
import { CheckIcon, LockKeyIcon, LockKeyOpenIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import NewPinPad from "@/components/session/parts/NewPinPad.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

/** Parent disables Continue until a PIN choice is finished (or No lock). */
type LockStepProps = { onReadyChange: (ready: boolean) => void };

type MethodOption = { mark: string; bodyKey: string; titleKey: string; value: SetupLockMethod; Icon: typeof LockKeyIcon };

const METHOD_OPTIONS: ReadonlyArray<MethodOption> = [
	{ value: "none", mark: "開", titleKey: "setup.lock.none", bodyKey: "setup.lock.noneBody", Icon: LockKeyOpenIcon },
	{ value: "pin", mark: "鍵", titleKey: "setup.lock.pin", bodyKey: "setup.lock.pinBody", Icon: LockKeyIcon },
];

/**
 * Setup step 4 — optional app lock (F90). No lock / PIN; confirm with NewPinPad.
 * Choice survives reload; the confirmed PIN stays in memory until Finish.
 *
 * Trap: lock never engages during Setup. Only a confirmed PIN is stored: Finish sets whatever is in memory.
 *
 * @example
 * ```tsx
 * <LockStep onReadyChange={setLockReady} />
 * ```
 */
export default function LockStep({ onReadyChange }: LockStepProps): ReactNode {
	// State
	const [method, setMethod] = useState<SetupLockMethod>(() => readSetupDraft().lockMethod ?? "none");
	const [confirmed, setConfirmed] = useState<boolean>(() => getSetupPinMemory() !== null && (readSetupDraft().lockMethod ?? "none") === "pin");

	// Hooks
	const t = useT();

	// Functions
	function forgetPin(): void {
		setSetupPinMemory(null);
		setConfirmed(false);
	}

	function pickMethod(next: SetupLockMethod): void {
		setMethod(next);
		writeSetupDraft({ lockMethod: next });
		forgetPin();
		onReadyChange(next === "none");
	}

	function restartPin(): void {
		forgetPin();
		onReadyChange(false);
	}

	function onPinMatch(pin: string): boolean {
		setSetupPinMemory(pin);
		setConfirmed(true);
		onReadyChange(true);
		return true;
	}

	return (
		<div className="flex flex-col gap-5">
			<SetupStepHeader title={t("setup.lock.title")} body={t("setup.lock.body")} />

			<fieldset className="m-0 grid grid-cols-2 gap-2.5 border-0 p-0">
				<legend className="sr-only">{t("setup.lock.title")}</legend>
				{METHOD_OPTIONS.map((option) => (
					<ChoiceCard
						key={option.value}
						size="lg"
						mark={option.mark}
						icon={option.Icon}
						value={option.value}
						name="setup-lock-method"
						body={t(option.bodyKey)}
						title={t(option.titleKey)}
						selected={method === option.value}
						onPick={(): void => pickMethod(option.value)}
					/>
				))}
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
							<NewPinPad
								size="sm"
								onMatch={onPinMatch}
								wrongLabel={t("setup.lock.mismatch")}
								enter={{ label: t("setup.lock.enter"), hint: t("setup.lock.enterHint") }}
								confirm={{ label: t("setup.lock.confirm"), hint: t("setup.lock.confirmHint") }}
							/>
						</div>
					)}
				</div>
			)}

			<p className="text-[12.5px] leading-relaxed text-pretty text-muted-foreground">{t("setup.lock.note")}</p>
		</div>
	);
}
