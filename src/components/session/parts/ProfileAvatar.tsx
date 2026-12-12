import { cn } from "@/utils/functions/helpers.ts";

import type { SidebarProfile } from "@/components/ui/sidebar/utils/utils.ts";
import type { ReactNode } from "react";

type ProfileAvatarProps = { profile: SidebarProfile; size?: number; ring?: boolean; className?: string };

/**
 * Round profile avatar: Mincho glyph on an oklch gradient from the profile's hue,
 * with a KIDS tag for kids profiles (RC-12's `_G`).
 *
 * @example
 * ```tsx
 * <ProfileAvatar profile={profile} size={32} />
 * ```
 */
export default function ProfileAvatar({ profile, size = 40, ring = false, className }: ProfileAvatarProps): ReactNode {
	return (
		<span
			aria-hidden
			className={cn(
				"relative grid shrink-0 place-items-center rounded-full font-heading font-bold text-white shadow-[inset_0_-6px_14px_rgba(0,0,0,.22)]",
				ring && "ring-2 ring-background ring-offset-2 ring-offset-primary",
				className,
			)}
			style={{
				width: size,
				height: size,
				fontSize: size * 0.42,
				background: `linear-gradient(150deg, oklch(0.62 0.13 ${String(profile.hue)}), oklch(0.42 0.12 ${String(profile.hue + 20)}))`,
			}}
		>
			{profile.glyph}
			{profile.kids === true && (
				<span
					className="absolute -right-0.5 -bottom-0.5 grid place-items-center rounded-full bg-background px-1 font-sans leading-3.5 font-bold text-foreground ring-1 ring-border"
					style={{ fontSize: Math.max(8, size * 0.16) }}
				>
					KIDS
				</span>
			)}
		</span>
	);
}
