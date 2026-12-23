import * as RadixSelect from "@radix-ui/react-select";
import type { CSSProperties, Ref } from "react";
import { Icon } from "./Icon";
import styles from "./Select.module.css";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

const EMPTY_VALUE = "__lq_empty__";

function toRadixValue(value: string): string {
  return value === "" ? EMPTY_VALUE : value;
}

function fromRadixValue(value: string): string {
  return value === EMPTY_VALUE ? "" : value;
}

export function Select({
  value,
  onChange,
  options,
  label,
  id,
  placeholder,
  size = "md",
  disabled = false,
  invalid = false,
  className,
  triggerRef,
  focusKey,
  describedBy,
  style,
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  label?: string;
  id?: string;
  placeholder?: string;
  size?: "sm" | "md";
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  triggerRef?: Ref<HTMLButtonElement>;
  focusKey?: string;
  describedBy?: string;
  style?: CSSProperties;
}) {
  return (
    <RadixSelect.Root
      value={toRadixValue(value)}
      onValueChange={(next) => onChange(fromRadixValue(next))}
      disabled={disabled}
    >
      <RadixSelect.Trigger
        ref={triggerRef}
        id={id}
        className={`${styles.trigger} ${size === "sm" ? styles.sm : ""} ${className ?? ""}`}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        data-focus-key={focusKey}
        style={style}
      >
        <RadixSelect.Value placeholder={placeholder} />
        <RadixSelect.Icon className={styles.icon}>
          <Icon name="chevronDown" size={size === "sm" ? 13 : 14} />
        </RadixSelect.Icon>
      </RadixSelect.Trigger>
      <RadixSelect.Portal>
        <RadixSelect.Content
          className={styles.content}
          position="popper"
          sideOffset={6}
          collisionPadding={8}
          data-lq-select="true"
        >
          <RadixSelect.Viewport className={styles.viewport}>
            {options.map((option) => (
              <RadixSelect.Item
                key={option.value || EMPTY_VALUE}
                value={toRadixValue(option.value)}
                disabled={option.disabled}
                className={styles.item}
              >
                <RadixSelect.ItemText>{option.label}</RadixSelect.ItemText>
                <RadixSelect.ItemIndicator className={styles.indicator}>
                  <Icon name="check" size={13} />
                </RadixSelect.ItemIndicator>
              </RadixSelect.Item>
            ))}
          </RadixSelect.Viewport>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  );
}
