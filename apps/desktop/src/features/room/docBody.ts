import { t } from "../../i18n/ptBR";
export interface DocSection {
  h: string;
  p: string;
}

export function parseDocSections(body: string): DocSection[] {
  const sections: DocSection[] = [];
  let current: DocSection | null = null;
  for (const rawLine of String(body || "").split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    const heading = line.match(/^##\s+(.*)$/);
    if (heading) {
      current = { h: heading[1].trim(), p: "" };
      sections.push(current);
      continue;
    }
    if (!line.trim()) continue;
    if (!current) {
      current = { h: t("ui.conteudo"), p: "" };
      sections.push(current);
    }
    current.p += `${current.p ? "\n" : ""}${line}`;
  }
  return sections.length ? sections : [{ h: t("ui.conteudo"), p: "" }];
}

export function docFirstParagraph(body: string, fallback: string): string {
  const section = parseDocSections(body).find((s) => s.p.trim());
  if (!section) return fallback;
  return section.p.replace(/\s+/g, " ").trim().slice(0, 180);
}

export function docSectionsOf(node: {
  body?: string;
  sections?: DocSection[];
  excerpt?: string;
}): DocSection[] {
  if (node.body) return parseDocSections(node.body);
  if (node.sections?.length) return node.sections;
  return [{ h: t("ui.resumo"), p: node.excerpt ?? "" }];
}
