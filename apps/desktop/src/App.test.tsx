import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { useWorkspace } from "./store/workspace";

vi.mock("./lib/ipc", () => ({
  invoke: vi.fn(),
}));

import { invoke } from "./lib/ipc";

const mockInvoke = vi.mocked(invoke);

describe("App", () => {
  beforeEach(() => {
    mockInvoke.mockReset();
    useWorkspace.setState({
      snapshot: null,
      loading: true,
      loadError: null,
      view: "global",
      selected: [],
      focusId: null,
      toast: null,
      confirm: null,
      pendingFocusNode: null,
    });
  });

  it("shows onboarding when workspace is not onboarded", async () => {
    mockInvoke.mockResolvedValue({
      workspaceName: "Workspace local",
      onboarded: false,
      boards: {},
      nodes: [],
      edges: [],
      preferences: {},
    });
    render(<App />);
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Comece pelo seu próximo objetivo." }),
      ).toBeInTheDocument();
    });
  });
});
