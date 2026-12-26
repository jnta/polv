import { t } from "../i18n/ptBR";

export const DELETE_COPY: Record<
  string,
  { art: string; label: string; noun: string; desc: string }
> = {
  note: {
    art: "a nota",
    label: "nota",
    noun: t("ui.nota-excluida"),
    desc: t("ui.a-nota-sai-do-board-e-as-relacoes-ligada"),
  },
  document: {
    art: "o documento",
    label: "documento",
    noun: t("ui.documento-excluido"),
    desc: t("ui.o-documento-sai-do-board-e-e-desvinculad"),
  },
  context: {
    art: "o contexto",
    label: "contexto",
    noun: t("ui.contexto-excluido"),
    desc: t("ui.o-contexto-sai-do-board-os-nodes-referen"),
  },
  session: {
    art: t("ui.a-sessao"),
    label: t("ui.sessao"),
    noun: t("ui.sessao-excluida"),
    desc: t("ui.a-sessao-sai-do-board-e-e-desvinculada-d"),
  },
  task: {
    art: "a task",
    label: "task",
    noun: t("ui.task-excluida"),
    desc: t("ui.a-task-sai-do-board-com-criterios-e-regi"),
  },
  approval: {
    art: t("ui.a-aprovacao"),
    label: t("ui.aprovacao.da5e65"),
    noun: t("ui.aprovacao-excluida"),
    desc: t("ui.a-aprovacao-sai-do-board-com-o-registro-"),
  },
  artifact: {
    art: "o artefato",
    label: "artefato",
    noun: t("ui.artefato-excluido"),
    desc: t("ui.o-artefato-sai-do-board-e-e-desvinculado"),
  },
  kanban: {
    art: t("ui.o-quadro-kanban"),
    label: t("ui.quadro-kanban"),
    noun: t("ui.kanban-excluido"),
    desc: t("ui.o-quadro-kanban-sai-do-board-os-nodes-re"),
  },
  list: {
    art: "a lista",
    label: "lista",
    noun: t("ui.lista-excluida"),
    desc: t("ui.a-lista-sai-do-board-os-nodes-referencia"),
  },
  factory: {
    art: t("nodeType.factory"),
    label: t("nodeType.factory"),
    noun: t("factory.nodeRemoved"),
    desc: t("factory.nodeRemovedDesc"),
  },
};

export const DELETE_TYPE_LABEL: Record<string, string> = {
  note: "nota",
  document: "documento",
  context: "contexto",
  session: "sessão de agente",
  task: "task",
  approval: "aprovação",
  artifact: "artefato",
  kanban: "kanban",
  list: "lista",
  factory: t("nodeType.factory"),
};
