import {
  Alert,
  Button,
  Checkbox,
  Fieldset,
  Group,
  Loader,
  Progress,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { useEffect, useState } from 'react';
import { usePreferences } from '../../app/preferences';
import { checksum, db, type StoredDocument } from '../../data/db';
import { safeFileName } from '../../data/projectFile';
import { useLive } from '../../data/useLive';
import { polarToXY } from '../../domain/angles';
import { newId } from '../../domain/factory';
import { profileOf } from '../../domain/norms';
import type { Project } from '../../domain/schema';
import { ENGINE_VERSION, type ReportAnalysis } from '../../engine';
import { useT } from '../../i18n';
import { formatDateTime, type Language } from '../../i18n/format';
import { toLonLat } from '../../map/geo';
import { zoneCollection } from '../../map/layers';
import { buildReport, translate, type MapImage, type ReportModel } from '../../report/model';
import { projectStore } from '../../state/projectStore';
import { useResults } from '../../state/results';
import { Empty } from '../../ui/fields';
import { saveFile } from '../../ui/files';
import { showError, useToasts } from '../../ui/toasts';
import { ReportView } from './ReportView';
import { writeDocument } from './save';
import { SignatoryFields } from './SignatoryFields';

const MIME = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
};

/** Only text that is printed in the document. */
export function hasCyrillic(p: Project): boolean {
  const { sections: _s, ...signatories } = p.report;
  const { position: _p, ...site } = p.site;
  const texts = [
    ...Object.values(signatories),
    ...Object.values(site),
    ...p.controlPoints.flatMap((c) => [c.description, c.instrument]),
    ...(p.report.sections.comparison && p.baseline
      ? [p.baseline.name, ...p.baseline.installations.map((i) => i.antenna.name)]
      : []),
    ...(p.report.sections.buildings ? p.buildings.map((b) => b.name) : []),
    ...p.installations.flatMap((i) => [
      i.antenna.name,
      i.feederName,
      i.transmitterName,
      ...i.channels.map((c) => c.modulation),
    ]),
  ];
  return texts.some((x) => /\p{Script=Cyrillic}/u.test(x));
}

async function mapFor(
  project: Project,
  analysis: ReportAnalysis,
  language: Language,
): Promise<MapImage | null> {
  const { position } = project.site;
  if (!position || !project.report.sections.sitePlan || usePreferences.getState().map === 'none')
    return null;
  const { renderMapImage } = await import('../../map/mapImage');
  const at = (d: number, a: number) => {
    const { x, y } = polarToXY(d, a);
    return toLonLat(position, x, y);
  };
  const labels = [
    ...project.installations
      .filter((i) => i.enabled)
      .map((i, k) => ({ position: at(i.distanceM, i.positionAzimuthDeg), text: String(k + 1) })),
    ...project.controlPoints.map((p, k) => ({
      position: at(p.distanceM, p.azimuthDeg),
      text: `${translate(language, 'cp.short')} ${k + 1}`,
    })),
  ];
  const radius = Math.max(
    analysis.zones.restrictionZone.maxDistanceM,
    ...project.controlPoints.map((p) => p.distanceM),
  );
  return renderMapImage(
    position,
    zoneCollection(position, analysis.zones),
    radius,
    labels,
    language === 'ru' ? 'м' : 'm',
  );
}

