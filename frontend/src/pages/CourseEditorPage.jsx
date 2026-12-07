import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Alert, Button, Form, Input, Modal, Spin, message } from "antd";
import { ArrowLeftOutlined } from "@ant-design/icons";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";
import { socket } from "../socket";
import CourseTopBar from "../components/CourseEditor/CourseTopBar";
import CourseHeaderCard from "../components/CourseEditor/CourseHeaderCard";
import ProposalsSection from "../components/CourseEditor/ProposalsSection";
import TopicsSection from "../components/CourseEditor/TopicsSection";
import TopicModal from "../components/CourseEditor/TopicModal";
import QuestionModal from "../components/CourseEditor/QuestionModal";
import DeleteProposalModal from "../components/CourseEditor/DeleteProposalModal";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

function normalizeSlug(rawSlug) {
    return typeof rawSlug === "string" ? rawSlug.trim().toLowerCase() : "";
}

async function parseJsonSafe(res) {
    const text = await res.text();
    try {
        return text ? JSON.parse(text) : {};
    } catch {
        throw new Error(
            `Server returned non-JSON (${res.status}). Check that the API route exists on ${API_BASE}.`
        );
    }
}

function createEmptyQuestionFormValues() {
    return {
        question: "",
        correctIndex: 0,
        options: [
            { text: "", explanation: "" },
            { text: "", explanation: "" },
            { text: "", explanation: "" },
            { text: "", explanation: "" }
        ]
    };
}

function questionToFormValues(question) {
    const rawOptions = Array.isArray(question?.options) ? question.options : [];
    const correctIdx = Math.max(
        0,
        rawOptions.findIndex((o) => Boolean(o?.isCorrect))
    );

    const options =
        rawOptions.length >= 2
            ? rawOptions.map((o) => ({
                id: o.id,
                text: o.text || "",
                explanation: o.explanation || ""
            }))
            : createEmptyQuestionFormValues().options;

    return {
        question: question?.question || "",
        correctIndex: correctIdx,
        options
    };
}

