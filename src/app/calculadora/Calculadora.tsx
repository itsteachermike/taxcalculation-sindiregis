"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Cabecalho } from "@/components/Cabecalho";
import { calcularRestituicao, mesAtual, type ResultadoCalculo, type SerieIndice } from "@/lib/calculo";
import { CRVAS, buscarCrva } from "@/lib/crvas";
import { INDICES, INDICE_PADRAO, type DefinicaoIndice } from "@/lib/indices";
import { prepararArquivo } from "@/lib/imagem";
import { baixarRelatorioPdf } from "@/lib/pdf";
import { CONTATO } from "@/lib/contato";

interface Relatorio {
  chave: string;
  nomeArquivo: string;
  status: "enviando" | "pronto" | "erro";
  arquivoId: string | null;
  competencia: string; // AAAA-MM
  base: string; // texto digitado, formato BR
  avisos: string[];
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const paraTextoBr = (v: number | null | undefined) =>
  v == null ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const deTextoBr = (s: string) => {
  const n = Number(s.replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, ""));
  return s.trim() && Number.isFinite(n) ? n : null;
};

const meses = (n: number, adj: string) => (n === 1 ? `1 mês ${adj}` : `${n} meses ${adj}s`);

const campo =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-marca focus:ring-2 focus:ring-marca/20";
const cartao = "rounded-2xl border border-slate-200 bg-white p-6 shadow-sm";

