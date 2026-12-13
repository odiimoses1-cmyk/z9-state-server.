
const http = require("http");
const WebSocket = require("ws");

const PORT = Number(process.env.PORT) || 10000;
const HOST = "0.0.0.0";

const players = new Map();
let nextPlayerId = 1;

const wss = new WebSocket.Server({
    noServer: true,
    perMessageDeflate: false
});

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

        if (req.method === "HEAD") {
            res.end();
        } else {
            res.end(body);
        }

        console.log("[HTTP] Health response sent");
        return;
    }

    res.writeHead(404, {
        "Content-Type": "text/plain"
    });

    res.end("Not found");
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

server.on("upgrade", (request, socket, head) => {
    let pathname = "";

    try {
        pathname = new URL(
            request.url || "/",
            `http://${request.headers.host || "localhost"}`
        ).pathname;
    } catch (error) {
        console.log("[WS] Invalid upgrade URL");
    }

    console.log("[WS] Upgrade request:", pathname);

    if (pathname !== "/ws") {
        socket.end(
            "HTTP/1.1 404 Not Found\r\n" +
            "Connection: close\r\n\r\n"
        );
        return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
    });
});

wss.on("connection", (ws) => {
    console.log("[WS] CONNECTION ESTABLISHED");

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

        console.log("[WS] Received:", JSON.stringify(data));

        const type = String(data.type || "").toLowerCase();

        if (
            type === "join" ||
            type === "register" ||
            type === "hello"
        ) {
            if (ws.registered) return;

            const name = String(
                data.name ||
                data.player_name ||
                data.character_name ||
                "Player"
            ).trim().slice(0, 24);

            const id = String(nextPlayerId++);

            const player = {
                id,
                name,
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
                id,
                players: Array.from(players.values())
            });

            broadcast({
                type: "player_joined",
                player
            }, ws);

            console.log("[WS] Player registered:", name, id);
            return;
        }

        if (!ws.registered) {
            send(ws, {
                type: "error",
                message: "Please register first"
            });
            return;
        }

        if (type === "state") {
            const player = players.get(ws.playerId);
            if (!player) return;

            player.x = Number(data.x) || 0;
            player.y = Number(data.y) || 0;
            player.z = Number(data.z) || 0;
            player.rotation_y = Number(data.rotation_y) || 0;
            player.animation = String(data.animation || "IDLE");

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

        if (type === "ping") {
            send(ws, { type: "pong" });
        }
    });

    ws.on("close", () => {
        if (ws.registered && ws.playerId) {
            const id = ws.playerId;
            const player = players.get(id);

            players.delete(id);

            console.log(
                "[WS] Player disconnected:",
                player ? player.name : id
            );

            broadcast({
                type: "player_left",
                id
            });
        } else {
            console.log("[WS] Unregistered connection closed");
        }
    });

    ws.on("error", (error) => {
        console.log("[WS] Error:", error.message);
    });
});

server.on("error", (error) => {
    console.log("[HTTP SERVER ERROR]", error.message);
});

server.on("clientError", (error, socket) => {
    console.log("[HTTP CLIENT ERROR]", error.message);
    socket.destroy();
});

server.listen(PORT, HOST, () => {
    console.log("================================");
    console.log("Z9 STATE RP SERVER STARTED");
    console.log("Host:", HOST);
    console.log("Port:", PORT);
    console.log("Health: /health");
    console.log("WebSocket: /ws");
    console.log("================================");
});

let shuttingDown = false;

function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;

    console.log(`[SERVER] ${signal} received. Shutting down...`);

    for (const client of wss.clients) {
        client.close(1001, "Server shutting down");
    }

    wss.close(() => {
        server.close(() => {
            console.log("[SERVER] Shutdown complete");
            process.exit(0);
        });
    });

    setTimeout(() => {
        console.log("[SERVER] Shutdown timeout");
        process.exit(0);
    }, 10000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
