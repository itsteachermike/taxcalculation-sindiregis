"""Gera src/data/crvas.json a partir dos CSVs em data/ (lista DETRAN + alíquotas)."""
import csv, json, pathlib
raiz = pathlib.Path(__file__).resolve().parent.parent
aliq = {r["municipio"]: r for r in csv.DictReader(open(raiz / "data/aliquotas_iss_21-01.csv", encoding="utf-8"))}
crvas = []
for r in csv.DictReader(open(raiz / "data/crvas_detran_2026-08-11.csv", encoding="utf-8")):
    a = aliq.get(r["municipio"], {})
    pct = a.get("aliquota_percentual") or ""
    crvas.append({
        "codigo": r["codigo"],
        "nome": r["nome_fantasia"],
        "municipio": r["municipio"],
        "rcpn": r["rcpn"],
        "aliquota": float(pct) / 100 if pct and a.get("tipo") == "percentual" else None,
        "confiancaAliquota": a.get("confianca") or "nao_encontrado",
    })
crvas.sort(key=lambda c: c["codigo"])
(raiz / "src/data/crvas.json").write_text(json.dumps(crvas, ensure_ascii=False, indent=1), encoding="utf-8")
print(len(crvas), "CRVAs;", sum(c["aliquota"] is not None for c in crvas), "com alíquota")
