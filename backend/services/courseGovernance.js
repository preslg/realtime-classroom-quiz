import mongoose from "mongoose";
import { UserProfile } from "../data/models/UserProfile.js";
import { Course } from "../data/models/Course.js";
import { serializeCourse } from "./quizCatalog.js";

export const PROPOSAL_DURATION_MS = 24 * 60 * 60 * 1000;
// export const PROPOSAL_DURATION_MS = 1 * 1 * 45 * 1000;

function normalizeNullableObjectId(value) {
    if (value === undefined || value === null || value === "") {
        return null;
    }
    const str = String(value).trim();
    if (!str || !mongoose.Types.ObjectId.isValid(str)) {
        return null;
    }
    return new mongoose.Types.ObjectId(str);
}

export function isCourseMember(courseDoc, userId = "") {
    if (!courseDoc || !userId) return false;
    const cleanId = String(userId).trim();
    if (!cleanId) return false;
    return (courseDoc.members || []).some((m) => String(m?.userId) === cleanId);
}

export async function verifyUserExists(userId = "") {
    const cleanId = typeof userId === "string" ? userId.trim() : "";
    if (!cleanId || !mongoose.Types.ObjectId.isValid(cleanId)) return false;
    const exists = await UserProfile.exists({ _id: cleanId });
    return Boolean(exists);
}

export function normalizeQuestionsList(rawQuestions = []) {
    if (!Array.isArray(rawQuestions)) {
        return { error: "questions must be an array" };
    }

    const normalized = [];

    for (const rawQ of rawQuestions) {
        const prompt = typeof rawQ?.question === "string" ? rawQ.question.trim() : "";
        if (!prompt) {
            return { error: "Each question must have non-empty text" };
        }

        const rawOptions = Array.isArray(rawQ?.options) ? rawQ.options : [];
        if (rawOptions.length < 2) {
            return { error: "Each question must have at least 2 options" };
        }

        const options = [];
        for (const rawOpt of rawOptions) {
            const text = typeof rawOpt?.text === "string" ? rawOpt.text.trim() : "";
            if (!text) {
                return { error: "Each option must have non-empty text" };
            }
            options.push({
                ...(rawOpt?._id && mongoose.Types.ObjectId.isValid(String(rawOpt._id))
                    ? { _id: rawOpt._id }
                    : {}),
                text,
                isCorrect: Boolean(rawOpt?.isCorrect),
                explanation: typeof rawOpt?.explanation === "string" ? rawOpt.explanation.trim() : ""
            });
        }

        if (!options.some((o) => o.isCorrect)) {
            return { error: "Each question must mark at least one correct option" };
        }

        normalized.push({
            ...(rawQ?._id && mongoose.Types.ObjectId.isValid(String(rawQ._id))
                ? { _id: rawQ._id }
                : {}),
            question: prompt,
            options
        });
    }

    return { value: normalized };
}

export function applyApprovedProposal(courseDoc, proposal, clearedQuestionIds = new Set()) {
    if (!courseDoc || !proposal) return false;

    if (proposal.type === "join_course") {
        const targetId = String(proposal.targetUserId || "").trim();
        if (!targetId) return false;
        if (!isCourseMember(courseDoc, targetId)) {
            courseDoc.members.push({ userId: targetId, joinedAt: new Date() });
        }
        return true;
    }

    if (proposal.type === "edit_course") {
        const meta = proposal.proposedCourseMeta || {};
        if (typeof meta.title === "string" && meta.title.trim()) {
            courseDoc.title = meta.title.trim();
        }
        if (Object.prototype.hasOwnProperty.call(meta, "disciplineId")) {
            courseDoc.disciplineId = normalizeNullableObjectId(meta.disciplineId);
        }
        return true;
    }

    if (proposal.type === "delete_topic") {
        const topic = courseDoc.topics.id(proposal.topicId);
        if (!topic) return false;
        for (const q of topic.questions || []) {
            if (q?._id) clearedQuestionIds.add(String(q._id));
        }
        topic.deleteOne();
        return true;
    }

    if (proposal.type === "edit_question") {
        const topic = courseDoc.topics.id(proposal.topicId);
        if (!topic) return false;
        const question = topic.questions.id(proposal.questionId);
        if (!question || !proposal.proposedQuestion) return false;

        if (typeof proposal.proposedQuestion.question === "string") {
            question.question = proposal.proposedQuestion.question.trim();
        }
        if (Array.isArray(proposal.proposedQuestion.options)) {
            question.options = proposal.proposedQuestion.options.map((opt) => ({
                text: String(opt.text || "").trim(),
                isCorrect: Boolean(opt.isCorrect),
                explanation: typeof opt.explanation === "string" ? opt.explanation.trim() : ""
            }));
        }

        const editorId = String(proposal.proposedBy || "").trim();
        if (editorId) {
            question.updatedBy = editorId;
        }
        question.editedAt = new Date();
        // Intentionally do NOT clear comments on edit_question
        return true;
    }

    if (proposal.type === "delete_question") {
        const topic = courseDoc.topics.id(proposal.topicId);
        if (!topic) return false;
        const question = topic.questions.id(proposal.questionId);
        if (!question) return false;
        clearedQuestionIds.add(String(question._id));
        question.deleteOne();
        return true;
    }

    return false;
}

