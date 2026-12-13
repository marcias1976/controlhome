// Składa integrację Home Assistanta: kopiuje zbudowaną aplikację (dist/) do
// custom_components/controlhome/frontend/ i wpisuje wersję z package.json do manifestu.
//   npm run package
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const dist = root + 'dist', target = root + 'custom_components/controlhome/frontend';
if (!existsSync(dist + '/index.html')) { console.error('Brak dist/ — najpierw npm run build'); process.exit(1); }
rmSync(target, { recursive: true, force: true });
cpSync(dist, target, { recursive: true, filter: src => !src.endsWith('.map') });

const { version } = JSON.parse(readFileSync(root + 'package.json', 'utf8'));
const manifestPath = root + 'custom_components/controlhome/manifest.json';
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
manifest.version = version;
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(`Integracja gotowa: custom_components/controlhome (wersja ${version})`);
