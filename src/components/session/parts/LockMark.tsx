import EntenIcon from "@/components/ui/animated/Icons/Brand/EntenIcon.tsx";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { AnimatePresence, m } from "motion/react";
import { EASE_OUT } from "@/components/ui/sidebar/utils/motion.ts";
import type { ReactNode, Ref } from "react";

type LockMarkProps = {
	markRef: Ref<HTMLDivElement>;
	reduce: boolean;
	errored: boolean;
	enter: { hidden: object; show: object };
};

/**
 * Lock screen brand mark: Enten logo with error glyph overlay and glow.
 */
export default function LockMark({ markRef, reduce, errored, enter }: LockMarkProps): ReactNode {
	return (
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
	);
}
