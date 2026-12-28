import 'dotenv/config';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js';
import { rateLimit } from 'express-rate-limit';
import { requireBearerToken } from './auth.js';
import { requireHttpEnv } from './env.js';
import { registerPrompts } from './prompts.js';
import { registerTools } from './tools.js';

// Stateless: one McpServer + transport per request, no session id, no
// in-process connection state across requests. Matches the "thin, stateless
// layer" architecture in QuadrantLifeMCPSpec.md.
function buildServer(): McpServer {
  const server = new McpServer({ name: 'quadrantlife', version: '0.1.0' });
  registerTools(server);
  registerPrompts(server);
  return server;
}

function methodNotAllowed(_req: unknown, res: { status: (code: number) => { json: (body: unknown) => void } }): void {
  res.status(405).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Method not allowed.' },
    id: null,
  });
}

async function main(): Promise<void> {
  const { port } = requireHttpEnv();

  const allowedHosts = process.env.MCP_ALLOWED_HOSTS?.split(',').map((h) => h.trim());
  const app = createMcpExpressApp({ host: '0.0.0.0', allowedHosts });

  app.use(rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false }));

  app.get('/healthz', (_req, res) => res.status(200).send('ok'));

  app.post('/mcp', requireBearerToken, async (req, res) => {
    const server = buildServer();
    try {
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
      res.on('close', () => {
        transport.close();
        server.close();
      });
    } catch (error) {
      console.error(
        JSON.stringify({
          ts: new Date().toISOString(),
          event: 'mcp_request_error',
          message: error instanceof Error ? error.message : String(error),
        })
      );
      if (!res.headersSent) {
        res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
      }
    }
  });

  app.get('/mcp', requireBearerToken, methodNotAllowed);
  app.delete('/mcp', requireBearerToken, methodNotAllowed);

  app.listen(port, () => {
    console.error(`QuadrantLife MCP server listening on :${port} (Streamable HTTP, /mcp)`);
  });
}

main().catch((error) => {
  console.error('Fatal error starting QuadrantLife MCP HTTP server:', error);
  process.exit(1);
});
