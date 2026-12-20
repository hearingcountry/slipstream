import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SlipstreamFavicon } from "@/components/brand/BrandFavicon";
import { App } from "./App";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <TooltipProvider>
        <SlipstreamFavicon />
        <App />
      </TooltipProvider>
    </BrowserRouter>
  </StrictMode>,
);
