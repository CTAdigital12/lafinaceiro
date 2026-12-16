import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { checkStaleness } from "../lib/staleness.mjs";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { repo, cli, CLI, adr, sol, adrPath, solPath, cleanupAll } from "./helpers.mjs";

after(cleanupAll);

const HOOK = join(dirname(fileURLToPath(import.meta.url)), "../hooks/stop-reminder.mjs");

// main: código + registros; branch "feat" recebe as mudanças de cada teste.
function setup() {
  const r = repo();
  r.write("src/auth.ts", "export const a = 1;\n");
  r.write("src/outro.ts", "export const b = 1;\n");
  r.write("package.json", JSON.stringify({ dependencies: { "@supabase/supabase-js": "^2.40.0", zod: "^3.0.0" } }, null, 2) + "\n");
  r.write(adrPath("ADR-0001"), adr("ADR-0001", { files: ["src/auth.ts"], deps: [{ name: "supabase-js", version: "^2" }] }));
  r.write(solPath("SOL-0001"), sol("SOL-0001", { files: ["src/"] }));
  r.commit("base");
  r.git("checkout", "-q", "-b", "feat");
  return r;
}

const run = (dir) => checkStaleness(dir, { base: "main", head: "HEAD" });
const of = (res, kind, id) => res.findings.filter((f) => f.kind === kind && (id === undefined || f.id === id));

test("§7 caso 5 — mudança em arquivo de files: gera aviso de revisão", () => {
  const { dir, write, commit } = setup();
  write("src/auth.ts", "export const a = 2;\n");
  commit("muda auth");
  const res = run(dir);
  const f = of(res, "file", "ADR-0001");
  assert.equal(f.length, 1);
  assert.equal(f[0].detail, "alterado");
  assert.equal(f[0].ack, null);
  assert.equal(of(res, "file", "SOL-0001").length, 1, "entrada de diretório (src/) cobre arquivos dentro dela");
});

test("§7 caso 6 — mudança não relacionada não gera aviso sobre registros", () => {
  const { dir, write, commit } = setup();
  write("docs/guia.md", "texto\n");
  commit("docs");
  const res = run(dir);
  assert.equal(of(res, "file").length, 0);
  assert.equal(of(res, "dep").length, 0);
});

test("§7 caso 7 — mudança em dependência referenciada gera aviso; outra dependência não", () => {
  const { dir, write, commit } = setup();
  write("package.json", JSON.stringify({ dependencies: { "@supabase/supabase-js": "^2.45.0", zod: "^3.0.0" } }, null, 2) + "\n");
  commit("bump supabase");
  const dep = of(run(dir), "dep", "ADR-0001");
  assert.equal(dep.length, 1);
  assert.equal(dep[0].dep, "supabase-js");
  assert.equal(dep[0].path, "package.json");

  write("package.json", JSON.stringify({ dependencies: { "@supabase/supabase-js": "^2.45.0", zod: "^3.1.0" } }, null, 2) + "\n");
  commit("bump zod");
  const res = checkStaleness(dir, { base: "HEAD~1", head: "HEAD" });
  assert.equal(of(res, "dep").length, 0, "zod não é referenciado por nenhum registro");
});

test("§7 caso 9 — renomeação e remoção de caminho referenciado são sinalizadas", () => {
  const { dir, git, commit } = setup();
  git("mv", "src/auth.ts", "src/autenticacao.ts");
  commit("renomeia");
  const ren = of(run(dir), "file", "ADR-0001");
  assert.equal(ren.length, 1);
  assert.match(ren[0].detail, /renomeado para src\/autenticacao\.ts/);

  git("rm", "-q", "src/outro.ts");
  commit("remove");
  const rem = of(checkStaleness(dir, { base: "HEAD~1", head: "HEAD" }), "file", "SOL-0001");
  assert.equal(rem.length, 1);
  assert.equal(rem[0].detail, "removido");
});

test("§7 caso 10 — falha no hook não impede o CI de sinalizar ausência de memória", () => {
  const { dir, write, commit } = setup();
  write("src/novo.ts", "export const n = 1;\n");
  // Hook "quebrado": diretório inválido e entrada inválida. Ele sai 0 em silêncio...
  const hook = spawnSync("node", [HOOK], { input: "lixo", env: { ...process.env, CLAUDE_PROJECT_DIR: join(dir, "nao-existe") }, encoding: "utf8" });
  assert.equal(hook.status, 0);
  assert.equal(hook.stdout, "");
  commit("código sem memória");
  // ...e o check do PR continua sinalizando.
  const nm = of(run(dir), "no-memory");
  assert.equal(nm.length, 1);
  assert.equal(nm[0].ack, null);
  const out = cli(dir, "check-staleness", "--base", "main", "--head", "HEAD");
  assert.equal(out.status, 0, "aviso não bloqueia por padrão");
  assert.match(out.stdout, /sem memória/);
  assert.equal(cli(dir, "check-staleness", "--base", "main", "--head", "HEAD", "--strict").status, 1);
});

