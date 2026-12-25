import { Anchor, Stack, Text, Title } from '@mantine/core';
import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import { useT } from '../../i18n';
import { CHANGES, HELP, type HelpTopic } from './content';

export function HelpLink({ topic }: { topic: HelpTopic }) {
  const { t } = useT();
  return (
    <Anchor
      component={Link}
      to={`/help/${topic}`}
      aria-label={t('help.link')}
      title={t('help.link')}
    >
      ?
    </Anchor>
  );
}

export function HelpPage() {
  const { t, language } = useT();
  const { topic } = useParams();
  useEffect(() => {
    if (topic) document.getElementById(`help-${topic}`)?.scrollIntoView();
  }, [topic, language]);
  return (
    <Stack maw={800}>
      <Title order={1} size="h2">
        {t('nav.help')}
      </Title>
      {HELP[language].map((s) => (
        <section key={s.id} id={`help-${s.id}`}>
          <Title order={2} size="h4">
            {s.title}
          </Title>
          {s.text.map((p) => (
            <Text key={p} mt="xs">
              {p}
            </Text>
          ))}
        </section>
      ))}
      <section>
        <Title order={2} size="h4">
          {t('help.changes')}
        </Title>
        {CHANGES[language].map((c) => (
          <Text key={c.version} mt="xs">
            <b>{c.version}</b>: {c.text}
          </Text>
        ))}
        <Text mt="xs" size="sm" c="dimmed">
          {t('help.version', { version: [__APP_VERSION__, __APP_COMMIT__].join(' ').trim() })}
        </Text>
      </section>
    </Stack>
  );
}
