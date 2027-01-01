import { LIBRARY_KEY, hiddenHide, hiddenOptions, hiddenShow, type HiddenStatus } from "@/api/Library/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import FoldBox from "@/components/pages/Search/parts/FoldBox.tsx";
import PinPad from "@/components/session/parts/PinPad.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { readWaitS } from "@/stores/sessionStore.ts";
import { FingerprintIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { AnimatePresence } from "motion/react";
import { EASE_OUT_STRONG } from "@/utils/consts/ease.ts";
import { Link } from "react-router";

import type { Mode } from "@/types/common.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

const ASKS = { duration: 0.26, ease: EASE_OUT_STRONG } as const;

/** What there is to say about them now. */
function hintOf(status: HiddenStatus | undefined, t: IntlState["t"]): string {
	if (!status?.pin) return t("library.hidden.hint.noPin");
	return status.shown ? t("library.hidden.hint.shown", { count: status.count ?? 0 }) : t("library.hidden.hint.hidden");
}

/**
 * Shows the hidden categories with the PIN or Windows Hello, and hides them again (D-93).
 *
 * Trap: while they are hidden it says nothing of how many there are, and it stands here even when there are none.
 *
 * @example
 * ```tsx
 * <HiddenRow mode="anime" />
 * ```
 */
export default function HiddenRow({ mode }: { mode: Mode }): ReactNode {
	// State
	const [asking, setAsking] = useState<boolean>(false);
	const [busy, setBusy] = useState<boolean>(false);
	const [problem, setProblem] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { data: status } = useQuery({ ...hiddenOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const hint = hintOf(status, t);

	// Functions
	async function again(): Promise<void> {
		setAsking(false);
		setProblem(null);
		// Both modes: the lock knows no mode.
		await client.invalidateQueries({ queryKey: [LIBRARY_KEY] });
	}

	async function show(pin: string | null): Promise<boolean> {
		setBusy(true);
		setProblem(null);
		try {
			await hiddenShow(pin);
			await again();
			return true;
		} catch (cause) {
			const seconds = readWaitS(cause);
			setProblem(seconds > 0 ? t("session.lock.wait", { seconds }) : pin === null ? ipcMessage(cause, t("library.hidden.failed")) : null);
			return false;
		} finally {
			setBusy(false);
		}
	}

	async function hide(): Promise<void> {
		await hiddenHide().then(again, (cause: unknown) => setProblem(ipcMessage(cause, t("library.hidden.failed"))));
	}

	return (
		<>
			<SettingRow title={t("library.hidden")} hint={hint}>
				{!status?.pin ? (
					<Link to="/Settings?g=security" className="text-[13px] font-medium text-primary underline-offset-4 hover:underline">
						{t("library.hidden.setPin")}
					</Link>
				) : (
					<Button
						type="button"
						variant="outline"
						className="h-8.5 rounded-full bg-transparent px-4 text-[13px]"
						aria-expanded={status.shown ? undefined : asking}
						onClick={(): void => {
							setProblem(null);
							if (status.shown) void hide();
							else setAsking((on) => !on);
						}}
					>
						{t(status.shown ? "library.hidden.hide" : asking ? "library.hidden.cancel" : "library.hidden.show")}
					</Button>
				)}
			</SettingRow>
			<AnimatePresence initial={false}>
				{asking && status?.pin && !status.shown && (
					<FoldBox key="ask" leave={ASKS} transition={ASKS} className="overflow-hidden">
						<div className="flex flex-col items-center gap-4 py-5">
							<PinPad
								size="sm"
								hint={problem ?? undefined}
								onDone={(pin) => show(pin)}
								label={t("session.lock.pinLabel")}
								wrongLabel={problem ?? t("session.lock.wrong")}
							/>
							{status.passkey && (
								<Button
									type="button"
									variant="outline"
									className="h-8.5 gap-2 rounded-full bg-transparent px-4 text-[13px]"
									disabled={busy}
									onClick={(): void => void show(null)}
								>
									<FingerprintIcon className="size-4 opacity-80" weight="duotone" aria-hidden />
									{t("session.lock.hello")}
								</Button>
							)}
						</div>
					</FoldBox>
				)}
			</AnimatePresence>
			{problem && !asking && (
				<p role="alert" className="py-2 text-[12.5px] text-destructive">
					{problem}
				</p>
			)}
		</>
	);
}
