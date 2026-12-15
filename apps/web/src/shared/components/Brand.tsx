import t from '../i18n/ru.json';
export const Brand = () => (
  <div className="brand">
    <svg viewBox="0 0 36 36" aria-hidden="true">
      <rect width="36" height="36" rx="11" fill="#35d8b7" />
      <path d="M8 16l9-8h11l-9 8zm0 12 9-9h11l-9 9z" fill="#102c35" />
    </svg>
    {t.brand}
  </div>
);
