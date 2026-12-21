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
 * `$graphLookup` traversal + `deleteMany`, cleans up orphan read states,
 * and invokes `onThreadDeleted` if provided.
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

    const remaining = await QuestionComment.exists({
        courseId: courseObjectId,
        questionId: questionObjectId,
        deletedAt: null
    });
    if (!remaining) {
        await DiscussionReadState.deleteMany({
            courseId: courseObjectId,
            questionId: questionObjectId
        });
    }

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
                deletedAt: null,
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
                    topicTitle: topic?.title || "",
                    questionPrompt: q?.question || "",
                    options
                };
            }
        }
    }

    return {
        topicTitle: "",
        questionPrompt: "",
        options: []
    };
}

/**
 * Returns threads the user has participated in, with unread counts, hydrated names,
 * and per-option answers & explanations from `Course`.
 */
export async function listUserDiscussions(userId) {
    const normalizedUserId = String(userId || "").trim();
    if (!normalizedUserId) return { threads: [], totalUnread: 0 };

    const rawThreads = await DiscussionReadState.aggregate([
        {
            $match: {
                userId: normalizedUserId,
                isParticipating: true
            }
        },
        {
            $lookup: {
                from: QuestionComment.collection.name,
                let: { qId: "$questionId", cId: "$courseId" },
                pipeline: [
                    {
                        $match: {
                            $expr: {
                                $and: [
                                    { $eq: ["$questionId", "$$qId"] },
                                    { $eq: ["$courseId", "$$cId"] }
                                ]
                            },
                            deletedAt: null
                        }
                    },
                    { $sort: { createdAt: -1 } }
                ],
                as: "comments"
            }
        },
        { $match: { "comments.0": { $exists: true } } },
        {
            $addFields: {
                latestComment: { $arrayElemAt: ["$comments", 0] },
                unreadCount: {
                    $size: {
                        $filter: {
                            input: "$comments",
                            as: "c",
                            cond: {
                                $and: [
                                    { $gt: ["$$c.createdAt", "$lastSeenAt"] },
                                    { $ne: ["$$c.authorId", normalizedUserId] }
                                ]
                            }
                        }
                    }
                }
            }
        },
        {
            $lookup: {
                from: Course.collection.name,
                localField: "courseId",
                foreignField: "_id",
                as: "course"
            }
        },
        { $unwind: { path: "$course", preserveNullAndEmptyArrays: true } },
        {
            $project: {
                _id: 0,
                courseId: 1,
                courseTitle: "$course.title",
                courseTopics: "$course.topics",
                questionId: 1,
                lastSeenAt: 1,
                unreadCount: 1,
                totalComments: { $size: "$comments" },
                latestComment: {
                    _id: "$latestComment._id",
                    authorId: "$latestComment.authorId",
                    body: "$latestComment.body",
                    createdAt: "$latestComment.createdAt"
                }
            }
        },
        { $sort: { "latestComment.createdAt": -1 } }
    ]);

    const authorIds = [
        ...new Set(rawThreads.map((t) => t.latestComment?.authorId).filter(Boolean))
    ];
    const profiles = authorIds.length
        ? await UserProfile.find({ _id: { $in: authorIds } }).select("_id displayName").lean()
        : [];
    const nameMap = new Map(profiles.map((p) => [String(p._id), p.displayName || "Student"]));

    const threads = rawThreads.map(({ courseTopics, latestComment, ...rest }) => {
        const { topicTitle, questionPrompt, options } = extractQuestionDetails(
            { topics: courseTopics },
            rest.questionId
        );

        return {
            ...rest,
            topicTitle,
            questionPrompt,
            options,
            latestComment: {
                ...latestComment,
                authorName: nameMap.get(String(latestComment?.authorId)) || "Student"
            }
        };
    });

    const totalUnread = threads.reduce((sum, t) => sum + (t.unreadCount || 0), 0);
    return { threads, totalUnread };
}

/**
 * Lightweight unread count for the navbar badge.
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
                            },
                            deletedAt: null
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