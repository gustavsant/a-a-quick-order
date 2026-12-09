import { useState } from "react";
import { HandCoins, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage } from "@/lib/api";
import { formatBRL, localDateKey } from "@/lib/format";
import { useOrderActions, useSettings, useTips } from "@/lib/queries";
import type { TipsBucket, TipsGroup, UnmarkedOrder } from "@/lib/types";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const pct = (n: number) => `${String(n).replace(".", ",")}%`;

function parseDay(k: string) {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function addDays(k: string, n: number) {
  const d = parseDay(k);
  d.setDate(d.getDate() + n);
  return localDateKey(d);
}
const daysBetween = (a: string, b: string) =>
  Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86_400_000) + 1;
/** "08/12" */
const dm = (k: string) => `${k.slice(8, 10)}/${k.slice(5, 7)}`;

function bucketLabel(b: TipsBucket, group: TipsGroup) {
  const d = parseDay(b.start);
  if (group === "day") {
    const wd = d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
    return `${wd.charAt(0).toUpperCase() + wd.slice(1)}, ${dm(b.start)}`;
  }
  if (group === "week") return b.start === b.end ? dm(b.start) : `${dm(b.start)} a ${dm(b.end)}`;
  const s = d.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const GROUPS: { value: TipsGroup; label: string; title: string }[] = [
  { value: "day", label: "Dia", title: "Por dia" },
  { value: "week", label: "Semana", title: "Por semana" },
  { value: "month", label: "Mês", title: "Por mês" },
];
/** acima disso, "por dia" vira uma lista longa demais */
const MAX_DAYS_BY_DAY = 92;

/**
 * Gorjetas: soma da taxa de serviço de quem pagou, num período, somada por
 * dia, semana ou mês. Contas antigas sem registro podem ser marcadas aqui.
 */
export function TipsCard() {
  const today = localDateKey();
  const monday = addDays(today, -((parseDay(today).getDay() + 6) % 7));
  const monthStart = `${today.slice(0, 7)}-01`;
  const lastMonthEnd = addDays(monthStart, -1);
  const lastMonthStart = `${lastMonthEnd.slice(0, 7)}-01`;
  const threeMonthsStart = (() => {
    const d = parseDay(monthStart);
    return localDateKey(new Date(d.getFullYear(), d.getMonth() - 2, 1));
  })();

  const presets: { label: string; from: string; to: string; group: TipsGroup }[] = [
    { label: "Hoje", from: today, to: today, group: "day" },
    { label: "Esta semana", from: monday, to: today, group: "day" },
    { label: "Este mês", from: monthStart, to: today, group: "week" },
    { label: "Mês passado", from: lastMonthStart, to: lastMonthEnd, group: "week" },
    { label: "Últimos 3 meses", from: threeMonthsStart, to: today, group: "month" },
    { label: "Este ano", from: `${today.slice(0, 4)}-01-01`, to: today, group: "month" },
  ];

  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [group, setGroup] = useState<TipsGroup>("week");
  const [marking, setMarking] = useState(false);
  const span = daysBetween(from, to);
  const effGroup: TipsGroup = group === "day" && span > MAX_DAYS_BY_DAY ? "week" : group;
  const { data, isFetching } = useTips(from, to, effGroup);

  const total = (data?.accepted ?? 0) + (data?.declined ?? 0);
  const rate = total ? Math.round(((data?.accepted ?? 0) / total) * 100) : 0;
  const preset = presets.find((p) => p.from === from && p.to === to);
  const period = preset
    ? preset.label
    : from === to
      ? dm(from)
      : `${dm(from)}/${from.slice(2, 4)} a ${dm(to)}/${to.slice(2, 4)}`;
  // a lista segue o que já chegou do servidor (troca junto com os números)
  const shown: TipsGroup = data?.group ?? effGroup;
  const groupTitle = GROUPS.find((g) => g.value === shown)!.title;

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
            Taxa de serviço de quem pagou, no dia em que a conta foi paga.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 w-full lg:w-auto">
          <div>
            <Label htmlFor="tips-from" className="text-xs text-muted-foreground">
              De
            </Label>
            <Input
              id="tips-from"
              type="date"
              className="h-10 mt-1 lg:w-44"
              aria-label="Gorjetas de"
              value={from}
              max={today}
              onChange={(e) => {
                const v = e.target.value;
                if (!v) return;
                setFrom(v);
                if (v > to) setTo(v);
              }}
            />
          </div>
          <div>
            <Label htmlFor="tips-to" className="text-xs text-muted-foreground">
              Até
            </Label>
            <Input
              id="tips-to"
              type="date"
              className="h-10 mt-1 lg:w-44"
              aria-label="Gorjetas até"
              value={to}
              onChange={(e) => {
                const v = e.target.value;
                if (!v) return;
                setTo(v);
                if (v < from) setFrom(v);
              }}
            />
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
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
                  setGroup(p.group);
                }}
              >
                {p.label}
              </Button>
            );
          })}
          <div
            role="radiogroup"
            aria-label="Somar gorjetas por"
            className="flex items-center gap-1 lg:ml-auto"
          >
            <span className="text-xs text-muted-foreground mr-1">Somar por</span>
            <div className="flex border border-border rounded-sm overflow-hidden">
              {GROUPS.map((g) => {
                const disabled = g.value === "day" && span > MAX_DAYS_BY_DAY;
                return (
                  <button
                    key={g.value}
                    type="button"
                    role="radio"
                    aria-checked={effGroup === g.value}
                    disabled={disabled}
                    title={disabled ? "Período longo demais para somar por dia" : undefined}
                    onClick={() => setGroup(g.value)}
                    className={`h-8 px-3 text-xs font-medium transition-colors disabled:opacity-40 ${effGroup === g.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    {g.label}
                  </button>
                );
              })}
            </div>
          </div>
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
                ? `${plural(data?.accepted ?? 0, "conta pagou", "contas pagaram")} a taxa, de ${plural(total, "paga", "pagas")} (${rate}%)`
                : "Nenhuma conta paga no período"}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Mini label="Pagaram" value={String(data?.accepted ?? 0)} sub="com a taxa" />
            <Mini label="Não pagaram" value={String(data?.declined ?? 0)} sub="fecharam sem taxa" />
            <Mini label="Consumo base" value={formatBRL(data?.base ?? 0)} sub="de quem pagou" />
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

        {!!data?.unknown && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-sm border border-[color:var(--warning)]/60 bg-[color:var(--warning)]/10 px-3 py-2.5 text-sm">
            <span>
              <strong>
                {plural(data.unknown, "conta paga", "contas pagas")} sem registro da taxa
              </strong>{" "}
              neste período (de antes de o sistema guardar isso). Marque quais pagaram os 10% para
              entrarem na soma.
            </span>
            <Button size="sm" variant="outline" onClick={() => setMarking(true)}>
              Marcar contas
            </Button>
          </div>
        )}

        {data && data.buckets.length > 1 && (
          <div>
            <div className="flex items-center gap-3 mb-1">
              <span className="eyebrow">{groupTitle}</span>
              <span className="h-px flex-1 bg-border" />
            </div>
            <ul
              className="divide-y divide-border"
              aria-label={`Gorjetas ${groupTitle.toLowerCase()}`}
            >
              {data.buckets.map((b) => (
                <li key={b.key} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium">{bucketLabel(b, shown)}</div>
                    <div className="text-xs text-muted-foreground">
                      {b.accepted + b.declined
                        ? `${plural(b.accepted, "pagou", "pagaram")} · ${plural(b.declined, "não pagou", "não pagaram")}`
                        : "Sem contas pagas"}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`font-display text-xl tabular-nums ${b.tips ? "text-primary" : "text-muted-foreground"}`}
                    >
                      {formatBRL(b.tips)}
                    </div>
                    {b.base > 0 && (
                      <div className="text-[11px] text-muted-foreground tabular-nums">
                        sobre {formatBRL(b.base)}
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
      </CardContent>
      <MarkDialog
        open={marking}
        onOpenChange={setMarking}
        orders={data?.unmarked ?? []}
        more={(data?.unknown ?? 0) - (data?.unmarked.length ?? 0)}
      />
    </Card>
  );
}

/** Contas antigas sem registro: marcar uma a uma ou todas de uma vez. */
function MarkDialog({
  open,
  onOpenChange,
  orders,
  more,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  orders: UnmarkedOrder[];
  more: number;
}) {
  const settings = useSettings();
  const actions = useOrderActions();
  const [busy, setBusy] = useState(false);
  const rate = settings.serviceRate || 10;

  async function mark(ids: string[], withFee: boolean) {
    if (!ids.length) return;
    setBusy(true);
    try {
      await actions.markService(ids, withFee ? rate : 0);
      if (ids.length > 1)
        toast.success(
          `${plural(ids.length, "conta marcada", "contas marcadas")} como ${withFee ? `pagas com ${pct(rate)}` : "sem taxa"}`,
        );
      if (ids.length >= orders.length && more <= 0) onOpenChange(false);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const all = orders.map((o) => o.id);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Contas sem registro da taxa</DialogTitle>
          <DialogDescription>
            Marque se o cliente pagou os {pct(rate)} de serviço. Dá para mudar depois na própria
            comanda.
          </DialogDescription>
        </DialogHeader>
        {orders.length ? (
          <>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy} onClick={() => mark(all, true)}>
                Todas pagaram {pct(rate)}
              </Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => mark(all, false)}>
                Nenhuma pagou
              </Button>
            </div>
            <ul className="divide-y divide-border max-h-[50vh] overflow-y-auto -mx-1 px-1">
              {orders.map((o) => (
                <li key={o.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium truncate">
                      #{o.number}
                      {o.customerName ? ` · ${o.customerName}` : ""}
                    </div>
                    <div className="text-xs text-muted-foreground tabular-nums">
                      {new Date(o.paidAt).toLocaleDateString("pt-BR")} · {formatBRL(o.total)} · taxa{" "}
                      {formatBRL(Math.round(o.total * rate) / 100)}
                    </div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => mark([o.id], true)}
                      aria-label={`Comanda #${o.number} pagou a taxa`}
                    >
                      Pagou
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => mark([o.id], false)}
                      aria-label={`Comanda #${o.number} não pagou a taxa`}
                    >
                      Não
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            {more > 0 && (
              <p className="text-xs text-muted-foreground">
                E mais {more}: elas aparecem aqui depois que estas forem marcadas.
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground py-4">Todas as contas foram marcadas.</p>
        )}
      </DialogContent>
    </Dialog>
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
