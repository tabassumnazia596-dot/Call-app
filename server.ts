import express from "express";
import http from "http";
import { Server } from "socket.io";
import path from "path";
import { createServer as createViteServer } from "vite";

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  
  // Attach Socket.io to the server with generic CORS config for flexibility
  const io = new Server(server, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"]
    }
  });

  const PORT = 3000;

  // In-memory data for active room status
  const activeRooms = new Map<string, Set<string>>(); // roomId -> Set of socket.id
  const socketNames = new Map<string, string>(); // socket.id -> username

  io.on("connection", (socket) => {
    console.log(`Socket connected: ${socket.id}`);

    socket.on("join-room", ({ roomId, username }: { roomId: string; username: string }) => {
      // Leave any other room the socket was in before joining a new one
      socket.rooms.forEach((r) => {
        if (r !== socket.id) {
          socket.leave(r);
          const s = activeRooms.get(r);
          if (s) {
            s.delete(socket.id);
            if (s.size === 0) activeRooms.delete(r);
            io.to(r).emit("room-users", {
              users: Array.from(s).map(id => ({ id, name: socketNames.get(id) || "Anonymous" }))
            });
          }
        }
      });

      // Join the new room
      socket.join(roomId);
      socketNames.set(socket.id, username || "Anonymous");
      
      if (!activeRooms.has(roomId)) {
        activeRooms.set(roomId, new Set());
      }
      activeRooms.get(roomId)!.add(socket.id);

      const usersInRoom = Array.from(activeRooms.get(roomId)!).map(id => ({
        id,
        name: socketNames.get(id) || "Anonymous"
      }));

      // Broadcast room users state so both peers see each other
      io.to(roomId).emit("room-users", { users: usersInRoom });

      // Signal "user-joined" to the current room
      socket.to(roomId).emit("user-joined", { socketId: socket.id, username });

      // Handle standard WebRTC WebRTC signaling messages
      socket.on("offer", (offer) => {
        socket.to(roomId).emit("offer", { offer, senderId: socket.id });
      });

      socket.on("answer", (answer) => {
        socket.to(roomId).emit("answer", { answer, senderId: socket.id });
      });

      socket.on("ice-candidate", (candidate) => {
        socket.to(roomId).emit("ice-candidate", { candidate, senderId: socket.id });
      });

      socket.on("toggle-mute", ({ isMuted }: { isMuted: boolean }) => {
        socket.to(roomId).emit("peer-mute-status", { socketId: socket.id, isMuted });
      });

      // Leave-room explicitly or disconnect
      socket.on("leave-room", () => {
        socket.leave(roomId);
        const s = activeRooms.get(roomId);
        if (s) {
          s.delete(socket.id);
          if (s.size === 0) {
            activeRooms.delete(roomId);
          } else {
            io.to(roomId).emit("room-users", {
              users: Array.from(s).map(id => ({ id, name: socketNames.get(id) || "Anonymous" }))
            });
          }
        }
        socket.to(roomId).emit("user-left", { socketId: socket.id });
      });
    });

    socket.on("disconnect", () => {
      console.log(`Socket disconnected: ${socket.id}`);
      socketNames.delete(socket.id);
      activeRooms.forEach((sockets, rId) => {
        if (sockets.has(socket.id)) {
          sockets.delete(socket.id);
          if (sockets.size === 0) {
            activeRooms.delete(rId);
          } else {
            io.to(rId).emit("room-users", {
              users: Array.from(sockets).map(id => ({ id, name: socketNames.get(id) || "Anonymous" }))
            });
            io.to(rId).emit("user-left", { socketId: socket.id });
          }
        }
      });
    });
  });

  // REST API route to list active rooms
  app.get("/api/rooms", (req, res) => {
    const list = Array.from(activeRooms.entries()).map(([id, sockets]) => ({
      roomId: id,
      userCount: sockets.size,
    }));
    res.json(list);
  });

  // Vite middleware setup based on env mode
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer();
