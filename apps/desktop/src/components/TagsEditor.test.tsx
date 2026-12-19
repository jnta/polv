import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { TagsEditor } from "./TagsEditor";

function Harness({
  initial = ["checkout"],
  onChange,
}: {
  initial?: string[];
  onChange?: (tags: string[]) => void;
}) {
  const [tags, setTags] = useState(initial);
  return (
    <TagsEditor
      tags={tags}
      onChange={(next) => {
        setTags(next);
        onChange?.(next);
      }}
    />
  );
}

describe("TagsEditor", () => {
  it("adds by Enter/comma, removes by Backspace and button, rejects duplicate/limit", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const input = screen.getByLabelText("Tags");
    await user.type(input, "frete{Enter}");
    expect(screen.getByText("frete")).toBeInTheDocument();
    await user.type(input, "mobile,");
    expect(screen.getByText("mobile")).toBeInTheDocument();
    await user.type(input, "CHECKOUT{Enter}");
    expect(screen.getByText("Essa tag já existe no node.")).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, "{Backspace}");
    expect(screen.queryByText("mobile")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remover tag checkout" }));
    expect(screen.queryByText("checkout")).not.toBeInTheDocument();
  });

  it("blocks the 13th tag", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 12 }, (_, i) => `t${i}`);
    render(<Harness initial={many} />);
    await user.type(screen.getByLabelText("Tags"), "extra{Enter}");
    expect(screen.getByText("Um node pode ter até 12 tags.")).toBeInTheDocument();
    expect(screen.queryByText("extra")).not.toBeInTheDocument();
  });
});
