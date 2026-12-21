import { useEffect, useMemo, useState, Fragment } from 'react';
import { Crown, Banknote, ArrowRight, ArrowUpRight, CalendarDays, Download, Printer, ChevronDown, ChevronLeft, ChevronRight, Search, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { superviseeMeetingProgress } from '../lib/superviseeMeetingProgress';
import UserAvatar from './UserAvatar';
import SupervisorSupportExport from './SupervisorSupportExport';
import { buildMonthlyReport, downloadMonthlyReport, type ReportMeeting } from '../lib/monthlyReportExport';
import './SupervisorMonthlyMatrix.css';

type Person = { supervisor_user_id: number; full_name: string; nickname: string };
type Board = { id: number; name: string; supervisor_user_id: number; created_at: string; inactive_at?: string; status?: string };
type Meeting = ReportMeeting;
type Achievement = { supervisor_id: number; student_id: number; name: string; recorded_at: string; source: 'manual' | 'verified'; passed_at?: string };
type Evidence = { achievements?: Achievement[]; eligibility_warning?: string; tasks: { board_id: number; supervisor_id: number; added: number; done: number }[]; participants: { user_id: number; meeting_id: number; name: string; attendance: string }[]; journeys: { supervisor_id: number; id: number; name: string; start: string; end: string; in_piscine?:boolean; meeting_target?:number; eligible_from?:string; piscine_resumed_at?:string; marked_by?:string; marked_at?:string }[] };
const date = (value: string) => Date.parse(value.includes('T') ? value : value.replace(' ', 'T') + 'Z');
function RustCrown({ count, talent = false }: { count?: number; talent?: boolean }) {
 const label = talent ? 'Rust completion achievement' : `${count} Rust completion${count === 1 ? '' : 's'} achieved`;
 return <span className="mm-rust-crown" title={label} aria-label={label}><Crown size={16} aria-hidden="true"/>{!talent && count}</span>;
}
const currentMonth = () => new Date(Date.now() + 10800000).toISOString().slice(0, 7);
const excludedSupervisorNames = new Set([
 'ahmed abdeen',
 'noora qasim',
 'reem alhalwachi',
 'yaman almasri',
 'ahmed al jamal',
]);
function shiftMonth(month: string, offset: number) { const d = new Date(`${month}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + offset); return d.toISOString().slice(0, 7); }

export default function SupervisorMonthlyMatrix({ people, boards, avatars, loading, sourceError, revision, personal = false, compact = false }: { people: Person[]; boards: Board[]; avatars: Record<string, string>; loading: boolean; sourceError: string; revision: number; personal?: boolean; compact?: boolean }) {
 const { jwt } = useAuth();
 const [paymentFilter, setPaymentFilter] = useState('all');
 const [payments, setPayments] = useState<{ key: string; ids: number[] | null } | null>(null);
 const [month, setMonth] = useState(currentMonth), [query, setQuery] = useState(''), [filter, setFilter] = useState('all'), [expanded, setExpanded] = useState<number | null>(personal ? people[0]?.supervisor_user_id ?? null : null);
 const [data, setData] = useState<Evidence | null>(null), [meetings, setMeetings] = useState<Meeting[]>([]), [loadedKey, setLoadedKey] = useState(''), [loadError, setLoadError] = useState('');
 const [exportError, setExportError] = useState('');
 const requestKey = `${month}:${revision}`, busy = loadedKey !== requestKey, error = busy ? '' : loadError;
 const paymentResult = payments?.key === requestKey ? payments : null;
 const paid = paymentResult?.ids ?? null;
 const paymentStatus = paymentResult ? (paid ? '' : 'Payment statuses could not load. Use Refresh to retry.') : 'Loading payment statuses…';
 useEffect(() => {
  if (personal) return;
  const controller = new AbortController();
  const { signal } = controller;
  apiFetch(`/admin/reports/supervisor-support/payments?month=${month}`, {
   headers: { Authorization: `Bearer ${jwt}` }, signal,
  }).then((ids: number[]) => {
   if (!signal.aborted) setPayments({ key: requestKey, ids });
  }).catch(() => {
   if (!signal.aborted) setPayments({ key: requestKey, ids: null });
  });
  return () => controller.abort();
 }, [jwt, month, personal, requestKey]);

 useEffect(() => { let alive = true;
  Promise.all([apiFetch(`/admin/reports/monthly?month=${month}`), apiFetch('/admin/meetings')]).then(([report, all]) => { if (alive) { setData(report); setMeetings(all); setLoadError(''); } }).catch(() => { if (alive) setLoadError('Monthly evidence could not load. Use Refresh to try again.'); }).finally(() => { if (alive) setLoadedKey(requestKey); });
  return () => { alive = false; };
 }, [month, revision, requestKey]);

 const start = Date.parse(`${month}-01T00:00:00+03:00`), end = Date.parse(`${shiftMonth(month, 1)}-01T00:00:00+03:00`);
 const inMonth = (value: string) => date(value) >= start && date(value) < end;
 const isCurrent = month === currentMonth();
 const rows = useMemo(() => people.map(person => {
  const owned = boards.filter(b => b.supervisor_user_id === person.supervisor_user_id && date(b.created_at) < end && (!b.inactive_at || date(b.inactive_at) >= start));
  const projects = owned.map(b => {
   const tasks = data?.tasks.find(t => t.board_id === b.id);
   const closedThisMonth = !!b.inactive_at && date(b.inactive_at) < end;
   const activity = !tasks ? 'Unavailable' : tasks.added > 0 || tasks.done > 0 ? 'Met' : closedThisMonth ? 'Excluded' : 'No activity recorded';
   return { ...b, tasks, activity, meetings: meetings.filter(m => m.board_id === b.id && date(m.starts_at) >= start && date(m.starts_at) < end) };
  });
  const opened = owned.filter(b => date(b.created_at) >= start).length;
  const closed = owned.filter(b => b.inactive_at && date(b.inactive_at) >= start && date(b.inactive_at) < end).length;
  const tasks = projects.reduce((sum, b) => ({ added: sum.added + (b.tasks?.added || 0), done: sum.done + (b.tasks?.done || 0) }), { added: 0, done: 0 });
  const activeBoards = projects.filter(b => b.activity === 'Met').length;
  const excludedBoards = projects.filter(b => b.activity === 'Excluded');
  const scoredBoards = projects.length - excludedBoards.length;
  const journeys = data?.journeys.filter(t => t.supervisor_id === person.supervisor_user_id) || [];
  const achievements = data?.achievements?.filter(a => a.supervisor_id === person.supervisor_user_id) || [];
  const excluded=journeys.filter(t=>t.in_piscine);
  const moved = journeys.filter(t => !t.in_piscine && t.start && t.end && t.start !== t.end).length;
  const supervisees = superviseeMeetingProgress(person.supervisor_user_id, journeys, meetings, data?.participants || [], start, end);
  const meetingTargetMet = supervisees.filter(t => t.met).length;
  const belowTarget = supervisees.filter(t => !t.met);
  const meets = journeys.length > 0 && belowTarget.length === 0;
  const status = !owned.length && !journeys.length ? 'No projects' : !journeys.length ? 'Needs verification' : (!meets || projects.some(b => b.activity === 'No activity recorded')) ? (isCurrent ? 'In progress' : 'Needs attention') : activeBoards < scoredBoards ? 'Needs verification' : 'On track';
  const noActivity = projects.filter(b => b.activity === 'No activity recorded');
  const missingEvidence = projects.filter(b => b.activity === 'Unavailable');
  const boardLabel = (count: number) => `${count} board${count === 1 ? '' : 's'}`;
  const outstanding = isCurrent ? 'pending' : 'missed';
  const boardNames = (items: typeof projects) => items.map(b => b.name).join(', ');
  const checks = [
   {
    label: !supervisees.length ? 'No eligible supervisees' : meets
     ? `${meetingTargetMet} of ${supervisees.length} supervisees met target`
     : `${belowTarget.length} supervisee${belowTarget.length === 1 ? '' : 's'} ${isCurrent ? (belowTarget.length === 1 ? 'still needs meetings' : 'still need meetings') : 'missed target'}`,
    tone: !supervisees.length ? 'neutral' : meets ? 'met' : outstanding,
    details: belowTarget.map(t => `${t.name} ${isCurrent ? (t.remaining === 1 ? 'needs 1 more meeting' : `needs ${t.remaining} more meetings`) : `missed by ${t.remaining} meeting${t.remaining === 1 ? '' : 's'}`} (${t.attended}/${t.target} attended)`),
   },
   {
    label: noActivity.length ? `No task activity recorded on ${boardLabel(noActivity.length)}`
     : missingEvidence.length ? `Task evidence unavailable for ${boardLabel(missingEvidence.length)}`
     : scoredBoards ? `${boardLabel(activeBoards)} met the activity rule` : 'No boards to score',
    tone: noActivity.length ? outstanding : !scoredBoards || missingEvidence.length ? 'neutral' : 'met',
    details: [
     ...(noActivity.length ? [boardNames(noActivity)] : []),
     ...(missingEvidence.length ? [`Task evidence unavailable for ${boardNames(missingEvidence)}`] : []),
    ],
   },
   ...(excludedBoards.length ? [{
    label: `${boardLabel(excludedBoards.length)} excluded from activity scoring`,
    tone: 'neutral',
    details: [boardNames(excludedBoards)],
   }] : []),
  ];
  return { ...person, status, checks, projects, excluded, achievements, supervisees, meetingTargetMet, meets, opened, closed, working: owned.length - closed, tasks, activeBoards, scoredBoards, journeys, moved };
 }), [people, boards, meetings, data, start, end, isCurrent]);
 const isExportEligible = (person: Person) => !excludedSupervisorNames.has(person.full_name.trim().replace(/\s+/g, ' ').toLowerCase());
 const visible = rows.filter(r => `${r.full_name} ${r.nickname}`.toLowerCase().includes(query.toLowerCase()) && (filter === 'all' || (filter === 'met' ? r.status === 'On track' : r.status !== 'On track')) &&
  (personal || paymentFilter === 'all' || (paid && isExportEligible(r) && paid.includes(r.supervisor_user_id) === (paymentFilter === 'paid')))
 );
 const exportRows = personal ? visible : visible.filter(isExportEligible);
 const unavailable = busy || loading || !!error || !!sourceError;
 const totalMeetings = meetings.filter(m => inMonth(m.starts_at) && m.status === 'completed').length;
 if (compact) {
  const row = rows[0];
  return <section className="monthly-matrix mm-dashboard-card" aria-label="Your monthly performance">
   <header className="mm-dash-heading"><div><span className="mm-eyebrow"><ShieldCheck size={14}/> YOUR MONTHLY STATUS</span><div className="mm-dash-title"><h2>{new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h2>{!unavailable && row && <span className="mm-badge" data-status={row.status}><span className="mm-status-dot"/>{row.status}</span>}{!unavailable && !!row?.achievements.length && <RustCrown count={row.achievements.length}/>}</div></div><Link className="mm-report-link" to="/admin/reports">View my report <ArrowUpRight size={16}/></Link></header>
   {unavailable && <p className="mm-dash-loading" role={error || sourceError ? 'alert' : 'status'}>{error || sourceError || 'Loading your monthly status…'}</p>}
  </section>;
 }
 return <section className="monthly-matrix" aria-label="Monthly supervisor performance">
  <header className="mm-header"><div><span className="mm-eyebrow"><ShieldCheck size={14}/> MONTHLY ACCOUNTABILITY</span><h2>{personal ? 'Your monthly report' : 'Supervisor performance'}</h2><p>{personal ? 'Your check-ins, board activity, and the next steps for each project.' : 'A clear view of the check-ins, work, and people behind every project.'}</p></div><div className="mm-month"><button aria-label="Previous report month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft size={17}/></button><label><CalendarDays size={16}/><input type="month" aria-label="Report month" value={month} max={currentMonth()} onChange={e => { if (/^\d{4}-\d{2}$/.test(e.target.value) && e.target.value <= currentMonth()) setMonth(e.target.value); }}/></label><button aria-label="Next report month" disabled={isCurrent} onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight size={17}/></button></div></header>
  <div className="mm-export-toolbar"><span>Full report for the selected month · {personal ? 'Your performance' : 'Matches search and status filter · Export exclusions apply'} · Includes all details</span><div><button disabled={unavailable || !exportRows.length} onClick={() => { setExportError(''); downloadMonthlyReport(buildMonthlyReport(month, exportRows, meetings, data?.participants || [], data?.eligibility_warning), month); }}><Download size={15}/> Export report</button><button disabled={unavailable || !exportRows.length} onClick={() => { const report = window.open('', '_blank'); if (!report) { setExportError('Allow pop-ups to open the printable report, or export and open the downloaded report to save as PDF.'); return; } report.opener = null; report.document.write(buildMonthlyReport(month, exportRows, meetings, data?.participants || [], data?.eligibility_warning)); report.document.close(); setExportError(''); }}><Printer size={15}/> Print / PDF</button>{!personal && <SupervisorSupportExport month={month} people={people.filter(isExportEligible)} avatars={avatars} disabled={loading || !!sourceError}
    paid={paid} paymentStatus={paymentStatus} onApproved={ids => setPayments(current =>
     current?.key === requestKey ? { key: requestKey, ids: [...new Set([...(current.ids ?? []), ...ids])] } : current
    )}/>}</div><small>Export downloads an HTML report. Open it to read, print, or save as PDF.</small></div>
  {exportError && <p className="mm-empty" role="alert">{exportError}</p>}
  {data?.eligibility_warning && <p className="mm-empty" role="status">{data.eligibility_warning}</p>}
  <div className="mm-period"><span>{isCurrent ? 'MONTH IN PROGRESS' : 'MONTHLY REVIEW'}</span> Bahrain time · {isCurrent ? 'Results so far; targets apply to the full month.' : 'Based on retained records; later edits can affect results.'}</div>
  <div className="mm-stats">{[[personal ? 'Your project boards' : 'Supervisors', personal ? rows[0]?.projects.length || 0 : people.length, 'In this review'], ['Meeting target met', rows.filter(r => r.meets).length, '1–4 per eligible supervisee'], ['Completed meetings', totalMeetings, 'Across this month'], ['Rust completions', rows.reduce((n, r) => n + r.achievements.length, 0), 'Supervisor achievements'], ['Boards closed', rows.reduce((n, r) => n + r.closed, 0), 'Marked inactive this month']].map(([label, value, note]) => <div key={label}><span>{label}</span><strong>{unavailable ? '—' : value}</strong><small>{note}</small></div>)}</div>
  <details className="mm-rules"><summary><ShieldCheck size={16}/> Review rules <span>1–4 meetings / supervisee + activity / board</span><ChevronDown size={15}/></summary><div><p><strong>Meetings:</strong> each active assigned supervisee has a target of up to four completed meetings with their supervisor each month, across their boards. Only participants marked attended receive credit. A group meeting counts once for each supervisee who attended. Scheduled, cancelled, absent, and unmarked attendance do not count. Talents active during any part of the month retain their records and normal meeting targets, even if later deactivated. Talents inactive throughout the month and those marked In a piscine are excluded from attendance requirements and talent-movement counts. Rust completion crowns are awarded once, when a talent is manually deactivated as completed or a passed 0-shell result is detected, and credited to their assigned supervisor at that time. Piscine marks do not deactivate accounts. Board and task rules still apply to shared project boards. The later of the supervisor assignment date and piscine passing date starts eligibility, in Bahrain time. Supervisees who become eligible with fewer than seven days until the next month are omitted from this review. Targets for eligible supervisees are 4 for days 1–7, 3 for days 8–14, 2 for days 15–21, and 1 from day 22. Only meetings on or after eligibility count. Piscine endings retain their dated history. This review uses recorded account status history and current supervisor assignments. Earlier inactive dates before status tracking began are unavailable.</p><p><strong>Boards & tasks:</strong> board openings and closures are informational. One new card or one recorded completion during the month meets the activity rule. Boards closed during the month with zero recorded task activity are excluded from the score. Counts include activity by the board’s team. Closed means marked inactive, not necessarily successfully completed.</p><p><strong>Overall status:</strong> The badges show whether supervisees met their meeting targets and whether boards met the task activity rule. Unavailable task evidence is flagged for verification. Talent movement is shown as context, not a performance rule.</p></div></details>
  {!unavailable && rows.some(r => r.excluded.length > 0) && <details className="mm-piscine-toggle" key={month}>
   <summary>In a piscine <span>({rows.reduce((total, r) => total + r.excluded.length, 0)})</span></summary>
   <div className="mm-piscine-summary">
   <span className="mm-piscine-month">{new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</span>
   <p className="mm-piscine-description">These talents are excluded from meeting targets and talent movement for this month.</p>
   <div className="mm-piscine-groups">{rows.filter(r => r.excluded.length).map(r => <div className="mm-piscine-group" key={r.supervisor_user_id}>
    <div className="mm-piscine-supervisor"><UserAvatar src={avatars[r.nickname?.toLowerCase()]} alt={r.full_name} fallback={r.full_name.slice(0, 2)} sizeClass="h-8 w-8"/><div><span>Supervisor</span><h4>{r.full_name}</h4></div><span className="mm-piscine-count">{r.excluded.length} talent{r.excluded.length === 1 ? '' : 's'}</span></div>
    <ul>{r.excluded.map(t => <li key={t.id}><Link to={personal ? `/profile/${t.id}` : `/admin/users/${t.id}/profile`}>{t.name}<ArrowUpRight size={13} aria-hidden="true"/></Link><small>Marked by {t.marked_by || 'Staff'}</small></li>)}</ul>
   </div>)}</div>
   </div>
  </details>}
  {!personal && <div className="mm-toolbar"><div className="mm-tabs">{[['all', 'All supervisors'], ['review', 'To review'], ['met', 'On track']].map(([key, label]) => <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}</div><div className="mm-table-filters"><label className="mm-payment-filter"><Banknote size={16} aria-hidden="true"/><select aria-label="Filter by payment status" value={paymentFilter} onChange={event => setPaymentFilter(event.target.value)}><option value="all">All payments</option><option value="paid" disabled={!paid}>Paid</option><option value="unpaid" disabled={!paid}>Unpaid</option></select></label><label className="mm-search"><Search size={16}/><input aria-label="Search monthly supervisors" placeholder="Find a supervisor…" value={query} onChange={e => setQuery(e.target.value)}/></label></div></div>}
  {!personal && paymentStatus && <p className="mm-payment-status" role="status">{paymentStatus}</p>}
  {unavailable ? <div className="mm-empty" role={error || sourceError ? 'alert' : 'status'}>{error || sourceError || 'Loading monthly supervisor evidence…'}</div> : <div className="mm-scroll"><table><thead><tr><th>Supervisor</th><th>Overall status</th><th>Meetings</th><th>Boards</th><th>Tasks</th><th>Talent movement</th><th><span className="mm-sr">Details</span></th></tr></thead><tbody>{visible.map(r => <Fragment key={r.supervisor_user_id}><tr><td><div className="mm-person"><UserAvatar src={avatars[r.nickname?.toLowerCase()]} alt={r.full_name} fallback={r.full_name.slice(0, 2)} sizeClass="h-10 w-10"/><div><strong className="mm-crowned-name">{r.full_name}{r.achievements.length > 0 && <RustCrown count={r.achievements.length}/>}</strong><small>{r.projects.length} project{r.projects.length === 1 ? '' : 's'} this month</small>{!personal && paid && isExportEligible(r) && <span className="support-payment-badge mm-row-payment" data-paid={paid.includes(r.supervisor_user_id)}><Banknote size={14} aria-hidden="true"/>{paid.includes(r.supervisor_user_id) ? 'Paid' : 'Unpaid'}</span>}</div></div></td><td className="mm-status-cell"><span className="mm-badge" data-status={r.status}>{r.status}</span></td><td><strong>{r.meetingTargetMet} / {r.supervisees.length}</strong><small>eligible supervisees meet minimum</small><progress aria-label={`${r.full_name}: supervisees meeting their individual attendance targets`} value={r.meetingTargetMet} max={r.supervisees.length || 1}/></td><td><strong>{r.opened} opened · {r.closed} closed</strong><small>{r.working} {isCurrent ? 'still active' : 'active at month end'}*</small></td><td><strong>{r.tasks?.added ?? '—'} added</strong><small>{r.tasks?.done ?? '—'} recorded completions*</small><small>{r.scoredBoards ? `${r.activeBoards} / ${r.scoredBoards} boards meet activity rule` : 'No boards to score'}</small></td><td><strong>{r.moved} board changes</strong><small>Project progress unverified</small>{r.achievements.length > 0 && <small className="mm-rust-label">{r.achievements.length} Rust completion{r.achievements.length === 1 ? "" : "s"}</small>}</td><td><button className="mm-expand" aria-label={`Review ${r.full_name}`} aria-expanded={expanded === r.supervisor_user_id} onClick={() => setExpanded(expanded === r.supervisor_user_id ? null : r.supervisor_user_id)}><ChevronDown size={18}/></button></td></tr>{expanded === r.supervisor_user_id && <tr><td colSpan={7} className="mm-detail"><section className="mm-requirement-details"><h3>Monthly requirements</h3><ul className="mm-checks" aria-label={`Monthly requirements for ${r.full_name}`}>{r.checks.map(check => <li key={check.label}><span className="mm-check-badge" data-tone={check.tone}>{check.label}</span>{check.details.length > 0 && <ul className="mm-status-reasons">{check.details.map(detail => <li key={detail}>{detail}</li>)}</ul>}</li>)}</ul></section>{r.achievements.length > 0 && <section className="mm-rust-achievements" aria-label={`Rust achievements for ${r.full_name}`}><h3><Crown size={20}/> Rust completion achievements</h3><p>Recognizing talents who completed the main supervised program.</p><ul>{r.achievements.map(a => <li key={a.student_id}><RustCrown talent/><Link to={personal ? `/profile/${a.student_id}` : `/admin/users/${a.student_id}/profile`}>{a.name}<ArrowUpRight size={13}/></Link><span>{a.source === 'verified' ? '0-shell passed · verified' : 'Marked complete by admin'}</span><small>{new Date(date(a.recorded_at)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Bahrain' })}</small></li>)}</ul></section>}<section className="mm-supervisee-review" aria-label={`Meeting attendance for ${r.full_name}`}><h3>Supervisee meeting attendance <span>Target 1–4 per eligible person / month</span></h3><p>Only completed meetings with this supervisor, marked attended and held after the talent became eligible, count.</p>{!r.supervisees.length ? <p>{r.excluded.length?'All assigned talents are marked In a piscine. No meeting target applies this month.':'No eligible supervisees this month.'}</p> : <div className="mm-supervisee-grid">{r.supervisees.map(t => <article key={t.id}><Link to={personal ? `/profile/${t.id}` : `/admin/users/${t.id}/profile`}>{t.name}{r.achievements.some(a => a.student_id === t.id) && <RustCrown talent/>}<ArrowUpRight size={13}/></Link><span className="mm-badge" data-status={t.met ? 'On track' : isCurrent ? 'In progress' : 'Needs attention'}>{t.attended} / {t.target} attended</span>{t.eligible_from && <small>Eligible from {new Date(t.eligible_from).toLocaleDateString('en-GB', {day:'numeric',month:'short',timeZone:'Asia/Bahrain'})}</small>}<small>{t.met ? 'Monthly meeting target met' : `${t.remaining} more attended meeting${t.remaining === 1 ? '' : 's'} ${isCurrent ? 'needed' : 'were needed'} to meet the target`}</small></article>)}</div>}</section><div className="mm-detail-grid"><div><h3>Board activity & meetings</h3>{!r.projects.length && <p>No project boards recorded for this month.</p>}{r.projects.map(b => { const completed = b.meetings.filter(m => m.status === 'completed').length; return <article key={b.id} className="mm-project"><header><Link to={`/admin/boards/${b.id}`}>{b.name}<ArrowUpRight size={14}/></Link><span className="mm-badge" >{completed} completed meetings</span></header><ul className="mm-board-requirements" aria-label={`Requirements for ${b.name}`}>

 <li data-result={b.activity === 'Met' ? 'met' : b.activity === 'No activity recorded' ? 'missing' : 'verify'}>
  <strong>{b.activity === 'Excluded' ? 'Closed without recorded activity · excluded' : b.activity === 'Met' ? 'Activity rule met' : b.activity === 'Unavailable' ? 'Task evidence unavailable' : b.activity}</strong>
  <span>{b.tasks?.added ?? '—'} cards added · {b.tasks?.done ?? '—'} recorded completions</span>
 </li>
 </ul>{!b.meetings.length ? <p>No meetings recorded this month.</p> : b.meetings.sort((a, b) => date(a.starts_at) - date(b.starts_at)).map(m => <div className="mm-meeting" key={m.id}><div><strong>{m.title}</strong><small>{new Date(date(m.starts_at)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Bahrain' })} · {m.status}</small><small>With: {data?.participants.filter(p => p.meeting_id === m.id).map(p => `${p.name} (${p.attendance === 'attended' ? 'attended' : p.attendance === 'absent' ? 'absent' : 'not marked attended'})`).join(', ') || 'Participants not recorded'}</small></div></div>)}</article>; })}</div><div><h3>Talent journey <span>{isCurrent ? 'Start → now' : 'Start → end'}</span></h3><p>Latest dated board assignment at each boundary. A board change is evidence of reassignment, not verified academic progress.</p>{!r.journeys.length && <p>No eligible talent journeys this month.</p>}{r.journeys.filter(t=>!t.in_piscine).map(t => <div className="mm-journey" key={t.id}><Link to={personal ? `/profile/${t.id}` : `/admin/users/${t.id}/profile`}>{t.name}{r.achievements.some(a => a.student_id === t.id) && <RustCrown talent/>}<ArrowUpRight size={13}/></Link><div><span>{t.start || 'Not recorded'}</span><ArrowRight size={15}/><span>{t.end || 'Not recorded'}</span></div><small>{t.start && t.end && t.start !== t.end ? 'Board changed · verify project progress' : 'No recorded board change'}</small></div>)}</div></div></td></tr>}</Fragment>)}</tbody></table>{!visible.length && <p className="mm-empty">No supervisors match this view.</p>}</div>}
  <footer>* Completion-event tracking starts with this update; older completions cannot be reconstructed. Board history uses retained creation and latest closure dates; reopened or deleted boards can change past results. Talent comparisons use current assignments and retained board memberships. Verified project-stage snapshots are not yet available.</footer>
 </section>;
}
