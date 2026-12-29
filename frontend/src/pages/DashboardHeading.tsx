import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import WorkspacePageHeading from "../components/WorkspacePageHeading";

type Props = {
  space: "admin" | "supervisor" | "talent";
  name?: string;
  summary: string;
};

export default function DashboardHeading({ space, name, summary }: Props) {
  const admin = space === "admin";
  const label = admin ? "Admin space" : space === "supervisor" ? "Supervisor desk" : "Talent space";
  return (
    <WorkspacePageHeading label={label} title={admin ? "Supervisor " : "Hey, "}
      accent={admin ? "activity" : name?.trim().split(/\s+/)[0] || "there"} summary={summary}>
      <Link className="workspace-primary" to={admin ? "/admin/reports" : "/admin/boards"}>
        {admin ? "View reports" : "Open my boards"} <ArrowUpRight size={17} aria-hidden="true"/>
      </Link>
    </WorkspacePageHeading>
  );
}
