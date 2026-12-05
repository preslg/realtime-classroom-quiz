import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "./db.js";
import { Course } from "./models/Course.js";
import INITIAL_COURSES from "./initialCourses.js";
// import INITIAL_COURSES from "./initialCourses0.js";

const isReset = process.argv.includes("--reset");

export function withDefaultVisibility(courses = [], isPublic = true) {
    if (!Array.isArray(courses)) {
        return [];
    }

    return courses.map((course) => ({
        ...course,
        isPublic: typeof course?.isPublic === "boolean" ? course.isPublic : Boolean(isPublic)
    }));
}



async function seed() {
    await connectDB();

    if (isReset) {
        const deleted = await Course.deleteMany({});
        console.log(`Cleared existing courses — deleted: ${deleted.deletedCount}`);
    }

    const INITIAL_COURSES_WITH_DEFAULT_VISIBILITY = withDefaultVisibility(INITIAL_COURSES, true);

    const ops = INITIAL_COURSES_WITH_DEFAULT_VISIBILITY.map((course) => {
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