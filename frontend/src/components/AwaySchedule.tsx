import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowRight, ArrowUpRight, BadgeCheck, BookOpen, CalendarDays, CalendarOff, CalendarRange, Check, ChevronLeft, ChevronRight, Clock3, Ellipsis, Flower2, GraduationCap, Heart, House, LockKeyhole, PlaneTakeoff, Plus, Search, ShieldCheck, Stethoscope, UsersRound, X, type LucideIcon } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useReportResource } from '../lib/useReportResource';
import { invalidateAwayReports } from '../lib/reportSessionCache';
import ReportSyncControl from './ReportSyncControl';
import UserAvatar from './UserAvatar';
import { fetchRebootAvatars, getCachedRebootAvatar } from '../lib/rebootAvatars';
import './AwaySchedule.css';

export const bahrainToday = () => new Date(Date.now() + 10800000).toISOString().slice(0, 10);
const reasons = { travel: 'Travel', bereavement: 'Bereavement · حالة وفاة', medical: 'Medical leave', personal: 'Personal reasons', work_study: 'Work / study', other: 'Other' } as const;
type Reason = keyof typeof reasons;
type Person = { id: number; full_name: string; nickname?: string; email?: string; role: string; is_active?: boolean };
type Period = { id: number; user_id: number; full_name: string; nickname: string; role: string; is_active: boolean; start_date: string; end_date: string; reason: Reason | "private"; details: string; can_manage?: boolean };
type Draft = { id: number; user_id: number; start_date: string; end_date: string; reason: Reason; details: string };
const duration = (from: string, to: string) => Math.round((Date.parse(to)-Date.parse(from))/86400000)+1;
const roleName = (r: string) => r === 'supervisor' ? 'Supervisor' : 'Supervisee';
const periodStatus = (p: Period) => p.start_date > bahrainToday() ? 'Upcoming' : p.end_date < bahrainToday() ? 'Returned' : 'Away now';
const personFrom = (p: Period): Person => ({id:p.user_id,full_name:p.full_name,nickname:p.nickname,role:p.role,is_active:p.is_active});
const blank = (id = 0, date=bahrainToday()): Draft => ({id:0,user_id:id,start_date:date,end_date:date,reason:'travel',details:''});
const draftFrom = (p:Period):Draft => ({id:p.id,user_id:p.user_id,start_date:p.start_date,end_date:p.end_date,reason:p.reason==='private'?'travel':p.reason,details:p.details});
const reasonLabel=(p:Period)=>p.reason==='private'?'Away (private reason)':reasons[p.reason];
const reasonMark=(p:Period)=>p.reason==='private'?'schedule':p.reason;
const initials = (name:string) => name.trim().split(/\s+/).slice(0,2).map(v=>v[0]).join('').toUpperCase();
const auth = (jwt:string|null|undefined) => ({Authorization:'Bearer '+jwt});

// Borrow the same profile-photo source as the Users and Reports pages. Never
// substitute an unrelated portrait for an actual team member.
const loginOf = (p: {nickname?:string;email?:string}) => (p.nickname?.trim() || p.email?.split('@')[0] || '').toLowerCase();
function useAwayAvatars(people: {nickname?:string;email?:string}[]) {
 const key = [...new Set(people.map(loginOf).filter(Boolean))].sort().join(',');
 const [avatars,setAvatars] = useState<Record<string,string>>({});
 const {jwt} = useAuth();
 useEffect(()=>{
  let alive = true;
  if (!jwt || !key) {setAvatars({});return;}
  fetchRebootAvatars(key.split(',')).then(next=>{if(alive)setAvatars(next);}).catch(()=>{if(alive)setAvatars({});});
  return ()=>{alive=false;};
 },[key,jwt]);
 return avatars;
}
function AwayAvatar({person,avatars,large=false,previewable=false}: {person:Person;avatars:Record<string,string>;large?:boolean;previewable?:boolean}) {
 const login=loginOf(person);
 return <UserAvatar src={avatars[login]||getCachedRebootAvatar(login)} alt={person.full_name} fallback={initials(person.full_name)} sizeClass={large?'away-avatar-size-large':'away-avatar-size'} className="away-photo" textClass="away-photo-initials" previewable={previewable} loading="lazy"/>;
}