function getProposalExpiryMs(proposal) {
    if (proposal?.expiresAt) {
        const ts = new Date(proposal.expiresAt).getTime();
        if (!Number.isNaN(ts)) return ts;
    }
    const createdTs = proposal?.createdAt ? new Date(proposal.createdAt).getTime() : Date.now();
    return createdTs + PROPOSAL_DURATION_MS;
}

function getDeduplicatedVotes(proposal) {
    const byUser = new Map();
    for (const v of proposal?.votes || []) {
        const uid = String(v?.userId || "").trim();
        if (!uid || (v?.choice !== "yes" && v?.choice !== "no")) continue;
        byUser.set(uid, v.choice);
    }
    return byUser;
}

export function evaluateProposalMajority(
    courseDoc,
    proposal,
    clearedQuestionIds = new Set(),
    now = new Date()
) {
    if (!proposal || proposal.status !== "open") {
        return proposal?.status || "open";
    }

    const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
    const expiresAtMs = getProposalExpiryMs(proposal);

    const memberCount = Math.max(1, (courseDoc.members || []).length);
    const majorityNeeded = Math.floor(memberCount / 2) + 1;

    const votesByUser = getDeduplicatedVotes(proposal);
    let yesCount = 0;
    let noCount = 0;
    for (const choice of votesByUser.values()) {
        if (choice === "yes") yesCount += 1;
        else if (choice === "no") noCount += 1;
    }

    // Early majority approval
    if (yesCount >= majorityNeeded) {
        const applied = applyApprovedProposal(courseDoc, proposal, clearedQuestionIds);
        proposal.status = applied ? "approved" : "rejected";
        proposal.resolvedAt = new Date(nowMs);
        return proposal.status;
    }

    // Early majority rejection
    if (noCount >= majorityNeeded) {
        proposal.status = "rejected";
        proposal.resolvedAt = new Date(nowMs);
        return proposal.status;
    }

    // 24-hour deadline reached:
    // - In courses with 2+ members, reject if 1 or fewer total votes were cast.
    // - Otherwise, yes > no approves; tie or no >= yes rejects.
    if (nowMs >= expiresAtMs) {
        const totalVotes = yesCount + noCount;
        const blockedByLowParticipation = memberCount >= 2 && totalVotes <= 1;

        if (!blockedByLowParticipation && yesCount > noCount) {
            const applied = applyApprovedProposal(courseDoc, proposal, clearedQuestionIds);
            proposal.status = applied ? "approved" : "rejected";
        } else {
            proposal.status = "rejected";
        }
        proposal.resolvedAt = new Date(nowMs);
        return proposal.status;
    }

    return "open";
}

/**
- Settles any expired open proposals on a course document in place.
- Returns true if any proposal changed status.
 */
export function settleExpiredCourseProposals(
    courseDoc,
    clearedQuestionIds = new Set(),
    now = new Date()
) {
    if (!courseDoc || !Array.isArray(courseDoc.proposals)) return false;
    let changed = false;

    for (const proposal of courseDoc.proposals) {
        if (proposal?.status !== "open") continue;
        const nextStatus = evaluateProposalMajority(courseDoc, proposal, clearedQuestionIds, now);
        if (nextStatus !== "open") {
            changed = true;
        }
    }

    return changed;
}

export async function sweepExpiredProposals({ emitCourseUpdated } = {}) {
    const now = new Date();
    const candidates = await Course.find({
        "proposals.status": "open",
        "proposals.expiresAt": { $lte: now }
    });

    for (const course of candidates) {
        const cleared = new Set();
        const changed = settleExpiredCourseProposals(course, cleared, now);
        if (!changed) continue;

        await course.save();
        await course.populate([{ path: "disciplineId", select: "name" }]);

        for (const qId of cleared) {
            await clearQuestionComments({
                courseId: course._id.toString(),
                questionId: qId
            });
        }

        emitCourseUpdated?.(serializeCourse(course), {
            actorUserId: "",
            reason: "proposals_settled"
        });
    }
}

export function startProposalSweep({
    emitCourseUpdated,
    intervalMs = 60 * 1000
} = {}) {
    let running = false;

    const runSweep = async () => {
        if (running) return;
        running = true;
        try {
            await sweepExpiredProposals({ emitCourseUpdated });
        } catch (err) {
            console.error("Failed to sweep expired proposals:", err);
        } finally {
            running = false;
        }
    };

    runSweep();

    const timer = setInterval(runSweep, intervalMs);
    if (typeof timer.unref === "function") {
        timer.unref();
    }

    return () => clearInterval(timer);
}