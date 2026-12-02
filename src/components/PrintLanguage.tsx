import { createContext, useCallback, useContext, useRef, useState } from "react";
import { Languages } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { BillLang } from "@/lib/types";

type Ask = (label?: string) => Promise<BillLang | null>;

const AskContext = createContext<Ask>(async () => "pt");

/** Pergunta em qual idioma imprimir a conferência. `null` = desistiu. */
export const useAskBillLanguage = () => useContext(AskContext);

const LANGS: { lang: BillLang; label: string; hint: string }[] = [
  { lang: "pt", label: "Português", hint: "Conferência" },
  { lang: "en", label: "English", hint: "Bill" },
];

export function PrintLanguageProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState<{ label?: string } | null>(null);
  const resolver = useRef<((l: BillLang | null) => void) | null>(null);

  const ask = useCallback<Ask>((label) => {
    resolver.current?.(null); // pedido anterior sem resposta
    return new Promise((resolve) => {
      resolver.current = resolve;
      setOpen({ label });
    });
  }, []);

  const answer = (l: BillLang | null) => {
    resolver.current?.(l);
    resolver.current = null;
    setOpen(null);
  };

  return (
    <AskContext.Provider value={ask}>
      {children}
      <Dialog open={!!open} onOpenChange={(v) => !v && answer(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display text-3xl font-semibold flex items-center gap-2.5">
              <Languages className="h-6 w-6 text-[color:var(--gold)]" /> Imprimir conferência
            </DialogTitle>
            <DialogDescription>
              {open?.label ? `${open.label} · ` : ""}Em qual idioma?
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            {LANGS.map((l, i) => (
              <Button
                key={l.lang}
                variant={i === 0 ? "default" : "outline"}
                className="h-20 flex-col gap-1"
                autoFocus={i === 0}
                onClick={() => answer(l.lang)}
              >
                <span className="font-display text-2xl normal-case tracking-normal">{l.label}</span>
                <span className="text-[0.625rem] opacity-70">{l.hint}</span>
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </AskContext.Provider>
  );
}
