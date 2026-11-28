export const SESSION_KEY = 'acelingua.session';
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
export async function request<T>(
  path: string,
  method = 'GET',
  token?: string,
  body?: unknown,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(
      `${import.meta.env.VITE_API_URL || 'http://localhost:3001'}${path}`,
      {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      },
    );
  } catch {
    throw new Error(
      'Cannot reach ACELINGUA. Check your connection and try again.',
    );
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && token)
      window.dispatchEvent(new Event('session-expired'));
    throw new ApiError(
      Array.isArray(data?.message)
        ? data.message.join(', ')
        : data?.message || `Request failed (${response.status})`,
      response.status,
    );
  }
  return data as T;
}
