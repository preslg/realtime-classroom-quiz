import "dotenv/config";
import crypto from "crypto";
import mongoose from "mongoose";
import { connectDB } from "./db.js";
import { Course } from "./models/Course.js";
import {
    UserProfile,
    createGuestUserId,
    generateRecoveryCode
} from "./models/userProfile.js";
import INITIAL_COURSES from "./initialCourses.js";
// import INITIAL_COURSES from "./initialCourses0.js";

const isReset = process.argv.includes("--reset");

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

    const userId = createGuestUserId();
    const recoveryCode = await generateUniqueRecoveryCode();

    const profile = await UserProfile.create({
        userId,
        recoveryCode,
        displayName: "Seed Instructor",
        isSeedUser: true
    });

    return { profile, created: true };
}

function ensureMember(members = [], userId) {
    const list = Array.isArray(members) ? [...members] : [];
    const alreadyMember = list.some((m) => m?.userId === userId);
    if (!alreadyMember) {
        list.push({ userId, joinedAt: new Date() });
    }
    return list;
}

async function seed() {
    await connectDB();

    const { profile: seedProfile, created: profileCreated } =
        await getOrCreateSeedProfile(isReset);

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

    const ops = INITIAL_COURSES_WITH_DEFAULT_VISIBILITY.map((course) => {
        const slug = String(course.slug ?? course.id ?? "")
            .trim()
            .toLowerCase();

        const normalizedCourse = {
            ...course,
            slug,
            createdBy: course.createdBy || seedProfile.userId,
            inviteCode:
                course.inviteCode ||
                `${slug.replace(/[^A-Z0-9]/gi, "").slice(0, 4).toUpperCase() || "CRS"}-${generateInviteCode().slice(0, 4)}`,
            members: ensureMember(course.members, seedProfile.userId)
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

    console.log("\n=== Seed Profile Credentials ===");
    console.log(
        `Status:        ${profileCreated ? "Created new seed profile" : "Reused existing seed profile"}`
    );
    console.log(`Display Name:  ${seedProfile.displayName}`);
    console.log(`User ID:       ${seedProfile.userId}`);
    console.log(`Recovery Code: ${seedProfile.recoveryCode}`);
    console.log("================================\n");

    await mongoose.disconnect();
}

seed().catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
});