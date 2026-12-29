import { Flag, MapPin, Route } from 'lucide-react';
import type { ProjectMembership } from './ProfileProjects';
import { programStart, type JourneyBoard } from '../lib/programJourney';
import LatestProject from './LatestProject';
import './ProgramJourney.css';

export default function ProgramJourney({boards, projects, loading}: {boards: JourneyBoard[]; projects?: ProjectMembership[]; loading: boolean}) {
  const start = programStart(boards, projects);
  return <section className="program-journey" aria-labelledby="program-journey-title">
    <h2 className="profile-panel-title" id="program-journey-title"><Route size={18}/>Supervision journey</h2>
    <div className="program-journey-track">
      <div className="program-journey-stop"><span className="program-journey-marker"><Flag size={17}/></span><span className="program-journey-label">FIRST ASSIGNMENT</span><h3>{start?.project || (start ? 'First board' : 'Starting point unavailable')}</h3>{start ? <><span className="program-journey-date">{new Date(start.board.added_at!).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Bahrain'})}</span><p>With {start.board.supervisor.full_name}</p><span className="program-journey-board" title={start.board.name}>{start.board.name}</span></> : <p>No dated board assignment is available yet.</p>}</div>
      <div className="program-journey-connector" aria-hidden="true"><svg viewBox="0 0 110 46" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 33 C30 38 66 1 43 5 S53 57 104 14" strokeDasharray="5 6"/>
        <path d="M90 12 L106 12 103 27"/>
      </svg></div>
      <div className="program-journey-stop program-journey-now"><span className="program-journey-marker"><MapPin size={17}/></span><span className="program-journey-label">LATEST PROJECT</span><LatestProject projects={projects ?? (loading ? undefined : null)}/></div>
    </div>

  </section>;
}
