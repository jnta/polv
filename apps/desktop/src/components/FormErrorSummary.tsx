import { useEffect, useRef } from "react";
import { t } from "../i18n/ptBR";

export interface FormErrorItem {
  fieldId: string;
  label: string;
  message: string;
}

export function FormErrorSummary({
  errors,
  id = "formErrorSummary",
  title = t("form.errorSummary"),
}: {
  errors: FormErrorItem[];
  id?: string;
  title?: string;
}) {
  const headingRef = useRef<HTMLParagraphElement>(null);
  const signature = errors.map((e) => `${e.fieldId}:${e.message}`).join("|");

  useEffect(() => {
    if (!signature) return;
    headingRef.current?.focus();
  }, [signature]);

  if (errors.length === 0) return null;

  return (
    <div className="formErrorSummary" role="alert" aria-labelledby={t("ui.v0-title", { v0: id })}>
      <p id={t("ui.v0-title", { v0: id })} ref={headingRef} tabIndex={-1}>
        {title}
      </p>
      <ul>
        {errors.map((error) => (
          <li key={`${error.fieldId}-${error.message}`}>
            <a
              href={`#${error.fieldId}`}
              onClick={(event) => {
                event.preventDefault();
                const field = document.getElementById(error.fieldId);
                if (typeof field?.scrollIntoView === "function")
                  field.scrollIntoView({ block: "center" });
                field?.focus();
              }}
            >
              {error.label}: {error.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
