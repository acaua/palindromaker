import { createContext, use } from "react";
import type { ReactNode } from "react";

import type { AppEnvironment } from "@/lib/app-environment";

const AppEnvironmentContext = createContext<AppEnvironment | null>(null);

export const AppEnvironmentProvider = ({
  environment,
  children,
}: {
  environment: AppEnvironment;
  children: ReactNode;
}) => <AppEnvironmentContext value={environment}>{children}</AppEnvironmentContext>;

// the environment App opened; a component outside the provider is a wiring
// bug, not a case to paper over with a lazily bound global
export const useAppEnvironment = (): AppEnvironment => {
  const environment = use(AppEnvironmentContext);
  if (!environment) throw new Error("useAppEnvironment used outside AppEnvironmentProvider");
  return environment;
};
