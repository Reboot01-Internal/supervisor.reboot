import { useEffect, useState } from "react";
import { useConfirm } from "../lib/useConfirm";
import { useNavigate } from "react-router-dom";
import WorkspacePageHeading from "../components/WorkspacePageHeading";
import { Plus, Search, Users, X, ArrowUpRight, Archive, ArchiveRestore, CalendarCheck2, CalendarDays, ChevronLeft, ChevronRight, CircleCheck, ClipboardCheck, Gauge, GraduationCap, Layers, Mail, Phone, ShieldCheck, TrendingUp, UserRound, UserRoundPlus, UsersRound, SearchX, LoaderCircle } from "lucide-react";
import AttendanceWeek from "../components/AttendanceWeek";
import AttendanceRequirements from "../components/AttendanceRequirements";
import AttendanceRecords from "../components/AttendanceRecords";
import Modal from "../components/Modal";
import AdminLayout from "../components/AdminLayout";
import UserAvatar from "../components/UserAvatar";
import { apiFetch } from "../lib/api";
import { searchRebootUsers, type RebootCandidate } from "../lib/rebootUserImport";
import { fetchRebootAvatars } from "../lib/rebootAvatars";
import { fetchRebootPhones } from "../lib/rebootPhones";
import "./AttendancePage.css";
import { loadRebootProfile } from "./ProfilePage";

type Member = RebootCandidate & {id:number;user_id:number;role:string;is_active:boolean;enrolled:boolean;created_at:string};
const filters = [
 {value:"enrolled",label:"Enrolled",Icon:CircleCheck},
 {value:"archived",label:"Archived",Icon:Archive},
 {value:"all",label:"All",Icon:UsersRound},
];
function Membership({enrolled}: {enrolled:boolean}) {
 const Icon = enrolled ? CircleCheck : Archive;
 return <span className={enrolled ? "attendance-badge" : "attendance-badge is-archived"}>
   <Icon size={14}/>{enrolled ? "Enrolled" : "Archived"}
 </span>;
}

function DetailLabel({name}: {name:string}) {
 const icons: Record<string,typeof Mail> = {
  Email:Mail, Phone, Cohort:Layers, "Existing role":GraduationCap,
  "Account status":ShieldCheck, Level:TrendingUp, "Audit ratio":Gauge, Added:CalendarDays,
 };
 const Icon = icons[name] || UserRound;
 return <dt><Icon size={15}/>{name}</dt>;
}

