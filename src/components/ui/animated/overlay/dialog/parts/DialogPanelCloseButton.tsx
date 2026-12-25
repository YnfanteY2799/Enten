import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import CloseIcon from "@/components/ui/animated/Icons/Close.tsx";
import useHoverCapable from "@/utils/hooks/useHoverCapable.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { m } from "motion/react";

import type { ReactNode } from "react";

type DialogPanelCloseButtonProps = {
	isFullscreenSize: boolean;
	showCloseButton: boolean;
	reduceMotion: boolean;
	dismissible: boolean;
};

/**
 * @internal Animated ✕ — wired to Base UI's close action (not the `Close` export).
 * Keeps focus restoration while honouring the `showCloseButton` prop.
 */
export default function DialogPanelCloseButton({ showCloseButton, dismissible, isFullscreenSize, reduceMotion }: DialogPanelCloseButtonProps): ReactNode {
	const canHover = useHoverCapable();
	const t = useT();

	return !showCloseButton || !dismissible || isFullscreenSize ? null : (
		<DialogPrimitive.Close
			render={
				<m.button
					type="button"
					aria-label={t("dialog.close")}
					animate={{ opacity: 1, scale: 1 }}
					exit={reduceMotion ? undefined : { opacity: 0 }}
					transition={{ duration: reduceMotion ? 0 : 0.1 }}
					whileTap={reduceMotion ? undefined : { scale: 0.95 }}
					initial={reduceMotion ? false : { opacity: 0, scale: 0.92 }}
					whileHover={reduceMotion || !canHover ? undefined : { scale: 1.1 }}
					className="group absolute top-4 right-4 z-10 inline-flex size-8 items-center justify-center rounded-full p-0 text-muted-foreground/60 transition-colors hover:cursor-pointer hover:bg-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
				>
					<CloseIcon size="xs" aria-hidden />
				</m.button>
			}
		/>
	);
}
