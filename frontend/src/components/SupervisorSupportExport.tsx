import { useRef, useState, type ChangeEvent } from 'react';
import { Banknote, Download, FileText, Save } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { apiFetch } from '../lib/api';
import {
  monthlyStipend, normalizePaymentDetails, normalizeSupervisorName, prepareSupportDownload,
  readSupportDocument, validPaymentDetails, type PaymentDetails,
} from '../lib/supervisorSupportDocument';
import UserAvatar from './UserAvatar';
import './SupervisorSupportExport.css';

type Supervisor = { supervisor_user_id: number; full_name: string; nickname: string };
type PaymentFilter = 'all' | 'paid' | 'unpaid';
type ReportAction = 'download' | 'approve' | 'both';
type StoredIBAN = { id: number; iban: string; revision: number };
const ibanPath = '/admin/reports/supervisor-support/ibans';
type SavedDetails = Record<number, PaymentDetails>;
const blankDetails = { cpr: '', iban: '' };

export default function SupervisorSupportExport({
  month, people, avatars, disabled, paid, paymentStatus, onApproved,
}: {
  month: string; people: Supervisor[]; avatars: Record<string, string>; disabled: boolean;
  paid: number[] | null; paymentStatus: string; onApproved: (ids: number[]) => void;
}) {
  const { email, login, jwt } = useAuth();
  const storageKey = `taskflow:supervisor-support:${(email || login).trim().toLowerCase()}`;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const lookupSession = useRef<AbortController | null>(null);
  const pendingLookups = useRef(new Set<number>());
  const [cprStatus, setCPRStatus] = useState<Record<number, string>>({});
  const [selected, setSelected] = useState<number[]>([]);
  const [details, setDetails] = useState<SavedDetails>({});
  const [savedDetails, setSavedDetails] = useState<SavedDetails>({});
  const revisions = useRef<Record<number, number>>({});
  const [legacy, setLegacy] = useState<number[]>([]);
  const [ready, setReady] = useState(false);
  const [working, setBusy] = useState(false);
  const busy = working || !ready;
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('all');
  const paymentsPath = `/admin/reports/supervisor-support/payments?month=${month}`;
  const visiblePeople = people.filter(({ supervisor_user_id: id }) =>
    paymentFilter === 'all' || paid?.includes(id) === (paymentFilter === 'paid')
  );
  const selectedPeople = people.filter(person => selected.includes(person.supervisor_user_id));
  const changedDetails = people.flatMap(({ supervisor_user_id: id }) => {
    const current = normalizePaymentDetails(details[id] ?? blankDetails);
    const saved = normalizePaymentDetails(savedDetails[id] ?? blankDetails);
    return !legacy.includes(id) && current.cpr === saved.cpr && current.iban === saved.iban ? [] : [{ id, ...current }];
  });
  const monthLabel = new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-GB', {
    month: 'long', year: 'numeric', timeZone: 'Asia/Bahrain',
  });

  async function open() {
    lookupSession.current?.abort();
    lookupSession.current = new AbortController();
    pendingLookups.current.clear();
    setCPRStatus({});
    setPaymentFilter('all');
    setSelected([]);
    setError('');
    const { signal } = lookupSession.current;
    setReady(false);
    setLegacy([]);
    setDetails({});
    setSavedDetails({});
    setNotice('Loading supervisor IBANs…');
    dialogRef.current?.showModal();
    try {
      const rows: StoredIBAN[] = await apiFetch(ibanPath, {
        headers: { Authorization: `Bearer ${jwt}` }, signal, cache: 'no-store',
      });
      if (signal.aborted) return;
      const local = readSavedDetails();
      const saved: SavedDetails = {};
      const drafts: SavedDetails = {};
      const pending: number[] = [];
      const remote = new Map(rows.map(row => [row.id, row]));
      revisions.current = {};
      for (const { supervisor_user_id: id } of people) {
        const row = remote.get(id);
        revisions.current[id] = row?.revision ?? 0;
        saved[id] = { cpr: local[id]?.cpr ?? '', iban: row?.iban ?? '' };
        drafts[id] = saved[id];
        if (!row && local[id]?.iban) {
          drafts[id] = { ...saved[id], iban: local[id].iban };
          pending.push(id);
        }
      }
      setLegacy(pending);
      setSavedDetails(saved);
      setDetails(drafts);
      setNotice(pending.length
        ? `Review ${pending.length} IBAN${pending.length === 1 ? '' : 's'} from this browser, then choose Save to store them across devices.`
        : '');
      setReady(true);
    } catch {
      if (signal.aborted) return;
      setNotice('');
      setError('Could not load payment details. Close and reopen the report to retry.');
    }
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
      setPaymentFilter('all');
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

  function readSavedDetails(): SavedDetails {
    return JSON.parse(localStorage.getItem(storageKey) || '{}') ?? {};
  }

  async function persistDetails(entries: (PaymentDetails & { id: number })[]) {
    const changes = entries
      .filter(({ id, iban }) => iban !== (savedDetails[id]?.iban ?? ''))
      .map(({ id, iban }) => ({ id, iban, revision: revisions.current[id] }));
    if (changes.length) {
      await apiFetch(ibanPath, {
        method: 'POST', headers: { Authorization: `Bearer ${jwt}` },
        body: JSON.stringify(changes),
      });
      for (const { id } of changes) revisions.current[id]++;
    }
    const next = { ...savedDetails };
    for (const { id, cpr, iban } of entries) next[id] = { cpr, iban };
    setSavedDetails(next);
    try {
      const local = readSavedDetails();
      for (const { id, cpr } of entries) local[id] = { cpr, iban: '' };
      localStorage.setItem(storageKey, JSON.stringify(local));
      setLegacy(ids => ids.filter(id => !entries.some(entry => entry.id === id)));
    } catch {
      setError('IBANs are saved, but this browser could not update its local CPR records.');
    }
  }

  async function saveChanges() {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await persistDetails(changedDetails);
      setNotice('Payment details saved.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save payment details. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function runAction(action: ReportAction) {
    const shouldApprove = action !== 'download';
    const shouldDownload = action !== 'approve';
    if (!selectedPeople.length || (shouldApprove && !paid)) return;

    const idsToApprove = selectedPeople.map(person => person.supervisor_user_id).filter(id => !paid?.includes(id));
    setBusy(true);
    setError('');
    setNotice('');
    try {
      let blob: Blob | undefined;
      if (shouldDownload) {
        const recipients = selectedPeople.map(person => ({
          id: person.supervisor_user_id, name: person.full_name,
          ...normalizePaymentDetails(details[person.supervisor_user_id] ?? blankDetails),
        }));
        const incomplete = recipients.find(person => !validPaymentDetails(person));
        if (incomplete) {
          setError(`Enter a 9-digit CPR and a 22-character Bahrain IBAN for ${incomplete.name}.`);
          return;
        }
        blob = await prepareSupportDownload(month, recipients);
        await persistDetails(recipients);
      }
      if (shouldApprove && idsToApprove.length) {
        await apiFetch(paymentsPath, {
          method: 'POST',
          headers: { Authorization: `Bearer ${jwt}` },
          body: JSON.stringify({ supervisor_ids: idsToApprove }),
        });
        onApproved(idsToApprove);
        if (paymentFilter === 'unpaid') setPaymentFilter('all');
      }
      if (blob) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `Supervisor Support Program - ${monthLabel}.docx`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
      const approvedMessage = `Marked ${idsToApprove.length} supervisor${idsToApprove.length === 1 ? '' : 's'} as paid.`;
      setNotice(shouldApprove && idsToApprove.length
        ? approvedMessage + (blob ? ' Word report downloaded.' : '')
        : 'Word report downloaded.');
    } catch {
      setError(shouldApprove
        ? 'Could not complete the action. Try again.'
        : 'The document could not be prepared or the payment details could not be saved. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" disabled={disabled || !people.length} onClick={open}><FileText size={15}/> HR stipend report</button>
    <dialog className="support-export-dialog" ref={dialogRef} aria-labelledby="support-export-title" onClose={() => { lookupSession.current?.abort(); setDetails({}); setSavedDetails({}); setReady(false); }} onCancel={event => { if (working) event.preventDefault(); }}>
      <form onSubmit={event => event.preventDefault()}>
        <header>
          <h2 id="support-export-title">Supervisor Support Program</h2>
          <p>{monthLabel} · BHD {monthlyStipend.toFixed(3)} per supervisor</p>
        </header>
        <p>Select supervisors to download the Word report or mark them as paid for this month. Save updates IBANs across devices. Downloads also save selected IBANs. CPR numbers stay in this browser.</p>
        <label className="support-export-import">Import details from a previous Word report
          <input type="file" accept=".docx" disabled={busy} onChange={importDetails}/>
        </label>
        {notice && <p role="status">{notice}</p>}
        {paymentStatus && <p role="status">{paymentStatus}</p>}
        <div className="support-payment-filters" role="group" aria-label="Payment status">
          {(['all', 'paid', 'unpaid'] as const).map(filter =>
            <button type="button" key={filter} aria-pressed={paymentFilter === filter}
              disabled={busy || (filter !== 'all' && !paid)} onClick={() => {
                if (filter === paymentFilter) return;
                setPaymentFilter(filter);
                setSelected([]);
                setError('');
              }}>{filter === 'all' ? 'All' : filter === 'paid' ? 'Paid' : 'Unpaid'}</button>
          )}
        </div>
        <div className="support-export-list">
          {!visiblePeople.length && <p>No supervisors match this filter.</p>}
          {visiblePeople.map(({ supervisor_user_id: id, full_name: name, nickname }) => {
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
                {paid && <span className="support-payment-badge" data-paid={paid.includes(id)}>
                  <Banknote size={15} aria-hidden="true"/>{paid.includes(id) ? 'Paid' : 'Unpaid'}
                </span>}
              </label>
              {(checked || legacy.includes(id)) && <div className="support-export-fields">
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
          <button type="button" disabled={working} onClick={() => dialogRef.current?.close()}>Cancel</button>
          <button type="button" disabled={busy || !changedDetails.length} onClick={saveChanges}><Save size={15}/> Save</button>
          <button type="button" disabled={busy || !selectedPeople.length} onClick={() => void runAction('download')}><Download size={15}/> Download</button>
          <button type="button" disabled={busy || !paid || !selectedPeople.some(person => !paid.includes(person.supervisor_user_id))} onClick={() => void runAction('approve')}><Banknote size={15}/> Approve</button>
          <button type="button" className="support-payment-primary" disabled={busy || !paid || !selectedPeople.some(person => !paid.includes(person.supervisor_user_id))} onClick={() => void runAction('both')}>Download &amp; approve</button>
        </footer>
      </form>
    </dialog>
  </>;
}
