import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { 
  CallToolRequestSchema, 
  ListToolsRequestSchema,
  CallToolResult,
  ListToolsResult,
  Tool
} from "@modelcontextprotocol/sdk/types.js";
import { tools } from "./tools.js";
import { logger, withReqId } from "./logger.js";
import { closeClient } from "./mongo.js";
import "./env.js"; // validate env on boot

const server = new Server(
  {
    name: "MongoDB Atlas MCP",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// List available tools
server.setRequestHandler(ListToolsRequestSchema, async (): Promise<ListToolsResult> => {
  return {
    tools: tools.map(t => ({
      name: t.name,
      description: t.description,
      inputSchema: t.schema.shape ? {
        type: "object",
        properties: Object.fromEntries(
          Object.entries(t.schema.shape).map(([key, value]: [string, any]) => [
            key,
            { type: "string" } // Simplified schema
          ])
        )
      } : { type: "object" }
    } as Tool))
  };
});

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request): Promise<CallToolResult> => {
  const { name, arguments: args } = request.params;
  
  const tool = tools.find(t => t.name === name);
  if (!tool) {
    throw new Error(`Unknown tool: ${name}`);
  }

  const reqId = crypto.randomUUID();
  const log = withReqId({ reqId, tool: name });
  log.info({ event: "tool.start", input: args });
  
  try {
    const result = await tool.run(args as any);
    log.info({ event: "tool.success" });
    
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(result, null, 2)
        }
      ]
    };
  } catch (err: any) {
    log.error({ event: "tool.error", err: err?.message });
    throw err;
  }
});

// Start the server
async function main() {
  const transport = new StdioServerTransport();
  
  // Handle graceful shutdown
  const cleanup = async () => {
    logger.info({ msg: "Shutting down server" });
    await closeClient();
    await transport.close();
    process.exit(0);
  };

  process.on("SIGINT", cleanup);
  process.on("SIGTERM", cleanup);
  
  await server.connect(transport);
  logger.info({ msg: "MCP server listening on stdio" });
}

main().catch((error) => {
  logger.error({ msg: "Failed to start server", error: error.message });
  process.exit(1);
});
