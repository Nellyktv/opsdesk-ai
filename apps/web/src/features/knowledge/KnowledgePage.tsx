import { useState } from 'react';
import { useGuides } from '../../shared/hooks/useGuides';
import { GuideView } from '../../shared/components/GuideView';
import { Problem } from '../../shared/components/Problem';
import t from '../../shared/i18n/ru.json';

export const KnowledgePage = () => {
  const guides = useGuides();
  const [query, setQuery] = useState('');
  const filtered = guides.data?.filter((g) =>
    [g.title, g.id, t[g.team], ...g.steps, g.warning]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <div className="stack">
      <h1>{t.knowledge}</h1>
      <p>{t.guideHelp}</p>
      <input
        aria-label={t.guideSearch}
        placeholder={t.guideSearch}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <Problem error={guides.error} />
      {guides.isPending && t.loading}
      {filtered?.length === 0 && t.noData}
      {filtered?.map((guide) => (
        <section className="block" key={guide.id}>
          <GuideView guide={guide} heading="h2" />
        </section>
      ))}
    </div>
  );
};
