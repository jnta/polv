import type { RuntimeOption } from "../../lib/types";

export interface RuntimeProvider {
  id: string;
  agent: string;
  available: boolean;
}

function providerIdOf(option: RuntimeOption): string {
  const separator = option.id.indexOf(":");
  return separator > 0 ? option.id.slice(0, separator) : option.id;
}

export function groupRuntimeProviders(options: RuntimeOption[]): RuntimeProvider[] {
  const providers = new Map<string, RuntimeProvider>();
  for (const option of options) {
    const id = providerIdOf(option);
    const existing = providers.get(id);
    if (existing) {
      existing.available = existing.available || option.available;
    } else {
      providers.set(id, { id, agent: option.agent, available: option.available });
    }
  }
  return [...providers.values()];
}
