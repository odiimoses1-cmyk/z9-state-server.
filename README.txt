Z9 STATE RP - Render HTTP + WebSocket replacement

FILES FOR THE EXISTING RENDER GITHUB REPOSITORY:
- Dockerfile (replace the old one)
- server.js
- package.json

Keep the existing Render service as a Docker Web Service. Replace the old Dockerfile and server files with these three files at the repository root. Remove the old Godot server files (server.gd and server.tscn) from the repository so the old server is not launched.
Do not change the Render start command or manually set PORT. The Dockerfile starts the Node.js HTTP/WebSocket server, and Render supplies PORT automatically.

The server answers HTTP on 0.0.0.0:$PORT and accepts WebSocket upgrades at /ws.
Health check URL: https://z9-state-server.onrender.com/health
Godot WebSocket URL: wss://z9-state-server.onrender.com/ws

GODOT:
- Replace the contents of your existing Autoload script MultiplayerManager.gd with MultiplayerManager.gd in this ZIP.
- Keep the Autoload name exactly MultiplayerManager.
- The player.gd previously supplied calls MultiplayerManager.register_local_player(self) and MultiplayerManager.send_player_state(...); these are supported.
- This is an initial position/animation relay test, not a complete production anti-cheat or persistent account system.

IMPORTANT:
Do not upload Dockerfile, project.godot, server.tscn, or the old Godot headless server for this Node.js version.
