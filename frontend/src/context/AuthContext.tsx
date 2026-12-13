import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { TOKEN_STORAGE_KEY, UNAUTHORIZED_EVENT } from "../api/client";
import { authApi } from "../api/services";
import type { User } from "../types/api";
import { useToast } from "./ToastContext";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isStaffOrAdmin: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, fullName: string, password: string) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const { showToast } = useToast();

  const loadCurrentUser = useCallback(async () => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const profile = await authApi.me();
      setUser(profile);
    } catch {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCurrentUser();
  }, [loadCurrentUser]);

  useEffect(() => {
    const handleUnauthorized = () => {
      setUser(null);
      showToast("Your session has expired. Please sign in again.", "info");
    };
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, [showToast]);

  const login = useCallback(async (email: string, password: string) => {
    const tokenResp = await authApi.login(email, password);
    localStorage.setItem(TOKEN_STORAGE_KEY, tokenResp.access_token);
    const profile = await authApi.me();
    setUser(profile);
  }, []);

  const register = useCallback(
    async (email: string, fullName: string, password: string) => {
      await authApi.register({ email, full_name: fullName, password });
      await login(email, password);
    },
    [login]
  );

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setUser(null);
    showToast("Signed out successfully", "info");
  }, [showToast]);

  const role = user?.role;

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        isAdmin: role === "admin",
        isStaffOrAdmin: role === "admin" || role === "staff",
        login,
        register,
        logout,
        refreshUser: loadCurrentUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
