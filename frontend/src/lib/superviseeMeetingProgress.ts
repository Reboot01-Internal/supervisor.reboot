type Meeting = { id: number; supervisor_id: number; status: string; starts_at: string };
type Participant = { meeting_id: number; user_id: number; attendance: string };
type Supervisee = { id: number; name: string; in_piscine?:boolean; meeting_target?:number; original_meeting_target?:number; away_days?:number; available_days?:number; eligible_from?:string };
const timestamp = (value: string) => Date.parse(value.includes('T') ? value : value.replace(' ', 'T') + 'Z');

export function superviseeMeetingProgress(supervisorId: number, supervisees: Supervisee[], meetings: Meeting[], participants: Participant[], start: number, end: number, completedIds: ReadonlySet<number> = new Set<number>()) {
 const qualifying = new Map(meetings.filter(m => {
  const date = timestamp(m.starts_at);
  return m.supervisor_id === supervisorId && m.status === 'completed' && date >= start && date < end;
 }).map(m => [m.id, timestamp(m.starts_at)]));
 return supervisees.filter(person=>!completedIds.has(person.id) && !person.in_piscine && (person.meeting_target ?? 4)>0).map(person => {
  const target = person.meeting_target ?? 4;
  const eligibleFrom = person.eligible_from ? Math.max(start, timestamp(person.eligible_from)) : start;
  const attended = new Set(participants.filter(p => p.user_id === person.id && p.attendance === 'attended' && (qualifying.get(p.meeting_id) ?? -Infinity) >= eligibleFrom).map(p => p.meeting_id)).size;
  return { ...person, target, attended, remaining: Math.max(0, target - attended), met: attended >= target };
 });
}

// A completion waives the target, not the historical evidence. Keep this list
// independent of scoring and retain the original attendance and meeting status.
export function superviseeMeetingHistory<T extends Meeting>(supervisorId: number, studentId: number, meetings: T[], participants: Participant[], start: number, end: number) {
 const attendee = new Map(participants.filter(p => p.user_id === studentId).map(p => [p.meeting_id, p.attendance]));
 return meetings.filter(m => {
  const time = timestamp(m.starts_at);
  return m.supervisor_id === supervisorId && time >= start && time < end && attendee.has(m.id);
 }).sort((a, b) => timestamp(a.starts_at) - timestamp(b.starts_at)).map(meeting => ({
  ...meeting, attendance: attendee.get(meeting.id)!,
 }));
}
