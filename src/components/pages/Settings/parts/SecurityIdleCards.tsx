import { cn } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import { AUTO_LOCK_OPTIONS, type AutoLock } from "../utils/securitySettings.ts";

import type { ReactNode } from "react";

type SecurityIdleCardsProps = {
	value: AutoLock;
	disabled?: boolean;
	onChange: (value: AutoLock) => void;
};

/**
 * Idle auto-lock picker — two-column cards matching RC-16 Security.
 *
 * @example
 * ```tsx
 * <SecurityIdleCards value={autoLock} onChange={setAutoLock} />
 * ```
 */
export default function SecurityIdleCards({ value, disabled = false, onChange }: SecurityIdleCardsProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<fieldset className="m-0 grid grid-cols-2 gap-2 border-0 border-b border-border/50 py-3.5 max-sm:grid-cols-1">
			<legend className="sr-only">{t("settings.security.autoLock")}</legend>
			{AUTO_LOCK_OPTIONS.map((option) => {
				// No selection highlight while App lock is off — those prefs must not look active.
				const selected = !disabled && value === option.value;
				return (
					<label
						key={option.value}
						className={cn(
							"relative flex min-h-18 cursor-pointer flex-col justify-center rounded-xl border px-3.5 py-3 text-left",
							"transition-colors duration-200 ease-out",
							"has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-card has-focus-visible:outline-none",
							disabled && "pointer-events-none opacity-50",
							selected
								? "border-primary/45 bg-primary/8 shadow-[0_0_0_1px_color-mix(in_oklab,var(--primary)_30%,transparent)]"
								: "border-border/70 bg-foreground/2.5 hover:border-border hover:bg-foreground/4",
						)}
					>
						<input
							type="radio"
							name="security-auto-lock"
							value={option.value}
							checked={selected}
							disabled={disabled}
							className="sr-only"
							onChange={(): void => onChange(option.value)}
						/>
						<span className="font-heading text-[15px] leading-snug font-bold tracking-[-0.015em]">{t(option.titleKey)}</span>
						{option.bodyKey ? <span className="mt-1 text-[12px] leading-snug text-pretty text-muted-foreground">{t(option.bodyKey)}</span> : null}
					</label>
				);
			})}
		</fieldset>
	);
}
