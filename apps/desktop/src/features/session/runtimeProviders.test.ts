import { describe, expect, it } from "vitest";
import type { RuntimeOption } from "../../lib/types";
import { groupRuntimeProviders } from "./runtimeProviders";

const option = (overrides: Partial<RuntimeOption>): RuntimeOption => ({
  id: "opencode:mock/a",
  agent: "OpenCode",
  model: "Model A",
  available: true,
  ...overrides,
});

describe("groupRuntimeProviders", () => {
  it("colapsa vários modelos do mesmo agente em um único provedor disponível", () => {
    const providers = groupRuntimeProviders([
      option({ id: "opencode:mock/a", model: "Model A" }),
      option({ id: "opencode:mock/b", model: "Model B", available: false }),
      option({
        id: "claude:default",
        agent: "Claude Code",
        model: "Modelo padrão",
        available: false,
      }),
      option({ id: "codex:default", agent: "Codex", model: "Modelo padrão", available: false }),
    ]);
    expect(providers).toEqual([
      { id: "opencode", agent: "OpenCode", available: true },
      { id: "claude", agent: "Claude Code", available: false },
      { id: "codex", agent: "Codex", available: false },
    ]);
  });

  it("mantém a ordem de aparição e marca disponível se qualquer opção do agente estiver disponível", () => {
    const providers = groupRuntimeProviders([
      option({ id: "claude:default", agent: "Claude Code", available: false }),
      option({ id: "opencode:mock/a", available: false }),
      option({ id: "opencode:mock/b", available: true }),
    ]);
    expect(providers.map((item) => [item.id, item.available])).toEqual([
      ["claude", false],
      ["opencode", true],
    ]);
  });

  it("trata ids sem separador como um provedor próprio", () => {
    const providers = groupRuntimeProviders([
      option({ id: "custom", agent: "Custom", model: "x", available: true }),
    ]);
    expect(providers).toEqual([{ id: "custom", agent: "Custom", available: true }]);
  });
});
