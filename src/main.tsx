import React from "react";
import ReactDOM from "react-dom/client";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { FLOATING_WINDOW } from "./lib/floatingPlayback";
import { initializeCacheMedia } from "./lib/cacheMedia";

const root = ReactDOM.createRoot(document.getElementById("root") as HTMLElement);
const desktop = isTauri();
const floating = desktop && getCurrentWindow().label === FLOATING_WINDOW;
const loadFloatingPage = () => import("./components/FloatingPlayer");
const loadMainPage = () => import("./App");
const page = floating ? loadFloatingPage() : loadMainPage();
const media = desktop && !floating ? initializeCacheMedia().catch(console.error) : undefined;
void Promise.all([page, media]).then(([{ default: Page }]) => {
  root.render(<React.StrictMode><Page /></React.StrictMode>);
});
