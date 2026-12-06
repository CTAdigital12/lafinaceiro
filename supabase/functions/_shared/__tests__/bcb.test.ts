import { describe, it, expect } from "vitest";
import { brDateToIso, focusUrl, parseFocus, parseSgsLatest, sgsUrl } from "../bcb.ts";

describe("brDateToIso", () => {
  it("converte dd/mm/aaaa", () => expect(brDateToIso("08/12/2026")).toBe("2026-12-08"));
  it.each([[""], ["2026-12-08"], ["8/12/2026"], [null], [20261208]])("rejeita %s", (v) =>
    expect(brDateToIso(v)).toBeNull(),
  );
});

describe("parseSgsLatest", () => {
  it("lê a última leitura", () => {
    expect(
      parseSgsLatest([
        { data: "02/12/2026", valor: "13.65" },
        { data: "03/12/2026", valor: "13.70" },
      ]),
    ).toEqual({ date: "2026-12-03", value: 13.7 });
  });

  it("aceita vírgula decimal", () => {
    expect(parseSgsLatest([{ data: "01/10/2026", valor: "4,63" }])?.value).toBe(4.63);
  });

  // Fail-closed: nenhum destes pode virar número.
  it.each([
    ["não é lista", { erro: 1 }],
    ["lista vazia", []],
    ["valor não numérico", [{ data: "01/10/2026", valor: "n/d" }]],
    ["valor vazio", [{ data: "01/10/2026", valor: "" }]],
    ["data inválida", [{ data: "outubro", valor: "4.63" }]],
    ["null", null],
  ])("devolve null: %s", (_nome, payload) => {
    expect(parseSgsLatest(payload)).toBeNull();
  });
});

describe("parseFocus", () => {
  const row = (Data: string, DataReferencia: string, Mediana: number) => ({ Data, DataReferencia, Mediana });

  it("fica só com a pesquisa mais recente, ordenada por ano", () => {
    expect(
      parseFocus({
        value: [
          row("2026-11-20", "2026", 5.0),
          row("2026-11-27", "2027", 5.1885),
          row("2026-11-27", "2026", 5.1715),
          row("2026-11-20", "2027", 4.9),
        ],
      }),
    ).toEqual({
      date: "2026-11-27",
      years: [
        { year: 2026, median: 5.1715 },
        { year: 2027, median: 5.1885 },
      ],
    });
  });

  it("ignora linhas malformadas sem derrubar as boas", () => {
    const r = parseFocus({ value: [row("2026-11-27", "x", 1), row("2026-11-27", "2028", 4)] });
    expect(r?.years).toEqual([{ year: 2028, median: 4 }]);
  });

  it.each([[null], [{}], [{ value: [] }], [{ value: [{ Data: 1 }] }]])("devolve null: %j", (p) => {
    expect(parseFocus(p)).toBeNull();
  });
});

describe("URLs", () => {
  it("SGS pede só a última leitura", () => {
    expect(sgsUrl(432)).toBe("https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados/ultimos/1?formato=json");
  });

  // Forma validada contra a Olinda real: com `$` e aspas codificados de outro
  // jeito o serviço responde 400 (Edm.Boolean × Edm.String).
  it("Focus usa %27 e %20 literais no filtro", () => {
    const u = focusUrl("IPCA");
    expect(u).toContain("$filter=Indicador%20eq%20%27IPCA%27%20and%20baseCalculo%20eq%200");
    expect(u).toContain("$orderby=Data%20desc");
  });
});
