#!/usr/bin/env node
// MCP server over stdio, without dependencies. It opens the simulator in the
// browser and passes the orders of the assistant to that tab.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { createLink } from './link.mjs';

const spanish = Intl.DateTimeFormat().resolvedOptions().locale.startsWith('es');
const page = new URL(process.env.ARDUINO_SIMULATOR_URL ?? 'https://www.luisllamas.es/' + (spanish ? 'simulador-arduino/' : 'en/arduino-simulator/'));
const link = await createLink({ origin: page.origin });

const milliseconds = {
  type: 'integer', minimum: 0, maximum: 30000,
  description: 'Simulated milliseconds to let the program run before answering.',
};
const tools = [
  {
    name: 'list_machines',
    description: 'Robots and machines of the lab that a sketch can move in 3D in front of the user: wheeled and legged robots, arms, a line follower, a maze mouse, a lift, a drone test bench and more. ' +
      'Call it when the user talks about a robot or a machine. For circuits with loose components, use run_sketch in the simulator.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
    command: () => ({ do: 'machines' }),
  },
  {
    name: 'open_machine',
    description: 'Open a machine of the lab in the tab of the user, or "simulator" to go back to building circuits. ' +
      'Returns its wiring, controls, scenarios, challenges and the code in its editor, which shows how to drive it. Then program it with run_sketch.',
    inputSchema: {
      type: 'object', required: ['machine'], additionalProperties: false,
      properties: {
        machine: { type: 'string', maxLength: 40, description: 'Its key in list_machines, such as 2wd.' },
        scenario: { type: 'integer', minimum: 1, maximum: 50, description: 'Number of the scenario. Leave it out for the usual one.' },
      },
    },
    command: ({ machine, scenario }) => ({ do: 'open', machine, scenario }),
  },
  {
    name: 'try_challenge',
    description: 'Try the running sketch on a challenge of the open machine. Says whether it passes, or why it fails, while the user watches the attempt. ' +
      'If it fails, improve the sketch with run_sketch and try again.',
    inputSchema: {
      type: 'object', required: ['challenge'], additionalProperties: false,
      properties: { challenge: { type: 'integer', minimum: 1, maximum: 50, description: 'Its number in open_machine.' } },
    },
    command: ({ challenge }) => ({ do: 'challenge', number: challenge }),
  },
  {
    name: 'run_sketch',
    description: 'Compile an Arduino UNO sketch and run it in the simulator or in the machine that is open, in front of the user. Opens the simulator in the browser if needed. ' +
      'It replaces the code in the editor: call read_code first if the user may have edited it. ' +
      'Returns compile errors with their line, or the serial output and the activity of the pins. With a machine, returns how it moved and what it measured. The program keeps running afterwards.',
    inputSchema: {
      type: 'object', required: ['code'], additionalProperties: false,
      properties: {
        code: { type: 'string', maxLength: 65536, description: 'The whole .ino file, with setup() and loop().' },
        components: {
          type: 'array', maxItems: 8,
          description: 'What to wire to the UNO on the free board, replacing what was there. Leave it out to keep the current circuit. See list_components.',
          items: {
            type: 'object', required: ['type'], additionalProperties: false,
            properties: {
              type: { type: 'string', description: 'For example led, button, pot, servo or lcd.' },
              pins: { type: 'object', additionalProperties: { type: 'string' }, description: 'Terminal to pin, such as {"signal": "D9"}. Free pins are chosen for the ones left out.' },
              ohms: { type: 'integer', enum: [0, 100, 220, 330, 1000], description: 'Resistor of a led.' },
            },
          },
        },
        run_ms: { ...milliseconds, default: 2000 },
      },
    },
    command: ({ code, components, run_ms = 2000 }) => ({ do: 'run', source: code, components, ms: run_ms }),
  },
  {
    name: 'read_output',
    description: 'Serial output since the last answer, and the activity of the pins or the movement of the machine, of the sketch that is running. If an answer says loading or compiling, call this to wait for the program.',
    inputSchema: { type: 'object', additionalProperties: false, properties: { run_ms: { ...milliseconds, default: 0 } } },
    command: ({ run_ms = 0 }) => ({ do: 'read', ms: run_ms }),
  },
  {
    name: 'send_serial',
    description: 'Send text to the serial port of the running sketch and return what it answers. Include \\n if the sketch waits for the end of the line.',
    inputSchema: {
      type: 'object', required: ['text'], additionalProperties: false,
      properties: { text: { type: 'string', maxLength: 2048 }, run_ms: { ...milliseconds, default: 500 } },
    },
    command: ({ text, run_ms = 500 }) => ({ do: 'serial', text, ms: run_ms }),
  },
  {
    name: 'read_code',
    description: 'The code that is now in the editor and the circuit, with any changes made by the user: components, pins, controls and buttons.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
    command: () => ({ do: 'code' }),
  },
  {
    name: 'list_components',
    description: 'Components that can be wired to the UNO, with their pins, controls and notes, and the libraries a sketch can include. Call it before using components.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
    command: () => ({ do: 'parts' }),
  },
  {
    name: 'set_inputs',
    description: 'Move the controls of the circuit or of the machine, such as the dial of a potentiometer or the grip of the wheels, and return how the sketch reacts.',
    inputSchema: {
      type: 'object', required: ['inputs'], additionalProperties: false,
      properties: {
        inputs: {
          type: 'array', minItems: 1, maxItems: 16,
          items: {
            type: 'object', required: ['control', 'value'], additionalProperties: false,
            properties: {
              component: { type: 'integer', minimum: 0, description: 'Its position in the list of components. Leave it out if the circuit has no such list.' },
              control: { type: 'string', description: 'For example position, light, temperature or distance.' }, value: { type: 'number' },
            },
          },
        },
        run_ms: { ...milliseconds, default: 500 },
      },
    },
    command: ({ inputs, run_ms = 500 }) => ({ do: 'set', inputs, ms: run_ms }),
  },
  {
    name: 'press_button',
    description: 'Press and release a button of the circuit or of the machine, or that of a PIR, keypad or infrared remote, and return how the sketch reacts.',
    inputSchema: {
      type: 'object', additionalProperties: false,
      properties: {
        component: { type: 'integer', minimum: 0, maximum: 7, description: 'Its position in the list of components. Leave it out if the circuit has no such list.' },
        control: { type: 'string', maxLength: 40, description: 'In a machine, its control with a button.' },
        hold_ms: { ...milliseconds, minimum: 1, default: 100, description: 'Simulated milliseconds that it stays pressed.' },
        run_ms: { ...milliseconds, default: 500 },
      },
    },
    command: ({ component, control, hold_ms = 100, run_ms = 500 }) => ({ do: 'press', component, control, hold: hold_ms, ms: run_ms }),
  },
  {
    name: 'screenshot',
    description: 'Picture of the 3D view as the user sees it, with the components and what the displays show.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
    command: () => ({ do: 'picture' }),
  },
];

