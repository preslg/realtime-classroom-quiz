import express from "express";
import mongoose from "mongoose";
import { QuestionComment } from "../data/models/QuestionComment.js";
import { Course } from "../data/models/Course.js";
import { UserProfile } from "../data/models/UserProfile.js";

const VALID_CHANNELS = new Set(["public", "coauthors"]);

function normalizeChannel(rawChannel) {
    if (rawChannel === undefined || rawChannel === null || String(rawChannel).trim() === "") {
        return "public";
    }
    const normalized = String(rawChannel).trim();
    return VALID_CHANNELS.has(normalized) ? normalized : null;
}

/**
 * Checks whether a user ID is the course creator (`createdBy`) or listed in `members`.
 */
function isCourseCoOwner(course, targetUserId) {
    if (!course || !targetUserId) return false;
    const targetKey = String(targetUserId).trim();

    if (course.createdBy && String(course.createdBy).trim() === targetKey) {
        return true;
    }

    return Array.isArray(course.members)
        ? course.members.some((m) => m?.userId && String(m.userId).trim() === targetKey)
        : false;
}

/**
 * Finds the `createdBy` user ID for a question embedded inside `course.topics`.
 */
function getQuestionAuthorId(course, questionId) {
    if (!course || !questionId) return "";
    const targetQuestionKey = String(questionId);

    for (const topic of course.topics || []) {
        const questions = Array.isArray(topic?.questions) ? topic.questions : [];
        const matched = questions.find((q) => String(q?._id) === targetQuestionKey);
        if (matched) {
            return matched.createdBy ? String(matched.createdBy).trim() : "";
        }
    }

    return "";
}

/**
 * Resolves current `displayName` values from `UserProfile` and computes
 * `isQuestionAuthor` from the question's `createdBy` field.
 */
async function hydrateComments(comments, course, questionCreatorId = "") {
    if (!Array.isArray(comments) || comments.length === 0) {
        return [];
    }

    const authorIds = [...new Set(comments.map((c) => String(c.authorId)).filter(Boolean))];
    const profiles = await UserProfile.find({ _id: { $in: authorIds } })
        .select("_id displayName")
        .lean();

    const nameMap = new Map(
        profiles.map((p) => [String(p._id), p.displayName || "Student"])
    );

    const normalizedCreatorId = String(questionCreatorId || "").trim();

    return comments.map((c) => {
        const authorKey = String(c.authorId);
        const isDeleted = Boolean(c.deletedAt);
        const channel = VALID_CHANNELS.has(c.channel) ? c.channel : "public";
        return {
            ...c,
            channel,
            authorName: isDeleted ? "Deleted user" : (nameMap.get(authorKey) || "Student"),
            isQuestionAuthor: isDeleted
                ? false
                : Boolean(normalizedCreatorId && authorKey === normalizedCreatorId),
            body: isDeleted ? "" : c.body
        };
    });
}

