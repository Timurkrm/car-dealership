import { randomUUID } from 'node:crypto';
import { meetingPoint } from './stavropol.mjs';

// These catalog additions and the second seller live only in the in-memory demo.
export async function prepareParts(manager, load) {
  const { seedPartCatalog } = load(
    './src/modules/parts/infrastructure/persistence/catalog.seed',
  );
  await seedPartCatalog(manager);
  const sellerId = randomUUID();
  await manager.query(
    "INSERT INTO users (id,email_normalized,display_name,status) VALUES ($1,'parts@example.test','Запчасти Ставрополь','ACTIVE')",
    [sellerId],
  );
  await manager.query(
    "INSERT INTO user_roles(user_id,role) VALUES ($1,'USER')",
    [sellerId],
  );
  await manager.query(
    "INSERT INTO part_brands(name,slug) VALUES ('NGK','ngk'), ('EBC Brakes','ebc')",
  );
  const [nissan] = await manager.query(
    "INSERT INTO vehicle_makes(name,slug) VALUES ('Nissan','nissan') RETURNING id",
  );
  const [primera] = await manager.query(
    "INSERT INTO vehicle_models(make_id,name,slug) VALUES ($1,'Primera','primera') RETURNING id",
    [nissan.id],
  );
  const [golf] = await manager.query(
    "SELECT m.id FROM vehicle_models m JOIN vehicle_makes b ON b.id=m.make_id WHERE b.slug='volkswagen' AND m.slug='golf'",
  );
  await manager.query(
    "INSERT INTO vehicle_generations(model_id,name,start_year,end_year) VALUES ($1,'P11',1996,2002), ($2,'IV',1997,2006)",
    [primera.id, golf.id],
  );

  const categories = new Map();
  for (const [slug, name] of Object.entries({
    engine: 'Двигатель',
    brakes: 'Тормозная система',
    suspension: 'Подвеска',
    transmission: 'Трансмиссия',
    body: 'Кузов',
    electronics: 'Электрика',
    interior: 'Салон',
    'wheels-tires': 'Колёса и шины',
    lighting: 'Освещение',
    exhaust: 'Выхлопная система',
    other: 'Прочее',
    'brake-pads': 'Тормозные колодки',
    'brake-discs': 'Тормозные диски',
  })) {
    const category = await manager.findOneByOrFail('PartCategory', { slug });
    await manager.update('PartCategory', category.id, { name });
    categories.set(slug, category.id);
  }
  const brands = new Map(
    (await manager.find('PartBrand')).map((b) => [b.slug, b.id]),
  );
  const scopes = new Map();
  for (const row of await manager.query(
    `SELECT g.id, g.model_id, g.name, m.slug FROM vehicle_generations g JOIN vehicle_models m ON m.id=g.model_id`,
  )) {
    scopes.set(row.slug + '/' + row.name, {
      modelId: row.model_id,
      generationId: row.id,
    });
  }
  return offers.map((offer) => {
    const location = meetingPoint(offer.landmark);
    const vehicle = offer.scope && scopes.get(offer.scope);
    if (offer.scope && !vehicle)
      throw new Error('Missing fitment for ' + offer.scope);
    return {
      photo: offer.photo,
      input: {
        part: {
          name: offer.name,
          categoryId: categories.get(offer.category),
          brandId: offer.brand ? brands.get(offer.brand) : null,
          condition: 'NEW',
          manufacturerPartNumber: offer.number,
          fitment: vehicle
            ? { mode: 'VEHICLE_SPECIFIC', vehicles: [vehicle] }
            : { mode: 'UNIVERSAL', vehicles: [] },
        },
        listing: {
          title: offer.title,
          price: { amountMinor: offer.amountMinor, currency: 'RUB' },
          description: [
            offer.detail,
            'Самовывоз в Ставрополе. Ориентир — ' +
              location.place +
              '. Время встречи согласуем в чате.',
            'Учебное объявление. Фото для примера. Перед покупкой сверьте маркировку и применимость.',
            'Фото © ' +
              offer.author +
              ', Wikimedia Commons, CC BY-SA ' +
              offer.license +
              '. Адаптировано для WebP.',
          ].join('\n\n'),
        },
        quantityAvailable: offer.quantity,
        location: location.coordinates,
      },
    };
  });
}

const offers = [
  {
    photo: 'fuses',
    author: 'M.Minderhoud',
    license: '3.0',
    category: 'electronics',
    title: 'Набор ножевых предохранителей, 10 шт.',
    name: 'Ножевые предохранители',
    quantity: 6,
    amountMinor: '35000',
    landmark: 'triumph',
    detail:
      'В наборе десять предохранителей разного номинала. Стандартный размер, не mini. Цена за один набор.',
  },
  {
    photo: 'h4',
    author: 'K.Szonja',
    license: '4.0',
    category: 'lighting',
    title: 'Галогенные лампы H4, комплект из двух штук',
    name: 'Лампы головного света H4',
    quantity: 3,
    amountMinor: '120000',
    landmark: 'park',
    detail:
      'Две лампы под цоколь H4 для фар ближнего и дальнего света. Продаю парой, цена за комплект.',
  },
  {
    photo: 'plug',
    author: 'Slcreza',
    license: '4.0',
    category: 'engine',
    brand: 'ngk',
    number: 'BKR6E',
    scope: 'golf/IV',
    title: 'Свеча зажигания NGK BKR6E для Volkswagen Golf IV',
    name: 'Свеча зажигания BKR6E',
    quantity: 8,
    amountMinor: '54000',
    landmark: 'theatre',
    detail:
      'Свечи для версии Golf IV 1.8T с двигателем AUQ. Можно забрать поштучно или комплектом по четыре. Цена за одну свечу.',
  },
  {
    photo: 'filter',
    author: 'Schumi4ever',
    license: '4.0',
    category: 'engine',
    brand: 'bosch',
    number: '0986452023',
    scope: 'primera/P11',
    title: 'Масляный фильтр Bosch P 2023 для Nissan Primera P11',
    name: 'Масляный фильтр P 2023',
    quantity: 2,
    amountMinor: '87000',
    landmark: 'station',
    detail:
      'Масляный фильтр в заводской коробке. На упаковке указан артикул 0 986 452 023. Цена за один фильтр.',
  },
  {
    photo: 'pads',
    author: 'Treemonster86',
    license: '3.0',
    category: 'brake-pads',
    brand: 'ebc',
    number: 'DP32290C',
    scope: 'a4/B9',
    title: 'Передние колодки EBC Redstuff для Audi A4 B9',
    name: 'Передние тормозные колодки Redstuff',
    quantity: 1,
    amountMinor: '1250000',
    landmark: 'cosmos',
    detail:
      'Комплект колодок на переднюю ось. Цена указана за комплект. Для Audi A4 B9 есть несколько вариантов суппортов, уточните артикул по каталогу.',
  },
];
