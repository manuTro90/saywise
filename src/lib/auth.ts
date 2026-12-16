/**
 * Accesso con Google tramite redirect (OAuth 2.0 per app client-side).
 * Il redirect funziona bene anche nella PWA installata, dove i popup sono poco affidabili.
 * Il token dura un'ora: quando scade si ripete il redirect, che è immediato se il consenso è già stato dato.
 */
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const SCOPES = [
  'https://www.googleapis.com/auth/drive.file', // solo i file creati da questa app
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

const AUTH_KEY = 'auth';
const STATE_KEY = 'oauth_state';
const EMAIL_KEY = 'email';
const SCOPE_MISSING_KEY = 'scope_missing';

/** True se all'ultimo accesso non è stato concesso il permesso su Google Drive. */
export function scopeMissing(): boolean {
  return localStorage.getItem(SCOPE_MISSING_KEY) === '1';
}

export const authConfigured = Boolean(CLIENT_ID);

export function redirectUri(): string {
  return location.origin + import.meta.env.BASE_URL;
}

export function getToken(): string | null {
  const a = JSON.parse(localStorage.getItem(AUTH_KEY) ?? 'null') as { token: string; exp: number } | null;
  return a && a.exp > Date.now() + 60_000 ? a.token : null;
}

export function getEmail(): string | null {
  return localStorage.getItem(EMAIL_KEY);
}

export function login(): void {
  if (!CLIENT_ID) throw new Error('VITE_GOOGLE_CLIENT_ID non configurato');
  const state = crypto.randomUUID();
  localStorage.setItem(STATE_KEY, state);
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: 'token',
    scope: SCOPES,
    include_granted_scopes: 'true',
    state,
  });
  const email = getEmail();
  if (email) params.set('login_hint', email);
  // Se l'ultima volta il permesso Drive è stato negato, ripropongo la schermata dei permessi.
  if (scopeMissing()) params.set('prompt', 'consent');
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
}

/** Da chiamare all'avvio: se si torna dal login, salva il token e pulisce l'URL. */
export async function handleRedirect(): Promise<boolean> {
  if (!location.hash.includes('access_token') && !location.hash.includes('error=')) return false;
  const p = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', redirectUri());
  const expected = localStorage.getItem(STATE_KEY);
  localStorage.removeItem(STATE_KEY);
  const token = p.get('access_token');
  if (!token || p.get('state') !== expected) return false;
  // Google permette di togliere la spunta ai singoli permessi: senza Drive l'app non può funzionare.
  if (!(p.get('scope') ?? '').includes('auth/drive.file')) {
    localStorage.setItem(SCOPE_MISSING_KEY, '1');
    return false;
  }
  localStorage.removeItem(SCOPE_MISSING_KEY);
  const exp = Date.now() + Number(p.get('expires_in') ?? 3600) * 1000;
  localStorage.setItem(AUTH_KEY, JSON.stringify({ token, exp }));
  try {
    const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${token}` } });
    if (r.ok) localStorage.setItem(EMAIL_KEY, (await r.json()).email);
  } catch {
    /* l'email serve solo come suggerimento per il login successivo */
  }
  return true;
}

export function clearToken(): void {
  localStorage.removeItem(AUTH_KEY);
}

export async function logout(): Promise<void> {
  const token = getToken();
  if (token) {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${token}`, { method: 'POST' }).catch(() => {});
  }
  clearToken();
  localStorage.removeItem(EMAIL_KEY);
}
