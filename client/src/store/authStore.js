import { create } from 'zustand';
import { api, getToken, setToken } from '../services/api.js';
import { disconnectSocket } from '../socket/socketClient.js';

export const useAuthStore = create((set) => ({
  user: null,
  token: getToken(),
  loading: Boolean(getToken()),
  error: null,

  initAuth: async () => {
    const token = getToken();
    if (!token) {
      set({ user: null, token: '', loading: false });
      return;
    }
    try {
      const data = await api.get('/auth/me');
      set({ user: data.user, token, loading: false, error: null });
    } catch {
      setToken('');
      set({ user: null, token: '', loading: false });
    }
  },

  login: async (email, password) => {
    const data = await api.post('/auth/login', { email, password });
    setToken(data.accessToken);
    set({ user: data.user, token: data.accessToken, error: null });
    return data.user;
  },

  register: async (name, email, password) => {
    const data = await api.post('/auth/register', { name, email, password });
    setToken(data.accessToken);
    set({ user: data.user, token: data.accessToken, error: null });
    return data.user;
  },

  guestJoin: async (name, roomCode) => {
    const data = await api.post('/auth/guest', { name, roomCode });
    setToken(data.accessToken);
    set({ user: data.user, token: data.accessToken, error: null });
    return data.user;
  },

  logout: async () => {
    await api.post('/auth/logout').catch(() => {});
    disconnectSocket();
    setToken('');
    set({ user: null, token: '', error: null });
  },
}));
