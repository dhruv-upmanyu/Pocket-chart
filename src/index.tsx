import "./index.css";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { applyTheme } from "./lib/theme";

applyTheme();

// A page restored by Back/Forward is a frozen copy: it may show records of someone who has since signed out
window.addEventListener("pageshow", (event) => {
  if (!event.persisted) return;
  document.body.style.visibility = "hidden";
  window.location.reload();
});

createRoot(document.getElementById("root")!).render(<App />);
