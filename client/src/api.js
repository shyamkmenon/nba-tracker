// Small helper for calling the API with the saved login token.
const TOKEN_KEY = 'nba_tracker_token';

export const tokenStore = {
  get: () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set: (t) => { try { localStorage.setItem(TOKEN_KEY, t); } catch { /* ignore */ } },
  clear: () => { try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } }
};

export async function api(path, { method = 'GET', body, form } = {}) {
  const headers = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;                       // FormData for file uploads
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }

  const res = await fetch(`/api${path}`, { method, headers, body: payload });
  if (res.status === 401 && path !== '/auth/login') {
    tokenStore.clear();
    window.location.assign('/login');
    throw new Error('Please sign in again.');
  }
  const data = res.headers.get('content-type')?.includes('application/json') ? await res.json() : null;
  if (!res.ok) {
    const detail = data?.details?.map((d) => `${d.field}: ${d.message}`).join('; ');
    const err = new Error(detail ? `${data.error} ${detail}` : (data?.error || `Request failed (${res.status})`));
    err.errors = data?.errors || [];   // a list of problems, when the server gives one
    err.data = data;
    throw err;
  }
  return data;
}

/** Opens a protected file (evidence) in a new tab. */
export async function openFile(path) {
  const res = await fetch(`/api${path}`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } });
  if (!res.ok) throw new Error('Could not open the file.');
  const url = URL.createObjectURL(await res.blob());
  window.open(url, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '–');

/** Downloads a protected file (a Word report) under the given name. */
export async function downloadFile(path, filename) {
  const res = await fetch(`/api${path}`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } });
  if (!res.ok) {
    const data = res.headers.get('content-type')?.includes('application/json') ? await res.json().catch(() => null) : null;
    throw new Error(data?.error || 'Could not download the file.');
  }
  const fromServer = /filename="?([^";]+)"?/.exec(res.headers.get('content-disposition') || '')?.[1];
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url; a.download = filename || fromServer || 'download';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
