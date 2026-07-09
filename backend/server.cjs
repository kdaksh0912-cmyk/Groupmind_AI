const http = require("http");
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");
const WebSocket = require("ws");

const app = express();

app.use(cors({
  origin: "*",
  methods: ["GET", "POST", "PUT", "DELETE"],
  allowedHeaders: ["Content-Type", "Authorization"],
}));

app.use(express.json());

const JWT_SECRET = "groupmind_demo_secret_key";
let users = [];

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

let debates = [];
let debateMessages = {};
let userVotes = {};
let activeSpeechConnections = {};
let debateTimers = {};

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "GroupMind backend is running",
  });
});

app.post("/auth/signup", async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "Name, email, and password are required.",
      });
    }

    const existingUser = users.find(
      (user) => user.email.toLowerCase() === email.toLowerCase()
    );

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "User already exists.",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = {
      userId: Date.now(),
      name,
      email,
      password: hashedPassword,
      role: "user",
      tier: "free",
    };

    users.push(newUser);

    const token = jwt.sign(
      {
        userId: newUser.userId,
        email: newUser.email,
        role: newUser.role,
      },
      JWT_SECRET,
      { expiresIn: "2h" }
    );

    res.status(201).json({
      success: true,
      message: "Account created successfully.",
      data: {
        userId: newUser.userId,
        name: newUser.name,
        email: newUser.email,
        role: newUser.role,
        tier: newUser.tier,
        token,
      },
    });
  } catch (error) {
    console.error("Signup error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to create account. Please try again.",
    });
  }
});

app.post("/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = users.find(
      (item) => item.email.toLowerCase() === email.toLowerCase()
    );

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const passwordMatch = await bcrypt.compare(password, user.password);

    if (!passwordMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const token = jwt.sign(
      {
        userId: user.userId,
        email: user.email,
        role: user.role,
      },
      JWT_SECRET,
      { expiresIn: "2h" }
    );

    res.json({
      success: true,
      message: "Login successful.",
      data: {
        userId: user.userId,
        name: user.name,
        email: user.email,
        role: user.role,
        tier: user.tier,
        token,
      },
    });
  } catch (error) {
    console.error("Login error:", error);

    res.status(500).json({
      success: false,
      message: "Login failed. Please try again.",
    });
  }
});

app.get("/auth/me", (req, res) => {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return res.status(401).json({
      success: false,
      message: "No token provided.",
    });
  }

  const token = authHeader.split(" ")[1];

  try {
    const decoded = jwt.verify(token, JWT_SECRET);

    const user = users.find((item) => item.userId === decoded.userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    res.json({
      success: true,
      data: {
        userId: user.userId,
        name: user.name,
        email: user.email,
        role: user.role,
        tier: user.tier,
      },
    });
  } catch {
    res.status(401).json({
      success: false,
      message: "Invalid or expired token.",
    });
  }
});

app.post("/auth/verify-token", (req, res) => {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return res.status(401).json({
      success: false,
      message: "No token provided.",
    });
  }

  const token = authHeader.split(" ")[1];

  try {
    jwt.verify(token, JWT_SECRET);

    res.json({
      success: true,
      message: "Token is valid.",
    });
  } catch {
    res.status(401).json({
      success: false,
      message: "Invalid token.",
    });
  }
});

app.put("/auth/password", async (req, res) => {
  res.json({
    success: true,
    message: "Password change route available for demo.",
  });
});

function addReply(list, parentId, reply) {
  for (const msg of list) {
    if (!msg.replies) msg.replies = [];

    if (msg.id === parentId) {
      msg.replies.push(reply);
      return true;
    }

    if (addReply(msg.replies, parentId, reply)) return true;
  }

  return false;
}

function updateVotes(list, messageId, delta) {
  if (!list) return false;

  for (const msg of list) {
    if (!msg.replies) msg.replies = [];

    if (msg.id === messageId) {
      msg.votes += delta;
      return true;
    }

    if (updateVotes(msg.replies, messageId, delta)) return true;
  }

  return false;
}

function normalizeDebate(debate) {
  return {
    ...debate,
    debaters: Array.isArray(debate.debaters) ? debate.debaters : [],
    spectators: Array.isArray(debate.spectators) ? debate.spectators : [],
    durationMinutes: debate.durationMinutes || 5,
    createdAt: debate.createdAt || new Date().toISOString(),
  };
}

function emitDebates() {
  io.emit("debates_update", debates);
}

function buildHistoryItem(debate, messages = [], reason = "ended") {
  return {
    id: debate.id,
    topic: debate.title,
    date: new Date().toISOString(),
    result: "Practice",
    opponent:
      debate.debaters && debate.debaters.length >= 2
        ? "Another Debater"
        : "No opponent",
    finalScore: messages.reduce((total, msg) => total + (msg.votes || 0), 0),
    rounds: [
      { name: "Opening", scoreA: 0, scoreB: 0 },
      { name: "Rebuttal", scoreA: 0, scoreB: 0 },
      { name: "Closing", scoreA: 0, scoreB: 0 },
    ],
    aiScores: {
      logic: 0,
      evidence: 0,
      tone: 0,
      persuasiveness: 0,
    },
    endedReason: reason,
  };
}

