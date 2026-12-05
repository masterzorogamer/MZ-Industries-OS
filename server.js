const path = require('path');
const http = require('http');
const os = require('os');
const express = require('express');
const { WebSocketServer } = require('ws');

const app = express();
const PORT = process.env.PORT || 3000;
const ALLOW_SHELL_EXEC = process.env.ENABLE_HOST_SHELL === 'true';

// Serve index.html and any static assets in the project root
app.use(express.static(path.join(__dirname)));

// Health endpoint for Render / uptime checks
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    os: 'MZ5000 OS',
    hostname: os.hostname(),
    uptimeSec: Math.floor(process.uptime())
  });
});

// Fallback to index.html for single-page routing
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

const server = http.createServer(app);

// WebSocket endpoint for MZ Terminal bridge (/mz-terminal)
const wss = new WebSocketServer({ server, path: '/mz-terminal' });

wss.on('connection', (ws) => {
  ws.send(
    `Connected to MZ5000 Server Bridge (${os.hostname()}). ` +
    `Host shell execution is ${ALLOW_SHELL_EXEC ? 'ENABLED' : 'SAFE-MODE (set ENABLE_HOST_SHELL=true to allow)'}.`
  );

  ws.on('message', (rawData) => {
    const command = String(rawData || '').trim();
    if (!command) return;

    if (command.toLowerCase() === 'sysinfo') {
      ws.send(
        JSON.stringify({
          hostname: os.hostname(),
          platform: os.platform(),
          arch: os.arch(),
          freeMemMB: Math.round(os.freemem() / (1024 * 1024)),
          totalMemMB: Math.round(os.totalmem() / (1024 * 1024))
        }, null, 2)
      );
      return;
    }

    if (!ALLOW_SHELL_EXEC) {
      ws.send(
        `[Safe Bridge] Received '${command}'. To run real OS commands on a self-hosted server, start with ENABLE_HOST_SHELL=true.`
      );
      return;
    }

    try {
      const { exec } = require('child_process');
      exec(command, { timeout: 5000, maxBuffer: 1024 * 512 }, (err, stdout, stderr) => {
        if (err) {
          ws.send(`Error: ${err.message}`);
          return;
        }
        const output = (stdout || stderr || '(Command completed with no output)').trim();
        ws.send(output);
      });
    } catch (err) {
      ws.send(`Bridge exception: ${err.message}`);
    }
  });
});

server.listen(PORT, () => {
  console.log(`MZ5000 OS server running on http://localhost:${PORT}`);
});
