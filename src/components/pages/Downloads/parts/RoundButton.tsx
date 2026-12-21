import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";

import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

type RoundButtonProps = { icon: Icon; label: string; name: string; busy: boolean; onClick: () => void };

/**
 * Pause, resume or start, at the end of a row. The tooltip says what, the accessible name also says which download.
 *
 * @example
 * ```tsx
 * <RoundButton icon={PauseIcon} label="Pause" name="Dandadan · E19" busy={false} onClick={pause} />
 * ```
 */
export default function RoundButton({ icon: Glyph, label, name, busy, onClick }: RoundButtonProps): ReactNode {
	return (
		<Tooltip.Trigger
			label={label}
			render={
				<Button
					size="icon"
					type="button"
					variant="outline"
					disabled={busy}
					onClick={onClick}
					aria-label={`${label}: ${name}`}
					className="size-9 rounded-full bg-transparent"
				>
					<Glyph weight="fill" className="size-4" />
				</Button>
			}
		/>
	);
}
