import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { AdminGate, LockButton } from "@/components/AdminGate";
import { AppShell } from "@/components/AppShell";
import { TipsCard } from "@/components/dashboard/TipsCard";
import { ProtectDashboardButton } from "@/components/settings/AdminPassword";
import {
  ByDay,
  Categories,
  Empty,
  Highlights,
  Hours,
  KpiRow,
  LowSellers,
  Payments,
  ProductsTable,
  TopProducts,
  WeightCard,
  Weekdays,
} from "@/components/dashboard/Insights";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatBRL, localDateKey } from "@/lib/format";
import { useInsights, useOrders, useStats } from "@/lib/queries";

export const Route = createFileRoute("/dashboard")({
  component: Dashboard,
});

function addDays(k: string, n: number) {
  const [y, m, d] = k.split("-").map(Number);
  return localDateKey(new Date(y, m - 1, d + n));
}

function Dashboard() {
  return (
    <AppShell title="Dashboard">
      <div className="p-4 lg:p-8 max-w-7xl mx-auto">
        <header className="mb-4 lg:mb-6 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h1 className="text-[2rem] lg:text-5xl font-display leading-tight">Dashboard</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Análise das vendas pagas (valores de consumo, sem a taxa de serviço)
            </p>
          </div>
          <div className="flex gap-2 lg:mt-2">
            <LockButton />
            <ProtectDashboardButton />
          </div>
        </header>
        {/* com senha do administrador, os números só aparecem depois de digitar a senha */}
        <AdminGate what="dashboard">
          <DashboardContent />
        </AdminGate>
      </div>
    </AppShell>
  );
}

function DashboardContent() {
  const today = localDateKey();
  const presets = useMemo(() => {
    const [y, m] = today.split("-").map(Number);
    return [
      { label: "Hoje", from: today, to: today },
      { label: "7 dias", from: addDays(today, -6), to: today },
      { label: "30 dias", from: addDays(today, -29), to: today },
      { label: "Este mês", from: localDateKey(new Date(y, m - 1, 1)), to: today },
      {
        label: "Mês passado",
        from: localDateKey(new Date(y, m - 2, 1)),
        to: localDateKey(new Date(y, m - 1, 0)),
      },
      { label: "Este ano", from: `${y}-01-01`, to: today },
    ];
  }, [today]);
  const [from, setFrom] = useState(presets[2].from);
  const [to, setTo] = useState(today);
  const f = from || presets[2].from;
  const t = to || today;
  const { data: stats } = useStats(f, t);
  const { data: ins, isFetching } = useInsights(f, t);
  const { data: open } = useOrders({ status: "pending", limit: 1 });

  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4 mb-4 lg:mb-6">
        <StatCard label="Hoje" value={formatBRL(stats?.today ?? 0)} accent />
        <StatCard label="Últimos 7 dias" value={formatBRL(stats?.week ?? 0)} />
        <StatCard label="Mês atual" value={formatBRL(stats?.month ?? 0)} />
        <StatCard
          label="Em aberto agora"
          value={formatBRL(open?.sum ?? 0)}
          sub={`${open?.total ?? 0} ${open?.total === 1 ? "comanda aberta" : "comandas abertas"}`}
        />
      </div>

      <TipsCard />

      <section aria-labelledby="analise" className="space-y-4 lg:space-y-6">
        <Card className="border-0 shadow-[var(--shadow-md)]">
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center gap-2">
              <h2 id="analise" className="font-display text-2xl">
                Análise do período
              </h2>
              {isFetching && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="flex flex-wrap gap-2 mr-2">
                {presets.map((p) => {
                  const active = p.from === f && p.to === t;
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
              <div className="grid grid-cols-2 gap-2 w-full sm:w-auto">
                <div>
                  <Label className="text-xs text-muted-foreground">De</Label>
                  <Input
                    type="date"
                    value={from}
                    max={to || undefined}
                    onChange={(e) => setFrom(e.target.value)}
                    aria-label="Análise de"
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Até</Label>
                  <Input
                    type="date"
                    value={to}
                    min={from || undefined}
                    onChange={(e) => setTo(e.target.value)}
                    aria-label="Análise até"
                  />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {!ins ? (
          <Card className="border-0 shadow-[var(--shadow-md)]">
            <CardContent>
              <Empty text="Carregando..." />
            </CardContent>
          </Card>
        ) : (
          // ao trocar o período, mantém o anterior meio apagado (sem piscar)
          <div
            className={`space-y-4 lg:space-y-6 transition-opacity ${isFetching ? "opacity-60" : ""}`}
          >
            <KpiRow data={ins} />
            <Highlights data={ins} />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6 items-start">
              <TopProducts data={ins} />
              <Categories data={ins} />
            </div>
            <ByDay byDay={stats?.byDay ?? []} />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6 items-start">
              <Weekdays data={ins} />
              <Hours data={ins} />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-6 items-start">
              <LowSellers data={ins} />
              <div className="space-y-4 lg:space-y-6">
                <Payments data={ins} />
                <WeightCard data={ins} />
              </div>
            </div>
            <ProductsTable data={ins} />
          </div>
        )}
      </section>
    </>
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
        <div className="font-display text-[1.625rem] lg:text-4xl mt-1.5 leading-tight">{value}</div>
        {sub && (
          <div className={`text-xs mt-1 ${accent ? "text-white/70" : "text-muted-foreground"}`}>
            {sub}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
