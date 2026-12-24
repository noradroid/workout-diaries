import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { NATIVE } from "./lib/backend";
import "./styles.css";

const start = () => createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
if (NATIVE) import("./lib/native").then((n) => n.initNative()).catch(console.error).then(start);
else start();