export function Calculadora({ emailLogin }: { emailLogin: string }) {
  const router = useRouter();
  const [titular, setTitular] = useState("");
  const [emailContato, setEmailContato] = useState(emailLogin);
  const [telefone, setTelefone] = useState("");
  const [crvaCodigo, setCrvaCodigo] = useState("");
  const [aliquotaTxt, setAliquotaTxt] = useState("");
  const [indiceId, setIndiceId] = useState<DefinicaoIndice["id"]>(INDICE_PADRAO);
  const [series, setSeries] = useState<Partial<Record<DefinicaoIndice["id"], SerieIndice>>>({});
  const [relatorios, setRelatorios] = useState<Relatorio[]>([]);
  const [consentimento, setConsentimento] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [final, setFinal] = useState<{ resultado: ResultadoCalculo; dataBase: string } | null>(null);
  const inputArquivo = useRef<HTMLInputElement>(null);

  const crva = buscarCrva(crvaCodigo);
  const aliquota = (() => {
    const n = deTextoBr(aliquotaTxt);
    return n == null ? null : n / 100;
  })();

  // Preenche a alíquota conhecida quando o CRVA muda
  useEffect(() => {
    if (crva?.aliquota != null) setAliquotaTxt(paraTextoBr(crva.aliquota * 100));
  }, [crva?.codigo]); // eslint-disable-line react-hooks/exhaustive-deps

  // Carrega a série do índice escolhido
  useEffect(() => {
    if (series[indiceId]) return;
    fetch(`/api/indices?id=${indiceId}`)
      .then((r) => (r.status === 401 ? router.replace("/") : r.json()))
      .then((j) => j?.ok && setSeries((s) => ({ ...s, [indiceId]: j.serie })))
      .catch(() => setErro("Não foi possível carregar o índice de correção."));
  }, [indiceId, series, router]);

  // Ao fechar a aba ou sair da página, encerra a sessão e apaga os documentos
  useEffect(() => {
    const aoSair = () => navigator.sendBeacon("/api/auth/sair");
    window.addEventListener("pagehide", aoSair);
    return () => window.removeEventListener("pagehide", aoSair);
  }, []);

  const lancamentos = relatorios
    .map((r) => ({ arquivoId: r.arquivoId, competencia: r.competencia, baseLiquida: deTextoBr(r.base) }))
    .filter((l): l is { arquivoId: string | null; competencia: string; baseLiquida: number } =>
      /^\d{4}-\d{2}$/.test(l.competencia) && l.baseLiquida != null,
    );

  const previa = useMemo(() => {
    if (!lancamentos.length || aliquota == null || aliquota <= 0 || aliquota >= 1) return null;
    try {
      return calcularRestituicao(lancamentos, { aliquota, dataBase: mesAtual(), indice: series[indiceId] ?? null });
    } catch {
      return null;
    }
  }, [lancamentos, aliquota, series, indiceId]);

  async function adicionarArquivos(lista: FileList | null) {
    if (!lista) return;
    const novos = Array.from(lista);
    for (const original of novos) {
      const chave = crypto.randomUUID();
      setRelatorios((rs) => [
        ...rs,
        { chave, nomeArquivo: original.name, status: "enviando", arquivoId: null, competencia: "", base: "", avisos: [] },
      ]);
      try {
        const f = await prepararArquivo(original);
        const fd = new FormData();
        fd.append("arquivo", f);
        const r = await fetch("/api/arquivos", { method: "POST", body: fd });
        if (r.status === 401) return router.replace("/");
        const j = await r.json();
        if (!j.ok) throw new Error(j.mensagem);
        const x = j.extracao;
        if (x?.codigo_crva && !crvaCodigo) setCrvaCodigo((atual) => atual || x.codigo_crva);
        setRelatorios((rs) =>
          rs.map((rel) =>
            rel.chave === chave
              ? {
                  ...rel,
                  status: "pronto",
                  arquivoId: j.id,
                  competencia: x?.competencia ?? "",
                  base: paraTextoBr(x?.remuneracao_liquida),
                  avisos: j.avisos ?? [],
                }
              : rel,
          ),
        );
      } catch (e) {
        setRelatorios((rs) =>
          rs.map((rel) =>
            rel.chave === chave
              ? { ...rel, status: "erro", avisos: [e instanceof Error ? e.message : "Falha no envio."] }
              : rel,
          ),
        );
      }
    }
    if (inputArquivo.current) inputArquivo.current.value = "";
  }

  async function remover(rel: Relatorio) {
    setRelatorios((rs) => rs.filter((r) => r.chave !== rel.chave));
    if (rel.arquivoId) await fetch(`/api/arquivos?id=${rel.arquivoId}`, { method: "DELETE" });
  }

  function atualizar(chave: string, mudanca: Partial<Relatorio>) {
    setRelatorios((rs) => rs.map((r) => (r.chave === chave ? { ...r, ...mudanca } : r)));
  }

  const competenciasRepetidas = new Set(
    lancamentos.map((l) => l.competencia).filter((c, i, a) => a.indexOf(c) !== i),
  );
  const pronto =
    titular.trim().length >= 3 &&
    /\S+@\S+\.\S+/.test(emailContato) &&
    telefone.replace(/\D/g, "").length >= 10 &&
    !!crva &&
    aliquota != null &&
    aliquota >= 0.02 &&
    aliquota <= 0.05 &&
    lancamentos.length > 0 &&
    !relatorios.some((r) => r.status === "enviando") &&
    competenciasRepetidas.size === 0 &&
    consentimento;

  async function enviar() {
    setEnviando(true);
    setErro(null);
    const r = await fetch("/api/enviar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        titular,
        emailContato,
        telefone,
        crvaCodigo,
        aliquota,
        indice: indiceId,
        lancamentos,
        consentimento,
      }),
    });
    setEnviando(false);
    if (r.status === 401) return router.replace("/");
    const j = await r.json().catch(() => ({}));
    if (!j.ok) return setErro(j.mensagem ?? "Erro ao enviar.");
    setRelatorios([]);
    setFinal({ resultado: j.resultado, dataBase: j.dataBase });
    window.scrollTo({ top: 0 });
  }

  async function encerrar() {
    await fetch("/api/auth/sair", { method: "POST" });
    router.replace("/");
  }

  const botaoSair = (
    <button onClick={encerrar} className="text-sm text-slate-600 underline">
      Encerrar sessão
    </button>
  );
  const indiceNome = INDICES.find((i) => i.id === indiceId)!.nome.replace(" (padrão)", "");

  // ---------- Tela final: relatório ----------
  if (final && crva && aliquota != null) {
    const r = final.resultado;
    return (
      <>
        <Cabecalho direita={botaoSair} />
        <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-5 py-10">
          <div className={`${cartao} text-center`}>
            <p className="text-sm text-slate-500">Valor estimado a recuperar, corrigido ({indiceNome})</p>
            <p className="mt-2 text-4xl font-semibold text-marca">{brl(r.totalCorrigido)}</p>
            <p className="mt-2 text-sm text-slate-500">ISS pago sem correção: {brl(r.totalOriginal)}</p>
            <p className="mt-4 text-sm text-slate-600">
              {crva.codigo} – {crva.municipio} · {meses(r.mesesInformados, "informado")}
              {r.mesesEstimados > 0 && `, ${r.mesesEstimados} estimados pela média`}
            </p>
            <button
              onClick={() =>
                baixarRelatorioPdf({
                  titular,
                  crva: crva.codigo,
                  municipio: crva.municipio,
                  aliquota,
                  indiceNome,
                  dataBase: final.dataBase,
                  resultado: r,
                })
              }
              className="mt-6 rounded-lg bg-marca px-5 py-3 font-medium text-white hover:opacity-90"
            >
              Baixar relatório em PDF
            </button>
          </div>
          <div className={cartao}>
            <p className="font-medium">Próximo passo: fale com a advogada</p>
            <p className="mt-1 text-sm text-slate-600">{CONTATO.escritorio}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <a href={CONTATO.whatsappLink} target="_blank" rel="noreferrer" className="rounded-lg bg-green-600 px-4 py-2.5 text-sm font-medium text-white">
                WhatsApp {CONTATO.whatsappTexto}
              </a>
              <a href={`mailto:${CONTATO.email}`} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium">
                {CONTATO.email}
              </a>
            </div>
          </div>
          <p className="text-center text-xs text-slate-500">
            Seus documentos foram enviados à advogada e apagados deste sistema. Esta é uma estimativa e não
            garante o valor final, que depende da ação judicial.
          </p>
        </main>
      </>
    );
  }

  // ---------- Formulário ----------
  return (
    <>
      <Cabecalho direita={botaoSair} />
      <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-5 py-8">
        <section className={cartao}>
          <h2 className="text-lg font-semibold">1. Relatórios do DETRAN</h2>
          <p className="mt-1 text-sm text-slate-600">
            Envie o relatório mensal <b>“Totais de Remuneração”</b> do DETRAN (PDF ou foto). Pode ser só alguns
            meses: os demais serão estimados pela média. Quanto mais meses, mais precisa a estimativa.
          </p>
          <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center hover:border-marca">
            <span className="font-medium text-marca">Escolher arquivos ou tirar foto</span>
            <span className="mt-1 text-xs text-slate-500">PDF, JPG ou PNG · vários de uma vez</span>
            <input
              ref={inputArquivo}
              type="file"
              multiple
              accept="application/pdf,image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => adicionarArquivos(e.target.files)}
            />
          </label>

          {relatorios.length > 0 && (
            <ul className="mt-4 divide-y divide-slate-100">
              {relatorios.map((rel) => (
                <li key={rel.chave} className="py-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="truncate text-sm text-slate-500">{rel.nomeArquivo}</p>
                    <button onClick={() => remover(rel)} className="shrink-0 text-xs text-red-600 underline">
                      remover
                    </button>
                  </div>
                  {rel.status === "enviando" ? (
                    <p className="mt-2 text-sm text-slate-500">Lendo o documento…</p>
                  ) : rel.status === "erro" ? (
                    <p className="mt-2 text-sm text-red-600">{rel.avisos.join(" ")}</p>
                  ) : (
                    <>
                      <div className="mt-2 grid grid-cols-2 gap-3">
                        <label className="text-xs text-slate-600">
                          Competência
                          <input
                            type="month"
                            value={rel.competencia}
                            onChange={(e) => atualizar(rel.chave, { competencia: e.target.value })}
                            className={campo}
                          />
                        </label>
                        <label className="text-xs text-slate-600">
                          Remuneração líquida (R$)
                          <input
                            inputMode="decimal"
                            value={rel.base}
                            onChange={(e) => atualizar(rel.chave, { base: e.target.value })}
                            className={campo}
                            placeholder="0,00"
                          />
                        </label>
                      </div>
                      {competenciasRepetidas.has(rel.competencia) && (
                        <p className="mt-1 text-xs text-red-600">Competência repetida: remova um dos relatórios.</p>
                      )}
                      {rel.avisos.map((a, i) => (
                        <p key={i} className="mt-1 text-xs text-amber-700">⚠ {a}</p>
                      ))}
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          {relatorios.some((r) => r.status === "pronto") && (
            <p className="mt-3 text-xs text-slate-500">
              Os valores foram lidos automaticamente. Confira com o relatório e corrija se necessário.
            </p>
          )}
        </section>

        <section className={cartao}>
          <h2 className="text-lg font-semibold">2. Seus dados</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-sm text-slate-700 sm:col-span-2">
              CRVA
              <input
                list="lista-crvas"
                value={crvaCodigo}
                onChange={(e) => setCrvaCodigo(e.target.value.toUpperCase().split(" ")[0])}
                className={campo}
                placeholder="Ex.: CRVA0005"
              />
              <datalist id="lista-crvas">
                {CRVAS.map((c) => (
                  <option key={c.codigo} value={c.codigo}>
                    {c.nome} – {c.municipio}
                  </option>
                ))}
              </datalist>
              {crva && <span className="mt-1 block text-xs text-slate-500">{crva.nome} – {crva.municipio}</span>}
            </label>
            <label className="text-sm text-slate-700 sm:col-span-2">
              Nome do titular
              <input value={titular} onChange={(e) => setTitular(e.target.value)} className={campo} autoComplete="name" />
            </label>
            <label className="text-sm text-slate-700">
              Email para contato
              <input type="email" value={emailContato} onChange={(e) => setEmailContato(e.target.value)} className={campo} />
            </label>
            <label className="text-sm text-slate-700">
              Telefone / WhatsApp
              <input type="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} className={campo} placeholder="(51) 99999-9999" autoComplete="tel" />
            </label>
          </div>
        </section>

        <section className={cartao}>
          <h2 className="text-lg font-semibold">3. Alíquota e correção</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-sm text-slate-700">
              Alíquota de ISS do município (%)
              <input inputMode="decimal" value={aliquotaTxt} onChange={(e) => setAliquotaTxt(e.target.value)} className={campo} placeholder="Ex.: 5,00" />
              <span className="mt-1 block text-xs text-slate-500">
                {crva?.aliquota != null && crva.confiancaAliquota !== "alta"
                  ? "Valor sugerido pela nossa pesquisa: confira na sua guia de ISS."
                  : crva && crva.aliquota == null
                    ? "Informe a alíquota que aparece na sua guia de ISS (imposto ÷ receita bruta)."
                    : "Entre 2% e 5%, conforme a lei do seu município."}
              </span>
            </label>
            <label className="text-sm text-slate-700">
              Índice de correção
              <select value={indiceId} onChange={(e) => setIndiceId(e.target.value as DefinicaoIndice["id"])} className={campo}>
                {INDICES.map((i) => (
                  <option key={i.id} value={i.id}>{i.nome}</option>
                ))}
              </select>
              <span className="mt-1 block text-xs text-slate-500">{INDICES.find((i) => i.id === indiceId)!.descricao}</span>
            </label>
          </div>
        </section>

        <section className={`${cartao} bg-marca-claro`}>
          <p className="text-sm text-slate-600">Prévia da estimativa</p>
          <p className="mt-1 text-3xl font-semibold text-marca">{previa ? brl(previa.totalCorrigido) : "—"}</p>
          {previa && (
            <p className="mt-1 text-sm text-slate-600">
              {meses(previa.mesesInformados, "informado")}, {previa.mesesEstimados} estimados · ISS sem correção{" "}
              {brl(previa.totalOriginal)}
            </p>
          )}

          <label className="mt-6 flex items-start gap-3 text-sm text-slate-700">
            <input type="checkbox" checked={consentimento} onChange={(e) => setConsentimento(e.target.checked)} className="mt-1 h-4 w-4" />
            <span>
              Autorizo o envio dos documentos e dos meus dados de contato à advogada do Sindiregis
              ({CONTATO.email}) para análise da ação de restituição. Os documentos são apagados deste sistema
              logo após o envio; nome, contato e valor estimado ficam guardados (LGPD).
            </span>
          </label>
          {erro && <p className="mt-3 text-sm text-red-600">{erro}</p>}
          <button
            onClick={enviar}
            disabled={!pronto || enviando}
            className="mt-4 w-full rounded-lg bg-marca px-4 py-3 font-medium text-white hover:opacity-90 disabled:opacity-40"
          >
            {enviando ? "Enviando…" : "Enviar e ver o relatório"}
          </button>
        </section>
      </main>
    </>
  );
}
