import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { FormErrorSummary } from "./FormErrorSummary";

function Harness() {
  const [show, setShow] = useState(false);
  return (
    <form>
      <label>
        Nome
        <input id="field-name" aria-invalid={show} />
      </label>
      <FormErrorSummary
        errors={show ? [{ fieldId: "field-name", label: "Nome", message: "Informe um nome." }] : []}
      />
      <button type="button" onClick={() => setShow(true)}>
        Enviar
      </button>
    </form>
  );
}

describe("FormErrorSummary", () => {
  it("focuses the summary when errors appear and anchors jump focus to the field", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Enviar" }));
    const summaryTitle = screen.getByText("Revise os campos destacados.");
    expect(summaryTitle).toHaveFocus();
    await user.click(screen.getByRole("link", { name: "Nome: Informe um nome." }));
    expect(screen.getByLabelText("Nome")).toHaveFocus();
  });
});
