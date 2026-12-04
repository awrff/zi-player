import React from "react";
import ReactDOM from "react-dom/client";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { FLOATING_WINDOW } from "./lib/floatingPlayback";

const root = ReactDOM.createRoot(document.getElementById("root") as HTMLElement);
const page = isTauri() && getCurrentWindow().label === FLOATING_WINDOW
  ? import("./components/FloatingPlayer")
  : import("./App");
void page.then(({ default: Page }) => {
  root.render(<React.StrictMode><Page /></React.StrictMode>);
});
