// Guardrail: logs record tool, latency and status only — never task content.
// Written to stderr because stdout is reserved for the MCP stdio protocol.
export async function withLogging<T>(tool: string, fn: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();
  try {
    const result = await fn();
    logEntry(tool, startedAt, 'ok');
    return result;
  } catch (error) {
    logEntry(tool, startedAt, 'error');
    throw error;
  }
}

type ToolTextResult = {
  content: { type: 'text'; text: string }[];
  isError?: boolean;
};

// Wraps a tool handler so unexpected errors become a readable tool result
// (not a thrown protocol error), while still logging tool/latency/status.
export async function runTool(tool: string, fn: () => Promise<unknown>): Promise<ToolTextResult> {
  try {
    const result = await withLogging(tool, fn);
    return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { content: [{ type: 'text', text: `Error: ${message}` }], isError: true };
  }
}

function logEntry(tool: string, startedAt: number, status: 'ok' | 'error'): void {
  console.error(
    JSON.stringify({
      ts: new Date().toISOString(),
      tool,
      latencyMs: Date.now() - startedAt,
      status,
    })
  );
}
