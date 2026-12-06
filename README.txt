Z9 STATE RP MULTIPLAYER FILES

Included:
- player.gd: complete player controller with remote-player support
- server.gd: Render WebSocket server and RPC handlers
- server.tscn: server startup scene
- Dockerfile: starts Godot using server.tscn
- project.godot: server project settings

IMPORTANT:
1. Back up your current player.gd before replacing it.
2. Replace the player.gd attached to your existing player scene with this player.gd.
3. In your GitHub server repository, upload/replace server.gd and Dockerfile.
4. Add server.tscn and project.godot to the repository root.
5. Do NOT replace your Godot project's MultiplayerManager.gd with server.gd.
   MultiplayerManager.gd remains the Autoload script in the Android game.
6. Ensure the Autoload node is named exactly MultiplayerManager.

This is an initial synchronization implementation. Test with two clients and check
Godot and Render logs. It has not been runtime-tested in your project.
