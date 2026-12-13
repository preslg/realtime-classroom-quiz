import { Router } from "express";

/**
 * Builds a summary payload for an active live quiz room.
 *
 * @param {object|null} room - Live room state object.
 * @param {Function} [getStudentCount] - Optional custom student count resolver `(room) => number`.
 * @returns {object|null}
 */
export function buildRoomSummary(room, getStudentCount) {
    if (!room) return null;

    const studentCount =
        typeof getStudentCount === "function"
            ? getStudentCount(room)
            : Object.keys(room.students || {}).length;

    return {
        roomId: room.roomId,
        title: room.title,
        disciplineId: room.disciplineId ?? null,
        departmentId: room.departmentId ?? null,
        totalQuestions: room.totalQuestions,
        currentQuestionIndex: room.currentQuestionIndex,
        isRevealed: room.isRevealed,
        studentCount
    };
}

/**
 * Creates the Express router for health and live room lookups.
 *
 * @param {object} [options]
 * @param {Function} [options.getRoom] - Returns active room state by `roomId`.
 * @param {Function} [options.getActiveRoomCount] - Returns active room count.
 * @param {Function} [options.getStudentCount] - Returns student count for a room.
 * @returns {import("express").Router}
 */
export function createRoomRouter({ getRoom, getActiveRoomCount, getStudentCount } = {}) {
    const router = Router();

    router.get("/health", (_req, res) => {
        res.json({
            status: "ok",
            activeRooms: typeof getActiveRoomCount === "function" ? getActiveRoomCount() : 0
        });
    });

    /**
     * GET /api/rooms/:roomId
     * @param {string} roomId - Live quiz room ID.
     */
    router.get("/api/rooms/:roomId", (req, res) => {
        const room = typeof getRoom === "function" ? getRoom(req.params.roomId) : null;
        if (!room) {
            return res.status(404).json({ error: "Room not found" });
        }

        return res.json(buildRoomSummary(room, getStudentCount));
    });

    return router;
}