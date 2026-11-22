/** The only place that talks to the API. */

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, message: string, code = '', details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Identifies this tab, so its own live updates can be told apart from other tabs'. */
export const TAB_ID = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');

let expectedUser = '';
let onSignedOut: () => void = () => undefined;

/**
 * Tabs share one cookie. Naming the user this tab belongs to lets the server refuse a write
 * when someone else has signed in from another tab in the meantime.
 */
export function bindApi(userId: string, signedOut?: () => void) {
  expectedUser = userId;
  if (signedOut) onSignedOut = signedOut;
}

async function request<T>(method: string, path: string, body?: unknown, keepalive = false): Promise<T> {
  const headers: Record<string, string> = { 'X-Client': TAB_ID };
  if (expectedUser) headers['X-User'] = expectedUser;
  if (method !== 'GET') headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
      keepalive
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your internet connection.', 'offline');
  }

  const data = await res.json().catch(() => null);
  if (res.ok && data !== null) return data as T;

  const code: string = data?.code ?? '';
  if (code === 'signed_out' || code === 'user_changed') onSignedOut();
  const fallback =
    res.status === 502 || res.status === 503 || res.status === 504
      ? 'The server is restarting. Try again in a minute.'
      : 'The request failed. Please try again.';
  throw new ApiError(res.status, data?.error ?? fallback, code, data?.details);
}

/** POSTs, then hands the reply to the browser as a file to save. */
export async function download(path: string, body: unknown, fallbackName: string) {
  const headers: Record<string, string> = { 'X-Client': TAB_ID, 'Content-Type': 'application/json' };
  if (expectedUser) headers['X-User'] = expectedUser;
  let res: Response;
  try {
    res = await fetch(path, { method: 'POST', headers, body: JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your internet connection.', 'offline');
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data?.error ?? 'The download failed. Please try again.', data?.code);
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? fallbackName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  put: <T>(path: string, body?: unknown, keepalive = false) => request<T>('PUT', path, body, keepalive),
  del: <T>(path: string, body?: unknown) => request<T>('DELETE', path, body)
};

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

export function fileToBase64(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('Could not read that file'));
    reader.readAsDataURL(file);
  });
}
