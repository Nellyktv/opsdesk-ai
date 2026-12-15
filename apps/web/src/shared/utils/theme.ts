export type Theme = 'light' | 'dark' | 'system';
const KEY = 'opsdesk.theme';

export const readTheme = (): Theme => {
  try {
    const value = localStorage.getItem(KEY);
    if (value === 'dark' || value === 'light') return value;
  } catch {
    // Браузер может запрещать доступ к хранилищу.
  }
  return 'system';
};

export const saveTheme = (theme: Theme) => {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Выбор продолжает действовать до перезагрузки.
  }
};

export const applyTheme = (theme: Theme) => {
  document.documentElement.setAttribute('data-theme', theme);
};