// A small family of coordinated, two-layered pictograms. The icon/colour
// combination makes a reason recognizable without relying on colour alone.
const reasonSymbols: Record<Reason,{icon:LucideIcon; accent:LucideIcon}> = {
 travel:{icon:PlaneTakeoff,accent:ArrowUpRight},
 bereavement:{icon:Flower2,accent:Heart},
 medical:{icon:Stethoscope,accent:Plus},
 personal:{icon:House,accent:Check},
 work_study:{icon:BookOpen,accent:GraduationCap},
 other:{icon:Ellipsis,accent:Plus},
};
function AwayMark({kind,small=false}:{kind:'schedule'|'people'|'supervisor'|'student'|Reason;small?:boolean}) {
 const symbols = kind==='schedule'?{icon:CalendarRange,accent:ArrowUpRight}:kind==='people'?{icon:UsersRound,accent:Clock3}:kind==='supervisor'?{icon:ShieldCheck,accent:BadgeCheck}:kind==='student'?{icon:GraduationCap,accent:Check}:reasonSymbols[kind];
 const Icon=symbols.icon, Accent=symbols.accent;
 return <span aria-hidden="true" className={'away-mark'+(small?' away-mark-small':'')} data-kind={kind}><span className="away-mark-orbit"/><Icon className="away-mark-glyph" size={small?20:28} strokeWidth={1.75}/><span className="away-mark-accent"><Accent size={small?9:12} strokeWidth={2.4}/></span></span>;
}
function AwayStatus({period}:{period:Period}) {
 const status=periodStatus(period);
 const Icon=status==='Returned'?Check:status==='Upcoming'?Clock3:null;
 return <span className="away-badge" data-status={status}>{Icon?<Icon size={12}/>:<span className="away-status-dot" aria-hidden="true"/>}{status}</span>;
}
function CalendarPoint({date,label}:{date:string;label:string}) {
 const value=new Date(date+'T00:00:00Z');
 return <div className="away-calendar-point"><time dateTime={date} className="away-calendar-tile"><small>{value.toLocaleDateString('en-GB',{month:'short',timeZone:'UTC'})}</small><strong>{value.getUTCDate()}</strong></time><div><small>{label}</small><strong>{value.toLocaleDateString('en-GB',{weekday:'short',timeZone:'UTC'})}, {value.getUTCFullYear()}</strong></div></div>;
}
function AwayDateRange({period:p}:{period:Pick<Period,'start_date'|'end_date'>}) {
 const days=duration(p.start_date,p.end_date);
 return <div className="away-card-dates">
   <CalendarPoint date={p.start_date} label="From"/>
   <div className="away-date-connector"><span className="away-date-duration">{days} {days===1?'day':'days'}</span><div className="away-date-track"><i/><ArrowRight size={13}/></div></div>
   <CalendarPoint date={p.end_date} label="Through"/>
  </div>;
}

function AwayCard({period:p,avatars,manage}:{period:Period;avatars:Record<string,string>;manage:()=>void}) {
 const person=personFrom(p);
 const RoleIcon=p.role==='supervisor'?ShieldCheck:GraduationCap;
 return <article className="away-card" data-reason={p.reason} data-status={periodStatus(p)}>
  <header className="away-card-person">
   <AwayAvatar person={person} avatars={avatars} large previewable/>
   <div className="away-card-identity"><Link to={'/admin/users/'+p.user_id+'/profile'}>{p.full_name}<ArrowUpRight size={13}/></Link><span className="away-card-role"><RoleIcon size={13}/>{roleName(p.role)}</span></div>
   <AwayStatus period={p}/>
  </header>
  <div className="away-card-reason"><AwayMark kind={reasonMark(p)}/><div><small>Reason</small><strong>{reasonLabel(p)}</strong>{p.details&&<p>{p.details}</p>}</div></div>
  <AwayDateRange period={p}/>
  <footer><span className="away-account" data-active={p.is_active}><span/>{p.is_active?'Account active':'Account inactive'}</span><button className="away-secondary away-manage" onClick={manage}>Manage period<ArrowUpRight size={14}/></button></footer>
 </article>;
}