function openBrowser(url) {
  const [command, args] = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  return new Promise(resolve => {
    const child = spawn(command, args, { stdio: 'ignore', detached: true });
    child.once('error', () => resolve(false));
    child.once('spawn', () => { child.unref(); resolve(true); });
  });
}

let invited;
async function connect() {
  if (link.connected()) return;
  // A second try waits for the tab that is already open, unless a minute has gone by.
  if (!invited || Date.now() - invited.time > 60000) {
    const url = new URL(page);
    url.hash = 'mcp=' + link.invite();
    invited = { url: url.href, time: Date.now() };
    if (process.env.ARDUINO_SIMULATOR_OPEN === '0' || !await openBrowser(url.href)) invited.manual = true;
  }
  if (await link.arrival(invited.manual ? 1000 : 30000)) {
    invited = undefined;
    return;
  }
  throw Error('The simulator is not connected yet. Ask the user to open this link in Chrome, Edge or Firefox, to accept if the browser asks for ' +
    'permission to reach this computer, and then try again: ' + invited.url);
}

function validate({ properties, required = [] }, input) {
  for (const name of required) if (input[name] === undefined) return 'Missing ' + name;
  for (const [name, value] of Object.entries(input)) {
    const rule = Object.hasOwn(properties, name) && properties[name];
    if (!rule) return 'Unknown argument ' + name;
    if (rule.type === 'string' && (typeof value !== 'string' || value.length > rule.maxLength)) return name + ' must be a text of at most ' + rule.maxLength + ' characters';
    if (rule.type === 'array' && (!Array.isArray(value) || value.length < (rule.minItems ?? 0) || value.length > rule.maxItems)) return name + ' must be a list of at most ' + rule.maxItems;
    if (rule.type === 'array' && value.some(item => typeof item !== 'object' || item === null)) return name + ' must hold objects';
    if (rule.type === 'integer' && (!Number.isInteger(value) || value < rule.minimum || value > rule.maximum)) return name + ' must be an integer from ' + rule.minimum + ' to ' + rule.maximum;
  }
}

