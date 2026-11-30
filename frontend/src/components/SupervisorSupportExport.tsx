import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { FileText } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { apiFetch } from '../lib/api';
import {
  monthlyStipend, normalizePaymentDetails, normalizeSupervisorName, prepareSupportDownload,
  readSupportDocument, validPaymentDetails, type PaymentDetails,
} from '../lib/supervisorSupportDocument';
import UserAvatar from './UserAvatar';
import './SupervisorSupportExport.css';

type Supervisor = { supervisor_user_id: number; full_name: string; nickname: string };
type SavedDetails = Record<number, PaymentDetails>;
const blankDetails = { cpr: '', iban: '' };

export default function SupervisorSupportExport({ month, people, avatars, disabled }: { month: string; people: Supervisor[]; avatars: Record<string, string>; disabled: boolean }) {
  const { email, login, jwt } = useAuth();
  const storageKey = `taskflow:supervisor-support:${(email || login).trim().toLowerCase()}`;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const lookupSession = useRef<AbortController | null>(null);
  const pendingLookups = useRef(new Set<number>());
  const [cprStatus, setCPRStatus] = useState<Record<number, string>>({});
  const [selected, setSelected] = useState<number[]>([]);
  const [details, setDetails] = useState<SavedDetails>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const selectedPeople = people.filter(person => selected.includes(person.supervisor_user_id));
  const monthLabel = new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-GB', {
    month: 'long', year: 'numeric', timeZone: 'Asia/Bahrain',
  });

  function open() {
    lookupSession.current?.abort();
    lookupSession.current = new AbortController();
    pendingLookups.current.clear();
    setCPRStatus({});
    setSelected([]);
    setError('');
    setNotice('');
    try {
      setDetails(JSON.parse(localStorage.getItem(storageKey) || '{}') ?? {});
    } catch {
      setDetails({});
    }
    dialogRef.current?.showModal();
  }

  async function fillCPR(id: number) {
    const signal = lookupSession.current?.signal;
    if (!signal || signal.aborted || details[id]?.cpr || pendingLookups.current.has(id)) return;
    pendingLookups.current.add(id);
    setCPRStatus(current => ({ ...current, [id]: 'Looking up CPR in Reboot…' }));
    let status = '';
    try {
      const result: { cpr: string } = await apiFetch(`/admin/reports/supervisor-support/cpr?user_id=${id}`, {
        headers: { Authorization: `Bearer ${jwt}` },
        signal,
      });
      if (signal.aborted) return;
      if (result.cpr) {
        setDetails(current => current[id]?.cpr ? current : {
          ...current, [id]: { cpr: result.cpr, iban: current[id]?.iban ?? '' },
        });
      } else {
        status = 'The lookup did not return a valid CPR. Enter it here or import it from a previous Word report.';
      }
    } catch {
      status = 'Could not look up CPR in Reboot. Enter it here or reselect the supervisor to retry.';
    } finally {
      if (!signal.aborted) {
        pendingLookups.current.delete(id);
        setCPRStatus(current => ({ ...current, [id]: status }));
      }
    }
  }

  async function importDetails(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (file.size > 5_000_000) throw new Error('Choose a Word document smaller than 5 MB.');
      const imported = await readSupportDocument(file);
      const matches = people.flatMap(person => {
        const name = normalizeSupervisorName(person.full_name);
        if (people.filter(other => normalizeSupervisorName(other.full_name) === name).length !== 1) return [];
        const payment = imported.get(name);
        return payment ? [{ id: person.supervisor_user_id, payment }] : [];
      });
      setDetails(current => {
        const next = { ...current };
        for (const { id, payment } of matches) {
          next[id] = { cpr: current[id]?.cpr || payment.cpr, iban: current[id]?.iban || payment.iban };
        }
        return next;
      });
      setSelected(current => [...new Set([...current, ...matches.map(match => match.id)])]);
      setNotice(matches.length
        ? `Matched ${matches.length} supervisor${matches.length === 1 ? '' : 's'}. Review the selected details before downloading.`
        : 'No unique full names with valid payment details matched. Enter the details beside each selected supervisor.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The document could not be read.');
    } finally {
      setBusy(false);
    }
  }

  async function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const recipients = selectedPeople.map(person => ({
      id: person.supervisor_user_id, name: person.full_name,
      ...normalizePaymentDetails(details[person.supervisor_user_id] ?? blankDetails),
    }));
    if (!recipients.length) return;
    const incomplete = recipients.find(person => !validPaymentDetails(person));
    if (incomplete) {
      setError(`Enter a 9-digit CPR and a 22-character Bahrain IBAN for ${incomplete.name}.`);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const blob = await prepareSupportDownload(month, recipients);
      const saved: SavedDetails = JSON.parse(localStorage.getItem(storageKey) || '{}') ?? {};
      for (const { id, cpr, iban } of recipients) saved[id] = { cpr, iban };
      localStorage.setItem(storageKey, JSON.stringify(saved));
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Supervisor Support Program - ${monthLabel}.docx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      dialogRef.current?.close();
    } catch {
      setError('The document could not be prepared or the payment details could not be saved. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" disabled={disabled || !people.length} onClick={open}><FileText size={15}/> HR stipend report</button>
    <dialog className="support-export-dialog" ref={dialogRef} aria-labelledby="support-export-title" onClose={() => lookupSession.current?.abort()} onCancel={event => { if (busy) event.preventDefault(); }}>
      <form onSubmit={download}>
        <header>
          <h2 id="support-export-title">Supervisor Support Program</h2>
          <p>{monthLabel} · BHD {monthlyStipend.toFixed(3)} per supervisor</p>
        </header>
        <p>Choose supervisors to look up their CPR in Reboot. Enter each IBAN once, then edit it whenever needed. Done saves the details in this browser and downloads the report.</p>
        <label className="support-export-import">Import details from a previous Word report
          <input type="file" accept=".docx" disabled={busy} onChange={importDetails}/>
        </label>
        {notice && <p role="status">{notice}</p>}
        <div className="support-export-list">
          {people.map(({ supervisor_user_id: id, full_name: name, nickname }) => {
            const checked = selected.includes(id);
            const payment = details[id] ?? blankDetails;
            return <section key={id}>
              <label><input type="checkbox" disabled={busy} checked={checked} onChange={event => {
                const include = event.currentTarget.checked;
                setSelected(current => include ? [...current, id] : current.filter(value => value !== id));
                if (include) void fillCPR(id);
              }}/>
                <span aria-hidden="true"><UserAvatar src={avatars[nickname?.toLowerCase()]} alt="" fallback={name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()} sizeClass="h-9 w-9"/></span>
                <span>{name}</span>
              </label>
              {checked && <div className="support-export-fields">
                <label>CPR number<input aria-label={`CPR number for ${name}`} inputMode="numeric" autoComplete="off" disabled={busy} value={payment.cpr}
                  onChange={event => {
                    const cpr = event.currentTarget.value;
                    setDetails(current => ({ ...current, [id]: { ...(current[id] ?? blankDetails), cpr } }));
                  }}/>{cprStatus[id] && !payment.cpr && <small role="status">{cprStatus[id]}</small>}</label>
                <label>IBAN<input aria-label={`IBAN for ${name}`} autoComplete="off" spellCheck={false} disabled={busy} value={payment.iban}
                  onChange={event => {
                    const iban = event.currentTarget.value;
                    setDetails(current => ({ ...current, [id]: { ...(current[id] ?? blankDetails), iban } }));
                  }}/></label>
              </div>}
            </section>;
          })}
        </div>
        {error && <p role="alert">{error}</p>}
        <footer>
          <span>{selectedPeople.length} selected · BHD {(selectedPeople.length * monthlyStipend).toFixed(3)}</span>
          <button type="button" disabled={busy} onClick={() => dialogRef.current?.close()}>Cancel</button>
          <button type="submit" disabled={busy || !selectedPeople.length}>{busy ? 'Working…' : 'Done and download'}</button>
        </footer>
      </form>
    </dialog>
  </>;
}
