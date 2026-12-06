extends Node

signal player_list_updated
signal remote_player_left(peer_id: int)

@export var run_as_server: bool = false

const SERVER_URL := "wss://z9-state-server.onrender.com"
const MAX_PLAYERS := 50

var character_name: String = ""
var player_level: int = 1
var player_cash: int = 20000
var player_coins: int = 0

var is_server_running: bool = false
var connected_players: Array[int] = []
var player_data: Dictionary = {}

var websocket_peer: WebSocketMultiplayerPeer
var local_player: CharacterBody3D
var remote_players: Dictionary = {}


func _ready() -> void:
	if run_as_server:
		start_server()
		return

	multiplayer.connected_to_server.connect(_on_connected_to_server)
	multiplayer.connection_failed.connect(_on_connection_failed)
	multiplayer.server_disconnected.connect(_on_server_disconnected)


func start_server() -> void:
	var port := 10000
	var port_text := OS.get_environment("PORT")

	if port_text.is_valid_int():
		port = int(port_text)

	websocket_peer = WebSocketMultiplayerPeer.new()
	var error := websocket_peer.create_server(port, "0.0.0.0")

	if error != OK:
		push_error("SERVER FAILED TO START: %s" % error)
		return

	multiplayer.multiplayer_peer = websocket_peer
	is_server_running = true

	multiplayer.peer_connected.connect(_on_server_peer_connected)
	multiplayer.peer_disconnected.connect(_on_server_peer_disconnected)

	print("Z9 STATE RP SERVER READY")
	print("WebSocket port: ", port)
	print("Waiting for players...")


func connect_to_server(_ip_address: String = "") -> void:
	if run_as_server:
		return

	if multiplayer.multiplayer_peer != null:
		multiplayer.multiplayer_peer.close()
		multiplayer.multiplayer_peer = null

	websocket_peer = WebSocketMultiplayerPeer.new()
	var error := websocket_peer.create_client(SERVER_URL)

	if error != OK:
		print("CONNECTION FAILED: ", error)
		return

	multiplayer.multiplayer_peer = websocket_peer
	print("CONNECTING TO Z9 STATE RP...")


func _on_connected_to_server() -> void:
	print("CONNECTED TO Z9 STATE RP!")
	var name_to_send := character_name.strip_edges()

	if name_to_send.is_empty():
		name_to_send = "Player"

	rpc_id(1, "register_player", name_to_send)


func _on_connection_failed() -> void:
	print("CONNECTION TO Z9 STATE RP FAILED.")


func _on_server_disconnected() -> void:
	print("DISCONNECTED FROM Z9 STATE RP.")
	player_data.clear()
	connected_players.clear()

	for id in remote_players.keys():
		var remote = remote_players[id]
		if is_instance_valid(remote):
			remote.queue_free()

	remote_players.clear()
	player_list_updated.emit()


func _on_server_peer_connected(id: int) -> void:
	print("PLAYER CONNECTED: ", id)


func _on_server_peer_disconnected(id: int) -> void:
	print("PLAYER DISCONNECTED: ", id)
	player_data.erase(id)
	connected_players.erase(id)
	rpc("receive_player_left", id)


@rpc("any_peer", "call_remote", "reliable")
func register_player(player_name: String) -> void:
	if not multiplayer.is_server():
		return

	var id := multiplayer.get_remote_sender_id()
	if id <= 0:
		return

	player_data[id] = {
		"name": player_name,
		"position": Vector3.ZERO,
		"rotation": 0.0,
		"animation": "IDLE"
	}

	if not connected_players.has(id):
		connected_players.append(id)

	print("REGISTERED PLAYER: ", player_name, " ID: ", id)
	rpc("receive_player_list", player_data)


@rpc("authority", "call_remote", "reliable")
func receive_player_list(players: Dictionary) -> void:
	if multiplayer.is_server():
		return

	player_data = players.duplicate(true)
	connected_players.clear()

	for key in player_data.keys():
		connected_players.append(int(key))

	print("PLAYER LIST RECEIVED: ", connected_players)
	_sync_remote_players()
	player_list_updated.emit()


@rpc("any_peer", "call_remote", "unreliable_ordered")
func submit_player_state(
	player_position: Vector3,
	rotation_y: float,
	animation_name: String
) -> void:
	if not multiplayer.is_server():
		return

	var sender := multiplayer.get_remote_sender_id()
	if not player_data.has(sender):
		return

	player_data[sender]["position"] = player_position
	player_data[sender]["rotation"] = rotation_y
	player_data[sender]["animation"] = animation_name

	for id in multiplayer.get_peers():
		if id != sender:
			rpc_id(
				id,
				"receive_player_state",
				sender,
				player_position,
				rotation_y,
				animation_name
			)


@rpc("authority", "call_remote", "unreliable_ordered")
func receive_player_state(
	peer_id: int,
	player_position: Vector3,
	rotation_y: float,
	animation_name: String
) -> void:
	if multiplayer.is_server():
		return

	if player_data.has(peer_id):
		player_data[peer_id]["position"] = player_position
		player_data[peer_id]["rotation"] = rotation_y
		player_data[peer_id]["animation"] = animation_name

	var remote = remote_players.get(peer_id)
	if is_instance_valid(remote):
		remote.apply_remote_state(
			player_position,
			rotation_y,
			animation_name
		)


@rpc("authority", "call_remote", "reliable")
func receive_player_left(peer_id: int) -> void:
	if multiplayer.is_server():
		return

	player_data.erase(peer_id)
	connected_players.erase(peer_id)

	if remote_players.has(peer_id):
		var remote = remote_players[peer_id]
		if is_instance_valid(remote):
			remote.queue_free()
		remote_players.erase(peer_id)

	remote_player_left.emit(peer_id)
	player_list_updated.emit()


func register_local_player(player: CharacterBody3D) -> void:
	local_player = player
	print("LOCAL PLAYER REGISTERED: ", player.get_path())
	_sync_remote_players()


func _sync_remote_players() -> void:
	if local_player == null or not is_instance_valid(local_player):
		return
	if multiplayer.multiplayer_peer == null:
		return

	var my_id := multiplayer.get_unique_id()

	for key in player_data.keys():
		var id := int(key)
		if id == my_id or remote_players.has(id):
			continue
		_spawn_remote_player(id)


func _spawn_remote_player(peer_id: int) -> void:
	if local_player == null:
		return

	var remote := local_player.duplicate() as CharacterBody3D
	if remote == null:
		push_error("Could not duplicate player for peer %s" % peer_id)
		return

	remote.name = "RemotePlayer_%s" % peer_id
	remote.is_remote_player = true
	local_player.get_parent().add_child(remote)

	var data: Dictionary = player_data.get(peer_id, {})
	var spawn_position: Vector3 = data.get("position", local_player.global_position)
	var spawn_rotation: float = data.get("rotation", 0.0)

	remote.global_position = spawn_position
	remote.apply_remote_state(
		spawn_position,
		spawn_rotation,
		data.get("animation", "IDLE")
	)

	remote_players[peer_id] = remote
	print("REMOTE PLAYER SPAWNED: ", peer_id)


func send_player_state(
	player_position: Vector3,
	rotation_y: float,
	animation_name: String
) -> void:
	if run_as_server or multiplayer.multiplayer_peer == null:
		return

	if multiplayer.multiplayer_peer.get_connection_status() != MultiplayerPeer.CONNECTION_CONNECTED:
		return

	rpc_id(
		1,
		"submit_player_state",
		player_position,
		rotation_y,
		animation_name
	)
