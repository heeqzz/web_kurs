const base = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:3000/api').replace(/\/$/, '');
export const sessionKey = 'touragent-session';

export async function api(path, options = {}) {
  let response;
  const headers = {};
  const token = sessionStorage.getItem(sessionKey);
  if (token) headers.Authorization = 'Bearer ' + token;
  if (options.body) headers['Content-Type'] = 'application/json';
  try {
    response = await fetch(base + path, {
      method: options.method,
      signal: options.signal,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Сервер недоступен. Проверьте, запущен ли Express.');
  }
  if (response.status === 204) return;
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401 && token && token === sessionStorage.getItem(sessionKey) && !path.startsWith('/auth/')) {
      window.dispatchEvent(new Event('session-expired'));
    }
    throw Object.assign(new Error(data.error || 'Не удалось выполнить запрос.'), { status: response.status });
  }
  return data;
}
