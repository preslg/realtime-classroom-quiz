const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

function normalizeId(value) {
    const str = value != null ? String(value).trim() : "";
    return OBJECT_ID_REGEX.test(str) ? str : "";
}

function normalizeUserId(value) {
    return value != null ? String(value).trim() : "";
}

export function initDiscussionSocket(io) {
    function applyUserRoomToSocket(sock, targetUserId) {
        const desiredRoom = targetUserId ? `user:${targetUserId}` : "";

        for (const room of sock.rooms) {
            if (room.startsWith("user:") && room !== desiredRoom) {
                sock.leave(room);
            }
        }

        if (desiredRoom) {
            sock.join(desiredRoom);
        }
    }

    async function syncUserDiscussionRoom(userId) {
        const cleanUserId = normalizeUserId(userId);
        if (!cleanUserId) return;

        const sockets = await io.fetchSockets();
        for (const sock of sockets) {
            if (normalizeUserId(sock.data?.userId) === cleanUserId) {
                applyUserRoomToSocket(sock, cleanUserId);
            }
        }
    }

    io.on("connection", (socket) => {
        const initialUserId = normalizeUserId(socket.handshake.auth?.userId);
        if (initialUserId) {
            socket.data.userId = initialUserId;
            applyUserRoomToSocket(socket, initialUserId);
        }

        socket.on("discussions:syncUser", (payload = {}, callback) => {
            const rawUserId = typeof payload === "string" ? payload : payload?.userId;
            const cleanUserId = normalizeUserId(rawUserId);

            socket.data.userId = cleanUserId;
            applyUserRoomToSocket(socket, cleanUserId);

            if (typeof callback === "function") {
                callback({
                    ok: true,
                    userId: cleanUserId,
                    room: cleanUserId ? `user:${cleanUserId}` : null
                });
            }
        });

        socket.on("disconnect", () => {
            if (socket.data?.userId) {
                socket.leave(`user:${socket.data.userId}`);
                socket.data.userId = "";
            }
        });
    });

    function emitDiscussionUnreadUpdated(
        userId,
        {
            courseId,
            questionId,
            topicId = null,
            unreadCount = 0,
            latestComment = null
        } = {}
    ) {
        const cleanUserId = normalizeUserId(userId);
        const cleanCourseId = normalizeId(courseId);
        const cleanQuestionId = normalizeId(questionId);
        if (!cleanUserId || !cleanCourseId || !cleanQuestionId) return;

        io.to(`user:${cleanUserId}`).emit("discussions:unreadUpdated", {
            courseId: cleanCourseId,
            questionId: cleanQuestionId,
            topicId: normalizeId(topicId) || null,
            unreadCount: Math.max(0, Number(unreadCount) || 0),
            latestComment
        });
    }

    function emitCommentAdded(courseId, { topicId = null, questionId, comment } = {}) {
        const cleanCourseId = normalizeId(courseId);
        const cleanQuestionId = normalizeId(questionId);
        if (!cleanCourseId || !cleanQuestionId) return;

        io.to(`course:${cleanCourseId}`).emit("question:commentAdded", {
            courseId: cleanCourseId,
            topicId: normalizeId(topicId) || null,
            questionId: cleanQuestionId,
            comment
        });
    }

    function emitCommentThreadDeleted(courseId, { questionId, commentId, deletedIds = [] } = {}) {
        const cleanCourseId = normalizeId(courseId);
        const cleanQuestionId = normalizeId(questionId);
        if (!cleanCourseId || !cleanQuestionId) return;

        io.to(`course:${cleanCourseId}`).emit("question:commentThreadDeleted", {
            courseId: cleanCourseId,
            questionId: cleanQuestionId,
            commentId: normalizeId(commentId) || String(commentId || ""),
            deletedIds
        });
    }

    function emitCommentsCleared(courseId, { questionId = null, topicId = null } = {}) {
        const cleanCourseId = normalizeId(courseId);
        if (!cleanCourseId) return;

        const payload = { courseId: cleanCourseId };
        if (questionId) payload.questionId = normalizeId(questionId);
        if (topicId) payload.topicId = normalizeId(topicId);

        const eventName = questionId || topicId
            ? "question:commentsCleared"
            : "course:commentsCleared";

        io.to(`course:${cleanCourseId}`).emit(eventName, payload);
    }

    return {
        emitDiscussionUnreadUpdated,
        emitCommentAdded,
        emitCommentThreadDeleted,
        emitCommentsCleared,
        syncUserDiscussionRoom
    };
}