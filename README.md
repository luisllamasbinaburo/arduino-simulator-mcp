# arduino-simulator-mcp

An MCP server that connects an AI assistant to the [Arduino simulator of luisllamas.es](https://www.luisllamas.es/en/arduino-simulator/). Tell it "make the robot look left": the assistant writes the sketch, runs it in a tab of your browser, sees how the robot moved and fixes it, while you watch. It also wires and tests circuits.

Try, in a new session of your assistant:

- *With the arduino-simulator MCP, make the two-wheeled robot look left.*
- *Now make it drive forward and, if it sees something close, turn right.*
- *Program the mouse to pass the first challenge of the maze. Try until it does.*

Needs Node.js 18 or later and a browser. Tested with Chrome.

## Install

Antigravity CLI: `agy mcp add arduino-simulator -- npx -y https://github.com/luisllamasbinaburo/arduino-simulator-mcp/releases/download/v0.2.0/arduino-simulator-mcp-0.2.0.tgz`

Claude Code: `claude mcp add arduino-simulator -s user -- npx -y https://github.com/luisllamasbinaburo/arduino-simulator-mcp/releases/download/v0.2.0/arduino-simulator-mcp-0.2.0.tgz`

Codex: `codex mcp add arduino-simulator -- npx -y https://github.com/luisllamasbinaburo/arduino-simulator-mcp/releases/download/v0.2.0/arduino-simulator-mcp-0.2.0.tgz`

Other applications:

```json
{
  "mcpServers": {
    "arduino-simulator": { "command": "npx", "args": ["-y", "https://github.com/luisllamasbinaburo/arduino-simulator-mcp/releases/download/v0.2.0/arduino-simulator-mcp-0.2.0.tgz"] }
  }
}
```

The package is a file of the [releases](../../releases) of this repository. It is not in the npm registry. Each link always installs the same version: to update, remove the server from your assistant and add it again with the link of the new version.

The browser may ask whether the site can reach your computer. Accept it: that is the connection between the page and this program.

## Tools

| Tool | What it does |
| --- | --- |
| `list_machines`, `open_machine` | Robots and machines of the [project lab](https://www.luisllamas.es/en/project-lab/), with their wiring |
| `try_challenge` | Tries the sketch on a challenge and says why it fails |
| `run_sketch` | Compiles and runs a sketch, with its components |
| `read_output` | Serial output, activity of the pins and movement of the robot |
| `send_serial` | Writes to the serial port |
| `set_inputs`, `press_button` | Move the controls of the circuit or the machine |
| `read_code` | Code and circuit, with your changes |
| `list_components` | Components, pins and libraries |
| `screenshot` | Picture of the 3D view |

## Privacy

The program listens only on 127.0.0.1 and only answers to the page of the simulator, with a key that works once. The sketch is compiled and simulated in your browser and is not sent to the web server. Your assistant sees the code and the results, as in any conversation with it.

## Options

- `ARDUINO_SIMULATOR_URL`: page to open, for example `https://www.luisllamas.es/simulador-arduino/` for Spanish.
- `ARDUINO_SIMULATOR_OPEN=0`: do not open the browser. The assistant gives you the link.

## License

MIT. It covers this package. The simulator that it opens has [its own licenses](https://www.luisllamas.es/apps/mcu-lab/dist/licenses.html).
