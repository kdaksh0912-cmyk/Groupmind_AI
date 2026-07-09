import express from 'express';
import { Server } from 'socket.io';
import { createServer } from 'http';
import cors from 'cors';
import WebSocket from 'ws';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import 'dotenv/config';
import { initializeDatabase, dbRun, dbGet, dbAll } from './db.js';
import authRoutes from './auth-routes.js';
import debatesRoutes from './debates-routes.js';
import argumentsRoutes from './arguments-scoring-routes.js';
import { authenticateToken, verifyToken } from './auth.js';

// ==================== CONFIGURATION ====================
const PORT = process.env.PORT || 5001;
const NODE_ENV = process.env.NODE_ENV || 'development';
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:8080';

// ==================== EXPRESS SETUP ====================
const app = express();
const httpServer = createServer(app);

// ==================== MIDDLEWARE ====================

// Security: Helmet for setting HTTP headers
app.use(helmet());

// CORS configuration
const corsOrigins =
  NODE_ENV === "development"
    ? true
    : FRONTEND_URL.split(",").map((url) => url.trim());

app.use(cors({
  origin: corsOrigins,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

// Parse JSON bodies
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Rate limiting
const generalLimiter = rateLimit({
  windowMs: process.env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000,
  max: process.env.RATE_LIMIT_MAX_REQUESTS || 100,
  message: 'Too many requests from this IP, please try again later.',
  standardHeaders: true,
  legacyHeaders: false
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: NODE_ENV === 'production' ? 5 : 1000,
  skipSuccessfulRequests: NODE_ENV === 'production',
  message: 'Too many authentication attempts, please try again later.'
});

app.use(generalLimiter);

// ==================== HEALTH CHECK ====================
app.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Server is running',
    environment: NODE_ENV,
    timestamp: new Date().toISOString()
  });
});

// ==================== ROUTES ====================

app.get('/api', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'GroupMind API v1',
    endpoints: {
      auth: '/api/auth',
      debates: '/api/debates',
      scoring: '/api/scoring'
    }
  });
});

// Authentication routes (with rate limiting)
app.use('/api/auth', NODE_ENV === 'production' ? authLimiter : generalLimiter, authRoutes);

// Debates routes
app.use('/api/debates', debatesRoutes);

// Arguments routes (Phase 6 - AI Scoring)
app.use('/api/arguments', argumentsRoutes);

// ==================== ADMIN CLEANUP ENDPOINT ====================
// WARNING: Only available in development mode
if (NODE_ENV === 'development') {
  app.post('/api/admin/cleanup', authenticateToken, async (req, res) => {
    try {
      // Only allow admin users
      if (req.user?.role !== 'admin' && NODE_ENV === 'development') {
        // In dev mode, allow any authenticated user
        const tablesToClear = [
          'message_votes',
          'debate_scores',
          'messages',
          'debate_participants',
          'debates'
        ];

        for (const table of tablesToClear) {
          await new Promise((resolve, reject) => {
            dbRun(`DELETE FROM ${table}`, [], (err) => {
              if (err) reject(err);
              resolve();
            });
          });
        }

        res.status(200).json({
          success: true,
          message: 'Database cleanup completed',
          timestamp: new Date().toISOString()
        });
      }
    } catch (error) {
      console.error('Cleanup error:', error);
      res.status(500).json({
        success: false,
        message: 'Cleanup failed'
      });
    }
  });
}

// ==================== ERROR HANDLING ====================

app.get("/api/leaderboard", async (req, res) => {
  try {
    const rows = await dbAll(
      `SELECT
        u.id,
        u.name,
        u.email,

        COUNT(DISTINCT ds.debate_id) as debates,

        COUNT(DISTINCT CASE 
          WHEN d.winner_user_id = u.id THEN d.id 
        END) as wins,

        COUNT(DISTINCT CASE 
          WHEN d.loser_user_id = u.id THEN d.id 
        END) as losses,

        COUNT(DISTINCT CASE 
          WHEN d.is_tie = 1 AND ds.user_id = u.id THEN d.id 
        END) as ties,

        COALESCE(SUM(ds.overall_score), 0) as score,
        COALESCE(AVG(ds.overall_score), 0) as averageScore

      FROM users u
      LEFT JOIN debate_scores ds ON ds.user_id = u.id
      LEFT JOIN debates d ON d.id = ds.debate_id
      GROUP BY u.id, u.name, u.email
      ORDER BY score DESC, wins DESC, debates DESC`
    );

    const leaderboard = rows.map((user, index) => {
      const debates = Number(user.debates || 0);
      const wins = Number(user.wins || 0);
      const losses = Number(user.losses || 0);
      const ties = Number(user.ties || 0);
      const score = Math.round(Number(user.score || 0));

      const decidedDebates = wins + losses;
      const winRate =
        decidedDebates > 0 ? Math.round((wins / decidedDebates) * 100) : 0;

      return {
        rank: index + 1,
        name: user.name || user.email,
        email: user.email,
        score,
        debates,
        wins,
        losses,
        practice: ties,
        winRate,
        averageScore: Math.round(Number(user.averageScore || 0)),
      };
    });

    res.status(200).json({
      success: true,
      data: leaderboard,
    });
  } catch (error) {
    console.error("Leaderboard error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to load leaderboard",
      error: error.message,
    });
  }
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Endpoint not found',
    path: req.originalUrl
  });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('❌ Error:', err.message);

  const statusCode = err.statusCode || 500;
  const message = NODE_ENV === 'production' 
    ? 'Internal server error' 
    : err.message;

  res.status(statusCode).json({
    success: false,
    message,
    ...(NODE_ENV !== 'production' && { error: err })
  });
});

