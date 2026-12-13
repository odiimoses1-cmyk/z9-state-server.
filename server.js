
const http = require("http");
const WebSocket = require("ws");

const PORT = Number(process.env.PORT) || 10000;
const HOST = "0.0.0.0";

const players = new Map();
let nextPlayerId = 1;
let shuttingDown = false;

// HTTP SERVER
const server = http.createServer((req, res) => {
    let pathname = "/";

    try {
        pathname = new URL(
            req.url || "/",
            `http://${req.headers.host || "localhost"}`
        ).pathname;
    } catch (error) {
        console.log("[HTTP] Invalid request URL");
    }

    console.log(`[HTTP] ${req.method} ${pathname}`);

    if (
        (req.method === "GET" || req.method === "HEAD") &&
        (pathname === "/" || pathname === "/health")
    ) {
        const body = JSON.stringify({
            status: "online",
            name: "Z9 STATE RP",
            websocket: "/ws",
            players: players.size
        });

        res.writeHead(200, {
            "Content-Type": "application/json",
            "Cache-Control": "no-store"
        });

        res.end(req.method === "HEAD" ? undefined : body);
        return;
    }

    res.writeHead(404, {
        "Content-Type": "text/plain"
    });

    res.end("Not found");
});

// WEBSOCKET SERVER
// Attached directly to the HTTP server using Render's documented setup.
const wss = new WebSocket.Server({
    server: server,
    path: "/ws",
    perMessageDeflate: false
});

// Log incoming upgrade attempts.
server.on("upgrade", (request) => {
    console.log("[WS] Upgrade request:", request.url);
});

function send(ws, data) {
    if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(data));
    }
}

function broadcast(data, except = null) {
    const message = JSON.stringify(data);

    for (const client of wss.clients) {
        if (
            client !== except &&
            client.readyState === WebSocket.OPEN
        ) {
            client.send(message);
        }
    }
}

function safeNumber(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
}

// NEW WEBSOCKET CONNECTION
wss.on("connection", (ws, request) => {
    console.log("[WS] CONNECTION ESTABLISHED");
    console.log("[WS] Client address:", request.socket.remoteAddress);

    ws.registered = false;
    ws.playerId = null;

    ws.on("message", (raw) => {
        let data;

        try {
            data = JSON.parse(raw.toString());
        } catch (error) {
            console.log("[WS] Invalid JSON");

            send(ws, {
                type: "error",
                message: "Invalid JSON"
            });

            return;
        }

        if (!data || typeof data !== "object" || Array.isArray(data)) {
            send(ws, {
                type: "error",
                message: "Invalid message format"
            });
            return;
        }

        console.log("[WS] Received:", JSON.stringify(data));

        const type = String(data.type || "").toLowerCase();

        // PLAYER REGISTRATION
        if (
            type === "join" ||
            type === "register" ||
            type === "hello"
        ) {
            if (ws.registered) {
                return;
            }

            const name = String(
                data.name ||
                data.player_name ||
                data.character_name ||
                "Player"
            ).trim().slice(0, 24) || "Player";

            const id = String(nextPlayerId++);

            const player = {
                id: id,
                name: name,
                x: 0,
                y: 0,
                z: 0,
                rotation_y: 0,
                animation: "IDLE"
            };

            players.set(id, player);

            ws.registered = true;
            ws.playerId = id;

            send(ws, {
                type: "welcome",
                id: id,
                players: Array.from(players.values())
            });

            // Include player fields at the top level.
            broadcast({
                type: "player_joined",
                ...player
            }, ws);

            console.log("[WS] Player registered:", name, id);
            return;
        }

        // REQUIRE REGISTRATION BEFORE OTHER PLAYER MESSAGES
        if (!ws.registered) {
            send(ws, {
                type: "error",
                message: "Please register first"
            });
            return;
        }

        // PLAYER POSITION AND ANIMATION
        if (type === "state") {
            const player = players.get(ws.playerId);

            if (!player) {
                return;
            }

            player.x = safeNumber(data.x);
            player.y = safeNumber(data.y);
            player.z = safeNumber(data.z);
            player.rotation_y = safeNumber(data.rotation_y);
            player.animation = String(
                data.animation || "IDLE"
            ).slice(0, 32);

            broadcast({
                type: "state",
                id: ws.playerId,
                x: player.x,
                y: player.y,
                z: player.z,
                rotation_y: player.rotation_y,
                animation: player.animation
            }, ws);

            return;
        }

        // APPLICATION-LEVEL PING
        if (type === "ping") {
            send(ws, {
                type: "pong"
            });
            return;
        }

        console.log("[WS] Unknown message type:", type);
    });

    ws.on("close", (code, reason) => {
        if (ws.registered && ws.playerId) {
            const id = ws.playerId;
            const player = players.get(id);

            players.delete(id);

            console.log(
                "[WS] Player disconnected:",
                player ? player.name : id,
                "Code:",
                code
            );

            broadcast({
                type: "player_left",
                id: id
            });
        } else {
            console.log(
                "[WS] Unregistered connection closed:",
                code,
                reason.toString()
            );
        }
    });

    ws.on("error", (error) => {
        console.log("[WS] Client error:", error.message);
    });
});

// LOG HTTP SERVER ERRORS
server.on("error", (error) => {
    console.log("[HTTP SERVER ERROR]", error.message);
});

server.on("clientError", (error, socket) => {
    console.log("[HTTP CLIENT ERROR]", error.message);

    if (socket.writable) {
        socket.end(
            "HTTP/1.1 400 Bad Request\r\n" +
            "Connection: close\r\n\r\n"
        );
    }
});

// START SERVER
server.listen(PORT, HOST, () => {
    console.log("================================");
    console.log("Z9 STATE RP SERVER STARTED");
    console.log("Host:", HOST);
    console.log("Port:", PORT);
    console.log("Health: /health");
    console.log("WebSocket: /ws");
    console.log("================================");
});

// GRACEFUL SHUTDOWN
function shutdown(signal) {
    if (shuttingDown) {
        return;
    }

    shuttingDown = true;

    console.log(`[SERVER] ${signal} received. Shutting down...`);

    for (const client of wss.clients) {
        client.close(1001, "Server shutting down");
    }

    wss.close();

    server.close(() => {
        console.log("[SERVER] Shutdown complete");
        process.exit(0);
    });

    setTimeout(() => {
        console.log("[SERVER] Shutdown timeout");
        process.exit(0);
    }, 10000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
