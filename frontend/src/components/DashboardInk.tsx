import type { ReactNode } from "react";
import "./DashboardInk.css";

export function InkWord({ children }: { children: ReactNode }) {
  return <span className="desk-ink">{children}
    <svg viewBox="0 0 120 12" preserveAspectRatio="none" aria-hidden="true">
      <path d="M2 9 Q56 0 118 5 Q86 5 60 10"/>
    </svg>
  </span>;
}

export function DeskPlane() {
  return <svg className="desk-plane" viewBox="0 0 160 118" aria-hidden="true">
    <path className="desk-trail" d="M-4 95 C38 130 90 80 61 72 C39 66 51 111 96 57"/>
    <g>
      <path fill="#f4efff" d="M62 36 142 9 107 80 94 50Z"/>
      <path fill="#af9bf9" d="M94 50 142 9 84 46 81 68 98 56"/>
      <path d="M63 20 56 11 M78 15 77 5" stroke="#f5cb79"/>
    </g>
  </svg>;
}
