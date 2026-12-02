import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createApp } from './server/app';

async function main() {
  const { app, authConfig, isProd, host } = createApp();

  if (!isProd) {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) res.sendFile(indexPath);
      else res.status(404).send('Build output not found. Run npm run build.');
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, host, () => {
    console.log(`Close AI server listening on http://${host}:${port}`);
    console.log(
      authConfig.required
        ? `Login: ON (Supabase Auth, per-user data${authConfig.allowedEmails.length ? `, invite-only: ${authConfig.allowedEmails.length} e-mail(s)` : ', open sign-up'})`
        : 'Login: OFF (local-only mode, loopback interface)'
    );
  });
}

main();
