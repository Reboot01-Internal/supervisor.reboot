import { apiFetch } from './api';

export function setPrivateComplaintResolved(jwt: string, id: number, resolved: boolean) {
  return apiFetch('/admin/dashboard/private-notes/resolution', {
    method: 'POST',
    headers: { Authorization: `Bearer ${jwt}` },
    body: JSON.stringify({ id, resolved }),
  });
}
