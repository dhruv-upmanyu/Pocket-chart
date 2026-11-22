/** Development: API and Vite (with hot reload) on one localhost port. Restart after editing server files. */
import { createServer } from 'node:http';
import { createServer as createVite } from 'vite';
import { createApp } from './app.ts';
import { loadConfig, ROOT } from './config.ts';

const port = Number(process.env.PORT) || 5173;

// Patterns are anchored to the project, whose own path may contain ".local", spaces or brackets
const root = ROOT.replace(/\\/g, '/').replace(/[()[\]{}*?!+@|^$]/g, '\\$&');

async function main() {
  const server = createServer();
  // Take the port first: a second copy must fail before it touches the database files
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, 'localhost', resolve);
  });

  const app = await createApp(loadConfig());
  const vite = await createVite({
    root: ROOT,
    appType: 'spa',
    server: {
      middlewareMode: true,
      hmr: { server },
      watch: { ignored: [`${root}/.data/**`, `${root}/*.local/**`, `${root}/server/**`] },
      // Vite serves project files: never the database, secrets or backups
      fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '*.local', '**/.git/**', `${root}/.data/**`, `${root}/*.local/**`] }
    }
  });
  server.on('request', (req, res) => {
    // Refuse other host names, so a website cannot point its own domain at this port (DNS rebinding)
    if (!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(req.headers.host ?? '')) {
      res.writeHead(403).end();
      return;
    }
    if (!app.handle(req, res)) vite.middlewares(req, res);
  });

  console.log(`\n  MedScribe: http://localhost:${port}   (database: ${app.db.kind === 'local' ? '.data/ on this computer' : 'Postgres'})\n`);

  if (process.argv.includes('--open') && process.platform === 'win32') {
    const { spawn } = await import('node:child_process');
    spawn('cmd', ['/c', 'start', '', `http://localhost:${port}`], { stdio: 'ignore', detached: true }).unref();
  } else if (process.argv.includes('--open')) {
    const { spawn } = await import('node:child_process');
    spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [`http://localhost:${port}`], { stdio: 'ignore' }).on('error', () => undefined);
  }

  const stop = () => {
    server.closeAllConnections();
    server.close();
    void Promise.all([vite.close(), app.close()]).finally(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((e: Error & { code?: string }) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is in use. Stop the other copy, or set PORT to another number.` : e.message);
  process.exit(1);
});
