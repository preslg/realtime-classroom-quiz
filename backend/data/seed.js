import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "./db.js";
import { Course } from "./models/Course.js";
import INITIAL_COURSES from "./initialCourses.js";

const isReset = process.argv.includes("--reset");

async function seed() {
    await connectDB();

    if (isReset) {
        const deleted = await Course.deleteMany({});
        console.log(`Cleared existing courses — deleted: ${deleted.deletedCount}`);
    }

    const ops = INITIAL_COURSES.map((course) => {
        const slug = course.slug ?? course.id;
        const normalizedCourse = {
            ...course,
            slug
        };

        return {
            updateOne: {
                filter: { slug },
                update: { $set: normalizedCourse },
                upsert: true
            }
        };
    });

    const result = await Course.bulkWrite(ops);
    console.log(
        `Seed complete — matched: ${result.matchedCount}, upserted: ${result.upsertedCount}, modified: ${result.modifiedCount}`
    );

    await mongoose.disconnect();
}

seed().catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
});