import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Copy,
  Download,
  ExternalLink,
  Eye,
  ImagePlus,
  Loader2,
  Printer,
  Save,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { renderSVG } from "uqr";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/lib/api";
import { cleanPublicUrl, guessCategoryEn, menuCategories, onDigitalMenu } from "@/lib/digital-menu";
import { menuImageUrl, uploadMenuImage } from "@/lib/images";
import { useMenuLinks } from "@/lib/menu-links";
import { useSaveSettings, useSettings, useSettingsQuery } from "@/lib/queries";
import type { DigitalMenu, DigitalMenuPatch, Product } from "@/lib/types";
import { copyText } from "@/lib/utils";
import { LogoPicker } from "./BrandingPickers";
import { Section } from "./Section";

/** Campos de texto do cardápio digital (salvos juntos no botão “Salvar”). */
interface TextForm {
  subtitle: string;
  subtitleEn: string;
  info: string;
  infoEn: string;
  categoriesEn: Record<string, string>;
  categoryOrder: string[];
  publicUrl: string;
  wifiName: string;
  wifiPassword: string;
}

function formOf(m: DigitalMenu): TextForm {
  return {
    subtitle: m.subtitle,
    subtitleEn: m.subtitleEn ?? "",
    info: m.info,
    infoEn: m.infoEn ?? "",
    categoriesEn: { ...m.categoriesEn },
    categoryOrder: [...m.categoryOrder],
    publicUrl: m.publicUrl ?? "",
    wifiName: m.wifiName ?? "",
    wifiPassword: m.wifiPassword ?? "",
  };
}

/** O que vai para o servidor — e o que é comparado para saber se há algo a salvar. */
function patchOf(f: TextForm, products: Product[]): DigitalMenuPatch {
  const opt = (s: string) => s.trim() || null;
  const known = new Set(products.map((p) => p.category?.trim() ?? ""));
  const categoriesEn: Record<string, string> = {};
  for (const [k, v] of Object.entries(f.categoriesEn)) {
    if (k && v.trim() && known.has(k)) categoriesEn[k] = v.trim();
  }
  return {
    subtitle: f.subtitle.trim(),
    subtitleEn: opt(f.subtitleEn),
    info: f.info.trim(),
    infoEn: opt(f.infoEn),
    categoriesEn,
    categoryOrder: menuCategories(products, f.categoryOrder),
    publicUrl: opt(f.publicUrl),
    wifiName: opt(f.wifiName),
    wifiPassword: opt(f.wifiPassword),
  };
}

type Target = "internet" | "local";

/** Aba Configurações → Cardápio digital. */
export function DigitalMenuTab() {
  const settings = useSettings();
  const { dataUpdatedAt } = useSettingsQuery();
  const save = useSaveSettings();
  const menu = settings.menu;
  const [form, setForm] = useState<TextForm>(() => formOf(menu));
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof TextForm>(k: K, v: TextForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const savedPatch = JSON.stringify(patchOf(formOf(menu), settings.products));
  const dirty = JSON.stringify(patchOf(form, settings.products)) !== savedPatch;

  // mudou em outro aparelho e aqui não há nada por salvar: mostra o novo
  useEffect(() => {
    if (!dirty) setForm(formOf(menu));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedPatch]);

  async function submit() {
    const patch = patchOf(form, settings.products);
    if (patch.publicUrl) {
      const clean = cleanPublicUrl(patch.publicUrl);
      if (!clean)
        return toast.error(
          "Endereço da internet inválido. Exemplo: https://meu-restaurante.netlify.app",
        );
      patch.publicUrl = clean;
    }
    if (patch.wifiPassword && !patch.wifiName)
      return toast.error("Preencha também o nome da rede Wi-Fi");
    setSaving(true);
    try {
      const s = await save({ menu: patch });
      setForm(formOf(s.menu));
      toast.success("Cardápio digital salvo");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_20rem] gap-4 lg:gap-6 items-start">
      <div className="space-y-4 lg:space-y-6 min-w-0">
        <LinkCard form={form} set={set} />
        <TopCard form={form} set={set} />
        <CategoriesCard form={form} set={set} />
        <PublishCard form={form} set={set} dirty={dirty} />
        <div className="sticky bottom-20 lg:bottom-4 flex justify-end">
          <Button
            onClick={submit}
            disabled={!dirty || saving}
            className="shadow-[var(--shadow-lg)]"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 mr-1 animate-spin" />
            ) : (
              <Save className="h-4 w-4 mr-1" />
            )}
            Salvar cardápio digital
          </Button>
        </div>
      </div>
      <PhonePreview version={dataUpdatedAt} />
    </div>
  );
}

