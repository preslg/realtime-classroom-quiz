import express from "express";
import mongoose from "mongoose";
import { QuestionComment } from "../data/models/QuestionComment.js";
import { Course } from "../data/models/Course.js";
import { UserProfile } from "../data/models/UserProfile.js";
import {
    deleteCommentThread,
    notifyDiscussionParticipants,
    recordParticipationAndSeen
} from "../services/discussions.js";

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

function findQuestionContext(course, questionId) {
    if (!course || !questionId) return { topicId: null, creatorId: "" };
    const targetQuestionKey = String(questionId).trim();

    for (const topic of course.topics || []) {
        const questions = Array.isArray(topic?.questions) ? topic.questions : [];
        const matched = questions.find((q) => String(q?._id) === targetQuestionKey);
        if (matched) {
            return {
                topicId: topic?._id || null,
                creatorId: matched.createdBy ? String(matched.createdBy).trim() : ""
            };
        }
    }

    return { topicId: null, creatorId: "" };
}

async function hydrateComments(comments, questionCreatorId = "") {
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
        return {
            ...c,
            authorName: isDeleted ? "Deleted user" : (nameMap.get(authorKey) || "Student"),
            isQuestionAuthor: isDeleted
                ? false
                : Boolean(normalizedCreatorId && authorKey === normalizedCreatorId),
            body: isDeleted ? "" : c.body
        };
    });
}

export function createQuestionCommentRouter({
    emitCommentAdded,
    emitCommentThreadDeleted,
    emitDiscussionUnreadUpdated
} = {}) {
    const router = express.Router();

    router.get("/api/courses/:courseId/questions/:questionId/comments", async (req, res) => {
        try {
            const { courseId, questionId } = req.params;

            if (!mongoose.isValidObjectId(courseId) || !mongoose.isValidObjectId(questionId)) {
                return res.status(400).json({ error: "Invalid courseId or questionId." });
            }

            const [course, rawComments] = await Promise.all([
                Course.findById(courseId).select("createdBy members topics").lean(),
                QuestionComment.find({ courseId, questionId })
                    .sort({ createdAt: 1 })
                    .lean()
            ]);

            if (!course) {
                return res.status(404).json({ error: "Course not found." });
            }

            const { creatorId } = findQuestionContext(course, questionId);
            const comments = await hydrateComments(rawComments, creatorId);
            res.json({ comments });
        } catch (err) {
            res.status(500).json({ error: "Failed to load comments." });
        }
    });

    router.post("/api/courses/:courseId/questions/:questionId/comments", async (req, res) => {
        try {
            const { courseId, questionId } = req.params;
            const { userId, body, parentCommentId } = req.body;

            if (!mongoose.isValidObjectId(courseId) || !mongoose.isValidObjectId(questionId)) {
                return res.status(400).json({ error: "Invalid courseId or questionId." });
            }

            const trimmedBody = String(body || "").trim();
            if (!userId || !trimmedBody) {
                return res.status(400).json({ error: "userId and comment body are required." });
            }

            const course = await Course.findById(courseId).select("createdBy members topics").lean();
            if (!course) {
                return res.status(404).json({ error: "Course not found." });
            }

            let normalizedParentId = null;
            if (parentCommentId) {
                if (!mongoose.isValidObjectId(parentCommentId)) {
                    return res.status(400).json({ error: "Invalid parentCommentId." });
                }
                const parentExists = await QuestionComment.exists({
                    _id: parentCommentId,
                    courseId,
                    questionId
                });
                if (!parentExists) {
                    return res.status(404).json({ error: "Parent comment not found." });
                }
                normalizedParentId = parentCommentId;
            }

            const { topicId, creatorId } = findQuestionContext(course, questionId);

            const created = await QuestionComment.create({
                courseId,
                topicId,
                questionId,
                parentCommentId: normalizedParentId,
                authorId: userId,
                body: trimmedBody
            });

            await recordParticipationAndSeen({
                userId,
                courseId,
                questionId,
                seenAt: created.createdAt || new Date()
            });

            const [hydrated] = await hydrateComments([created.toObject()], creatorId);

            emitCommentAdded?.(courseId, {
                topicId: topicId ? String(topicId) : null,
                questionId,
                comment: hydrated
            });

            await notifyDiscussionParticipants({
                emitUnread: emitDiscussionUnreadUpdated,
                courseId,
                questionId,
                topicId,
                authorId: userId,
                comment: hydrated
            });

            res.status(201).json({ comment: hydrated });
        } catch (err) {
            res.status(500).json({ error: "Failed to post comment." });
        }
    });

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

                const course = await Course.findById(courseId).select("createdBy members").lean();
                if (!course) {
                    return res.status(404).json({ error: "Course not found." });
                }

                const isCoOwner = isCourseCoOwner(course, userId);

                if (String(comment.authorId) !== String(userId) && !isCoOwner) {
                    return res.status(403).json({ error: "Not authorized to delete this comment." });
                }

                const { deletedCount, deletedIds } = await deleteCommentThread({
                    courseId,
                    questionId,
                    commentId,
                    onThreadDeleted: (payload) => emitCommentThreadDeleted?.(courseId, payload)
                });

                res.json({
                    ok: true,
                    deletedCount,
                    deletedIds
                });
            } catch (err) {
                res.status(500).json({ error: "Failed to delete comment." });
            }
        }
    );

    return router;
}