let turn = Promise.resolve();
function use({ name, arguments: input = {} } = {}) {
  const tool = tools.find(item => item.name === name);
  if (!tool) throw Object.assign(Error('Unknown tool: ' + name), { code: -32602 });
  const answer = async () => {
    try {
      const wrong = validate(tool.inputSchema, input);
      if (wrong) throw Error(wrong);
      // Some assistants give up after 60 s, so opening the browser takes time from the program.
      const start = Date.now();
      await connect();
      const limit = Math.max(20000, 45000 - (Date.now() - start));
      const order = { ...tool.command(input), limit };
      let result = await link.call(order, limit + 5000);
      if (result?.moving) {
        if (!await link.moved(limit)) throw Error('The page of the machine is taking long to open. Call open_machine again to wait for it.');
        result = await link.call(order, limit + 5000);
      }
      if (result?.image) return { content: [{ type: 'image', data: result.image, mimeType: result.type }] };
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 1) }], ...result?.status === 'compile_error' && { isError: true } };
    } catch (error) {
      return { content: [{ type: 'text', text: error.message }], isError: true };
    }
  };
  // One board, so one order at a time.
  return turn = turn.then(answer);
}

const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const methods = {
  initialize: ({ protocolVersion } = {}) => ({
    protocolVersion: versions.includes(protocolVersion) ? protocolVersion : versions[0],
    capabilities: { tools: {} },
    serverInfo: { name: 'arduino-simulator', version: '0.2.0' },
    instructions: 'Arduino UNO simulator and lab of robots that the user watches in the browser. For a circuit, run the sketch with its components. For a robot or a machine, open it and program it: ' +
      'when the user says what it should do, write the sketch, run it and check in the answer that it moved that way. Each new request changes the sketch that is already there. Read the result and fix it until it works. The programs are simulated, so say so when a real board could differ.',
  }),
  ping: () => ({}),
  'tools/list': () => ({ tools: tools.map(({ command, ...tool }) => tool) }),
  'tools/call': use,
};
const write = message => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');

createInterface({ input: process.stdin }).on('line', async line => {
  if (!line.trim()) return;
  let message;
  try { message = JSON.parse(line); } catch { return write({ id: null, error: { code: -32700, message: 'Parse error' } }); }
  const { id, method, params } = message ?? {};
  if (id === undefined || !method) return; // Notifications need no answer.
  if (!Object.hasOwn(methods, method)) return write({ id, error: { code: -32601, message: 'Method not found: ' + method } });
  try { write({ id, result: await methods[method](params) }); }
  catch (error) { write({ id, error: { code: error.code ?? -32603, message: error.message } }); }
}).on('close', () => { link.close(); process.exit(0); });
