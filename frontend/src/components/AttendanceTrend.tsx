import { useState } from "react";
import { ChartNoAxesCombined, X } from "lucide-react";
import type { DateRequirement } from "./AttendanceRequirements";

type Day = { date: string; met: number; review: number; pending: number };

export function AttendanceTrend({month, members, selected, onSelect, due, met}: {
  month: string;
  members: { dates: DateRequirement[] }[];
  selected: string;
  onSelect: (date: string) => void;
  due: number;
  met: number;
}) {
  const [focus, setFocus] = useState("");
  const [year, number] = month.split("-").map(Number);
  const days: Day[] = Array.from({length: new Date(Date.UTC(year, number, 0)).getUTCDate()}, (_, i) => ({
    date: month + "-" + String(i+1).padStart(2,"0"), met: 0, review: 0, pending: 0,
  }));
  for (const member of members) for (const entry of member.dates) {
    const day = days[Number(entry.date.slice(-2))-1];
    if (!day || day.date !== entry.date || entry.status === "away") continue;
    if (entry.status === "met") day.met++;
    else if (["no_record", "below_target", "needs_review"].includes(entry.status || "")) day.review++;
    else day.pending++;
  }
  const count = (d: Day) => d.met + d.review + d.pending;
  const peak = Math.max(...days.map(count));
  const active = days.find(d => d.date === (focus || selected));
  const describe = (d: Day) => new Date(d.date+"T00:00:00Z").toLocaleDateString(undefined,{day:"numeric",month:"short",timeZone:"UTC"}) +
    ` · ${d.met} met · ${d.review} to review · ${d.pending} pending`;
  return <div className="report-trend">
    <div className="report-score">
      <div className="report-dial">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="43"/>
          {!!due && !!met && <circle cx="50" cy="50" r="43" pathLength="100" strokeDasharray={`${100*met/due} 100`}/>}
        </svg>
        <strong>{due ? Math.round(100*met/due)+"%" : "—"}</strong>
      </div>
      <div><b>Required dates met</b><span>{due ? `${met} of ${due} due` : "No scored dates"}</span></div>
    </div>
    <div className="report-plot">
      <header><b><ChartNoAxesCombined size={17}/>Daily attendance</b>
        <span className="report-legend"><i/>Met<i/>Review<i/>Pending</span>
      </header>
      {peak ? <>
        <div className="report-bars" role="group" aria-label="Filter members by assigned date">
          {days.map((day,index) => <button key={day.date} type="button" aria-label={describe(day)}
            disabled={!count(day)} aria-pressed={selected === day.date}
            onMouseEnter={()=>setFocus(day.date)} onMouseLeave={()=>setFocus("")}
            onFocus={()=>setFocus(day.date)} onBlur={()=>setFocus("")}
            onClick={()=>onSelect(day.date === selected ? "" : day.date)}>
            <span>{([day.met,day.review,day.pending]).map((value,i)=><i key={i} style={{height:value/peak*100+"%"}}/>)}</span>
            <small>{index+1}</small>
          </button>)}
        </div>
        <footer><span aria-live="polite">{active ? describe(active) : "Select a day to see assigned members below."}</span>
          {selected && <button type="button" onClick={()=>onSelect("")}><X size={13}/>Clear day</button>}
        </footer>
      </> : <p>No assigned dates with available data this month.</p>}
    </div>
  </div>;
}
