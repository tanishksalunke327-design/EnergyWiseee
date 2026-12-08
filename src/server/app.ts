import cors from 'cors';
import express, { type Express } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { createApiRouter } from './routes.ts';

export function createApiApp(): Express {
  const app = express();

  // Trust Cloud Run / Vercel / reverse proxy for Secure cookies & rate limiting
  app.set('trust proxy', 1);

  // Security headers (frameguard disabled for AI Studio preview iframe compatibility)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    })
  );

  // Strict CORS configuration (never wildcard with credentials)
  const vercelOrigin = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined;
  const allowedOrigins = new Set<string>(
    [
      process.env.APP_URL,
      vercelOrigin,
      ...(process.env.ALLOWED_ORIGINS?.split(',').map((s) => s.trim()) ?? []),
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ].filter((v): v is string => Boolean(v))
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (
          allowedOrigins.has(origin) ||
          origin.endsWith('.run.app') ||
          origin.endsWith('.vercel.app')
        ) {
          return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS policy'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    })
  );

  // Global request size limit & general API rate limit
  app.use(express.json({ limit: '2mb' }));
  app.use(
    '/api',
    rateLimit({
      windowMs: 60 * 1000,
      max: 180,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Rate limit exceeded. Please slow down requests.' },
    })
  );

  // Mount API routes
  app.use('/api', createApiRouter());

  // Sanitized API 404 & error handlers
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(
    (err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      console.error('Unhandled server error:', err.message);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Internal server error.' });
      }
    }
  );

  return app;
}
