import { Course } from "../data/models/Course.js";

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

function normalizeId(value) {
    const str = value != null ? String(value).trim() : "";
    return OBJECT_ID_REGEX.test(str) ? str : "";
}

/**
 * Returns stringified course IDs where `userId` is currently a member.
 */
async function getUserCourseIds(userId) {
    const cleanUserId = normalizeId(userId);
    if (!cleanUserId) return [];

    const courses = await Course.find(
        { "members.userId": cleanUserId },
        { _id: 1 }
    ).lean();

    return courses.map((c) => String(c._id));
}

export function initCourseSocket(io) {
    /**
     * Reconciles a single socket's `course:<id>` rooms against `targetCourseIds`.
     */
    function applyCourseRoomsToSocket(sock, targetCourseIds) {
        for (const room of sock.rooms) {
            if (room.startsWith("course:")) {
                const courseId = room.slice("course:".length);
                if (!targetCourseIds.has(courseId)) {
                    sock.leave(room);
                }
            }
        }

        for (const courseId of targetCourseIds) {
            sock.join(`course:${courseId}`);
        }
    }

    /**
     * Re-syncs all currently connected sockets associated with `userId`.
     * Call this from HTTP join/leave or proposal approval routes after saving to MongoDB
     * and before emitting `course:updated`.
     */
    async function syncUserCourseRooms(userId) {
        const cleanUserId = normalizeId(userId);
        if (!cleanUserId) return;

        const targetCourseIds = new Set(await getUserCourseIds(cleanUserId));
        const sockets = await io.fetchSockets();

        for (const sock of sockets) {
            if (normalizeId(sock.data?.userId) === cleanUserId) {
                applyCourseRoomsToSocket(sock, targetCourseIds);
            }
        }
    }

    io.on("connection", (socket) => {
        socket.data.userId = "";

        socket.on("course:syncUser", async ({ userId } = {}, callback) => {
            const cleanUserId = normalizeId(userId);
            socket.data.userId = cleanUserId;

            try {
                const targetCourseIds = new Set(
                    await getUserCourseIds(cleanUserId)
                );
                applyCourseRoomsToSocket(socket, targetCourseIds);

                if (typeof callback === "function") {
                    callback({
                        ok: true,
                        userId: cleanUserId,
                        courseIds: Array.from(targetCourseIds)
                    });
                }
            } catch (err) {
                console.error("Failed to sync course rooms for user:", err);
                if (typeof callback === "function") {
                    callback({ ok: false, error: "Failed to sync course rooms" });
                }
            }
        });

        // socket.on("course:subscribe", ({ courseId } = {}) => {
        //     const cleanCourseId = normalizeId(courseId);
        //     if (cleanCourseId) {
        //         socket.join(`course:${cleanCourseId}`);
        //     }
        // });

        // socket.on("course:unsubscribe", ({ courseId } = {}) => {
        //     const cleanCourseId = normalizeId(courseId);
        //     if (cleanCourseId) {
        //         socket.leave(`course:${cleanCourseId}`);
        //     }
        // });

        socket.on("disconnect", () => {
            socket.data.userId = "";
        });
    });

    function emitCourseUpdated(
        courseOrId,
        { actorUserId = "", reason = "updated", course = null } = {}
    ) {
        const payloadCourse = course || (typeof courseOrId === "object" ? courseOrId : null);
        const courseId = normalizeId(payloadCourse?._id ?? courseOrId);
        if (!courseId) return;

        const { inviteCode: _omitted, ...publicCourse } = payloadCourse || {};
        io.to(`course:${courseId}`).emit("course:updated", {
            courseId,
            actorUserId,
            reason,
            course: payloadCourse ? { ...publicCourse, _id: courseId } : null
        });
    }

    return {
        emitCourseUpdated,
        syncUserCourseRooms
    };
}