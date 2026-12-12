import { describe, it, expect } from "vitest";
import { benchmarkWindows } from "../benchmarkHistory";
import { months } from "./monthsFixture";

// CDI 1% e IPCA 0,5% ao mês, constantes: os resultados têm forma fechada.
// O CDI tem dez/2026 (mês parcial); o IPCA só vai até nov/2026, como no BCB.
const full = {
  cdi: months("2016-12", "2026-12", 1),
  ipca: months("2016-12", "2026-11", 0.5),
};

describe("benchmarkWindows", () => {
  const w = benchmarkWindows(full);
  const by = (n: number) => w.find((x) => x.months === n);

  it("entrega as 4 janelas quando há 10 anos de dados", () => {
    expect(w.map((x) => x.months)).toEqual([12, 36, 60, 120]);
  });

  it("termina no último mês que as duas séries têm, ignorando o CDI parcial", () => {
    expect(by(12)?.to).toBe("2026-11");
    expect(by(12)?.from).toBe("2025-12");
    expect(by(120)?.from).toBe("2016-12");
  });

  it("acumula com juros compostos", () => {
    expect(by(12)?.cdi).toBeCloseTo((1.01 ** 12 - 1) * 100, 6);
    expect(by(12)?.ipca).toBeCloseTo((1.005 ** 12 - 1) * 100, 6);
    expect(by(36)?.cdi).toBeCloseTo((1.01 ** 36 - 1) * 100, 6);
  });

  it("o real é a razão (1+CDI)/(1+IPCA), não a diferença", () => {
    const r = by(12)!;
    expect(r.cdiReal).toBeCloseTo(((1.01 ** 12) / (1.005 ** 12) - 1) * 100, 6);
    expect(r.cdiReal).not.toBeCloseTo(r.cdi - r.ipca, 1);
  });

  it("anualiza: em 12 meses é igual ao acumulado; com taxa constante, 10 anos dá o mesmo ao ano", () => {
    expect(by(12)?.cdiYearly).toBeCloseTo(by(12)!.cdi, 6);
    expect(by(120)?.cdiYearly).toBeCloseTo((1.01 ** 12 - 1) * 100, 6);
    expect(by(120)?.cdiRealYearly).toBeCloseTo(((1.01 ** 12) / (1.005 ** 12) - 1) * 100, 6);
  });

  it("só mostra as janelas que a série completa", () => {
    const short = benchmarkWindows({ cdi: months("2023-07", "2026-11", 1), ipca: months("2023-07", "2026-11", 0.5) });
    expect(short.map((x) => x.months)).toEqual([12, 36]);
  });

  it("buraco no meio da janela tira essa janela, sem completar com estimativa", () => {
    const gap = benchmarkWindows({
      cdi: months("2016-12", "2026-11", 1, ["2024-03"]),
      ipca: months("2016-12", "2026-11", 0.5),
    });
    // Mar/2024 falta: as janelas de 12 meses (dez/25–nov/26) seguem; 36, 60 e 120 cobrem o buraco.
    expect(gap.map((x) => x.months)).toEqual([12]);
  });

  it.each([
    ["sem histórico", null],
    ["só o CDI", { cdi: months("2025-01", "2026-11", 1), ipca: null }],
    ["só o IPCA", { cdi: null, ipca: months("2025-01", "2026-11", 0.5) }],
    ["séries sem mês em comum", { cdi: months("2020-01", "2020-12", 1), ipca: months("2025-01", "2025-12", 0.5) }],
  ])("devolve lista vazia: %s", (_n, h) => expect(benchmarkWindows(h)).toEqual([]));
});
