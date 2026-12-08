
const http = require("http");
const WebSocket = require("ws");

const PORT = process.env.PORT || 10000;

const server = http.createServer((req, res) => {
    if (req.url === "/" || req.url === "/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
            status: "online",
            name: "Z9 STATE RP",
            websocket: "/ws",
            players: players.size
        }));
        return;
    }

    res.writeHead(404);
    res.end("Not found");
});

const wss = new WebSocket.Server({ noServer: true });

const players = new Map();
let nextPlayerId = 1;

function send(ws, data) {
    if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(data));
    }
}

function broadcast(data, except = null) {
    const message = JSON.stringify(data);

    for (const client of wss.clients) {
        if (client !== except && client.readyState === WebSocket.OPEN) {
            client.send(message);
        }
    }
}

server.on("upgrade", (request, socket, head) => {
    if (request.url !== "/ws") {
        socket.destroy();
        return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
    });
});

wss.on("connection", (ws) => {
    console.log("WebSocket connected");

    ws.registered = false;
    ws.playerId = null;

    ws.on("message", (raw) => {
        let data;

        try {
            data = JSON.parse(raw.toString());
        } catch (error) {
            console.log("Invalid JSON:", raw.toString());
            send(ws, {
                type: "error",
                message: "Invalid JSON"
            });
            return;
        }

        console.log("Received:", JSON.stringify(data));

        const type = String(data.type || "").toLowerCase();

        // PLAYER REGISTRATION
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

            broadcast({
                type: "player_joined",
                player: player
            }, ws);

            console.log("Player registered:", name, "ID:", id);
            return;
        }

        // REQUIRE REGISTRATION BEFORE GAME DATA
        if (!ws.registered) {
            console.log("Message before registration:", type);

            send(ws, {
                type: "error",
                message: "Please register first"
            });

            return;
        }

        // PLAYER MOVEMENT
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

        // PING
        if (type === "ping") {
            send(ws, {
                type: "pong"
            });

            return;
        }
    });

    ws.on("close", () => {
        if (ws.registered && ws.playerId) {
            const id = ws.playerId;
            const player = players.get(id);

            players.delete(id);

            console.log(
                "Player disconnected:",
                player ? player.name : id
            );

            broadcast({
                type: "player_left",
                id: id
            });
        } else {
            console.log("Unregistered connection closed");
        }
    });

    ws.on("error", (error) => {
        console.log("WebSocket error:", error.message);
    });
});

server.listen(PORT, "0.0.0.0", () => {
    console.log(
        "Z9 STATE RP HTTP/WebSocket server listening on 0.0.0.0:" + PORT
    );

    console.log("Health check: /health | WebSocket: /ws");
});

