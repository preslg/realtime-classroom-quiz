import "dotenv/config";
import crypto from "crypto";
import mongoose from "mongoose";
import { connectDB } from "./db.js";
import { Course } from "./models/Course.js";
import { Discipline } from "./models/Discipline.js";
import { Department } from "./models/Department.js";
import { UserProfile, generateRecoveryCode } from "./models/userProfile.js";
import INITIAL_COURSES from "./initialCourses.js";
// import INITIAL_COURSES from "./initialCourses0.js";

const isReset = process.argv.includes("--reset");

const DEFAULT_DISCIPLINE_NAME = "психология";
const DEFAULT_DEPARTMENT_NAME = "когнитивна наука и психология";

const SEED_DEPARTMENTS = [
    { name: "Computer Science" },
    { name: "Mathematics & Informatics" },
    { name: "Physics" },
    { name: "Economics & Business" },
    { name: "Electronics & Electrical Engineering" },
    { name: DEFAULT_DEPARTMENT_NAME }
];

const SEED_DISCIPLINES = [
    { name: "Data Structures & Algorithms", departmentName: "Computer Science" },
    { name: "Web Development", departmentName: "Computer Science" },
    { name: "Database Systems", departmentName: "Computer Science" },
    { name: "Operating Systems", departmentName: "Computer Science" },
    { name: "Linear Algebra", departmentName: "Mathematics & Informatics" },
    { name: "Calculus & Analysis", departmentName: "Mathematics & Informatics" },
    { name: "Probability & Statistics", departmentName: "Mathematics & Informatics" },
    { name: "Classical Mechanics", departmentName: "Physics" },
    { name: "Electromagnetism", departmentName: "Physics" },
    { name: "Microeconomics", departmentName: "Economics & Business" },
    { name: "Macroeconomics", departmentName: "Economics & Business" },
    { name: "Digital Logic & Circuits", departmentName: "Electronics & Electrical Engineering" },
    { name: DEFAULT_DISCIPLINE_NAME, departmentName: DEFAULT_DEPARTMENT_NAME }
];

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
        displayName: "Student 1",
        isSeedUser: true
    });

    return { profile, created: true };
}

async function seedDepartmentsAndDisciplines(reset = false) {
    if (reset) {
        await Promise.all([
            Department.deleteMany({}),
            Discipline.deleteMany({})
        ]);
    }

    const departmentByName = new Map();

    for (const dept of SEED_DEPARTMENTS) {
        const name = String(dept.name || "").trim();

        const doc = await Department.findOneAndUpdate(
            { name },
            { $set: { name } },
            { upsert: true, returnDocument: "after", runValidators: true }
        );

        departmentByName.set(name, doc);
    }

    const disciplineByName = new Map();

    for (const disc of SEED_DISCIPLINES) {
        const name = String(disc.name || "").trim();
        const deptName = String(disc.departmentName || "").trim();
        const deptDoc = deptName ? departmentByName.get(deptName) : null;

        const doc = await Discipline.findOneAndUpdate(
            { name },
            {
                $set: {
                    name,
                    departmentId: deptDoc ? deptDoc._id : null
                }
            },
            { upsert: true, returnDocument: "after", runValidators: true }
        );

        disciplineByName.set(name, doc);
    }

    return {
        departments: Array.from(departmentByName.values()),
        disciplines: Array.from(disciplineByName.values()),
        departmentByName,
        disciplineByName
    };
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
    const {
        id: _legacyId,
        slug: _legacySlug,
        subject: _legacySubject,
        ...rest
    } = course;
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

function resolveCourseTaxonomyRefs(
    course,
    { departmentByName, disciplineByName }
) {
    const rawDiscipline = String(course.discipline || "").trim();
    const rawDepartment = String(course.department || "").trim();

    let disciplineId = course.disciplineId || null;
    if (!disciplineId && rawDiscipline) {
        const matchedDisc = disciplineByName.get(rawDiscipline);
        if (matchedDisc) {
            disciplineId = matchedDisc._id;
        }
    }

    let departmentId = course.departmentId || null;
    if (!departmentId && rawDepartment) {
        const matchedDept = departmentByName.get(rawDepartment);
        if (matchedDept) {
            departmentId = matchedDept._id;
        }
    }

    if (!departmentId && disciplineId) {
        const matchedDisc = Array.from(disciplineByName.values()).find(
            (d) => String(d._id) === String(disciplineId)
        );
        if (matchedDisc?.departmentId) {
            departmentId = matchedDisc.departmentId;
        }
    }

    return {
        disciplineId: disciplineId || null,
        departmentId: departmentId || null
    };
}

async function seed() {
    await connectDB();

    const { profile: seedProfile, created: profileCreated } =
        await getOrCreateSeedProfile(isReset);
    const seedUserId = String(seedProfile._id);

    const taxonomyMaps = await seedDepartmentsAndDisciplines(isReset);
    console.log(
        `Seeded taxonomies — departments: ${taxonomyMaps.departments.length}, disciplines: ${taxonomyMaps.disciplines.length}`
    );

    if (isReset) {
        const deleted = await Course.deleteMany({});
        console.log(
            `Cleared existing courses — deleted: ${deleted.deletedCount}`
        );
    }

    const coursesWithTaxonomy = withDefaultVisibility(
        (Array.isArray(INITIAL_COURSES) ? INITIAL_COURSES : []).map((course) => ({
            ...course,
            discipline: DEFAULT_DISCIPLINE_NAME,
            department: DEFAULT_DEPARTMENT_NAME
        })),
        true
    );

    const ops = coursesWithTaxonomy.map((rawCourse) => {
        const cleaned = stripLegacyIds(rawCourse);
        const title = String(cleaned.title || "").trim();
        const courseCreatorId = cleaned.createdBy ? String(cleaned.createdBy).trim() : seedUserId;
        const { disciplineId, departmentId } = resolveCourseTaxonomyRefs(
            cleaned,
            taxonomyMaps
        );

        const {
            discipline: _rawDiscName,
            department: _rawDeptName,
            ...courseFields
        } = cleaned;

        const normalizedCourse = {
            ...courseFields,
            title,
            disciplineId,
            departmentId,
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