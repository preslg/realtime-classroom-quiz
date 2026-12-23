import mongoose from "mongoose";
import { QuestionComment } from "../data/models/QuestionComment.js";
import { Course } from "../data/models/Course.js";
import { UserProfile } from "../data/models/UserProfile.js";
import { DiscussionReadState } from "../data/models/DiscussionReadState.js";

function toObjectId(value) {
    if (!value || !mongoose.isValidObjectId(value)) return null;
    return new mongoose.Types.ObjectId(String(value).trim());
}

/**
 * Deletes a comment and all of its nested child comments in a single
 * `$graphLookup` traversal + `deleteMany`, and invokes `onThreadDeleted` if provided.
 */
export async function deleteCommentThread({
    courseId,
    questionId,
    commentId,
    onThreadDeleted
} = {}) {
    const courseObjectId = toObjectId(courseId);
    const questionObjectId = toObjectId(questionId);
    const rootCommentObjectId = toObjectId(commentId);

    if (!courseObjectId || !questionObjectId || !rootCommentObjectId) {
        return { deletedCount: 0, deletedIds: [] };
    }

    const [tree] = await QuestionComment.aggregate([
        {
            $match: {
                _id: rootCommentObjectId,
                courseId: courseObjectId,
                questionId: questionObjectId
            }
        },
        {
            $graphLookup: {
                from: QuestionComment.collection.name,
                startWith: "$_id",
                connectFromField: "_id",
                connectToField: "parentCommentId",
                as: "descendants",
                restrictSearchWithMatch: {
                    courseId: courseObjectId,
                    questionId: questionObjectId
                }
            }
        },
        {
            $project: {
                _id: 0,
                ids: {
                    $concatArrays: [
                        ["$_id"],
                        {
                            $map: {
                                input: "$descendants",
                                as: "d",
                                in: "$$d._id"
                            }
                        }
                    ]
                }
            }
        }
    ]);

    const idsToDelete = tree?.ids || [];
    if (idsToDelete.length === 0) {
        return { deletedCount: 0, deletedIds: [] };
    }

    const result = await QuestionComment.deleteMany({
        _id: { $in: idsToDelete },
        courseId: courseObjectId,
        questionId: questionObjectId
    });

    // Keep DiscussionReadState rows even if the last comment is deleted so
    // participants retain their participation/lastSeenAt history if new comments
    // are posted on the question later. Read states are cleaned up when the
    // question, topic, or course is deleted, or when a member leaves the course.

    const deletedIds = idsToDelete.map((id) => String(id));

    onThreadDeleted?.({
        courseId: courseObjectId.toString(),
        questionId: questionObjectId.toString(),
        commentId: rootCommentObjectId.toString(),
        deletedIds
    });

    return {
        deletedCount: result.deletedCount ?? 0,
        deletedIds
    };
}

/**
 * Deletes all comments belonging to a single question (`questionId`) in a course,
 * clears read states, and invokes `onCleared` if provided.
 */
export async function clearQuestionComments({ courseId, questionId, onCleared } = {}) {
    const courseObjectId = toObjectId(courseId);
    const questionObjectId = toObjectId(questionId);
    if (!courseObjectId || !questionObjectId) {
        return { deletedCount: 0 };
    }

    const [result] = await Promise.all([
        QuestionComment.deleteMany({ courseId: courseObjectId, questionId: questionObjectId }),
        DiscussionReadState.deleteMany({ courseId: courseObjectId, questionId: questionObjectId })
    ]);

    onCleared?.({
        courseId: courseObjectId.toString(),
        questionId: questionObjectId.toString()
    });

    return result;
}

/**
 * Deletes all comments belonging to a specific topic (`topicId`) in a course,
 * clears affected read states, and invokes `onCleared` if provided.
 */
export async function clearTopicComments({ courseId, topicId, onCleared } = {}) {
    const courseObjectId = toObjectId(courseId);
    const topicObjectId = toObjectId(topicId);
    if (!courseObjectId || !topicObjectId) {
        return { deletedCount: 0 };
    }

    const affectedQuestionIds = await QuestionComment.distinct("questionId", {
        courseId: courseObjectId,
        topicId: topicObjectId
    });

    const [result] = await Promise.all([
        QuestionComment.deleteMany({ courseId: courseObjectId, topicId: topicObjectId }),
        affectedQuestionIds.length > 0
            ? DiscussionReadState.deleteMany({
                courseId: courseObjectId,
                questionId: { $in: affectedQuestionIds }
            })
            : Promise.resolve()
    ]);

    onCleared?.({
        courseId: courseObjectId.toString(),
        topicId: topicObjectId.toString()
    });

    return result;
}

/**
 * Deletes all question comments and read states belonging to a deleted course,
 * and invokes `onCleared` if provided.
 */
export async function clearCourseComments({ courseId, onCleared } = {}) {
    const courseObjectId = toObjectId(courseId);
    if (!courseObjectId) {
        return { deletedCount: 0 };
    }

    const [result] = await Promise.all([
        QuestionComment.deleteMany({ courseId: courseObjectId }),
        DiscussionReadState.deleteMany({ courseId: courseObjectId })
    ]);

    onCleared?.({
        courseId: courseObjectId.toString()
    });

    return result;
}

