import Button from "@/components/ui/animated/form/button/index.tsx";
import PinPad from "@/components/session/parts/PinPad.tsx";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { invoke } from "@tauri-apps/api/core";
import { useRef, useState, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

type ForgotPinPanelProps = {
	onBack: () => void;
	/** Called after a new PIN is stored (session is unlocked). */
	onDone: () => void;
};

type Step = "info" | "enter" | "confirm";

type OsVerifyResult = { ok: boolean; reason?: string };

type LockStatus = { enabled: boolean; locked: boolean; waitS: number };

/**
 * Honest Forgot PIN recovery: OS verify → new PIN, or delete `lock.json` when the OS cannot confirm.
 *
 * Trap: Windows Hello via `lock_os_verify`; when the OS can't confirm, the lock.json fallback stays.
 *
 * @example
 * ```tsx
 * <ForgotPinPanel onBack={() => setForgot(false)} onDone={hydrateLock} />
 * ```
 */
export default function ForgotPinPanel({ onBack, onDone }: ForgotPinPanelProps): ReactNode {
	// Refs
	const pendingRef = useRef<string>("");

	// State
	const [step, setStep] = useState<Step>("info");
	const [padKey, setPadKey] = useState<number>(0);
	const [osBusy, setOsBusy] = useState<boolean>(false);
	const [osFailed, setOsFailed] = useState<boolean>(false);
	const [osReason, setOsReason] = useState<string>("");

	// Hooks
	const t = useT();

	// Functions
	async function onOsVerify(): Promise<void> {
		if (!isTauriRuntime()) {
			setOsFailed(true);
			return;
		}
		setOsBusy(true);
		setOsFailed(false);
		setOsReason("");
		try {
			const result = await invoke<OsVerifyResult>("lock_os_verify");
			if (result.ok) {
				pendingRef.current = "";
				setPadKey((key) => key + 1);
				setStep("enter");
			} else {
				setOsFailed(true);
				setOsReason(result.reason ?? "");
			}
		} catch {
			setOsFailed(true);
		} finally {
			setOsBusy(false);
		}
	}

	async function onEnter(pin: string): Promise<boolean> {
		pendingRef.current = pin;
		setPadKey((key) => key + 1);
		setStep("confirm");
		return true;
	}

	async function onConfirm(pin: string): Promise<boolean> {
		if (pin !== pendingRef.current) {
			window.setTimeout((): void => {
				pendingRef.current = "";
				setPadKey((key) => key + 1);
				setStep("enter");
			}, 700);
			return false;
		}
		if (!isTauriRuntime()) {
			onDone();
			return true;
		}
		try {
			await invoke<LockStatus>("lock_set_pin", { pin });
			onDone();
			return true;
		} catch {
			return false;
		}
	}

	if (step === "enter" || step === "confirm") {
		return (
			<div className="flex w-full flex-col items-center gap-3">
				<PinPad
					key={padKey}
					label={step === "enter" ? t("session.lock.forgotNew") : t("session.lock.forgotConfirm")}
					hint={step === "enter" ? t("session.lock.hint") : t("session.lock.forgotConfirmHint")}
					wrongLabel={t("session.lock.wrong")}
					onDone={step === "enter" ? onEnter : onConfirm}
				/>
				<button type="button" className="text-[12.5px] text-muted-foreground underline-offset-2 hover:underline" onClick={onBack}>
					{t("session.lock.forgotBack")}
				</button>
			</div>
		);
	}

	return (
		<div className="mx-auto flex w-full max-w-[34ch] flex-col items-center gap-3.5 text-center">
			<h3 className="font-heading text-[22px] leading-tight font-bold tracking-[-0.02em] text-balance">{t("session.lock.forgotTitle")}</h3>
			<p className="text-[12.5px] leading-relaxed text-pretty text-muted-foreground">{t("session.lock.forgotBody")}</p>
			<p className="text-[12px] leading-relaxed text-pretty text-muted-foreground/85">{t("session.lock.forgotFallback")}</p>
			{osFailed && (
				<p className="text-[12.5px] text-pretty text-red-700 dark:text-red-300">{osReason || t("session.lock.forgotOsFailed")}</p>
			)}
			<div className="mt-1 flex flex-wrap items-center justify-center gap-2">
				<Button type="button" size="sm" className="rounded-full" state={osBusy ? "loading" : undefined} loadingText={t("session.lock.forgotOsWaiting")} onClick={(): void => void onOsVerify()}>
					{t("session.lock.forgotOs")}
				</Button>
				<Button type="button" size="sm" variant="outline" className="rounded-full border-foreground/12" onClick={onBack}>
					{t("session.lock.forgotBack")}
				</Button>
			</div>
		</div>
	);
}
