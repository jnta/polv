import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/colors_and_type.css";
import "./styles/app.css";
import "./styles/nodes.css";
import App from "./App";

const root = document.getElementById("root");
if (!root) throw new Error("Elemento root não encontrado.");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
