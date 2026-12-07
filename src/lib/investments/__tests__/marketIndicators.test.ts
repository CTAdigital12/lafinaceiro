import { describe, it, expect } from "vitest";
import {
  focusFor,
  formatIsoDate,
  formatRate,
  ipcaPeriod,
  normalizeIndicators,
  selicDate,
} from "../marketIndicators";

describe("normalizeIndicators", () => {
  it("mantém o que tem a forma certa e zera o resto", () => {
    const r = normalizeIndicators({
      selic: { date: "2026-12-08", value: 13.75 },
      cdi: { date: "2026-12-03", value: "13,65" },
      ipca12m: null,
      focus: { ipca: { date: "2026-11-27", years: [{ year: 2026, median: 5.17 }, { year: "x", median: 1 }] }, selic: { date: "d", years: [] } },
      fetchedAt: "2026-12-06T10:00:00Z",
    });
    expect(r?.selic?.value).toBe(13.75);
    expect(r?.cdi).toBeNull();
    expect(r?.ipca12m).toBeNull();
    expect(r?.focus.ipca?.years).toEqual([{ year: 2026, median: 5.17 }]);
    expect(r?.focus.selic).toBeNull();
  });

  it.each([[null], [undefined], ["x"]])("devolve null para %s", (v) => expect(normalizeIndicators(v)).toBeNull());
});

describe("formatação", () => {
  it("taxa em pt-BR", () => expect(formatRate(13.7)).toBe("13,70% a.a."));
  it("data", () => expect(formatIsoDate("2026-12-08")).toBe("08/12/2026"));
  it("IPCA mostra o mês de referência, não o dia 1º", () => {
    expect(ipcaPeriod("2026-10-01")).toBe("12 meses até out/2026");
    expect(ipcaPeriod("2027-01-01")).toBe("12 meses até jan/2027");
  });
  it("Selic com data futura vale hoje", () => {
    expect(selicDate("2026-12-09", new Date(2026, 11, 7, 23, 30))).toBe("07/12/2026");
    expect(selicDate("2026-12-04", new Date(2026, 11, 7))).toBe("04/12/2026");
  });
  it("focusFor", () => {
    const f = { date: "d", years: [{ year: 2027, median: 5.2 }] };
    expect(focusFor(f, 2027)).toBe(5.2);
    expect(focusFor(f, 2030)).toBeNull();
    expect(focusFor(null, 2027)).toBeNull();
  });
});
