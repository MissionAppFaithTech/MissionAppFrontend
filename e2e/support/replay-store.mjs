/**
 * Stand-in for the main Dragonfly of the simulated suite: answers only what the site asks
 * of it, `SET <name> 1 EX 60 NX` and `INFO server`, in the Redis protocol. The real one is
 * in `e2e-real`.
 */
import { createServer } from 'node:net';

/** Complete commands at the start of `text`, and what is left of it. */
function commandsIn(text) {
  const commands = [];
  for (;;) {
    const [, count] = /^\*(\d+)\r\n/.exec(text) ?? [];
    if (!count) return { commands, rest: text };
    const lines = text.split('\r\n');
    const used = 1 + Number(count) * 2;
    if (lines.length <= used) return { commands, rest: text };
    commands.push(lines.slice(2, used + 1).filter((_, index) => index % 2 === 0));
    text = lines.slice(used).join('\r\n');
  }
}

/** On for long enough: the site refuses a store that has just started (ADR-0014). */
const INFO = '# Server\r\nuptime_in_seconds:3600\r\n';

export function startReplayStore(port) {
  const seen = new Set();
  const answer = ([command, name]) => {
    if (command.toUpperCase() === 'INFO') return `$${INFO.length}\r\n${INFO}\r\n`;
    if (command.toUpperCase() !== 'SET') return '+OK\r\n';
    if (seen.has(name)) return '$-1\r\n';
    seen.add(name);
    return '+OK\r\n';
  };
  createServer((socket) => {
    let pending = '';
    socket.on('error', () => socket.destroy());
    socket.on('data', (chunk) => {
      const { commands, rest } = commandsIn(pending + chunk);
      pending = rest;
      for (const command of commands) socket.write(answer(command));
    });
  }).listen(port, '127.0.0.1');
}
