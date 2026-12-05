import { describe, expect, it } from "vitest";
import { createPreviewLoader } from "./loader";

// Fila das prévias da lista: só um pedido de cada vez (as Server Actions saem do navegador uma
// por vez), em lotes pequenos, com o mouse passando na frente e sem pedir o mesmo dashboard duas vezes.

type Call = { ids: string[]; resolve: (answer: Record<string, string | null>) => void; reject: () => void };

function setup(options: { batchSize?: number; ttlMs?: number; maxAttempts?: number } = {}) {
  const calls: Call[] = [];
  const pending: (() => void)[] = [];
  let clock = 0;
  const loader = createPreviewLoader<string>({
    fetchBatch: (ids) => new Promise((resolve, reject) => calls.push({ ids, resolve, reject: () => reject(new Error("falhou")) })),
    batchSize: options.batchSize ?? 2,
    ttlMs: options.ttlMs ?? 1000,
    maxAttempts: options.maxAttempts,
    now: () => clock,
    defer: (run) => pending.push(run),
  });
  return {
    loader,
    calls,
    /** Fim do turno: sai o que estava agendado. */
    flush: () => pending.splice(0).forEach((run) => run()),
    /** Deixa as respostas chegarem. */
    settle: () => new Promise((r) => setTimeout(r, 0)),
    advance: (ms: number) => (clock += ms),
  };
}

const answer = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, `dados de ${id}`]));

describe("fila das prévias", () => {
  it("junta os cartões que apareceram juntos em lotes e manda um pedido de cada vez", async () => {
    const t = setup({ batchSize: 2 });
    for (const id of ["a", "b", "c"]) t.loader.want(id, id);
    expect(t.calls).toHaveLength(0);
    t.flush();
    expect(t.calls.map((c) => c.ids)).toEqual([["a", "b"]]);
    expect(t.loader.state("a")).toEqual({ status: "loading" });
    t.calls[0].resolve(answer(["a", "b"]));
    await t.settle();
    // o segundo lote só sai depois que o primeiro voltou
    expect(t.calls.map((c) => c.ids)).toEqual([["a", "b"], ["c"]]);
    expect(t.loader.state("a")).toEqual({ status: "ready", data: "dados de a" });
    expect(t.loader.state("c")).toEqual({ status: "loading" });
  });

  it("não pede duas vezes o mesmo dashboard (na fila, a caminho ou já guardado)", async () => {
    const t = setup();
    t.loader.want("a", "a");
    t.loader.want("a", "a");
    t.flush();
    t.loader.want("a", "a");
    t.flush();
    expect(t.calls.map((c) => c.ids)).toEqual([["a"]]);
    t.calls[0].resolve(answer(["a"]));
    await t.settle();
    t.loader.want("a", "a");
    t.flush();
    expect(t.calls).toHaveLength(1);
  });

  it("o cartão sob o mouse passa na frente dos que só estão na tela", async () => {
    const t = setup({ batchSize: 2 });
    for (const id of ["a", "b", "c", "d", "e"]) t.loader.want(id, id);
    t.flush();
    // "e" já estava no fim da fila: o mouse parou em cima
    t.loader.want("e", "e", true);
    t.calls[0].resolve(answer(["a", "b"]));
    await t.settle();
    expect(t.calls[1].ids).toEqual(["e", "c"]);
  });

  it("quem saiu da tela antes de o pedido sair não é pedido", async () => {
    const t = setup({ batchSize: 2 });
    for (const id of ["a", "b", "c"]) t.loader.want(id, id);
    t.loader.unwant("b");
    t.flush();
    expect(t.calls[0].ids).toEqual(["a", "c"]);
    expect(t.loader.state("b")).toEqual({ status: "idle" });
    // o que já saiu chega e fica guardado mesmo com o cartão fora da tela
    t.loader.unwant("a");
    t.calls[0].resolve(answer(["a", "c"]));
    await t.settle();
    expect(t.loader.state("a").status).toBe("ready");
  });

  it("resposta sem dados fica como vazia (a faixa neutra continua) e não é pedida de novo", async () => {
    const t = setup();
    t.loader.want("a", "a");
    t.flush();
    t.calls[0].resolve({ a: null });
    await t.settle();
    expect(t.loader.state("a")).toEqual({ status: "empty" });
    t.loader.want("a", "a", true);
    t.flush();
    expect(t.calls).toHaveLength(1);
  });

  it("pedido que falha vira erro; tenta de novo só quando pedem outra vez, e para na segunda", async () => {
    const t = setup({ maxAttempts: 2 });
    t.loader.want("a", "a");
    t.flush();
    t.calls[0].reject();
    await t.settle();
    expect(t.loader.state("a")).toEqual({ status: "error" });
    expect(t.calls).toHaveLength(1);
    t.loader.want("a", "a", true);
    t.flush();
    expect(t.calls).toHaveLength(2);
    t.calls[1].reject();
    await t.settle();
    t.loader.want("a", "a", true);
    t.flush();
    expect(t.calls).toHaveLength(2);
  });

  it("um lote que falha não trava a fila", async () => {
    const t = setup({ batchSize: 1 });
    t.loader.want("a", "a");
    t.loader.want("b", "b");
    t.flush();
    t.calls[0].reject();
    await t.settle();
    expect(t.calls[1].ids).toEqual(["b"]);
    t.calls[1].resolve(answer(["b"]));
    await t.settle();
    expect(t.loader.state("b").status).toBe("ready");
  });

  it("o que venceu é pedido de novo, e o que já estava na tela continua até o novo chegar", async () => {
    const t = setup({ ttlMs: 1000 });
    t.loader.want("a", "a");
    t.flush();
    t.calls[0].resolve(answer(["a"]));
    await t.settle();
    t.advance(1500);
    t.loader.want("a", "a");
    t.flush();
    expect(t.calls).toHaveLength(2);
    expect(t.loader.state("a")).toEqual({ status: "ready", data: "dados de a" });
    t.calls[1].resolve({ a: "dados novos" });
    await t.settle();
    expect(t.loader.state("a")).toEqual({ status: "ready", data: "dados novos" });
  });

  it("avisa quem está ouvindo quando o estado muda, com a mesma referência enquanto nada mudar", async () => {
    const t = setup();
    let hits = 0;
    const stop = t.loader.subscribe(() => hits++);
    expect(t.loader.state("a")).toBe(t.loader.state("b"));
    t.loader.want("a", "a");
    expect(hits).toBe(1);
    t.flush();
    t.calls[0].resolve(answer(["a"]));
    await t.settle();
    expect(hits).toBe(2);
    expect(t.loader.state("a")).toBe(t.loader.state("a"));
    stop();
    t.loader.want("b", "b");
    expect(hits).toBe(2);
  });
});
