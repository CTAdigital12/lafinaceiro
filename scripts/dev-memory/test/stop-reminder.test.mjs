import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluate } from "../hooks/stop-reminder.mjs";

const HOOK = join(dirname(fileURLToPath(import.meta.url)), "../hooks/stop-reminder.mjs");

const created = [];
after(() => created.forEach((d) => rmSync(d, { recursive: true, force: true })));

function makeRepo() {
  // Caminho com espaço de propósito (regressão: pastas de usuário com espaço).
  const dir = mkdtempSync(join(tmpdir(), "dev memory test "));
  created.push(dir);
  const git = (...args) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], { cwd: dir, encoding: "utf8" });
  git("init", "-q", "-b", "main");
  write(dir, "src/app.js", "export const a = 1;\n");
  write(dir, ".ai/memory/INDEX.md", "# Índice\n");
  git("add", "-A");
  git("commit", "-q", "-m", "init");
  return { dir, git };
}

function write(dir, rel, content) {
  mkdirSync(dirname(join(dir, rel)), { recursive: true });
  writeFileSync(join(dir, rel), content);
}

test("fora de um repositório Git: silêncio", () => {
  const dir = mkdtempSync(join(tmpdir(), "dev-memory-nogit-"));
  assert.equal(evaluate(dir), null);
  rmSync(dir, { recursive: true, force: true });
});

test("árvore limpa: silêncio", () => {
  const { dir } = makeRepo();
  assert.equal(evaluate(dir), null);
});

test("código alterado sem memória: avisa uma única vez", () => {
  const { dir } = makeRepo();
  write(dir, "src/app.js", "export const a = 2;\n");
  const msg = evaluate(dir);
  assert.match(msg, /Dev Memory: 1 arquivo\(s\) alterado\(s\)/);
  assert.match(msg, /src\/app\.js/);
  assert.match(msg, /\/close-task/);
  assert.equal(evaluate(dir), null, "mesmo conjunto de mudanças não deve avisar de novo");
});

test("novo conjunto de mudanças depois do aviso: avisa de novo", () => {
  const { dir } = makeRepo();
  write(dir, "src/app.js", "export const a = 2;\n");
  assert.ok(evaluate(dir));
  write(dir, "src/novo.js", "export const b = 1;\n");
  assert.match(evaluate(dir), /2 arquivo\(s\)/);
});

test("código e memória alterados juntos: silêncio", () => {
  const { dir } = makeRepo();
  write(dir, "src/app.js", "export const a = 2;\n");
  write(dir, ".ai/memory/decisions/ADR-0001-x.md", "---\nid: ADR-0001\n---\n");
  assert.equal(evaluate(dir), null);
});

test("estado do aviso fica dentro de .git, sem sujar a árvore de trabalho", () => {
  const { dir, git } = makeRepo();
  write(dir, "src/app.js", "export const a = 2;\n");
  const before = git("status", "--porcelain");
  evaluate(dir);
  assert.equal(git("status", "--porcelain"), before);
});

test("CLI: caminho com espaço emite JSON com systemMessage e sai com 0", () => {
  const { dir } = makeRepo();
  write(dir, "src/app.js", "export const a = 2;\n");
  const r = spawnSync("node", [HOOK], { input: "{}", env: { ...process.env, CLAUDE_PROJECT_DIR: dir }, encoding: "utf8" });
  assert.equal(r.status, 0);
  assert.match(JSON.parse(r.stdout).systemMessage, /Dev Memory/);
});

test("CLI: entrada inválida e diretório inexistente não quebram o hook", () => {
  const r = spawnSync("node", [HOOK], {
    input: "isto não é json",
    env: { ...process.env, CLAUDE_PROJECT_DIR: join(tmpdir(), "nao-existe-dev-memory") },
    encoding: "utf8",
  });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, "");
});

// Regressão (ISSUE-0001): tarefa commitada na mesma resposta deixava a árvore limpa e o hook calado.
function commitAll(git, msg) {
  git("add", "-A");
  git("-c", "commit.gpgsign=false", "commit", "-q", "-m", msg);
}

test("branch com código commitado sem memória e árvore limpa: avisa", () => {
  const { dir, git } = makeRepo();
  git("switch", "-q", "-c", "feature/x");
  write(dir, "src/app.js", "export const a = 2;\n");
  commitAll(git, "feat: muda app");
  assert.equal(git("status", "--porcelain"), "");
  const msg = evaluate(dir);
  assert.match(msg, /1 arquivo\(s\) alterado\(s\) sem mudança em \.ai\/memory\/, contando os commits desta branch desde main/);
  assert.match(msg, /src\/app\.js/);
  assert.equal(evaluate(dir), null, "mesmo HEAD e mesma árvore não devem avisar de novo");
});

test("base master (sem main): também compara a branch", () => {
  const { dir, git } = makeRepo();
  git("branch", "-m", "main", "master");
  git("switch", "-q", "-c", "feature/x");
  write(dir, "src/app.js", "export const a = 2;\n");
  commitAll(git, "feat: muda app");
  assert.match(evaluate(dir), /desde master/);
});

test("novo commit na branch depois do aviso: avisa de novo", () => {
  const { dir, git } = makeRepo();
  git("switch", "-q", "-c", "feature/x");
  write(dir, "src/app.js", "export const a = 2;\n");
  commitAll(git, "feat: 1");
  assert.ok(evaluate(dir));
  write(dir, "src/app.js", "export const a = 3;\n");
  commitAll(git, "feat: 2");
  assert.ok(evaluate(dir));
});

test("memória commitada na branch: silêncio", () => {
  const { dir, git } = makeRepo();
  git("switch", "-q", "-c", "feature/x");
  write(dir, "src/app.js", "export const a = 2;\n");
  write(dir, ".ai/memory/CURRENT_STATE.md", "# Estado\n");
  commitAll(git, "feat: muda app e memória");
  assert.equal(evaluate(dir), null);
});

test("trailer No-Memory-Change reconhece só a parte commitada", () => {
  const { dir, git } = makeRepo();
  git("switch", "-q", "-c", "feature/x");
  write(dir, "src/app.js", "export const a = 2;\n");
  commitAll(git, "fix: typo\n\nNo-Memory-Change: correção pontual");
  assert.equal(evaluate(dir), null);
  write(dir, "src/novo.js", "export const b = 1;\n");
  const msg = evaluate(dir);
  assert.match(msg, /1 arquivo\(s\)/);
  assert.match(msg, /src\/novo\.js/);
  assert.doesNotMatch(msg, /src\/app\.js/);
});

test("na própria base, commits não contam (só a árvore de trabalho)", () => {
  const { dir, git } = makeRepo();
  write(dir, "src/app.js", "export const a = 2;\n");
  commitAll(git, "feat: direto na main");
  assert.equal(evaluate(dir), null);
});