function AwayEditor({person, initial, close, defaultMonth}: {person?:Person;initial?:Period;close:()=>void;defaultMonth?:string}) {
 const {jwt,isAdmin}=useAuth();
 const [draft,setDraft]=useState<Draft>(initial ? draftFrom(initial) : blank(person?.id,defaultMonth&&defaultMonth!==bahrainToday().slice(0,7)?defaultMonth+"-01":bahrainToday()));
 const [directory,setDirectory]=useState<Person[]>([]);
 const [query,setQuery]=useState('');
 const [history,setHistory]=useState<Period[]>([]);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 const [confirmCancel,setConfirmCancel]=useState<number|null>(null);
 const dialog = useRef<HTMLDialogElement>(null);
 const selected = person || directory.find(p=>p.id===draft.user_id);
 const avatars = useAwayAvatars([...directory,...(selected?[selected]:[]),...history]);

 useEffect(()=>{dialog.current?.showModal();},[]);
 const refresh = useCallback(async () => {
  if(!person) return;
  setHistory(await apiFetch('/admin/away?user_id='+person.id,{headers:auth(jwt)}));
 },[person?.id,jwt]);
 useEffect(()=>{let alive=true;setLoading(true);(async()=>{
  try {
   if(person) {const periods=await apiFetch('/admin/away?user_id='+person.id,{headers:auth(jwt)});if(alive)setHistory(periods);}
   else {const list=await apiFetch('/admin/users?role=all&include_inactive=1');if(alive)setDirectory((list||[]).filter((p:Person)=>['student','supervisor'].includes(p.role)));}
  } catch(e) {if(alive)setError(e instanceof Error?e.message:'Could not load people.');}
  finally{if(alive)setLoading(false);}
 })();return()=>{alive=false;};},[person?.id,jwt]);
 const set = <K extends keyof Draft>(key:K,value:Draft[K])=>{setSaved(false);setDraft(prev=>({...prev,[key]:value}));};
 async function submit(e:React.FormEvent) {
  e.preventDefault();setBusy(true);setError('');setSaved(false);
  try {
   await apiFetch('/admin/away',{method:'POST',headers:auth(jwt),body:JSON.stringify(draft)});
   const previous=history.find(p=>p.id===draft.id)||initial;
   invalidateAwayReports(previous?[previous,draft]:[draft]);window.dispatchEvent(new Event("away:updated"));window.dispatchEvent(new Event("attendance:requirements"));
   if(!person || initial) {close();return;}
   setDraft(blank(person.id));setSaved(true);await refresh();
  }catch(e){setError(e instanceof Error?e.message:'Unable to save this period.');}finally{setBusy(false);}
 }
 async function cancel(p:Period) {
  setBusy(true);setError('');
  try{await apiFetch('/admin/away',{method:'POST',headers:auth(jwt),body:JSON.stringify({id:p.id,cancel:true})});invalidateAwayReports([p]);window.dispatchEvent(new Event("away:updated"));window.dispatchEvent(new Event("attendance:requirements"));setConfirmCancel(null);if(draft.id===p.id)setDraft(blank(person?.id));await refresh();setSaved(true);}
  catch(e){setError(e instanceof Error?e.message:'Unable to cancel this period.');}finally{setBusy(false);}
 }
 const valid = !!draft.user_id && draft.start_date && draft.end_date && draft.end_date>=draft.start_date && (draft.reason!=='other'||!!draft.details.trim());
 const canManage=(p:Period)=>isAdmin?p.can_manage!==false:p.can_manage===true&&p.reason!=='private';
 const displayDirectory=directory.filter(p=>(p.full_name+' '+(p.nickname||'')).toLowerCase().includes(query.toLowerCase()));
 return createPortal(<dialog ref={dialog} className="away-dialog" aria-label={draft.id ? "Edit time away" : "Schedule time away"} onCancel={e=>{e.preventDefault();if(!busy)close();}} onClick={e=>{e.stopPropagation();if(e.target===dialog.current&&!busy)close();}} onKeyDown={e=>e.stopPropagation()}>
  <div className="away-dialog-inner">
  <header className="away-editor-heading">
    <AwayMark kind={draft.reason}/>
    <div>
      <h2>{draft.id ? 'Edit' : 'Schedule'} <span>time away<svg viewBox="0 0 180 14" preserveAspectRatio="none" aria-hidden="true"><path d="M3 11 Q78 0 177 5 Q126 5 97 11"/></svg></span></h2>
      <p>Account access stays the same.</p>
    </div>
    <button className="away-icon-button" type="button" onClick={close} aria-label="Close away schedule" disabled={busy}><X size={18}/></button>
  </header>
  <form onSubmit={submit}>
   {selected ? <div className="away-selected-person"><AwayAvatar person={selected} avatars={avatars}/><div><strong>{selected.full_name}</strong><small>{selected.role==='student'?'Talent':roleName(selected.role)} · {selected.is_active===false?'Inactive account':'Active account'}</small></div>{!person&&<button type="button" onClick={()=>set('user_id',0)}>Change</button>}</div> :
    <div className="away-picker"><label htmlFor="away-person-search">Choose a supervisor or talent</label><div className="away-search"><Search size={16}/><input id="away-person-search" value={query} placeholder="Search by name or username" onChange={e=>setQuery(e.target.value)}/></div><div className="away-picker-list">{loading?<p>Loading people…</p>:!displayDirectory.length?<p>No matching people.</p>:displayDirectory.map(p=><button key={p.id} type="button" onClick={()=>set('user_id',p.id)}><AwayAvatar person={p} avatars={avatars}/><span><strong>{p.full_name}</strong><small>{roleName(p.role)}{p.is_active===false?' · Inactive':''}</small></span><Plus size={16}/></button>)}</div></div>}
   <div className="away-date-fields"><label>From<input type="date" required value={draft.start_date} onChange={e=>set('start_date',e.target.value)}/></label><label>Last day away<input type="date" required min={draft.start_date} value={draft.end_date} onChange={e=>set('end_date',e.target.value)}/></label></div>
   {draft.start_date&&draft.end_date>=draft.start_date&&<div className="away-duration-preview" role="status"><CalendarDays size={15}/>{duration(draft.start_date,draft.end_date)} calendar {duration(draft.start_date,draft.end_date)===1?"day":"days"} · Bahrain time</div>}
   {draft.start_date && draft.end_date && draft.end_date < draft.start_date && <p className="away-alert" role="alert">The last day must be on or after the start date.</p>}
   <fieldset className="away-reason-options"><legend>Reason</legend><div>{(Object.entries(reasons) as [Reason,string][]).map(([key,label])=><button type="button" className="away-reason-option" key={key} aria-pressed={draft.reason===key} onClick={()=>set('reason',key)}><AwayMark kind={key} small/><span>{label}</span>{draft.reason===key&&<Check size={14} className="away-reason-check"/>}</button>)}</div></fieldset>
   <label>{draft.reason==='other'?'Describe the reason':'Additional details (optional)'}<textarea maxLength={300} required={draft.reason==='other'} rows={2} value={draft.details} onChange={e=>set('details',e.target.value)} placeholder={draft.reason==='other'?'Enter the reason':isAdmin?'Private note for administrators':'Private note for you and administrators'}/></label>
   <div className="away-policy">
     <p><LockKeyhole size={14}/>{isAdmin ? 'Only admins can see reasons and notes entered by admins.' : 'Only you and admins can see your reasons and notes.'}</p>
     <details>
       <summary>How time away affects reports</summary>
       <p>Full weeks away adjust meeting targets. Mandatory attendance is excused on the selected dates. Existing records stay intact.</p>
       <p>Supervisors can manage only their own entries for assigned talents.</p>
     </details>
   </div>
   {error&&<p className="away-alert" role="alert">{error}</p>}{saved&&<p className="away-success" role="status">Away schedule updated. Reports will use the new dates.</p>}
   <footer>{draft.id > 0 && !initial &&<button type="button" className="away-secondary" onClick={()=>setDraft(blank(person?.id))}>New period</button>}<button type="submit" className="away-primary" disabled={!valid||busy||loading}>{busy ? <Clock3 size={16}/> : draft.id ? <Check size={16}/> : <CalendarRange size={16}/>}{busy?'Saving…':draft.id?'Save changes':'Schedule away'}</button></footer>
  </form>
  {person&&<section className="away-person-history">
   <h3>Scheduled &amp; previous periods <span className="away-history-count">{history.length}</span></h3>
   {loading?<p>Loading periods…</p>:!history.length?<p>No away periods recorded.</p>:<div className="away-history-grid">{history.map(p=>
    <article key={p.id} className="away-card away-history-card" data-reason={p.reason} data-status={periodStatus(p)}>
     <header className="away-history-card-header"><AwayMark kind={reasonMark(p)}/><div><strong>{reasonLabel(p)}</strong>{p.details&&<p>{p.details}</p>}</div><AwayStatus period={p}/></header>
     <AwayDateRange period={p}/>
     <footer>{!canManage(p)?<span className="away-history-readonly"><LockKeyhole size={13}/> Read-only · scheduled by another staff member</span>:confirmCancel===p.id?<><span className="away-history-confirm-label">Cancel this away period?</span><div className="away-row-actions"><button type="button" disabled={busy} onClick={()=>void cancel(p)} className="away-cancel">Restore targets</button><button type="button" onClick={()=>setConfirmCancel(null)}>Keep</button></div></>:<><span className="away-account" data-active={person.is_active!==false}><span/>{person.is_active===false?'Account inactive':'Account active'}</span><div className="away-row-actions"><button type="button" className="away-secondary away-manage" disabled={busy} onClick={()=>{setDraft(draftFrom(p));setSaved(false);dialog.current?.scrollTo({top:0,behavior:'smooth'});}}>Edit<ArrowUpRight size={12}/></button><button type="button" disabled={busy} onClick={()=>setConfirmCancel(p.id)}>Cancel</button></div></>}</footer>
    </article>
   )}</div>}
  </section>}
  </div>
 </dialog>,document.body);
}

