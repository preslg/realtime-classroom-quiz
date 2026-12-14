// models/Discipline.js
import mongoose from "mongoose";

const disciplineSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, unique: true, trim: true },

    },
    { timestamps: true }
);

export const Discipline =
    mongoose.models.Discipline || mongoose.model("Discipline", disciplineSchema);