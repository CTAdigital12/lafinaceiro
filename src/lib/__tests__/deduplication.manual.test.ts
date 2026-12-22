import { describe, it, expect } from "vitest";
import { accountLookupRange, findAccountDuplicates, matchManualEntries } from "@/lib/deduplication";

/**
 * Lançamento feito à mão antes de importar o extrato.
 *
 * Caso real (13/10/2026): a PIX do Rulhan de R$ 425,24 foi lançada à mão como
 * "Airbnb - Rulhan"; o OFX trouxe "PIX TRANSF Rulhan 13 10" e a importação a
 * gravou de novo — a regra exata compara o texto do banco, que o manual não tem.
 */

const NADA = { items: new Set<number>(), existingIds: new Set<string>() };

const manual = (over: Partial<Parameters<typeof matchManualEntries>[1][number]> = {}) => ({
  id: "manual",
  date: "2026-10-13",
  description: "Airbnb - Rulhan",
  original_description: null,
  amount: 425.24,
  type: "income",
  ...over,
});

const PIX = { date: "2026-10-13", description: "PIX TRANSF Rulhan 13 10", amount: 425.24, type: "income" };

describe("matchManualEntries", () => {
  it("reconhece a PIX lançada à mão com outra descrição", () => {
    const existing = [manual()];
    // A regra exata não pega — é por isso que a linha entrava de novo.
    expect(findAccountDuplicates([PIX], existing).size).toBe(0);

    const m = matchManualEntries([PIX], existing, NADA);
    expect(m.get(0)?.id).toBe("manual");
  });

  it("aceita data até 3 dias de distância e recusa 4", () => {
    expect(matchManualEntries([PIX], [manual({ date: "2026-10-10" })], NADA).size).toBe(1);
    expect(matchManualEntries([PIX], [manual({ date: "2026-10-16" })], NADA).size).toBe(1);
    expect(matchManualEntries([PIX], [manual({ date: "2026-10-09" })], NADA).size).toBe(0);
  });

  it("não casa direção oposta nem valor diferente", () => {
    expect(matchManualEntries([PIX], [manual({ type: "expense" })], NADA).size).toBe(0);
    expect(matchManualEntries([PIX], [manual({ amount: 425.3 })], NADA).size).toBe(0);
  });

  it("lançamento importado não é candidato: já tem a sua linha de extrato", () => {
    // Dois PIX iguais em dias seguidos: o de ontem, já importado, não pode
    // esconder o de hoje.
    const ontem = manual({ date: "2026-10-12", description: "PIX TRANSF Rulhan 12 10", original_description: "PIX TRANSF Rulhan 12 10" });
    expect(matchManualEntries([PIX], [ontem], NADA).size).toBe(0);
  });

  describe("importado com a data mudada depois (caso de 21/12/2026)", () => {
    // O pagamento da fatura entrou em 14/12, foi movido para 13/12 para
    // acompanhar a planilha do cartão, e o extrato da conta seguiu dizendo 14/12.
    const FATURA = { date: "2026-12-14", description: "FATURA PAGA Personnalite", amount: 8254.48, type: "expense" };
    const movido = manual({
      id: "pagamento",
      date: "2026-12-13",
      description: "FATURA PAGA Personnalite",
      original_description: "FATURA PAGA Personnalite",
      amount: 8254.48,
      type: "expense",
    });

    it("reconhece a mesma linha do banco a 1 dia de distância", () => {
      // A regra exata exige o mesmo dia — por isso entrou duas vezes.
      expect(findAccountDuplicates([FATURA], [movido]).size).toBe(0);
      expect(matchManualEntries([FATURA], [movido], NADA).get(0)?.id).toBe("pagamento");
    });

    it("compara o texto sem caixa nem espaços extras", () => {
      const item = { ...FATURA, description: "  fatura paga PERSONNALITE " };
      expect(matchManualEntries([item], [movido], NADA).size).toBe(1);
    });

    it("não passa de 3 dias", () => {
      expect(matchManualEntries([FATURA], [movido], NADA).size).toBe(1);
      expect(matchManualEntries([FATURA], [{ ...movido, date: "2026-12-10" }], NADA).size).toBe(0);
    });

    it("sem o texto da linha (caminho da fatura do cartão), importado segue fora", () => {
      const { description: _semTexto, ...semTexto } = FATURA;
      expect(matchManualEntries([semTexto], [movido], NADA).size).toBe(0);
    });

    it("o que já casou no dia certo não é usado de novo", () => {
      // Dois rendimentos iguais em dias próximos: o de 03/12 já casou pela
      // regra exata e não pode esconder o de 05/12.
      const rend = (id: string, date: string) =>
        manual({ id, date, description: "REND PAGO APLIC AUT MAIS", original_description: "REND PAGO APLIC AUT MAIS", amount: 0.02, type: "income" });
      const linhas = [
        { date: "2026-12-03", description: "REND PAGO APLIC AUT MAIS", amount: 0.02, type: "income" },
        { date: "2026-12-05", description: "REND PAGO APLIC AUT MAIS", amount: 0.02, type: "income" },
      ];
      const existentes = [rend("dia3", "2026-12-03")];
      const exatas = findAccountDuplicates(linhas, existentes);
      expect([...exatas.keys()]).toEqual([0]);

      const m = matchManualEntries(linhas, existentes, {
        items: new Set(exatas.keys()),
        existingIds: new Set([...exatas.values()].flatMap((r) => r.splitMemberIds)),
      });
      expect(m.size).toBe(0);
    });
  });

  it("respeita o que a regra exata já resolveu", () => {
    expect(matchManualEntries([PIX], [manual()], { items: new Set([0]), existingIds: new Set() }).size).toBe(0);
    expect(matchManualEntries([PIX], [manual()], { items: new Set(), existingIds: new Set(["manual"]) }).size).toBe(0);
  });

  it("um manual casa com uma linha só", () => {
    const m = matchManualEntries([PIX, { ...PIX }], [manual()], NADA);
    expect([...m.keys()]).toEqual([0]);
  });

  it("entre dois candidatos, fica o de data mais próxima", () => {
    const longe = manual({ id: "longe", date: "2026-10-10" });
    const perto = manual({ id: "perto", date: "2026-10-14" });
    expect(matchManualEntries([PIX], [longe, perto], NADA).get(0)?.id).toBe("perto");
  });

  it("divisão manual conta pelo valor somado e devolve todas as partes", () => {
    const partes = [
      manual({ id: "p1", amount: 300, split_group_id: "g", split_parent_id: null }),
      manual({ id: "p2", amount: 125.24, split_group_id: "g", split_parent_id: "p1" }),
    ];
    const m = matchManualEntries([PIX], partes, NADA);
    expect(m.get(0)?.splitMemberIds.sort()).toEqual(["p1", "p2"]);
  });
});