type ActionProps={id:number;name:string;nickname?:string;role:string;active:boolean;profile?:boolean;assignedTalent?:boolean};
export function AwayAction(props:ActionProps) {
 const {isAdmin,isSupervisor}=useAuth();
 const allowed=(isAdmin&&['student','supervisor'].includes(props.role))||(isSupervisor&&props.assignedTalent&&props.role==='student');
 return allowed?<StaffAwayAction key={props.id} {...props}/>:null;
}
function StaffAwayAction({id,name,nickname,role,active,profile=false}:ActionProps) {
 const {jwt}=useAuth();const [open,setOpen]=useState(false);
 const month=bahrainToday().slice(0,7);
 const load=useCallback(async()=>{const rows=await apiFetch('/admin/away?month='+month,{headers:auth(jwt)});if(!Array.isArray(rows))throw new Error('Away schedule unavailable.');return rows as Period[];},[jwt,month]);
 const report=useReportResource('away:'+month,load);
 const away=report.value?.some(p=>p.user_id===id&&periodStatus(p)==='Away now');
 return <div className={"away-action"+(profile?" away-profile-action":"")} onClick={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}><button type="button" onClick={()=>setOpen(true)} aria-label={'Manage away periods for '+name} title="Manage away schedule" data-away={!!away}>{away ? <CalendarOff size={profile ? 16 : 14}/> : profile ? <CalendarRange size={16}/> : <CalendarDays size={14}/>} {away?"Away now":profile?"Away schedule":"Away"}{profile && <ChevronRight size={14}/>}</button>{open&&<AwayEditor person={{id,full_name:name,nickname,role,is_active:active}} close={()=>setOpen(false)}/>}</div>;
}

