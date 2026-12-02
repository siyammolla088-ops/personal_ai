// Entry bundled into the Vercel serverless function (see scripts/build-vercel.mjs).
import { createApp } from './app';

const { app } = createApp();
export default app;
