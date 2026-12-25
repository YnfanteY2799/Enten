import { DURATION } from "@/components/ui/sidebar/utils/motion.ts";
import { EASE_OUT_STRONG } from "@/utils/consts/ease.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { AnimatePresence, m } from "motion/react";
import { EyeSlashIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

/**
 * "Incognito on" pill above the transfer readout (RC-12's `soe`). It exists only while
 * incognito is on; clicking it turns incognito off. In the rail it shrinks to the eye icon.
 * Incognito is turned on from the command palette for now.
 *
 * @example
 * ```tsx
 * <IncognitoPill collapsed={collapsed} />
 * ```
 */
export default function IncognitoPill({ collapsed }: { collapsed: boolean }): ReactNode {
	// Hooks
	const incognito = useSessionStore((state) => state.incognito);
	const setIncognito = useSessionStore((state) => state.setIncognito);
	const t = useT();

	return (
		<AnimatePresence initial={false}>
			{incognito && (
				<m.button
					key="incognito"
					type="button"
					onClick={(): void => setIncognito(false)}
					title={t("sidebar.incognito.title")}
					aria-label={t("sidebar.incognito.aria")}
					initial={{ opacity: 0, y: 6 }}
					animate={{ opacity: 1, y: 0 }}
					exit={{ opacity: 0, y: 6 }}
					transition={{ duration: DURATION.tooltip, ease: EASE_OUT_STRONG }}
					whileTap={{ scale: 0.97 }}
					className={cn(
						"flex items-center gap-2 rounded-xl bg-foreground text-background",
						FOCUS_RING,
						collapsed ? "ml-1.5 size-10 justify-center" : "w-full px-3 py-2 text-[12.5px] font-medium",
					)}
				>
					<EyeSlashIcon weight="bold" className="size-4 shrink-0" />
					{!collapsed && (
						<>
							<span>{t("sidebar.incognito.on")}</span>
							<span className="ms-auto text-[11px] opacity-60">{t("sidebar.incognito.paused")}</span>
						</>
					)}
				</m.button>
			)}
		</AnimatePresence>
	);
}
