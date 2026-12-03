import { readFile, writeFile } from 'node:fs/promises';

const configPath = new URL('../dist/logiflow/browser/runtime-config.js', import.meta.url);
const token = process.env.MAPBOX_ACCESS_TOKEN?.trim();

if (!token) {
  console.info('MAPBOX_ACCESS_TOKEN is not set; keeping the runtime Mapbox token empty.');
  process.exit(0);
}

if (!token.startsWith('pk.')) {
  throw new Error('MAPBOX_ACCESS_TOKEN must be a Mapbox public token beginning with "pk.".');
}

const runtimeConfig = await readFile(configPath, 'utf8');
const updatedConfig = runtimeConfig.replace(
  /mapboxAccessToken:\s*(['"])(.*?)\1/,
  `mapboxAccessToken: ${JSON.stringify(token)}`,
);

if (updatedConfig === runtimeConfig) {
  throw new Error(`Could not find mapboxAccessToken in ${configPath.pathname}`);
}

await writeFile(configPath, updatedConfig, 'utf8');
console.info('Injected MAPBOX_ACCESS_TOKEN into the generated runtime config.');