export default function AttendancePage() {
 const nav=useNavigate();
 const {confirm,dialog:confirmDialog}=useConfirm();
 const [members,setMembers]=useState<Member[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [query,setQuery]=useState("");
 const [status,setStatus]=useState("enrolled");
 const [open,setOpen]=useState(false);
 const [lookup,setLookup]=useState("");
 const [results,setResults]=useState<RebootCandidate[]>([]);
 const [queue,setQueue]=useState<RebootCandidate[]>([]);
 const [searching,setSearching]=useState(false);
 const [saving,setSaving]=useState(false);
 const [avatars,setAvatars]=useState<Record<string,string>>({});
 const [phones,setPhones]=useState<Record<string,string>>({});
 const [profile,setProfile]=useState<Awaited<ReturnType<typeof loadRebootProfile>>|null>(null);
 const [profileLoading,setProfileLoading]=useState(false);
 const [profileError,setProfileError]=useState("");
 const [profileOnly,setProfileOnly]=useState(false);
 const [detail,setDetail]=useState<Member|null>(null);
 useEffect(()=>{
  if(!detail)return;
  let alive=true;setProfile(null);setProfileError("");setProfileLoading(true);
  loadRebootProfile(detail.nickname,localStorage.getItem("jwt")||"").then(p=>{if(alive)setProfile(p);}).catch(()=>{if(alive)setProfileError("Reboot profile details are temporarily unavailable.");}).finally(()=>{if(alive)setProfileLoading(false);});
  return()=>{alive=false;};
 },[detail]);

 async function load() {try {setMembers(await apiFetch("/admin/attendance/members"));}catch(e){setError(e instanceof Error?e.message:"Could not load members");}finally{setLoading(false);}}
 useEffect(()=>{void load();},[]);
 useEffect(()=>{
  let alive=true;
  if(!open || lookup.trim().length<2){setResults([]);setSearching(false);return;}
  setSearching(true);setResults([]);
  const timer=setTimeout(()=>{searchRebootUsers(lookup).then(rows=>{if(alive)setResults(rows);}).catch(e=>{if(alive)setError(e.message);}).finally(()=>{if(alive)setSearching(false);});},300);
  return()=>{alive=false;clearTimeout(timer);};
 },[lookup,open]);
 useEffect(()=>{
  let alive=true;const logins=[...new Set([...members,...results,...queue].map(u=>u.nickname))];
  if(logins.length) {
   fetchRebootAvatars(logins).then(v=>{if(alive)setAvatars(v);}).catch(()=>{});
   fetchRebootPhones(logins).then(v=>{if(alive)setPhones(v);}).catch(()=>{});
  }
  return()=>{alive=false;};
 },[members,results,queue]);
 async function add() {
  setSaving(true);setError("");const failed:RebootCandidate[]=[];
  for(const user of queue) {try {await apiFetch("/admin/attendance/members",{method:"POST",body:JSON.stringify(user)});}catch {failed.push(user);}}
  await load();setQueue(failed);setSaving(false);
  if(failed.length)setError("Some members could not be added. They remain selected so you can retry.");else {setOpen(false);setLookup("");}
 }
 async function toggle(member:Member) {
  if(member.enrolled && !await confirm({title:"Archive membership?",message:`Archive ${member.full_name}'s attendance membership? Their existing attendance records will be kept. You can restore the membership later.`,confirmLabel:"Archive membership",danger:false})) return;
  setSaving(true);setError("");
  try {await apiFetch("/admin/attendance/members",{method:"POST",body:JSON.stringify({id:member.id,enrolled:!member.enrolled})});await load();setDetail({...member,enrolled:!member.enrolled});}
  catch(e){setError(e instanceof Error?e.message:"Could not update membership");}finally{setSaving(false);}
 }
 const enrolled = members.filter(member => member.enrolled).length;
 const counts = {all:members.length, enrolled, archived:members.length-enrolled};
 const visible=members.filter(m=>(status==="all" || m.enrolled===(status==="enrolled")) && [m.full_name,m.nickname,m.email,m.cohort].join(" ").toLowerCase().includes(query.trim().replace(/^@/, "").toLowerCase()));
 function person(user:RebootCandidate) {return <div className="attendance-person"><UserAvatar src={avatars[user.nickname]} alt={user.full_name} fallback={user.full_name.slice(0,1)} sizeClass="h-10 w-10"/><div><strong>{user.full_name}</strong><span>@{user.nickname}</span></div></div>;}
 if(detail && !profileOnly) return <AdminLayout active="attendance" title="Manage attendance" hideHeader>
 <div className="attendance-banner">
  <WorkspacePageHeading label="Admin space" title="Manage " accent="attendance" summary={detail.full_name+" · @"+detail.nickname}>
   <button className="attendance-secondary" onClick={()=>setDetail(null)}><ChevronLeft size={16}/>Back to members</button>
  </WorkspacePageHeading>
 </div>
 {confirmDialog}
 <div className="attendance-page attendance-manage">
 {error&&<div role="alert" className="attendance-error">{error}</div>}
 <div className="attendance-manage-top">
 <section className="attendance-manage-card attendance-member-detail">
 <header><div className="attendance-person attendance-profile-identity"><UserAvatar src={avatars[detail.nickname]} alt={detail.full_name} fallback={detail.full_name.slice(0,1)} sizeClass="h-20 w-20" previewable/><div><strong>{detail.full_name}</strong><span>@{detail.nickname}</span><button className="attendance-view" onClick={()=>{if(detail.user_id>0)nav(`/admin/users/${detail.user_id}/profile`,{state:{backTo:"/admin/attendance"}});else setProfileOnly(true);}}>View profile <ArrowUpRight size={15}/></button></div></div><span className="attendance-badge"><ClipboardCheck size={15}/>Attendance member</span></header>
 <dl>{Object.entries({"Email":detail.email,"Phone":profile?.user?.number||phones[detail.nickname]||"Unavailable","Cohort":detail.cohort||"Unavailable","Existing role":detail.role==="student"?"Talent":detail.role||"No workspace role","Gender":profileLoading?"Loading…":profile?.user?.gender||"Unavailable","Level":profileLoading?"Loading…":profile?.level?.toString()||"Unavailable","Audit ratio":profileLoading?"Loading…":profile?.user?.auditRatio?.toString()||"Unavailable","Added":new Date(detail.created_at.replace(" ","T")+"Z").toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"})}).map(([k,v])=><div key={k}><DetailLabel name={k}/><dd>{v}</dd></div>)}</dl>
 {profileError&&<p role="status" className="attendance-record-note">{profileError}</p>}
 </section>
 <aside className="attendance-manage-card attendance-manage-status"><h2><ShieldCheck size={19}/>Status</h2><Membership enrolled={detail.enrolled}/><dl><dt>Account</dt><dd>{detail.user_id?(detail.is_active?"Active":"Inactive"):"Reboot member"}</dd></dl><AttendanceWeek key={detail.id} memberID={detail.id}/><button disabled={saving} className="attendance-secondary" onClick={()=>void toggle(detail)}>{detail.enrolled?<Archive size={15}/>:<ArchiveRestore size={15}/>}{saving?"Saving…":detail.enrolled?"Archive membership":"Restore membership"}</button></aside>
 </div>
 <section className="attendance-manage-card"><div className="attendance-manage-heading"><h2><CalendarCheck2 size={20}/>Attendance</h2><p>Review recorded days, punches and hours.</p></div><AttendanceRecords key={detail.id} memberID={detail.id}/></section>
 <section className="attendance-manage-card"><AttendanceRequirements key={detail.id} memberID={detail.id}/></section>
 </div></AdminLayout>;
 return <AdminLayout active="attendance" title="Mandatory Attendance" hideHeader>
 <div className="attendance-banner">
  <WorkspacePageHeading label="Admin space" title="Mandatory " accent="attendance"
   summary={loading ? "Loading members…" : <span className="attendance-counts" aria-live="polite">
    <span><UsersRound size={16}/><b>{counts.all}</b> {counts.all===1?"Member":"Members"}</span>
    <span><CircleCheck size={16}/><b>{counts.enrolled}</b> Enrolled</span>
    <span><Archive size={16}/><b>{counts.archived}</b> Archived</span>
   </span>}>
   <button className="workspace-primary" onClick={()=>{setOpen(true);setError("");}}>Add members <UserRoundPlus size={18}/></button>
  </WorkspacePageHeading>
 </div>
 {confirmDialog}
 <div className="attendance-page">
 {error && <div role="alert" className="attendance-error">{error}</div>}
 <div className="attendance-toolbar">
  <div className="attendance-tabs" role="group" aria-label="Membership filter">
   {filters.map(({value,label,Icon})=><button key={value} aria-pressed={status===value} onClick={()=>setStatus(value)}>
    <Icon size={16}/>{label}
   </button>)}
  </div>
  <label><Search size={17}/><input type="search" aria-label="Search attendance members" placeholder="Search name, email or cohort…" value={query} onChange={e=>setQuery(e.target.value)}/></label>
 </div>
 <section className="attendance-directory" aria-label="Attendance members">
 {loading?<div className="attendance-empty">Loading members…</div>:visible.length===0?<div className="attendance-empty">{members.length?<SearchX size={30}/>:<Users size={30}/>}<h3>{members.length?"No matching members":"Build your attendance group"}</h3><p>{members.length?"Try another search or filter.":"Add people from Reboot to get started. Their existing roles stay the same."}</p>
 {members.length ? <button className="attendance-secondary" onClick={()=>{setQuery("");setStatus("all")}}>Show all members</button> :
 <button className="attendance-primary" onClick={()=>{setOpen(true);setError("")}}><Plus size={16}/>Add members</button>}</div>:<div className="attendance-table"><table><thead><tr><th>Member</th><th>Contact</th><th>Cohort</th><th>Membership</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{visible.map(m=><tr key={m.id}><td>{person(m)}{m.role&&<small>{m.role==="student"?"Talent":m.role} · {m.is_active?"Active account":"Inactive account"}</small>}</td><td><span className="attendance-contact"><Mail size={14}/>{m.email}</span><small className="attendance-contact"><Phone size={13}/>{phones[m.nickname]||"Phone unavailable"}</small></td><td><span className="attendance-cohort"><Layers size={14}/>{m.cohort||"—"}</span></td><td><Membership enrolled={m.enrolled}/></td><td><div className="attendance-row-actions"><button className="attendance-view" aria-label={"Profile of "+m.full_name} onClick={()=>{if(m.user_id>0)nav(`/admin/users/${m.user_id}/profile`,{state:{backTo:"/admin/attendance"}});else {setProfileOnly(true);setDetail(m);}}}>Profile<ArrowUpRight size={15}/></button><button className="attendance-secondary" aria-label={"Manage "+m.full_name} onClick={()=>{setProfileOnly(false);setDetail(m);setError("");window.scrollTo(0,0);}}>Manage<ChevronRight size={15}/></button></div></td></tr>)}</tbody></table></div>}
 <footer><ShieldCheck size={15}/>{visible.length} {visible.length===1?"member":"members"} shown · Archived members keep their attendance records.</footer>
 </section>
 <Modal open={open} title={<span className="attendance-dialog-title"><UserRoundPlus size={20}/>Add attendance members</span>} onClose={()=>{if(!saving)setOpen(false);}} className="attendance-dialog" footer={<><span className="attendance-selection-count"><UsersRound size={15}/>{queue.length} selected</span><button className="attendance-secondary" disabled={saving} onClick={()=>setOpen(false)}>Cancel</button><button className="attendance-primary" disabled={saving||!queue.length} onClick={()=>void add()}>{saving?"Adding…":`Add ${queue.length || ""} ${queue.length===1?"member":"members"}`}</button></>}>
 <div className="attendance-import">
 <p>Find people in Reboot and select everyone you want to add.</p>
 {error&&<div role="alert" className="attendance-error">{error}</div>}
 <label className="attendance-import-search"><Search size={17}/><input autoFocus aria-label="Search Reboot" placeholder="Search name, username or email…" value={lookup} onChange={e=>setLookup(e.target.value)}/></label>
 {queue.length>0&&<div className="attendance-selected">{queue.map(u=><button disabled={saving} key={u.nickname} aria-label={"Remove "+u.full_name+" from selection"} onClick={()=>setQueue(q=>q.filter(x=>x.nickname!==u.nickname))}>{u.full_name}<X size={13}/></button>)}</div>}
 <div className="attendance-results" aria-live="polite">{searching?<div className="attendance-empty"><LoaderCircle className="motion-safe:animate-spin" size={22}/>Searching Reboot…</div>:results.map(u=>{const added=members.some(m=>m.nickname===u.nickname&&m.enrolled);const selected=queue.some(m=>m.nickname===u.nickname);return <label className="attendance-result" data-picked={selected} key={u.nickname}><input type="checkbox" disabled={saving||added} checked={selected||added} onChange={()=>setQueue(q=>selected?q.filter(x=>x.nickname!==u.nickname):[...q,u])}/>{person(u)}<small>{added||selected?<CircleCheck size={15}/>:<Layers size={14}/>}{added?"Already enrolled":u.cohort}</small></label>;})}{!searching&&!results.length&&<div className="attendance-empty"><Search size={24}/><p>{lookup.trim().length<2?"Type at least two characters to search Reboot.":"No people found. Try another name or username."}</p></div>}</div>
 </div></Modal>
 <Modal open={!!detail} title={<span className="attendance-dialog-title"><UserRound size={20}/>Member details</span>} onClose={()=>{if(!saving&&!confirmDialog)setDetail(null);}} className="attendance-dialog attendance-profile-dialog" footer={detail&&<><button disabled={saving} className="attendance-secondary" onClick={()=>void toggle(detail)}>{detail.enrolled?<Archive size={15}/>:<ArchiveRestore size={15}/>}{saving?"Saving…":detail.enrolled?"Archive membership":"Restore membership"}</button>{detail.user_id>0&&<button className="attendance-primary" onClick={()=>nav(`/admin/users/${detail.user_id}/profile`)}>Full profile <ArrowUpRight size={15}/></button>}</>}>
 {detail&&<div className="attendance-member-detail"><header>{person(detail)}<Membership enrolled={detail.enrolled}/></header>
 {error&&<div role="alert" className="attendance-error">{error}</div>}
 <dl>{Object.entries({"Email":detail.email,"Phone":profile?.user?.number||phones[detail.nickname]||"Unavailable","Cohort":detail.cohort||"Unavailable","Existing role":detail.role==="student"?"Talent":detail.role||"No workspace role","Account status":detail.user_id?(detail.is_active?"Active":"Inactive"):"Reboot member","Gender":profileLoading?"Loading…":profile?.user?.gender||"Unavailable","Level":profileLoading?"Loading…":profile?.level?.toString()||"Unavailable","Audit ratio":profileLoading?"Loading…":profile?.user?.auditRatio?.toString()||"Unavailable","Added":new Date(detail.created_at.replace(" ","T")+"Z").toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"})}).map(([k,v])=><div key={k}><DetailLabel name={k}/><dd>{v}</dd></div>)}</dl>{profileError&&<p role="status">{profileError}</p>}<p className="attendance-record-note">Archiving ends membership. The user’s record and existing role are kept.</p></div>}
 </Modal>
 </div></AdminLayout>;
}