// ==================== SOCKET.IO SETUP ====================

const io = new Server(httpServer, {
  cors: {
    origin:
      NODE_ENV === "development"
        ? true
        : FRONTEND_URL.split(",").map((url) => url.trim()),
    credentials: true,
  },
});

// Socket.io authentication middleware
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) {
    return next(new Error('Authentication required'));
  }

  try {
    const decoded = verifyToken(token);
    socket.user = decoded;
    next();
  } catch (error) {
    console.warn('❌ Socket authentication failed:', error.message);
    next(new Error('Invalid authentication token'));
  }
});

// Track debates in memory for Socket.io
let debateRooms = {};
let debateMessages = {};
let debateUsers = {};
let debateDebaters = {};
let debateSpectators = {};
let userVotes = {};
let activeSpeechConnections = {};
let debateTimers = {}; // Track active debate timers

// Convert database debates into the shape our React frontend expects
const getDebatesForFrontend = async () => {
  const rows = await dbAll(
    `SELECT 
      d.id,
      d.title,
      d.description,
      d.created_by_id,
      d.status,
      d.duration_minutes,
      d.created_at,
      d.started_at,
      u.email as creator_email,
      u.name as creator_name
    FROM debates d
    LEFT JOIN users u ON d.created_by_id = u.id
    WHERE d.status IN ('pending', 'active')
    ORDER BY d.created_at DESC
    LIMIT 50`
  );

  const formattedDebates = [];

  for (const debate of rows) {
    const participants = await dbAll(
      `SELECT 
        dp.role,
        u.email,
        u.name
      FROM debate_participants dp
      JOIN users u ON dp.user_id = u.id
      WHERE dp.debate_id = ?`,
      [debate.id]
    );

    const debaters = participants
      .filter(
        (participant) =>
          participant.role === "debater_A" ||
          participant.role === "debater_B" ||
          participant.role === "creator"
      )
      .map((participant) => participant.email);

    const spectators = participants
      .filter((participant) => participant.role === "spectator")
      .map((participant) => participant.email);

    formattedDebates.push({
      id: debate.id,
      title: debate.title,
      description: debate.description || "",
      createdBy: debate.creator_email,
      debaters,
      spectators,
      durationMinutes: debate.duration_minutes || 5,
      createdAt: debate.created_at || new Date().toISOString(),
      startedAt: debate.started_at || undefined,
      status: debate.status,
    });
  }

  return formattedDebates;
};

const emitDebatesForFrontend = async () => {
  const debates = await getDebatesForFrontend();
  io.emit("debates_update", debates);
};

const calculateAndSaveDebateResult = async (debateId) => {
  const debaterScores = await dbAll(
    `SELECT 
      dp.user_id,
      dp.role,
      u.name,
      u.email,
      COALESCE(SUM(ds.overall_score), 0) as total_score,
      COUNT(ds.id) as scored_arguments
    FROM debate_participants dp
    JOIN users u ON dp.user_id = u.id
    LEFT JOIN debate_scores ds 
      ON ds.debate_id = dp.debate_id 
      AND ds.user_id = dp.user_id
    WHERE dp.debate_id = ? 
      AND dp.role IN ('debater_A', 'debater_B')
    GROUP BY dp.user_id, dp.role, u.name, u.email
    ORDER BY total_score DESC`,
    [debateId]
  );

  if (!debaterScores || debaterScores.length < 2) {
    await dbRun(
      "UPDATE debates SET status = ?, ended_at = datetime('now'), is_tie = ? WHERE id = ?",
      ["completed", 1, debateId]
    );

    return {
      winner: null,
      loser: null,
      isTie: true,
      scores: debaterScores || [],
    };
  }

  const first = debaterScores[0];
  const second = debaterScores[1];

  const isTie = Number(first.total_score || 0) === Number(second.total_score || 0);

  if (isTie) {
    await dbRun(
      "UPDATE debates SET status = ?, ended_at = datetime('now'), winner_user_id = NULL, loser_user_id = NULL, is_tie = ? WHERE id = ?",
      ["completed", 1, debateId]
    );

    return {
      winner: null,
      loser: null,
      isTie: true,
      scores: debaterScores,
    };
  }

  await dbRun(
    "UPDATE debates SET status = ?, ended_at = datetime('now'), winner_user_id = ?, loser_user_id = ?, is_tie = ? WHERE id = ?",
    ["completed", first.user_id, second.user_id, 0, debateId]
  );

  return {
    winner: first,
    loser: second,
    isTie: false,
    scores: debaterScores,
  };
};

