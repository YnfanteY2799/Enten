import { cn } from "@/utils/functions/helpers.ts";
import { useId, type ReactNode } from "react";
import { RING } from "../RoundButton.tsx";

type PanelSwitchProps = { label: string; hint?: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void };

/**
 * A switch in a panel over the video, as wide as the panel.
 *
 * @example
 * ```tsx
 * <PanelSwitch label="Outline" checked={outline} onChange={setOutline} />
 * ```
 */
export default function PanelSwitch({ label, hint, checked, disabled, onChange }: PanelSwitchProps): ReactNode {
	const id = useId();
	return (
		<div className="py-1.5">
			<button
				role="switch"
				type="button"
				disabled={disabled}
				aria-checked={checked}
				onClick={(): void => onChange(!checked)}
				aria-describedby={hint ? id : undefined}
				className={cn(RING, "flex min-h-8 w-full items-center gap-3 rounded-lg text-left disabled:opacity-50")}
			>
				<span className="flex-1">{label}</span>
				<span
					aria-hidden
					className={cn("h-5.5 w-10 shrink-0 rounded-full p-0.5 transition-colors motion-reduce:transition-none", checked ? "bg-white" : "bg-white/25")}
				>
					<span
						className={cn("block size-4.5 rounded-full transition-transform motion-reduce:transition-none", checked ? "translate-x-4.5 bg-black" : "bg-white")}
					/>
				</span>
			</button>
			{hint && (
				<p id={id} className="mt-0.5 mb-0 pe-12 text-[12.5px] text-pretty text-white/70">
					{hint}
				</p>
			)}
		</div>
	);
}
