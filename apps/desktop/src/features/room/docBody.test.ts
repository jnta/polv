import { describe, expect, it } from "vitest";
import { docFirstParagraph, docSectionsOf, parseDocSections } from "./docBody";

describe("docBody", () => {
  it("parses markdown sections and falls back to Conteúdo", () => {
    expect(
      parseDocSections("texto inicial\n\n## Problema\nFrete tarde\n## Escopo\nSem fidelidade"),
    ).toEqual([
      { h: "Conteúdo", p: "texto inicial" },
      { h: "Problema", p: "Frete tarde" },
      { h: "Escopo", p: "Sem fidelidade" },
    ]);
    expect(parseDocSections("")).toEqual([{ h: "Conteúdo", p: "" }]);
    expect(docSectionsOf({ excerpt: "Resumo curto" })).toEqual([
      { h: "Resumo", p: "Resumo curto" },
    ]);
  });

  it("extracts the first paragraph excerpt", () => {
    expect(docFirstParagraph("## Problema\n\nLinha   longa\nsegunda linha", "fallback")).toBe(
      "Linha longa segunda linha",
    );
    expect(docFirstParagraph("", "fallback")).toBe("fallback");
  });
});
