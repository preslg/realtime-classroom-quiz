function normalizeSlug(rawSlug) {
    return typeof rawSlug === "string" ? rawSlug.trim().toLowerCase() : "";
}

function sanitizeBroadcastCourse(course) {
    if (!course || typeof course !== "object") return null;
    const { inviteCode: _omittedInviteCode, ...publicCourse } = course;
    return publicCourse;
}

export function initCourseSocket(io) {
    io.on("connection", (socket) => {
        socket.on("course:subscribe", (payload = {}) => {
            const slug = normalizeSlug(
                typeof payload === "string" ? payload : payload?.slug
            );
            if (!slug) return;
            socket.join(`course:${slug}`);
        });

        socket.on("course:unsubscribe", (payload = {}) => {
            const slug = normalizeSlug(
                typeof payload === "string" ? payload : payload?.slug
            );
            if (!slug) return;
            socket.leave(`course:${slug}`);
        });
    });

    function emitCourseUpdated(courseOrSlug, { actorUserId = "", reason = "updated", course = null } = {}) {
        const payloadCourse = course || (typeof courseOrSlug === "object" ? courseOrSlug : null);
        const slug = normalizeSlug(
            typeof courseOrSlug === "string"
                ? courseOrSlug
                : payloadCourse?.slug || payloadCourse?.id
        );

        if (!slug) return;

        io.to(`course:${slug}`).emit("course:updated", {
            slug,
            actorUserId,
            reason,
            course: sanitizeBroadcastCourse(payloadCourse)
        });
    }

    return {
        emitCourseUpdated
    };
}