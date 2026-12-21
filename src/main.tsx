import { createRoot } from "react-dom/client";
import React from "react";
import App from "./App";
import { installDropGuard } from "@/utils/hooks/useFileDrop.ts";
import "@/css/app.css";

installDropGuard();

createRoot(document.getElementById("root") as HTMLElement).render(
	<React.StrictMode>
		<App />
	</React.StrictMode>,
);
