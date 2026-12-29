import { PanelsTopLeft, Columns3, UsersRound, CalendarDays, Bell, ClipboardCheck, Presentation, ChartNoAxesCombined, ContactRound } from "lucide-react";

const icons = {
  Dashboard: PanelsTopLeft,
  Boards: Columns3,
  Users: UsersRound,
  Supervisors: ContactRound,
  Meetings: CalendarDays,
  Notifications: Bell,
  Whiteboard: Presentation,
  "Mandatory Attendance": ClipboardCheck,
  Reports: ChartNoAxesCombined,
};

export default function WorkspaceNavIcon({ label, fallback }: { label: string; fallback: React.ReactNode }) {
  const Icon = icons[label as keyof typeof icons];
  return Icon ? <Icon size={18} strokeWidth={1.6} aria-hidden="true"/> : <>{fallback}</>;
}
