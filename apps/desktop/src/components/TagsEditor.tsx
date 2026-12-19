import { useState } from "react";
import { t } from "../i18n/ptBR";
import { Icon } from "./Icon";

export function TagsEditor({
  tags,
  onChange,
}: {
  tags: string[];
  onChange: (tags: string[]) => void | Promise<void>;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  async function addTag(raw: string) {
    const tag = raw.trim().slice(0, 24);
    if (!tag) return;
    if (tags.some((x) => x.toLowerCase() === tag.toLowerCase())) {
      setError(t("tags.duplicate"));
      return;
    }
    if (tags.length >= 12) {
      setError(t("tags.limit"));
      return;
    }
    setError("");
    setDraft("");
    await onChange([...tags, tag]);
  }

  async function removeTag(index: number) {
    setError("");
    await onChange(tags.filter((_, i) => i !== index));
  }

  return (
    <div className="tagsEditor">
      <span className="tagsEditorLabel">{t("tags.label")}</span>
      <div className="tagsEditorBox">
        {tags.map((tag, index) => (
          <span className="tag tagsEditorChip" key={tag}>
            {tag}
            <button
              type="button"
              aria-label={t("tags.remove", { tag })}
              onClick={() => void removeTag(index)}
            >
              <Icon name="close" size={10} />
            </button>
          </span>
        ))}
        <input
          className="tagsEditorInput"
          value={draft}
          maxLength={24}
          placeholder={t("tags.placeholder")}
          aria-label={t("tags.label")}
          onChange={(e) => {
            setDraft(e.target.value);
            if (error) setError("");
          }}
          onKeyDown={(e) => {
            if (e.key === t("ui.enter") || e.key === ",") {
              e.preventDefault();
              void addTag(draft);
            } else if (e.key === t("ui.backspace") && !draft && tags.length) {
              void removeTag(tags.length - 1);
            }
          }}
          onBlur={() => {
            if (draft.trim()) void addTag(draft);
          }}
        />
      </div>
      {error ? (
        <p className="fieldError" role="alert">
          <Icon name="alert" size={13} />
          {error}
        </p>
      ) : null}
    </div>
  );
}
