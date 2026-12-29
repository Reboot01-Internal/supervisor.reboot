import './AdminPrivateNotes.css';
import { useEffect, useState } from 'react';
import { ArrowUpRight, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, NotebookPen } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../lib/api';
import { useAuth } from '../lib/auth';
import { setPrivateComplaintResolved } from "../lib/privateNotes";
import PrivateNoteBadge, { privateNoteCategories, type PrivateNote, type PrivateNoteCategory } from './PrivateNoteBadge';

const bahrainTimeZone = 'Asia/Bahrain';
const monthFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: bahrainTimeZone, year: 'numeric', month: '2-digit' });

function bahrainMonth() {
  const date = monthFormatter.formatToParts(new Date());
  return `${date.find(part => part.type === 'year')?.value}-${date.find(part => part.type === 'month')?.value}`;
}

function adjacentMonth(month: string, offset: number) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

export default function AdminPrivateNotes() {
  const { jwt } = useAuth();
  const [month, setMonth] = useState(bahrainMonth);
  const currentMonth = bahrainMonth();
  const [category, setCategory] = useState<PrivateNoteCategory>('complaint');
  const [resolution, setResolution] = useState('open');
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState<number | null>(null);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<{ key: string; notes: PrivateNote[]; has_more: boolean; error?: string } | null>(null);
  const params = new URLSearchParams({ month, category, resolution: category === "complaint" ? resolution : "", offset: String(offset) }).toString();
  const key = `${params}:${revision}`;
  const current = result?.key === key ? result : null;

  useEffect(() => {
    const controller = new AbortController();
    apiFetch(`/admin/dashboard/private-notes?${params}`, { headers: { Authorization: `Bearer ${jwt}` }, signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult({ ...data, key }); })
      .catch(error => {
        if (!controller.signal.aborted) setResult({ key, notes: [], has_more: false, error: error.message });
      });
    return () => controller.abort();
  }, [jwt, key, params]);

  function chooseMonth(value: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value) || value > currentMonth || value === month) return;
    setMonth(value);
    setOffset(0);
    setNotice('');
    setActionError('');
  }

  async function changeResolution(note: PrivateNote) {
    setPending(note.id);
    setActionError('');
    setNotice('');
    try {
      await setPrivateComplaintResolved(jwt, note.id, true);
      setOffset(0);
      setRevision(value => value + 1);
      setNotice('Complaint marked resolved.');
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not update complaint.');
    } finally {
      setPending(null);
    }
  }

  return <section className="desk-people admin-private-notes" aria-labelledby="admin-private-notes-heading">
    <header className="complaint-queue-heading">
      <div className="private-note-heading">
      <span className="complaint-queue-icon"><NotebookPen size={19} aria-hidden="true"/></span>
      <h2 id="admin-private-notes-heading">Private supervisee notes</h2>
      </div>
      <div className="private-note-month">
        <button type="button" aria-label="Previous notes month" disabled={pending !== null || month <= '0001-01'} onClick={() => chooseMonth(adjacentMonth(month, -1))}><ChevronLeft size={17}/></button>
        <label><CalendarDays size={15} aria-hidden="true"/><input type="month" aria-label="Notes month" min="0001-01" max={currentMonth} value={month} disabled={pending !== null} onChange={event => chooseMonth(event.target.value)}/></label>
        <button type="button" aria-label="Next notes month" disabled={pending !== null || month >= currentMonth} onClick={() => chooseMonth(adjacentMonth(month, 1))}><ChevronRight size={17}/></button>
      </div>
    </header>
    <div className="desk-tools private-note-toolbar">
      <div className="desk-filters private-note-tabs" role="group" aria-label="Note category">
        {(Object.keys(privateNoteCategories) as PrivateNoteCategory[]).map(value => {
          const { icon: Icon, label } = privateNoteCategories[value];
          return <button key={value} type="button" aria-pressed={value === category} disabled={pending !== null}
            onClick={() => {
              if (value === category) return;
              setCategory(value);
              setOffset(0);
              setActionError('');
              setNotice('');
            }}><Icon size={15} aria-hidden="true"/>{label}</button>;
        })}
      </div>
      {category === 'complaint' && <label className="private-note-resolution">
        <select aria-label="Complaint status" value={resolution} disabled={pending !== null} onChange={event => {
          setResolution(event.target.value);
          setOffset(0);
          setActionError('');
          setNotice('');
        }}>
          <option value="open">Open only</option>
          <option value="resolved">Resolved only</option>
          <option value="">All complaints</option>
        </select>
        <ChevronDown size={13} aria-hidden="true"/>
      </label>}
    </div>
    <div className="desk-roster private-note-content">
    {notice && <p role="status">{notice}</p>}
    {actionError && <p role="alert">{actionError}</p>}
    {!current ? <p className="desk-empty" role="status">Loading notes…</p> : current.error
      ? <p role="alert">{current.error} <button type="button" onClick={() => setRevision(value => value + 1)}>Retry</button></p>
      : current.notes.length ? <ul className="private-note-list">
        {current.notes.map(note => <li key={note.id}>
          <div className="private-note-copy">
            <header>
              <Link to={`/admin/users/${note.student_id}/profile`}>{note.student_name}<ArrowUpRight size={14} aria-hidden="true"/></Link>
              <PrivateNoteBadge category={note.category} resolved={Boolean(note.resolved_at)}/>
            </header>
            <small>{note.author_name} · {new Date(note.created_at.replace(' ', 'T') + (note.created_at.includes('T') ? '' : 'Z')).toLocaleDateString('en-GB', { timeZone: bahrainTimeZone, dateStyle: 'medium' })}</small>
            <p>{note.body}</p>
          </div>
          {note.category === 'complaint' && !note.resolved_at && <button className="private-note-action private-note-resolve" type="button" disabled={pending !== null} onClick={() => void changeResolution(note)}>
            <Check size={15} aria-hidden="true"/>
            {pending === note.id ? 'Saving…' : 'Mark resolved'}
          </button>}
        </li>)}
      </ul> : <p className="complaint-queue-empty">{category === 'complaint' ? <><CircleCheck size={18} aria-hidden="true"/> {resolution === 'open' ? 'No open complaints this month' : resolution === 'resolved' ? 'No resolved complaints this month' : 'No complaints this month'}</> : 'No notes in this category for this month.'}</p>}
    </div>
    {current && (offset > 0 || current.has_more) && <div className="desk-foot private-note-pages">
      <button type="button" disabled={!offset || pending !== null} onClick={() => setOffset(value => value - 30)}>Previous</button>
      <button type="button" disabled={!current.has_more || pending !== null} onClick={() => setOffset(value => value + 30)}>Next</button>
    </div>}
  </section>;
}
