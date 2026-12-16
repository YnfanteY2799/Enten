import Button from "@/components/ui/animated/form/button/index.tsx";
import { listen } from "@tauri-apps/api/event";
import { m, AnimatePresence } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { whenDoneCancel, type WhenDonePayload } from "@/api/Desktop/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

/**
 * 60 s when-done countdown strip (F98). Cancel always wins.
 *
 * @example
 * ```tsx
 * <WhenDoneBanner />
 * ```
 */
export default function WhenDoneBanner(): ReactNode {
	// State
	const [endsAt, setEndsAt] = useState<number | null>(null);
	const [action, setAction] = useState<string>("");
	const [remainS, setRemainS] = useState<number>(0);

	// Hooks
	const t = useT();

	// Effects
	useEffect(() => {
		if (!isTauriRuntime()) return;
		let cancelled = false;
		const unsubs: Array<() => void> = [];
		void listen<WhenDonePayload>("enten:when-done", (event) => {
			if (cancelled) return;
			if (event.payload.cancelled) {
				setEndsAt(null);
				setAction("");
				return;
			}
			if (event.payload.endsAt !== undefined && event.payload.action) {
				setEndsAt(event.payload.endsAt);
				setAction(event.payload.action);
			}
		}).then((unlisten) => {
			if (cancelled) unlisten();
			else unsubs.push(unlisten);
		});
		return (): void => {
			cancelled = true;
			for (const unsub of unsubs) unsub();
		};
	}, []);

	useEffect(() => {
		if (endsAt === null) return;
		function tick(): void {
			const left = Math.max(0, Math.ceil((endsAt! - Date.now()) / 1000));
			setRemainS(left);
			if (left === 0) setEndsAt(null);
		}
		tick();
		const id = window.setInterval(tick, 250);
		return (): void => window.clearInterval(id);
	}, [endsAt]);

	return (
		<AnimatePresence>
			{endsAt !== null && (
				<m.div
					role="status"
					initial={{ opacity: 0, y: -8 }}
					animate={{ opacity: 1, y: 0 }}
					exit={{ opacity: 0, y: -6 }}
					className="pointer-events-auto fixed inset-x-0 top-3 z-50 mx-auto flex w-[min(28rem,calc(100vw-1.5rem))] items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-lg"
				>
					<p className="text-sm text-foreground">
						{t("desktop.whenDone.countdown", { action: t(`settings.general.whenDone.${action}`), seconds: remainS })}
					</p>
					<Button
						type="button"
						size="sm"
						variant="ghost"
						onClick={() => {
							void whenDoneCancel();
							setEndsAt(null);
						}}
					>
						{t("desktop.whenDone.cancel")}
					</Button>
				</m.div>
			)}
		</AnimatePresence>
	);
}
