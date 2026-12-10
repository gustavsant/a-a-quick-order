import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import "@fontsource-variable/inter";
import "@fontsource-variable/cormorant-garamond";
import "./styles.css";
import { Toaster } from "@/components/ui/sonner";
import { Gate } from "@/components/Gate";
import { PrintLanguageProvider } from "@/components/PrintLanguage";
import { ApiError } from "@/lib/api";
import { getRouter } from "./router";

const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error) => {
      // PIN trocado/removido no servidor: volta para a tela de PIN
      if (error instanceof ApiError && error.status === 401) {
        void queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      }
      // acesso de administrador venceu ou a senha foi trocada: volta para a tela de senha
      if (
        error instanceof ApiError &&
        error.status === 403 &&
        (error.data as { code?: string } | undefined)?.code === "admin"
      ) {
        void queryClient.invalidateQueries({ queryKey: ["admin"] });
      }
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, error) =>
        !(error instanceof ApiError && error.status < 500 && error.status > 0) && count < 3,
      refetchOnWindowFocus: true,
    },
  },
});

const router = getRouter();

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Gate>
        <PrintLanguageProvider>
          <RouterProvider router={router} />
        </PrintLanguageProvider>
      </Gate>
      <Toaster richColors position="top-center" />
    </QueryClientProvider>
  </StrictMode>,
);
