"use client";
import { jsPDF } from "jspdf";
import type { ResultadoCalculo } from "./calculo";
import { CONTATO } from "./contato";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const mesBr = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;

export interface DadosRelatorio {
  titular: string;
  crva: string;
  municipio: string;
  aliquota: number;
  indiceNome: string;
  dataBase: string;
  resultado: ResultadoCalculo;
}

/** Gera e baixa o relatório em PDF, inteiramente no navegador. */
export function baixarRelatorioPdf(d: DadosRelatorio) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const azul: [number, number, number] = [30, 58, 95];
  let y = 20;

  doc.setFillColor(...azul);
  doc.rect(0, 0, 210, 28, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("SINDIREGIS", 15, 13);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.text("Estimativa de restituição de ISSQN – CRVA", 15, 21);
  y = 40;

  doc.setTextColor(30, 30, 30);
  doc.setFontSize(10);
  const linha = (rotulo: string, valor: string) => {
    doc.setFont("helvetica", "bold");
    doc.text(rotulo, 15, y);
    doc.setFont("helvetica", "normal");
    doc.text(valor, 60, y);
    y += 6;
  };
  linha("Titular", d.titular);
  linha("CRVA", `${d.crva} – ${d.municipio}`);
  linha("Alíquota de ISS", `${(d.aliquota * 100).toFixed(2).replace(".", ",")}%`);
  linha("Índice de correção", d.indiceNome);
  linha("Data-base", mesBr(d.dataBase));
  linha("Período", `${mesBr(d.resultado.linhas[0].competencia)} a ${mesBr(d.resultado.linhas.at(-1)!.competencia)}`);
  linha("Meses", `${d.resultado.mesesInformados} ${d.resultado.mesesInformados === 1 ? "informado" : "informados"}, ${d.resultado.mesesEstimados} estimados pela média`);

  y += 4;
  doc.setDrawColor(...azul);
  doc.setLineWidth(0.6);
  doc.roundedRect(15, y, 180, 26, 3, 3);
  doc.setFontSize(10);
  doc.text("Valor estimado a recuperar (corrigido)", 20, y + 9);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(...azul);
  doc.text(brl(d.resultado.totalCorrigido), 20, y + 20);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(90, 90, 90);
  doc.text(`ISS pago sem correção: ${brl(d.resultado.totalOriginal)}`, 120, y + 20);
  y += 36;

  // Resumo por ano
  const porAno = new Map<string, { original: number; corrigido: number }>();
  for (const l of d.resultado.linhas) {
    const a = l.competencia.slice(0, 4);
    const v = porAno.get(a) ?? { original: 0, corrigido: 0 };
    v.original += l.issOriginal;
    v.corrigido += l.issCorrigido;
    porAno.set(a, v);
  }
  doc.setTextColor(30, 30, 30);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Ano", 15, y);
  doc.text("ISS pago", 110, y, { align: "right" });
  doc.text("Corrigido", 195, y, { align: "right" });
  y += 2;
  doc.setLineWidth(0.2);
  doc.line(15, y, 195, y);
  y += 5;
  doc.setFont("helvetica", "normal");
  for (const [ano, v] of porAno) {
    doc.text(ano, 15, y);
    doc.text(brl(v.original), 110, y, { align: "right" });
    doc.text(brl(v.corrigido), 195, y, { align: "right" });
    y += 6;
  }

  y += 6;
  doc.setFontSize(8);
  doc.setTextColor(90, 90, 90);
  const notas = [
    "Estimativa sem valor de cálculo judicial. O valor final depende dos comprovantes de recolhimento, da decisão judicial e da legislação municipal.",
    "Base: remuneração líquida (base tributável) dos relatórios do DETRAN-RS × alíquota municipal de ISS. Meses não enviados foram estimados pela média dos enviados.",
    "Fundamento: REsp 2.125.340/RS (STJ). Correção: EC 113/2021, art. 3º, e EC 136/2025.",
  ];
  for (const n of notas) {
    const partes = doc.splitTextToSize(n, 180);
    doc.text(partes, 15, y);
    y += partes.length * 4 + 1;
  }

  y = Math.max(y + 6, 250);
  doc.setFillColor(245, 246, 248);
  doc.rect(15, y, 180, 22, "F");
  doc.setTextColor(30, 30, 30);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(CONTATO.escritorio, 20, y + 7);
  doc.setFont("helvetica", "normal");
  doc.text(`WhatsApp: ${CONTATO.whatsappTexto}   ·   Email: ${CONTATO.email}`, 20, y + 14);
  doc.setFontSize(8);
  doc.text(`Gerado em ${new Date().toLocaleString("pt-BR")}`, 20, y + 19);

  doc.save(`estimativa-restituicao-issqn-${d.crva}.pdf`);
}
