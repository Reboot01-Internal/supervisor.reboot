import type { ReactNode } from "react";
import { ArrowUpRight, CircleCheck, CircleDot, CircleMinus, LoaderCircle, SearchX, RotateCcw, Mail, Phone, Search } from "lucide-react";
import UserAvatar from "./UserAvatar";
import "./UserDirectory.css";

export function StatusFilterIcon({ status }: { status: string }) {
  const Icon = status === "active" ? CircleCheck : status === "inactive" ? CircleMinus : CircleDot;
  return <Icon size={15} aria-hidden="true" />;
}

export function DirectorySearch({ value, onChange }: { value: string; onChange: (value: string) => void }) {
 return <label className="directory-search"><Search size={18}/><input type="search" aria-label="Search users" placeholder="Search by name, email or username…" value={value} onChange={e=>onChange(e.target.value)}/></label>;
}
export function DirectoryState({ loading, reset }: { loading: boolean; reset?: () => void }) {
  return <div className="directory-state" role="status">
    {loading ? <><LoaderCircle size={22}/> Loading users…</> : <>
      <SearchX size={24}/>
      {reset ? "No one matches these filters." : "No users to show yet."}
      {reset && <button type="button" onClick={reset}><RotateCcw size={14}/>Reset filters</button>}
    </>}
  </div>;
}

export function DirectoryCard({ supervisor = false, name, username, avatar, contact, contactType="email", badges, onOpen, selection, actions }: {
 supervisor?: boolean; name: string; username: string; avatar: string; contact: string; contactType?: "phone"|"email"; badges: ReactNode; onOpen: () => void;
 actions?: ReactNode;
 selection?: { selected: boolean; disabled: boolean; onToggle: () => void };
}) {
 const activate=()=>{if(selection){if(!selection.disabled)selection.onToggle()}else onOpen()};
 const ContactIcon=contactType==="phone"?Phone:Mail;
 return <article data-role={supervisor ? "supervisor" : "talent"} role="button" tabIndex={0} aria-label={selection?`Select ${name}`:`Open ${name}'s profile`} aria-pressed={selection?.selected} onClick={activate} onKeyDown={e=>{if(e.target===e.currentTarget&&(e.key==="Enter"||e.key===" ")){e.preventDefault();activate()}}} className={`directory-user-card users-row-card border cursor-pointer focus:outline-none focus-visible:ring-4 focus-visible:ring-[#6d5efc]/15 ${selection?.selected?"users-delete-selected":""}`}>
 <div className="flex items-start gap-3">
 {selection&&<label className="mt-1 inline-flex h-5 w-5 flex-none cursor-pointer items-center justify-center" onClick={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}><input type="checkbox" aria-label={`Select ${name}`} checked={selection.selected} disabled={selection.disabled} onChange={selection.onToggle}/></label>}
 <div className="directory-portrait">
 <svg aria-hidden="true" viewBox="0 0 76 76">
   <path d="M11 19C-5 44 15 75 45 68Q57 66 64 57" />
   <path className="portrait-rays" d="M57 10l2-7m5 11 6-6m-2 13 6-1"/>
 </svg>
 <UserAvatar src={avatar} alt={name} fallback={name.trim().split(/\s+/).slice(0,2).map(p=>p[0]).join("").toUpperCase()||"?"} sizeClass="h-14 w-14" previewable/>
 </div>
 <div className="directory-identity">
   <h2 title={name}>{name}</h2>
   {username && <span>@{username.replace(/^@/,"")}</span>}
   <div className="directory-phone"><ContactIcon size={13}/><span className="truncate" title={contact}>{contact}</span></div>
 </div>
 {actions}
 </div>

 <div className="directory-card-footer"><div className="directory-badges">{badges}</div><span>{selection?(selection.selected?"Selected":"Select user"):"View profile"}{!selection && <ArrowUpRight size={15}/>}</span></div>
 </article>;
}
