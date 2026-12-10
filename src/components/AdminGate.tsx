import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { lockAdmin } from "@/lib/admin";
import { api, errorMessage } from "@/lib/api";
import { useAdmin } from "@/lib/queries";
import { cn } from "@/lib/utils";

/** Parado por 5 min com o Dashboard aberto: bloqueia sozinho. */
const IDLE_MS = 5 * 60_000;
/** Em uso: avisa o servidor de vez em quando (lá o acesso vence com 15 min sem pedidos). */
const PING_MS = 4 * 60_000;
const ACTIVITY = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"];

/** telas liberadas abertas agora (Dashboard, Backup) */
let openGates = 0;

/** Enquanto liberado: bloqueia ao sair da tela, ao fechar/recarregar a página e após 5 min parado. */
function useAutoLock(active: boolean) {
  const qc = useQueryClient();

  useEffect(() => {
    if (!active) return;
    openGates++;
    return () => {
      openGates--;
      // no modo de desenvolvimento o React desmonta e monta de novo na hora: só bloqueia se saiu mesmo
      setTimeout(() => {
        if (openGates === 0) void lockAdmin(qc);
      }, 0);
    };
  }, [active, qc]);

  useEffect(() => {
    if (!active) return;
    let last = Date.now();
    let pinged = Date.now();
    const bump = () => {
      last = Date.now();
    };
    const check = () => {
      const now = Date.now();
      if (now - last > IDLE_MS) return void lockAdmin(qc);
      if (now - pinged > PING_MS && document.visibilityState === "visible") {
        pinged = now;
        void qc.invalidateQueries({ queryKey: ["admin"] });
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    const onHide = () => {
      navigator.sendBeacon?.("/api/admin/logout");
    };
    for (const e of ACTIVITY) window.addEventListener(e, bump, { capture: true, passive: true });
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pagehide", onHide);
    const timer = setInterval(check, 15_000);
    return () => {
      for (const e of ACTIVITY) window.removeEventListener(e, bump, { capture: true });
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pagehide", onHide);
      clearInterval(timer);
    };
  }, [active, qc]);
}

// No computador (o PC do caixa é de todos), campo de texto com bolinhas: assim o navegador
// não oferece para "salvar a senha". No celular fica o campo de senha normal, que o teclado
// não memoriza.
const maskWithCss =
  typeof window !== "undefined" &&
  typeof CSS !== "undefined" &&
  !!CSS.supports?.("-webkit-text-security", "disc") &&
  !window.matchMedia?.("(pointer: coarse)").matches;

/** Campo de senha com botão de mostrar/esconder. */
export function SecretInput({ className, ...props }: Omit<React.ComponentProps<"input">, "type">) {
  const [show, setShow] = useState(false);
  const masked = !show && maskWithCss;
  return (
    <div className="relative">
      <Input
        {...props}
        type={show || maskWithCss ? "text" : "password"}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        className={cn("pr-11", masked && "[-webkit-text-security:disc]", className)}
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? "Esconder senha" : "Mostrar senha"}
        aria-pressed={show}
        className="absolute right-0 top-0 h-full w-11 flex items-center justify-center rounded-r-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

const TEXTS = {
  dashboard: {
    title: "Dashboard protegido",
    desc: "Digite a senha do administrador para ver as vendas e as gorjetas.",
  },
  backup: {
    title: "Backup protegido",
    desc: "Digite a senha do administrador para baixar ou restaurar o backup.",
  },
};

function AdminLogin({ what }: { what: keyof typeof TEXTS }) {
  const qc = useQueryClient();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!password.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api("/api/admin/login", { method: "POST", body: { password } });
      await qc.invalidateQueries({ queryKey: ["admin"] });
    } catch (err) {
      setError(errorMessage(err));
      setPassword("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="border-0 shadow-[var(--shadow-md)] max-w-md mx-auto mt-2 lg:mt-8">
      <CardContent className="p-6 lg:p-8 text-center">
        <div className="mx-auto mb-3 h-14 w-14 rounded-full bg-primary/10 text-primary flex items-center justify-center">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="font-display text-3xl leading-tight">{TEXTS[what].title}</h2>
        <p className="text-sm text-muted-foreground mt-1">{TEXTS[what].desc}</p>
        <form onSubmit={submit} className="mt-5 space-y-3 text-left">
          <SecretInput
            autoFocus
            value={password}
            maxLength={64}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Senha do administrador"
            aria-label="Senha do administrador"
            aria-invalid={!!error}
            className="h-12 text-base"
          />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full h-12" disabled={!password.trim() || busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Entrar"}
          </Button>
        </form>
        <p className="text-xs text-muted-foreground mt-4">
          Esqueceu a senha? Veja “Senha do administrador” no manual do sistema (README).
        </p>
      </CardContent>
    </Card>
  );
}

/**
 * Mostra o conteúdo só para o administrador quando há senha definida (Dashboard, backup).
 * Sem senha, mostra direto.
 */
export function AdminGate({
  what,
  children,
}: {
  what: keyof typeof TEXTS;
  children: React.ReactNode;
}) {
  const { data, isError, refetch, isFetching } = useAdmin();
  const open = !!data && (!data.enabled || data.unlocked);
  useAutoLock(!!data?.enabled && open);

  if (!data)
    return (
      <div className="py-16 text-center text-sm text-muted-foreground">
        {isError ? (
          <>
            Não foi possível falar com o servidor.{" "}
            <Button variant="link" className="px-1" onClick={() => refetch()} disabled={isFetching}>
              Tentar de novo
            </Button>
          </>
        ) : (
          <Loader2 className="h-6 w-6 animate-spin mx-auto" />
        )}
      </div>
    );
  if (!open) return <AdminLogin what={what} />;
  return <>{children}</>;
}

/** Botão "Bloquear" (só aparece com senha definida e liberado). */
export function LockButton({ className }: { className?: string }) {
  const { data } = useAdmin();
  const qc = useQueryClient();
  if (!data?.enabled || !data.unlocked) return null;
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={className}
      onClick={() => void lockAdmin(qc)}
    >
      <Lock className="h-4 w-4 mr-1" /> Bloquear
    </Button>
  );
}
