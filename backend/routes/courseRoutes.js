import crypto from "crypto";
import mongoose from "mongoose";
import { Router } from "express";
import { Course } from "../data/models/Course.js";
import { Discipline } from "../data/models/Discipline.js";
import {
    getCourseSelectorCatalog,
    getMyCollaborativeCourses,
    generateQuizFromSelections,
    serializeCourse
} from "../services/quizCatalog.js";

import {
    evaluateProposalMajority,
    isCourseMember,
    normalizeQuestionsList,
    settleExpiredCourseProposals,
    verifyUserExists
} from "../services/courseGovernance.js";
import {
    clearCourseComments,
    clearQuestionComments,
    clearTopicComments,
    recordParticipationAndSeen
} from "../services/discussions.js";
import { createProposalRouter } from "./proposalRoutes.js";

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

/**
 * Generates an 8-character uppercase hex invite code for collaborative courses.
 *
 * @returns {string}
 */
function generateInviteCode() {
    return crypto.randomBytes(4).toString("hex").toUpperCase();
}

/**
 * Escapes special regular expression characters in dynamic search strings.
 *
 * @param {string} value - Raw text input.
 * @returns {string}
 */
function escapeRegex(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Checks whether a value is a valid 24-hex MongoDB ObjectId string.
 *
 * @param {unknown} id - Candidate identifier.
 * @returns {boolean}
 */
function isValidObjectId(id) {
    if (typeof id !== "string") return false;
    const trimmed = id.trim();
    return OBJECT_ID_REGEX.test(trimmed) && mongoose.Types.ObjectId.isValid(trimmed);
}

/**
 * Normalizes an identifier string for consistent comparison.
 *
 * @param {unknown} value - Candidate ID or ObjectId.
 * @returns {string}
 */
function normalizeId(value) {
    if (value == null) return "";
    return String(value).trim();
}

/**
 * Parses an optional discipline ObjectId from query/body payloads.
 * Empty string, null, or undefined resolves to null (unset/cleared).
 *
 * @param {unknown} value - Candidate discipline ID.
 * @returns {{ value: string | null, invalid: boolean }}
 */
function parseOptionalDisciplineId(value) {
    if (value === undefined || value === null || value === "") {
        return { value: null, invalid: false };
    }
    const str = String(value).trim();
    if (!str) {
        return { value: null, invalid: false };
    }
    if (!isValidObjectId(str)) {
        return { value: null, invalid: true };
    }
    return { value: str, invalid: false };
}

/**
 * Resolves an optional discipline from an existing `disciplineId` or creates
 * a new `Discipline` document from `disciplineName` (case-insensitive match first).
 * Returns `null` when omitted or blank so discipline remains optional.
 *
 * @param {{ disciplineId?: unknown, disciplineName?: unknown }} input
 * @returns {Promise<{ disciplineId: string | null, error?: string }>}
 */
async function resolveOrCreateDiscipline({ disciplineId, disciplineName } = {}) {
    const cleanId = typeof disciplineId === "string" ? disciplineId.trim() : "";
    if (cleanId) {
        if (!isValidObjectId(cleanId)) {
            return { disciplineId: null, error: "Invalid disciplineId" };
        }
        const existing = await Discipline.findById(cleanId).select("_id").lean();
        if (!existing) {
            return { disciplineId: null, error: "Discipline not found" };
        }
        return { disciplineId: String(existing._id) };
    }

    const cleanName = typeof disciplineName === "string" ? disciplineName.trim() : "";
    if (!cleanName) {
        return { disciplineId: null };
    }

    let doc = await Discipline.findOne({
        name: { $regex: new RegExp(`^${escapeRegex(cleanName)}$`, "i") }
    }).select("_id");

    if (!doc) {
        doc = await Discipline.create({ name: cleanName });
    }

    return { disciplineId: String(doc._id) };
}

/**
 * Populates optional `disciplineId` reference on a Course query or doc.
 *
 * @param {import("mongoose").Query | import("mongoose").Document} target
 */
function populateCourseDiscipline(target) {
    if (!target) return target;
    if (typeof target.populate === "function" && target.constructor?.name === "Query") {
        return target.populate("disciplineId", "name");
    }
    return target.populate([{ path: "disciplineId", select: "name" }]);
}

/**
 * Seeds `DiscussionReadState` participation for the creator of newly created questions.
 *
 * @param {string | mongoose.Types.ObjectId} courseId - Course `_id`.
 * @param {string} userId - Question creator's user `_id`.
 * @param {Array<object>} questions - Newly created question subdocuments.
 * @param {Date} [seenAt=new Date()] - Initial `lastSeenAt` timestamp.
 */
async function seedQuestionCreatorParticipation(courseId, userId, questions, seenAt = new Date()) {
    const list = Array.isArray(questions) ? questions : [];
    if (!list.length || !userId) return;

    await Promise.all(
        list
            .filter((q) => q?._id)
            .map((q) =>
                recordParticipationAndSeen({
                    userId,
                    courseId,
                    questionId: q._id,
                    seenAt
                })
            )
    );
}

/**
 * Creates the Express router for course catalog, solo quiz generation,
 * room lookup, and collaborative course/topic/question management using `_id`.
 *
 * @param {object} [options]
 * @param {Function} [options.getRoom] - Returns active live room state by `roomId`.
 * @param {Function} [options.getActiveRoomCount] - Returns number of active rooms.
 * @param {Function} [options.getStudentCount] - Returns student count for a room.
 * @param {Function} [options.emitCourseUpdated] - Emits real-time course updates `(course, meta)`.
 * @param {object} [options.io] - Socket.IO server instance for discussion room events.
 * @returns {import("express").Router}
 */
export function createCourseRouter({
    getRoom,
    getActiveRoomCount,
    getStudentCount,
    emitCourseUpdated,
    io
} = {}) {
    const router = Router();

    function broadcastCourseUpdate(courseDoc, actorUserId, reason) {
        if (typeof emitCourseUpdated !== "function" || !courseDoc) return;
        emitCourseUpdated(serializeCourse(courseDoc), {
            actorUserId: normalizeId(actorUserId),
            reason
        });
    }

    router.get("/health", (_req, res) => {
        res.json({
            status: "ok",
            activeRooms: typeof getActiveRoomCount === "function" ? getActiveRoomCount() : 0
        });
    });

    /**
     * GET /api/disciplines
     * @query {string} [q] - Optional search text to filter existing disciplines as user types.
     */
    router.get("/api/disciplines", async (req, res) => {
        try {
            const q = typeof req.query?.q === "string" ? req.query.q.trim() : "";
            const filter = q
                ? { name: { $regex: new RegExp(escapeRegex(q), "i") } }
                : {};
            const disciplines = await Discipline.find(filter).sort({ name: 1 }).lean();
            return res.json({ disciplines });
        } catch (err) {
            console.error("Failed to fetch disciplines:", err);
            return res.status(500).json({ error: "Failed to load disciplines" });
        }
    });

    /**
     * POST /api/disciplines
     * Creates a new Discipline if no case-insensitive match exists, or returns the existing one.
     * @body {string} name - Discipline name.
     */
    router.post("/api/disciplines", async (req, res) => {
        try {
            const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
            if (!name) {
                return res.status(400).json({ error: "Discipline name is required" });
            }

            const existing = await Discipline.findOne({
                name: { $regex: new RegExp(`^${escapeRegex(name)}$`, "i") }
            }).lean();

            if (existing) {
                return res.status(200).json({ discipline: existing, created: false });
            }

            const created = await Discipline.create({ name });
            return res.status(201).json({ discipline: created, created: true });
        } catch (err) {
            if (err?.code === 11000) {
                const duplicate = await Discipline.findOne({
                    name: { $regex: new RegExp(`^${escapeRegex(String(req.body?.name || "").trim())}$`, "i") }
                }).lean();
                if (duplicate) {
                    return res.status(200).json({ discipline: duplicate, created: false });
                }
            }
            if (err?.name === "ValidationError") {
                return res.status(400).json({ error: err.message });
            }
            console.error("Failed to create discipline:", err);
            return res.status(500).json({ error: "Failed to create discipline" });
        }
    });

    /**
     * GET /api/courses/selector
     * @query {string} [userId] - Optional user `_id` to mark membership or filter `scope="mine"`.
     * @query {string} [scope="all"] - `"all"` or `"mine"`.
     * @query {string} [disciplineId] - Optional Discipline `_id` filter.
     */
    router.get("/api/courses/selector", async (req, res) => {
        try {
            const userId = normalizeId(req.query?.userId);
            const scope = req.query?.scope === "mine" ? "mine" : "all";
            const parsedDisc = parseOptionalDisciplineId(req.query?.disciplineId);

            if (parsedDisc.invalid) {
                return res.status(400).json({ error: "Invalid disciplineId" });
            }

            const catalog = await getCourseSelectorCatalog({
                userId,
                scope,
                disciplineId: parsedDisc.value
            });

            return res.json(catalog);
        } catch (err) {
            console.error("Error fetching selector courses:", err);
            return res.status(500).json({ error: "Failed to load course selector options" });
        }
    });

    /**
     * GET /api/my-courses
     * @query {string} userId - Member user `_id` whose collaborative courses are returned.
     */
    router.get("/api/my-courses", async (req, res) => {
        try {
            const userId = normalizeId(req.query?.userId);
            if (!userId) {
                return res.json({ courses: [] });
            }

            const courses = await getMyCollaborativeCourses(userId);
            return res.json({ courses });
        } catch (err) {
            console.error("Error fetching user collaborative courses:", err);
            return res.status(500).json({ error: "Failed to load your courses" });
        }
    });

    /**
     * POST /api/solo-quiz
     * @body {Array<{courseId: string, topicIds?: string[], topicIndex?: number, questionCount?: number}>} selections
     * @body {boolean} [randomize=true] - Whether to shuffle selected questions.
     */
    router.post("/api/solo-quiz", async (req, res) => {
        try {
            const { selections, randomize = true } = req.body || {};

            if (!Array.isArray(selections) || selections.length === 0) {
                return res.status(400).json({
                    error: "Course selections are required to generate a practice quiz"
                });
            }

            const generatedQuiz = await generateQuizFromSelections(selections, {
                randomize: Boolean(randomize)
            });

            if (!generatedQuiz.questions || generatedQuiz.questions.length === 0) {
                return res.status(404).json({
                    error: "No questions generated for the selected courses"
                });
            }

            return res.json({
                title: generatedQuiz.title,
                disciplineId: generatedQuiz.disciplineId ?? null,
                totalQuestions: generatedQuiz.questions.length,
                questions: generatedQuiz.questions
            });
        } catch (err) {
            console.error("Error generating solo quiz:", err);
            return res.status(500).json({ error: "Failed to generate practice quiz" });
        }
    });

    /**
     * GET /api/rooms/:roomId
     * @param {string} roomId - Live quiz room identifier.
     */
    router.get("/api/rooms/:roomId", (req, res) => {
        const room = typeof getRoom === "function" ? getRoom(req.params.roomId) : null;
        if (!room) {
            return res.status(404).json({ error: "Room not found" });
        }

        const studentCount =
            typeof getStudentCount === "function"
                ? getStudentCount(room)
                : Object.keys(room.students || {}).length;

        return res.json({
            roomId: room.roomId,
            title: room.title,
            disciplineId: room.disciplineId ?? null,
            totalQuestions: room.totalQuestions,
            currentQuestionIndex: room.currentQuestionIndex,
            isRevealed: room.isRevealed,
            studentCount
        });
    });

    /**
     * GET /api/public-courses
     * @query {string} [q] - Search text matched against title or topic titles.
     * @query {string} [disciplineId] - Optional Discipline `_id` filter.
     * @query {string} [userId] - Optional user `_id` to check membership and pending join proposals.
     */
    router.get("/api/public-courses", async (req, res) => {
        try {
            const queryText = typeof req.query?.q === "string" ? req.query.q.trim() : "";
            const parsedDisc = parseOptionalDisciplineId(req.query?.disciplineId);
            const userId = normalizeId(req.query?.userId);

            if (parsedDisc.invalid) {
                return res.status(400).json({ error: "Invalid disciplineId" });
            }

            const filter = {};

            if (parsedDisc.value) {
                filter.disciplineId = new mongoose.Types.ObjectId(parsedDisc.value);
            }

            if (queryText) {
                const regex = new RegExp(escapeRegex(queryText), "i");
                filter.$or = [
                    { title: regex },
                    { "topics.title": regex }
                ];
            }

            const courses = await populateCourseDiscipline(
                Course.find(filter).sort({ updatedAt: -1 })
            );

            const publicCourses = courses.map((courseDoc) => {
                const serialized = serializeCourse(courseDoc);
                const isMember = Boolean(
                    userId && serialized.members.some((m) => normalizeId(m.userId) === userId)
                );
                const openJoinProposal = userId
                    ? serialized.proposals.find(
                        (p) =>
                            p.type === "join_course" &&
                            normalizeId(p.targetUserId) === userId &&
                            p.status === "open"
                    )
                    : null;

                const {
                    inviteCode: _omittedInviteCode,
                    proposals: _omittedProposals,
                    ...safeCourse
                } = serialized;

                return {
                    ...safeCourse,
                    isMember,
                    memberCount: serialized.members.length,
                    hasPendingJoinRequest: Boolean(openJoinProposal),
                    pendingJoinProposalId: openJoinProposal?._id || null
                };
            });

            return res.json({ courses: publicCourses });
        } catch (err) {
            console.error("Failed to fetch public courses:", err);
            return res.status(500).json({ error: "Failed to fetch public courses" });
        }
    });

    /**
     * POST /api/courses/join
     * @body {string} userId - Joining user's profile `_id`.
     * @body {string} inviteCode - Course invite code.
     */
    router.post("/api/courses/join", async (req, res) => {
        try {
            const userId = normalizeId(req.body?.userId);
            const inviteCode = typeof req.body?.inviteCode === "string"
                ? req.body.inviteCode.trim().toUpperCase()
                : "";

            if (!userId || !inviteCode) {
                return res.status(400).json({
                    error: "userId and inviteCode are required"
                });
            }

            if (!isValidObjectId(userId) || !(await verifyUserExists(userId))) {
                return res.status(404).json({ error: "User profile not found" });
            }

            const course = await populateCourseDiscipline(
                Course.findOne({ inviteCode })
            );
            if (!course) {
                return res.status(404).json({ error: "Invalid or expired invite code" });
            }

            const alreadyMember = isCourseMember(course, userId);

            if (!alreadyMember) {
                course.members.push({ userId, joinedAt: new Date() });

                for (const prop of course.proposals || []) {
                    if (
                        prop.type === "join_course" &&
                        normalizeId(prop.targetUserId) === userId &&
                        prop.status === "open"
                    ) {
                        prop.status = "approved";
                        prop.resolvedAt = new Date();
                    }
                }

                await course.save();
                await populateCourseDiscipline(course);
                broadcastCourseUpdate(course, userId, "member_joined");
            }

            return res.json({
                joined: true,
                alreadyMember,
                course: serializeCourse(course)
            });
        } catch (err) {
            console.error("Failed to join collaborative course:", err);
            return res.status(500).json({ error: "Failed to join collaborative course" });
        }
    });

    router.use(createProposalRouter({ emitCourseUpdated, io }));

    /**
     * POST /api/courses
     * @body {string} userId - Creator's user `_id`.
     * @body {string} title - Course title.
     * @body {string|null} [disciplineId] - Optional existing Discipline `_id`.
     * @body {string} [disciplineName] - Optional Discipline name (creates one if not found).
     */
    router.post("/api/courses", async (req, res) => {
        try {
            const userId = normalizeId(req.body?.userId);
            const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";

            if (!userId || !title) {
                return res.status(400).json({
                    error: "userId and title are required"
                });
            }

            if (!isValidObjectId(userId) || !(await verifyUserExists(userId))) {
                return res.status(404).json({ error: "User profile not found" });
            }

            const resolvedDisc = await resolveOrCreateDiscipline({
                disciplineId: req.body?.disciplineId,
                disciplineName: req.body?.disciplineName
            });
            if (resolvedDisc.error) {
                return res.status(400).json({ error: resolvedDisc.error });
            }

            const created = await Course.create({
                title,
                disciplineId: resolvedDisc.disciplineId,
                createdBy: userId,
                inviteCode: generateInviteCode(),
                members: [{ userId, joinedAt: new Date() }],
                proposals: [],
                topics: []
            });

            await populateCourseDiscipline(created);

            return res.status(201).json(serializeCourse(created));
        } catch (err) {
            if (err?.name === "ValidationError") {
                return res.status(400).json({ error: err.message });
            }
            console.error("Failed to create course:", err);
            return res.status(500).json({ error: "Failed to create course" });
        }
    });

    /**
     * GET /api/courses/:id
     * @param {string} id - Course `_id`.
     * @query {string} [userId] - Optional user `_id` to determine member visibility.
     */
    router.get("/api/courses/:id", async (req, res) => {
        try {
            const id = normalizeId(req.params?.id);
            const userId = normalizeId(req.query?.userId);

            if (!isValidObjectId(id)) {
                return res.status(400).json({ error: "Invalid course id" });
            }

            const course = await populateCourseDiscipline(Course.findById(id));
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            const member = isCourseMember(course, userId);
            const serialized = serializeCourse(course);

            if (!member) {
                delete serialized.inviteCode;
                serialized.proposals = serialized.proposals.filter(
                    (p) => p.type === "join_course" && normalizeId(p.targetUserId) === userId
                );
            }

            return res.json({
                course: serialized,
                permissions: {
                    isMember: member,
                    canContribute: member
                }
            });
        } catch (err) {
            if (err?.name === "CastError") {
                return res.status(400).json({ error: "Invalid course id" });
            }
            console.error("Failed to fetch course:", err);
            return res.status(500).json({ error: "Failed to load course" });
        }
    });

    /**
     * PATCH /api/courses/:id
     * @param {string} id - Course `_id`.
     * @body {string} userId - Member user `_id` making the update.
     * @body {string} [title] - New title (allowed directly only when course has 1 member).
     * @body {string|null} [disciplineId] - Optional Discipline `_id` (allowed directly only when course has 1 member).
     * @body {string} [disciplineName] - Optional Discipline name (creates one if not found).
     */
    router.patch("/api/courses/:id", async (req, res) => {
        try {
            const id = normalizeId(req.params?.id);
            const userId = normalizeId(req.body?.userId);

            if (!isValidObjectId(id)) {
                return res.status(400).json({ error: "Invalid course id" });
            }

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }

            const course = await Course.findById(id);
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            const expiredCleared = new Set();
            if (settleExpiredCourseProposals(course, expiredCleared)) {
                await course.save();
                await populateCourseDiscipline(course);
                for (const qId of expiredCleared) {
                    await clearQuestionComments({
                        courseId: course._id.toString(),
                        questionId: qId
                    });
                }
                broadcastCourseUpdate(course, "", "proposals_settled");
            }

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({ error: "Only course members can update this course" });
            }

            const isSoloMember = course.members.length <= 1;

            if (typeof req.body?.title === "string") {
                if (!isSoloMember) {
                    return res.status(403).json({
                        error: "Renaming a multi-member course requires a majority vote proposal"
                    });
                }
                const nextTitle = req.body.title.trim();
                if (!nextTitle) {
                    return res.status(400).json({ error: "title cannot be empty" });
                }
                course.title = nextTitle;
            }

            const hasDisciplineChange =
                req.body?.disciplineId !== undefined || req.body?.disciplineName !== undefined;

            if (hasDisciplineChange) {
                if (!isSoloMember) {
                    return res.status(403).json({
                        error: "Changing the discipline of a multi-member course requires a majority vote proposal"
                    });
                }

                const resolvedDisc = await resolveOrCreateDiscipline({
                    disciplineId: req.body?.disciplineId,
                    disciplineName: req.body?.disciplineName
                });
                if (resolvedDisc.error) {
                    return res.status(400).json({ error: resolvedDisc.error });
                }
                course.disciplineId = resolvedDisc.disciplineId;
            }

            await course.save();
            await populateCourseDiscipline(course);
            broadcastCourseUpdate(course, userId, "course_updated");
            return res.json(serializeCourse(course));
        } catch (err) {
            if (err?.name === "CastError" || err?.name === "ValidationError") {
                return res.status(400).json({ error: err.message });
            }
            console.error("Failed to update course:", err);
            return res.status(500).json({ error: "Failed to update course" });
        }
    });

    /**
     * DELETE /api/courses/:id
     * @param {string} id - Course `_id`.
     * @body {string} [userId] - Leaving member's user `_id` (can also be passed as query `userId`).
     * @query {string} [userId] - Leaving member's user `_id` (fallback when body is omitted).
     */
    router.delete("/api/courses/:id", async (req, res) => {
        try {
            const id = normalizeId(req.params?.id);
            const userId = normalizeId(req.body?.userId) || normalizeId(req.query?.userId);

            if (!isValidObjectId(id)) {
                return res.status(400).json({ error: "Invalid course id" });
            }

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }

            const course = await Course.findById(id);
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({ error: "You are not a member of this course" });
            }

            course.members = course.members.filter((m) => normalizeId(m.userId) !== userId);

            if (course.members.length === 0) {
                await course.deleteOne();
                await clearCourseComments({ courseId: id, io });
                return res.json({ deleted: true, left: true, id });
            }

            for (const prop of course.proposals || []) {
                if (prop.status === "open") {
                    evaluateProposalMajority(course, prop);
                }
            }

            await course.save();
            await populateCourseDiscipline(course);
            broadcastCourseUpdate(course, userId, "member_left");
            return res.json({
                deleted: false,
                left: true,
                id,
                course: serializeCourse(course)
            });
        } catch (err) {
            if (err?.name === "CastError") {
                return res.status(400).json({ error: "Invalid course id" });
            }
            console.error("Failed to leave/delete course:", err);
            return res.status(500).json({ error: "Failed to leave course" });
        }
    });

    /**
     * POST /api/courses/:id/topics
     * @param {string} id - Course `_id`.
     * @body {string} userId - Member user `_id` adding the topic.
     * @body {string} title - Topic title.
     */
    router.post("/api/courses/:id/topics", async (req, res) => {
        try {
            const id = normalizeId(req.params?.id);
            const userId = normalizeId(req.body?.userId);
            const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";

            if (!isValidObjectId(id)) {
                return res.status(400).json({ error: "Invalid course id" });
            }

            if (!userId || !title) {
                return res.status(400).json({ error: "userId and title are required" });
            }

            if (!isValidObjectId(userId) || !(await verifyUserExists(userId))) {
                return res.status(404).json({ error: "User profile not found" });
            }

            const course = await Course.findById(id);
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({ error: "Only course members can add topics" });
            }

            course.topics.push({
                title,
                createdBy: userId,
                questions: []
            });

            await course.save();
            await populateCourseDiscipline(course);
            broadcastCourseUpdate(course, userId, "topic_created");

            const createdTopic = course.topics[course.topics.length - 1];

            return res.status(201).json({
                topic: createdTopic,
                course: serializeCourse(course)
            });
        } catch (err) {
            if (err?.name === "CastError" || err?.name === "ValidationError") {
                return res.status(400).json({ error: err.message });
            }
            console.error("Failed to create topic:", err);
            return res.status(500).json({ error: "Failed to create topic" });
        }
    });

    /**
     * POST /api/courses/:id/topics/:topicId/questions
     * @param {string} id - Course `_id`.
     * @param {string} topicId - Topic `_id`.
     * @body {string} userId - Member user `_id` adding the question(s).
     * @body {Array|object} [questions] - Array of questions or single `question` object.
     * @body {object} [question] - Single question object if `questions` array is not used.
     */
    router.post("/api/courses/:id/topics/:topicId/questions", async (req, res) => {
        try {
            const id = normalizeId(req.params?.id);
            const topicId = normalizeId(req.params?.topicId);
            const userId = normalizeId(req.body?.userId);

            if (!isValidObjectId(id) || !isValidObjectId(topicId)) {
                return res.status(400).json({ error: "Invalid course or topic id" });
            }

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }

            if (!isValidObjectId(userId) || !(await verifyUserExists(userId))) {
                return res.status(404).json({ error: "User profile not found" });
            }

            const course = await Course.findById(id);
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({ error: "Only course members can add questions" });
            }

            const topic = course.topics.id(topicId);
            if (!topic) {
                return res.status(404).json({ error: "Topic not found" });
            }

            const incoming = Array.isArray(req.body?.questions)
                ? req.body.questions
                : req.body?.question
                    ? [req.body.question]
                    : [];

            const qResult = normalizeQuestionsList(incoming);
            if (qResult.error) {
                return res.status(400).json({ error: qResult.error });
            }
            if (qResult.value.length === 0) {
                return res.status(400).json({ error: "At least one question is required" });
            }

            const stampedQuestions = qResult.value.map((q) => ({ ...q, createdBy: userId }));
            topic.questions.push(...stampedQuestions);
            await course.save();
            await populateCourseDiscipline(course);
            broadcastCourseUpdate(course, userId, "questions_added");

            const addedQuestions = topic.questions.slice(-stampedQuestions.length);
            await seedQuestionCreatorParticipation(course._id, userId, addedQuestions);

            return res.status(201).json({
                addedQuestions,
                topic,
                course: serializeCourse(course)
            });
        } catch (err) {
            if (err?.name === "CastError" || err?.name === "ValidationError") {
                return res.status(400).json({ error: err.message });
            }
            console.error("Failed to add questions to topic:", err);
            return res.status(500).json({ error: "Failed to add questions" });
        }
    });

    /**
     * PATCH /api/courses/:id/topics/:topicId
     * Renames a topic (must be topic creator). Does not affect comments.
     * @param {string} id - Course `_id`.
     * @param {string} topicId - Topic `_id`.
     * @body {string} userId - Member user `_id` renaming the topic.
     * @body {string} title - Updated topic title.
     */
    router.patch("/api/courses/:id/topics/:topicId", async (req, res) => {
        try {
            const id = normalizeId(req.params?.id);
            const topicId = normalizeId(req.params?.topicId);
            const userId = normalizeId(req.body?.userId);

            if (!isValidObjectId(id) || !isValidObjectId(topicId)) {
                return res.status(400).json({ error: "Invalid course or topic id" });
            }

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }

            if (typeof req.body?.title !== "string" || !req.body.title.trim()) {
                return res.status(400).json({ error: "Topic title is required" });
            }

            const course = await Course.findById(id);
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({ error: "Only course members can update topics" });
            }

            const topic = course.topics.id(topicId);
            if (!topic) {
                return res.status(404).json({ error: "Topic not found" });
            }

            const topicCreatorId = normalizeId(topic.createdBy);
            if (topicCreatorId && topicCreatorId !== userId) {
                return res.status(403).json({
                    error: "Only the topic creator can rename this topic directly"
                });
            }

            topic.title = req.body.title.trim();

            await course.save();
            await populateCourseDiscipline(course);
            broadcastCourseUpdate(course, userId, "topic_updated");
            return res.json({
                topic,
                course: serializeCourse(course)
            });
        } catch (err) {
            if (err?.name === "CastError" || err?.name === "ValidationError") {
                return res.status(400).json({ error: err.message });
            }
            console.error("Failed to update topic:", err);
            return res.status(500).json({ error: "Failed to update topic" });
        }
    });

    /**
     * PATCH /api/courses/:id/topics/:topicId/questions/:questionId
     * Updates a single question owned by `userId`.
     */
    router.patch("/api/courses/:id/topics/:topicId/questions/:questionId", async (req, res) => {
        try {
            const id = normalizeId(req.params?.id);
            const topicId = normalizeId(req.params?.topicId);
            const questionId = normalizeId(req.params?.questionId);
            const userId = normalizeId(req.body?.userId);

            if (!isValidObjectId(id) || !isValidObjectId(topicId) || !isValidObjectId(questionId)) {
                return res.status(400).json({ error: "Invalid course, topic, or question id" });
            }

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }

            const qResult = normalizeQuestionsList([req.body?.question]);
            if (qResult.error || qResult.value.length === 0) {
                return res.status(400).json({ error: qResult.error || "Invalid question payload" });
            }

            const course = await Course.findById(id);
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({ error: "Only course members can update questions" });
            }

            const topic = course.topics.id(topicId);
            if (!topic) {
                return res.status(404).json({ error: "Topic not found" });
            }

            const question = topic.questions.id(questionId);
            if (!question) {
                return res.status(404).json({ error: "Question not found" });
            }

            const questionCreatorId = normalizeId(question.createdBy);
            if (questionCreatorId && questionCreatorId !== userId) {
                return res.status(403).json({
                    error: "Editing another member's question requires a majority vote proposal"
                });
            }

            const normalized = qResult.value[0];
            question.question = normalized.question;
            question.options = normalized.options;
            question.updatedBy = userId;
            question.editedAt = new Date();

            await course.save();

            await populateCourseDiscipline(course);
            broadcastCourseUpdate(course, userId, "question_updated");

            return res.json({
                question,
                topic,
                course: serializeCourse(course)
            });
        } catch (err) {
            if (err?.name === "CastError" || err?.name === "ValidationError") {
                return res.status(400).json({ error: err.message });
            }
            console.error("Failed to update question:", err);
            return res.status(500).json({ error: "Failed to update question" });
        }
    });

    /**
     * DELETE /api/courses/:id/topics/:topicId/questions/:questionId
     * Deletes a single question owned by `userId` and clears its comments.
     */
    router.delete("/api/courses/:id/topics/:topicId/questions/:questionId", async (req, res) => {
        try {
            const id = normalizeId(req.params?.id);
            const topicId = normalizeId(req.params?.topicId);
            const questionId = normalizeId(req.params?.questionId);
            const userId = normalizeId(req.body?.userId) || normalizeId(req.query?.userId);

            if (!isValidObjectId(id) || !isValidObjectId(topicId) || !isValidObjectId(questionId)) {
                return res.status(400).json({ error: "Invalid course, topic, or question id" });
            }

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }

            const course = await Course.findById(id);
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({ error: "Only course members can delete questions" });
            }

            const topic = course.topics.id(topicId);
            if (!topic) {
                return res.status(404).json({ error: "Topic not found" });
            }

            const question = topic.questions.id(questionId);
            if (!question) {
                return res.status(404).json({ error: "Question not found" });
            }

            const questionCreatorId = normalizeId(question.createdBy);
            if (questionCreatorId && questionCreatorId !== userId) {
                return res.status(403).json({
                    error: "Deleting another member's question requires a majority vote proposal"
                });
            }

            question.deleteOne();
            await course.save();
            await clearQuestionComments({
                courseId: id,
                questionId,
                io
            });
            await populateCourseDiscipline(course);
            broadcastCourseUpdate(course, userId, "question_deleted");

            return res.json({
                deleted: true,
                id,
                topicId,
                questionId,
                course: serializeCourse(course)
            });
        } catch (err) {
            if (err?.name === "CastError") {
                return res.status(400).json({ error: "Invalid course, topic, or question id" });
            }
            console.error("Failed to delete question:", err);
            return res.status(500).json({ error: "Failed to delete question" });
        }
    });

    /**
     * DELETE /api/courses/:id/topics/:topicId
     * @param {string} id - Course `_id`.
     * @param {string} topicId - Topic `_id`.
     * @body {string} [userId] - Requesting member's user `_id` (can also be passed as query `userId`).
     * @query {string} [userId] - Requesting member's user `_id` (fallback when body is omitted).
     */
    router.delete("/api/courses/:id/topics/:topicId", async (req, res) => {
        try {
            const id = normalizeId(req.params?.id);
            const topicId = normalizeId(req.params?.topicId);
            const userId = normalizeId(req.body?.userId) || normalizeId(req.query?.userId);

            if (!isValidObjectId(id) || !isValidObjectId(topicId)) {
                return res.status(400).json({ error: "Invalid course or topic id" });
            }

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }

            const course = await Course.findById(id);
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({ error: "Only course members can delete topics" });
            }

            const topic = course.topics.id(topicId);
            if (!topic) {
                return res.status(404).json({ error: "Topic not found" });
            }

            const topicCreatorId = normalizeId(topic.createdBy);
            const topicOwnerId = topicCreatorId || userId;
            if (topicCreatorId && topicCreatorId !== userId) {
                return res.status(403).json({
                    error: "Deleting another member's topic requires a majority vote proposal"
                });
            }

            const hasOtherContributorQuestions = (topic.questions || []).some(
                (q) => q?.createdBy && normalizeId(q.createdBy) !== topicOwnerId
            );

            if (hasOtherContributorQuestions) {
                return res.status(403).json({
                    error: "Another co-owner has contributed questions to this topic. Submit a deletion proposal for a majority vote."
                });
            }

            topic.deleteOne();
            await course.save();
            await clearTopicComments({
                courseId: id,
                topicId,
                io
            });
            await populateCourseDiscipline(course);
            broadcastCourseUpdate(course, userId, "topic_deleted");

            return res.json({
                deleted: true,
                id,
                topicId,
                course: serializeCourse(course)
            });
        } catch (err) {
            if (err?.name === "CastError") {
                return res.status(400).json({ error: "Invalid course or topic id" });
            }
            console.error("Failed to delete topic:", err);
            return res.status(500).json({ error: "Failed to delete topic" });
        }
    });

    return router;
}