/**
 * Deletes a single member's read states for a course (call when a member leaves).
 */
export async function clearUserCourseReadStates({ userId, courseId } = {}) {
    const courseObjectId = toObjectId(courseId);
    const normalizedUserId = String(userId || "").trim();
    if (!courseObjectId || !normalizedUserId) {
        return { deletedCount: 0 };
    }

    return DiscussionReadState.deleteMany({
        userId: normalizedUserId,
        courseId: courseObjectId
    });
}

/**
 * Marks the author as participating in the thread and updates their `lastSeenAt`.
 */
export async function recordParticipationAndSeen({ userId, courseId, questionId, seenAt = new Date() }) {
    const courseObjectId = toObjectId(courseId);
    const questionObjectId = toObjectId(questionId);
    const normalizedUserId = String(userId || "").trim();
    if (!courseObjectId || !questionObjectId || !normalizedUserId) return null;

    return DiscussionReadState.findOneAndUpdate(
        { userId: normalizedUserId, questionId: questionObjectId },
        {
            $set: {
                courseId: courseObjectId,
                isParticipating: true,
                lastSeenAt: seenAt
            }
        },
        { upsert: true, new: true }
    );
}

/**
 * Updates `lastSeenAt` when a user opens/reads a thread without forcing participation.
 */
export async function markDiscussionSeen({ userId, courseId, questionId, seenAt = new Date() }) {
    const courseObjectId = toObjectId(courseId);
    const questionObjectId = toObjectId(questionId);
    const normalizedUserId = String(userId || "").trim();
    if (!courseObjectId || !questionObjectId || !normalizedUserId) return null;

    return DiscussionReadState.findOneAndUpdate(
        { userId: normalizedUserId, questionId: questionObjectId },
        {
            $set: { courseId: courseObjectId, lastSeenAt: seenAt },
            $setOnInsert: {
                isParticipating: false
            }
        },
        { upsert: true, new: true }
    );
}

/**
 * Notifies other participants in the thread via `emitUnread(userId, payload)`
 * when a new comment arrives.
 */
export async function notifyDiscussionParticipants({
    emitUnread,
    courseId,
    questionId,
    topicId = null,
    authorId,
    comment
}) {
    if (typeof emitUnread !== "function") return;
    const courseObjectId = toObjectId(courseId);
    const questionObjectId = toObjectId(questionId);
    const authorKey = String(authorId || "").trim();
    if (!courseObjectId || !questionObjectId) return;

    const participants = await DiscussionReadState.find({
        courseId: courseObjectId,
        questionId: questionObjectId,
        isParticipating: true,
        userId: { $ne: authorKey }
    })
        .select("userId lastSeenAt")
        .lean();

    if (participants.length === 0) return;

    const latestComment = {
        _id: comment?._id ? String(comment._id) : undefined,
        authorId: comment?.authorId,
        authorName: comment?.authorName,
        body: comment?.body,
        createdAt: comment?.createdAt
    };

    await Promise.all(
        participants.map(async (p) => {
            const unreadCount = await QuestionComment.countDocuments({
                courseId: courseObjectId,
                questionId: questionObjectId,
                authorId: { $ne: p.userId },
                createdAt: { $gt: p.lastSeenAt }
            });

            emitUnread(p.userId, {
                courseId: courseObjectId.toString(),
                questionId: questionObjectId.toString(),
                topicId: topicId ? String(topicId) : null,
                unreadCount,
                latestComment
            });
        })
    );
}

function extractQuestionDetails(course, questionId) {
    const targetKey = String(questionId);
    for (const topic of course?.topics || []) {
        for (const q of topic?.questions || []) {
            if (String(q?._id) === targetKey) {
                const options = (Array.isArray(q?.options) ? q.options : []).map((opt) => ({
                    _id: opt?._id ? String(opt._id) : undefined,
                    text: String(opt?.text || ""),
                    isCorrect: Boolean(opt?.isCorrect),
                    explanation: String(opt?.explanation || "")
                }));

                return {
                    topicId: topic?._id ? String(topic._id) : undefined,
                    topicTitle: topic?.title || "",
                    questionPrompt: q?.question || "",
                    options
                };
            }
        }
    }

    return {
        topicId: undefined,
        topicTitle: "",
        questionPrompt: "",
        options: []
    };
}

/**
 * Returns:
 * - `threads`: threads the user has participated in (with unread counts)
 * - `courseDiscussions`: other commented questions in courses the user is a member of
 * - `totalUnread`: sum of unread counts for `threads` (participating only)
 *
 * Both lists are hydrated with author display names and per-option answers & explanations.
 */
