import { useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  Clock,
  Download,
  PackageX,
  Scale,
  Search,
  Sparkles,
  Table2,
  BarChart3,
  TrendingDown,
  TrendingUp,
  Trophy,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatBRL, normalizeText } from "@/lib/format";
import type { Insights, ProductInsight } from "@/lib/types";

/* Cores: uma série por gráfico, no vinho da marca; o resto (contexto) em cinza. */
const ACCENT = "var(--chart-1)";
const CONTEXT = "oklch(0.72 0.014 70)";

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // segunda a domingo

const pctFmt = (n: number) =>
  `${n.toLocaleString("pt-BR", { maximumFractionDigits: n < 10 ? 1 : 0 })}%`;
const compact = (n: number) =>
  n >= 10_000
    ? new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(n)
    : n.toLocaleString("pt-BR");
const shortDate = (k: string) => `${k.slice(8, 10)}/${k.slice(5, 7)}`;
const plural = (n: number, one: string, many: string) =>
  `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;

/** Variação em % (undefined quando não há base para comparar). */
function change(cur: number, prev: number): number | undefined {
  if (!prev) return undefined;
  return ((cur - prev) / prev) * 100;
}

/* ------------------------------------------------------------------ KPIs */

/** Seta + sinal + cor: nunca só a cor. Para cima é bom em todos os números daqui. */
export function Delta({ value, className = "" }: { value?: number; className?: string }) {
  if (value === undefined) return null;
  const up = value >= 0.5;
  const down = value <= -0.5;
  const Icon = up ? ArrowUpRight : down ? ArrowDownRight : null;
  const tone = up
    ? "text-[color:var(--success)]"
    : down
      ? "text-[color:var(--destructive)]"
      : "text-muted-foreground";
  const sign = up ? "+" : down ? "−" : "";
  return (
    <span className={`inline-flex items-center gap-0.5 font-medium ${tone} ${className}`}>
      {Icon && <Icon className="h-3.5 w-3.5" aria-hidden />}
      {sign}
      {pctFmt(Math.abs(value))}
    </span>
  );
}

export function KpiRow({ data }: { data: Insights }) {
  const s = data.summary;
  const p = data.prev;
  const vs = `vs ${shortDate(data.prevFrom)}–${shortDate(data.prevTo)}`;
  const tiles: { label: string; value: string; d?: number }[] = [
    { label: "Faturamento", value: formatBRL(s.revenue), d: change(s.revenue, p.revenue) },
    {
      label: "Comandas pagas",
      value: s.orders.toLocaleString("pt-BR"),
      d: change(s.orders, p.orders),
    },
    { label: "Ticket médio", value: formatBRL(s.avgTicket), d: change(s.avgTicket, p.avgTicket) },
    {
      label: "Itens vendidos",
      value: s.items.toLocaleString("pt-BR"),
      d: change(s.items, p.items),
    },
  ];
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
      {tiles.map((t) => (
        <Card key={t.label} className="border-0 shadow-[var(--shadow-md)]">
          <CardContent className="p-3 lg:p-5">
            <div className="eyebrow !text-[0.625rem] lg:!text-[0.6875rem]">{t.label}</div>
            <div className="font-display text-[1.625rem] lg:text-4xl mt-1.5 leading-tight">
              {t.value}
            </div>
            <div className="text-xs mt-1 text-muted-foreground flex flex-wrap items-center gap-x-1.5">
              {t.d === undefined ? (
                <span>sem vendas no período anterior</span>
              ) : (
                <>
                  <Delta value={t.d} /> <span>{vs}</span>
                </>
              )}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------- Destaques */

function growthOf(p: ProductInsight) {
  return change(p.revenue, p.prevRevenue);
}

export function Highlights({ data }: { data: Insights }) {
  const items = useMemo(() => {
    const out: { icon: React.ElementType; text: React.ReactNode }[] = [];
    const { products, summary, prev } = data;
    if (!summary.orders) return out;
    const top = products[0];
    if (top)
      out.push({
        icon: Trophy,
        text: (
          <>
            <b>{top.name}</b> é o que mais fatura: {formatBRL(top.revenue)} ({pctFmt(top.share)} do
            total).
          </>
        ),
      });
    const byQty = [...products].sort((a, b) => b.qty - a.qty)[0];
    if (byQty && byQty.key !== top?.key)
      out.push({
        icon: Sparkles,
        text: (
          <>
            <b>{byQty.name}</b> é o que mais sai: {plural(byQty.qty, "unidade", "unidades")}.
          </>
        ),
      });
    const a = products.filter((p) => p.abc === "A").length;
    if (products.length >= 4 && a < products.length)
      out.push({
        icon: BarChart3,
        text: (
          <>
            <b>{plural(a, "produto faz", "produtos fazem")}</b> 80% do faturamento (curva A), de{" "}
            {products.length} vendidos.
          </>
        ),
      });
    // maiores variações, só entre produtos que já tinham peso no período anterior
    const relevant = products.filter(
      (p) => p.prevRevenue > 0 && p.prevRevenue >= prev.revenue * 0.02,
    );
    const up = [...relevant].sort((x, y) => (growthOf(y) ?? 0) - (growthOf(x) ?? 0))[0];
    const upG = up && growthOf(up);
    if (up && upG !== undefined && upG >= 10)
      out.push({
        icon: TrendingUp,
        text: (
          <>
            <b>{up.name}</b> cresceu <Delta value={upG} /> em relação ao período anterior.
          </>
        ),
      });
    const down = [...relevant].sort((x, y) => (growthOf(x) ?? 0) - (growthOf(y) ?? 0))[0];
    const downG = down && growthOf(down);
    if (down && downG !== undefined && downG <= -10 && down.key !== up?.key)
      out.push({
        icon: TrendingDown,
        text: (
          <>
            <b>{down.name}</b> caiu <Delta value={downG} /> em relação ao período anterior.
          </>
        ),
      });
    if (data.days >= 7) {
      const best = [...data.byWeekday]
        .filter((w) => w.days > 0)
        .sort((x, y) => y.revenue / y.days - x.revenue / x.days)[0];
      if (best?.revenue)
        out.push({
          icon: CalendarDays,
          text: (
            <>
              <b>{WEEKDAYS[best.day]}</b> é o dia mais forte: média de{" "}
              {formatBRL(best.revenue / best.days)} por dia.
            </>
          ),
        });
    }
    const peak = [...data.byHour].sort((x, y) => y.qty - x.qty)[0];
    if (peak?.qty)
      out.push({
        icon: Clock,
        text: (
          <>
            Pico de pedidos às <b>{peak.hour}h</b> (
            {plural(peak.qty, "item lançado", "itens lançados")}
            ).
          </>
        ),
      });
    if (data.weight)
      out.push({
        icon: Scale,
        text: (
          <>
            Self service: <b>{formatKgShort(data.weight.kg)}</b> em{" "}
            {plural(data.weight.plates, "prato", "pratos")}, média de{" "}
            {Math.round((data.weight.kg / data.weight.plates) * 1000)} g por prato.
          </>
        ),
      });
    if (data.unsold.length)
      out.push({
        icon: PackageX,
        text: (
          <>
            <b>{plural(data.unsold.length, "item do cardápio", "itens do cardápio")}</b>{" "}
            {data.unsold.length === 1 ? "não vendeu" : "não venderam"} nada no período.
          </>
        ),
      });
    return out;
  }, [data]);

  return (
    <Card className="border-0 shadow-[var(--shadow-md)]">
      <CardHeader className="pb-2">
        <CardTitle className="font-display text-2xl flex items-center gap-2.5">
          <Sparkles className="h-5 w-5 text-[color:var(--gold)]" /> Destaques
        </CardTitle>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground py-2">Sem vendas pagas no período.</p>
        ) : (
          <ul className="grid gap-x-8 gap-y-2.5 md:grid-cols-2">
            {items.map(({ icon: Icon, text }, i) => (
              <li key={i} className="flex items-start gap-2.5 text-sm leading-snug">
                <Icon className="h-4 w-4 mt-0.5 shrink-0 text-[color:var(--gold)]" aria-hidden />
                <span>{text}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function formatKgShort(kg: number) {
  return `${kg.toLocaleString("pt-BR", { maximumFractionDigits: kg < 10 ? 2 : 1 })} kg`;
}

/* -------------------------------------------------- Cartão com tabela */

/** Cartão de gráfico com a mesma informação em tabela (botão no canto). */
export function ChartCard({
  title,
  subtitle,
  table,
  children,
  action,
}: {
  title: string;
  subtitle?: string;
  table?: { head: string[]; rows: (string | number)[][] };
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card className="border-0 shadow-[var(--shadow-md)]">
      <CardHeader className="pb-3 flex-row items-start justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardTitle className="font-display text-2xl">{title}</CardTitle>
          {subtitle && <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {action}
          {table && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 px-2"
              onClick={() => setAsTable((v) => !v)}
              aria-pressed={asTable}
              aria-label={asTable ? `Ver ${title} em gráfico` : `Ver ${title} em tabela`}
              title={asTable ? "Ver gráfico" : "Ver tabela"}
            >
              {asTable ? <BarChart3 className="h-4 w-4" /> : <Table2 className="h-4 w-4" />}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {asTable && table ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground border-b">
                  {table.head.map((h, i) => (
                    <th key={h} className={`py-1.5 font-medium ${i ? "text-right" : ""}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((r, i) => (
                  <tr key={i} className="border-b border-border/60 last:border-0">
                    {r.map((c, j) => (
                      <td key={j} className={`py-1.5 ${j ? "text-right tabular-nums" : ""}`}>
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}

export function Empty({ text = "Sem vendas no período" }: { text?: string }) {
  return <div className="py-10 text-center text-muted-foreground text-sm">{text}</div>;
}

/* ------------------------------------------------- Barras ranqueadas */

/**
 * Barras horizontais em HTML: nome, barra e o valor na ponta. No celular a
 * barra desce para baixo do nome.
 */
export function RankBars({
  rows,
  format,
  label,
}: {
  rows: { key: string; name: string; sub?: string; value: number; title?: string }[];
  format: (n: number) => string;
  label: string;
}) {
  const max = Math.max(0, ...rows.map((r) => r.value));
  return (
    <ul aria-label={label} className="space-y-2.5">
      {rows.map((r) => (
        <li
          key={r.key}
          className="grid grid-cols-1 sm:grid-cols-[minmax(0,11rem)_1fr] sm:items-center gap-x-3 gap-y-1"
          title={r.title}
        >
          <div className="min-w-0">
            <div className="text-sm leading-tight truncate">{r.name}</div>
            {r.sub && (
              <div className="text-[11px] text-muted-foreground leading-tight truncate">
                {r.sub}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <div
              className="h-3.5 rounded-r-[4px] shrink-0"
              style={{
                background: ACCENT,
                width: `calc((100% - 6.5rem) * ${max ? r.value / max : 0})`,
                minWidth: r.value > 0 ? 2 : 0,
              }}
            />
            <span className="text-sm tabular-nums whitespace-nowrap">{format(r.value)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------ Mais vendidos */

export function TopProducts({ data }: { data: Insights }) {
  const [by, setBy] = useState<"revenue" | "qty">("revenue");
  const rows = useMemo(
    () =>
      [...data.products]
        .sort((a, b) => (by === "qty" ? b.qty - a.qty : b.revenue - a.revenue))
        .slice(0, 10),
    [data.products, by],
  );
  const toggle = (
    <div
      className="inline-flex rounded-sm border p-0.5 text-xs"
      role="group"
      aria-label="Ordenar por"
    >
      {(
        [
          ["revenue", "R$"],
          ["qty", "Qtd"],
        ] as const
      ).map(([k, l]) => (
        <button
          key={k}
          type="button"
          onClick={() => setBy(k)}
          aria-pressed={by === k}
          className={`px-2.5 py-1 rounded-[2px] ${by === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
  return (
    <ChartCard
      title="Mais vendidos"
      subtitle={by === "qty" ? "Top 10 por quantidade" : "Top 10 por faturamento"}
      action={toggle}
      table={{
        head: ["Produto", "Qtd", "Faturamento", "%"],
        rows: rows.map((p) => [p.name, p.qty, formatBRL(p.revenue), pctFmt(p.share)]),
      }}
    >
      {rows.length === 0 ? (
        <Empty />
      ) : (
        <RankBars
          label="Mais vendidos"
          format={by === "qty" ? (n) => n.toLocaleString("pt-BR") : formatBRL}
          rows={rows.map((p) => ({
            key: p.key,
            name: p.name,
            sub: p.category || undefined,
            value: by === "qty" ? p.qty : p.revenue,
            title: `${p.name}: ${plural(p.qty, "vendido", "vendidos")} · ${formatBRL(p.revenue)} · ${pctFmt(p.share)} do faturamento`,
          }))}
        />
      )}
    </ChartCard>
  );
}

export function Categories({ data }: { data: Insights }) {
  const rows = data.categories;
  return (
    <ChartCard
      title="Por categoria"
      subtitle="Faturamento de cada categoria do cardápio"
      table={{
        head: ["Categoria", "Itens", "Faturamento", "%"],
        rows: rows.map((c) => [
          c.name || "Sem categoria",
          c.qty,
          formatBRL(c.revenue),
          pctFmt(c.share),
        ]),
      }}
    >
      {rows.length === 0 ? (
        <Empty />
      ) : (
        <RankBars
          label="Faturamento por categoria"
          format={formatBRL}
          rows={rows.map((c) => ({
            key: c.name || "_",
            name: c.name || "Sem categoria",
            sub: `${pctFmt(c.share)} · ${plural(c.qty, "item", "itens")}`,
            value: c.revenue,
          }))}
        />
      )}
    </ChartCard>
  );
}

export function Payments({ data }: { data: Insights }) {
  const total = data.summary.revenue;
  return (
    <ChartCard
      title="Formas de pagamento"
      table={{
        head: ["Forma", "Comandas", "Valor", "%"],
        rows: data.byPayment.map((p) => [
          p.name,
          p.orders,
          formatBRL(p.revenue),
          pctFmt(total ? (p.revenue / total) * 100 : 0),
        ]),
      }}
    >
      {data.byPayment.length === 0 ? (
        <Empty />
      ) : (
        <RankBars
          label="Faturamento por forma de pagamento"
          format={formatBRL}
          rows={data.byPayment.map((p) => ({
            key: p.name,
            name: p.name,
            sub: `${pctFmt(total ? (p.revenue / total) * 100 : 0)} · ${plural(p.orders, "comanda", "comandas")}`,
            value: p.revenue,
          }))}
        />
      )}
    </ChartCard>
  );
}

/* ----------------------------------------------- Colunas com destaque */

type ColDatum = { label: string; value: number; tip: string };

function TipBox({ active, payload }: { active?: boolean; payload?: { payload: ColDatum }[] }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-sm border bg-card px-3 py-2 text-xs shadow-[var(--shadow-md)] whitespace-pre-line">
      {payload[0].payload.tip}
    </div>
  );
}

/** Colunas de uma série; `peak` destaca a maior (as outras ficam em cinza). */
export function Columns({
  data,
  format,
  peak,
  height = 240,
}: {
  data: ColDatum[];
  format: (n: number) => string;
  peak?: boolean;
  height?: number;
}) {
  const max = Math.max(0, ...data.map((d) => d.value));
  const peakIdx = peak && max > 0 ? data.findIndex((d) => d.value === max) : -1;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 22, right: 4, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" strokeWidth={1} />
        <XAxis
          dataKey="label"
          stroke="var(--muted-foreground)"
          tickLine={false}
          axisLine={{ stroke: "var(--border)" }}
          fontSize={11}
          interval="preserveStartEnd"
        />
        <YAxis
          stroke="var(--muted-foreground)"
          tickLine={false}
          axisLine={false}
          fontSize={11}
          width={44}
          tickFormatter={(v: number) => compact(v)}
        />
        <Tooltip content={<TipBox />} cursor={{ fill: "var(--muted)" }} />
        <Bar dataKey="value" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
          {data.map((_, i) => (
            <Cell key={i} fill={peakIdx === -1 || i === peakIdx ? ACCENT : CONTEXT} />
          ))}
          {peakIdx >= 0 && (
            <LabelList
              dataKey="value"
              position="top"
              fontSize={11}
              fill="var(--foreground)"
              formatter={(v: number) => (v === max ? format(v) : "")}
            />
          )}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function Weekdays({ data }: { data: Insights }) {
  const rows = WEEK_ORDER.map((d) => data.byWeekday[d]);
  const cols: ColDatum[] = rows.map((w) => {
    const avg = w.days ? w.revenue / w.days : 0;
    return {
      label: WEEKDAYS[w.day].slice(0, 3),
      value: Math.round(avg * 100) / 100,
      tip: `${WEEKDAYS[w.day]}\nMédia: ${formatBRL(avg)} por dia\nTotal: ${formatBRL(w.revenue)} em ${plural(w.orders, "comanda", "comandas")} (${plural(w.days, WEEKDAYS[w.day].toLowerCase(), WEEKDAYS[w.day].toLowerCase() + "s")})`,
    };
  });
  return (
    <ChartCard
      title="Dia da semana"
      subtitle="Média de faturamento por dia; o mais forte em destaque"
      table={{
        head: ["Dia", "Dias no período", "Comandas", "Média por dia", "Total"],
        rows: rows.map((w) => [
          WEEKDAYS[w.day],
          w.days,
          w.orders,
          formatBRL(w.days ? w.revenue / w.days : 0),
          formatBRL(w.revenue),
        ]),
      }}
    >
      {data.summary.orders === 0 ? <Empty /> : <Columns data={cols} format={formatBRL} peak />}
    </ChartCard>
  );
}

export function Hours({ data }: { data: Insights }) {
  const used = data.byHour.filter((h) => h.qty > 0);
  const first = used[0]?.hour ?? 0;
  const last = used.at(-1)?.hour ?? 0;
  const range = data.byHour.slice(first, last + 1);
  const cols: ColDatum[] = range.map((h) => ({
    label: `${h.hour}h`,
    value: h.qty,
    tip: `${h.hour}h às ${h.hour + 1}h\n${plural(h.qty, "item lançado", "itens lançados")}\n${formatBRL(h.revenue)}`,
  }));
  return (
    <ChartCard
      title="Horário dos pedidos"
      subtitle="Itens lançados por hora; o pico em destaque"
      table={{
        head: ["Hora", "Itens", "Valor"],
        rows: range.map((h) => [`${h.hour}h–${h.hour + 1}h`, h.qty, formatBRL(h.revenue)]),
      }}
    >
      {used.length === 0 ? <Empty /> : <Columns data={cols} format={(n) => `${n} itens`} peak />}
    </ChartCard>
  );
}

export function ByDay({ byDay }: { byDay: { date: string; total: number }[] }) {
  const cols: ColDatum[] = byDay.map((d) => ({
    label: shortDate(d.date),
    value: d.total,
    tip: `${new Date(`${d.date}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" })}\n${formatBRL(d.total)}`,
  }));
  return (
    <ChartCard
      title="Vendas por dia"
      subtitle="No dia em que a conta foi paga"
      table={{
        head: ["Dia", "Faturamento"],
        rows: byDay.map((d) => [shortDate(d.date), formatBRL(d.total)]),
      }}
    >
      {byDay.length === 0 ? <Empty /> : <Columns data={cols} format={formatBRL} height={280} />}
    </ChartCard>
  );
}

/* ----------------------------------------------- Sai pouco / não vendeu */

export function LowSellers({ data }: { data: Insights }) {
  const [all, setAll] = useState(false);
  const low = [...data.products].sort((a, b) => a.qty - b.qty || a.revenue - b.revenue).slice(0, 5);
  const unsold = all ? data.unsold : data.unsold.slice(0, 6);
  return (
    <Card className="border-0 shadow-[var(--shadow-md)]">
      <CardHeader className="pb-2">
        <CardTitle className="font-display text-2xl">Saem pouco</CardTitle>
        <p className="text-xs text-muted-foreground">Os que menos venderam e os que não venderam</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {data.products.length > 5 && (
          <ul className="divide-y divide-border" aria-label="Menos vendidos">
            {low.map((p) => (
              <li key={p.key} className="py-2 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm truncate">{p.name}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {plural(p.qty, "vendido", "vendidos")} · {formatBRL(p.revenue)}
                  </div>
                </div>
                <Trend p={p} />
              </li>
            ))}
          </ul>
        )}
        <div>
          <div className="flex items-center gap-3 mb-1">
            <span className="eyebrow flex items-center gap-1.5">
              <PackageX className="h-3.5 w-3.5" /> Não venderam ({data.unsold.length})
            </span>
            <span className="h-px flex-1 bg-border" />
          </div>
          {data.unsold.length === 0 ? (
            <p className="text-sm text-muted-foreground py-1.5">
              Todo o cardápio vendeu pelo menos uma vez. 👏
            </p>
          ) : (
            <ul className="divide-y divide-border" aria-label="Não venderam no período">
              {unsold.map((u) => (
                <li key={u.id} className="py-2 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm truncate">{u.name}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {u.category || "Sem categoria"} · {formatBRL(u.price)}
                    </div>
                  </div>
                  <span className="text-[11px] text-muted-foreground text-right shrink-0">
                    {u.lastSold
                      ? `última venda ${new Date(u.lastSold).toLocaleDateString("pt-BR")}`
                      : "nunca vendeu"}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {data.unsold.length > 6 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="mt-1"
              onClick={() => setAll((v) => !v)}
            >
              {all ? "Mostrar menos" : `Ver todos (${data.unsold.length})`}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function Trend({ p }: { p: ProductInsight }) {
  const g = growthOf(p);
  if (g === undefined)
    return (
      <span className="text-[11px] text-muted-foreground shrink-0">
        {p.prevQty ? "" : "novo no período"}
      </span>
    );
  return <Delta value={g} className="text-xs shrink-0" />;
}

/* ---------------------------------------------------------- Self service */

export function WeightCard({ data }: { data: Insights }) {
  const w = data.weight;
  if (!w) return null;
  const avgG = Math.round((w.kg / w.plates) * 1000);
  const tiles = [
    { label: "Peso vendido", value: formatKgShort(w.kg) },
    { label: "Pratos", value: w.plates.toLocaleString("pt-BR") },
    { label: "Peso médio", value: `${avgG} g` },
    { label: "Valor médio", value: formatBRL(w.revenue / w.plates) },
  ];
  return (
    <Card className="border-0 shadow-[var(--shadow-md)]">
      <CardHeader className="pb-2">
        <CardTitle className="font-display text-2xl flex items-center gap-2.5">
          <Scale className="h-5 w-5 text-[color:var(--gold)]" /> Self service por kg
        </CardTitle>
        <p className="text-xs text-muted-foreground">{formatBRL(w.revenue)} no período</p>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-3">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-sm border p-3">
            <div className="eyebrow !text-[0.625rem]">{t.label}</div>
            <div className="font-display text-2xl mt-1 leading-tight">{t.value}</div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------- Todos os produtos */

type SortKey = "revenue" | "qty" | "growth" | "name";

export function ProductsTable({ data }: { data: Insights }) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("revenue");
  const rows = useMemo(() => {
    const terms = normalizeText(q).split(/\s+/).filter(Boolean);
    const list = data.products.filter((p) => {
      const hay = normalizeText(`${p.name} ${p.category}`);
      return terms.every((t) => hay.includes(t));
    });
    const g = (p: ProductInsight) => growthOf(p) ?? (p.prevRevenue ? 0 : Infinity);
    return list.sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name, "pt-BR")
        : sort === "qty"
          ? b.qty - a.qty
          : sort === "growth"
            ? g(b) - g(a)
            : b.revenue - a.revenue,
    );
  }, [data.products, q, sort]);
  const maxShare = Math.max(0, ...data.products.map((p) => p.share));

  const csv = () => {
    const head = [
      "Produto",
      "Categoria",
      "Quantidade",
      "Faturamento",
      "% do faturamento",
      "Comandas",
      "Curva ABC",
      "Qtd período anterior",
      "Faturamento período anterior",
    ];
    const esc = (v: string | number) => {
      const s = typeof v === "number" ? String(v).replace(".", ",") : v;
      return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      head,
      ...rows.map((p) => [
        p.name,
        p.category,
        p.qty,
        p.revenue,
        p.share,
        p.orders,
        p.abc,
        p.prevQty,
        p.prevRevenue,
      ]),
    ]
      .map((r) => r.map(esc).join(";"))
      .join("\r\n");
    const blob = new Blob(["﻿" + lines], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `produtos-${data.from}-a-${data.to}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <Card className="border-0 shadow-[var(--shadow-md)]">
      <CardHeader className="pb-3 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="font-display text-2xl">Todos os produtos</CardTitle>
          <p className="text-xs text-muted-foreground mt-1">
            Quanto saiu de cada um no período. Curva ABC: <b>A</b> = os que fazem 80% do
            faturamento, <b>B</b> = os próximos 15%, <b>C</b> = o resto.
          </p>
        </div>
        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 lg:shrink-0">
          <div className="relative flex-1 min-w-[10rem] lg:w-56 lg:flex-none">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar produto..."
              aria-label="Buscar produto"
              className="h-10 pl-9"
            />
          </div>
          <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
            <SelectTrigger className="h-10 w-[11.5rem]" aria-label="Ordenar produtos">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="revenue">Maior faturamento</SelectItem>
              <SelectItem value="qty">Mais vendidos (qtd)</SelectItem>
              <SelectItem value="growth">Maior crescimento</SelectItem>
              <SelectItem value="name">Nome (A–Z)</SelectItem>
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            className="h-10"
            onClick={csv}
            disabled={!rows.length}
            title="Baixar planilha (CSV)"
            aria-label="Baixar planilha"
          >
            <Download className="h-4 w-4" /> <span className="hidden sm:inline">Planilha</span>
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {data.products.length === 0 ? (
          <Empty />
        ) : rows.length === 0 ? (
          <Empty text={`Nenhum produto com “${q.trim()}”.`} />
        ) : (
          <div className="-mx-2 sm:mx-0">
            <div className="hidden md:grid grid-cols-[minmax(0,1.6fr)_4.5rem_7.5rem_minmax(0,1fr)_6rem_5rem_2.5rem] gap-3 px-2 pb-2 text-xs text-muted-foreground border-b">
              <span>Produto</span>
              <span className="text-right">Qtd</span>
              <span className="text-right">Faturamento</span>
              <span>% do total</span>
              <span className="text-right">vs anterior</span>
              <span className="text-right">Comandas</span>
              <span className="text-center">ABC</span>
            </div>
            <ul aria-label="Todos os produtos" className="divide-y divide-border">
              {rows.map((p) => (
                <li
                  key={p.key}
                  className="px-2 py-2.5 grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1.6fr)_4.5rem_7.5rem_minmax(0,1fr)_6rem_5rem_2.5rem] gap-x-3 gap-y-1 md:items-center"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{p.name}</div>
                    <div className="text-[11px] text-muted-foreground truncate">
                      {p.category || "Sem categoria"}
                      {p.kg ? ` · ${formatKgShort(p.kg)}` : ""}
                      <span className="md:hidden">
                        {" "}
                        · {plural(p.qty, "vendido", "vendidos")} ·{" "}
                        {plural(p.orders, "comanda", "comandas")}
                      </span>
                    </div>
                  </div>
                  <span className="hidden md:block text-right tabular-nums text-sm">
                    {p.qty.toLocaleString("pt-BR")}
                  </span>
                  <span className="text-right tabular-nums text-sm font-medium">
                    {formatBRL(p.revenue)}
                  </span>
                  <div className="col-span-2 md:col-span-1 flex items-center gap-2 min-w-0">
                    <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          background: ACCENT,
                          width: `${maxShare ? (p.share / maxShare) * 100 : 0}%`,
                        }}
                      />
                    </div>
                    <span className="text-xs tabular-nums w-11 text-right">{pctFmt(p.share)}</span>
                    <span className="md:hidden flex items-center gap-2">
                      <Trend p={p} />
                      <AbcBadge abc={p.abc} />
                    </span>
                  </div>
                  <span className="hidden md:block text-right">
                    <Trend p={p} />
                  </span>
                  <span className="hidden md:block text-right tabular-nums text-sm">
                    {p.orders.toLocaleString("pt-BR")}
                  </span>
                  <span className="hidden md:flex justify-center">
                    <AbcBadge abc={p.abc} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function AbcBadge({ abc }: { abc: "A" | "B" | "C" }) {
  const tone =
    abc === "A"
      ? "border-primary/40 text-primary bg-primary/5"
      : abc === "B"
        ? "border-border text-foreground"
        : "border-border text-muted-foreground";
  return (
    <span
      className={`inline-flex h-6 w-6 items-center justify-center rounded-sm border text-[11px] font-semibold ${tone}`}
      title={`Curva ${abc}`}
    >
      {abc}
    </span>
  );
}
