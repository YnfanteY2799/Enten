import { createRoot } from "react-dom/client";
import React from "react";
import App from "./App";
import { installDropGuard } from "@/utils/hooks/useFileDrop.ts";
import { installVisitWatch } from "@/stores/visitStore.ts";
import "@/css/app.css";

installDropGuard();
installVisitWatch();

createRoot(document.getElementById("root") as HTMLElement).render(
	<React.StrictMode>
		<App />
	</React.StrictMode>,
);
