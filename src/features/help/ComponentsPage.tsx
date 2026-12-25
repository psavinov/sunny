import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Fieldset,
  Group,
  Progress,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Table,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { useT } from '../../i18n';
import { Empty, NumericInput, TextField } from '../../ui/fields';
import { useToasts } from '../../ui/toasts';

/** All base controls on one page, to check a theme. It is not in the menu: open #/components. */
export function ComponentsPage() {
  const { t, num } = useT();
  const [value, setValue] = useState(1.5);
  const [text, setText] = useState('');
  const { show } = useToasts.getState();
  const colors = ['blue', 'green', 'yellow', 'red'];
  return (
    <Stack>
      <Title order={1} size="h2">
        {t('common.components')}
      </Title>
      <Fieldset legend={t('common.actions')}>
        <Group>
          <Button>{t('common.save')}</Button>
          <Button variant="default">{t('common.cancel')}</Button>
          <Button color="red">{t('common.delete')}</Button>
          <Button disabled>{t('common.save')}</Button>
          <Button variant="default" onClick={() => show('bundle.done')}>
            {t('bundle.done')}
          </Button>
          <Button variant="default" onClick={() => show('err.network', {}, 'error')}>
            {t('err.network')}
          </Button>
        </Group>
      </Fieldset>
      <Fieldset legend={t('common.name')}>
        <Group align="end">
          <NumericInput label={t('cp.height')} min={0} value={value} onCommit={setValue} />
          <TextField label={t('common.name')} value={text} onCommit={setText} />
          <TextField type="date" label={t('ms.date')} value="" onCommit={() => {}} />
          <Select label={t('calc.mode')} data={['A', 'B']} defaultValue="A" />
          <Switch label={t('calc.log')} />
          <Checkbox label={t('common.enabled')} defaultChecked />
          <SegmentedControl
            aria-label={t('calc.mode')}
            data={[t('calc.zones'), t('calc.points')]}
          />
        </Group>
      </Fieldset>
      {colors.map((c) => (
        <Alert key={c} color={c}>
          <Group>
            {c}
            <Badge color={c} variant="light">
              {num(value)}
            </Badge>
          </Group>
        </Alert>
      ))}
      <Progress value={40} aria-label={t('calc.progress', { value: 40 })} />
      <Table striped>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t('common.name')}</Table.Th>
            <Table.Th>{t('cp.height')}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {colors.map((c, i) => (
            <Table.Tr key={c}>
              <Table.Td>{c}</Table.Td>
              <Table.Td>{num(i * value)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Empty>{t('ref.empty')}</Empty>
    </Stack>
  );
}