export default function AwayReport({revision=0}:{revision?:number}) {
 const {jwt}=useAuth();
 const [month,setMonth]=useState(()=>bahrainToday().slice(0,7));
 const [query,setQuery]=useState(''),[filter,setFilter]=useState('all');
 const [editor,setEditor]=useState<Period|'new'|null>(null);
 const load=useCallback(async()=>{const rows=await apiFetch('/admin/away?month='+month,{headers:auth(jwt)});if(!Array.isArray(rows))throw new Error('Away schedule unavailable.');return rows as Period[];},[month,jwt]);
 const report=useReportResource('away:'+month,load,revision);
 const periods=report.value??[];
 const avatars=useAwayAvatars(periods);
 const people=new Set(periods.map(p=>p.user_id));
 const count=(role:string)=>new Set(periods.filter(p=>p.role===role).map(p=>p.user_id)).size;
 const shown=periods.filter(p=>(filter==='all'||p.role===filter)&&(p.full_name+' '+p.nickname+' '+reasonLabel(p)+' '+p.details).toLowerCase().includes(query.toLowerCase())).sort((a,b)=>a.start_date.localeCompare(b.start_date)||a.full_name.localeCompare(b.full_name));
 const move=(n:number)=>{const d=new Date(month+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);setMonth(d.toISOString().slice(0,7));};
 return <section className="away-report" aria-label="Away schedule">
  <header className="away-report-head">
   <div className="away-report-heading"><AwayMark kind="schedule"/><div><h2>Away schedule</h2><p>Approved time away for supervisors and supervisees.</p></div></div>
   <div className="away-report-tools"><div className="away-month"><button onClick={()=>move(-1)} aria-label="Previous away month"><ChevronLeft size={17}/></button><input type="month" aria-label="Away schedule month" value={month} onChange={e=>{if(e.target.value)setMonth(e.target.value);}}/><button onClick={()=>move(1)} aria-label="Next away month"><ChevronRight size={17}/></button></div><button type="button" className="away-primary" onClick={()=>setEditor('new')}><Plus size={18}/> Schedule away</button></div>
  </header>
  <div className="away-metrics">
   {([{kind:'people',value:people.size,label:'People away this month',filter:'all'},{kind:'supervisor',value:count('supervisor'),label:'Supervisors',filter:'supervisor'},{kind:'student',value:count('student'),label:'Supervisees',filter:'student'}] as const).map(m=><button type="button" key={m.kind} className="away-metric" data-kind={m.kind} aria-pressed={filter===m.filter} onClick={()=>setFilter(m.filter)}><AwayMark kind={m.kind}/><span className="away-metric-info"><small>{m.label}</small><strong>{report.value?m.value:'—'}</strong></span><ArrowDownRight className="away-metric-arrow" size={16}/></button>)}
  </div>
  <div className="away-list-toolbar"><div className="away-role-tabs" aria-label="Filter away people">{[['all','Everyone'],['supervisor','Supervisors'],['student','Supervisees']].map(([value,label])=><button type="button" key={value} aria-pressed={filter===value} onClick={()=>setFilter(value)}>{label}</button>)}</div><div className="away-search"><Search size={16}/><input aria-label="Search away schedule" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search name or reason…"/></div><ReportSyncControl label="away schedule" loading={report.loading} syncedAt={report.syncedAt} sync={report.sync}/></div>
  {report.error&&<p className="away-alert" role="alert">{report.error} Use Sync to retry.</p>}
  {report.loading&&!report.value?<p className="away-empty" role="status">Loading away schedule…</p>:!shown.length?<div className="away-empty"><AwayMark kind="schedule"/><strong>{periods.length?'No matching periods':'No away periods this month'}</strong><span>{periods.length?'Try a different search or role.':'Schedule time away without changing account access.'}</span></div>:<div className="away-grid" data-single={shown.length===1}>{shown.map(p=><AwayCard key={p.id} period={p} avatars={avatars} manage={()=>setEditor(p)}/>)}</div>}
  <footer className="away-report-foot"><ShieldCheck size={16}/> Away days excuse mandatory attendance and reduce monthly meeting targets. Recorded activity and account access are retained.</footer>
  {editor&&<AwayEditor person={editor==='new'?undefined:personFrom(editor)} initial={editor==='new'?undefined:editor} close={()=>setEditor(null)} defaultMonth={month}/>}
 </section>;
}
