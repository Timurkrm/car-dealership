import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export const cityBounds = '41.8,44.95,42.11,45.12';
export const cityQuery =
  '?view=split&bbox=' +
  cityBounds +
  '&mapLat=45.0308&mapLng=41.9615&mapZoom=11.2';

// Private positions are fictional. Each public marker is an independent meeting landmark.
const landmarks = {
  cosmos: {
    place: 'мегацентр «Космос», ул. Доваторцев, 75А',
    privatePosition: [44.99833, 41.92421],
    marker: [44.997478, 41.923153],
  },
  park: {
    place: 'парк Победы, вход со стороны ул. Шпаковской, 111',
    privatePosition: [45.0195, 41.92504],
    marker: [45.020623, 41.926345],
  },
  triumph: {
    place: 'ТЦ «Триумф», ул. Бруснева, 11Б',
    privatePosition: [45.06342, 41.93309],
    marker: [45.06405, 41.9313],
  },
  station: {
    place: 'железнодорожный вокзал Ставрополя, ул. Вокзальная',
    privatePosition: [45.05462, 41.99877],
    marker: [45.055411, 41.99986],
  },
  theatre: {
    place: 'Ставропольский театр драмы имени М. Ю. Лермонтова, пл. Ленина, 1А',
    privatePosition: [45.04394, 41.96423],
    marker: [45.04315, 41.96562],
  },
};

export function meetingPoint(key) {
  const { place, privatePosition, marker } = landmarks[key];
  return {
    place,
    coordinates: {
      countryCode: 'RU',
      region: 'Ставропольский край',
      city: 'Ставрополь',
      latitude: privatePosition[0],
      longitude: privatePosition[1],
      publicPoint: { latitude: marker[0], longitude: marker[1] },
    },
  };
}

const examples = [
  {
    photo: 'golf',
    author: 'Alexander Migl',
    title: 'Volkswagen Golf VIII 1.4 TSI',
    catalog: 5,
    year: 2020,
    mileageKm: 72600,
    color: 'BLACK',
    driveType: 'FWD',
    amountMinor: '189000000',
    detail:
      'Пятидверный хэтчбек с бензиновым турбомотором. В комплекте два ключа и зимние колёса.',
    landmark: 'cosmos',
  },
  {
    photo: 'corolla',
    author: 'Ghostofakina',
    title: 'Toyota Corolla SE 2.0',
    catalog: 6,
    year: 2020,
    mileageKm: 83400,
    color: 'BLUE',
    driveType: 'FWD',
    amountMinor: '206000000',
    detail:
      'Синий седан с двухлитровым двигателем и вариатором. Есть камера заднего вида. Осмотр удобнее в выходные.',
    landmark: 'park',
  },
  {
    photo: 'mercedes',
    author: 'Tokumeigakarinoaoshima',
    title: 'Mercedes-Benz C 200 Avantgarde',
    catalog: 3,
    year: 2022,
    mileageKm: 39500,
    color: 'WHITE',
    driveType: 'RWD',
    amountMinor: '448000000',
    detail:
      'Белый седан поколения W206 с задним приводом. Сохранились документы по обслуживанию. Возможна проверка в сервисе.',
    landmark: 'triumph',
  },
  {
    photo: 'audi',
    author: 'Vauxford',
    title: 'Audi A4 40 TDI quattro S line',
    catalog: 4,
    year: 2019,
    mileageKm: 112300,
    color: 'BLACK',
    driveType: 'AWD',
    amountMinor: '268000000',
    detail:
      'Полноприводный седан с двухлитровым дизелем и коробкой S tronic. Основной пробег по трассе. Есть второй комплект шин.',
    landmark: 'station',
  },
  {
    photo: 'bmw',
    author: 'Alexander-93',
    title: 'BMW 520i G60',
    catalog: 2,
    year: 2024,
    mileageKm: 18400,
    color: 'WHITE',
    driveType: 'RWD',
    amountMinor: '599000000',
    detail:
      'Заднеприводный седан с автоматической коробкой передач. Пройдено первое ТО. Покажу днём по предварительной договорённости.',
    landmark: 'theatre',
  },
];

export const cars = examples.map((car) => ({
  photo: car.photo,
  input: {
    vehicle: {
      modelId: '20000000-0000-4000-8000-00000000000' + car.catalog,
      generationId: '30000000-0000-4000-8000-00000000000' + car.catalog,
      year: car.year,
      mileageKm: car.mileageKm,
      color: car.color,
      driveType: car.driveType,
      bodyType: car.photo === 'golf' ? 'HATCHBACK' : 'SEDAN',
      fuelType: car.photo === 'audi' ? 'DIESEL' : 'PETROL',
      transmission: 'AUTOMATIC',
      condition: 'USED',
    },
    listing: {
      title: car.title,
      description: [
        car.detail,
        'Ориентир для встречи — ' +
          landmarks[car.landmark].place +
          '. Точное место согласуем в чате.',
        'Учебное объявление. Фотография иллюстрирует модель.',
        'Фото © ' +
          car.author +
          ', Wikimedia Commons, CC BY-SA 4.0. Уменьшено и преобразовано в WebP.',
      ].join('\n\n'),
      price: { amountMinor: car.amountMinor, currency: 'RUB' },
    },
    location: meetingPoint(car.landmark).coordinates,
  },
}));

// Stand-only storage. Only prepared, re-encoded variants are served over HTTP.
export function localPhotos(processor, origin) {
  const assets = new Map();
  const urls = new Map();
  return {
    assets,
    async head(key) {
      const url = urls.get(key);
      const bytes = url && assets.get(new URL(url).pathname);
      return bytes ? { size: bytes.length, etag: key } : null;
    },
    async readBounded(key, max, etag) {
      const url = urls.get(key);
      const bytes = url && assets.get(new URL(url).pathname);
      if (!bytes || bytes.length > max || etag !== key)
        throw new Error('Photo unavailable');
      return bytes;
    },
    async readUrl(key) {
      return urls.get(key) ?? origin + '/course-car.svg';
    },
    async attach(source, listingId, photo) {
      const file = new URL('./photos/' + photo + '.webp', import.meta.url);
      const image = await processor.process(await readFile(file));
      const id = randomUUID();
      await source.transaction(async (manager) => {
        await manager.query(
          "INSERT INTO listing_media(id,listing_id,storage_key,sort_order,is_primary,status,width,height) VALUES ($1,$2,$3,0,true,'READY',$4,$5)",
          [
            id,
            listingId,
            'media/' + id + '/source/demo',
            image.width,
            image.height,
          ],
        );
        for (const v of image.variants) {
          const key = 'media/' + id + '/variants/demo/' + v.kind + '.webp';
          await manager.query(
            'INSERT INTO listing_media_variants(media_id,kind,storage_key,width,height,size) VALUES ($1,$2,$3,$4,$5,$6)',
            [id, v.kind, key, v.width, v.height, v.size],
          );
          const path = '/course-photos/' + photo + '/' + v.kind + '.webp';
          assets.set(path, v.bytes);
          urls.set(key, origin + path);
        }
      });
    },
  };
}
