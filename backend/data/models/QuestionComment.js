import mongoose from "mongoose";

const questionCommentSchema = new mongoose.Schema(
    {
        courseId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Course",
            required: true,
            index: true
        },
        topicId: {
            type: mongoose.Schema.Types.ObjectId,
            default: null,
            index: true
        },
        questionId: {
            type: mongoose.Schema.Types.ObjectId,
            required: true,
            index: true
        },
        parentCommentId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "QuestionComment",
            default: null,
            index: true
        },
        authorId: {
            type: String,
            required: true,
            trim: true,
            index: true
        },
        body: {
            type: String,
            required: true,
            trim: true,
            maxlength: 1000
        },
        deletedAt: {
            type: Date,
            default: null
        }
    },
    { timestamps: true }
);

questionCommentSchema.index({ courseId: 1, questionId: 1, createdAt: 1 });
questionCommentSchema.index({ courseId: 1, topicId: 1, createdAt: 1 });

export const QuestionComment = mongoose.model("QuestionComment", questionCommentSchema);