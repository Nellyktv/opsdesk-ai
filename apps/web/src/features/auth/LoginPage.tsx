import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { accountSchema, type Account } from '@opsdesk/shared';
import { ArrowRight, Play } from 'lucide-react';
import { getConfig, login } from '../../api/auth.api';
import t from '../../shared/i18n/ru.json';
import { Problem } from '../../shared/components/Problem';
import { ThemeSwitch } from '../../shared/components/ThemeSwitch';
import { Brand } from '../../shared/components/Brand';

interface Props {
  onLogin: () => void;
}
export const LoginPage = ({ onLogin }: Props) => {
  const [user, setUser] = useState<Account>('accountant');
  const [password, setPassword] = useState('');
  const config = useQuery({ queryKey: ['config'], queryFn: ({ signal }) => getConfig(signal) });
  const auth = useMutation({ mutationFn: () => login(user, password), onSuccess: onLogin });
  return (
    <main className="login">
      <form
        className="block stack"
        onSubmit={(e) => {
          e.preventDefault();
          auth.mutate();
        }}
      >
        <div className="row">
          <Brand />
          <ThemeSwitch />
        </div>
        <div className="stack compact">
          <h1>{t.loginTitle}</h1>
          <p>{t.demoIntro}</p>
          <a className="primary button" href="/?demo=1">
            <Play aria-hidden="true" />
            {t.openDemo}
          </a>
        </div>
        <h2 className="teamLogin">{t.teamLogin}</h2>
        {config.data?.demo && <p>{t.loginText}</p>}
        <label>
          {t.role}
          <select value={user} onChange={(e) => setUser(accountSchema.parse(e.target.value))}>
            {accountSchema.options.map((key) => (
              <option value={key} key={key}>
                {t[key]}
              </option>
            ))}
          </select>
        </label>
        {config.data && !config.data.demo && (
          <label>
            {t.password}
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        )}
        <Problem error={auth.error || config.error} />
        <button disabled={!config.data || auth.isPending}>
          {t.login}
          <ArrowRight />
        </button>
      </form>
    </main>
  );
};
