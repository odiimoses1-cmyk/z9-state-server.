const http = require("http");
const { WebSocketServer, WebSocket } = require("ws");

const PORT = Number(process.env.PORT || 10000);
const clients = new Map();
let nextId = 1;

const server = http.createServer((req, res) => {
  if (req.url === "/" || req.url === "/health") {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Z9 STATE RP server is running\n");
    return;
  }
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not found\n");
});

const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (req, socket, head) => {
  if (req.url !== "/ws") {
    socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
});

function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}

function broadcast(data, except = null) {
  const payload = JSON.stringify(data);
  for (const [id, client] of clients) {
    if (client !== except && client.readyState === WebSocket.OPEN) client.send(payload);
  }
}

wss.on("connection", (ws) => {
  const id = String(nextId++);
  ws.playerId = id;
  ws.isRegistered = false;
  console.log("WebSocket connected:", id);

  ws.on("message", (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); }
    catch { return; }

    if (msg.type === "join" && !ws.isRegistered) {
      const player = {
        id,
        name: String(msg.name || "Player").slice(0, 24),
        x: 0, y: 0, z: 0, rotation_y: 0, animation: "IDLE"
      };
      ws.player = player;
      ws.isRegistered = true;
      clients.set(id, ws);

      const existing = [];
      for (const [otherId, other] of clients) {
        if (otherId !== id && other.player) existing.push(other.player);
      }
      send(ws, { type: "welcome", id, players: existing });
      broadcast({ type: "player_joined", player }, ws);
      console.log("Player joined:", id, player.name);
      return;
    }

    if (msg.type === "state" && ws.isRegistered && ws.player) {
      const n = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
      ws.player.x = n(msg.x);
      ws.player.y = n(msg.y);
      ws.player.z = n(msg.z);
      ws.player.rotation_y = n(msg.rotation_y);
      ws.player.animation = String(msg.animation || "IDLE").slice(0, 32);
      broadcast({
        type: "state",
        id,
        x: ws.player.x, y: ws.player.y, z: ws.player.z,
        rotation_y: ws.player.rotation_y,
        animation: ws.player.animation
      }, ws);
    }
  });

  ws.on("close", () => {
    clients.delete(id);
    if (ws.isRegistered) {
      broadcast({ type: "player_left", id });
      console.log("Player left:", id);
    } else {
      console.log("Unregistered connection closed:", id);
    }
  });

  ws.on("error", (err) => console.log("WebSocket error:", err.message));
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Z9 STATE RP HTTP/WebSocket server listening on 0.0.0.0:${PORT}`);
  console.log("Health check: /health | WebSocket: /ws");
});
