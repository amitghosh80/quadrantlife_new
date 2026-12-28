import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { requireHttpEnv } from './env.js';

// Guardrail: this is the only thing a remote MCP client (e.g. Muse) ever
// holds — never the Supabase service-role key. Compared with a fixed-size,
// timing-safe check so response latency can't be used to brute-force it.
export function requireBearerToken(req: Request, res: Response, next: NextFunction): void {
  const { bearerToken } = requireHttpEnv();
  const header = req.header('authorization') ?? '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token || !safeEqual(token, bearerToken)) {
    console.error(JSON.stringify({ ts: new Date().toISOString(), event: 'auth_failed' }));
    res.status(401).json({
      jsonrpc: '2.0',
      error: { code: -32001, message: 'Unauthorized' },
      id: null,
    });
    return;
  }

  next();
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}
