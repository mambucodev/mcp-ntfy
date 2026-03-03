#!/usr/bin/env node

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { NtfyClient } from './client.js';

const NTFY_URL = process.env.NTFY_URL || 'https://ntfy.sh';
const NTFY_TOKEN = process.env.NTFY_TOKEN;
const NTFY_TOPIC = process.env.NTFY_TOPIC;

const defaultClient = new NtfyClient({
  baseUrl: NTFY_URL,
  token: NTFY_TOKEN,
});

function getClient(serverUrl?: string): NtfyClient {
  if (!serverUrl || serverUrl === NTFY_URL) return defaultClient;
  return new NtfyClient({ baseUrl: serverUrl, token: NTFY_TOKEN });
}

const server = new McpServer({
  name: 'mcp-ntfy',
  version: '1.0.0',
});

const topicDescription = NTFY_TOPIC
  ? `Topic to use. Defaults to "${NTFY_TOPIC}" if omitted.`
  : 'Topic to use. Required (no default NTFY_TOPIC configured).';

const actionSchema = z.object({
  action: z.enum(['view', 'http', 'broadcast']).describe('Action type'),
  label: z.string().describe('Button label text'),
  url: z.string().optional().describe('URL for view/http actions'),
  method: z.string().optional().describe('HTTP method for http action (GET/POST/PUT)'),
  headers: z.record(z.string()).optional().describe('HTTP headers for http action'),
  body: z.string().optional().describe('HTTP body for http action'),
  intent: z.string().optional().describe('Android intent for broadcast action'),
  extras: z.record(z.string()).optional().describe('Android extras for broadcast action'),
  clear: z.boolean().optional().describe('Clear notification after action'),
});

server.registerTool(
  'publish',
  {
    title: 'Publish Notification',
    description: 'Send a push notification to an ntfy topic.',
    inputSchema: {
      server: z.string().url().optional()
        .describe(`ntfy server URL. Defaults to "${NTFY_URL}" if omitted.`),
      topic: z.string().optional().describe(topicDescription),
      message: z.string().describe('Notification message body'),
      title: z.string().optional().describe('Notification title'),
      priority: z.number().min(1).max(5).optional()
        .describe('Priority: 1=min, 2=low, 3=default, 4=high, 5=urgent'),
      tags: z.array(z.string()).optional()
        .describe('Emoji tags (shortcodes without colons), e.g. ["warning","rotating_light"]'),
      click: z.string().optional().describe('URL to open when notification is clicked'),
      attach: z.string().optional().describe('URL of file to attach to the notification'),
      filename: z.string().optional().describe('Filename for the attachment'),
      icon: z.string().optional().describe('URL of notification icon (PNG/JPEG)'),
      delay: z.string().optional()
        .describe('Delay delivery: duration ("30m", "2h"), timestamp, or natural language ("tomorrow 9am")'),
      markdown: z.boolean().optional().describe('Enable Markdown formatting in the message body'),
      actions: z.array(actionSchema).max(3).optional()
        .describe('Up to 3 action buttons (view, http, broadcast)'),
    },
  },
  async (args) => {
    const topic = args.topic || NTFY_TOPIC;
    if (!topic) {
      return {
        content: [{ type: 'text', text: 'Error: No topic specified and NTFY_TOPIC is not set.' }],
        isError: true,
      };
    }

    try {
      const result = await getClient(args.server).publish({ ...args, topic });
      return {
        content: [{
          type: 'text',
          text: `Notification sent to topic "${topic}".\n\n${JSON.stringify(result, null, 2)}`,
        }],
      };
    } catch (error) {
      return {
        content: [{
          type: 'text',
          text: `Failed to publish: ${error instanceof Error ? error.message : String(error)}`,
        }],
        isError: true,
      };
    }
  }
);

server.registerTool(
  'poll',
  {
    title: 'Poll Messages',
    description: 'Poll for cached messages from an ntfy topic.',
    inputSchema: {
      server: z.string().url().optional()
        .describe(`ntfy server URL. Defaults to "${NTFY_URL}" if omitted.`),
      topic: z.string().optional().describe(topicDescription),
      since: z.string().optional()
        .describe('Filter: duration ("10m"), Unix timestamp, message ID, "all", or "latest"'),
      scheduled: z.boolean().optional().describe('Include scheduled/delayed messages'),
      id: z.string().optional().describe('Filter by message ID'),
      message: z.string().optional().describe('Filter by message text'),
      title: z.string().optional().describe('Filter by title'),
      priority: z.string().optional()
        .describe('Filter by priority (comma-separated, e.g. "4,5" for high+urgent)'),
      tags: z.string().optional()
        .describe('Filter by tags (comma-separated, AND logic, e.g. "warning,skull")'),
    },
  },
  async (args) => {
    const topic = args.topic || NTFY_TOPIC;
    if (!topic) {
      return {
        content: [{ type: 'text', text: 'Error: No topic specified and NTFY_TOPIC is not set.' }],
        isError: true,
      };
    }

    try {
      const messages = await getClient(args.server).poll({ ...args, topic });
      if (messages.length === 0) {
        return {
          content: [{ type: 'text', text: `No messages found on topic "${topic}".` }],
        };
      }
      return {
        content: [{
          type: 'text',
          text: `Found ${messages.length} message(s) on topic "${topic}":\n\n${JSON.stringify(messages, null, 2)}`,
        }],
      };
    } catch (error) {
      return {
        content: [{
          type: 'text',
          text: `Failed to poll: ${error instanceof Error ? error.message : String(error)}`,
        }],
        isError: true,
      };
    }
  }
);

server.registerTool(
  'server_health',
  {
    title: 'Server Health',
    description: 'Check ntfy server health status and message statistics.',
    inputSchema: {
      server: z.string().url().optional()
        .describe(`ntfy server URL. Defaults to "${NTFY_URL}" if omitted.`),
    },
  },
  async (args) => {
    try {
      const c = getClient(args.server);
      const [health, stats] = await Promise.all([
        c.health(),
        c.stats().catch(() => null),
      ]);

      const parts = [
        `Server: ${args.server || NTFY_URL}`,
        `Healthy: ${health.healthy}`,
      ];

      if (stats) {
        parts.push(`Total messages: ${stats.messages.toLocaleString()}`);
        parts.push(`Message rate: ${stats.messages_rate}/s`);
      }

      return {
        content: [{ type: 'text', text: parts.join('\n') }],
      };
    } catch (error) {
      return {
        content: [{
          type: 'text',
          text: `Failed to check health: ${error instanceof Error ? error.message : String(error)}`,
        }],
        isError: true,
      };
    }
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
process.stderr.write('mcp-ntfy: server started\n');
