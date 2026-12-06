
extends SceneTree

extends SceneTree

var peer: WebSocketMultiplayerPeer
var multiplayer_api: SceneMultiplayer


func _initialize() -> void:
	var port_text := OS.get_environment("PORT")
	var port := 10000

	if port_text.is_valid_int():
		port = int(port_text)

	multiplayer_api = SceneMultiplayer.new()
	set_multiplayer(multiplayer_api)

	peer = WebSocketMultiplayerPeer.new()

	var result := peer.create_server(port, "0.0.0.0")

	if result != OK:
		push_error("WebSocket server failed: %s" % result)
		quit(1)
		return

	multiplayer_api.multiplayer_peer = peer

	multiplayer_api.peer_connected.connect(_on_peer_connected)
	multiplayer_api.peer_disconnected.connect(_on_peer_disconnected)

	print("================================")
	print("Z9 STATE RP SERVER READY")
	print("WebSocket port: ", port)
	print("Waiting for players...")
	print("================================")


func _process(_delta: float) -> bool:
	return false


func _on_peer_connected(id: int) -> void:
	print("PLAYER CONNECTED: ", id)


func _on_peer_disconnected(id: int) -> void:
	print("PLAYER DISCONNECTED: ", id)