describe("accountLookupRange", () => {
  it("cobre do primeiro ao último dia do extrato, com a folga do casamento manual", () => {
    const extrato = [{ date: "2026-10-13" }, { date: "2026-10-01" }, { date: "2026-10-20" }];
    expect(accountLookupRange(extrato)).toEqual({ from: "2026-09-28", to: "2026-10-23" });
  });

  it("atravessa a virada de ano", () => {
    expect(accountLookupRange([{ date: "2026-01-02" }, { date: "2026-12-30" }])).toEqual({
      from: "2025-12-30",
      to: "2027-01-02",
    });
  });

  it("ignora data ilegível e devolve null quando nenhuma é legível", () => {
    expect(accountLookupRange([{ date: "lixo" }, { date: "2026-10-13" }])).toEqual({ from: "2026-10-10", to: "2026-10-16" });
    expect(accountLookupRange([{ date: "" }])).toBeNull();
    expect(accountLookupRange([])).toBeNull();
  });

  it("lê exatamente o que o casamento manual aceita: nem um dia a menos", () => {
    // Se a janela de matchManualEntries crescer e esta não, o manual fica fora
    // da busca e a linha do extrato volta a entrar duplicada.
    const r = accountLookupRange([PIX])!;
    for (const date of ["2026-10-09", "2026-10-10", "2026-10-13", "2026-10-16", "2026-10-17"]) {
      const casa = matchManualEntries([PIX], [manual({ date })], NADA).size === 1;
      expect(date >= r.from && date <= r.to, date).toBe(casa);
    }
  });
});
