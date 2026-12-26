import type { MouseEvent, ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { Link } from "react-router-dom";
import "./back-link.css";

/** "‹ Clients": the one way back above a page's title (D-WEB-20). */
export function BackLink({
  to,
  onClick,
  children,
}: {
  to: string;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
  children: ReactNode;
}) {
  return (
    <Link className="back-link" to={to} onClick={onClick}>
      <ChevronLeft size={16} strokeWidth={2} aria-hidden />
      {children}
    </Link>
  );
}
