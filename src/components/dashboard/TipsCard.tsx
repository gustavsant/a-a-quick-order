import { useMemo, useState } from "react";
import { HandCoins, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatBRL, monthKey } from "@/lib/format";
import { useTips } from "@/lib/queries";

/** "2026-12" → "Dezembro de 2026" (ou "dez. 2026" no formato curto). */
function monthLabel(k: string, short = false) {
  const [y, m] = k.split("-").map(Number);
  const d = new Date(y, m - 1, 1);
  if (short) {
    const mon = d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
    return `${mon}/${y}`;
  }
  const s = d.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function addMonths(k: string, n: number) {
  const [y, m] = k.split("-").map(Number);
  return monthKey(new Date(y, m - 1 + n, 1));
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Gorjetas: soma da taxa de serviço de quem aceitou pagar, num período
 * escolhido por mês, com o detalhe mês a mês.
 */
export function TipsCard() {
  const cur = monthKey();
  const [from, setFrom] = useState(cur);
  const [to, setTo] = useState(cur);
  const { data, isFetching } = useTips(from, to);

  const presets = [
    { label: "Este mês", from: cur, to: cur },
    { label: "Mês passado", from: addMonths(cur, -1), to: addMonths(cur, -1) },
    { label: "Últimos 3 meses", from: addMonths(cur, -2), to: cur },
    { label: "Este ano", from: `${cur.slice(0, 4)}-01`, to: cur },
  ];

  // meses para escolher: desde a primeira conta paga (ou 12 meses), do mais novo ao mais antigo
  const options = useMemo(() => {
    const first = [data?.firstMonth ?? cur, addMonths(cur, -11), from, to].sort()[0];
    const list: string[] = [];
    for (let k = cur; k >= first && list.length < 240; k = addMonths(k, -1)) list.push(k);
    return list;
  }, [data?.firstMonth, cur, from, to]);

  const total = (data?.accepted ?? 0) + (data?.declined ?? 0);
  const rate = total ? Math.round(((data?.accepted ?? 0) / total) * 100) : 0;
  const period =
    from === to ? monthLabel(from) : `${monthLabel(from, true)} a ${monthLabel(to, true)}`;

  return (
    <Card
      role="region"
      aria-label="Gorjetas"
      className="mb-4 lg:mb-6 border-0 shadow-[var(--shadow-md)]"
    >
      <CardHeader className="pb-3 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="font-display text-2xl flex items-center gap-2.5">
            <HandCoins className="h-5 w-5 text-[color:var(--gold)]" /> Gorjetas
          </CardTitle>
          <p className="text-sm text-muted-foreground mt-1">
            Taxa de serviço de quem aceitou pagar, no mês em que a conta foi paga.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 w-full lg:w-auto">
          <div>
            <Label className="text-xs text-muted-foreground">De</Label>
            <Select
              value={from}
              onValueChange={(v) => {
                setFrom(v);
                if (v > to) setTo(v);
              }}
            >
              <SelectTrigger className="h-10 mt-1 lg:w-48" aria-label="Gorjetas de">
                <SelectValue>
                  <MonthValue k={from} />
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {options.map((k) => (
                  <SelectItem key={k} value={k}>
                    {monthLabel(k)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Até</Label>
            <Select
              value={to}
              onValueChange={(v) => {
                setTo(v);
                if (v < from) setFrom(v);
              }}
            >
              <SelectTrigger className="h-10 mt-1 lg:w-48" aria-label="Gorjetas até">
                <SelectValue>
                  <MonthValue k={to} />
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {options.map((k) => (
                  <SelectItem key={k} value={k}>
                    {monthLabel(k)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => {
            const active = p.from === from && p.to === to;
            return (
              <Button
                key={p.label}
                type="button"
                size="sm"
                variant={active ? "default" : "outline"}
                aria-pressed={active}
                onClick={() => {
                  setFrom(p.from);
                  setTo(p.to);
                }}
              >
                {p.label}
              </Button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 lg:gap-4">
          <div
            className="rounded-sm p-5 text-white flex flex-col justify-between gap-3"
            style={{ background: "var(--gradient-hero)" }}
          >
            <div className="eyebrow !text-[color:var(--gold)] flex items-center gap-2">
              Gorjetas · {period}
              {isFetching && <Loader2 className="h-3 w-3 animate-spin" />}
            </div>
            <div
              className="font-display text-5xl leading-none tabular-nums"
              data-testid="tips-total"
            >
              {formatBRL(data?.tips ?? 0)}
            </div>
            <div className="text-sm text-white/75">
              {total
                ? `${plural(data?.accepted ?? 0, "conta aceitou", "contas aceitaram")} de ${plural(total, "paga", "pagas")} (${rate}%)`
                : "Nenhuma conta paga no período"}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Mini label="Aceitaram" value={String(data?.accepted ?? 0)} sub="pagaram a taxa" />
            <Mini label="Recusaram" value={String(data?.declined ?? 0)} sub="fecharam sem taxa" />
            <Mini label="Consumo base" value={formatBRL(data?.base ?? 0)} sub="de quem aceitou" />
            <Mini
              label="Média por conta"
              value={formatBRL(data?.accepted ? (data.tips ?? 0) / data.accepted : 0)}
              sub="de gorjeta"
            />
          </div>

          <div className="rounded-sm border p-4">
            <div className="eyebrow mb-2">Por forma de pagamento</div>
            {data?.byPayment.length ? (
              <ul className="divide-y divide-border">
                {data.byPayment.map((p) => (
                  <li key={p.name} className="py-2 flex items-baseline justify-between gap-2">
                    <span className="text-sm">
                      {p.name}{" "}
                      <span className="text-xs text-muted-foreground">
                        · {plural(p.count, "conta", "contas")}
                      </span>
                    </span>
                    <span className="font-medium tabular-nums">{formatBRL(p.tips)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground py-2">Sem gorjetas no período.</p>
            )}
          </div>
        </div>

        {data && data.byMonth.length > 1 && (
          <div>
            <div className="flex items-center gap-3 mb-1">
              <span className="eyebrow">Mês a mês</span>
              <span className="h-px flex-1 bg-border" />
            </div>
            <ul className="divide-y divide-border" aria-label="Gorjetas mês a mês">
              {data.byMonth.map((m) => (
                <li key={m.month} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium">{monthLabel(m.month)}</div>
                    <div className="text-xs text-muted-foreground">
                      {m.accepted + m.declined
                        ? `${plural(m.accepted, "aceitou", "aceitaram")} · ${plural(m.declined, "recusou", "recusaram")}`
                        : "Sem contas pagas"}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`font-display text-xl tabular-nums ${m.tips ? "text-primary" : "text-muted-foreground"}`}
                    >
                      {formatBRL(m.tips)}
                    </div>
                    {m.base > 0 && (
                      <div className="text-[11px] text-muted-foreground tabular-nums">
                        sobre {formatBRL(m.base)}
                      </div>
                    )}
                  </div>
                </li>
              ))}
              <li className="py-2.5 flex items-center justify-between gap-3 font-semibold">
                <span>Total do período</span>
                <span className="font-display text-xl tabular-nums">{formatBRL(data.tips)}</span>
              </li>
            </ul>
          </div>
        )}

        {!!data?.unknown && (
          <p className="text-xs text-muted-foreground">
            {plural(data.unknown, "conta paga", "contas pagas")} antes de existir a taxa de serviço
            no sistema não {data.unknown === 1 ? "entra" : "entram"} nessa conta.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/** No celular o mês vai curto ("Dez/2026") para caber no seletor. */
function MonthValue({ k }: { k: string }) {
  const short = monthLabel(k, true);
  return (
    <>
      <span className="lg:hidden">{short.charAt(0).toUpperCase() + short.slice(1)}</span>
      <span className="hidden lg:inline">{monthLabel(k)}</span>
    </>
  );
}

function Mini({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-sm border p-3 lg:p-4 flex flex-col justify-between">
      <div className="eyebrow !text-[0.625rem]">{label}</div>
      <div className="font-display text-2xl lg:text-3xl mt-1 leading-tight tabular-nums">
        {value}
      </div>
      <div className="text-[11px] text-muted-foreground">{sub}</div>
    </div>
  );
}
