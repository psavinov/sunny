import { SimpleGrid } from '@mantine/core';
import type { Preferences } from '../../app/preferences';
import { useT, type UiKey } from '../../i18n';
import { TextField } from '../../ui/fields';

type Signatories = Preferences['signatories'];
const FIELDS: [keyof Signatories, UiKey][] = [
  ['company', 'set.company'],
  ['city', 'set.city'],
  ['registration', 'set.registration'],
  ['projectManager', 'set.manager'],
  ['leadEngineer', 'set.engineer'],
  ['director', 'set.director'],
];

export function SignatoryFields({
  value,
  onChange,
}: {
  value: Signatories;
  onChange: (patch: Partial<Signatories>) => void;
}) {
  const { t } = useT();
  return (
    <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
      {FIELDS.map(([key, label]) => (
        <TextField
          key={key}
          label={t(label)}
          value={value[key]}
          onCommit={(v) => onChange({ [key]: v })}
        />
      ))}
    </SimpleGrid>
  );
}