export async function listUserDiscussions(userId) {
    const normalizedUserId = String(userId || "").trim();
    if (!normalizedUserId) return { threads: [], courseDiscussions: [], totalUnread: 0 };

    const memberCourses = await Course.find({ "members.userId": normalizedUserId })
        .select("_id title topics")
        .lean();

    if (memberCourses.length === 0) {
        return { threads: [], courseDiscussions: [], totalUnread: 0 };
    }

    const courseIds = memberCourses.map((c) => c._id);
    const courseById = new Map(memberCourses.map((c) => [String(c._id), c]));

    const [readStates, comments] = await Promise.all([
        DiscussionReadState.find({
            userId: normalizedUserId,
            courseId: { $in: courseIds }
        }).lean(),
        QuestionComment.find({
            courseId: { $in: courseIds }
        })
            .sort({ createdAt: -1 })
            .lean()
    ]);

    const readStateByQuestion = new Map(
        readStates.map((rs) => [String(rs.questionId), rs])
    );

    const commentsByQuestion = new Map();
    for (const comment of comments) {
        const qKey = String(comment.questionId);
        if (!commentsByQuestion.has(qKey)) commentsByQuestion.set(qKey, []);
        commentsByQuestion.get(qKey).push(comment);
    }

    const rawParticipating = [];
    const rawCourseDiscussions = [];

    for (const [qKey, qComments] of commentsByQuestion.entries()) {
        if (qComments.length === 0) continue;

        const latest = qComments[0];
        const courseId = latest.courseId;
        const course = courseById.get(String(courseId));
        if (!course) continue;

        const readState = readStateByQuestion.get(qKey);
        const isParticipating = Boolean(readState?.isParticipating);
        const lastSeenAt = readState?.lastSeenAt ? new Date(readState.lastSeenAt) : null;

        const unreadCount = lastSeenAt
            ? qComments.filter(
                (c) =>
                    new Date(c.createdAt) > lastSeenAt &&
                    String(c.authorId) !== normalizedUserId
            ).length
            : qComments.filter((c) => String(c.authorId) !== normalizedUserId).length;

        const entry = {
            courseId,
            courseTitle: course.title || "",
            questionId: latest.questionId,
            lastSeenAt: readState?.lastSeenAt || null,
            isParticipating,
            unreadCount,
            totalComments: qComments.length,
            latestComment: {
                _id: latest._id,
                authorId: latest.authorId,
                body: latest.body,
                createdAt: latest.createdAt
            }
        };

        if (isParticipating) {
            rawParticipating.push(entry);
        } else {
            rawCourseDiscussions.push(entry);
        }
    }

    const authorIds = [
        ...new Set(
            [...rawParticipating, ...rawCourseDiscussions]
                .map((t) => t.latestComment?.authorId)
                .filter(Boolean)
        )
    ];

    const profiles = authorIds.length
        ? await UserProfile.find({ _id: { $in: authorIds } }).select("_id displayName").lean()
        : [];
    const nameMap = new Map(profiles.map((p) => [String(p._id), p.displayName || "Student"]));

    const hydrate = (item) => {
        const course = courseById.get(String(item.courseId));
        const { topicId, topicTitle, questionPrompt, options } = extractQuestionDetails(
            course,
            item.questionId
        );

        return {
            ...item,
            topicId,
            topicTitle,
            questionPrompt,
            options,
            latestComment: {
                ...item.latestComment,
                authorName: nameMap.get(String(item.latestComment?.authorId)) || "Student"
            }
        };
    };

    const byLatest = (a, b) =>
        new Date(b.latestComment?.createdAt || 0) - new Date(a.latestComment?.createdAt || 0);

    const threads = rawParticipating.map(hydrate).sort(byLatest);
    const courseDiscussions = rawCourseDiscussions.map(hydrate).sort(byLatest);
    const totalUnread = threads.reduce((sum, t) => sum + (t.unreadCount || 0), 0);

    return { threads, courseDiscussions, totalUnread };
}

/**
 * Lightweight unread count for the navbar badge (participating threads only).
 */
export async function getUserUnreadDiscussionCount(userId) {
    const normalizedUserId = String(userId || "").trim();
    if (!normalizedUserId) return 0;

    const result = await DiscussionReadState.aggregate([
        {
            $match: {
                userId: normalizedUserId,
                isParticipating: true
            }
        },
        {
            $lookup: {
                from: QuestionComment.collection.name,
                let: { qId: "$questionId", cId: "$courseId", seenAt: "$lastSeenAt" },
                pipeline: [
                    {
                        $match: {
                            $expr: {
                                $and: [
                                    { $eq: ["$questionId", "$$qId"] },
                                    { $eq: ["$courseId", "$$cId"] },
                                    { $gt: ["$createdAt", "$$seenAt"] },
                                    { $ne: ["$authorId", normalizedUserId] }
                                ]
                            }
                        }
                    },
                    { $count: "count" }
                ],
                as: "unread"
            }
        },
        {
            $project: {
                unreadCount: { $ifNull: [{ $arrayElemAt: ["$unread.count", 0] }, 0] }
            }
        },
        {
            $group: {
                _id: null,
                totalUnread: { $sum: "$unreadCount" }
            }
        }
    ]);

    return result[0]?.totalUnread || 0;
}