import { readFile } from 'node:fs/promises';

const street = (kind, color, width) => ({
  id: kind,
  type: 'line',
  source: 'city',
  minzoom: 9,
  filter: ['==', ['get', 'kind'], kind],
  paint: {
    'line-color': color,
    'line-width': [
      'interpolate',
      ['linear'],
      ['zoom'],
      9,
      0.3,
      12,
      width,
      16,
      width * 3,
    ],
  },
  layout: { 'line-cap': 'round', 'line-join': 'round' },
});

export async function localMap(origin) {
  const sources = {};
  const files = new Map();
  for (const [name, file] of [
    ['world', 'land'],
    ['land', 'region'],
    ['city', 'stavropol'],
  ]) {
    const path = '/course-' + file + '.geojson';
    files.set(
      path,
      await readFile(new URL('./' + file + '.geojson', import.meta.url)),
    );
    sources[name] = { type: 'geojson', data: origin + path };
  }
  sources.city.attribution =
    '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>';
  const style = {
    version: 8,
    sources,
    layers: [
      {
        id: 'sea',
        type: 'background',
        paint: { 'background-color': '#bad7ed' },
      },
      {
        id: 'world',
        type: 'fill',
        source: 'world',
        paint: { 'fill-color': '#edece8' },
      },
      {
        id: 'land',
        type: 'fill',
        source: 'land',
        paint: { 'fill-color': '#e4eddd', 'fill-outline-color': '#819580' },
      },
      {
        id: 'borders',
        type: 'line',
        source: 'land',
        paint: { 'line-color': '#94ad99', 'line-width': 1.5 },
      },
      {
        id: 'green',
        type: 'fill',
        source: 'city',
        minzoom: 8,
        filter: ['==', ['get', 'kind'], 'park'],
        paint: { 'fill-color': '#bcdaba' },
      },
      {
        id: 'water',
        type: 'fill',
        source: 'city',
        minzoom: 8,
        filter: ['==', ['get', 'kind'], 'water'],
        paint: { 'fill-color': '#a7d4ee' },
      },
      street('local', '#ffffff', 1.25),
      street('middle', '#fffaf6', 2.45),
      street('major', '#efbc72', 3),
      {
        id: 'streets',
        type: 'symbol',
        source: 'city',
        minzoom: 10,
        filter: ['==', ['get', 'kind'], 'label'],
        layout: {
          'symbol-placement': 'line',
          'text-field': ['get', 'street'],
          'text-size': 12,
          'symbol-spacing': 400,
          'text-padding': 10,
        },
        paint: {
          'text-color': '#4d515b',
          'text-halo-color': '#fff',
          'text-halo-width': 1.6,
        },
      },
    ],
  };
  return { style, files };
}