test("reconhecimento: registro atualizado no mesmo diff e trailers de commit", () => {
  const { dir, write, commit } = setup();
  write("src/auth.ts", "export const a = 3;\n");
  write(adrPath("ADR-0001"), adr("ADR-0001", { files: ["src/auth.ts"], deps: [{ name: "supabase-js" }], reviewed: "2026-11-10" }));
  commit("muda auth e revisa ADR");
  assert.equal(of(run(dir), "file", "ADR-0001")[0].ack, "registro atualizado neste diff");
  assert.equal(of(run(dir), "no-memory").length, 0);
  // SOL-0001 (src/) também foi tocada e não foi revisada: continua pendente.
  assert.equal(of(run(dir), "file", "SOL-0001")[0].ack, null);

  write("src/auth.ts", "export const a = 4;\n");
  commit("ajuste\n\nMemory-Reviewed: SOL-0001 mudança só de valor, solução segue válida");
  assert.equal(of(run(dir), "file", "SOL-0001")[0].ack, "trailer Memory-Reviewed");
});

test("trailer No-Memory-Change reconhece mudança sem memória", () => {
  const { dir, write, commit } = setup();
  write("docs/x.md", "y\n");
  commit("docs\n\nNo-Memory-Change: só documentação");
  assert.equal(of(run(dir), "no-memory")[0].ack, "trailer No-Memory-Change");
});

test("sem --head, considera a árvore de trabalho (mudanças não commitadas e arquivos novos)", () => {
  const { dir, write } = setup();
  write("src/auth.ts", "export const a = 9;\n");
  const res = checkStaleness(dir, { base: "main" });
  assert.equal(of(res, "file", "ADR-0001").length, 1);
  assert.equal(res.head, "árvore de trabalho");
});

test("base inexistente: erro claro com código 2", () => {
  const { dir } = setup();
  const out = cli(dir, "check-staleness", "--base", "nao-existe");
  assert.equal(out.status, 2);
  assert.match(out.stderr, /merge-base/);
});

// ADR-0006: --require-declaration bloqueia só a mudança sem memória e sem No-Memory-Change.
const req = (dir) => cli(dir, "check-staleness", "--base", "main", "--head", "HEAD", "--require-declaration");

test("--require-declaration: código sem memória e sem trailer falha com código 1", () => {
  const { dir, write, commit } = setup();
  write("src/novo.ts", "export const n = 1;\n");
  commit("feat: código sem memória");
  const out = req(dir);
  assert.equal(out.status, 1);
  assert.match(out.stdout, /1 bloqueia\(m\): falta registro em \.ai\/memory\/ ou o trailer No-Memory-Change/);
});

test("--require-declaration: trailer No-Memory-Change ou memória alterada liberam", () => {
  const a = setup();
  a.write("src/novo.ts", "export const n = 1;\n");
  a.commit("fix: pontual\n\nNo-Memory-Change: correção pontual");
  assert.equal(req(a.dir).status, 0);

  const b = setup();
  b.write("src/novo.ts", "export const n = 1;\n");
  b.write(".ai/memory/CURRENT_STATE.md", "# Estado\natualizado\n");
  b.commit("feat: com memória");
  assert.equal(req(b.dir).status, 0);
});

test("--require-declaration: aviso de registro possivelmente obsoleto continua só aviso", () => {
  const { dir, write, commit } = setup();
  write("src/auth.ts", "export const a = 2;\n"); // ADR-0001 e SOL-0001 citam este arquivo
  write(".ai/memory/CURRENT_STATE.md", "# Estado\natualizado\n");
  commit("feat: muda auth");
  const out = req(dir);
  assert.match(out.stdout, /⚠ ADR-0001: arquivo referenciado src\/auth\.ts alterado/);
  assert.equal(out.status, 0);
  assert.match(out.stdout, /Avisos não bloqueiam/);
});

test("GitHub Actions: o que bloqueia vira ::error, o resto ::warning, e o resumo do job é gravado", () => {
  const { dir, write, commit } = setup();
  write("src/auth.ts", "export const a = 2;\n");
  commit("feat: sem memória");
  const tmp = mkdtempSync(join(tmpdir(), "dev-memory-summary-"));
  const file = join(tmp, "summary.md");
  try {
    const env = { ...process.env, GITHUB_ACTIONS: "true", GITHUB_STEP_SUMMARY: file };
    const out = spawnSync("node", [CLI, "check-staleness", "--base", "main", "--head", "HEAD", "--require-declaration", "--root", dir], { env, encoding: "utf8" });
    assert.equal(out.status, 1);
    assert.match(out.stdout, /^::error::sem memória: /m);
    assert.match(out.stdout, /^::warning file=\.ai\/memory\/decisions\/ADR-0001-teste\.md,line=1::ADR-0001/m);
    const md = readFileSync(file, "utf8");
    assert.match(md, /### Dev Memory: memória não declarada/);
    assert.match(md, /❌ sem memória/);
    assert.match(md, /⚠️ ADR-0001/);
    assert.match(md, /No-Memory-Change: <motivo>/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("fora do GitHub Actions o resumo não é gravado", () => {
  const { dir, write, commit } = setup();
  write("src/novo.ts", "export const n = 1;\n");
  commit("feat");
  const tmp = mkdtempSync(join(tmpdir(), "dev-memory-summary-"));
  const file = join(tmp, "summary.md");
  try {
    const env = { ...process.env, GITHUB_ACTIONS: "", GITHUB_STEP_SUMMARY: file };
    spawnSync("node", [CLI, "check-staleness", "--base", "main", "--head", "HEAD", "--require-declaration", "--root", dir], { env, encoding: "utf8" });
    assert.throws(() => readFileSync(file, "utf8"));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
