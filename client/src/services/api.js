const API_BASE = import.meta.env.VITE_API_URL || '/api/v1';

export function getToken() {
  return localStorage.getItem('pulsejam_token') || '';
}

export function setToken(token) {
  if (token) localStorage.setItem('pulsejam_token', token);
  else localStorage.removeItem('pulsejam_token');
}

async function request(path, options = {}) {
  const token = getToken();
  const isFormData = options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const payload = await res.json().catch(() => ({
    success: false,
    error: { code: 'NETWORK_ERROR', message: 'Invalid server response' },
  }));

  if (!res.ok || !payload.success) {
    const err = new Error(payload?.error?.message || `Request failed (${res.status})`);
    err.code = payload?.error?.code || 'API_ERROR';
    err.status = res.status;
    err.details = payload?.error?.details;
    throw err;
  }

  return payload.data;
}

export const api = {
  get: (path) => request(path, { method: 'GET' }),
  post: (path, body) =>
    request(path, {
      method: 'POST',
      body: body instanceof FormData ? body : JSON.stringify(body || {}),
    }),
  patch: (path, body) =>
    request(path, {
      method: 'PATCH',
      body: JSON.stringify(body || {}),
    }),
  del: (path) => request(path, { method: 'DELETE' }),
};

export function resolveStreamEndpoint(signedPath) {
  if (!signedPath) return '';
  if (signedPath.startsWith('http')) return signedPath;
  const origin = import.meta.env.VITE_SOCKET_URL || '';
  return `${origin}${signedPath}`;
}
