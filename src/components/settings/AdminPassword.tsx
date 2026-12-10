import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { KeyRound, Loader2, Lock, ShieldCheck, Unlock } from "lucide-react";
import { toast } from "sonner";
import { SecretInput } from "@/components/AdminGate";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { api, errorMessage } from "@/lib/api";
import { useAdmin } from "@/lib/queries";

const MIN = 4;

/** Criar a senha do administrador ou, com a senha atual, trocar/remover. */
export function AdminPasswordForm({ onDone }: { onDone?: () => void }) {
  const qc = useQueryClient();
  const { data } = useAdmin();
  const enabled = !!data?.enabled;
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const short = next.length > 0 && next.trim().length < MIN;
  const mismatch = repeat.length > 0 && next !== repeat;
  const needCurrent = enabled && !current.trim();
  const canSave = next.trim().length >= MIN && next === repeat && !needCurrent && !busy;

  async function submit(password: string | null) {
    setBusy(password === null ? "remove" : "save");
    setError(null);
    try {
      await api("/api/admin/password", {
        method: "PUT",
        body: { current: enabled ? current : undefined, password },
      });
      setCurrent("");
      setNext("");
      setRepeat("");
      // a senha mudou: todos os aparelhos (este também) precisam digitar de novo
      await qc.invalidateQueries({ queryKey: ["admin"] });
      qc.removeQueries({ queryKey: ["stats"] });
      toast.success(
        password === null
          ? "Senha removida. O Dashboard abre sem senha."
          : enabled
            ? "Senha trocada. Use a nova senha para abrir o Dashboard."
            : "Senha criada. O Dashboard e o backup agora pedem a senha.",
      );
      onDone?.();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (canSave) void submit(next);
      }}
    >
      {enabled && (
        <div>
          <Label htmlFor="admin-current">Senha atual</Label>
          <SecretInput
            id="admin-current"
            value={current}
            maxLength={64}
            onChange={(e) => setCurrent(e.target.value)}
            className="mt-1 h-10"
          />
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <Label htmlFor="admin-next">{enabled ? "Nova senha" : "Senha"}</Label>
          <SecretInput
            id="admin-next"
            value={next}
            maxLength={64}
            onChange={(e) => setNext(e.target.value)}
            aria-describedby="admin-next-hint"
            aria-invalid={short}
            className="mt-1 h-10"
          />
        </div>
        <div>
          <Label htmlFor="admin-repeat">Repita a senha</Label>
          <SecretInput
            id="admin-repeat"
            value={repeat}
            maxLength={64}
            onChange={(e) => setRepeat(e.target.value)}
            aria-invalid={mismatch}
            className="mt-1 h-10"
          />
        </div>
      </div>
      <p
        id="admin-next-hint"
        className={`text-xs ${short || mismatch ? "text-destructive" : "text-muted-foreground"}`}
      >
        {short
          ? `Use pelo menos ${MIN} caracteres.`
          : mismatch
            ? "As duas senhas estão diferentes."
            : `Pelo menos ${MIN} caracteres (letras e/ou números). Não use o PIN dos celulares.`}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!canSave}>
          {busy === "save" ? (
            <Loader2 className="h-4 w-4 mr-1 animate-spin" />
          ) : (
            <KeyRound className="h-4 w-4 mr-1" />
          )}
          {enabled ? "Trocar senha" : "Criar senha"}
        </Button>
        {enabled && (
          <Button
            type="button"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            disabled={needCurrent || !!busy}
            onClick={() => void submit(null)}
          >
            {busy === "remove" && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
            Remover senha
          </Button>
        )}
      </div>
      {enabled && needCurrent && (
        <p className="text-xs text-muted-foreground">
          Para trocar ou remover, digite primeiro a senha atual.
        </p>
      )}
    </form>
  );
}

/** Configurações → Aparelhos → Senha do administrador. */
export function AdminPasswordSettings() {
  const { data } = useAdmin();
  if (!data) return <div className="text-sm text-muted-foreground">Carregando…</div>;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] gap-6">
      <div className="space-y-4 min-w-0">
        <div className="flex items-start gap-2 text-sm">
          {data.enabled ? (
            <>
              <Lock className="h-4 w-4 mt-0.5 shrink-0 text-[color:var(--success)]" />
              <span>
                Senha ativa — o <strong>Dashboard</strong> e o <strong>backup</strong> pedem a senha
                em todos os aparelhos, inclusive neste computador.
              </span>
            </>
          ) : (
            <>
              <Unlock className="h-4 w-4 mt-0.5 shrink-0 text-orange-500" />
              <span>
                Sem senha — qualquer pessoa usando o sistema vê o Dashboard, com as vendas e as
                gorjetas.
              </span>
            </>
          )}
        </div>
        <AdminPasswordForm />
      </div>
      <div className="self-start rounded-sm bg-muted/60 p-4 text-sm">
        <div className="font-medium mb-2">Como funciona</div>
        <ul className="text-muted-foreground space-y-1.5 list-disc pl-4">
          <li>
            Depois de digitar a senha, o Dashboard bloqueia sozinho ao sair dele, ao fechar a página
            ou após 5 minutos sem mexer.
          </li>
          <li>Abrir e fechar comandas e marcar os 10% continuam livres para a equipe.</li>
          <li>Esqueceu a senha? Veja “Senha do administrador” no manual do sistema (README).</li>
        </ul>
      </div>
    </div>
  );
}

/** Botão no Dashboard para criar a senha (some quando já existe uma). */
export function ProtectDashboardButton() {
  const { data } = useAdmin();
  const [open, setOpen] = useState(false);
  if (!data || data.enabled) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <ShieldCheck className="h-4 w-4 mr-1" /> Proteger com senha
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Senha do administrador</DialogTitle>
          <DialogDescription>
            Com a senha, o Dashboard e o backup só abrem para quem souber — em todos os aparelhos,
            inclusive no computador do caixa.
          </DialogDescription>
        </DialogHeader>
        <AdminPasswordForm onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