const getSingleDebateForFrontend = async (debateId) => {
  const debates = await getDebatesForFrontend();
  return debates.find((debate) => debate.id === debateId);
};

// ==================== TIMER SYNCHRONIZATION ====================
/**
 * Start broadcasting timer for a debate
 * Ensures all users see the exact same countdown
 */
const startDebateTimer = (debateId, durationMinutes) => {
  if (debateTimers[debateId]) clearInterval(debateTimers[debateId]);

  const startTime = Date.now();
  const totalDuration = durationMinutes * 60 * 1000;
  const endTime = startTime + totalDuration;

  console.log(`⏱️  Started timer for debate ${debateId}: ${durationMinutes} minutes`);

  // Broadcast timer every 500ms to keep sync tight
  debateTimers[debateId] = setInterval(() => {
    const now = Date.now();
    const remainingMs = Math.max(0, endTime - now);
    const remainingSeconds = Math.ceil(remainingMs / 1000);

    io.to(debateId).emit('timer_update', {
      remainingSeconds,
      totalSeconds: durationMinutes * 60,
      isActive: remainingMs > 0
    });

    // Stop timer when time runs out
    if (remainingMs <= 0) {
      clearInterval(debateTimers[debateId]);
      delete debateTimers[debateId];
      console.log(`⏰ Debate ${debateId} time ended`);
      
      // Calculate winner based on argument scores
      (async () => {
        try {
          const debaterScores = await dbAll(
            `SELECT dp.user_id, u.name, AVG(ds.overall_score) as avg_score
             FROM debate_participants dp
             LEFT JOIN users u ON dp.user_id = u.id
             LEFT JOIN messages m ON m.debate_id = ? AND m.user_id = dp.user_id
             LEFT JOIN debate_scores ds ON ds.message_id = m.id
             WHERE dp.debate_id = ? AND dp.role IN ('debater_A', 'debater_B')
             GROUP BY dp.user_id
             ORDER BY avg_score DESC`,
            [debateId, debateId]
          );

          const debateResult = await calculateAndSaveDebateResult(debateId);

          const frontendDebate = await getSingleDebateForFrontend(debateId);

          const messages = await dbAll(
            `SELECT 
              m.id,
              m.message_text as text,
              m.votes_count as votes,
              m.created_at as timestamp,
              m.user_id as userId,
              dp.role as role,
              ds.logic_score,
              ds.evidence_score,
              ds.tone_score,
              ds.persuasiveness_score,
              ds.overall_score,
              ds.ai_feedback
            FROM messages m
            LEFT JOIN debate_participants dp 
              ON dp.debate_id = m.debate_id AND dp.user_id = m.user_id
            LEFT JOIN debate_scores ds 
              ON ds.message_id = m.id
            WHERE m.debate_id = ?
            ORDER BY m.created_at ASC`,
            [debateId]
          );

          io.to(debateId).emit("debate_ended", {
            debate: frontendDebate,
            messages: messages.map((msg) => ({
              id: msg.id,
              text: msg.text,
              votes: msg.votes || 0,
              timestamp: new Date(msg.timestamp).getTime(),
              userId: msg.userId,
              author:
                msg.role === "debater_A"
                  ? "Debater A"
                  : msg.role === "debater_B"
                  ? "Debater B"
                  : "Participant",
              aiScore: msg.overall_score,
              aiFeedback: msg.ai_feedback,
              aiScores: {
                logic_score: msg.logic_score,
                evidence_score: msg.evidence_score,
                tone_score: msg.tone_score,
                persuasiveness_score: msg.persuasiveness_score,
                overall_score: msg.overall_score,
                feedback: msg.ai_feedback,
              },
            })),
            reason: "timeout",
            endedAt: new Date().toISOString(),
            winner: debateResult.winner,
            loser: debateResult.loser,
            isTie: debateResult.isTie,
            scores: debateResult.scores,
          });
        } catch (error) {
          console.error('Error calculating winner:', error);
          io.to(debateId).emit('debate_ended', {
            debateId,
            endedAt: new Date().toISOString()
          });
        }
      })();
    }
  }, 500); // Update every 500ms for smooth countdown
};

// ==================== SOCKET.IO EVENT HANDLERS ====================

console.log('🔌 Socket.IO server initialized');

