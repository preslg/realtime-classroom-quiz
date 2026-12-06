import { Router } from "express";
import { Course } from "../data/models/Course.js";
import { serializeCourse } from "../services/quizCatalog.js";
import {
    createProposalId,
    ensureCourseMembers,
    evaluateProposalMajority,
    isCourseMember,
    normalizeQuestion,
    verifyUserExists
} from "../services/courseGovernance.js";

export function createProposalRouter({ emitCourseUpdated } = {}) {
    const router = Router();

    function broadcastCourseUpdate(courseDoc, actorUserId, reason) {
        if (typeof emitCourseUpdated !== "function" || !courseDoc) return;
        emitCourseUpdated(serializeCourse(courseDoc), {
            actorUserId,
            reason
        });
    }

    // Create a new governance proposal (join_course, edit_question, delete_question, delete_topic, edit_course)
    router.post("/api/courses/:slug/proposals", async (req, res) => {
        try {
            const { slug } = req.params;
            const userId = typeof req.body?.userId === "string" ? req.body.userId.trim() : "";
            const type = typeof req.body?.type === "string" ? req.body.type.trim() : "";
            const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";

            const allowedTypes = [
                "join_course",
                "edit_question",
                "delete_question",
                "delete_topic",
                "edit_course"
            ];

            if (!userId || !allowedTypes.includes(type)) {
                return res.status(400).json({
                    error: `userId and valid proposal type (${allowedTypes.join(", ")}) are required`
                });
            }

            if (!(await verifyUserExists(userId))) {
                return res.status(404).json({ error: "User profile not found" });
            }

            const course = await Course.findOne({ slug });
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            ensureCourseMembers(course);
            const member = isCourseMember(course, userId);

            // 1. Join Course Request (submitted by non-members)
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

                const proposal = {
                    id: createProposalId(),
                    type: "join_course",
                    proposedBy: userId,
                    targetUserId: userId,
                    reason,
                    votes: [],
                    status: "open",
                    createdAt: new Date()
                };

                course.proposals.push(proposal);
                await course.save();
                broadcastCourseUpdate(course, userId, "proposal_created");

                const serialized = serializeCourse(course);
                return res.status(201).json({
                    proposal: serialized.proposals.find((p) => p.id === proposal.id),
                    course: serialized
                });
            }

            // All other proposals require active course membership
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
                const topic = course.topics.find((t) => t.id === topicId);
                if (!topic) {
                    return res.status(404).json({ error: "Topic not found" });
                }

                const existingQuestion = topic.questions.find((q) => q.id === questionId);
                if (!existingQuestion) {
                    return res.status(404).json({ error: "Question not found" });
                }

                if (type === "edit_question") {
                    const qResult = normalizeQuestion(req.body?.proposedQuestion);
                    if (!qResult || qResult.error) {
                        return res.status(400).json({
                            error: qResult?.error || "proposedQuestion is required"
                        });
                    }
                    proposedQuestion = {
                        id: existingQuestion.id,
                        question: qResult.value.question,
                        options: qResult.value.options
                    };
                }
            }

            if (type === "delete_topic") {
                const topic = course.topics.find((t) => t.id === topicId);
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

            const newProposal = {
                id: createProposalId(),
                type,
                proposedBy: userId,
                topicId,
                questionId,
                proposedQuestion,
                proposedCourseMeta,
                reason,
                // Proposer automatically casts the first "yes" vote
                votes: [{ userId, choice: "yes", votedAt: new Date() }],
                status: "open",
                createdAt: new Date()
            };

            course.proposals.push(newProposal);
            const savedProposal = course.proposals[course.proposals.length - 1];

            // Auto-resolve immediately if 1-member course
            evaluateProposalMajority(course, savedProposal);
            await course.save();
            broadcastCourseUpdate(course, userId, "proposal_created");

            const serialized = serializeCourse(course);
            return res.status(201).json({
                proposal: serialized.proposals.find((p) => p.id === newProposal.id),
                course: serialized
            });
        } catch (err) {
            console.error("Failed to create proposal:", err);
            return res.status(500).json({ error: "Failed to create proposal" });
        }
    });

    // Cast or update a majority vote on an open proposal
    router.post("/api/courses/:slug/proposals/:proposalId/vote", async (req, res) => {
        try {
            const { slug, proposalId } = req.params;
            const userId = typeof req.body?.userId === "string" ? req.body.userId.trim() : "";
            const choice = typeof req.body?.choice === "string" ? req.body.choice.trim() : "";

            if (!userId || !["yes", "no"].includes(choice)) {
                return res.status(400).json({
                    error: "userId and valid choice ('yes' or 'no') are required"
                });
            }

            const course = await Course.findOne({ slug });
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({
                    error: "Only course members can vote on proposals"
                });
            }

            const proposal = (course.proposals || []).find((p) => p.id === proposalId);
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
                proposal: serialized.proposals.find((p) => p.id === proposalId),
                course: serialized
            });
        } catch (err) {
            console.error("Failed to record vote:", err);
            return res.status(500).json({ error: "Failed to record vote" });
        }
    });

    // Cancel an open proposal created by the current user
    router.delete("/api/courses/:slug/proposals/:proposalId", async (req, res) => {
        try {
            const { slug, proposalId } = req.params;
            const userId = typeof req.body?.userId === "string"
                ? req.body.userId.trim()
                : typeof req.query?.userId === "string"
                    ? req.query.userId.trim()
                    : "";

            if (!userId) {
                return res.status(400).json({ error: "userId is required" });
            }

            const course = await Course.findOne({ slug });
            if (!course) {
                return res.status(404).json({ error: "Course not found" });
            }

            if (!isCourseMember(course, userId)) {
                return res.status(403).json({
                    error: "Only course members can cancel proposals"
                });
            }

            const proposals = Array.isArray(course.proposals) ? course.proposals : [];
            const propIndex = proposals.findIndex((p) => p.id === proposalId);
            if (propIndex === -1) {
                return res.status(404).json({ error: "Proposal not found" });
            }

            const proposal = proposals[propIndex];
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

            proposals.splice(propIndex, 1);
            await course.save();
            broadcastCourseUpdate(course, userId, "proposal_cancelled");

            return res.json({
                cancelled: true,
                cancelledProposalId: proposalId,
                course: serializeCourse(course)
            });
        } catch (err) {
            console.error("Failed to cancel proposal:", err);
            return res.status(500).json({ error: "Failed to cancel proposal" });
        }
    });

    return router;
}