type CardProps = {
  form: TextForm;
  set: <K extends keyof TextForm>(k: K, v: TextForm[K]) => void;
};

// ---------------------------------------------------------------- link e QR code
function LinkCard({ form, set }: CardProps) {
  const settings = useSettings();
  const save = useSaveSettings();
  const links = useMenuLinks();
  const [choice, setChoice] = useState<Target | null>(null);
  const target: Target = choice ?? (links.internet ? "internet" : "local");
  const url = target === "internet" ? (links.internet ?? links.local) : links.local;
  const svg = useMemo(() => (url ? renderSVG(url, { border: 1, ecc: "M" }) : ""), [url]);
  const enabled = settings.menu.enabled;

  const visible = settings.products.filter(onDigitalMenu);
  const withPhoto = visible.filter((p) => p.photo).length;
  const hidden = settings.products.filter((p) => p.menuHidden && !p.custom).length;

  async function toggle(v: boolean) {
    try {
      await save({ menu: { enabled: v } });
      toast.success(v ? "Cardápio digital ligado" : "Cardápio digital desligado");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <Section
      title="Cardápio digital"
      desc="Uma página com o cardápio para o cliente abrir no celular pelo QR code: banner, logo e todos os pratos, em português e inglês."
      action={
        <label className="flex items-center gap-2 text-xs font-medium whitespace-nowrap pt-1">
          <Switch checked={enabled} onCheckedChange={toggle} aria-label="Cardápio digital ligado" />
          {enabled ? "Ligado" : "Desligado"}
        </label>
      }
    >
      <div className="space-y-4">
        {!enabled && (
          <p className="text-sm rounded-sm border border-dashed px-3 py-2 text-muted-foreground">
            Desligado: quem abrir o endereço vê “cardápio indisponível”. O site publicado na
            internet continua no ar.
          </p>
        )}

        {links.internet && links.local && (
          <div
            role="radiogroup"
            aria-label="O QR code abre"
            className="grid grid-cols-2 border border-border rounded-sm text-xs font-medium"
          >
            {(
              [
                ["internet", "Site na internet"],
                ["local", "Wi-Fi do restaurante"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={target === k}
                onClick={() => setChoice(k)}
                className={`h-9 px-2 transition-colors ${target === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {url ? (
          <>
            <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start">
              <div
                role="img"
                aria-label={`QR code do cardápio: ${url}`}
                className="bg-white p-2 rounded-sm border w-40 h-40 shrink-0 [&>svg]:w-full [&>svg]:h-full"
                dangerouslySetInnerHTML={{ __html: svg }}
              />
              <div className="space-y-2 text-sm min-w-0">
                {target === "internet" ? (
                  <p>
                    Abre de <strong>qualquer lugar</strong>: 4G, Wi-Fi ou pelo link no Instagram e
                    no WhatsApp.
                  </p>
                ) : (
                  <p>
                    Abre no celular de quem está <strong>no Wi-Fi do restaurante</strong>. Para
                    abrir de qualquer lugar, publique na internet (mais abaixo).
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  {visible.length} {visible.length === 1 ? "item" : "itens"} no cardápio ·{" "}
                  {withPhoto} com foto
                  {hidden ? ` · ${hidden} ${hidden === 1 ? "oculto" : "ocultos"}` : ""}. Fotos e
                  descrições dos pratos ficam na aba{" "}
                  <Link
                    to="/configuracoes"
                    search={{ aba: "produtos" }}
                    className="underline underline-offset-2"
                  >
                    Cardápio
                  </Link>
                  .
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <code className="flex-1 min-w-0 px-3 py-2 rounded-sm bg-muted font-semibold text-sm whitespace-nowrap overflow-x-auto">
                {url}
              </code>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Copiar endereço do cardápio"
                onClick={async () =>
                  (await copyText(url))
                    ? toast.success("Endereço copiado")
                    : toast.error("Não deu para copiar. Selecione o endereço e copie.")
                }
              >
                <Copy className="h-4 w-4" />
              </Button>
              <Button size="icon" variant="ghost" asChild>
                <a href={url} target="_blank" rel="noreferrer" aria-label="Abrir o cardápio">
                  <ExternalLink className="h-4 w-4" />
                </a>
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link to="/cardapio-qr" search={{ alvo: target }}>
                  <Printer className="h-4 w-4 mr-1" /> Imprimir QR code para as mesas
                </Link>
              </Button>
              <Button variant="outline" asChild className="lg:hidden">
                <a href="/cardapio?previa=1" target="_blank" rel="noreferrer">
                  <Eye className="h-4 w-4 mr-1" /> Ver como fica
                </a>
              </Button>
            </div>
            {target === "local" && !settings.pinEnabled && (
              <div className="flex gap-2 rounded-sm border border-[color:var(--warning)]/60 bg-[color:var(--warning)]/10 px-3 py-2 text-sm">
                <ShieldAlert className="h-4 w-4 mt-0.5 shrink-0 text-[color:var(--warning)]" />
                <p>
                  <strong>Defina um PIN de acesso.</strong> Sem PIN, um cliente no Wi-Fi que apagar
                  o “/cardapio” do endereço abre o sistema do restaurante.{" "}
                  <Link
                    to="/configuracoes"
                    search={{ aba: "aparelhos" }}
                    className="underline underline-offset-2 whitespace-nowrap"
                  >
                    Definir PIN
                  </Link>
                </p>
              </div>
            )}
            {target === "local" && (
              <p className="text-xs text-muted-foreground">
                O endereço usa o IP deste computador. Se ele mudar (por exemplo, ao trocar o
                roteador), imprima os QR codes de novo — o site na internet não tem esse problema.
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {links.loading
              ? "Carregando…"
              : "Este computador não parece estar conectado a uma rede. Conecte-o ao Wi-Fi do restaurante ou publique o cardápio na internet."}
          </p>
        )}

        <fieldset className="border-t pt-4 space-y-2">
          <legend className="sr-only">Wi-Fi dos clientes</legend>
          <div className="text-sm font-medium">Wi-Fi dos clientes (opcional)</div>
          <p className="text-xs text-muted-foreground">
            Sai no cartão impresso com um QR code que conecta o celular no Wi-Fi sozinho.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <Label htmlFor="menu-wifi-name">Nome da rede</Label>
              <Input
                id="menu-wifi-name"
                value={form.wifiName}
                maxLength={64}
                autoComplete="off"
                onChange={(e) => set("wifiName", e.target.value)}
                placeholder="Ex.: Pousada-Clientes"
              />
            </div>
            <div>
              <Label htmlFor="menu-wifi-pass">Senha</Label>
              <Input
                id="menu-wifi-pass"
                value={form.wifiPassword}
                maxLength={64}
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => set("wifiPassword", e.target.value)}
                placeholder="Deixe vazio se a rede for aberta"
              />
            </div>
          </div>
        </fieldset>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------- topo da página
function TopCard({ form, set }: CardProps) {
  const settings = useSettings();
  const save = useSaveSettings();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const banner = settings.menu.banner;

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const id = await uploadMenuImage(file, "banner");
      await save({ menu: { banner: id } });
      toast.success("Banner atualizado");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function removeBanner() {
    try {
      await save({ menu: { banner: null } });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <Section
      title="Topo da página"
      desc="O que o cliente vê primeiro: o banner, o logo e o nome do restaurante."
    >
      <div className="space-y-5">
        <div>
          <div className="text-sm font-medium mb-2">Banner</div>
          <div className="relative w-full aspect-[16/9] max-h-56 rounded-sm overflow-hidden bg-[image:var(--gradient-hero)] border">
            {banner ? (
              <img
                src={menuImageUrl(banner)}
                alt="Banner atual"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-white/85">
                Sem banner: fica uma faixa na cor do sistema
              </div>
            )}
            {busy && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                <Loader2 className="h-6 w-6 animate-spin text-white" />
              </div>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/*"
            className="hidden"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={busy}>
              <ImagePlus className="h-4 w-4 mr-1" />
              {banner ? "Trocar banner" : "Enviar banner"}
            </Button>
            {banner && (
              <Button variant="ghost" onClick={removeBanner} disabled={busy}>
                <Trash2 className="h-4 w-4 mr-1 text-destructive" /> Remover
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-1.5">
            Foto deitada (horizontal), como a fachada, o salão ou um prato bonito. As bordas podem
            ser cortadas em telas diferentes: deixe o principal no centro.
          </p>
        </div>

        <div>
          <div className="text-sm font-medium mb-2">Logo</div>
          <LogoPicker />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label htmlFor="menu-subtitle">Frase abaixo do nome</Label>
            <Input
              id="menu-subtitle"
              value={form.subtitle}
              maxLength={120}
              onChange={(e) => set("subtitle", e.target.value)}
              placeholder="Ex.: Cozinha baiana à beira-mar"
            />
          </div>
          <div>
            <Label htmlFor="menu-subtitle-en">Em inglês</Label>
            <Input
              id="menu-subtitle-en"
              value={form.subtitleEn}
              maxLength={120}
              onChange={(e) => set("subtitleEn", e.target.value)}
              placeholder="Ex.: Bahian seaside cooking"
            />
          </div>
          <div>
            <Label htmlFor="menu-info">Informações</Label>
            <Textarea
              id="menu-info"
              rows={3}
              value={form.info}
              maxLength={300}
              onChange={(e) => set("info", e.target.value)}
              placeholder={"Ex.: Todos os dias, das 12h às 22h.\nAceitamos Pix e cartão."}
            />
          </div>
          <div>
            <Label htmlFor="menu-info-en">Em inglês</Label>
            <Textarea
              id="menu-info-en"
              rows={3}
              value={form.infoEn}
              maxLength={300}
              onChange={(e) => set("infoEn", e.target.value)}
              placeholder={"Ex.: Open daily, 12pm to 10pm.\nWe take cards."}
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground -mt-2">
          Os textos em inglês são opcionais. Sem eles, quem escolhe English vê o texto em português.
        </p>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------- categorias
function CategoriesCard({ form, set }: CardProps) {
  const settings = useSettings();
  const cats = menuCategories(settings.products, form.categoryOrder);
  const count = (c: string) =>
    settings.products.filter((p) => onDigitalMenu(p) && (p.category?.trim() ?? "") === c).length;

  function move(i: number, d: -1 | 1) {
    const next = [...cats];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    set("categoryOrder", next);
  }

  return (
    <Section
      title="Categorias"
      desc="A ordem em que aparecem no cardápio, uma foto de capa (opcional) e o nome de cada uma em inglês."
    >
      {cats.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nenhum prato no cardápio ainda. Cadastre na aba{" "}
          <Link
            to="/configuracoes"
            search={{ aba: "produtos" }}
            className="underline underline-offset-2"
          >
            Cardápio
          </Link>
          .
        </p>
      ) : (
        <>
          <ol className="divide-y">
            {cats.map((c, i) => {
              const label = c || "Sem categoria";
              const n = count(c);
              return (
                <li
                  key={c || "__none"}
                  className="flex flex-wrap sm:flex-nowrap items-center gap-x-2 gap-y-1.5 py-2.5"
                >
                  <div className="flex shrink-0">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-9 w-8"
                      onClick={() => move(i, -1)}
                      disabled={i === 0}
                      aria-label={`Subir ${label}`}
                    >
                      <ArrowUp className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-9 w-8"
                      onClick={() => move(i, 1)}
                      disabled={i === cats.length - 1}
                      aria-label={`Descer ${label}`}
                    >
                      <ArrowDown className="h-4 w-4" />
                    </Button>
                  </div>
                  <CategoryPhoto category={c} label={label} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium leading-tight break-words">{label}</div>
                    <div className="text-xs text-muted-foreground">
                      {n} {n === 1 ? "item" : "itens"}
                    </div>
                  </div>
                  {/* no celular o nome em inglês vai para a linha de baixo, alinhado ao nome */}
                  <div className="basis-full pl-[8.875rem] sm:basis-auto sm:pl-0">
                    <Input
                      className="h-9 w-full sm:w-52"
                      aria-label={`${label} em inglês`}
                      placeholder={c ? (guessCategoryEn(c) ?? "Nome em inglês") : "Other"}
                      value={c ? (form.categoriesEn[c] ?? "") : ""}
                      disabled={!c}
                      maxLength={60}
                      onChange={(e) =>
                        set("categoriesEn", { ...form.categoriesEn, [c]: e.target.value })
                      }
                    />
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="text-xs text-muted-foreground mt-2">
            A foto de capa aparece no começo da categoria e na lista de categorias do cardápio. Use
            uma foto deitada (horizontal). Ela é salva na hora; sem foto, a categoria mostra só o
            nome.
          </p>
        </>
      )}
    </Section>
  );
}

/** Foto de capa de uma categoria: envia, troca ou remove (salva na hora, como o banner). */
function CategoryPhoto({ category, label }: { category: string; label: string }) {
  const settings = useSettings();
  const save = useSaveSettings();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const id = settings.menu.categoryPhotos?.[category];

  /** grava a foto desta categoria (undefined = tira) e esquece as de categorias que não existem mais */
  async function put(next: string | undefined) {
    const known = new Set(settings.products.map((p) => p.category?.trim() ?? ""));
    const photos: Record<string, string> = {};
    for (const [k, v] of Object.entries(settings.menu.categoryPhotos ?? {})) {
      if (k !== category && known.has(k)) photos[k] = v;
    }
    if (next) photos[category] = next;
    await save({ menu: { categoryPhotos: photos } });
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      await put(await uploadMenuImage(file, "cover"));
      toast.success(`Capa de ${label} atualizada`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await put(undefined);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative shrink-0 mr-1.5">
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        disabled={busy}
        aria-label={id ? `Trocar capa de ${label}` : `Enviar capa de ${label}`}
        title={id ? "Trocar a foto de capa" : "Enviar foto de capa"}
        className="relative h-11 w-14 rounded-sm overflow-hidden border border-dashed bg-background flex items-center justify-center text-muted-foreground hover:text-foreground hover:border-foreground/40 transition-colors"
      >
        {id ? (
          <img
            src={menuImageUrl(id)}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <Camera className="h-4 w-4" />
        )}
        {busy && (
          <span className="absolute inset-0 flex items-center justify-center bg-black/40">
            <Loader2 className="h-4 w-4 animate-spin text-white" />
          </span>
        )}
      </button>
      {id && !busy && (
        <button
          type="button"
          onClick={remove}
          aria-label={`Remover capa de ${label}`}
          title="Remover a foto de capa"
          className="absolute -top-2 -right-2 h-6 w-6 rounded-full border bg-background shadow-sm flex items-center justify-center text-destructive hover:bg-destructive hover:text-white transition-colors"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        className="hidden"
        onChange={(e) => onFile(e.target.files?.[0])}
      />
    </div>
  );
}

// ---------------------------------------------------------------- publicar na internet
function PublishCard({ form, set, dirty }: CardProps & { dirty: boolean }) {
  const steps: React.ReactNode[] = [
    <>
      Baixe o site do cardápio:
      <div className="mt-2">
        <Button variant="outline" asChild>
          <a href="/api/menu/site.zip" download>
            <Download className="h-4 w-4 mr-1" /> Baixar site do cardápio (.zip)
          </a>
        </Button>
        {dirty && (
          <p className="text-xs text-[color:var(--warning)] mt-1">
            Salve as alterações antes de baixar.
          </p>
        )}
      </div>
    </>,
    <>
      Abra{" "}
      <a
        href="https://app.netlify.com/drop"
        target="_blank"
        rel="noreferrer"
        className="font-semibold underline underline-offset-2"
      >
        app.netlify.com/drop
      </a>{" "}
      e arraste o arquivo baixado para a página (se não aceitar, descompacte e arraste a pasta).
    </>,
    <>
      Crie a conta grátis (ou entre) para <strong>guardar o site</strong>: sem conta, ele é apagado
      em pouco tempo. O endereço é algo como <em>nome-qualquer.netlify.app</em>; dá para trocar o
      nome nas configurações do site, no Netlify.
    </>,
    <>
      Cole aqui o endereço do site e salve:
      <Input
        className="mt-2"
        inputMode="url"
        aria-label="Endereço do cardápio na internet"
        placeholder="https://meu-restaurante.netlify.app"
        value={form.publicUrl}
        maxLength={300}
        onChange={(e) => set("publicUrl", e.target.value)}
      />
      <span className="block text-xs text-muted-foreground mt-1">
        O QR code passa a abrir este endereço.
      </span>
    </>,
  ];

  return (
    <Section
      title="Publicar na internet"
      desc="Opcional. Para o cliente abrir o cardápio de qualquer lugar — 4G, Instagram, Google Maps — publique uma cópia de graça no Netlify."
    >
      <ol className="space-y-4">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3 text-sm">
            <span className="h-6 w-6 shrink-0 rounded-full bg-primary text-primary-foreground text-xs font-semibold flex items-center justify-center">
              {i + 1}
            </span>
            <div className="min-w-0 flex-1 pt-0.5">{s}</div>
          </li>
        ))}
      </ol>
      <p className="text-sm mt-5 rounded-sm bg-muted px-3 py-2">
        <strong>Mudou pratos, preços ou fotos?</strong> A cópia da internet não muda sozinha: baixe
        o site de novo e arraste no seu site no Netlify (aba <em>Deploys</em>).
      </p>
    </Section>
  );
}

// ---------------------------------------------------------------- prévia
function PhonePreview({ version }: { version: number }) {
  return (
    <div className="hidden lg:block lg:sticky lg:top-6">
      <div className="text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground mb-2 text-center">
        Prévia no celular
      </div>
      <div className="mx-auto w-fit rounded-[2.25rem] border-[10px] border-[oklch(0.22_0.01_260)] bg-[oklch(0.22_0.01_260)] shadow-[var(--shadow-lg)]">
        <div className="w-[300px] h-[600px] overflow-hidden rounded-[1.6rem] bg-white">
          <iframe
            key={version}
            title="Prévia do cardápio digital"
            src={`/cardapio?previa=1&v=${version}`}
            className="block w-[375px] h-[750px] origin-top-left scale-[0.8] border-0"
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground text-center mt-2">
        <a href="/cardapio?previa=1" target="_blank" rel="noreferrer" className="underline">
          Abrir em outra aba
        </a>
      </p>
    </div>
  );
}
