import { motion } from "framer-motion";
import { Suspense, useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router";
import { ErrorBoundary } from "@/components/feedback/ErrorBoundary";
import { AppSidebar } from "@/components/navigation/AppSidebar";
import { CommandPalette } from "@/components/navigation/CommandPalette";
import { FirstLoginHelpSpotlight } from "@/components/navigation/FirstLoginHelpSpotlight";
import { TopBar } from "@/components/navigation/TopBar";
import { LoadingState } from "@/components/shared/StateBlocks";
import { AssistantDrawer } from "@/features/assistant/AssistantDrawer";
import { GlobalCreateHost } from "@/features/guided/GlobalCreateHost";

export function AppLayout() {
  const location = useLocation();
  const mainRef = useRef<HTMLElement | null>(null);
  const isFullBleedCanvas =
    location.pathname.includes("/builder") || location.pathname.startsWith("/assistant");

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [location.pathname]);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      <AppSidebar />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <TopBar />
        <main ref={mainRef} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          <div
            className={
              isFullBleedCanvas
                ? "h-full min-h-[560px] p-3 lg:p-4"
                : "mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-8"
            }
          >
            <ErrorBoundary>
              <Suspense fallback={<LoadingState rows={6} />}>
                <motion.div
                  key={location.pathname}
                  initial={{ opacity: 0.94, y: 2 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.14 }}
                  className={isFullBleedCanvas ? "h-full" : undefined}
                >
                  <Outlet />
                </motion.div>
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>
      <CommandPalette />
      <AssistantDrawer />
      <GlobalCreateHost />
      <FirstLoginHelpSpotlight />
    </div>
  );
}
