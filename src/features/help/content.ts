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
        'Положение антенны задаётся расстоянием и азимутом от центра объекта. Все высоты - от уровня земли в центре объекта; рельеф учитывается, если он загружен на вкладке «Объект».',
      ],
    },
    {
      id: 'method',
      title: 'Метод расчёта',
      text: [
        'Напряжённость поля каждого канала: E = 1,3·√(30·P·G·η)·F(φ)·F(θ)/r. Плотность потока мощности: S = E²/3,77 мкВт/см².',
        'Вклады каналов складываются как доли от ПДУ своего диапазона. Граница зоны проходит там, где сумма равна 1.',
        'Нормы выбираются на вкладке «Расчёт»: Россия, FCC (США) или ICNIRP 2020. Для FCC английский отчёт составляется в порядке, принятом в США.',
        'СЗЗ определяется на высоте 2 м, ЗОЗ - по наибольшему уровню на высотах более 2 м, БОЗ - это весь объём с превышением ПДУ.',
      ],
    },
    {
      id: 'limits',
      title: 'Ограничения',
      text: [
        'Методика предназначена для частот 27-3000 МГц. Рядом с длинными антеннами применяется поправка для ближней зоны, если указан размер антенны. Для зеркальных антенн уровни в контрольных точках перед зеркалом считаются и по отдельной методике. Для остальных апертурных антенн результат приблизительный; программа предупреждает об этом.',
        'Встроенные антенны перенесены из программы Delphi и не подтверждены документами производителей. У трёх из них в Delphi были заглушка усиления 47 дБи, мощность вместо поля в горизонтальной диаграмме и испорченная вертикальная. Здесь усиление взято из файлов производителей, а вертикальная диаграмма - осторожная оценка. Для документа загрузите диаграммы производителя.',
        'Перед выпуском документа проверьте, что действуют указанные в нём нормы.',
      ],
    },
    {
      id: 'files',
      title: 'Файлы и хранение',
      text: [
        'Сервера у программы нет: проекты, антенны и документы хранятся в этом браузере. Очистка данных браузера удалит их, поэтому сохраняйте проекты в файлы.',
        'Кнопка «Сохранить всё» записывает все данные браузера в один файл. Можно открыть этот файл, файлы .sunny.json, проекты Delphi .kmp, антенны .ant и MSI/Planet (.msi, .pln).',
        'В интернет отправляются только запросы карты, текст поиска адреса после нажатия кнопки «Найти», а при загрузке зданий и рельефа - место объекта и радиус.',
      ],
    },
    {
      id: 'delphi',
      title: 'Отличия от программы Delphi',
      text: [
        'Без наклона антенн результаты совпадают с формулой Delphi. Исправлены ошибки: учёт отключённых каналов, наклон при отсчёте азимута по часовой стрелке, норма для телевидения, азимут контрольных точек. Для телевидения действует 3 В/м: исключение отменено в 2007 году.',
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
        'An antenna is placed by its distance and azimuth from the facility centre. All heights are above ground level at the centre; terrain is taken into account when it is loaded on the Facility tab.',
      ],
    },
    {
      id: 'method',
      title: 'Calculation method',
      text: [
        'Field strength of each channel: E = 1.3·√(30·P·G·η)·F(φ)·F(θ)/r. Power density: S = E²/3.77 µW/cm².',
        'Channels are added as fractions of the limit for their band. The boundary of a zone is where the sum equals 1.',
        'Choose the limits on the Calculation tab: Russia, FCC (USA) or ICNIRP 2020. For FCC, the English report follows the US order.',
        'The SPZ is determined at a height of 2 m, the RDZ from the highest level above 2 m, and the BHZ is the whole volume above the limit.',
      ],
    },
    {
      id: 'limits',
      title: 'Limitations',
      text: [
        'The method is intended for 27-3000 MHz. Close to long antennas a near zone correction is applied when the antenna size is given. For dishes, levels at control points in front of the dish are also calculated by a separate method. For other aperture antennas the result is approximate; the application warns about this.',
        'The built-in antennas come from the Delphi program and are not confirmed by manufacturer documents. In Delphi, three of them had a placeholder gain of 47 dBi, power instead of field in the horizontal pattern, and a damaged vertical pattern. Here the gain comes from manufacturer files and the vertical pattern is a cautious estimate. For a document, import the manufacturer patterns.',
        'Before you issue a document, check that the limits it uses are in force.',
      ],
    },
    {
      id: 'files',
      title: 'Files and storage',
      text: [
        'The application has no server: projects, antennas and documents are stored in this browser. Clearing browser data deletes them, so save your projects to files.',
        'Save everything writes all data of the browser to one file. You can open that file, .sunny.json files, Delphi .kmp projects, .ant antennas and MSI/Planet files (.msi, .pln).',
        'Only map requests, the address text after you press Find, and the place and radius when you load buildings or terrain are sent over the internet.',
      ],
    },
    {
      id: 'delphi',
      title: 'Differences from the Delphi program',
      text: [
        'Without antenna tilt the results are equal to the Delphi formula. These errors are corrected: disabled channels, tilt with clockwise azimuths, the television limit, and the azimuth of control points. The limit for television is 3 V/m: the exception was abolished in 2007.',
        'A map is used instead of a bitmap plan. A VSWR below 1 is replaced by 1 on import.',
      ],
    },
  ],
};

/** Newest first. Add an entry when the version in package.json changes. */
export const CHANGES: Record<Language, { version: string; text: string }[]> = {
  ru: [
    {
      version: '0.2.0',
      text: 'Здания, рельеф, 3D, сравнение вариантов, измерения, нормы FCC и ICNIRP, поправка для ближней зоны, исправленные встроенные антенны.',
    },
    { version: '0.1.0', text: 'Первая версия в браузере.' },
  ],
  en: [
    {
      version: '0.2.0',
      text: 'Buildings, terrain, 3D, comparison of variants, measurements, FCC and ICNIRP limits, near zone correction, repaired built-in antennas.',
    },
    { version: '0.1.0', text: 'First browser version.' },
  ],
};
