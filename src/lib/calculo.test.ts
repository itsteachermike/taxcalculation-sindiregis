import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calcularRestituicao,
  fatorCorrecao,
  somarMeses,
  type SerieIndice,
} from "./calculo.ts";

// Relatório DETRAN-RS real enviado pelo cliente: CRVA0005 Porto Alegre, 10/2026.
const OUT_2026 = { competencia: "2026-10", baseLiquida: 153_779.85 };

test("somarMeses atravessa anos", () => {
  assert.equal(somarMeses("2026-11", 2), "2027-01");
  assert.equal(somarMeses("2026-01", -1), "2025-12");
  assert.equal(somarMeses("2026-12", -60), "2021-12");
});

test("ISS recuperável do relatório de 10/2026 a 5% = R$ 7.688,99", () => {
  const r = calcularRestituicao([OUT_2026], { aliquota: 0.05, dataBase: "2026-11", meses: 1 });
  assert.equal(r.linhas.length, 1);
  assert.equal(r.linhas[0].issOriginal, 7688.99);
  assert.equal(r.linhas[0].estimado, false);
  assert.equal(r.totalCorrigido, 7688.99); // sem índice
});

test("um único mês projetado para 60 meses sem correção", () => {
  const r = calcularRestituicao([OUT_2026], { aliquota: 0.05, dataBase: "2026-12" });
  assert.equal(r.linhas.length, 60);
  assert.equal(r.mesesInformados, 1);
  assert.equal(r.mesesEstimados, 59);
  assert.equal(r.linhas[0].competencia, "2021-12");
  assert.equal(r.linhas[59].competencia, "2026-11");
  assert.equal(r.totalOriginal, 461_339.4); // 7.688,99 × 60
});

test("média usa apenas os meses enviados", () => {
  const r = calcularRestituicao(
    [
      { competencia: "2026-09", baseLiquida: 100_000 },
      { competencia: "2026-10", baseLiquida: 200_000 },
    ],
    { aliquota: 0.04, dataBase: "2026-12", meses: 4 },
  );
  assert.equal(r.mediaBaseMensal, 150_000);
  assert.deepEqual(
    r.linhas.map((l) => [l.competencia, l.base, l.estimado]),
    [
      ["2026-08", 150_000, true],
      ["2026-09", 100_000, false],
      ["2026-10", 200_000, false],
      ["2026-11", 150_000, true],
    ],
  );
  assert.equal(r.totalOriginal, 24_000);
});

test("SELIC simples: soma das taxas + 1% no mês final", () => {
  const selic: SerieIndice = {
    id: "selic",
    nome: "SELIC",
    modo: "simples",
    taxaMesFinal: 1,
    taxas: { "2026-08": 1.0, "2026-09": 1.1, "2026-10": 0.9 },
  };
  // Pago em 2026-07, data-base 2026-11: soma ago+set+out = 3,0 + 1 = 4%.
  assert.equal(fatorCorrecao(selic, "2026-07", "2026-11"), 1.04);
});

test("índice composto multiplica as taxas", () => {
  const ipca: SerieIndice = {
    id: "ipca",
    nome: "IPCA",
    modo: "composto",
    taxas: { "2026-08": 1, "2026-09": 1 },
  };
  const f = fatorCorrecao(ipca, "2026-07", "2026-10");
  assert.ok(Math.abs(f - 1.0201) < 1e-12);
});

test("meses sem taxa publicada são sinalizados", () => {
  const selic: SerieIndice = { id: "s", nome: "S", modo: "simples", taxas: { "2026-09": 1 } };
  const r = calcularRestituicao([{ competencia: "2026-08", baseLiquida: 1000 }], {
    aliquota: 0.05,
    dataBase: "2026-12",
    meses: 4,
    indice: selic,
  });
  assert.ok(r.mesesSemIndice.includes("2026-10"));
});

test("rejeita alíquota em percentual", () => {
  assert.throws(() => calcularRestituicao([OUT_2026], { aliquota: 5, dataBase: "2026-12" }));
});
