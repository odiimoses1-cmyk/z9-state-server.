# Z9 STATE RP temporary WebSocket server

This is a minimal Godot 4 dedicated multiplayer server starter for deployment as a Render Web Service.

- Uses `WebSocketMultiplayerPeer`
- Binds to `0.0.0.0`
- Reads the listening port from Render's `PORT` environment variable (defaults to 10000)
- Logs player connections and disconnections

## Important

This is only the connection-server starter. It does not yet contain the game's player spawning, movement synchronization, authentication, rooms, or gameplay logic. The Android game must also be changed from ENet to `WebSocketMultiplayerPeer` and connect to the deployed `wss://` address.

Render's free web services can sleep when idle. This is intended for a temporary connectivity test, not permanent hosting.
