import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import "./DashboardHeading.css";

type Props = {
  space: "admin" | "supervisor" | "talent";
  name?: string;
  summary: string;
};

export default function DashboardHeading({ space, name, summary }: Props) {
  const admin = space === "admin";
  const label = admin ? "Admin space" : space === "supervisor" ? "Supervisor desk" : "Talent space";
  return (
    <header className="dashboard-heading">
      <div>
        <span className="workspace-label">Reboot / {label}</span>
        <h1>{admin ? "Supervisor " : "Hey, "}
          <span>{admin ? "activity" : name?.trim().split(/\s+/)[0] || "there"}.
            <svg viewBox="0 0 180 14" preserveAspectRatio="none" aria-hidden="true">
              <path d="M3 11 Q78 0 177 5 Q126 5 97 11" />
            </svg>
          </span>
        </h1>
        <p>{summary}</p>
      </div>
      <Link to={admin ? "/admin/reports" : "/admin/boards"}>
        {admin ? "View reports" : "Open my boards"} <ArrowUpRight size={17} aria-hidden="true"/>
      </Link>
    </header>
  );
}
