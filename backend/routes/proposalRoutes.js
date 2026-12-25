import mongoose from "mongoose";
import { Router } from "express";
import { Course } from "../data/models/Course.js";
import { Discipline } from "../data/models/Discipline.js";
import { serializeCourse } from "../services/quizCatalog.js";
import {
    evaluateProposalMajority,
    isCourseMember,
    normalizeQuestionsList,
    PROPOSAL_DURATION_MS,
    settleExpiredCourseProposals,
    verifyUserExists
} from "../services/courseGovernance.js";
import { clearQuestionComments } from "../services/discussions.js";

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const PROPOSAL_TYPES = new Set([
    "join_course",
    "edit_question",
    "delete_question",
    "delete_topic",
    "edit_course"
]);

function isValidObjectId(id) {
    if (typeof id !== "string") return false;
    const trimmed = id.trim();
    return OBJECT_ID_REGEX.test(trimmed) && mongoose.Types.ObjectId.isValid(trimmed);
}

function escapeRegex(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function resolveOrCreateDiscipline({ disciplineId, disciplineName, allowClear = false }) {
    if (
        disciplineId === null &&
        allowClear &&
        (disciplineName === undefined || disciplineName === null || String(disciplineName).trim() === "")
    ) {
        return { disciplineId: null };
    }

    const cleanId = typeof disciplineId === "string" ? disciplineId.trim() : "";
    if (cleanId) {
        if (!isValidObjectId(cleanId)) {
            return { error: "Invalid disciplineId" };
        }
        const existing = await Discipline.findById(cleanId).select("_id").lean();
        if (!existing) {
            return { error: "Discipline not found" };
        }
        return { disciplineId: String(existing._id) };
    }

    const cleanName = typeof disciplineName === "string" ? disciplineName.trim() : "";
    if (!cleanName) {
        return { disciplineId: null };
    }

    const query = {
        name: { $regex: new RegExp(`^${escapeRegex(cleanName)}$`, "i") }
    };

    let doc = await Discipline.findOne(query).select("_id");
    if (!doc) {
        try {
            doc = await Discipline.create({ name: cleanName });
        } catch (err) {
            if (err?.code === 11000) {
                doc = await Discipline.findOne(query).select("_id");
            } else {
                throw err;
            }
        }
    }

    return doc ? { disciplineId: String(doc._id) } : { disciplineId: null };
}

async function populateCourseDiscipline(courseDoc) {
    if (!courseDoc || typeof courseDoc.populate !== "function") return courseDoc;
    await courseDoc.populate([{ path: "disciplineId", select: "name" }]);
    return courseDoc;
}

/**
 * Creates the Express router for collaborative course proposals, voting,
 * and cancellation using `_id`s.
 *
 * @param {object} [options]
 * @param {Function} [options.emitCourseUpdated] - Emits real-time course updates `(course, meta)`.
 * @param {Function} [options.syncUserCourseRooms] - Syncs a user's course rooms `(userId)`.
 * @param {Function} [options.onCommentsCleared] - Optional callback `(courseId, payload)` after clearing comments.
 * @returns {import("express").Router}
 */
export function createProposalRouter({
    emitCourseUpdated,
    syncUserCourseRooms,
    onCommentsCleared
} = {}) {
    const router = Router();

    function broadcastCourseUpdate(courseDoc, actorUserId, reason) {
        if (typeof emitCourseUpdated !== "function" || !courseDoc) return;
        emitCourseUpdated(serializeCourse(courseDoc), { actorUserId, reason });
    }

    async function clearAffectedQuestionComments(courseId, clearedQuestionIds) {
        if (!clearedQuestionIds || clearedQuestionIds.size === 0) return;

        await Promise.all(
            [...clearedQuestionIds].map((questionId) =>
                clearQuestionComments({
                    courseId,
                    questionId,
                    onCleared: (payload) => onCommentsCleared?.(courseId, payload)
                })
            )
        );
    }

    router.post("/api/courses/:id/proposals", async (req, res) => {
        try {
            const { id } = req.params;
            const userId = typeof req.body?.userId === "string" ? req.body.userId.trim() : "";
            const type = typeof req.body?.type === "string" ? req.body.type.trim() : "";
            const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";

            if (!userId || !PROPOSAL_TYPES.has(type)) {
                return res.status(400).json({
                    error: `userId and valid proposal type (${[...PROPOSAL_TYPES].join(", ")}) are required`
                });
            }

            if (!(await verifyUserExists(userId))) {
                return res.status(404).json({ error: "User profile not found" });
            }

            const course = await Course.findById(id);
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            const courseIdStr = course._id.toString();
            const member = isCourseMember(course, userId);

            if (type === "join_course") {
                if (member) {
                    return res.status(409).json({ error: "You are already a member of this course" });
                }

                const now = new Date();
                const preCleared = new Set();
                if (settleExpiredCourseProposals(course, preCleared, now)) {
                    await course.save();
                    await clearAffectedQuestionComments(courseIdStr, preCleared);
                }

                const existingOpen = (course.proposals || []).find(
                    (p) =>
                        p.type === "join_course" &&
                        p.targetUserId === userId &&
                        p.status === "open"
                );
                if (existingOpen) {
                    return res.status(409).json({
                        error: "You already have an open request to join this course"
                    });
                }

                course.proposals.push({
                    type: "join_course",
                    proposedBy: userId,
                    targetUserId: userId,
                    reason,
                    votes: [],
                    status: "open",
                    createdAt: now,
                    expiresAt: new Date(now.getTime() + PROPOSAL_DURATION_MS)
                });
                await course.save();
                await populateCourseDiscipline(course);
                broadcastCourseUpdate(course, userId, "proposal_created");

                const created = course.proposals[course.proposals.length - 1];
                const serialized = serializeCourse(course);
                return res.status(201).json({
                    proposal: serialized.proposals.find((p) => p._id === created._id.toString()) || null,
                    course: serialized
                });
            }

            if (!member) {
                return res.status(403).json({
                    error: "Only course members can create edit or deletion proposals"
                });
            }

            const now = new Date();
            const preCleared = new Set();
            if (settleExpiredCourseProposals(course, preCleared, now)) {
                await course.save();
                await clearAffectedQuestionComments(courseIdStr, preCleared);
            }

            const topicId = typeof req.body?.topicId === "string" ? req.body.topicId.trim() : "";
            const questionId = typeof req.body?.questionId === "string"
                ? req.body.questionId.trim()
                : "";

            const hasDuplicateOpenProposal = (course.proposals || []).some((p) => {
                if (p.status !== "open") return false;
                if (type === "edit_course") return p.type === "edit_course";
                if (type === "delete_topic") return p.type === "delete_topic" && p.topicId === topicId;
                if (type === "edit_question" || type === "delete_question") {
                    return (
                        p.topicId === topicId &&
                        p.questionId === questionId &&
                        (p.type === type || p.type === "delete_question")
                    );
                }
                return false;
            });

            if (hasDuplicateOpenProposal) {
                return res.status(409).json({
                    error: "There is already an open proposal for this target"
                });
            }

            let proposedQuestion = null;
            let proposedCourseMeta = null;

            if (type === "edit_question" || type === "delete_question") {
                const topic = course.topics.id(topicId);
                if (!topic) {
                    return res.status(404).json({ error: "Topic not found" });
                }

                const existingQuestion = topic.questions.id(questionId);
                if (!existingQuestion) {
                    return res.status(404).json({ error: "Question not found" });
                }

                if (type === "edit_question") {
                    const qResult = normalizeQuestionsList([req.body?.proposedQuestion]);
                    if (qResult.error || !qResult.value?.[0]) {
                        return res.status(400).json({
                            error: qResult?.error || "proposedQuestion is required"
                        });
                    }
                    const normalizedQ = qResult.value[0];
                    proposedQuestion = {
                        _id: existingQuestion._id.toString(),
                        question: normalizedQ.question,
                        options: normalizedQ.options
                    };
                }
            }

            if (type === "delete_topic") {
                const topic = course.topics.id(topicId);
                if (!topic) {
                    return res.status(404).json({ error: "Topic not found" });
                }
            }

            if (type === "edit_course") {
                const nextTitle = typeof req.body?.title === "string" ? req.body.title.trim() : "";
                const hasDisciplineId = req.body?.disciplineId !== undefined;
                const hasDisciplineName = req.body?.disciplineName !== undefined;

                const metaPatch = {};
                if (nextTitle) {
                    metaPatch.title = nextTitle;
                }

                if (hasDisciplineId || hasDisciplineName) {
                    const resolvedDisc = await resolveOrCreateDiscipline({
                        disciplineId: req.body?.disciplineId,
                        disciplineName: req.body?.disciplineName,
                        allowClear: true
                    });
                    if (resolvedDisc.error) {
                        return res.status(400).json({ error: resolvedDisc.error });
                    }
                    metaPatch.disciplineId = resolvedDisc.disciplineId;
                }

                if (Object.keys(metaPatch).length === 0) {
                    return res.status(400).json({
                        error: "Provide a new title, disciplineId, or disciplineName to propose a course update"
                    });
                }

                proposedCourseMeta = metaPatch;
            }

            course.proposals.push({
                type,
                proposedBy: userId,
                topicId,
                questionId,
                proposedQuestion,
                proposedCourseMeta,
                reason,
                votes: [{ userId, choice: "yes", votedAt: now }],
                status: "open",
                createdAt: now,
                expiresAt: new Date(now.getTime() + PROPOSAL_DURATION_MS)
            });

            const savedProposal = course.proposals[course.proposals.length - 1];
            const clearedQuestionIds = new Set();
            evaluateProposalMajority(course, savedProposal, clearedQuestionIds, now);
            await course.save();
            await populateCourseDiscipline(course);
            await clearAffectedQuestionComments(courseIdStr, clearedQuestionIds);

            if (
                savedProposal.type === "join_course" &&
                savedProposal.status === "approved" &&
                savedProposal.targetUserId &&
                typeof syncUserCourseRooms === "function"
            ) {
                await syncUserCourseRooms(savedProposal.targetUserId);
            }

            broadcastCourseUpdate(course, userId, "proposal_created");

            const serialized = serializeCourse(course);
            return res.status(201).json({
                proposal: serialized.proposals.find((p) => p._id === savedProposal._id.toString()) || null,
                course: serialized
            });
        } catch (err) {
            if (err?.name === "CastError" || err?.name === "ValidationError") {
                return res.status(400).json({ error: err.message });
            }
            console.error("Failed to create proposal:", err);
            return res.status(500).json({ error: "Failed to create proposal" });
        }
    });

    router.post("/api/courses/:id/proposals/:proposalId/vote", async (req, res) => {
        try {
            const { id, proposalId } = req.params;
            const userId = typeof req.body?.userId === "string" ? req.body.userId.trim() : "";
            const choice = typeof req.body?.choice === "string" ? req.body.choice.trim() : "";

            if (!userId || !["yes", "no"].includes(choice)) {
                return res.status(400).json({
                    error: "userId and valid choice ('yes' or 'no') are required"
                });
            }

            const course = await Course.findById(id);
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            const courseIdStr = course._id.toString();

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({
                    error: "Only course members can vote on proposals"
                });
            }

            const proposal = course.proposals.id(proposalId);
            if (!proposal) {
                return res.status(404).json({ error: "Proposal not found" });
            }

            const now = new Date();
            const clearedQuestionIds = new Set();

            if (proposal.status !== "open") {
                return res.status(409).json({
                    error: `This proposal has already been ${proposal.status}`
                });
            }

            // Settle if already expired before recording a new vote
            const preStatus = evaluateProposalMajority(course, proposal, clearedQuestionIds, now);
            if (preStatus !== "open") {
                await course.save();
                await populateCourseDiscipline(course);
                await clearAffectedQuestionComments(courseIdStr, clearedQuestionIds);
                broadcastCourseUpdate(course, userId, "proposals_settled");
                return res.status(409).json({
                    error: `This proposal has already been ${proposal.status}`
                });
            }

            const existingVote = proposal.votes.find((v) => v.userId === userId);
            if (existingVote) {
                existingVote.choice = choice;
                existingVote.votedAt = now;
            } else {
                proposal.votes.push({
                    userId,
                    choice,
                    votedAt: now
                });
            }

            evaluateProposalMajority(course, proposal, clearedQuestionIds, now);
            await course.save();
            await populateCourseDiscipline(course);
            await clearAffectedQuestionComments(courseIdStr, clearedQuestionIds);

            if (
                proposal.type === "join_course" &&
                proposal.status === "approved" &&
                proposal.targetUserId &&
                typeof syncUserCourseRooms === "function"
            ) {
                await syncUserCourseRooms(proposal.targetUserId);
            }

            broadcastCourseUpdate(course, userId, "proposal_voted");

            const serialized = serializeCourse(course);
            return res.json({
                proposal: serialized.proposals.find((p) => p._id === proposalId) || null,
                course: serialized
            });
        } catch (err) {
            if (err?.name === "CastError") {
                return res.status(400).json({ error: "Invalid course or proposal id" });
            }
            console.error("Failed to record vote:", err);
            return res.status(500).json({ error: "Failed to record vote" });
        }
    });

    router.delete("/api/courses/:id/proposals/:proposalId", async (req, res) => {
        try {
            const { id, proposalId } = req.params;
            const userId = typeof req.body?.userId === "string"
                ? req.body.userId.trim()
                : typeof req.query?.userId === "string"
                    ? req.query.userId.trim()
                    : "";

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }

            const course = await Course.findById(id);
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            const proposal = course.proposals.id(proposalId);
            if (!proposal) {
                return res.status(404).json({ error: "Proposal not found" });
            }

            const isProposer = proposal.proposedBy === userId;
            if (!isProposer && !isCourseMember(course, userId)) {
                return res.status(403).json({
                    error: "Only the proposer or course members can cancel proposals"
                });
            }

            if (!isProposer) {
                return res.status(403).json({
                    error: "Only the proposer can cancel this proposal"
                });
            }

            if (proposal.status !== "open") {
                return res.status(409).json({
                    error: `Cannot cancel a proposal that is already ${proposal.status}`
                });
            }

            proposal.deleteOne();
            await course.save();
            await populateCourseDiscipline(course);
            broadcastCourseUpdate(course, userId, "proposal_cancelled");

            return res.json({
                cancelled: true,
                cancelledProposalId: proposalId,
                course: serializeCourse(course)
            });
        } catch (err) {
            if (err?.name === "CastError") {
                return res.status(400).json({ error: "Invalid course or proposal id" });
            }
            console.error("Failed to cancel proposal:", err);
            return res.status(500).json({ error: "Failed to cancel proposal" });
        }
    });

    return router;
}