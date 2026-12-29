/* eslint-disable @typescript-eslint/no-explicit-any */

import axios, { AxiosRequestConfig } from 'axios';

const axiosConfig: AxiosRequestConfig = {
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'x-request-envelope': 'true',
  },
};

export function getAppBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';
  return configured.replace(/\/$/, '');
}

/**
 * Unified API dispatch using the `{ thisArg, args, kwargs }` envelope expected by the
 * standalone FastAPI backend (`POST /api/8/<Type>/<action>`).
 */
export async function c3Call(
  typeName: string,
  actionName: string,
  thisArg?: any,
  args?: any[],
  kwargs?: Record<string, any>
): Promise<any> {
  const appBaseUrl = getAppBaseUrl();
  const url = `${appBaseUrl}/api/8/${typeName}/${actionName}`;
  const envelope: Record<string, any> = {
    thisArg: thisArg ?? typeName,
    args: args ?? [],
  };
  if (kwargs && Object.keys(kwargs).length > 0) {
    envelope.kwargs = kwargs;
  }

  try {
    const response = await axios.post(url, JSON.stringify(envelope), {
      ...axiosConfig,
      validateStatus: (status) => status >= 200 && status < 300,
    });
    if (response.status === 204) {
      return null;
    }
    return response.data;
  } catch (error: unknown) {
    const serverMessage = axios.isAxiosError(error) ? (error.response?.data as any)?.message : undefined;
    if (typeof serverMessage === 'string' && serverMessage) {
      (error as Error).message = serverMessage;
    }
    throw error;
  }
}

export default c3Call;
