import { Fieldset, Group, Radio, Stack, Text, Title } from '@mantine/core';
import { usePreferences, type Preferences } from '../../app/preferences';
import { useT } from '../../i18n';
import { HelpLink } from '../help/HelpPage';
import { SignatoryFields } from '../document/SignatoryFields';

export function SettingsPage() {
  const { t } = useT();
  const { map, signatories, set } = usePreferences();
  return (
    <Stack>
      <Group gap="xs">
        <Title order={1} size="h2">
          {t('set.title')}
        </Title>
        <HelpLink topic="start" />
      </Group>
      <Fieldset legend={t('set.map')}>
        <Radio.Group
          aria-label={t('set.map')}
          value={map}
          onChange={(v) => set({ map: v as Preferences['map'] })}
        >
          <Group>
            {(['vector', 'raster', 'none'] as const).map((m) => (
              <Radio key={m} value={m} label={t(`map.${m}`)} />
            ))}
          </Group>
        </Radio.Group>
      </Fieldset>
      <Fieldset legend={t('set.document')}>
        <SignatoryFields
          value={signatories}
          onChange={(patch) => set({ signatories: { ...signatories, ...patch } })}
        />
      </Fieldset>
      <Fieldset legend={t('set.shortcuts')}>
        <Text size="sm">{t('set.shortcutsText')}</Text>
      </Fieldset>
    </Stack>
  );
}
