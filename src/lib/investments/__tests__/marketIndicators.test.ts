import { describe, it, expect } from "vitest";
import {
  focusFor,
  formatIsoDate,
  formatRate,
  ipcaPeriod,
  monthLabel,
  normalizeIndicators,
  parseStored,
  selicDate,
  withLastKnown,
  type MarketIndicators,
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

  it("função sem as séries: history vira null, sem quebrar", () => {
    const r = normalizeIndicators({ selic: null, cdi: null, ipca12m: null, focus: {}, fetchedAt: "" });
    expect(r?.history).toEqual({ cdi: null, ipca: null });
  });

  it("history: ordena por data e descarta linha inválida", () => {
    const r = normalizeIndicators({
      history: {
        cdi: [
          { date: "2026-11-01", value: 0.97 },
          { date: "2026-10-01", value: 1.07 },
          { date: "2026-09-01", value: "x" },
        ],
        ipca: [],
      },
    });
    expect(r?.history.cdi).toEqual([
      { date: "2026-10-01", value: 1.07 },
      { date: "2026-11-01", value: 0.97 },
    ]);
    expect(r?.history.ipca).toBeNull();
  });

  it.each([[null], [undefined], ["x"]])("devolve null para %s", (v) => expect(normalizeIndicators(v)).toBeNull());
});

describe("formatação", () => {
  it("taxa em pt-BR", () => expect(formatRate(13.7)).toBe("13,70% a.a."));
  it("mês", () => {
    expect(monthLabel("2026-11")).toBe("nov/2026");
    expect(monthLabel("2016-12-01")).toBe("dez/2016");
  });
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

describe("último valor conhecido", () => {
  const now = new Date("2026-12-14T12:00:00Z");
  const last: MarketIndicators = {
    selic: { date: "2026-12-10", value: 13.5 },
    cdi: { date: "2026-12-10", value: 13.4 },
    ipca12m: null,
    focus: { ipca: null, selic: null },
    history: { cdi: null, ipca: null },
    fetchedAt: "2026-12-11T10:00:00Z",
  };
  const down: MarketIndicators = { ...last, selic: null, cdi: null, fetchedAt: "2026-12-14T12:00:00Z" };

  it("completa só o que faltou e guarda a data em que foi obtido", () => {
    const r = withLastKnown({ ...down, cdi: { date: "2026-12-11", value: 13.65 } }, last, now);
    expect(r?.selic?.value).toBe(13.5);
    expect(r?.cdi?.value).toBe(13.65);
    expect(r?.ipca12m).toBeNull();
    expect(r?.stale).toEqual({ selic: "2026-12-11T10:00:00Z" });
  });

  it("falhas seguidas não renovam a data do número guardado", () => {
    const first = withLastKnown(down, last, now)!;
    const again = withLastKnown(down, parseStored(JSON.stringify(first)), now);
    expect(again?.stale?.cdi).toBe("2026-12-11T10:00:00Z");
  });

  it("consulta inteira falhou: usa o guardado, até o limite de idade", () => {
    expect(withLastKnown(null, last, now)?.cdi?.value).toBe(13.4);
    expect(withLastKnown(null, last, new Date("2027-06-01T00:00:00Z"))?.cdi).toBeNull();
  });

  it("sem nada guardado, ou guardado estragado, segue como antes", () => {
    expect(withLastKnown(null, null, now)).toBeNull();
    expect(withLastKnown(down, parseStored("{quebrado"), now)).toBe(down);
  });
});
