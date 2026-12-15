import type { Guide } from '@opsdesk/shared';
import t from '../i18n/ru.json';
interface Props {
  guide: Guide;
  step?: number | null;
  heading?: 'h2' | 'h3';
}
export const GuideView = ({ guide, step, heading: Heading = 'h3' }: Props) => (
  <div className="stack compact">
    <div className="row">
      <Heading>{guide.title}</Heading>
      <span className="badge">
        {guide.id.toUpperCase()} · {guide.version}
      </span>
    </div>
    <b>{t[guide.team]}</b>
    <ol>
      {guide.steps.map((text, i) => (
        <li className={i + 1 === step ? 'highlight' : ''} key={i}>
          {text}
        </li>
      ))}
    </ol>
    <p>{guide.warning}</p>
  </div>
);
