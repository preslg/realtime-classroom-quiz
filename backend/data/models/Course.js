import mongoose from "mongoose";

const optionSchema = new mongoose.Schema(
    {
        id: {
            type: String,
            required: true,
            trim: true
        },
        text: {
            type: String,
            required: true,
            trim: true
        },
        isCorrect: {
            type: Boolean,
            required: true,
            default: false
        },
        explanation: {
            type: String,
            default: ""
        }
    },
    { _id: false }
);

const questionSchema = new mongoose.Schema(
    {
        id: {
            type: String,
            trim: true
        },
        question: {
            type: String,
            required: true,
            trim: true
        },
        options: {
            type: [optionSchema],
            validate: {
                validator(options) {
                    return (
                        Array.isArray(options) &&
                        options.length >= 2 &&
                        options.some((opt) => opt.isCorrect === true)
                    );
                },
                message: "Each question must have at least 2 options and at least 1 correct answer"
            }
        }
    },
    { _id: true }
);

const topicSchema = new mongoose.Schema(
    {
        id: {
            type: String,
            trim: true
        },
        title: {
            type: String,
            required: true,
            trim: true
        },
        createdBy: {
            type: String,
            default: null,
            index: true
        },
        isCustom: {
            type: Boolean,
            default: false
        },
        questions: {
            type: [questionSchema],
            default: []
        }
    },
    { _id: true }
);

const courseSchema = new mongoose.Schema(
    {
        slug: {
            type: String,
            required: true,
            unique: true,
            index: true,
            trim: true
        },
        title: {
            type: String,
            required: true,
            trim: true
        },
        subject: {
            type: String,
            required: true,
            trim: true
        },
        createdBy: {
            type: String,
            default: null,
            index: true
        },
        isCustom: {
            type: Boolean,
            default: false,
            index: true
        },
        isPublic: {
            type: Boolean,
            default: false,
            index: true
        },
        topics: {
            type: [topicSchema],
            default: []
        }
    },
    {
        timestamps: true,
        toJSON: {
            virtuals: true,
            transform(_doc, ret) {
                ret.id = ret.slug;
                delete ret._id;
                delete ret.__v;
                return ret;
            }
        }
    }
);


courseSchema.index({ isCustom: 1, isPublic: 1, updatedAt: -1 });

export const Course = mongoose.model("Course", courseSchema);