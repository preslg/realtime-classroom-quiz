import crypto from "crypto";
import { UserProfile } from "../data/models/UserProfile.js";

export function ensureCourseMembers(course) {
    if (!Array.isArray(course.members)) {
        course.members = [];
    }
    if (course.members.length === 0 && course.createdBy) {
        course.members.push({
            userId: course.createdBy,
            joinedAt: course.createdAt || new Date()
        });
    }
}

export function isCourseMember(course, userId) {
    if (!course || !userId) return false;
    ensureCourseMembers(course);
    return course.members.some((m) => m.userId === userId);
}

export function normalizeQuestion(rawQuestion) {
    if (!rawQuestion || typeof rawQuestion !== "object") {
        return null;
    }

    const questionText = typeof rawQuestion.question === "string"
        ? rawQuestion.question.trim()
        : "";
    const options = Array.isArray(rawQuestion.options)
        ? rawQuestion.options.map((opt, idx) => ({
            id: typeof opt?.id === "string" && opt.id.trim()
                ? opt.id.trim()
                : `opt-${idx + 1}`,
            text: typeof opt?.text === "string" ? opt.text.trim() : "",
            isCorrect: Boolean(opt?.isCorrect),
            explanation: typeof opt?.explanation === "string" ? opt.explanation.trim() : ""
        }))
        : [];

    if (!questionText) {
        return { error: "Each question must include non-empty question text" };
    }

    if (options.length < 2 || options.some((opt) => !opt.text)) {
        return { error: "Each question must have at least 2 non-empty options" };
    }

    if (!options.some((opt) => opt.isCorrect)) {
        return { error: "Each question must mark at least one option as correct" };
    }

    return {
        value: {
            ...(typeof rawQuestion.id === "string" && rawQuestion.id.trim()
                ? { id: rawQuestion.id.trim() }
                : {}),
            question: questionText,
            options
        }
    };
}

export function normalizeQuestionsList(rawQuestions) {
    if (rawQuestions === undefined) {
        return { value: [] };
    }
    if (!Array.isArray(rawQuestions)) {
        return { error: "questions must be an array" };
    }

    const normalized = [];
    for (const item of rawQuestions) {
        const result = normalizeQuestion(item);
        if (!result) {
            return { error: "Invalid question item" };
        }
        if (result.error) {
            return { error: result.error };
        }
        normalized.push(result.value);
    }

    return { value: normalized };
}

export async function verifyUserExists(userId) {
    if (typeof userId !== "string" || !userId.trim()) {
        return false;
    }
    const profile = await UserProfile.exists({ userId: userId.trim() });
    return Boolean(profile);
}

export function applyApprovedProposal(course, proposal) {
    switch (proposal.type) {
        case "join_course": {
            const targetId = proposal.targetUserId || proposal.proposedBy;
            if (targetId && !isCourseMember(course, targetId)) {
                course.members.push({ userId: targetId, joinedAt: new Date() });
            }
            break;
        }

        case "edit_question": {
            const topic = course.topics.find((t) => t.id === proposal.topicId);
            if (!topic || !proposal.proposedQuestion) break;

            const qIndex = topic.questions.findIndex((q) => q.id === proposal.questionId);
            if (qIndex === -1) break;

            const existingQuestion = topic.questions[qIndex];
            topic.questions[qIndex] = {
                id: existingQuestion.id,
                question: proposal.proposedQuestion.question,
                options: proposal.proposedQuestion.options,
                createdBy: existingQuestion.createdBy
            };
            break;
        }

        case "delete_question": {
            const topic = course.topics.find((t) => t.id === proposal.topicId);
            if (!topic) break;

            const qIndex = topic.questions.findIndex((q) => q.id === proposal.questionId);
            if (qIndex !== -1) {
                topic.questions.splice(qIndex, 1);
            }
            break;
        }

        case "delete_topic": {
            const tIndex = course.topics.findIndex((t) => t.id === proposal.topicId);
            if (tIndex !== -1) {
                course.topics.splice(tIndex, 1);
            }
            break;
        }

        case "edit_course": {
            const meta = proposal.proposedCourseMeta || {};
            if (typeof meta.title === "string" && meta.title.trim()) {
                course.title = meta.title.trim();
            }
            if (typeof meta.subject === "string" && meta.subject.trim()) {
                course.subject = meta.subject.trim();
            }
            break;
        }

        default:
            break;
    }
}

export function evaluateProposalMajority(course, proposal) {
    if (!proposal || proposal.status !== "open") return;

    ensureCourseMembers(course);
    const validMemberIds = new Set(course.members.map((m) => m.userId));
    const memberCount = validMemberIds.size;
    if (memberCount === 0) return;

    const activeVotes = (proposal.votes || []).filter((v) => validMemberIds.has(v.userId));
    const yesCount = activeVotes.filter((v) => v.choice === "yes").length;
    const noCount = activeVotes.filter((v) => v.choice === "no").length;

    const requiredYes = Math.floor(memberCount / 2) + 1;
    const maxPossibleNoBeforeBlock = memberCount - requiredYes;

    if (yesCount >= requiredYes) {
        proposal.status = "approved";
        proposal.resolvedAt = new Date();
        applyApprovedProposal(course, proposal);
    } else if (noCount > maxPossibleNoBeforeBlock) {
        proposal.status = "rejected";
        proposal.resolvedAt = new Date();
    }
}

export function createProposalId() {
    return `prop-${crypto.randomUUID().slice(0, 8)}`;
}