export default function CourseEditorPage() {
    const { slug } = useParams();
    const navigate = useNavigate();
    const { lang } = useLanguage();
    const isBg = lang === "bg";

    const { userId, displayName, loading: profileLoading } = useUserProfile();

    const [course, setCourse] = useState(null);
    const [permissions, setPermissions] = useState({
        isMember: false,
        canContribute: false
    });
    const [profileNames, setProfileNames] = useState({});
    const [loadingCourse, setLoadingCourse] = useState(true);
    const [errorMsg, setErrorMsg] = useState(null);
    const [copiedInvite, setCopiedInvite] = useState(false);

    // Edit Course Info Modal
    const [isEditCourseModalOpen, setIsEditCourseModalOpen] = useState(false);
    const [savingCourseInfo, setSavingCourseInfo] = useState(false);
    const [courseInfoForm] = Form.useForm();

    // Topic Modal (Create / Rename)
    const [isTopicModalOpen, setIsTopicModalOpen] = useState(false);
    const [editingTopic, setEditingTopic] = useState(null);
    const [savingTopic, setSavingTopic] = useState(false);
    const [topicForm] = Form.useForm();

    // Question Modal (Create / Direct Edit / Propose Edit)
    const [isQuestionModalOpen, setIsQuestionModalOpen] = useState(false);
    const [questionModalMode, setQuestionModalMode] = useState("create"); // "create" | "edit" | "propose"
    const [questionTargetTopicId, setQuestionTargetTopicId] = useState(null);
    const [editingQuestion, setEditingQuestion] = useState(null);
    const [savingQuestion, setSavingQuestion] = useState(false);
    const [questionForm] = Form.useForm();

    // Proposal confirmation / reason modal for deleting another member's question/topic
    const [deleteProposalTarget, setDeleteProposalTarget] = useState(null);
    const [proposalReason, setProposalReason] = useState("");
    const [submittingProposal, setSubmittingProposal] = useState(false);

    // Direct cancel state per proposal id (no confirmation modal)
    const [cancellingProposalId, setCancellingProposalId] = useState(null);

    // Voting & Leave Course states
    const [votingKey, setVotingKey] = useState(null);
    const [leavingCourse, setLeavingCourse] = useState(false);

    const isQuestionModalOpenRef = useRef(isQuestionModalOpen);
    const isTopicModalOpenRef = useRef(isTopicModalOpen);
    const isEditCourseModalOpenRef = useRef(isEditCourseModalOpen);
    const deleteProposalTargetRef = useRef(deleteProposalTarget);

    useEffect(() => {
        isQuestionModalOpenRef.current = isQuestionModalOpen;
    }, [isQuestionModalOpen]);

    useEffect(() => {
        isTopicModalOpenRef.current = isTopicModalOpen;
    }, [isTopicModalOpen]);

    useEffect(() => {
        isEditCourseModalOpenRef.current = isEditCourseModalOpen;
    }, [isEditCourseModalOpen]);

    useEffect(() => {
        deleteProposalTargetRef.current = deleteProposalTarget;
    }, [deleteProposalTarget]);

    const resolveContributorNames = useCallback(async (courseData, signal) => {
        if (!courseData) return;
        const ids = new Set();

        for (const m of courseData.members || []) {
            if (m?.userId) ids.add(m.userId);
        }
        if (courseData.createdBy) ids.add(courseData.createdBy);

        for (const t of courseData.topics || []) {
            if (t?.createdBy) ids.add(t.createdBy);
            for (const q of t?.questions || []) {
                if (q?.createdBy) ids.add(q.createdBy);
            }
        }

        for (const p of courseData.proposals || []) {
            if (p?.proposedBy) ids.add(p.proposedBy);
            if (p?.targetUserId) ids.add(p.targetUserId);
            for (const v of p?.votes || []) {
                if (v?.userId) ids.add(v.userId);
            }
        }

        if (ids.size === 0) return;

        try {
            const url = new URL(`${API_BASE}/api/profiles`);
            url.searchParams.set("userIds", Array.from(ids).join(","));
            const res = await fetch(url.toString(), { signal });
            if (!res.ok) return;

            const data = await parseJsonSafe(res);
            const map = {};
            if (Array.isArray(data.profiles)) {
                for (const p of data.profiles) {
                    if (p?.userId && p?.displayName) map[p.userId] = p.displayName;
                }
            } else if (data?.names && typeof data.names === "object") {
                Object.assign(map, data.names);
            }

            if (!signal?.aborted && Object.keys(map).length > 0) {
                setProfileNames((prev) => ({ ...prev, ...map }));
            }
        } catch {
            // Optional endpoint; fallback to userId
        }
    }, []);

    const fetchCourseDetails = useCallback(
        async (signal) => {
            if (!slug) return;
            setLoadingCourse(true);
            setErrorMsg(null);

            try {
                const url = new URL(
                    `${API_BASE}/api/courses/${encodeURIComponent(slug)}`
                );
                if (userId) {
                    url.searchParams.set("userId", userId);
                }

                const res = await fetch(url.toString(), { signal });
                const data = await parseJsonSafe(res);
                if (!res.ok) {
                    throw new Error(data.error || `Failed to load course (${res.status})`);
                }

                if (!signal?.aborted) {
                    setCourse(data.course);
                    setPermissions(
                        data.permissions || {
                            isMember: false,
                            canContribute: false
                        }
                    );
                    resolveContributorNames(data.course, signal);
                }
            } catch (err) {
                if (err?.name === "AbortError") return;
                if (!signal?.aborted) {
                    setErrorMsg(
                        err.message ||
                        (isBg
                            ? "Неуспешно зареждане на курса."
                            : "Could not load course.")
                    );
                }
            } finally {
                if (!signal?.aborted) {
                    setLoadingCourse(false);
                }
            }
        },
        [slug, userId, isBg, resolveContributorNames]
    );

    useEffect(() => {
        if (profileLoading) return;
        const controller = new AbortController();
        fetchCourseDetails(controller.signal);
        return () => controller.abort();
    }, [profileLoading, fetchCourseDetails]);

    // Real-time Socket.io sync for course:subscribe and course:updated
    useEffect(() => {
        if (!slug) return;
        const normalizedSlug = normalizeSlug(slug);

        const subscribeToCourse = () => {
            socket.emit("course:subscribe", { slug: normalizedSlug });
        };

        subscribeToCourse();
        socket.on("connect", subscribeToCourse);

        const handleCourseUpdated = (payload = {}) => {
            if (normalizeSlug(payload.slug) !== normalizedSlug || !payload.course) {
                return;
            }

            const incoming = payload.course;
            const isSelfUpdate = Boolean(
                payload.actorUserId && userId && payload.actorUserId === userId
            );
            const hasOpenModal =
                isQuestionModalOpenRef.current ||
                isTopicModalOpenRef.current ||
                isEditCourseModalOpenRef.current ||
                Boolean(deleteProposalTargetRef.current);

            const stillMember = Boolean(
                userId &&
                Array.isArray(incoming.members) &&
                incoming.members.some((m) => m?.userId === userId)
            );

            setPermissions((prev) => ({
                ...prev,
                isMember: stillMember,
                canContribute: stillMember
            }));

            if (isSelfUpdate) {
                if (payload.reason === "proposal_cancelled") {
                    // Handled by handleCancelOwnProposal toast
                } else if (payload.reason === "proposal_created") {
                    message.success(
                        isBg
                            ? "Предложението беше изпратено за гласуване."
                            : "You have submitted a proposal."
                    );
                } else if (payload.reason === "proposal_voted") {
                    message.success(
                        isBg
                            ? "Вашият глас беше отчетен."
                            : "Your vote has been recorded."
                    );
                } else {
                    message.success(
                        isBg
                            ? "Вие обновихте курса."
                            : "You have updated the course."
                    );
                }
            } else if (hasOpenModal) {
                message.info(
                    isBg
                        ? "Курсът беше обновен от друг участник. Затворете прозореца за новите данни."
                        : "Course updated by a co-owner. Close your open modal to see latest changes."
                );
            }

            if (hasOpenModal) {
                return;
            }

            setCourse((prev) => {
                if (!prev) return incoming;
                return {
                    ...incoming,
                    inviteCode: incoming.inviteCode || prev.inviteCode || ""
                };
            });
            resolveContributorNames(incoming);
        };

        socket.on("course:updated", handleCourseUpdated);

        return () => {
            socket.off("connect", subscribeToCourse);
            socket.off("course:updated", handleCourseUpdated);
            socket.emit("course:unsubscribe", { slug: normalizedSlug });
        };
    }, [slug, userId, isBg, resolveContributorNames]);

    const applyCoursePayload = useCallback(
        (nextCourse) => {
            if (!nextCourse) return;
            setCourse((prev) => ({
                ...nextCourse,
                inviteCode: nextCourse.inviteCode || prev?.inviteCode || ""
            }));
            resolveContributorNames(nextCourse);
        },
        [resolveContributorNames]
    );

    const getUserLabel = useCallback(
        (targetId) => {
            if (!targetId) return isBg ? "Неизвестен" : "Unknown";
            if (userId && targetId === userId) {
                return displayName
                    ? isBg
                        ? `${displayName} (Вие)`
                        : `${displayName} (You)`
                    : isBg
                        ? "Вие"
                        : "You";
            }
            return profileNames[targetId] || targetId;
        },
        [userId, displayName, profileNames, isBg]
    );

    const isMember = Boolean(permissions?.isMember);
    const memberCount = Array.isArray(course?.members)
        ? course.members.length
        : 1;

    const incomingOpenProposals = useMemo(
        () =>
            Array.isArray(course?.proposals)
                ? course.proposals.filter(
                    (p) => p?.status === "open" && p?.proposedBy !== userId
                )
                : [],
        [course, userId]
    );

    const myOpenProposals = useMemo(
        () =>
            Array.isArray(course?.proposals)
                ? course.proposals.filter(
                    (p) => p?.status === "open" && p?.proposedBy === userId
                )
                : [],
        [course, userId]
    );

    const totalOpenCount = incomingOpenProposals.length + myOpenProposals.length;

    const handleCopyInviteLink = async () => {
        if (!course?.inviteCode) return;
        const inviteUrl = `${window.location.origin}/join/${encodeURIComponent(course.inviteCode)}`;
        try {
            await navigator.clipboard.writeText(inviteUrl);
            setCopiedInvite(true);
            message.success(
                isBg
                    ? "Връзката за покана е копирана!"
                    : "Invite link copied!"
            );
            setTimeout(() => setCopiedInvite(false), 2000);
        } catch {
            message.error(
                isBg ? "Неуспешно копиране." : "Failed to copy invite link."
            );
        }
    };

    const handleLeaveCourse = async () => {
        if (!slug || !userId) return;
        setLeavingCourse(true);
        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(slug)}`,
                {
                    method: "DELETE",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ userId })
                }
            );
            const data = await parseJsonSafe(res);
            if (!res.ok) throw new Error(data.error || "Failed to leave course");

            message.success(
                data.deleted
                    ? isBg
                        ? "Напуснахте и изтрихте курса (няма други съсобственици)."
                        : "Left and deleted course (no co-owners remained)."
                    : isBg
                        ? "Напуснахте съвместния курс."
                        : "Left collaborative course."
            );
            navigate("/profile/courses");
        } catch (err) {
            message.error(err.message || "Failed to leave course");
        } finally {
            setLeavingCourse(false);
        }
    };

    // --- Course Info Handlers ---
    const openEditCourseModal = () => {
        courseInfoForm.resetFields();
        courseInfoForm.setFieldsValue({
            title: course?.title || "",
            subject: course?.subject || ""
        });
        setIsEditCourseModalOpen(true);
    };

    const handleSaveCourseInfo = async () => {
        try {
            const values = await courseInfoForm.validateFields();
            if (!slug || !userId) return;

            setSavingCourseInfo(true);
            const title = values.title.trim();
            const subject = values.subject.trim();

            if (memberCount <= 1) {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(slug)}`,
                    {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ userId, title, subject })
                    }
                );
                const data = await parseJsonSafe(res);
                if (!res.ok) throw new Error(data.error || "Failed to update course");

                applyCoursePayload(data.course || data);
            } else {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(slug)}/proposals`,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            userId,
                            type: "edit_course",
                            title,
                            subject
                        })
                    }
                );
                const data = await parseJsonSafe(res);
                if (!res.ok) {
                    throw new Error(data.error || "Failed to propose course update");
                }

                if (data.course) {
                    applyCoursePayload(data.course);
                }
            }

            setIsEditCourseModalOpen(false);
            courseInfoForm.resetFields();
        } catch (err) {
            if (err?.errorFields) return;
            message.error(err.message || "Failed to save course info");
        } finally {
            setSavingCourseInfo(false);
        }
    };

    // --- Topic Handlers ---
    const openCreateTopicModal = () => {
        setEditingTopic(null);
        topicForm.resetFields();
        topicForm.setFieldsValue({ title: "" });
        setIsTopicModalOpen(true);
    };

    const openRenameTopicModal = (topic) => {
        setEditingTopic(topic);
        topicForm.resetFields();
        topicForm.setFieldsValue({ title: topic.title });
        setIsTopicModalOpen(true);
    };

    const handleSaveTopic = async () => {
        try {
            const values = await topicForm.validateFields();
            if (!userId || !slug) return;

            setSavingTopic(true);
            const title = values.title.trim();

            if (editingTopic) {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(slug)}/topics/${encodeURIComponent(editingTopic.id)}`,
                    {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ userId, title })
                    }
                );
                const data = await parseJsonSafe(res);
                if (!res.ok) throw new Error(data.error || "Failed to rename topic");

                applyCoursePayload(data.course);
                setIsTopicModalOpen(false);
                setEditingTopic(null);
                topicForm.resetFields();
            } else {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(slug)}/topics`,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ userId, title, questions: [] })
                    }
                );
                const data = await parseJsonSafe(res);
                if (!res.ok) throw new Error(data.error || "Failed to create topic");

                applyCoursePayload(data.course);
                setIsTopicModalOpen(false);
                setEditingTopic(null);
                topicForm.resetFields();
            }
        } catch (err) {
            if (err?.errorFields) return;
            message.error(err.message || "Failed to save topic");
        } finally {
            setSavingTopic(false);
        }
    };

    const handleDirectDeleteOwnTopic = async (topic) => {
        if (!slug || !userId || !topic?.id) return;
        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(slug)}/topics/${encodeURIComponent(topic.id)}`,
                {
                    method: "DELETE",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ userId })
                }
            );
            const data = await parseJsonSafe(res);
            if (!res.ok) throw new Error(data.error || "Failed to delete topic");

            applyCoursePayload(data.course);
        } catch (err) {
            message.error(err.message || "Failed to delete topic");
        }
    };

    // --- Question Handlers ---
    const openCreateQuestionModal = (topicId) => {
        setQuestionModalMode("create");
        setQuestionTargetTopicId(topicId);
        setEditingQuestion(null);
        questionForm.resetFields();
        questionForm.setFieldsValue(createEmptyQuestionFormValues());
        setIsQuestionModalOpen(true);
    };

    const openEditOrProposeQuestionModal = (topicId, question) => {
        const isOwnQuestion = !question?.createdBy || question.createdBy === userId;
        setQuestionModalMode(isOwnQuestion ? "edit" : "propose");
        setQuestionTargetTopicId(topicId);
        setEditingQuestion(question);
        questionForm.resetFields();
        questionForm.setFieldsValue({
            ...questionToFormValues(question),
            reason: ""
        });
        setIsQuestionModalOpen(true);
    };

    const handleSaveQuestion = async () => {
        try {
            const values = await questionForm.validateFields();
            if (!userId || !slug || !questionTargetTopicId) return;

            const correctIndex = Number(values.correctIndex ?? 0);
            const formattedOptions = (values.options || []).map((opt, idx) => ({
                id: opt?.id || `opt-${idx + 1}`,
                text: (opt?.text || "").trim(),
                isCorrect: idx === correctIndex,
                explanation: (opt?.explanation || "").trim()
            }));

            const questionPayload = {
                ...(editingQuestion?.id ? { id: editingQuestion.id } : {}),
                question: values.question.trim(),
                options: formattedOptions
            };

            setSavingQuestion(true);

            if (questionModalMode === "create") {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(slug)}/topics/${encodeURIComponent(questionTargetTopicId)}/questions`,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            userId,
                            question: questionPayload
                        })
                    }
                );
                const data = await parseJsonSafe(res);
                if (!res.ok) throw new Error(data.error || "Failed to add question");

                applyCoursePayload(data.course);
            } else if (questionModalMode === "edit") {
                const topic = (course?.topics || []).find(
                    (t) => t.id === questionTargetTopicId
                );
                const nextQuestions = (topic?.questions || []).map((q) =>
                    q.id === editingQuestion.id ? { ...q, ...questionPayload } : q
                );

                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(slug)}/topics/${encodeURIComponent(questionTargetTopicId)}`,
                    {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            userId,
                            questions: nextQuestions
                        })
                    }
                );
                const data = await parseJsonSafe(res);
                if (!res.ok) throw new Error(data.error || "Failed to update question");

                applyCoursePayload(data.course);
            } else if (questionModalMode === "propose") {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(slug)}/proposals`,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            userId,
                            type: "edit_question",
                            topicId: questionTargetTopicId,
                            questionId: editingQuestion.id,
                            proposedQuestion: questionPayload,
                            reason: (values.reason || "").trim()
                        })
                    }
                );
                const data = await parseJsonSafe(res);
                if (!res.ok) {
                    throw new Error(data.error || "Failed to submit edit proposal");
                }

                applyCoursePayload(data.course);
            }

            setIsQuestionModalOpen(false);
            setEditingQuestion(null);
            setQuestionTargetTopicId(null);
            questionForm.resetFields();
        } catch (err) {
            if (err?.errorFields) return;
            message.error(err.message || "Failed to save question");
        } finally {
            setSavingQuestion(false);
        }
    };

    const handleDirectDeleteOwnQuestion = async (topicId, questionId) => {
        if (!slug || !userId || !topicId || !questionId) return;
        const topic = (course?.topics || []).find((t) => t.id === topicId);
        if (!topic) return;

        const remainingQuestions = (topic.questions || []).filter(
            (q) => q.id !== questionId
        );

        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(slug)}/topics/${encodeURIComponent(topicId)}`,
                {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        userId,
                        questions: remainingQuestions
                    })
                }
            );
            const data = await parseJsonSafe(res);
            if (!res.ok) throw new Error(data.error || "Failed to delete question");

            applyCoursePayload(data.course);
        } catch (err) {
            message.error(err.message || "Failed to delete question");
        }
    };

    const handleSubmitDeleteProposal = async () => {
        if (!deleteProposalTarget || !slug || !userId) return;

        setSubmittingProposal(true);
        try {
            const isQuestion = deleteProposalTarget.kind === "question";
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(slug)}/proposals`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        userId,
                        type: isQuestion ? "delete_question" : "delete_topic",
                        topicId: deleteProposalTarget.topicId,
                        ...(isQuestion
                            ? { questionId: deleteProposalTarget.questionId }
                            : {}),
                        reason: proposalReason.trim()
                    })
                }
            );
            const data = await parseJsonSafe(res);
            if (!res.ok) {
                throw new Error(data.error || "Failed to submit deletion proposal");
            }

            applyCoursePayload(data.course);
            setDeleteProposalTarget(null);
            setProposalReason("");
        } catch (err) {
            message.error(err.message || "Failed to submit deletion proposal");
        } finally {
            setSubmittingProposal(false);
        }
    };

    // Direct cancel without a confirmation modal
    const handleCancelOwnProposal = async (proposalId) => {
        if (!proposalId || !slug || !userId) return;

        setCancellingProposalId(proposalId);
        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(slug)}/proposals/${encodeURIComponent(proposalId)}`,
                {
                    method: "DELETE",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ userId })
                }
            );
            const data = await parseJsonSafe(res);
            if (!res.ok) {
                throw new Error(
                    data.error ||
                    (isBg
                        ? "Неуспешно отменяне на предложението."
                        : "Failed to cancel proposal.")
                );
            }

            if (data.course) {
                applyCoursePayload(data.course);
            } else {
                setCourse((prev) => {
                    if (!prev) return prev;
                    return {
                        ...prev,
                        proposals: (prev.proposals || []).filter(
                            (p) => p.id !== proposalId
                        )
                    };
                });
            }

            message.success(
                isBg
                    ? "Предложението беше отменено."
                    : "Proposal cancelled."
            );
        } catch (err) {
            message.error(
                err.message ||
                (isBg
                    ? "Грешка при отменяне на предложението."
                    : "Could not cancel proposal.")
            );
        } finally {
            setCancellingProposalId(null);
        }
    };

    const handleVoteProposal = async (proposalId, choice) => {
        if (!slug || !userId || !proposalId) return;
        const key = `${proposalId}:${choice}`;
        setVotingKey(key);

        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(slug)}/proposals/${encodeURIComponent(proposalId)}/vote`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ userId, choice })
                }
            );
            const data = await parseJsonSafe(res);
            if (!res.ok) throw new Error(data.error || "Failed to record vote");

            applyCoursePayload(data.course);
        } catch (err) {
            message.error(err.message || "Failed to submit vote");
        } finally {
            setVotingKey(null);
        }
    };

    if (profileLoading || loadingCourse) {
        return (
            <div style={{ padding: 56, textAlign: "center" }}>
                <Spin size="large" />
            </div>
        );
    }

    if (errorMsg || !course) {
        return (
            <div
                style={{
                    maxWidth: 820,
                    margin: "0 auto",
                    padding: "32px 16px"
                }}
            >
                <Button
                    type="text"
                    icon={<ArrowLeftOutlined />}
                    onClick={() => navigate("/profile/courses")}
                    style={{ marginBottom: 16, paddingInline: 0 }}
                >
                    {isBg
                        ? "Обратно към моите курсове"
                        : "Back to My Courses"}
                </Button>
                <Alert
                    type="error"
                    showIcon
                    message={isBg ? "Грешка" : "Unable to Load Course"}
                    description={errorMsg || "Course not found."}
                />
            </div>
        );
    }

    const topics = Array.isArray(course.topics) ? course.topics : [];

    return (
        <div
            style={{
                maxWidth: 980,
                width: "100%",
                margin: "0 auto",
                padding: "24px 16px 56px",
                overflowX: "clip"
            }}
        >
            <CourseTopBar
                isBg={isBg}
                isMember={isMember}
                inviteCode={course.inviteCode}
                copiedInvite={copiedInvite}
                memberCount={memberCount}
                leavingCourse={leavingCourse}
                onBack={() => navigate("/profile/courses")}
                onCopyInviteLink={handleCopyInviteLink}
                onLeaveCourse={handleLeaveCourse}
            />

            <CourseHeaderCard
                course={course}
                isMember={isMember}
                isBg={isBg}
                memberCount={memberCount}
                getUserLabel={getUserLabel}
                onOpenCreateTopic={openCreateTopicModal}
                onOpenEditCourse={openEditCourseModal}
            />

            {isMember && totalOpenCount > 0 && (
                <ProposalsSection
                    topics={topics}
                    myOpenProposals={myOpenProposals}
                    incomingOpenProposals={incomingOpenProposals}
                    userId={userId}
                    isBg={isBg}
                    votingKey={votingKey}
                    cancellingProposalId={cancellingProposalId}
                    getUserLabel={getUserLabel}
                    onCancelProposal={handleCancelOwnProposal}
                    onVoteProposal={handleVoteProposal}
                />
            )}

            <TopicsSection
                topics={topics}
                userId={userId}
                isMember={isMember}
                isBg={isBg}
                getUserLabel={getUserLabel}
                onOpenCreateTopic={openCreateTopicModal}
                onOpenRenameTopic={openRenameTopicModal}
                onDeleteOwnTopic={handleDirectDeleteOwnTopic}
                onOpenDeleteTopicProposal={(topic) => {
                    setProposalReason("");
                    setDeleteProposalTarget({
                        kind: "topic",
                        topicId: topic.id,
                        label: topic.title
                    });
                }}
                onOpenCreateQuestion={openCreateQuestionModal}
                onOpenEditOrProposeQuestion={openEditOrProposeQuestionModal}
                onDeleteOwnQuestion={handleDirectDeleteOwnQuestion}
                onOpenDeleteQuestionProposal={(topicId, q) => {
                    setProposalReason("");
                    setDeleteProposalTarget({
                        kind: "question",
                        topicId,
                        questionId: q.id,
                        label: q.question
                    });
                }}
            />

            <Modal
                open={isEditCourseModalOpen}
                style={{ maxWidth: "calc(100vw - 24px)" }}
                title={
                    memberCount <= 1
                        ? isBg
                            ? "Редактиране на курса"
                            : "Edit Course Info"
                        : isBg
                            ? "Предложи промяна на курса (Гласуване)"
                            : "Propose Course Update (Majority Vote)"
                }
                okText={
                    memberCount <= 1
                        ? isBg
                            ? "Запази"
                            : "Save"
                        : isBg
                            ? "Пусни за гласуване"
                            : "Propose Update"
                }
                cancelText={isBg ? "Отказ" : "Cancel"}
                confirmLoading={savingCourseInfo}
                onOk={handleSaveCourseInfo}
                onCancel={() => {
                    setIsEditCourseModalOpen(false);
                    courseInfoForm.resetFields();
                }}
                destroyOnHidden
            >
                <Form
                    form={courseInfoForm}
                    layout="vertical"
                    style={{ marginTop: 12 }}
                >
                    {memberCount > 1 && (
                        <Alert
                            type="info"
                            showIcon
                            style={{ marginBottom: 14 }}
                            message={
                                isBg
                                    ? "Курсът има няколко съсобственици. Промяната на заглавието или предмета изисква одобрение с мнозинство."
                                    : "This course has multiple co-owners. Renaming or changing the subject requires a majority vote."
                            }
                        />
                    )}

                    <Form.Item
                        name="title"
                        label={isBg ? "Заглавие на курса" : "Course Title"}
                        rules={[
                            {
                                required: true,
                                message: isBg
                                    ? "Въведете заглавие"
                                    : "Please enter a course title"
                            }
                        ]}
                    >
                        <Input
                            placeholder={
                                isBg
                                    ? "напр. Основи на уеб разработката"
                                    : "e.g., Web Development Fundamentals"
                            }
                        />
                    </Form.Item>

                    <Form.Item
                        name="subject"
                        label={isBg ? "Предмет / Категория" : "Subject"}
                        rules={[
                            {
                                required: true,
                                message: isBg
                                    ? "Въведете предмет"
                                    : "Please enter a subject"
                            }
                        ]}
                    >
                        <Input
                            placeholder={
                                isBg
                                    ? "напр. Информатика"
                                    : "e.g., Computer Science"
                            }
                        />
                    </Form.Item>
                </Form>
            </Modal>

            <TopicModal
                open={isTopicModalOpen}
                editingTopic={editingTopic}
                isBg={isBg}
                saving={savingTopic}
                form={topicForm}
                onOk={handleSaveTopic}
                onCancel={() => {
                    setIsTopicModalOpen(false);
                    setEditingTopic(null);
                    topicForm.resetFields();
                }}
            />

            <QuestionModal
                open={isQuestionModalOpen}
                mode={questionModalMode}
                isBg={isBg}
                saving={savingQuestion}
                form={questionForm}
                initialValues={createEmptyQuestionFormValues()}
                onOk={handleSaveQuestion}
                onCancel={() => {
                    setIsQuestionModalOpen(false);
                    setEditingQuestion(null);
                    setQuestionTargetTopicId(null);
                    questionForm.resetFields();
                }}
            />

            <DeleteProposalModal
                target={deleteProposalTarget}
                reason={proposalReason}
                isBg={isBg}
                submitting={submittingProposal}
                onChangeReason={setProposalReason}
                onOk={handleSubmitDeleteProposal}
                onCancel={() => {
                    setDeleteProposalTarget(null);
                    setProposalReason("");
                }}
            />
        </div>
    );
}