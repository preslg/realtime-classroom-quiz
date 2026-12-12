const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

/**
 * Normalizes a course MongoDB `_id` value into a clean string or returns `""`
 * if invalid/empty.
 *
 * @param {unknown} rawId - Course `_id` or payload object.
 * @returns {string}
 */
function normalizeCourseId(rawId) {
    if (rawId == null) return "";
    const str = typeof rawId === "object" && rawId !== null
        ? String(rawId._id ?? rawId.courseId ?? "").trim()
        : String(rawId).trim();

    if (!str) return "";
    return OBJECT_ID_REGEX.test(str) ? str : "";
}

/**
 * Strips sensitive fields (such as `inviteCode`) before broadcasting course updates.
 *
 * @param {object|null|undefined} course - Serialized course object.
 * @returns {object|null}
 */
function sanitizeBroadcastCourse(course) {
    if (!course || typeof course !== "object") return null;
    const { inviteCode: _omittedInviteCode, ...publicCourse } = course;
    return publicCourse;
}

/**
 * Initializes real-time Socket.io room subscriptions and broadcasts for
 * collaborative courses keyed by MongoDB `_id` (`course:<courseId>`).
 *
 * @param {import("socket.io").Server} io - Socket.io server instance.
 * @returns {{ emitCourseUpdated: Function }}
 */
export function initCourseSocket(io) {
    io.on("connection", (socket) => {
        socket.on("course:subscribe", (payload = {}) => {
            const courseId = normalizeCourseId(
                typeof payload === "string" ? payload : payload?.courseId
            );
            if (!courseId) return;
            socket.join(`course:${courseId}`);
        });

        socket.on("course:unsubscribe", (payload = {}) => {
            const courseId = normalizeCourseId(
                typeof payload === "string" ? payload : payload?.courseId
            );
            if (!courseId) return;
            socket.leave(`course:${courseId}`);
        });
    });

    /**
     * Emits a real-time `course:updated` event to all subscribers in `course:<courseId>`.
     *
     * @param {object|string} courseOrId - Serialized course object or course `_id`.
     * @param {object} [meta]
     * @param {string} [meta.actorUserId=""] - Profile `_id` of user triggering the update.
     * @param {string} [meta.reason="updated"] - Change reason identifier.
     * @param {object|null} [meta.course=null] - Explicit serialized course override.
     * @returns {void}
     */
    function emitCourseUpdated(courseOrId, { actorUserId = "", reason = "updated", course = null } = {}) {
        const payloadCourse = course || (typeof courseOrId === "object" ? courseOrId : null);
        const courseId = normalizeCourseId(
            payloadCourse?._id ?? courseOrId
        );

        if (!courseId) return;

        const sanitized = sanitizeBroadcastCourse(payloadCourse);
        io.to(`course:${courseId}`).emit("course:updated", {
            courseId,
            actorUserId,
            reason,
            course: sanitized ? { ...sanitized, _id: courseId } : null
        });
    }

    return {
        emitCourseUpdated
    };
}