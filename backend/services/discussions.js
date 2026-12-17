import mongoose from "mongoose";
import { QuestionComment } from "../data/models/QuestionComment.js";

/**
 * Deletes a comment and all of its nested child comments in a single
 * `$graphLookup` traversal + `deleteMany`, then notifies the course room.
 */
export async function deleteCommentThread({ courseId, questionId, commentId, io } = {}) {
    if (
        !mongoose.isValidObjectId(courseId) ||
        !mongoose.isValidObjectId(questionId) ||
        !mongoose.isValidObjectId(commentId)
    ) {
        return { deletedCount: 0, deletedIds: [] };
    }

    const courseObjectId = new mongoose.Types.ObjectId(String(courseId).trim());
    const questionObjectId = new mongoose.Types.ObjectId(String(questionId).trim());
    const rootCommentObjectId = new mongoose.Types.ObjectId(String(commentId).trim());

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

    const deletedIds = idsToDelete.map((id) => String(id));

    io?.to(`course:${String(courseId)}`).emit("question:commentThreadDeleted", {
        courseId: String(courseId),
        questionId: String(questionId),
        commentId: String(commentId),
        deletedIds
    });

    return {
        deletedCount: result.deletedCount ?? 0,
        deletedIds
    };
}

/**
 * Deletes all comments belonging to a single question (`questionId`) in a course
 * and notifies clients in the course room.
 */
export async function clearQuestionComments({ courseId, questionId, io } = {}) {
    if (!mongoose.isValidObjectId(courseId) || !mongoose.isValidObjectId(questionId)) {
        return { deletedCount: 0 };
    }

    const result = await QuestionComment.deleteMany({ courseId, questionId });

    io?.to(`course:${String(courseId)}`).emit("question:commentsCleared", {
        courseId: String(courseId),
        questionId: String(questionId)
    });

    return result;
}

/**
 * Deletes all comments belonging to a specific topic (`topicId`) in a course
 * and notifies clients in the course room.
 */
export async function clearTopicComments({ courseId, topicId, io } = {}) {
    if (!mongoose.isValidObjectId(courseId) || !mongoose.isValidObjectId(topicId)) {
        return { deletedCount: 0 };
    }

    const result = await QuestionComment.deleteMany({ courseId, topicId });

    io?.to(`course:${String(courseId)}`).emit("question:commentsCleared", {
        courseId: String(courseId),
        topicId: String(topicId)
    });

    return result;
}

/**
 * Deletes all question comments belonging to a deleted course.
 */
export async function clearCourseComments({ courseId, io } = {}) {
    if (!mongoose.isValidObjectId(courseId)) {
        return { deletedCount: 0 };
    }

    const result = await QuestionComment.deleteMany({ courseId });

    io?.to(`course:${String(courseId)}`).emit("course:commentsCleared", {
        courseId: String(courseId)
    });

    return result;
}