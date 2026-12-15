import { useState, useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';
import t from '../i18n/ru.json';
import { applyTheme, saveTheme } from '../utils/theme';
import styles from './ThemeSwitch.module.css';

const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
const subscribe = (onChange: () => void) => {
  systemDark.addEventListener('change', onChange);
  return () => systemDark.removeEventListener('change', onChange);
};

export const ThemeSwitch = () => {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme);
  const prefersDark = useSyncExternalStore(subscribe, () => systemDark.matches);
  const dark = theme === 'system' ? prefersDark : theme === 'dark';
  const Icon = dark ? Sun : Moon;
  const title = dark ? t.lightTheme : t.darkTheme;

  const handleToggle = () => {
    const next = dark ? 'light' : 'dark';
    applyTheme(next);
    setTheme(next);
    saveTheme(next);
  };

  return (
    <button
      type="button"
      className={styles.switcher}
      aria-label={title}
      title={title}
      onClick={handleToggle}
    >
      <Icon aria-hidden="true" />
    </button>
  );
};
