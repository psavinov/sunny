import type { Language } from '../../i18n/format';

export type HelpTopic = 'start' | 'angles' | 'method' | 'limits' | 'files' | 'delphi';
export interface HelpSection {
  id: HelpTopic;
  title: string;
  text: string[];
}

export const HELP: Record<Language, HelpSection[]> = {
  ru: [
    {
      id: 'start',
      title: 'Порядок работы',
      text: [
        'Создайте проект и заполните сведения об объекте. Задайте центр объекта на карте, по адресу или координатами.',
        'Добавьте антенны из каталога, укажите высоту, азимут, угол места, фидер и каналы.',
        'Выполните расчёт на вкладке «Расчёт», затем подготовьте и сохраните документ в формате DOCX или PDF.',
      ],
    },
    {
      id: 'angles',
      title: 'Углы и координаты',
      text: [
        'Азимут отсчитывается от севера по часовой стрелке. Угол места положителен вверх и отрицателен вниз.',
        'Горизонтальная ДН: 0° - направление излучения, углы растут по часовой стрелке. Вертикальная ДН: 0° - направление излучения, 90° - вверх, 270° - вниз.',
        'Положение антенны задаётся расстоянием и азимутом от центра объекта. Все высоты - от уровня земли в центре объекта; рельеф не учитывается.',
      ],
    },
    {
      id: 'method',
      title: 'Метод расчёта',
      text: [
        'Напряжённость поля каждого канала: E = 1,3·√(30·P·G·η)·F(φ)·F(θ)/r. Плотность потока мощности: S = E²/3,77 мкВт/см².',
        'Вклады каналов складываются как доли от ПДУ своего диапазона. Граница зоны проходит там, где сумма равна 1.',
        'СЗЗ определяется на высоте 2 м, ЗОЗ - по наибольшему уровню на высотах более 2 м, БОЗ - это весь объём с превышением ПДУ.',
      ],
    },
    {
      id: 'limits',
      title: 'Ограничения',
      text: [
        'Методика предназначена для дальней зоны и частот 27-2400 МГц. Для апертурных антенн (параболических, рупорных) и точек вблизи антенны результат приблизительный; программа предупреждает об этом.',
        'Встроенные антенны перенесены из программы Delphi и не подтверждены документами производителей. У трёх из них усиление 47 дБи - заглушка: проверьте его до расчёта.',
        'Перед выпуском документа проверьте, что действуют указанные в нём нормы.',
      ],
    },
    {
      id: 'files',
      title: 'Файлы и хранение',
      text: [
        'Сервера у программы нет: проекты, антенны и документы хранятся в этом браузере. Очистка данных браузера удалит их, поэтому сохраняйте проекты в файлы.',
        'Можно открыть файлы .sunny.json, проекты Delphi .kmp, антенны .ant и MSI/Planet (.msi, .pln).',
        'В интернет отправляются только запросы карты, текст поиска адреса после нажатия кнопки «Найти», а при загрузке зданий - координаты центра и радиус зоны.',
      ],
    },
    {
      id: 'delphi',
      title: 'Отличия от программы Delphi',
      text: [
        'Без наклона антенн результаты совпадают с формулой Delphi. Исправлены ошибки: учёт отключённых каналов, наклон при отсчёте азимута по часовой стрелке, норма для телевидения, азимут контрольных точек.',
        'Вместо растрового плана используется карта. КСВ меньше 1 при импорте заменяется на 1.',
      ],
    },
  ],
  en: [
    {
      id: 'start',
      title: 'Getting started',
      text: [
        'Create a project and fill in the facility details. Set the facility centre on the map, by address or by coordinates.',
        'Add antennas from the catalogue and enter the height, azimuth, tilt, feeder and channels.',
        'Run the calculation on the Calculation tab, then prepare the document and save it as DOCX or PDF.',
      ],
    },
    {
      id: 'angles',
      title: 'Angles and coordinates',
      text: [
        'Azimuth is measured clockwise from north. Tilt is positive up and negative down.',
        'Horizontal pattern: 0° is the direction of radiation and angles grow clockwise. Vertical pattern: 0° is the direction of radiation, 90° is up and 270° is down.',
        'An antenna is placed by its distance and azimuth from the facility centre. All heights are above ground level at the centre; terrain is not taken into account.',
      ],
    },
    {
      id: 'method',
      title: 'Calculation method',
      text: [
        'Field strength of each channel: E = 1.3·√(30·P·G·η)·F(φ)·F(θ)/r. Power density: S = E²/3.77 µW/cm².',
        'Channels are added as fractions of the limit for their band. The boundary of a zone is where the sum equals 1.',
        'The SPZ is determined at a height of 2 m, the RDZ from the highest level above 2 m, and the BHZ is the whole volume above the limit.',
      ],
    },
    {
      id: 'limits',
      title: 'Limitations',
      text: [
        'The method is intended for the far zone and for 27-2400 MHz. For aperture antennas (parabolic, horn) and for points close to an antenna the result is approximate; the application warns about this.',
        'The built-in antennas come from the Delphi program and are not confirmed by manufacturer documents. Three of them have a placeholder gain of 47 dBi: check it before you calculate.',
        'Before you issue a document, check that the limits it uses are in force.',
      ],
    },
    {
      id: 'files',
      title: 'Files and storage',
      text: [
        'The application has no server: projects, antennas and documents are stored in this browser. Clearing browser data deletes them, so save your projects to files.',
        'You can open .sunny.json files, Delphi .kmp projects, .ant antennas and MSI/Planet files (.msi, .pln).',
        'Only map requests, the address text after you press Find, and the centre coordinates and zone radius when you load buildings are sent over the internet.',
      ],
    },
    {
      id: 'delphi',
      title: 'Differences from the Delphi program',
      text: [
        'Without antenna tilt the results are equal to the Delphi formula. These errors are corrected: disabled channels, tilt with clockwise azimuths, the television limit, and the azimuth of control points.',
        'A map is used instead of a bitmap plan. A VSWR below 1 is replaced by 1 on import.',
      ],
    },
  ],
};

/** Newest first. Add an entry when the version in package.json changes. */
export const CHANGES: Record<Language, { version: string; text: string }[]> = {
  ru: [{ version: '0.1.0', text: 'Первая версия в браузере.' }],
  en: [{ version: '0.1.0', text: 'First browser version.' }],
};