function endDebateRoom(debateId, reason = "ended") {
  const debate = debates.find((d) => d.id === debateId);

  if (!debate) return;

  const messages = debateMessages[debateId] || [];
  const historyItem = buildHistoryItem(debate, messages, reason);

  io.to(debateId).emit("debate_ended", {
    debate,
    messages,
    historyItem,
    reason,
  });

  debates = debates.filter((d) => d.id !== debateId);

  delete debateMessages[debateId];
  delete userVotes[debateId];

  if (debateTimers[debateId]) {
    clearTimeout(debateTimers[debateId]);
    delete debateTimers[debateId];
  }

  if (activeSpeechConnections[debateId]) {
    activeSpeechConnections[debateId].connection.close();
    delete activeSpeechConnections[debateId];
  }

  io.emit("debates_update", debates);
}

function scheduleDebateTimer(debate) {
  if (!debate.startedAt || !debate.durationMinutes) return;

  if (debateTimers[debate.id]) {
    clearTimeout(debateTimers[debate.id]);
  }

  const startTime = new Date(debate.startedAt).getTime();
  const endTime = startTime + debate.durationMinutes * 60 * 1000;
  const remainingMs = Math.max(0, endTime - Date.now());

  debateTimers[debate.id] = setTimeout(() => {
    endDebateRoom(debate.id, "timeout");
  }, remainingMs);
}