io.on('connection', (socket) => {
  console.log(`✅ Client connected: ${socket.id}, user=${socket.user?.userId}`);

  // ========== DEBATE DISCOVERY ==========

  socket.on("get_debates", async () => {
    try {
      const debates = await getDebatesForFrontend();
      socket.emit("debates_update", debates);
    } catch (error) {
      console.error("Error fetching debates:", error);
      socket.emit("room_error", "Failed to fetch debates.");
    }
  });

  // ========== DEBATE MANAGEMENT ==========

  socket.on("create_debate", async (debate) => {
    try {
      if (!socket.user) {
        return socket.emit("room_error", "Authentication required to create debate.");
      }

      const debateId = debate.id || `debate_${Date.now()}`;

      await dbRun(
        `INSERT INTO debates (id, title, description, created_by_id, duration_minutes, status)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          debateId,
          debate.title,
          debate.description || "",
          socket.user.userId,
          debate.durationMinutes || 5,
          "pending",
        ]
      );

      await dbRun(
        "INSERT INTO debate_participants (debate_id, user_id, role) VALUES (?, ?, ?)",
        [debateId, socket.user.userId, "debater_A"]
      );

      socket.join(debateId);
      await emitDebatesForFrontend();

      const createdDebate = await getSingleDebateForFrontend(debateId);

      socket.emit("joined_debate", {
        debate: createdDebate,
        role: "debater_A",
      });
    } catch (error) {
      console.error("Create debate error:", error);
      socket.emit("room_error", "Failed to create debate.");
    }
  });

  socket.on("join_debate_as_debater", async ({ debateId }) => {
    try {
      if (!socket.user) {
        return socket.emit("room_error", "Authentication required to join debate.");
      }

      const debate = await dbGet("SELECT * FROM debates WHERE id = ?", [debateId]);

      if (!debate) {
        return socket.emit("room_error", "Debate room not found.");
      }

      const existingParticipant = await dbGet(
        "SELECT role FROM debate_participants WHERE debate_id = ? AND user_id = ?",
        [debateId, socket.user.userId]
      );

      let role = existingParticipant?.role;

      if (role !== "debater_A" && role !== "debater_B") {
        const debaterCount = await dbGet(
          `SELECT COUNT(*) as count FROM debate_participants
           WHERE debate_id = ? AND role IN ('debater_A', 'debater_B')`,
          [debateId]
        );

        if (debaterCount.count >= 2) {
          return socket.emit("room_error", "This debate room is full.");
        }

        role = debaterCount.count === 0 ? "debater_A" : "debater_B";

        if (existingParticipant) {
          await dbRun(
            "UPDATE debate_participants SET role = ? WHERE debate_id = ? AND user_id = ?",
            [role, debateId, socket.user.userId]
          );
        } else {
          await dbRun(
            "INSERT INTO debate_participants (debate_id, user_id, role) VALUES (?, ?, ?)",
            [debateId, socket.user.userId, role]
          );
        }
      }

      const updatedDebaterCount = await dbGet(
        `SELECT COUNT(*) as count FROM debate_participants
         WHERE debate_id = ? AND role IN ('debater_A', 'debater_B')`,
        [debateId]
      );

      if (updatedDebaterCount.count >= 2 && !debate.started_at) {
        await dbRun(
          "UPDATE debates SET status = ?, started_at = datetime('now') WHERE id = ?",
          ["active", debateId]
        );

        const durationMinutes = debate.duration_minutes || 5;
        const updatedDebate = await getSingleDebateForFrontend(debateId);

        io.to(debateId).emit("debate_started", {
          debateId,
          debate: updatedDebate,
          startedAt: new Date().toISOString(),
          durationMinutes,
        });

        startDebateTimer(debateId, durationMinutes);
      }

      socket.join(debateId);

      await emitDebatesForFrontend();

      const frontendDebate = await getSingleDebateForFrontend(debateId);

      socket.emit("joined_debate", {
        debate: frontendDebate,
        role,
      });

      io.to(debateId).emit("debates_update", await getDebatesForFrontend());
    } catch (error) {
      console.error("Join as debater error:", error);
      socket.emit("room_error", "Failed to join debate.");
    }
  });

  socket.on("join_debate_as_spectator", async ({ debateId }) => {
    try {
      if (!socket.user) {
        return socket.emit("room_error", "Authentication required to spectate.");
      }

      const debate = await dbGet("SELECT * FROM debates WHERE id = ?", [debateId]);

      if (!debate) {
        return socket.emit("room_error", "Debate room not found.");
      }

      const existingParticipant = await dbGet(
        "SELECT role FROM debate_participants WHERE debate_id = ? AND user_id = ?",
        [debateId, socket.user.userId]
      );

      if (!existingParticipant) {
        await dbRun(
          "INSERT INTO debate_participants (debate_id, user_id, role) VALUES (?, ?, ?)",
          [debateId, socket.user.userId, "spectator"]
        );
      }

      socket.join(debateId);

      await emitDebatesForFrontend();

      const frontendDebate = await getSingleDebateForFrontend(debateId);

      socket.emit("joined_debate", {
        debate: frontendDebate,
        role: "spectator",
      });
    } catch (error) {
      console.error("Join as spectator error:", error);
      socket.emit("room_error", "Failed to join as spectator.");
    }
  });

  socket.on("leave_debate_as_debater", async ({ debateId }) => {
    try {
      if (!socket.user) return;

      const debate = await dbGet("SELECT * FROM debates WHERE id = ?", [debateId]);

      if (!debate) return;

      const debaterCount = await dbGet(
        `SELECT COUNT(*) as count FROM debate_participants
         WHERE debate_id = ? AND role IN ('debater_A', 'debater_B')`,
        [debateId]
      );

      const isCreator = debate.created_by_id === socket.user.userId;

      if (isCreator && debaterCount.count === 1) {
        await dbRun("DELETE FROM message_votes WHERE message_id IN (SELECT id FROM messages WHERE debate_id = ?)", [debateId]);
        await dbRun("DELETE FROM debate_scores WHERE message_id IN (SELECT id FROM messages WHERE debate_id = ?)", [debateId]);
        await dbRun("DELETE FROM messages WHERE debate_id = ?", [debateId]);
        await dbRun("DELETE FROM debate_participants WHERE debate_id = ?", [debateId]);
        await dbRun("DELETE FROM debates WHERE id = ?", [debateId]);

        await emitDebatesForFrontend();

        socket.emit("left_debate", {
          discarded: true,
        });

        return;
      }

      await dbRun(
        "UPDATE debate_participants SET role = ? WHERE debate_id = ? AND user_id = ?",
        ["spectator", debateId, socket.user.userId]
      );

      await emitDebatesForFrontend();

      socket.emit("left_debate", {
        discarded: false,
      });
    } catch (error) {
      console.error("Leave debate error:", error);
      socket.emit("room_error", "Failed to leave debate.");
    }
  });

  socket.on("delete_debate", async ({ debateId }) => {
    try {
      if (!socket.user) return;

      const debate = await dbGet("SELECT * FROM debates WHERE id = ?", [debateId]);

      if (!debate) return;

      if (debate.created_by_id !== socket.user.userId && socket.user.role !== "admin") {
        return socket.emit("room_error", "Only the creator can delete this debate.");
      }

      await dbRun("DELETE FROM message_votes WHERE message_id IN (SELECT id FROM messages WHERE debate_id = ?)", [debateId]);
      await dbRun("DELETE FROM debate_scores WHERE message_id IN (SELECT id FROM messages WHERE debate_id = ?)", [debateId]);
      await dbRun("DELETE FROM messages WHERE debate_id = ?", [debateId]);
      await dbRun("DELETE FROM debate_participants WHERE debate_id = ?", [debateId]);
      await dbRun("DELETE FROM debates WHERE id = ?", [debateId]);

      await emitDebatesForFrontend();
    } catch (error) {
      console.error("Delete debate error:", error);
      socket.emit("room_error", "Failed to delete debate.");
    }
  });

  socket.on("end_debate", async ({ debateId }) => {
    try {
      if (!socket.user) return;

      const debate = await dbGet("SELECT * FROM debates WHERE id = ?", [debateId]);

      if (!debate) return;

      if (debate.created_by_id !== socket.user.userId && socket.user.role !== "admin") {
        return socket.emit("room_error", "Only the creator can end this debate.");
      }

      const messages = await dbAll(
        `SELECT 
          m.id,
          m.message_text as text,
          m.votes_count as votes,
          m.created_at as timestamp,
          m.user_id as userId,
          dp.role as role,
          ds.logic_score,
          ds.evidence_score,
          ds.tone_score,
          ds.persuasiveness_score,
          ds.overall_score,
          ds.ai_feedback
        FROM messages m
        LEFT JOIN debate_participants dp 
          ON dp.debate_id = m.debate_id AND dp.user_id = m.user_id
        LEFT JOIN debate_scores ds 
          ON ds.message_id = m.id
        WHERE m.debate_id = ?
        ORDER BY m.created_at ASC`,
        [debateId]
      );

      const debateResult = await calculateAndSaveDebateResult(debateId);

      io.to(debateId).emit("debate_ended", {
        debate: await getSingleDebateForFrontend(debateId),
        messages: messages.map((msg) => ({
          id: msg.id,
          text: msg.text,
          votes: msg.votes || 0,
          timestamp: new Date(msg.timestamp).getTime(),
          userId: msg.userId,
          author:
            msg.role === "debater_A"
              ? "Debater A"
              : msg.role === "debater_B"
              ? "Debater B"
              : "Participant",
          aiScore: msg.overall_score,
          aiFeedback: msg.ai_feedback,
          aiScores: {
            logic_score: msg.logic_score,
            evidence_score: msg.evidence_score,
            tone_score: msg.tone_score,
            persuasiveness_score: msg.persuasiveness_score,
            overall_score: msg.overall_score,
            feedback: msg.ai_feedback,
          },
        })),
        reason: "manual",
        winner: debateResult.winner,
        loser: debateResult.loser,
        isTie: debateResult.isTie,
        scores: debateResult.scores,
      });

      await emitDebatesForFrontend();
    } catch (error) {
      console.error("End debate error:", error);
      socket.emit("room_error", "Failed to end debate.");
    }
  });

  socket.on('join_debate', async (debateId) => {
    try {
      console.log(`📢 Socket join_debate: user=${socket.user?.userId}, debateId=${debateId}`);
      if (!socket.user) {
        return socket.emit('error', { message: 'Authentication required to join debate' });
      }

      const debate = await dbGet('SELECT * FROM debates WHERE id = ?', [debateId]);
      if (!debate) {
        return socket.emit('error', { message: 'Debate room not found' });
      }

      socket.join(debateId);

      if (!debateUsers[debateId]) {
        debateUsers[debateId] = new Set();
        debateDebaters[debateId] = new Set();
        debateSpectators[debateId] = new Set();
        debateMessages[debateId] = [];
      }

      debateUsers[debateId].add(socket.id);

      const existingParticipant = await dbGet(
        'SELECT role FROM debate_participants WHERE debate_id = ? AND user_id = ?',
        [debateId, socket.user.userId]
      );

      let role = existingParticipant?.role || 'spectator';
      
      // If user created the debate, assign them as debater_A
      if (role === 'creator') {
        role = 'debater_A';
        await dbRun(
          'UPDATE debate_participants SET role = ? WHERE debate_id = ? AND user_id = ?',
          ['debater_A', debateId, socket.user.userId]
        );
      } else if (!existingParticipant) {
        // New participant - assign as debater or spectator based on available slots
        const debaterCount = await dbGet(
          `SELECT COUNT(*) as count FROM debate_participants
           WHERE debate_id = ? AND role IN ('debater_A', 'debater_B')`,
          [debateId]
        );

        if (debaterCount.count < 2) {
          role = debaterCount.count === 0 ? 'debater_A' : 'debater_B';
        }

        await dbRun(
          'INSERT OR IGNORE INTO debate_participants (debate_id, user_id, role) VALUES (?, ?, ?)',
          [debateId, socket.user.userId, role]
        );
      }

      if (role === 'debater_A' || role === 'debater_B') {
        debateDebaters[debateId].add(socket.id);
      } else {
        debateSpectators[debateId].add(socket.id);
      }

      const persistedMessages = await dbAll(
        'SELECT id, user_id as userId, message_text as text, votes_count as votes, created_at as timestamp FROM messages WHERE debate_id = ? ORDER BY created_at ASC',
        [debateId]
      );

      debateMessages[debateId] = persistedMessages.map((msg) => ({
        ...msg,
        timestamp: new Date(msg.timestamp).getTime(), // Convert to milliseconds
        author: msg.userId === socket.user.userId ? 'You' : 'Participant'
      }));

      const participants = await dbAll(
        `SELECT u.id as userId, u.name, dp.role FROM debate_participants dp
         JOIN users u ON dp.user_id = u.id
         WHERE dp.debate_id = ?`,
        [debateId]
      );

      socket.emit('role_assigned', { role, debateId, participants });
      socket.emit('debate_messages_update', debateMessages[debateId]);

      io.to(debateId).emit('user_joined', {
        userId: socket.user.userId,
        role,
        participants
      });

      // Auto-start debate when 2 debaters are present
      console.log(`📊 Debate ${debateId}: ${debateDebaters[debateId].size} debaters, started=${debate.started_at}`);
      if (debateDebaters[debateId] && debateDebaters[debateId].size >= 2) {
        // Check if debate hasn't already started
        const debateStatus = await dbGet('SELECT status, started_at, duration_minutes FROM debates WHERE id = ?', [debateId]);
        if (!debateStatus?.started_at) {
          console.log(`🚀 Auto-starting debate ${debateId}`);
          await dbRun(
            'UPDATE debates SET status = ?, started_at = datetime(\'now\') WHERE id = ?',
            ['active', debateId]
          );
          
          const durationMinutes = debateStatus?.duration_minutes || 5;
          io.to(debateId).emit('debate_started', {
            debateId,
            startedAt: new Date().toISOString(),
            durationMinutes
          });

          // Start the synchronized timer
          startDebateTimer(debateId, durationMinutes);
        }
      }
    } catch (error) {
      console.error('Join debate error:', error);
      socket.emit('error', { message: 'Failed to join debate' });
    }
  });

  socket.on('start_debate', async ({ debateId }) => {
    try {
      if (!socket.user) {
        return socket.emit('error', { message: 'Authentication required to start debate' });
      }

      const participant = await dbGet(
        'SELECT role FROM debate_participants WHERE debate_id = ? AND user_id = ?',
        [debateId, socket.user.userId]
      );

      // Allow creator, admin, or any debater to start
      const isAllowed = participant && 
        (participant.role === 'creator' || 
         participant.role === 'debater_A' || 
         participant.role === 'debater_B' || 
         socket.user.role === 'admin');

      if (!isAllowed) {
        return socket.emit('error', { message: 'You do not have permission to start this debate' });
      }

      const debate = await dbGet('SELECT duration_minutes FROM debates WHERE id = ?', [debateId]);
      const durationMinutes = debate?.duration_minutes || 5;

      await dbRun(
        'UPDATE debates SET status = ?, started_at = datetime(\'now\') WHERE id = ?',
        ['active', debateId]
      );

      io.to(debateId).emit('debate_started', {
        debateId,
        startedAt: new Date().toISOString(),
        durationMinutes
      });

      // Start the synchronized timer
      startDebateTimer(debateId, durationMinutes);
    } catch (error) {
      console.error('Start debate error:', error);
      socket.emit('error', { message: 'Failed to start debate' });
    }
  });

  socket.on('leave_debate', async (debateId) => {
    try {
      if (debateUsers[debateId]) debateUsers[debateId].delete(socket.id);
      if (debateDebaters[debateId]) debateDebaters[debateId].delete(socket.id);
      if (debateSpectators[debateId]) debateSpectators[debateId].delete(socket.id);

      await dbRun(
        'DELETE FROM debate_participants WHERE debate_id = ? AND user_id = ?',
        [debateId, socket.user?.userId]
      );

      socket.leave(debateId);

      const participants = await dbAll(
        `SELECT u.id as userId, u.name, dp.role FROM debate_participants dp
         JOIN users u ON dp.user_id = u.id
         WHERE dp.debate_id = ?`,
        [debateId]
      );

      io.to(debateId).emit('user_left', {
        userId: socket.user?.userId,
        participants
      });
    } catch (error) {
      console.error('Leave debate error:', error);
      socket.emit('error', { message: 'Failed to leave debate' });
    }
  });

  // ========== MESSAGING ==========

  socket.on('send_message', async ({ debateId, message }) => {
    try {
      if (!socket.user) {
        return socket.emit('error', { message: 'Authentication required to send message' });
      }

      if (!debateMessages[debateId]) {
        debateMessages[debateId] = [];
      }

      const participant = await dbGet(
        "SELECT role FROM debate_participants WHERE debate_id = ? AND user_id = ?",
        [debateId, socket.user.userId]
      );

      const roleLabel =
        participant?.role === "debater_A"
          ? "Debater A"
          : participant?.role === "debater_B"
          ? "Debater B"
          : socket.user?.name || "Participant";

      const msg = {
        ...message,
        timestamp: Date.now(),
        userId: socket.user.userId,
        author: roleLabel,
      };

      debateMessages[debateId].push(msg);

      // Use INSERT OR IGNORE in case the message was already inserted via API
      await dbRun(
        `INSERT OR IGNORE INTO messages (id, debate_id, user_id, message_text, argument_type)
         VALUES (?, ?, ?, ?, ?)`,
        [message.id, debateId, socket.user.userId, message.text, 'text']
      );

      io.to(debateId).emit('debate_messages_update', debateMessages[debateId]);
    } catch (error) {
      console.error('Send message error:', error);
      socket.emit('error', { message: 'Failed to send message' });
    }
  });

  socket.on('vote_message', async ({ debateId, messageId, delta }) => {
    try {
      if (!socket.user) {
        return socket.emit('error', { message: 'Authentication required to vote' });
      }

      if (!userVotes[debateId]) userVotes[debateId] = {};
      if (!userVotes[debateId][messageId]) userVotes[debateId][messageId] = new Set();

      if (delta === 1 && !userVotes[debateId][messageId].has(socket.user.userId)) {
        userVotes[debateId][messageId].add(socket.user.userId);
        
        await dbRun(
          'INSERT OR IGNORE INTO message_votes (message_id, user_id, vote_value) VALUES (?, ?, ?)',
          [messageId, socket.user.userId, 1]
        );

        await dbRun(
          'UPDATE messages SET votes_count = votes_count + 1 WHERE id = ?',
          [messageId]
        );
      } else if (delta === -1 && userVotes[debateId][messageId].has(socket.user.userId)) {
        userVotes[debateId][messageId].delete(socket.user.userId);
        
        await dbRun(
          'DELETE FROM message_votes WHERE message_id = ? AND user_id = ?',
          [messageId, socket.user.userId]
        );

        await dbRun(
          'UPDATE messages SET votes_count = votes_count - 1 WHERE id = ?',
          [messageId]
        );
      }

      const updatedMessages = await dbAll(
        'SELECT id, user_id as userId, message_text as text, votes_count as votes, created_at as timestamp FROM messages WHERE debate_id = ? ORDER BY created_at ASC',
        [debateId]
      );

      // Convert timestamps to milliseconds for frontend consistency
      const normalizedMessages = updatedMessages.map((msg) => ({
        ...msg,
        timestamp: new Date(msg.timestamp).getTime(),
        author: msg.userId === socket.user.userId ? 'You' : 'Participant'
      }));

      io.to(debateId).emit('debate_messages_update', normalizedMessages);
    } catch (error) {
      console.error('Vote message error:', error);
      socket.emit('error', { message: 'Failed to vote' });
    }
  });

  // ========== SPEECH TO TEXT ==========

  socket.on("start_speech_to_text", ({ debateId }) => {
    try {
      if (!socket.user) {
        return socket.emit("room_error", "Authentication required.");
      }

      if (activeSpeechConnections[debateId]) {
        try {
          activeSpeechConnections[debateId].ws.close();
        } catch {
          console.log("Old speech connection already closed");
        }
      }

      const speechWs = new WebSocket("ws://localhost:8000/ws/debate");

      activeSpeechConnections[debateId] = {
        ws: speechWs,
        socketId: socket.id,
      };

      speechWs.on("open", () => {
        console.log(`🎙️ Speech WebSocket connected for debate ${debateId}`);
        socket.emit("speech_ready", { debateId });
      });

      speechWs.on("message", (message) => {
        console.log("Python speech response:", message.toString());

        try {
          const data = JSON.parse(message.toString());

          const transcriptText =
            data.text ||
            data.transcript ||
            data.message ||
            "";

          if (!transcriptText.trim()) return;

          socket.emit("live_transcript_update", {
            text: transcriptText,
            speaker: socket.user?.name || "You",
            timestamp: Date.now(),
            debateId,
          });
        } catch (error) {
          console.error("Speech message parse error:", error);
        }
      });

      speechWs.on("error", (error) => {
        console.error("Speech WebSocket error:", error.message);
        socket.emit("speech_error", {
          error: "Speech-to-text service is not running or failed to connect.",
        });
      });

      speechWs.on("close", () => {
        console.log(`Speech WebSocket closed for debate ${debateId}`);
        delete activeSpeechConnections[debateId];
        socket.emit("speech_disconnected", { debateId });
      });
    } catch (error) {
      console.error("Start speech error:", error);
      socket.emit("speech_error", {
        error: "Failed to start speech recognition.",
      });
    }
  });

  socket.on("send_audio_data", ({ debateId, audioData }) => {
    try {
      const connection = activeSpeechConnections[debateId];

      if (!connection || !connection.ws) {
        console.log("No active speech websocket connection");
        return;
      }

      if (connection.ws.readyState !== WebSocket.OPEN) {
        console.log("Speech websocket is not open");
        return;
      }

      if (!audioData || !Array.isArray(audioData)) {
        console.log("Invalid audio data");
        return;
      }

      const int16Array = Int16Array.from(audioData);
      const audioBuffer = Buffer.from(int16Array.buffer);

      connection.ws.send(audioBuffer);
    } catch (error) {
      console.error("Send audio error:", error);
    }
  });

  socket.on("stop_speech_to_text", ({ debateId }) => {
    try {
      const connection = activeSpeechConnections[debateId];

      if (connection?.ws) {
        connection.ws.close();
      }

      delete activeSpeechConnections[debateId];

      console.log(`⏹️ Speech-to-text stopped for debate ${debateId}`);
      socket.emit("speech_disconnected", { debateId });
    } catch (error) {
      console.error("Stop speech error:", error);
    }
  });

  // ========== DISCONNECT ==========

  socket.on('disconnect', async (reason) => {
    console.log(`❌ Client disconnected: ${socket.id} (${reason})`);

    for (const [debateId, connection] of Object.entries(activeSpeechConnections)) {
      if (connection && connection.socketId === socket.id) {
        delete activeSpeechConnections[debateId];
      }
    }

    for (const debateId of Object.keys(debateUsers)) {
      if (debateUsers[debateId]) debateUsers[debateId].delete(socket.id);
      if (debateDebaters[debateId]) debateDebaters[debateId].delete(socket.id);
      if (debateSpectators[debateId]) debateSpectators[debateId].delete(socket.id);
    }

    if (socket.user) {
      const rooms = Array.from(socket.rooms).filter((room) => room !== socket.id);
      for (const debateId of rooms) {
        try {
          await dbRun(
            'DELETE FROM debate_participants WHERE debate_id = ? AND user_id = ?',
            [debateId, socket.user.userId]
          );
          io.to(debateId).emit('user_disconnected', {
            userId: socket.user.userId,
            socketId: socket.id,
            reason
          });
        } catch (error) {
          console.error('Disconnect cleanup error for debate', debateId, error);
        }
      }
    }
  });
});

// ==================== SERVER STARTUP ====================

const startServer = async () => {
  try {
    console.log('🗄️  Initializing database...');
    await initializeDatabase();

    try {
      await dbRun("ALTER TABLE debates ADD COLUMN winner_user_id INTEGER");
    } catch (error) {
      if (!error.message.includes("duplicate column name")) {
        console.error("Could not add winner_user_id column:", error.message);
      }
    }

    try {
      await dbRun("ALTER TABLE debates ADD COLUMN loser_user_id INTEGER");
    } catch (error) {
      if (!error.message.includes("duplicate column name")) {
        console.error("Could not add loser_user_id column:", error.message);
      }
    }

    try {
      await dbRun("ALTER TABLE debates ADD COLUMN is_tie INTEGER DEFAULT 0");
    } catch (error) {
      if (!error.message.includes("duplicate column name")) {
        console.error("Could not add is_tie column:", error.message);
      }
    }

    httpServer.listen(PORT, "0.0.0.0", () => {
      console.log(`\n${'='.repeat(60)}`);
      console.log(`✅ GroupMind Backend Server Running`);
      console.log(`${'='.repeat(60)}`);
      console.log(`🌐 HTTP Server: http://localhost:${PORT}`);
      console.log(`📡 Socket.io: ws://localhost:${PORT}`);
      console.log(`🔗 Frontend: ${FRONTEND_URL}`);
      console.log(`📝 Environment: ${NODE_ENV}`);
      console.log(`${'='.repeat(60)}\n`);
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error.message);
    process.exit(1);
  }
};

// Handle graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM signal received: closing HTTP server');
  httpServer.close(() => {
    console.log('HTTP server closed');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('SIGINT signal received: closing HTTP server');
  httpServer.close(() => {
    console.log('HTTP server closed');
    process.exit(0);
  });
});

// Start server
startServer();

export { app, io, httpServer };
