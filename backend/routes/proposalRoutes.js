import { Router } from "express";
import { Course } from "../data/models/Course.js";
import { serializeCourse } from "../services/quizCatalog.js";
import {
    evaluateProposalMajority,
    isCourseMember,
    normalizeQuestionsList,
    verifyUserExists
} from "../services/courseGovernance.js";

const PROPOSAL_TYPES = new Set([
    "join_course",
    "edit_question",
    "delete_question",
    "delete_topic",
    "edit_course"
]);

/**
 * Creates the Express router for collaborative course proposals, voting,
 * and cancellation using `_id`s.
 *
 * @param {object} [options]
 * @param {Function} [options.emitCourseUpdated] - Emits real-time course updates `(course, meta)`.
 * @returns {import("express").Router}
 */
export function createProposalRouter({ emitCourseUpdated } = {}) {
    const router = Router();

    function broadcastCourseUpdate(courseDoc, actorUserId, reason) {
        if (typeof emitCourseUpdated !== "function" || !courseDoc) return;
        emitCourseUpdated(serializeCourse(courseDoc), { actorUserId, reason });
    }

    /**
     * POST /api/courses/:id/proposals
     * @param {string} id - Course `_id`.
     * @body {string} userId - Proposing user's profile `_id`.
     * @body {string} type - `"join_course" | "edit_question" | "delete_question" | "delete_topic" | "edit_course"`.
     * @body {string} [topicId] - Target topic `_id` for `delete_topic`, `edit_question`, or `delete_question`.
     * @body {string} [questionId] - Target question `_id` for `edit_question` or `delete_question`.
     * @body {object} [proposedQuestion] - Replacement `{question, options}` when `type === "edit_question"`.
     * @body {string} [title] - Proposed new course title when `type === "edit_course"`.
     * @body {string} [subject] - Proposed new course subject when `type === "edit_course"`.
     * @body {string} [reason] - Optional reason for the proposal.
     */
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

            const member = isCourseMember(course, userId);

            if (type === "join_course") {
                if (member) {
                    return res.status(409).json({ error: "You are already a member of this course" });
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
                    createdAt: new Date()
                });
                await course.save();
                broadcastCourseUpdate(course, userId, "proposal_created");

                const created = course.proposals[course.proposals.length - 1];
                const serialized = serializeCourse(course);
                return res.status(201).json({
                    proposal: serialized.proposals.find((p) => p._id === created._id.toString()),
                    course: serialized
                });
            }

            if (!member) {
                return res.status(403).json({
                    error: "Only course members can create edit or deletion proposals"
                });
            }

            const topicId = typeof req.body?.topicId === "string" ? req.body.topicId.trim() : "";
            const questionId = typeof req.body?.questionId === "string"
                ? req.body.questionId.trim()
                : "";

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
                const nextSubject = typeof req.body?.subject === "string"
                    ? req.body.subject.trim()
                    : "";

                if (!nextTitle && !nextSubject) {
                    return res.status(400).json({
                        error: "Provide a new title or subject to propose a course update"
                    });
                }

                proposedCourseMeta = {
                    ...(nextTitle ? { title: nextTitle } : {}),
                    ...(nextSubject ? { subject: nextSubject } : {})
                };
            }

            course.proposals.push({
                type,
                proposedBy: userId,
                topicId,
                questionId,
                proposedQuestion,
                proposedCourseMeta,
                reason,
                votes: [{ userId, choice: "yes", votedAt: new Date() }],
                status: "open",
                createdAt: new Date()
            });

            const savedProposal = course.proposals[course.proposals.length - 1];
            evaluateProposalMajority(course, savedProposal);
            await course.save();
            broadcastCourseUpdate(course, userId, "proposal_created");

            const serialized = serializeCourse(course);
            return res.status(201).json({
                proposal: serialized.proposals.find((p) => p._id === savedProposal._id.toString()),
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

    /**
     * POST /api/courses/:id/proposals/:proposalId/vote
     * @param {string} id - Course `_id`.
     * @param {string} proposalId - Proposal `_id`.
     * @body {string} userId - Voting member's profile `_id`.
     * @body {"yes"|"no"} choice - Vote choice.
     */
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

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({
                    error: "Only course members can vote on proposals"
                });
            }

            const proposal = course.proposals.id(proposalId);
            if (!proposal) {
                return res.status(404).json({ error: "Proposal not found" });
            }

            if (proposal.status !== "open") {
                return res.status(409).json({
                    error: `This proposal has already been ${proposal.status}`
                });
            }

            const existingVote = proposal.votes.find((v) => v.userId === userId);
            if (existingVote) {
                existingVote.choice = choice;
                existingVote.votedAt = new Date();
            } else {
                proposal.votes.push({
                    userId,
                    choice,
                    votedAt: new Date()
                });
            }

            evaluateProposalMajority(course, proposal);
            await course.save();
            broadcastCourseUpdate(course, userId, "proposal_voted");

            const serialized = serializeCourse(course);
            return res.json({
                proposal: serialized.proposals.find((p) => p._id === proposalId),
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

    /**
     * DELETE /api/courses/:id/proposals/:proposalId
     * @param {string} id - Course `_id`.
     * @param {string} proposalId - Proposal `_id`.
     * @body {string} [userId] - Requesting member's profile `_id` (can also be passed as query `userId`).
     * @query {string} [userId] - Requesting member's profile `_id` (fallback when body is omitted).
     */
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

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({
                    error: "Only course members can cancel proposals"
                });
            }

            const proposal = course.proposals.id(proposalId);
            if (!proposal) {
                return res.status(404).json({ error: "Proposal not found" });
            }

            if (proposal.proposedBy !== userId) {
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