io.on("connection", (socket) => {
  console.log("User connected:", socket.id);

  socket.on("get_debates", () => {
    socket.emit("debates_update", debates);
  });

  socket.on("create_debate", (debate) => {
    const newDebate = normalizeDebate(debate);

    const alreadyExists = debates.some((d) => d.id === newDebate.id);
    if (alreadyExists) return;

    debates.push(newDebate);
    debateMessages[newDebate.id] = [];

    emitDebates();
  });

  socket.on("join_debate_as_debater", ({ debateId, userEmail }) => {
    const debate = debates.find((d) => d.id === debateId);

    if (!debate) {
      socket.emit("room_error", "Debate room not found.");
      return;
    }

    if (!debate.debaters.includes(userEmail)) {
      if (debate.debaters.length >= 2) {
        socket.emit("room_error", "This debate room is full.");
        return;
      }

      debate.debaters.push(userEmail);
      debate.spectators = debate.spectators.filter(
        (email) => email !== userEmail
      );
    }

    if (debate.debaters.length >= 2 && !debate.startedAt) {
      debate.startedAt = new Date().toISOString();
    }

    if (debate.debaters.length >= 2 && debate.startedAt) {
      scheduleDebateTimer(debate);
    }

    emitDebates();

    const role = debate.debaters[0] === userEmail ? "debater_A" : "debater_B";

    socket.emit("joined_debate", {
      debate,
      role,
    });
  });

  socket.on("join_debate_as_spectator", ({ debateId, userEmail }) => {
    const debate = debates.find((d) => d.id === debateId);

    if (!debate) {
      socket.emit("room_error", "Debate room not found.");
      return;
    }

    const alreadyDebater = debate.debaters.includes(userEmail);
    const alreadySpectator = debate.spectators.includes(userEmail);

    if (!alreadyDebater && !alreadySpectator) {
      debate.spectators.push(userEmail);
    }

    emitDebates();

    socket.emit("joined_debate", {
      debate,
      role: "spectator",
    });
  });

  socket.on("join_debate", (debateId) => {
    socket.join(debateId);

    socket.emit("debate_messages_update", debateMessages[debateId] || []);
  });

  socket.on("leave_debate", (debateId) => {
    socket.leave(debateId);
  });

  socket.on("leave_debate_as_debater", ({ debateId, userEmail }) => {
    const debate = debates.find((d) => d.id === debateId);

    if (!debate) return;

    const isCreator = debate.createdBy === userEmail;
    const debaterCountBeforeLeave = debate.debaters.length;

    if (isCreator && debaterCountBeforeLeave === 1) {
      debates = debates.filter((d) => d.id !== debateId);

      delete debateMessages[debateId];
      delete userVotes[debateId];

      if (debateTimers[debateId]) {
        clearTimeout(debateTimers[debateId]);
        delete debateTimers[debateId];
      }

      if (activeSpeechConnections[debateId]) {
        activeSpeechConnections[debateId].connection.close();
        delete activeSpeechConnections[debateId];
      }

      io.emit("debates_update", debates);

      socket.emit("left_debate", {
        discarded: true,
      });

      return;
    }

    debate.debaters = debate.debaters.filter((email) => email !== userEmail);

    if (!debate.spectators.includes(userEmail)) {
      debate.spectators.push(userEmail);
    }

    if (debate.debaters.length < 2) {
      debate.startedAt = undefined;

      if (debateTimers[debateId]) {
        clearTimeout(debateTimers[debateId]);
        delete debateTimers[debateId];
      }
    }

    io.emit("debates_update", debates);

    socket.emit("left_debate", {
      debate,
      discarded: false,
    });
  });

  socket.on("end_debate", ({ debateId, userEmail }) => {
    const debate = debates.find((d) => d.id === debateId);

    if (!debate) return;

    if (debate.createdBy !== userEmail) {
      socket.emit("room_error", "Only the creator can end this debate.");
      return;
    }

    endDebateRoom(debateId, "manual");
  });

  socket.on("send_message", ({ debateId, message }) => {
    if (!debateMessages[debateId]) debateMessages[debateId] = [];

    const cleanMessage = {
      ...message,
      replies: message.replies || [],
      votes: message.votes || 0,
    };

    debateMessages[debateId].push(cleanMessage);

    io.to(debateId).emit("debate_messages_update", debateMessages[debateId]);
  });

  socket.on("send_reply", ({ debateId, parentId, reply }) => {
    const list = debateMessages[debateId];
    if (!list) return;

    const cleanReply = {
      ...reply,
      replies: reply.replies || [],
      votes: reply.votes || 0,
    };

    addReply(list, parentId, cleanReply);

    io.to(debateId).emit("debate_messages_update", list);
  });

  socket.on("vote_message", ({ debateId, messageId, userId, delta }) => {
    if (!debateMessages[debateId]) return;

    if (!userVotes[debateId]) userVotes[debateId] = {};
    if (!userVotes[debateId][messageId]) {
      userVotes[debateId][messageId] = new Set();
    }

    if (delta === 1 && !userVotes[debateId][messageId].has(userId)) {
      userVotes[debateId][messageId].add(userId);
      updateVotes(debateMessages[debateId], messageId, 1);
    }

    if (delta === -1 && userVotes[debateId][messageId].has(userId)) {
      userVotes[debateId][messageId].delete(userId);
      updateVotes(debateMessages[debateId], messageId, -1);
    }

    io.to(debateId).emit("debate_messages_update", debateMessages[debateId]);
  });

  socket.on("delete_debate", ({ debateId, userEmail }) => {
    const debate = debates.find((d) => d.id === debateId);

    if (!debate) return;

    if (debate.createdBy !== userEmail) {
      socket.emit("room_error", "Only the creator can delete this debate.");
      return;
    }

    debates = debates.filter((d) => d.id !== debateId);

    delete debateMessages[debateId];
    delete userVotes[debateId];

    if (activeSpeechConnections[debateId]) {
      activeSpeechConnections[debateId].connection.close();
      delete activeSpeechConnections[debateId];
    }

    emitDebates();
  });

  socket.on("start_speech_to_text", ({ debateId, mode = "transcript" }) => {
    if (activeSpeechConnections[debateId]) {
      socket.emit("speech_error", {
        error: "Speech connection already active for this debate.",
      });
      return;
    }

    const endpoint =
      mode === "debate"
        ? "ws://localhost:8000/ws/debate"
        : "ws://localhost:8000/ws/transcript";

    const fastApiWs = new WebSocket(endpoint);

    activeSpeechConnections[debateId] = {
      connection: fastApiWs,
      socketId: socket.id,
      mode,
    };

    fastApiWs.on("open", () => {
      console.log(`Connected to FastAPI for debate ${debateId}`);
      socket.emit("speech_ready", { debateId, mode });
    });

    fastApiWs.on("message", (data) => {
      try {
        const result = JSON.parse(data.toString());

        if (result.text) {
          io.to(debateId).emit("live_transcript_update", {
            text: result.text,
            speaker: socket.id,
            timestamp: Date.now(),
            scores: result.scores || null,
            debateId,
          });
        }

        if (result.error) {
          socket.emit("speech_error", { error: result.error });
        }
      } catch (error) {
        console.error("Error parsing FastAPI response:", error);
      }
    });

    fastApiWs.on("error", (error) => {
      console.error("FastAPI WebSocket error:", error);
      socket.emit("speech_error", {
        error: "Connection to speech service failed.",
      });
      delete activeSpeechConnections[debateId];
    });

    fastApiWs.on("close", () => {
      delete activeSpeechConnections[debateId];
      socket.emit("speech_disconnected", { debateId });
    });
  });

  socket.on("send_audio_data", ({ debateId, audioData }) => {
    const connection = activeSpeechConnections[debateId];

    if (connection && connection.connection.readyState === WebSocket.OPEN) {
      const int16Array = new Int16Array(audioData);
      const buffer = Buffer.from(int16Array.buffer);
      connection.connection.send(buffer);
    }
  });

  socket.on("stop_speech_to_text", ({ debateId }) => {
    const connection = activeSpeechConnections[debateId];

    if (connection) {
      connection.connection.close();
      delete activeSpeechConnections[debateId];
      socket.emit("speech_disconnected", { debateId });
    }
  });

  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.id);

    for (const [debateId, connection] of Object.entries(
      activeSpeechConnections
    )) {
      if (connection.socketId === socket.id) {
        connection.connection.close();
        delete activeSpeechConnections[debateId];
      }
    }
  });
});

server.listen(5001, "0.0.0.0", () => {
  console.log("Socket server running on port 5001");
  console.log("Ready to connect to FastAPI speech service on port 8000");
});