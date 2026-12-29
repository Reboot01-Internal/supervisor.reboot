import { WorkspaceCounts } from "./WorkspacePageHeading";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { ArrowUpRight, BadgeCheck, CalendarDays, ChevronRight, CircleCheck, Crown, Search, Sparkles, X } from "lucide-react";
import { apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { fetchRebootAvatars, getCachedRebootAvatar } from "../lib/rebootAvatars";
import UserAvatar from "./UserAvatar";
import "./RustAchievementBadge.css";

type Award = {
  student_id: number;
  full_name: string;
  nickname: string;
  source: "manual" | "verified";
  completion_date: string;
  can_view_profile: boolean;
};

function CrownMedallion({ large = false }: { large?: boolean }) {
  return <span className="rust-award-medallion" aria-hidden="true">
    <Crown className="rust-award-crown" size={large ? 24 : 15} strokeWidth={1.8}/>
    <Sparkles className="rust-award-spark" size={large ? 11 : 8} strokeWidth={2}/>
  </span>;
}

const dateLabel = (value: string) => {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString("en-GB", {day:"numeric", month:"short", year:"numeric", timeZone:"Asia/Bahrain"})
    : "Date unavailable";
};
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase() || "?";

function AchievementDialog({ supervisorId, supervisorName, count, dark, close }: {
  supervisorId: number; supervisorName: string; count: number; dark: boolean; close: () => void;
}) {
  const { jwt, isAdmin } = useAuth();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const subtitleId = useId();
  const [awards, setAwards] = useState<Award[] | null>(null);
  const [avatars, setAvatars] = useState<Record<string,string>>({});
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const dialog = dialogRef.current;
    const previous = document.activeElement as HTMLElement | null;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); if (previous?.isConnected) previous.focus(); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setAwards(null);
    setAvatars({});
    apiFetch(`/admin/supervisors/rust-achievements?supervisor_id=${supervisorId}`, {
      headers: {Authorization:`Bearer ${jwt}`}, signal:controller.signal
    }).then(async (data: Award[]) => {
      if (controller.signal.aborted) return;
      if (!Array.isArray(data)) throw new Error("Achievement history is unavailable.");
      setAwards(data);
      try {
        const next = await fetchRebootAvatars(data.map(a => a.nickname));
        if (!controller.signal.aborted) setAvatars(next);
      } catch { /* Names and initials remain visible if photos are unavailable. */ }
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load achievements.");
    });
    return () => controller.abort();
  }, [jwt, supervisorId, attempt]);
  const total = awards?.length ?? count;
  const verified = awards?.filter(a => a.source === "verified").length ?? 0;
  const shown = awards?.filter(a => `${a.full_name} ${a.nickname}`.toLowerCase().includes(query.trim().replace(/^@/, "").toLowerCase())) ?? [];
  return createPortal(
    <dialog ref={dialogRef} className={`rust-award-dialog${dark ? " rust-award-dialog-dark" : ""}`}
      aria-labelledby={titleId} aria-describedby={subtitleId}
      onCancel={e => { e.preventDefault(); close(); }}
      onClick={e => { e.stopPropagation(); if (e.target === dialogRef.current) close(); }}
      onKeyDown={e => e.stopPropagation()}>
      <div className="rust-award-dialog-inner">
        <header className="rust-award-dialog-header">
          <CrownMedallion large/>
          <div className="rust-award-dialog-title">
            <p id={subtitleId}>{supervisorName} · All time</p>
            <h2 id={titleId}>Rust <span>completions<svg aria-hidden="true" viewBox="0 0 180 14" preserveAspectRatio="none">
              <path d="M3 11 Q78 0 177 5 Q126 5 97 11"/>
            </svg></span></h2>
          </div>
          <button type="button" className="rust-award-close" onClick={close} aria-label="Close Rust completions"><X size={19}/></button>
          <WorkspaceCounts items={[
            [total, "talent"],
            ...(awards ? [[verified, "verified", "verified"] as const] : []),
            ...(awards && total > verified ? [[total - verified, "recorded by admin", "recorded by admin"] as const] : []),
          ]}/>
        </header>
        {awards && awards.length > 0 && <label className="rust-award-search"><Search size={16}/><input type="search" aria-label="Search completed talents" placeholder="Search by name or username…" value={query} onChange={e=>setQuery(e.target.value)}/></label>}
        <div className="rust-award-list">
          {error ? <div className="rust-award-message" role="alert"><p>{error}</p><button type="button" onClick={()=>setAttempt(n=>n+1)}>Retry</button></div>
            : awards === null ? <p className="rust-award-message" role="status">Loading completed talents…</p>
            : shown.length === 0 ? <p className="rust-award-message">{awards.length ? "No matching talents." : "No Rust completions recorded."}</p>
            : <ul>{shown.map(award => {
              const login = award.nickname.trim().toLowerCase();
              return <li key={award.student_id} className="rust-award-person">
                <UserAvatar src={avatars[login] || getCachedRebootAvatar(login)} alt={award.full_name} fallback={initials(award.full_name)} sizeClass="h-11 w-11" className="rust-award-person-avatar" loading="lazy"/>
                <div className="rust-award-person-name"><strong>{award.full_name}</strong>{login && <small>@{award.nickname.replace(/^@/,"")}</small>}</div>
                <div className="rust-award-person-evidence">
                  <span className="rust-award-evidence-tag" data-source={award.source}>{award.source === "verified" ? <BadgeCheck size={13}/> : <CircleCheck size={13}/>} {award.source === "verified" ? "0-shell passed" : "Marked complete"}</span>
                  <small><CalendarDays size={12}/>{dateLabel(award.completion_date)}</small>
                </div>
                {award.can_view_profile && <Link className="rust-award-person-link" aria-label={`Open ${award.full_name}'s profile`} title="View profile" to={isAdmin ? `/admin/users/${award.student_id}/profile` : `/profile/${award.student_id}`} onClick={close}><ArrowUpRight size={17}/></Link>}
              </li>;
            })}</ul>}
        </div>
      </div>
    </dialog>, document.body
  );
}

export default function RustAchievementBadge({ count, supervisorId, supervisorName, profile = false }: {
  count?: number; supervisorId: number; supervisorName: string; profile?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count <= 0) return null;
  const label = `View ${count} Rust completion${count === 1 ? "" : "s"} for ${supervisorName}`;
  return <>
    <button
      ref={trigger}
      type="button"
      className={`rust-award${profile ? " rust-award-profile" : ""}`}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={label}
      title={label}
      onClick={e => { e.stopPropagation(); setOpen(true); }}
      onKeyDown={e => e.stopPropagation()}
    >
      <CrownMedallion large={profile}/>
      <span className="rust-award-copy" aria-hidden="true">
        <span className="rust-award-count">{count.toLocaleString("en-US")}</span>
        <span className="rust-award-label">{profile ? (count === 1 ? "Rust completion" : "Rust completions") : "Rust"}</span>
      </span>
      {profile && <span className="rust-award-lifetime" aria-hidden="true">All time</span>}
      <ChevronRight className="rust-award-chevron" size={profile ? 15 : 12} aria-hidden="true"/>
    </button>
    {open && <AchievementDialog key={supervisorId} supervisorId={supervisorId} supervisorName={supervisorName} count={count} dark={!!trigger.current?.closest(".admin-dark")} close={()=>setOpen(false)}/>}
  </>;
}
