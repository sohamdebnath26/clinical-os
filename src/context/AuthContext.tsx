import React, { createContext, useContext, useState, useEffect } from 'react';
import { Doctor } from '../types';
import { api, authStorage } from '../lib/api';

interface AuthContextType {
  doctor: Doctor | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  loginWithSSO: (params?: { organization?: string; email?: string; name?: string; department?: string }) => Promise<void>;
  loginWithGoogle: (params?: { email?: string; name?: string }) => Promise<void>;
  register: (data: {
    name: string;
    email: string;
    password: string;
    speciality?: string;
    registrationNumber?: string;
    clinicName?: string;
    phone?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  updateDoctor: (data: Partial<Doctor>) => Promise<void>;
  switchRoleSession: (params: {
    targetId?: string;
    targetRole?: 'doctor' | 'receptionist';
    role?: 'doctor' | 'receptionist';
    password?: string;
  }) => Promise<Doctor>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // A stored profile without a session token is not a session: show the login screen
  const [doctor, setDoctor] = useState<Doctor | null>(() =>
    authStorage.getToken() ? authStorage.getDoctor() : null
  );
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    setIsLoading(false);

    // No token in this browser but a valid session cookie may remain: restore it,
    // so the screen never shows "signed out" while the server still treats the browser as signed in.
    if (!authStorage.getToken()) {
      fetch('/api/auth/restore', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' })
        .then(r => (r.ok ? r.json() : null))
        .then((data: { token?: string; doctor?: Doctor } | null) => {
          if (data?.token && data.doctor) {
            authStorage.setToken(data.token);
            authStorage.setDoctor(data.doctor);
            setDoctor(data.doctor);
          }
        })
        .catch(() => {});
    }

    const handleUnauthorized = () => {
      setDoctor(null);
    };

    // Token cleared anywhere (expiry, logout in another tab) → return to login
    const handleTokenChanged = () => {
      if (!authStorage.getToken()) setDoctor(null);
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === null || (e.key === 'clinical_os_token' && !e.newValue)) setDoctor(null);
    };

    window.addEventListener('clinical_os_unauthorized', handleUnauthorized);
    window.addEventListener('clinical_os_auth_token_changed', handleTokenChanged);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('clinical_os_unauthorized', handleUnauthorized);
      window.removeEventListener('clinical_os_auth_token_changed', handleTokenChanged);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const login = async (email: string, password: string) => {
    const res = await api.auth.login({ email, password });
    authStorage.setToken(res.token);
    authStorage.setDoctor(res.doctor);
    setDoctor(res.doctor);
  };

  const loginWithSSO = async (params?: { organization?: string; email?: string; name?: string; department?: string }) => {
    const res = await api.auth.sso(params);
    authStorage.setToken(res.token);
    authStorage.setDoctor(res.doctor);
    setDoctor(res.doctor);
  };

  const loginWithGoogle = async (params?: { email?: string; name?: string }) => {
    const res = await api.auth.google(params);
    authStorage.setToken(res.token);
    authStorage.setDoctor(res.doctor);
    setDoctor(res.doctor);
  };

  const register = async (data: {
    name: string;
    email: string;
    password: string;
    speciality?: string;
    registrationNumber?: string;
    clinicName?: string;
    phone?: string;
  }) => {
    const res = await api.auth.register(data);
    authStorage.setToken(res.token);
    authStorage.setDoctor(res.doctor);
    setDoctor(res.doctor);
  };

  const logout = async () => {
    try {
      await api.auth.logout();
    } catch {
      // ignore
    } finally {
      authStorage.clearToken();
      setDoctor(null);
    }
  };

  const updateDoctor = async (data: Partial<Doctor>) => {
    const res = await api.auth.updateProfile(data);
    authStorage.setDoctor(res.doctor);
    setDoctor(res.doctor);
  };

  const switchRoleSession = async (params: {
    targetId?: string;
    targetRole?: 'doctor' | 'receptionist';
    role?: 'doctor' | 'receptionist';
    password?: string;
  }) => {
    const res = await api.staff.switchSession({
      targetId: params.targetId,
      targetRole: params.targetRole || params.role,
      password: params.password
    });
    authStorage.setToken(res.token);
    authStorage.setDoctor(res.doctor);
    setDoctor(res.doctor);
    window.dispatchEvent(new Event('clinical_os_patients_updated'));
    return res.doctor;
  };

  return (
    <AuthContext.Provider
      value={{
        doctor,
        isLoading,
        login,
        loginWithSSO,
        loginWithGoogle,
        register,
        logout,
        updateDoctor,
        switchRoleSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
