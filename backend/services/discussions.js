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
        { upsert: true, returnDocument: "after" }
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
        { upsert: true, returnDocument: "after" }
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
 * Builds the data needed for the Discussions page for a single user.
 *
 * Splits commented question threads into two mutually exclusive lists:
 * - `threads`: threads where the user has `isParticipating: true` (including
 *   threads in courses they are no longer or never a member of).
 * - `courseDiscussions`: other commented threads inside courses where the user
 *   is currently a member.
 *
 * `totalUnread` only sums unread comments from `threads` so the navbar badge
 * reflects participated discussions rather than passive course feeds.
 *
 * @param {string} userId - User identifier from query/profile state.
 * @returns {Promise<{
 *   threads: Array<object>,
 *   courseDiscussions: Array<object>,
 *   totalUnread: number
 * }>}
 */
export async function listUserDiscussions(userId) {
    // Normalize and guard early so empty IDs never hit MongoDB.
    const uid = String(userId || "").trim();
    if (!uid) return { threads: [], courseDiscussions: [], totalUnread: 0 };

    // Load the user's current course memberships and all read/participation states in parallel.
    const [memberCourses, states] = await Promise.all([
        Course.find({ "members.userId": uid }).select("_id title topics").lean(),
        DiscussionReadState.find({ userId: uid }).lean()
    ]);

    const memberCourseIds = memberCourses.map((c) => c._id);
    const memberCourseSet = new Set(memberCourseIds.map(String));
    const stateByQuestion = new Map(states.map((s) => [String(s.questionId), s]));

    // Collect question IDs where the user actively participates so external threads are still included.
    const participatingQIds = states
        .filter((s) => s.isParticipating)
        .map((s) => s.questionId);

    // Fetch comments for member courses plus any participating threads outside those courses.
    const comments = await QuestionComment.find({
        $or: [
            ...(memberCourseIds.length ? [{ courseId: { $in: memberCourseIds } }] : []),
            ...(participatingQIds.length ? [{ questionId: { $in: participatingQIds } }] : [])
        ]
    })
        .sort({ createdAt: -1 })
        .lean();

    if (!comments.length) {
        return { threads: [], courseDiscussions: [], totalUnread: 0 };
    }

    // Seed lookup map with member courses, then fetch any extra courses referenced by comments.
    const courseById = new Map(memberCourses.map((c) => [String(c._id), c]));
    const missingCourseIds = [
        ...new Set(
            comments
                .map((c) => String(c.courseId))
                .filter((id) => !courseById.has(id) && mongoose.isValidObjectId(id))
        )
    ].map((id) => new mongoose.Types.ObjectId(id));

    if (missingCourseIds.length) {
        const extraCourses = await Course.find({ _id: { $in: missingCourseIds } })
            .select("_id title topics")
            .lean();
        for (const c of extraCourses) courseById.set(String(c._id), c);
    }

    // Bucket comments by questionId; comments are already sorted newest-first from the query.
    const commentsByQuestion = new Map();
    for (const c of comments) {
        const qKey = String(c.questionId);
        if (!commentsByQuestion.has(qKey)) commentsByQuestion.set(qKey, []);
        commentsByQuestion.get(qKey).push(c);
    }

    const threads = [];
    const courseDiscussions = [];

    for (const [qKey, qComments] of commentsByQuestion.entries()) {
        const latest = qComments[0];
        const courseKey = String(latest.courseId);
        const course = courseById.get(courseKey);

        // Skip orphaned comments whose parent course no longer exists.
        if (!course) continue;

        const state = stateByQuestion.get(qKey);
        const isParticipating = Boolean(state?.isParticipating);

        // Guard against any stale state/comment rows outside both participation and membership.
        if (!isParticipating && !memberCourseSet.has(courseKey)) continue;

        // Only participating threads track unread counts; passive course threads stay at 0.
        const seenAt = state?.lastSeenAt ? new Date(state.lastSeenAt) : null;
        const unreadCount = isParticipating
            ? qComments.filter(
                (c) => String(c.authorId) !== uid && (!seenAt || new Date(c.createdAt) > seenAt)
            ).length
            : 0;

        // Hydrate question text, topic title, and answer options from the embedded course tree.
        const { topicTitle, questionPrompt, options } = extractQuestionDetails(
            course,
            latest.questionId
        );

        const item = {
            courseId: latest.courseId,
            courseTitle: course.title || "",
            questionId: latest.questionId,
            topicTitle,
            questionPrompt,
            options,
            totalComments: qComments.length,
            unreadCount,
            updatedAt: latest.createdAt
        };

        // Push into exactly one list to avoid duplicate cards in the UI.
        (isParticipating ? threads : courseDiscussions).push(item);
    }

    // Sort both lists by most recent comment activity.
    const byUpdated = (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt);
    threads.sort(byUpdated);
    courseDiscussions.sort(byUpdated);

    // Navbar/header badge count is strictly derived from participating threads.
    const totalUnread = threads.reduce((sum, t) => sum + t.unreadCount, 0);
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