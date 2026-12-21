import { RefreshCw } from 'lucide-react';
import './ReportSyncControl.css';

export default function ReportSyncControl({ loading, syncedAt, sync, label }: { loading: boolean; syncedAt?: number; sync: () => void; label: string }) {
 return <div className="report-sync-control">
  <small role="status">{loading && !syncedAt ? 'Loading report…' : syncedAt ? <>Last synced <time dateTime={new Date(syncedAt).toISOString()}>{new Date(syncedAt).toLocaleString('en-GB', { timeZone: 'Asia/Bahrain', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time></> : 'Not synced yet'}</small>
  <button type="button" className="report-sync-button" aria-label={`Sync ${label}`} disabled={loading} onClick={sync}><RefreshCw size={15} className={loading ? 'report-sync-spin' : undefined} aria-hidden="true"/>{loading ? 'Syncing…' : 'Sync'}</button>
 </div>;
}
