
const http = require("http");
const { WebSocketServer, WebSocket } = require("ws");
const { randomUUID } = require("crypto");

const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("Limonada Games Server is running!");
});

const wss = new WebSocketServer({
  server,
  maxPayload: 1024 * 16
});

const rooms = [
  { roomId: "001", name: "Sala 1", mode: "Team Fight", maxPlayers: 8, players: [] },
  { roomId: "002", name: "Sala 2", mode: "Team Fight", maxPlayers: 8, players: [] },
  { roomId: "003", name: "Sala 3", mode: "Team Fight", maxPlayers: 8, players: [] },
  { roomId: "004", name: "Sala 4", mode: "Team Fight", maxPlayers: 8, players: [] }
];

function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function roomList() {
  return rooms.map(room => ({
    roomId: room.roomId,
    name: room.name,
    mode: room.mode,
    players: room.players.length,
    maxPlayers: room.maxPlayers,
    status: room.players.length >= room.maxPlayers ? "Llena" : "Disponible"
  }));
}

function broadcastRooms() {
  for (const client of wss.clients) {
    send(client, { type: "rooms", rooms: roomList() });
  }
}

function broadcastPlayers(room) {
  const players = room.players.map(player => ({
    playerId: player.id,
    playerName: player.name,
    x: player.x,
    y: player.y,
    direction: player.direction
  }));

  for (const player of room.players) {
    send(player.ws, { type: "players", players });
  }
}

function removeFromRoom(ws) {
  const room = rooms.find(r => r.players.some(p => p.ws === ws));
  if (!room) return;

  room.players = room.players.filter(p => p.ws !== ws);

  send(ws, { type: "left" });
  broadcastPlayers(room);
  broadcastRooms();
}

wss.on("connection", ws => {
  ws.playerId = randomUUID();
  ws.playerName = "Jugador";
  ws.roomId = null;

  ws.on("message", raw => {
    let data;

    try {
      data = JSON.parse(raw.toString());
    } catch {
      send(ws, { type: "error", message: "Mensaje inválido" });
      return;
    }

    switch (data.type) {
      case "hello": {
        if (typeof data.playerName === "string") {
          ws.playerName = data.playerName.slice(0, 20);
        }
        break;
      }

      case "list_rooms": {
        send(ws, { type: "rooms", rooms: roomList() });
        break;
      }

      case "create_room": {
        const room = rooms.find(r => r.players.length < r.maxPlayers);

        if (!room) {
          send(ws, { type: "error", message: "No hay salas disponibles" });
          break;
        }

        joinRoom(ws, room);
        break;
      }

      case "join_room": {
        const room = rooms.find(r => r.roomId === String(data.roomId));

        if (!room) {
          send(ws, { type: "error", message: "Sala no encontrada" });
          break;
        }

        joinRoom(ws, room);
        break;
      }

      case "leave_room": {
        removeFromRoom(ws);
        break;
      }

      case "position": {
        const room = rooms.find(r => r.players.some(p => p.ws === ws));
        if (!room) break;

        const player = room.players.find(p => p.ws === ws);
        player.x = Number(data.x) || 0;
        player.y = Number(data.y) || 0;
        player.direction = Number(data.direction) || 0;

        for (const other of room.players) {
          if (other.ws !== ws) {
            send(other.ws, {
              type: "position",
              playerId: player.id,
              playerName: player.name,
              x: player.x,
              y: player.y,
              direction: player.direction
            });
          }
        }
        break;
      }

      case "shoot": {
        const room = rooms.find(r => r.players.some(p => p.ws === ws));
        if (!room) break;

        for (const other of room.players) {
          if (other.ws !== ws) {
            send(other.ws, {
              type: "shoot",
              playerId: ws.playerId,
              x: Number(data.x) || 0,
              y: Number(data.y) || 0,
              direction: Number(data.direction) || 0
            });
          }
        }
        break;
      }
    }
  });

  ws.on("close", () => {
    removeFromRoom(ws);
  });

  send(ws, { type: "connected" });
});

function joinRoom(ws, room) {
  removeFromRoom(ws);

  if (room.players.length >= room.maxPlayers) {
    send(ws, { type: "error", message: "La sala está llena" });
    return;
  }

  const player = {
    id: ws.playerId,
    name: ws.playerName,
    x: 0,
    y: 0,
    direction: 0,
    ws
  };

  room.players.push(player);
  ws.roomId = room.roomId;

  send(ws, {
    type: "joined",
    roomId: room.roomId,
    players: room.players.map(p => ({
      playerId: p.id,
      playerName: p.name,
      x: p.x,
      y: p.y,
      direction: p.direction
    }))
  });

  broadcastPlayers(room);
  broadcastRooms();
}

server.listen(PORT, () => {
  console.log("Limonada Games Server activo en puerto " + PORT);
});

