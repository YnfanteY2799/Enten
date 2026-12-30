import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useNavigate } from "react-router";

import type { BackupTrouble } from "@/api/Backup/index.ts";

/**
 * Says when an automatic backup did not go well (`enten:backup-looked`), wherever the user is. The backend sends `news` once, until it is well
 * again; Settings → General keeps saying it.
 *
 * @example
 * ```tsx
 * <BackupTroubleToast />
 * ```
 */
export default function BackupTroubleToast(): null {
	// Hooks
	const t = useT();
	const navigate = useNavigate();

	useTauriEvent<{ news: BackupTrouble["kind"] | null }>("enten:backup-looked", ({ news }) => {
		if (!news) return;
		showToast({
			key: "backup-trouble",
			tone: "error",
			text: t(`settings.backup.toast.${news}`),
			action: { label: t("settings.backup.toast.see"), run: (): void => void navigate("/Settings?g=general") },
		});
	});

	return null;
}
