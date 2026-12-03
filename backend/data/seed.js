import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "./db.js";
import { Course } from "./models/Course.js";

const INITIAL_COURSES = [
    {
        slug: "web-dev-101",
        title: "Web Development Fundamentals",
        subject: "Computer Science",
        topics: [
            {
                title: "HTML & Semantic Markup",
                questions: [
                    {
                        question: "Which HTML element represents the dominant content of a document?",
                        options: [
                            {
                                id: "a",
                                text: "<main>",
                                isCorrect: true,
                                explanation: "<main> wraps the primary unique content of the page."
                            },
                            {
                                id: "b",
                                text: "<section>",
                                isCorrect: false,
                                explanation: "<section> groups thematic content, not necessarily the primary body."
                            },
                            {
                                id: "c",
                                text: "<article>",
                                isCorrect: false,
                                explanation: "<article> is for self-contained compositions."
                            }
                        ]
                    }
                ]
            }
        ]
    }
];

async function seed() {
    await connectDB();

    const ops = INITIAL_COURSES.map((course) => ({
        updateOne: {
            filter: { slug: course.slug },
            update: { $set: course },
            upsert: true
        }
    }));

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