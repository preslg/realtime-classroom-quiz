import "dotenv/config";
import crypto from "crypto";
import mongoose from "mongoose";
import { connectDB } from "./db.js";
import { Course } from "./models/Course.js";
import { UserProfile, generateRecoveryCode } from "./models/userProfile.js";
import INITIAL_COURSES from "./initialCourses.js";
// import INITIAL_COURSES from "./initialCourses0.js";

const isReset = process.argv.includes("--reset");

/**
 * Adds default public visibility to initial course seed entries.
 *
 * @param {Array<object>} courses - Raw seed courses.
 * @param {boolean} [isPublic=true] - Default visibility flag.
 * @returns {Array<object>}
 */
export function withDefaultVisibility(courses = [], isPublic = true) {
    if (!Array.isArray(courses)) {
        return [];
    }

    return courses.map((course) => ({
        ...course,
        isPublic:
            typeof course?.isPublic === "boolean"
                ? course.isPublic
                : Boolean(isPublic)
    }));
}

function generateInviteCode() {
    return crypto.randomBytes(4).toString("hex").toUpperCase();
}

async function generateUniqueRecoveryCode() {
    for (let attempt = 0; attempt < 10; attempt++) {
        const code = generateRecoveryCode(8);
        const existing = await UserProfile.findOne({ recoveryCode: code }).lean();
        if (!existing) {
            return code;
        }
    }
    throw new Error("Could not generate a unique recovery code after 10 attempts");
}

async function getOrCreateSeedProfile(reset = false) {
    if (reset) {
        await UserProfile.deleteMany({ isSeedUser: true });
    }

    const existingSeed = await UserProfile.findOne({ isSeedUser: true });
    if (existingSeed) {
        return { profile: existingSeed, created: false };
    }

    const recoveryCode = await generateUniqueRecoveryCode();

    const profile = await UserProfile.create({
        recoveryCode,
        displayName: "Seed Instructor",
        isSeedUser: true
    });

    return { profile, created: true };
}

function ensureMember(members = [], memberUserId) {
    const targetId = String(memberUserId);
    const list = Array.isArray(members) ? [...members] : [];
    const alreadyMember = list.some((m) => String(m?.userId) === targetId);
    if (!alreadyMember) {
        list.push({ userId: targetId, joinedAt: new Date() });
    }
    return list;
}

function stripLegacyIds(course) {
    const { id: _legacyId, slug: _legacySlug, ...rest } = course;
    return rest;
}

function normalizeSeedTopics(topics = [], defaultCreatorId) {
    const creatorId = String(defaultCreatorId || "").trim();
    if (!Array.isArray(topics)) return [];

    return topics.map((rawTopic) => {
        const { id: _topicId, ...topicRest } = rawTopic || {};
        const topicCreatedBy = String(topicRest.createdBy || "").trim() || creatorId;

        const questions = Array.isArray(topicRest.questions)
            ? topicRest.questions.map((rawQ) => {
                const { id: _qId, ...qRest } = rawQ || {};
                const qCreatedBy = String(qRest.createdBy || "").trim() || topicCreatedBy;

                const options = Array.isArray(qRest.options)
                    ? qRest.options.map((rawOpt) => {
                        const { id: _optId, ...optRest } = rawOpt || {};
                        return optRest;
                    })
                    : [];

                return {
                    ...qRest,
                    createdBy: qCreatedBy,
                    options
                };
            })
            : [];

        return {
            ...topicRest,
            createdBy: topicCreatedBy,
            questions
        };
    });
}

async function seed() {
    await connectDB();

    const { profile: seedProfile, created: profileCreated } =
        await getOrCreateSeedProfile(isReset);
    const seedUserId = String(seedProfile._id);

    if (isReset) {
        const deleted = await Course.deleteMany({});
        console.log(
            `Cleared existing courses — deleted: ${deleted.deletedCount}`
        );
    }

    const INITIAL_COURSES_WITH_DEFAULT_VISIBILITY = withDefaultVisibility(
        INITIAL_COURSES,
        true
    );

    const ops = INITIAL_COURSES_WITH_DEFAULT_VISIBILITY.map((rawCourse) => {
        const cleaned = stripLegacyIds(rawCourse);
        const title = String(cleaned.title || "").trim();
        const subject = String(cleaned.subject || "").trim();
        const courseCreatorId = cleaned.createdBy ? String(cleaned.createdBy).trim() : seedUserId;

        const normalizedCourse = {
            ...cleaned,
            title,
            subject,
            createdBy: courseCreatorId,
            inviteCode: cleaned.inviteCode || generateInviteCode(),
            members: ensureMember(cleaned.members, seedUserId),
            topics: normalizeSeedTopics(cleaned.topics, courseCreatorId)
        };

        return {
            updateOne: {
                filter: { title },
                update: { $set: normalizedCourse },
                upsert: true
            }
        };
    });

    const result = await Course.bulkWrite(ops);
    console.log(
        `Seed complete — matched: ${result.matchedCount}, upserted: ${result.upsertedCount}, modified: ${result.modifiedCount}`
    );

    console.log("\n=== Seed Profile Credentials ===");
    console.log(
        `Status:        ${profileCreated ? "Created new seed profile" : "Reused existing seed profile"}`
    );
    console.log(`Display Name:  ${seedProfile.displayName}`);
    console.log(`User ID (_id): ${seedUserId}`);
    console.log(`Recovery Code: ${seedProfile.recoveryCode}`);
    console.log("================================\n");

    await mongoose.disconnect();
}

seed().catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
});