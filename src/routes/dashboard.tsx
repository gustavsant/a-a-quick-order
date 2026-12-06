import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { TipsCard } from "@/components/dashboard/TipsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBRL, localDateKey } from "@/lib/format";
import { useStats } from "@/lib/queries";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend,
} from "recharts";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/dashboard")({
  component: Dashboard,
});

const COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "oklch(0.32 0.02 60)",
  "oklch(0.8 0.04 80)",
  "oklch(0.6 0.05 300)",
];

function Dashboard() {
  const today = localDateKey();
  const monthAgo = localDateKey(new Date(Date.now() - 30 * 86400000));
  const [from, setFrom] = useState(monthAgo);
  const [to, setTo] = useState(today);
  const { data } = useStats(from || monthAgo, to || today);

  const stats = data ?? {
    today: 0,
    week: 0,
    month: 0,
    range: 0,
    count: 0,
    byPayment: [],
    byProduct: [],
    byDay: [],
  };
  const byPayment = stats.byPayment;
  const bySize = stats.byProduct;
  const byDay = stats.byDay.map((d) => ({
    date: `${d.date.slice(8, 10)}/${d.date.slice(5, 7)}`,
    total: d.total,
  }));

  return (
    <AppShell title="Dashboard">
      <div className="p-4 lg:p-8 max-w-7xl mx-auto">
        <header className="mb-4 lg:mb-6">
          <h1 className="text-[2rem] lg:text-5xl font-display leading-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Análise das vendas pagas</p>
        </header>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4 mb-4 lg:mb-6">
          <StatCard label="Hoje" value={formatBRL(stats.today)} accent />
          <StatCard label="Últimos 7 dias" value={formatBRL(stats.week)} />
          <StatCard label="Mês atual" value={formatBRL(stats.month)} />
          <StatCard
            label={`Comandas (período)`}
            value={String(stats.count)}
            sub={formatBRL(stats.range)}
          />
        </div>

        <TipsCard />

        <Card className="mb-6 border-0 shadow-[var(--shadow-md)]">
          <CardContent className="p-4 flex flex-wrap items-end gap-3">
            <div className="w-full sm:w-auto sm:mr-2 sm:self-center">
              <div className="eyebrow">Período dos gráficos</div>
            </div>
            <div>
              <Label>De</Label>
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div>
              <Label>Até</Label>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          <ChartCard title="Por forma de pagamento">
            {byPayment.length === 0 ? (
              <Empty />
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie
                    data={byPayment}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={50}
                    outerRadius={100}
                    paddingAngle={1}
                    stroke="var(--card)"
                  >
                    {byPayment.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: number) => formatBRL(v)} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </ChartCard>
          <ChartCard title="Itens mais vendidos">
            {bySize.length === 0 ? (
              <Empty />
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie data={bySize} dataKey="value" nameKey="name" outerRadius={100}>
                    {bySize.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </ChartCard>
        </div>

        <ChartCard title="Vendas por dia">
          {byDay.length === 0 ? (
            <Empty />
          ) : (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={byDay}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="date" stroke="var(--muted-foreground)" />
                <YAxis stroke="var(--muted-foreground)" />
                <Tooltip formatter={(v: number) => formatBRL(v)} />
                <Bar dataKey="total" fill="var(--chart-1)" maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>
    </AppShell>
  );
}

function StatCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <Card
      className={`border-0 ${accent ? "text-white" : "shadow-[var(--shadow-md)]"}`}
      style={accent ? { background: "var(--gradient-hero)" } : undefined}
    >
      <CardContent className="p-3 lg:p-5">
        <div
          className={`eyebrow !text-[0.625rem] lg:!text-[0.6875rem] ${accent ? "!text-[color:var(--gold)]" : ""}`}
        >
          {label}
        </div>
        <div className="font-display text-[1.625rem] lg:text-4xl mt-1.5 leading-tight tabular-nums">
          {value}
        </div>
        {sub && (
          <div className={`text-xs mt-1 ${accent ? "text-white/70" : "text-muted-foreground"}`}>
            {sub}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="border-0 shadow-[var(--shadow-md)]">
      <CardHeader>
        <CardTitle className="font-display text-2xl">{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
function Empty() {
  return (
    <div className="py-12 text-center text-muted-foreground text-sm">Sem dados no período</div>
  );
}
