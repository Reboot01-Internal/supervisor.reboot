import type { ReactNode } from "react";
import "./WorkspacePageHeading.css";

type Props = {
  label: string;
  title: ReactNode;
  accent?: string;
  summary: ReactNode;
  children?: ReactNode;
};

export default function WorkspacePageHeading({ label, title, accent, summary, children }: Props) {
  return (
    <header className="dashboard-heading">
      <div>
        <span className="workspace-label">Reboot / {label}</span>
        <h1>{title}
          {accent && <span>{accent}.
            <svg className="heading-stroke" viewBox="0 0 180 14" preserveAspectRatio="none" aria-hidden="true">
              <path d="M3 11 Q78 0 177 5 Q126 5 97 11" />
            </svg>
          </span>}
        </h1>
        <p>{summary}</p>
      </div>
      {children}
    </header>
  );
}
