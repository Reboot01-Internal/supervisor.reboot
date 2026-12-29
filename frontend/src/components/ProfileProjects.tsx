import { useState } from 'react';
import { Layers, Code2, Clock3, CircleCheck, CircleX, LoaderCircle, CircleHelp, Search, X, GraduationCap } from 'lucide-react';
import './ProfileProjects.css';
export type ProjectMembership = {group:{isPiscine?:boolean;id:number;status:string;path:string;updatedAt:string;object:{name:string;type:string};progresses:{grade:number|null;isDone:boolean}[]}};
function statusOf(g:ProjectMembership['group']) {
 const status=g.status.toLowerCase(),progress=g.progresses?.[0];
 if(status==='finished'&&progress?.grade!=null) return progress.grade>=1?'passed':'failed';
 if(status==='audit')return 'audit';
 if(status==='working')return 'working';
 return status;
}
const display:Record<string,{label:string;icon:typeof Code2}>={working:{label:'Working on it',icon:Code2},audit:{label:'In audit',icon:Clock3},passed:{label:'Passed',icon:CircleCheck},failed:{label:'Failed',icon:CircleX},finished:{label:'Finished · result unavailable',icon:CircleHelp},setup:{label:'Setting up',icon:LoaderCircle}};
export default function ProfileProjects({projects,loading=false}:{projects?:ProjectMembership[];loading?:boolean}) {
 const [tab,setTab]=useState('current');
 const [query,setQuery]=useState('');
 const normalize=(value:string)=>value.toLowerCase().replace(/[-_\s]+/g,' ').trim();
 const search=normalize(query);
 const byProject=new Map<string, ProjectMembership['group']>();
 for(const row of projects||[]) {
  const g=row.group;
  if(!g || (!g.isPiscine && g.object?.type!=='project'))continue;
  const key=`${g.isPiscine?'piscine':'project'}:${(g.path||g.object.name).toLowerCase().replace(/\/+$/,'')}`;
  const previous=byProject.get(key);
  // A passed result wins over duplicate or older attempts; otherwise show latest activity.
  if(!previous || (statusOf(g)==='passed' && statusOf(previous)!=='passed') ||
    (statusOf(previous)!=='passed' && (Date.parse(g.updatedAt)||0)>(Date.parse(previous.updatedAt)||0))) byProject.set(key,g);
 }
 const unique=[...byProject.values()].sort((a,b)=>(Date.parse(b.updatedAt)||0)-(Date.parse(a.updatedAt)||0));

 const current=unique.filter(g=>!['finished','canceled','cancelled'].includes(g.status.toLowerCase()));
 const rows=(search?unique:tab==='current'?current:unique).filter(g=>!search||normalize(g.object.name+' '+g.path).includes(search));
 return <section className="profile-projects">
   <header>
     <h2 className="profile-panel-title"><Code2 size={20}/> Projects &amp; piscines</h2>
     <div className="profile-project-tabs" role="group" aria-label="Project view">
       <button aria-pressed={!search && tab==='current'} onClick={()=>{setTab('current');setQuery('')}}>
         <Clock3 size={14}/>Current · {current.length}
       </button>
       <button aria-pressed={!!search || tab==='all'} onClick={()=>{setTab('all');setQuery('')}}>
         <Layers size={14}/>All projects · {unique.length}
       </button>
     </div>
   </header>
   <label className="profile-project-search"><Search size={17}/><input type="search" aria-label="Search all profile projects" placeholder="Search a project or piscine…" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button type="button" aria-label="Clear project search" onClick={()=>setQuery('')}><X size={16}/></button>}</label>{search&&projects&&<p className="profile-project-search-note" role="status">{rows.length} matching {rows.length===1?'record':'records'} across current and past projects</p>}{!projects?<p role="status">{loading ? "Loading Reboot progress…" : "Project data is currently unavailable."}</p>:!rows.length?<p>{search?'No matching project record found in Reboot for this profile.':tab==='current'?'No current projects recorded in Reboot.':'No projects recorded in Reboot.'}</p>:<div className="profile-project-list">{rows.map(g=>{const status=statusOf(g),meta=display[status]||{label:g.status,icon:CircleHelp},Icon=meta.icon;return <article key={`${g.isPiscine?"piscine":"project"}-${g.id}`}><div className="profile-project-symbol">{g.isPiscine?<GraduationCap size={20}/>:<Code2 size={20}/>}</div><div><strong>{g.object.name}</strong>{g.isPiscine&&<small>Piscine</small>}<small>{g.path.replace('/bahrain/bh-module/','')}</small></div><span className="profile-project-status" data-status={status}><Icon size={15}/>{meta.label}</span></article>;})}</div>}</section>;
}
