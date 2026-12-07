import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Cartão com título usado nas abas das Configurações. */
export function Section({
  title,
  desc,
  action,
  children,
}: {
  title: string;
  desc?: React.ReactNode;
  /** botão/controle no canto do título */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className="border-0 shadow-[var(--shadow-md)]">
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <CardTitle className="font-display">{title}</CardTitle>
          {action}
        </div>
        {desc && <CardDescription>{desc}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
