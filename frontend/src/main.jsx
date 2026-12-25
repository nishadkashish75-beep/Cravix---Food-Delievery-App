import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./index.css";
window.gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
};
const origError = console.error;
console.error = (...args) => {
  origError.apply(console, args);
  const msg = args.map((a) => String(a)).join(" ");
  if (msg.includes("OverQuotaMapError") || msg.includes("QuotaExceededError")) {
    window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
  }
};
window.addEventListener("unhandledrejection", (event) => {
  const reason = event?.reason;
  if (
    reason &&
    typeof reason === "object" &&
    (reason.name === "AbortError" || reason.code === "aborted")
  ) {
    event.preventDefault();
  }
});
createRoot(document.getElementById("root")).render(<App />);
