import WorkspacePageHeading from "../components/WorkspacePageHeading";
import type { ReactNode } from "react";
import "./MeetingsToolbar.css";
import { ChevronDown, CalendarX2, CalendarRange, Ban, CheckCircle2, CircleHelp, CalendarCheck2 } from "lucide-react";
import { CalendarDays, Clock3, Timer, MapPin, ShieldCheck, Columns3, Type, NotebookPen, UserRound, CalendarPlus, CalendarClock } from "lucide-react";

const icons: Record<string, typeof Clock3> = {
  Supervisor: ShieldCheck, Board: Columns3, "Meeting title": Type, Title: Type,
  Location: MapPin, Room: MapPin, Date: CalendarDays, Time: Clock3,
  "Start time": Clock3, "End time": Timer, "Created by": UserRound, "Booked by": UserRound,
};

export function MeetingLabel({label}: {label: string}) {
  const Icon = icons[label] ?? NotebookPen;
  return <span className="meeting-label"><Icon size={15} aria-hidden />{label}</span>;
}

export function BookingTitle({editing}: {editing: boolean}) {
  const Icon = editing ? CalendarClock : CalendarPlus;
  return <span className="booking-title"><Icon size={22} aria-hidden />{editing ? "Reschedule" : "Book a"} <em>meeting</em></span>;
}

export function Duration({start, end}: {start: string; end: string}) {
  if (!start || !end) return null;
  const minutes = (time: string) => Number(time.slice(0,2))*60 + Number(time.slice(3,5));
  const length = minutes(end) - minutes(start);
  return <span role="status" className="booking-length" data-invalid={length <= 0}>
    <Timer size={15} aria-hidden />{length <= 0 ? "Choose an end time after the start" : `${length} min`}
  </span>;
}

export function MeetingsHeading({label, title, accent, summary, onBook, children}: {
  label: string; title: string; accent: string; summary: ReactNode; onBook?: () => void; children?: ReactNode;
}) {
  return <WorkspacePageHeading label={label} title={title} accent={accent} summary={summary}>
    {(onBook || children) && <div className="meeting-nav">
      {onBook && <button type="button" onClick={onBook} className="workspace-primary book-meeting">
        <CalendarPlus size={18} aria-hidden/> Book meeting
      </button>}
      {children}
    </div>}
  </WorkspacePageHeading>;
}

export function MiniStat({ label, value, tone }: { label: string; value: number; tone: "green" | "amber" | "emerald" | "violet" | "rose" }) {
  const Icon = {amber: CalendarDays, emerald: CalendarClock, green: CalendarCheck2, violet: CalendarRange, rose: CalendarX2}[tone];
  return <span className="meetings-mini-stat" data-tone={tone}>
    <Icon size={17} aria-hidden/><strong>{value}</strong>{label}
  </span>;
}

export function StatusPill({ status }: { status: "completed" | "canceled" | "scheduled" }) {
  const Icon = status === "completed" ? CheckCircle2 : status === "canceled" ? Ban : Clock3;
  return <span className="agenda-status" data-state={status}><Icon size={13} aria-hidden/>{status}</span>;
}

export function SelectField({
  label,
  value,
  kind,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  kind: "rsvp" | "attendance";
  options: Array<[string, string]>;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const ResponseIcon = ["going","attended"].includes(value) ? CheckCircle2 : ["missed","cant"].includes(value) ? Ban : value === "maybe" ? CircleHelp : Clock3;
  const toneClass =
    kind === "rsvp"
      ? value === "going"
        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
        : value === "maybe"
          ? "border-amber-200 bg-amber-50 text-amber-700"
          : value === "cant"
            ? "border-rose-200 bg-rose-50 text-rose-700"
            : "border-slate-200 bg-slate-50 text-slate-600"
      : value === "attended"
        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
        : value === "late"
          ? "border-amber-200 bg-amber-50 text-amber-700"
          : value === "missed"
            ? "border-rose-200 bg-rose-50 text-rose-700"
            : "border-slate-200 bg-slate-50 text-slate-600";

  return (
    <label className="meeting-status-field grid gap-1.5">
      <span className="text-[10px] font-black uppercase tracking-[0.08em] text-slate-400">{label}</span>
      <div className={`meeting-status-select relative min-w-0 rounded-[10px] border transition ${toneClass}`}>
        <ResponseIcon size={14} aria-hidden/>
        <select
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="h-11 w-full appearance-none rounded-[12px] bg-transparent pl-3 pr-9 text-[12px] font-black outline-none disabled:cursor-not-allowed disabled:opacity-60"
        >
          {options.map(([optionValue, labelText]) => <option key={optionValue} value={optionValue}>{labelText}</option>)}
        </select>
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center">
          <ChevronDown size={14} />
        </span>
      </div>
    </label>
  );
}
