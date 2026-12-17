import mongoose from "mongoose";
import { UserProfile } from "../data/models/UserProfile.js";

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

/**
 * Checks whether `userId` is currently a member of `courseDoc`.
 *
 * @param {object|null} courseDoc - Course document or plain object.
 * @param {string} [userId=""] - Profile `_id` string.
 * @returns {boolean}
 */
export function isCourseMember(courseDoc, userId = "") {
    if (!courseDoc || !userId) return false;
    const cleanId = String(userId).trim();
    if (!cleanId) return false;
    return (courseDoc.members || []).some((m) => String(m?.userId) === cleanId);
}

/**
 * Checks whether a `UserProfile` document exists with the given `_id`.
 *
 * @param {string} [userId=""] - Profile `_id` string.
 * @returns {Promise<boolean>}
 */
export async function verifyUserExists(userId = "") {
    const cleanId = typeof userId === "string" ? userId.trim() : "";
    if (!cleanId || !mongoose.Types.ObjectId.isValid(cleanId)) return false;
    const exists = await UserProfile.exists({ _id: cleanId });
    return Boolean(exists);
}

/**
 * Validates and normalizes a raw question list (`question` + `options`), returning
 * `{ value }` on success or `{ error }` on invalid input.
 *
 * @param {Array<object>} [rawQuestions=[]] - Incoming questions array.
 * @returns {{value?: Array<object>, error?: string}}
 */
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

/**
 * Applies an approved proposal's mutation to `courseDoc` using `_id`s and
 * records any question IDs whose comments should be cleared.
 *
 * @param {object} courseDoc - Mongoose `Course` document.
 * @param {object} proposal - Proposal subdocument being approved.
 * @param {Set<string>} [clearedQuestionIds] - Collects affected question IDs.
 * @returns {boolean} `true` if applied cleanly, `false` if target no longer exists.
 */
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
        clearedQuestionIds.add(String(question._id));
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

/**
 * Evaluates majority rule (greater than 50% of current course members) for an open
 * proposal and updates its `status` and `resolvedAt`.
 *
 * @param {object} courseDoc - Mongoose `Course` document.
 * @param {object} proposal - Proposal subdocument to evaluate.
 * @param {Set<string>} [clearedQuestionIds] - Collects affected question IDs.
 * @returns {"open"|"approved"|"rejected"} Resulting proposal status.
 */
export function evaluateProposalMajority(courseDoc, proposal, clearedQuestionIds = new Set()) {
    if (!proposal || proposal.status !== "open") {
        return proposal?.status || "open";
    }

    const memberCount = Math.max(1, (courseDoc.members || []).length);
    const majorityNeeded = Math.floor(memberCount / 2) + 1;

    const yesCount = (proposal.votes || []).filter((v) => v.choice === "yes").length;
    const noCount = (proposal.votes || []).filter((v) => v.choice === "no").length;

    if (yesCount >= majorityNeeded) {
        const applied = applyApprovedProposal(courseDoc, proposal, clearedQuestionIds);
        proposal.status = applied ? "approved" : "rejected";
        proposal.resolvedAt = new Date();
        return proposal.status;
    }

    if (noCount > memberCount - majorityNeeded) {
        proposal.status = "rejected";
        proposal.resolvedAt = new Date();
        return proposal.status;
    }

    return "open";
}