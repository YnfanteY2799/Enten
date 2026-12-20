import Button from "@/components/ui/animated/form/button/index.tsx";
import { EASE_OUT_STRONG } from "@/utils/consts/ease.ts";
import { AnimatePresence, m, type Variants } from "motion/react";
import { FingerprintIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import ForgotPinPanel from "./ForgotPinPanel.tsx";
import PinPad from "./PinPad.tsx";

import type { ReactNode } from "react";

const SHEET =
	"w-full rounded-[1.75rem] bg-foreground/[0.045] px-5 py-7 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.055),0_24px_64px_-28px_rgba(0,0,0,0.65)] ring-1 ring-foreground/[0.09] backdrop-blur-[2px] sm:px-7";

type LockAuthSheetProps = {
	hint: string;
	reduce: boolean;
	forgot: boolean;
	enter: Variants;
	passkey: boolean;
	helloBusy: boolean;
	onHello: () => void;
	onForgot: () => void;
	onForgotBack: () => void;
	onForgotDone: () => void;
	onUnlock: (pin: string) => Promise<boolean>;
};

/**
 * Glass sheet: PIN pad / Hello, or Forgot PIN panel.
 */
export default function LockAuthSheet(props: LockAuthSheetProps): ReactNode {
	// Props
	const { reduce, forgot, passkey, helloBusy, hint, enter, onUnlock, onHello, onForgot, onForgotBack, onForgotDone } = props;

	// Hooks
	const t = useT();

	return (
		<m.div variants={reduce ? undefined : enter} className={SHEET}>
			<AnimatePresence mode="wait" initial={false}>
				{forgot ? (
					<m.div
						key="forgot"
						initial={reduce ? false : { opacity: 0, y: 8 }}
						animate={{ opacity: 1, y: 0, transition: { duration: 0.26, ease: EASE_OUT_STRONG } }}
						exit={reduce ? undefined : { opacity: 0, y: -6, transition: { duration: 0.16, ease: EASE_OUT_STRONG } }}
					>
						<ForgotPinPanel onBack={onForgotBack} onDone={onForgotDone} />
					</m.div>
				) : (
					<m.div
						key="pin"
						initial={reduce ? false : { opacity: 0, y: 8 }}
						animate={{ opacity: 1, y: 0, transition: { duration: 0.26, ease: EASE_OUT_STRONG } }}
						exit={reduce ? undefined : { opacity: 0, y: -6, transition: { duration: 0.16, ease: EASE_OUT_STRONG } }}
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
								onClick={onHello}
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
							onClick={onForgot}
							className="mt-4 text-[12.5px] text-muted-foreground/80 underline-offset-4 hover:text-foreground hover:underline"
						>
							{t("session.lock.forgotLink")}
						</button>
					</m.div>
				)}
			</AnimatePresence>
		</m.div>
	);
}
