/** Loopback-only Chat Completions fixture for real runtime integration tests. */
import { createServer } from 'node:http';

export function toolCall(id, name, args) {
  return { id, type: 'function', function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) } };
}

export async function startScriptedProvider(reply) {
  const requests = [];
  const server = createServer(async (request, response) => {
    try {
      let payload = '';
      for await (const chunk of request) payload += chunk;
      const body = JSON.parse(payload);
      requests.push(body);
      const calls = await reply(body, requests.length - 1);
      const base = { id: 'fixture', created: 1, model: 'fixture' };
      if (!body.stream) {
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify({ ...base, object: 'chat.completion', choices: [
          { index: 0, message: { role: 'assistant', content: null, tool_calls: calls }, finish_reason: 'tool_calls' },
        ] }));
        return;
      }

      response.setHeader('Content-Type', 'text/event-stream');
      const delta = { role: 'assistant', tool_calls: calls.map((call, index) => ({ ...call, index })) };
      for (const choice of [
        { index: 0, delta, finish_reason: null },
        { index: 0, delta: {}, finish_reason: 'tool_calls' },
      ]) {
        response.write('data: ' + JSON.stringify({ ...base, object: 'chat.completion.chunk', choices: [choice] }) + '\n\n');
      }
      response.end('data: [DONE]\n\n');
    } catch (error) {
      response.writeHead(400, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: { message: error.message } }));
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    requests,
    baseUrl: 'http://127.0.0.1:' + server.address().port + '/v1',
    close: () => new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    }),
  };
}
