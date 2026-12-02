// Levanta el front (ng serve) para `npm run start:both`.
// - Avisa claramente cuando está listo y en qué URL.
// - Si se cae al arrancar, lo muestra en el log y reintenta (en Windows ng serve a veces
//   muere con 3221226356 = 0xC0000374, un crash nativo de Node/esbuild que no es un error del código).
const { spawn } = require('child_process');
const path = require('path');

const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 3000;
const spaDir = path.join(__dirname, '..', 'spa');
// Argumentos extra se pasan a ng serve (ej: node scripts/start-spa.js --port 4500)
const extraArgs = process.argv.slice(2);
const command = ['npm run start', ...(extraArgs.length ? ['--', ...extraArgs] : [])].join(' ');

const red = text => `\x1b[31m${text}\x1b[0m`;
const green = text => `\x1b[32m${text}\x1b[0m`;

const KNOWN_CODES = {
  3221226356: 'crash nativo de Node (0xC0000374, heap corruption), suele ser intermitente',
  3221225477: 'crash nativo de Node (0xC0000005, access violation)',
  134: 'Node se quedó sin memoria',
};

let child = null;
let stopping = false;

const start = attempt => {
  let ready = false;
  child = spawn(command, { cwd: spaDir, shell: true, env: { ...process.env, FORCE_COLOR: '1' } });

  const forward = (chunk, stream) => {
    const text = chunk.toString();
    stream.write(text);
    // Sin los códigos de color: el puerto lo decide ng serve (angular.json o --port), no está en duro
    const match = !ready && text.replace(/\x1b\[[0-9;]*m/g, '').match(/Local:\s+(http\S+)/);
    if (match) {
      ready = true;
      console.log(green(`\n✔ SPA lista en ${match[1]}\n`));
    }
  };
  child.stdout.on('data', chunk => forward(chunk, process.stdout));
  child.stderr.on('data', chunk => forward(chunk, process.stderr));

  child.on('exit', code => {
    if (stopping) return;
    const reason = KNOWN_CODES[code] ? ` — ${KNOWN_CODES[code]}` : '';
    console.error(red(`\n✖ El front (SPA) ${ready ? 'se cayó' : 'no se pudo levantar'}: salió con código ${code}${reason}`));
    if (attempt < MAX_ATTEMPTS) {
      console.error(red(`  Reintentando (${attempt + 1}/${MAX_ATTEMPTS}) en ${RETRY_DELAY_MS / 1000}s...\n`));
      setTimeout(() => start(attempt + 1), RETRY_DELAY_MS);
    } else {
      console.error(red(`  No se levantó después de ${MAX_ATTEMPTS} intentos. Para ver el error: cd spa && npm run start\n`));
      process.exit(code || 1);
    }
  });
};

const stop = () => {
  stopping = true;
  child?.kill();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

start(1);
