import "dotenv/config";
import express from "express";
import http from "http";
import cors from "cors";
import { Server } from "socket.io";
import { connectDB } from "./data/db.js";
import { initRoomManager } from "./sockets/roomManager.js";
import { initCourseSocket } from "./sockets/courseSocket.js";
import { initDiscussionSocket } from "./sockets/discussionSocket.js";
import { createProfileRouter } from "./routes/profileRoutes.js";
import { createCourseRouter } from "./routes/courseRoutes.js";
import { createProposalRouter } from "./routes/proposalRoutes.js";
import { createRoomRouter } from "./routes/roomRoutes.js";
import { createQuestionCommentRouter } from "./routes/questionCommentRoutes.js";
import discussionRoutes from "./routes/discussionRoutes.js";
import { startProposalSweep } from "./services/courseGovernance.js";

const PROPOSAL_SWEEP_INTERVAL_MS = Number(process.env.PROPOSAL_SWEEP_INTERVAL_MS) || 60 * 1000;

const PORT = process.env.PORT || 4000;
const CORS_ORIGIN = process.env.CORS_ORIGIN || "*";
const ROOM_IDLE_TTL_MS = Number(process.env.ROOM_IDLE_TTL_MS) || 2 * 60 * 60 * 1000;
const ROOM_CLEANUP_INTERVAL_MS = Number(process.env.ROOM_CLEANUP_INTERVAL_MS) || 5 * 60 * 1000;

const app = express();
app.use(cors({ origin: CORS_ORIGIN }));
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: CORS_ORIGIN,
        methods: ["GET", "POST", "DELETE"]
    }
});

const roomManager = initRoomManager(io, {
    roomIdleTtlMs: ROOM_IDLE_TTL_MS,
    roomCleanupIntervalMs: ROOM_CLEANUP_INTERVAL_MS
});

const courseSocket = initCourseSocket(io);
const discussionSocket = initDiscussionSocket(io);

app.use("/", createProfileRouter());
app.use(
    "/",
    createProposalRouter({
        emitCourseUpdated: courseSocket.emitCourseUpdated,
        syncUserCourseRooms: courseSocket.syncUserCourseRooms
    })
);
app.use(
    "/",
    createCourseRouter({
        getRoom: roomManager.getRoom,
        getActiveRoomCount: roomManager.getActiveRoomCount,
        getStudentCount: roomManager.getStudentCount,
        emitCourseUpdated: courseSocket.emitCourseUpdated
    })
);
app.use("/", createRoomRouter(roomManager));
app.use(
    "/",
    createQuestionCommentRouter({
        emitCommentAdded: discussionSocket.emitCommentAdded,
        emitCommentThreadDeleted: discussionSocket.emitCommentThreadDeleted,
        emitDiscussionUnreadUpdated: discussionSocket.emitDiscussionUnreadUpdated
    })
);
app.use("/api/discussions", discussionRoutes);

async function startServer() {
    await connectDB();
    const stopProposalSweep = startProposalSweep({
        emitCourseUpdated: courseSocket.emitCourseUpdated,
        intervalMs: PROPOSAL_SWEEP_INTERVAL_MS
    });

    server.listen(PORT, () => {
        console.log(`Classroom Quiz Socket.io server running on port ${PORT}`);
    });

    server.on("close", stopProposalSweep);
}

startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
});