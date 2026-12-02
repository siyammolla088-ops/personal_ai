/**
 * Close AI — Example Node.js Custom Tool & Agent Backend Server
 * Deploy on Railway, Render, Fly.io, AWS EC2/Lambda, or your own VPS,
 * then register its URL in Close AI -> Settings -> Tools & Agents (or Providers).
 */
import express from 'express';

const app = express();
app.use(express.json());

const AUTH_TOKEN = process.env.TOOL_SERVER_TOKEN || '';

app.use((req, res, next) => {
  if (AUTH_TOKEN && req.headers.authorization !== `Bearer ${AUTH_TOKEN}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'closeai-node-tool-server' });
});

// Example Custom Tool: Query database / inventory / internal API
app.post('/tools/query-metrics', async (req, res) => {
  const { query, limit = 10 } = req.body ?? {};
  res.json({
    ok: true,
    query,
    limit,
    timestamp: new Date().toISOString(),
    rows: [
      { metric: 'api_requests_per_min', value: 420 },
      { metric: 'avg_latency_ms', value: 118 },
    ],
  });
});

app.listen(4001, () => {
  console.log('Close AI Node tool server listening on port 4001');
});