export function createQuestionCommentRouter({ io } = {}) {
    const router = express.Router();
    // GET /api/courses/:courseId/questions/:questionId/comments?channel=public|coauthors&userId=...
    // Fetches threaded comments for a question within a specific discussion channel ("public" or "coauthors").
    router.get("/api/courses/:courseId/questions/:questionId/comments", async (req, res) => {
        try {
            const { courseId, questionId } = req.params;

            // Default to "public" when omitted; returns null if an unrecognized channel is passed.
            const channel = normalizeChannel(req.query?.channel);

            // Trim requesterUserId so trailing/leading whitespace cannot break co-author ID matching.
            const requesterUserId =
                typeof req.query?.userId === "string" ? req.query.userId.trim() : "";

            // Ensure both route IDs are valid 24-hex MongoDB ObjectIds before querying.
            if (!mongoose.isValidObjectId(courseId) || !mongoose.isValidObjectId(questionId)) {
                return res.status(400).json({ error: "Invalid courseId or questionId." });
            }

            // Reject unsupported discussion channels early with a 400 client error.
            if (!channel) {
                return res.status(400).json({ error: "Invalid discussion channel." });
            }

            // Load course metadata (creator, members, and embedded questions) alongside sorted comments.
            const [course, rawComments] = await Promise.all([
                Course.findById(courseId).select("createdBy members topics").lean(),
                QuestionComment.find({ courseId, questionId, channel })
                    .sort({ createdAt: 1 })
                    .lean()
            ]);

            // Return 404 if the target course does not exist.
            if (!course) {
                return res.status(404).json({ error: "Course not found." });
            }

            // Restrict the "coauthors" channel strictly to course creators and members.
            if (channel === "coauthors") {
                if (!requesterUserId || !mongoose.isValidObjectId(requesterUserId)) {
                    return res.status(403).json({
                        error: "Co-author access requires a valid userId."
                    });
                }
                if (!isCourseCoOwner(course, requesterUserId)) {
                    return res.status(403).json({
                        error: "Only course co-authors can view co-author comments."
                    });
                }
            }

            // Resolve the question's creator ID so hydrateComments can flag question-author badges.
            const questionCreatorId = getQuestionAuthorId(course, questionId);

            // Attach display names, soft-deleted masking, and question-author status to each comment.
            const comments = await hydrateComments(rawComments, course, questionCreatorId);
            res.json({ comments });
        } catch (err) {
            // Avoid leaking internal database/runtime error details to the client.
            res.status(500).json({ error: "Failed to load comments." });
        }
    });

    // POST /api/courses/:courseId/questions/:questionId/comments
    router.post("/api/courses/:courseId/questions/:questionId/comments", async (req, res) => {
        try {
            const { courseId, questionId } = req.params;
            const { userId, body, parentCommentId, channel: rawChannel } = req.body;
            const channel = normalizeChannel(rawChannel);

            if (!mongoose.isValidObjectId(courseId) || !mongoose.isValidObjectId(questionId)) {
                return res.status(400).json({ error: "Invalid courseId or questionId." });
            }

            if (!channel) {
                return res.status(400).json({ error: "Invalid discussion channel." });
            }

            const trimmedBody = String(body || "").trim();
            if (!userId || !trimmedBody) {
                return res.status(400).json({ error: "userId and comment body are required." });
            }

            const course = await Course.findById(courseId).select("createdBy members topics").lean();
            if (!course) {
                return res.status(404).json({ error: "Course not found." });
            }

            if (channel === "coauthors" && !isCourseCoOwner(course, userId)) {
                return res.status(403).json({
                    error: "Only course co-authors can post in the co-authors discussion."
                });
            }

            let normalizedParentId = null;
            if (parentCommentId) {
                if (!mongoose.isValidObjectId(parentCommentId)) {
                    return res.status(400).json({ error: "Invalid parentCommentId." });
                }
                const parentExists = await QuestionComment.exists({
                    _id: parentCommentId,
                    courseId,
                    questionId,
                    channel
                });
                if (!parentExists) {
                    return res.status(404).json({ error: "Parent comment not found." });
                }
                normalizedParentId = parentCommentId;
            }

            const created = await QuestionComment.create({
                courseId,
                questionId,
                channel,
                parentCommentId: normalizedParentId,
                authorId: userId,
                body: trimmedBody
            });

            const questionCreatorId = getQuestionAuthorId(course, questionId);
            const [hydrated] = await hydrateComments(
                [created.toObject()],
                course,
                questionCreatorId
            );

            io?.to(`course:${courseId}`).emit("question:commentAdded", {
                courseId,
                questionId,
                channel,
                comment: hydrated
            });

            res.status(201).json({ comment: hydrated });
        } catch (err) {
            res.status(500).json({ error: "Failed to post comment." });
        }
    });

    // DELETE /api/courses/:courseId/questions/:questionId/comments/:commentId
    router.delete(
        "/api/courses/:courseId/questions/:questionId/comments/:commentId",
        async (req, res) => {
            try {
                const { courseId, questionId, commentId } = req.params;
                const { userId } = req.body;

                if (
                    !mongoose.isValidObjectId(courseId) ||
                    !mongoose.isValidObjectId(questionId) ||
                    !mongoose.isValidObjectId(commentId)
                ) {
                    return res.status(400).json({ error: "Invalid identifier." });
                }

                if (!userId) {
                    return res.status(400).json({ error: "userId is required." });
                }

                const comment = await QuestionComment.findOne({
                    _id: commentId,
                    courseId,
                    questionId
                });

                if (!comment) {
                    return res.status(404).json({ error: "Comment not found." });
                }

                const channel = VALID_CHANNELS.has(comment.channel) ? comment.channel : "public";

                const course = await Course.findById(courseId).select("createdBy members topics").lean();
                if (!course) {
                    return res.status(404).json({ error: "Course not found." });
                }

                const isCoOwner = isCourseCoOwner(course, userId);

                if (channel === "coauthors" && !isCoOwner) {
                    return res.status(403).json({
                        error: "Only course co-authors can delete co-author comments."
                    });
                }

                if (String(comment.authorId) !== String(userId) && !isCoOwner) {
                    return res.status(403).json({ error: "Not authorized to delete this comment." });
                }

                const hasReplies = await QuestionComment.exists({
                    courseId,
                    questionId,
                    channel,
                    parentCommentId: comment._id
                });

                const questionCreatorId = getQuestionAuthorId(course, questionId);

                let updatedComment = null;
                if (hasReplies) {
                    comment.deletedAt = new Date();
                    comment.body = "";
                    await comment.save();
                    const [hydrated] = await hydrateComments(
                        [comment.toObject()],
                        course,
                        questionCreatorId
                    );
                    updatedComment = hydrated;
                } else {
                    await comment.deleteOne();
                }

                io?.to(`course:${courseId}`).emit("question:commentDeleted", {
                    courseId,
                    questionId,
                    channel,
                    commentId,
                    softDeleted: Boolean(hasReplies),
                    comment: updatedComment
                });

                res.json({
                    ok: true,
                    softDeleted: Boolean(hasReplies),
                    comment: updatedComment
                });
            } catch (err) {
                res.status(500).json({ error: "Failed to delete comment." });
            }
        }
    );

    return router;
}