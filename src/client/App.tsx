import { Component, Suspense, lazy, type ErrorInfo, type ReactNode } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router";
import { AlertTriangle, RefreshCw, Trophy } from "@/components/ui/icons";
import { AppShell } from "@/modules/shell";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { FirstPaint } from "@/modules/season";
import { t } from "@/lib/i18n";
import { useSlipstreamStore } from "@/store/useSlipstreamStore";

// Route screens load on demand. Each module exposes them from its pages.ts entry.
const SeasonOverviewPage = lazy(() => import("@/modules/season/pages").then((m) => ({ default: m.SeasonOverviewPage })));
const RaceExplorerPage = lazy(() => import("@/modules/race/pages").then((m) => ({ default: m.RaceExplorerPage })));
const TelemetryLabPage = lazy(() => import("@/modules/telemetry/pages").then((m) => ({ default: m.TelemetryLabPage })));
const ComparePage = lazy(() => import("@/modules/compare/pages").then((m) => ({ default: m.ComparePage })));
const WorldAtlasPage = lazy(() => import("@/modules/atlas/pages").then((m) => ({ default: m.WorldAtlasPage })));
const NightFlight3DPage = lazy(() => import("@/pages/NightFlight3DPage"));
const ConstructorPage = lazy(() => import("@/modules/constructors/pages").then((m) => ({ default: m.ConstructorPage })));
const DriverDossierPage = lazy(() => import("@/modules/drivers/pages").then((m) => ({ default: m.DriverDossierPage })));
const RadioArchivePage = lazy(() => import("@/modules/radio/pages").then((m) => ({ default: m.RadioArchivePage })));

interface ErrorBoundaryProps {
  children: ReactNode;
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[Slipstream] Pit-wall render error:", error, info.componentStack);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      const locale = useSlipstreamStore.getState().language;
      const errorMessage = this.state.error?.name === "NotFoundError"
        ? t("app.error.layout", locale)
        : t("app.error.generic", locale);

      return (
        <Card className="mx-auto my-10 max-w-xl border-red-500/25">
          <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full border border-red-500/30 bg-red-500/12 text-red-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-red-400">
                {t("app.error.eyebrow", locale)}
              </p>
              <h2 className="font-display text-lg font-semibold text-white">
                {t("app.error.title", locale)}
              </h2>
              <p className="max-w-md break-words font-mono text-xs text-zinc-400">
                {errorMessage}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <Button type="button" onClick={() => window.location.reload()}>
                <RefreshCw className="h-3.5 w-3.5" />
                {t("app.error.reload", locale)}
              </Button>
              <Link
                to="/2026"
                onClick={this.handleReset}
                className={buttonVariants({ variant: "secondary" })}
              >
                <Trophy className="h-3.5 w-3.5 text-amber-400" />
                {t("app.error.return", locale)}
              </Link>
            </div>
          </CardContent>
        </Card>
      );
    }

    return this.props.children;
  }
}

function PageFallback() {
  const season = useLocation().pathname.match(/^\/(\d{4})?$/);
  const header = <Skeleton className="h-24 w-full" />;
  return (
    <div className="space-y-4">
      {season ? <FirstPaint year={Number(season[1] ?? 2026)} fallback={header} /> : header}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
      <Skeleton className="h-96 w-full" />
    </div>
  );
}

export function App() {
  const location = useLocation();

  return (
    <AppShell>
      <ErrorBoundary resetKey={`${location.pathname}${location.search}`}>
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/" element={<><FirstPaint year={2026} /><Navigate to="/2026" replace /></>} />
            <Route path="/compare" element={<ComparePage />} />
            <Route path="/atlas" element={<WorldAtlasPage />} />
            <Route path="/radio" element={<RadioArchivePage />} />
            <Route path="/night-flight" element={<NightFlight3DPage />} />
            <Route path="/constructors" element={<ConstructorPage />} />
            <Route path="/constructors/:constructorId" element={<ConstructorPage />} />
            <Route path="/drivers/:driverId" element={<DriverDossierPage />} />
            <Route path="/:year" element={<SeasonOverviewPage />} />
            <Route path="/:year/race/:round" element={<RaceExplorerPage />} />
            <Route path="/:year/race/:round/telemetry" element={<TelemetryLabPage />} />
            <Route path="/:year/race/:round/3d" element={<NightFlight3DPage />} />
            <Route path="*" element={<Navigate to="/2026" replace />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </AppShell>
  );
}

export default App;
