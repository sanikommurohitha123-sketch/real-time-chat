import type { User } from "../types/chat";

const TOKEN_KEY = "token";
const USER_KEY = "user";

export const getAuthToken = (): string | null =>
  sessionStorage.getItem(TOKEN_KEY);

export const getAuthUser = (): User | null => {
  try {
    const raw = sessionStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
};

export const setAuthSession = (token: string, user: User): void => {
  sessionStorage.setItem(TOKEN_KEY, token);
  sessionStorage.setItem(USER_KEY, JSON.stringify(user));
};

export const clearAuthSession = (): void => {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
};
