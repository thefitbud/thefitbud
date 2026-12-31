import type { ButtonHTMLAttributes, ReactNode } from "react";
import { isWorking } from "./ui/working";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "tertiary"
  | "destructive"
  | "tinted"
  | "whatsapp";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  children: ReactNode;
};

/**
 * Shared trainer-web button hierarchy (foundations §1.6.1 / §1.6.3 + decision 24).
 * tinted = lavender fill / indigo text for repeated per-row actions.
 * whatsapp = neutral secondary with WhatsApp glyph styling via class.
 */
export function Button({
  variant = "primary",
  className = "",
  type = "button",
  children,
  ...rest
}: Props) {
  const variantClass =
    variant === "primary"
      ? "button-primary"
      : variant === "secondary" || variant === "whatsapp"
        ? "button-secondary"
        : variant === "tinted"
          ? "button-tinted"
          : variant === "tertiary"
            ? "button-ghost"
            : "button-destructive";
  const working = isWorking(rest.disabled, children) ? " is-working" : "";
  return (
    <button
      type={type}
      className={`${variantClass}${variant === "whatsapp" ? " button-whatsapp" : ""}${working} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}
