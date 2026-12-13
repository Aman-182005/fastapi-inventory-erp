import axios, { AxiosError } from "axios";

export const TOKEN_STORAGE_KEY = "stockflow_access_token";
export const UNAUTHORIZED_EVENT = "stockflow:unauthorized";

const baseURL = import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000";

export const apiClient = axios.create({
  baseURL,
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 15000,
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    const requestUrl = error.config?.url ?? "";
    const isAuthEndpoint =
      requestUrl.includes("/auth/login") ||
      requestUrl.includes("/auth/token") ||
      requestUrl.includes("/auth/register");

    if (error.response?.status === 401 && !isAuthEndpoint) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    }
    return Promise.reject(error);
  }
);

interface FastAPIValidationIssue {
  loc?: (string | number)[];
  msg?: string;
}

export function getApiErrorMessage(error: unknown, fallback = "An unexpected error occurred"): string {
  if (!axios.isAxiosError(error)) {
    return error instanceof Error ? error.message : fallback;
  }
  if (!error.response) {
    return "Cannot reach the StockFlow backend server. Verify it is running on port 8000.";
  }

  const data = error.response.data as { detail?: string | FastAPIValidationIssue[] } | undefined;
  if (!data?.detail) {
    return error.message || fallback;
  }
  if (typeof data.detail === "string") {
    return data.detail;
  }
  if (Array.isArray(data.detail) && data.detail.length > 0) {
    return data.detail
      .map((issue) => {
        const field = issue.loc?.filter((p) => p !== "body").join(".");
        return field ? `${field}: ${issue.msg ?? "Invalid value"}` : (issue.msg ?? "Validation error");
      })
      .join("; ");
  }
  return fallback;
}
