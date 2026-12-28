function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing required environment variable: ${name}. Copy mcp-server/.env.example to mcp-server/.env and fill it in.`
    );
  }
  return value;
}

export const env = {
  supabaseUrl: required('SUPABASE_URL'),
  supabaseServiceRoleKey: required('SUPABASE_SERVICE_ROLE_KEY'),
  userId: required('QL_USER_ID'),
};

// Only needed by src/http.ts — the stdio entry point (src/index.ts) never
// calls this, so local Claude Desktop/Code use doesn't need these set.
export function requireHttpEnv(): { bearerToken: string; port: number } {
  return {
    bearerToken: required('MCP_BEARER_TOKEN'),
    port: Number(process.env.PORT ?? 8787),
  };
}
