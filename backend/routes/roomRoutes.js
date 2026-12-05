import { Router } from "express";

export function buildRoomSummary(room, getStudentCount) {
    if (!room) return null;

    const studentCount =
        typeof getStudentCount === "function"
            ? getStudentCount(room)
            : Object.keys(room.students || {}).length;

    return {
        roomId: room.roomId,
        title: room.title,
        subject: room.subject,
        totalQuestions: room.totalQuestions,
        currentQuestionIndex: room.currentQuestionIndex,
        isRevealed: room.isRevealed,
        studentCount
    };
}

export function createRoomRouter({ getRoom, getActiveRoomCount, getStudentCount } = {}) {
    const router = Router();

    router.get("/health", (_req, res) => {
        res.json({
            status: "ok",
            activeRooms: typeof getActiveRoomCount === "function" ? getActiveRoomCount() : 0
        });
    });

    // Optional HTTP room lookup (useful for debugging or pre-join room validation)
    router.get("/api/rooms/:roomId", (req, res) => {
        const room = typeof getRoom === "function" ? getRoom(req.params.roomId) : null;
        if (!room) {
            return res.status(404).json({ error: "Room not found" });
        }

        return res.json(buildRoomSummary(room, getStudentCount));
    });

    return router;
}