function History({ project }: { project: Project }) {
  const { t, language } = useT();
  const documents = useLive(() =>
    db.documents.where('projectId').equals(project.id).reverse().sortBy('createdAt'),
  );
  const [current, setCurrent] = useState('');
  useEffect(() => {
    let active = true;
    checksum(project).then((c) => {
      if (active) setCurrent(c);
    }, showError);
    return () => {
      active = false;
    };
  }, [project]);
  return (
    <Fieldset legend={t('doc.history')}>
      {!documents || documents.length === 0 ? (
        <Empty>{t('doc.historyEmpty')}</Empty>
      ) : (
        <Table>
          <Table.Tbody>
            {documents.map((d) => (
              <Table.Tr key={d.id}>
                <Table.Td>{d.fileName}</Table.Td>
                <Table.Td>{formatDateTime(d.createdAt, language)}</Table.Td>
                <Table.Td>{t(d.inputChecksum === current ? 'doc.same' : 'doc.changed')}</Table.Td>
                <Table.Td>
                  <Group gap="xs">
                    <Button
                      size="compact-sm"
                      variant="default"
                      onClick={() =>
                        saveFile(new Blob([d.data], { type: MIME[d.format] }), d.fileName)
                      }
                    >
                      {t('doc.download')}
                    </Button>
                    <Button
                      size="compact-sm"
                      variant="light"
                      color="red"
                      onClick={() => void db.documents.delete(d.id).catch(showError)}
                    >
                      {t('common.delete')}
                    </Button>
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </Fieldset>
  );
}

export function DocumentPage({ project }: { project: Project }) {
  const { t, language: ui } = useT();
  const [language, setLanguage] = useState<Language>(ui);
  const [prepared, setPrepared] = useState<{ model: ReportModel; project: Project } | null>(null);
  const [busy, setBusy] = useState<'prepare' | 'docx' | 'pdf' | null>(null);
  const { run, running } = useResults();
  const { updateReport } = projectStore.getState();
  const { sections, company, city, registration, projectManager, leadEngineer, director } =
    project.report;

  const during = async (what: NonNullable<typeof busy>, action: () => Promise<void>) => {
    setBusy(what);
    try {
      await action();
    } catch (e) {
      showError(e);
    } finally {
      setBusy(null);
    }
  };
  const prepare = () =>
    during('prepare', async () => {
      const analysis = await run(project, { kind: 'report' });
      if (!analysis) return;
      const map = await mapFor(project, analysis, language).catch((e: unknown) => {
        console.warn('Site plan map:', e);
        useToasts.getState().show('doc.noMap');
        return null;
      });
      const profile = profileOf(project);
      setPrepared({
        project,
        model: buildReport({
          project,
          analysis,
          profile,
          language,
          year: new Date().getFullYear(),
          map,
        }),
      });
    });
  const save = (format: StoredDocument['format']) =>
    during(format, async () => {
      if (!prepared) return;
      const { model, project: source } = prepared;
      const blob = await writeDocument(model, format);
      const date = new Date();
      const label = translate(model.language, 'title');
      const fileName = `${safeFileName(`${label} - ${source.site.name} - ${date.toISOString().slice(0, 10)}`, label)}.${format}`;
      saveFile(blob, fileName);
      await db.documents.put({
        id: newId(),
        projectId: source.id,
        fileName,
        createdAt: date.toISOString(),
        language: model.language,
        format,
        normProfile: source.calculation.normProfileId,
        engineVersion: ENGINE_VERSION,
        inputChecksum: await checksum(source),
        data: await blob.arrayBuffer(),
      });
    });
  const outdated =
    prepared !== null && (prepared.project !== project || prepared.model.language !== language);
  return (
    <Stack>
      <SimpleGrid cols={{ base: 1, md: 2 }}>
        <Fieldset legend={t('doc.sections')}>
          {language === 'ru' && profileOf(project).report === 'us' ? (
            <Alert mb="xs">{t('doc.usEnglish')}</Alert>
          ) : null}
          <Stack gap="xs">
            {(Object.keys(sections) as (keyof typeof sections)[]).map((k) => (
              <Checkbox
                key={k}
                label={t(`sec.${k}`)}
                checked={sections[k]}
                onChange={(e) =>
                  updateReport({ sections: { ...sections, [k]: e.currentTarget.checked } })
                }
              />
            ))}
          </Stack>
        </Fieldset>
        <Fieldset legend={t('doc.sign')}>
          <SignatoryFields
            value={{ company, city, registration, projectManager, leadEngineer, director }}
            onChange={updateReport}
          />
        </Fieldset>
      </SimpleGrid>
      <Group>
        <SegmentedControl
          aria-label={t('doc.language')}
          value={language}
          onChange={(v) => setLanguage(v as Language)}
          data={[
            { value: 'ru', label: 'Русский' },
            { value: 'en', label: 'English' },
          ]}
        />
        <Button onClick={() => void prepare()} loading={busy === 'prepare'}>
          {t('doc.prepare')}
        </Button>
        <Button
          variant="default"
          disabled={!prepared || outdated || busy !== null}
          loading={busy === 'docx'}
          onClick={() => void save('docx')}
        >
          {t('doc.docx')}
        </Button>
        <Button
          variant="default"
          disabled={!prepared || outdated || busy !== null}
          loading={busy === 'pdf'}
          onClick={() => void save('pdf')}
        >
          {t('doc.pdf')}
        </Button>
      </Group>
      {project.site.position || !sections.sitePlan ? null : (
        <Text size="sm" c="dimmed">
          {t('doc.noPosition')}
        </Text>
      )}
      {running?.kind === 'report' ? (
        <Progress value={running.progress * 100} aria-label={t('doc.prepare')} />
      ) : null}
      {language === 'en' && hasCyrillic(project) ? (
        <Alert color="yellow">{t('doc.cyrillic')}</Alert>
      ) : null}
      {outdated ? <Alert color="yellow">{t('doc.outdated')}</Alert> : null}
      <History project={project} />
      {prepared ? (
        <>
          <Title order={2} size="h3">
            {t('doc.preview')}
          </Title>
          <ReportView model={prepared.model} />
        </>
      ) : busy === 'prepare' ? (
        <Loader />
      ) : null}
    </Stack>
  );
}
