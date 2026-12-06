import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
    Alert,
    Badge,
    Button,
    Card,
    Collapse,
    Divider,
    Empty,
    Form,
    Input,
    List,
    Modal,
    Popconfirm,
    Radio,
    Space,
    Spin,
    Tag,
    Typography,
    message
} from "antd";
import {
    ArrowLeftOutlined,
    AuditOutlined,
    CheckCircleTwoTone,
    CheckOutlined,
    CloseOutlined,
    DeleteOutlined,
    EditOutlined,
    ExclamationCircleOutlined,
    LinkOutlined,
    LogoutOutlined,
    MinusCircleOutlined,
    PlusOutlined,
    TeamOutlined,
    UserAddOutlined
} from "@ant-design/icons";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";
import { socket } from "../socket";

const { Title, Text } = Typography;
const { TextArea } = Input;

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
    const deleteProposalTargetRef = useRef(deleteProposalTarget);

    useEffect(() => {
        isQuestionModalOpenRef.current = isQuestionModalOpen;
    }, [isQuestionModalOpen]);

    useEffect(() => {
        isTopicModalOpenRef.current = isTopicModalOpen;
    }, [isTopicModalOpen]);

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

    const renderQuestionEditDiff = (proposal, targetTopic) => {
        const nextQ = proposal.proposedQuestion;
        if (!nextQ) return null;

        const existingQ =
            (Array.isArray(targetTopic?.questions)
                ? targetTopic.questions.find(
                    (q) =>
                        q.id === proposal.questionId ||
                        q.id === nextQ.id
                )
                : null) || null;

        const oldPrompt = existingQ?.question || "";
        const newPrompt = nextQ.question || "";
        const promptChanged = existingQ ? oldPrompt !== newPrompt : Boolean(newPrompt);

        const oldOpts = Array.isArray(existingQ?.options) ? existingQ.options : [];
        const newOpts = Array.isArray(nextQ.options) ? nextQ.options : [];
        const maxLen = Math.max(oldOpts.length, newOpts.length);

        const optionChanges = [];
        for (let i = 0; i < maxLen; i += 1) {
            const o = oldOpts[i];
            const n = newOpts[i];
            if (!o && n) {
                optionChanges.push({
                    index: i,
                    type: "added",
                    newText: n.text,
                    newCorrect: Boolean(n.isCorrect),
                    newExplanation: n.explanation || ""
                });
            } else if (o && !n) {
                optionChanges.push({
                    index: i,
                    type: "removed",
                    oldText: o.text,
                    oldCorrect: Boolean(o.isCorrect)
                });
            } else if (o && n) {
                const textChanged = (o.text || "") !== (n.text || "");
                const correctChanged = Boolean(o.isCorrect) !== Boolean(n.isCorrect);
                const explanationChanged = (o.explanation || "") !== (n.explanation || "");

                if (textChanged || correctChanged || explanationChanged) {
                    optionChanges.push({
                        index: i,
                        type: "modified",
                        textChanged,
                        correctChanged,
                        explanationChanged,
                        oldText: o.text,
                        newText: n.text,
                        oldCorrect: Boolean(o.isCorrect),
                        newCorrect: Boolean(n.isCorrect),
                        oldExplanation: o.explanation || "",
                        newExplanation: n.explanation || ""
                    });
                }
            }
        }

        return (
            <div
                style={{
                    marginTop: 8,
                    padding: "8px 12px",
                    borderRadius: 6,
                    background: "#fafafa",
                    border: "1px solid #f0f0f0"
                }}
            >
                {existingQ ? (
                    <>
                        {promptChanged ? (
                            <div style={{ marginBottom: 6 }}>
                                <Text type="secondary" style={{ fontSize: 12 }}>
                                    {isBg ? "Въпрос:" : "Prompt:"}
                                </Text>
                                <div>
                                    <Text delete type="secondary" style={{ fontSize: 12 }}>
                                        {oldPrompt}
                                    </Text>
                                </div>
                                <div>
                                    <Text strong style={{ color: "#389e0d" }}>
                                        {newPrompt}
                                    </Text>
                                </div>
                            </div>
                        ) : (
                            <div style={{ marginBottom: 6 }}>
                                <Text type="secondary" style={{ fontSize: 12 }}>
                                    {isBg ? "Въпрос (без промяна):" : "Prompt (unchanged):"}{" "}
                                </Text>
                                <Text>{newPrompt}</Text>
                            </div>
                        )}

                        {optionChanges.length === 0 ? (
                            <Text type="secondary" style={{ fontSize: 12 }}>
                                {isBg
                                    ? "Няма промени по отговорите."
                                    : "No changes to answer options."}
                            </Text>
                        ) : (
                            <Space direction="vertical" size={4} style={{ width: "100%" }}>
                                {optionChanges.map((ch) => (
                                    <div key={ch.index} style={{ fontSize: 12 }}>
                                        <Tag
                                            color={
                                                ch.type === "added"
                                                    ? "green"
                                                    : ch.type === "removed"
                                                        ? "red"
                                                        : ch.correctChanged && !ch.textChanged
                                                            ? "gold"
                                                            : "blue"
                                            }
                                        >
                                            {isBg
                                                ? `Опция ${ch.index + 1}`
                                                : `Option ${ch.index + 1}`}
                                        </Tag>
                                        {ch.type === "added" && (
                                            <Text strong style={{ color: "#389e0d" }}>
                                                + {ch.newText}
                                                {ch.newCorrect
                                                    ? isBg
                                                        ? " (верен)"
                                                        : " (correct)"
                                                    : ""}
                                                {ch.newExplanation
                                                    ? ` — ${ch.newExplanation}`
                                                    : ""}
                                            </Text>
                                        )}
                                        {ch.type === "removed" && (
                                            <Text delete type="secondary">
                                                - {ch.oldText}
                                            </Text>
                                        )}
                                        {ch.type === "modified" && (
                                            <span>
                                                {ch.textChanged ? (
                                                    <>
                                                        <Text delete type="secondary">
                                                            {ch.oldText}
                                                            {ch.oldCorrect ? " ✓" : ""}
                                                        </Text>
                                                        {" → "}
                                                        <Text strong style={{ color: "#1677ff" }}>
                                                            {ch.newText}
                                                            {ch.newCorrect
                                                                ? isBg
                                                                    ? " (верен)"
                                                                    : " (correct)"
                                                                : ""}
                                                        </Text>
                                                    </>
                                                ) : (
                                                    <Text strong>{ch.newText}</Text>
                                                )}

                                                {ch.correctChanged && (
                                                    <Tag
                                                        color={ch.newCorrect ? "green" : "default"}
                                                        style={{ marginLeft: 6 }}
                                                    >
                                                        {ch.newCorrect
                                                            ? isBg
                                                                ? "Маркиран като верен"
                                                                : "Marked as correct"
                                                            : isBg
                                                                ? "Вече не е верен"
                                                                : "Unmarked as correct"}
                                                    </Tag>
                                                )}

                                                {ch.explanationChanged && (
                                                    <div style={{ paddingLeft: 12, marginTop: 2 }}>
                                                        <Text type="secondary" style={{ fontSize: 11 }}>
                                                            {isBg ? "Обяснение:" : "Explanation:"}{" "}
                                                        </Text>
                                                        {ch.oldExplanation && (
                                                            <>
                                                                <Text delete type="secondary" style={{ fontSize: 11 }}>
                                                                    {ch.oldExplanation}
                                                                </Text>
                                                                {" → "}
                                                            </>
                                                        )}
                                                        <Text style={{ fontSize: 11 }}>
                                                            {ch.newExplanation || (isBg ? "(премахнато)" : "(removed)")}
                                                        </Text>
                                                    </div>
                                                )}
                                            </span>
                                        )}
                                    </div>
                                ))}
                            </Space>
                        )}
                    </>
                ) : (
                    <Space direction="vertical" size={4} style={{ width: "100%" }}>
                        <Text strong>{newPrompt}</Text>
                        {newOpts.map((opt, idx) => (
                            <Text
                                key={opt.id || idx}
                                strong={Boolean(opt.isCorrect)}
                                type={opt.isCorrect ? undefined : "secondary"}
                                style={{ fontSize: 12 }}
                            >
                                {idx + 1}. {opt.text}{" "}
                                {opt.isCorrect
                                    ? isBg
                                        ? "(верен)"
                                        : "(correct)"
                                    : ""}
                            </Text>
                        ))}
                    </Space>
                )}
            </div>
        );
    };

    const renderProposalBody = (proposal) => {
        const proposer = getUserLabel(proposal.proposedBy);
        const targetTopic = (course?.topics || []).find(
            (t) => t.id === proposal.topicId
        );

        switch (proposal.type) {
            case "join_course": {
                const applicant = getUserLabel(proposal.targetUserId);
                return (
                    <div>
                        <Tag color="cyan">
                            {isBg ? "Заявка за присъединяване" : "Join Request"}
                        </Tag>
                        <Text strong>{applicant}</Text>{" "}
                        <Text type="secondary">
                            {isBg
                                ? "иска да стане съсобственик в курса."
                                : "wants to join as a co-owner."}
                        </Text>
                    </div>
                );
            }

            case "edit_question":
                return (
                    <div>
                        <Tag color="gold">
                            {isBg ? "Редакция на въпрос" : "Edit Question"}
                        </Tag>
                        <Text strong>{proposer}</Text>{" "}
                        <Text type="secondary">
                            {isBg
                                ? `предлага промени по въпрос в „${targetTopic?.title || "тема"}“:`
                                : `proposes changes to a question in "${targetTopic?.title || "topic"}":`}
                        </Text>
                        {renderQuestionEditDiff(proposal, targetTopic)}
                    </div>
                );

            case "delete_question":
                return (
                    <div>
                        <Tag color="red">
                            {isBg ? "Изтриване на въпрос" : "Delete Question"}
                        </Tag>
                        <Text strong>{proposer}</Text>{" "}
                        <Text type="secondary">
                            {isBg
                                ? `предлага изтриване на въпрос от „${targetTopic?.title || "тема"}“.`
                                : `proposes deleting a question from "${targetTopic?.title || "topic"}".`}
                        </Text>
                    </div>
                );

            case "delete_topic":
                return (
                    <div>
                        <Tag color="red">
                            {isBg ? "Изтриване на тема" : "Delete Topic"}
                        </Tag>
                        <Text strong>{proposer}</Text>{" "}
                        <Text type="secondary">
                            {isBg
                                ? `предлага изтриване на тема „${targetTopic?.title || proposal.topicId}“.`
                                : `proposes deleting topic "${targetTopic?.title || proposal.topicId}".`}
                        </Text>
                    </div>
                );

            case "edit_course":
                return (
                    <div>
                        <Tag color="blue">
                            {isBg ? "Промяна на курса" : "Update Course Info"}
                        </Tag>
                        <Text strong>{proposer}</Text>{" "}
                        <Text type="secondary">
                            {isBg
                                ? "предлага промяна на информацията за курса:"
                                : "proposes updating course info:"}
                        </Text>
                        <div style={{ marginTop: 4 }}>
                            {proposal.proposedCourseMeta?.title && (
                                <div>
                                    <Text strong>
                                        {isBg ? "Заглавие:" : "Title:"}{" "}
                                    </Text>
                                    <Text>{proposal.proposedCourseMeta.title}</Text>
                                </div>
                            )}
                            {proposal.proposedCourseMeta?.subject && (
                                <div>
                                    <Text strong>
                                        {isBg ? "Предмет:" : "Subject:"}{" "}
                                    </Text>
                                    <Text>{proposal.proposedCourseMeta.subject}</Text>
                                </div>
                            )}
                        </div>
                    </div>
                );

            default:
                return null;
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
    const totalOpenCount = incomingOpenProposals.length + myOpenProposals.length;

    return (
        <div
            style={{
                maxWidth: 980,
                width: "100%",
                margin: "0 auto",
                padding: "24px 16px 56px"
            }}
        >
            {/* Top Navigation */}
            <div
                style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 12,
                    marginBottom: 16
                }}
            >
                <Button
                    type="text"
                    icon={<ArrowLeftOutlined />}
                    onClick={() => navigate("/profile/courses")}
                    style={{ paddingInline: 0 }}
                >
                    {isBg
                        ? "Обратно към моите курсове"
                        : "Back to My Courses"}
                </Button>

                <Space wrap>
                    {isMember && course.inviteCode && (
                        <Button
                            icon={
                                copiedInvite ? (
                                    <CheckOutlined style={{ color: "#52c41a" }} />
                                ) : (
                                    <LinkOutlined />
                                )
                            }
                            onClick={handleCopyInviteLink}
                        >
                            {copiedInvite
                                ? isBg
                                    ? "Копирано!"
                                    : "Link Copied!"
                                : isBg
                                    ? `Копирай покана (${course.inviteCode})`
                                    : `Copy Invite (${course.inviteCode})`}
                        </Button>
                    )}

                    {isMember && (
                        <Popconfirm
                            title={
                                memberCount <= 1
                                    ? isBg
                                        ? "Напускане и изтриване на курса?"
                                        : "Leave and delete this course?"
                                    : isBg
                                        ? "Напускане на курса?"
                                        : "Leave this course?"
                            }
                            description={
                                memberCount <= 1
                                    ? isBg
                                        ? "Вие сте единственият съсобственик — курсът ще бъде изтрит."
                                        : "You are the only co-owner — the course will be deleted."
                                    : isBg
                                        ? "Ще загубите достъп за редакция и гласуване."
                                        : "You will no longer be able to edit or vote in this course."
                            }
                            okText={isBg ? "Напусни" : "Leave"}
                            cancelText={isBg ? "Отказ" : "Cancel"}
                            okButtonProps={{ danger: true }}
                            onConfirm={handleLeaveCourse}
                        >
                            <Button
                                danger
                                icon={<LogoutOutlined />}
                                loading={leavingCourse}
                            >
                                {isBg ? "Напусни курса" : "Leave Course"}
                            </Button>
                        </Popconfirm>
                    )}
                </Space>
            </div>

            {/* Course Header Card */}
            <Card style={{ marginBottom: 24 }}>
                <div
                    style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        flexWrap: "wrap",
                        gap: 16
                    }}
                >
                    <div>
                        <Space wrap align="center">
                            <Title level={3} style={{ margin: 0 }}>
                                {course.title}
                            </Title>
                            <Tag color="geekblue">{course.subject}</Tag>
                        </Space>
                        <div style={{ marginTop: 6 }}>
                            <Text type="secondary" style={{ fontSize: 12 }}>
                                /{course.slug}
                            </Text>
                        </div>

                        <div style={{ marginTop: 12 }}>
                            <Space size={[6, 6]} wrap align="center">
                                <TeamOutlined style={{ color: "#722ed1" }} />
                                <Text type="secondary" style={{ fontSize: 12 }}>
                                    {isBg ? "Съсобственици:" : "Co-owners:"}
                                </Text>
                                {(course.members || []).map((m) => (
                                    <Tag key={m.userId} color="purple">
                                        {getUserLabel(m.userId)}
                                    </Tag>
                                ))}
                            </Space>
                        </div>
                    </div>

                    {isMember && (
                        <Button
                            type="primary"
                            icon={<PlusOutlined />}
                            onClick={openCreateTopicModal}
                        >
                            {isBg ? "Нова тема" : "New Topic"}
                        </Button>
                    )}
                </div>
            </Card>

            {/* Open Proposals & Majority Voting Section */}
            {isMember && (
                <Card
                    style={{ marginBottom: 24 }}
                    title={
                        <Space size={8}>
                            <AuditOutlined />
                            <span>
                                {isBg
                                    ? "Отворени предложения за гласуване"
                                    : "Open Proposals (Majority Vote)"}
                            </span>
                            <Badge count={totalOpenCount} size="small" />
                        </Space>
                    }
                >
                    {totalOpenCount === 0 ? (
                        <Empty
                            image={Empty.PRESENTED_IMAGE_SIMPLE}
                            description={
                                isBg
                                    ? "Няма отворени предложения в момента."
                                    : "No open proposals right now."
                            }
                        />
                    ) : (
                        <>
                            {myOpenProposals.length > 0 && (
                                <div style={{ marginBottom: 20 }}>
                                    <Text
                                        strong
                                        style={{ display: "block", marginBottom: 10 }}
                                    >
                                        {isBg
                                            ? `Вашите отворени предложения (${myOpenProposals.length})`
                                            : `Your Open Proposals (${myOpenProposals.length})`}
                                    </Text>

                                    <Space
                                        direction="vertical"
                                        style={{ width: "100%" }}
                                        size="small"
                                    >
                                        {myOpenProposals.map((proposal) => (
                                            <Card key={proposal.id} size="small">
                                                <div
                                                    style={{
                                                        display: "flex",
                                                        justifyContent: "space-between",
                                                        alignItems: "flex-start",
                                                        gap: 12,
                                                        flexWrap: "wrap"
                                                    }}
                                                >
                                                    <div style={{ flex: 1, minWidth: 220 }}>
                                                        {renderProposalBody(proposal)}
                                                        {proposal.reason && (
                                                            <div style={{ marginTop: 4 }}>
                                                                <Text
                                                                    type="secondary"
                                                                    style={{ fontSize: 12 }}
                                                                >
                                                                    {isBg
                                                                        ? "Причина:"
                                                                        : "Reason:"}{" "}
                                                                    {proposal.reason}
                                                                </Text>
                                                            </div>
                                                        )}
                                                        <Space
                                                            size={6}
                                                            style={{ marginTop: 8 }}
                                                        >
                                                            <Tag color="green">
                                                                {isBg ? "За:" : "Yes:"}{" "}
                                                                {proposal.yesCount}
                                                            </Tag>
                                                            <Tag color="volcano">
                                                                {isBg
                                                                    ? "Против:"
                                                                    : "No:"}{" "}
                                                                {proposal.noCount}
                                                            </Tag>
                                                            <Text
                                                                type="secondary"
                                                                style={{ fontSize: 12 }}
                                                            >
                                                                {isBg
                                                                    ? `Нужни са ${proposal.requiredYes} „За“`
                                                                    : `Needs ${proposal.requiredYes} Yes`}
                                                            </Text>
                                                        </Space>
                                                    </div>

                                                    <Button
                                                        danger
                                                        size="small"
                                                        icon={<CloseOutlined />}
                                                        loading={
                                                            cancellingProposalId ===
                                                            proposal.id
                                                        }
                                                        disabled={Boolean(
                                                            cancellingProposalId
                                                        )}
                                                        onClick={() =>
                                                            handleCancelOwnProposal(
                                                                proposal.id
                                                            )
                                                        }
                                                    >
                                                        {isBg ? "Отмени" : "Cancel"}
                                                    </Button>
                                                </div>
                                            </Card>
                                        ))}
                                    </Space>

                                    {incomingOpenProposals.length > 0 && (
                                        <Divider style={{ margin: "16px 0" }} />
                                    )}
                                </div>
                            )}

                            {incomingOpenProposals.length > 0 && (
                                <Space
                                    direction="vertical"
                                    style={{ width: "100%" }}
                                    size="middle"
                                >
                                    {myOpenProposals.length > 0 && (
                                        <Text strong>
                                            {isBg
                                                ? `Предложения от съсобственици (${incomingOpenProposals.length})`
                                                : `Co-Owner Proposals to Vote On (${incomingOpenProposals.length})`}
                                        </Text>
                                    )}

                                    {incomingOpenProposals.map((proposal) => {
                                        const myVote = Array.isArray(proposal.votes)
                                            ? proposal.votes.find(
                                                (v) => v.userId === userId
                                            )?.choice || null
                                            : null;
                                        const yesKey = `${proposal.id}:yes`;
                                        const noKey = `${proposal.id}:no`;

                                        return (
                                            <Card key={proposal.id} size="small">
                                                {renderProposalBody(proposal)}

                                                {proposal.reason && (
                                                    <div style={{ marginTop: 6 }}>
                                                        <Text
                                                            type="secondary"
                                                            style={{ fontSize: 12 }}
                                                        >
                                                            {isBg
                                                                ? "Причина:"
                                                                : "Reason:"}{" "}
                                                            {proposal.reason}
                                                        </Text>
                                                    </div>
                                                )}

                                                <Divider style={{ margin: "10px 0" }} />

                                                <div
                                                    style={{
                                                        display: "flex",
                                                        justifyContent: "space-between",
                                                        alignItems: "center",
                                                        flexWrap: "wrap",
                                                        gap: 8
                                                    }}
                                                >
                                                    <Space size={6} wrap>
                                                        <Tag color="green">
                                                            {isBg ? "За:" : "Yes:"}{" "}
                                                            {proposal.yesCount}
                                                        </Tag>
                                                        <Tag color="volcano">
                                                            {isBg
                                                                ? "Против:"
                                                                : "No:"}{" "}
                                                            {proposal.noCount}
                                                        </Tag>
                                                        <Text
                                                            type="secondary"
                                                            style={{ fontSize: 12 }}
                                                        >
                                                            {isBg
                                                                ? `Нужни са ${proposal.requiredYes} „За“`
                                                                : `Needs ${proposal.requiredYes} Yes`}
                                                        </Text>
                                                    </Space>

                                                    <Space size="small">
                                                        <Button
                                                            size="small"
                                                            type={
                                                                myVote === "yes"
                                                                    ? "primary"
                                                                    : "default"
                                                            }
                                                            icon={<CheckOutlined />}
                                                            loading={
                                                                votingKey === yesKey
                                                            }
                                                            disabled={Boolean(votingKey)}
                                                            onClick={() =>
                                                                handleVoteProposal(
                                                                    proposal.id,
                                                                    "yes"
                                                                )
                                                            }
                                                        >
                                                            {isBg
                                                                ? "За"
                                                                : "Vote Yes"}
                                                        </Button>
                                                        <Button
                                                            size="small"
                                                            danger={myVote === "no"}
                                                            type={
                                                                myVote === "no"
                                                                    ? "primary"
                                                                    : "default"
                                                            }
                                                            icon={<CloseOutlined />}
                                                            loading={
                                                                votingKey === noKey
                                                            }
                                                            disabled={Boolean(votingKey)}
                                                            onClick={() =>
                                                                handleVoteProposal(
                                                                    proposal.id,
                                                                    "no"
                                                                )
                                                            }
                                                        >
                                                            {isBg
                                                                ? "Против"
                                                                : "Vote No"}
                                                        </Button>
                                                    </Space>
                                                </div>
                                            </Card>
                                        );
                                    })}
                                </Space>
                            )}
                        </>
                    )}
                </Card>
            )}

            {/* Topics & Questions */}
            <Card
                title={
                    <Space size={8}>
                        <span>{isBg ? "Теми и въпроси" : "Topics & Questions"}</span>
                        <Tag style={{ margin: 0 }}>{topics.length}</Tag>
                    </Space>
                }
            >
                {topics.length === 0 ? (
                    <Empty
                        description={
                            isBg
                                ? "Все още няма добавени теми."
                                : "No topics in this course yet."
                        }
                    >
                        {isMember && (
                            <Button
                                type="primary"
                                icon={<PlusOutlined />}
                                onClick={openCreateTopicModal}
                            >
                                {isBg ? "Добави първа тема" : "Add First Topic"}
                            </Button>
                        )}
                    </Empty>
                ) : (
                    <Collapse
                        defaultActiveKey={topics.map((t) => t.id)}
                        items={topics.map((topic) => {
                            const questions = Array.isArray(topic.questions)
                                ? topic.questions
                                : [];
                            const isOwnTopic =
                                !topic.createdBy || topic.createdBy === userId;

                            return {
                                key: topic.id,
                                label: (
                                    <Space wrap>
                                        <Text strong>{topic.title}</Text>
                                        <Tag>
                                            {questions.length}{" "}
                                            {isBg
                                                ? questions.length === 1
                                                    ? "въпрос"
                                                    : "въпроса"
                                                : questions.length === 1
                                                    ? "question"
                                                    : "questions"}
                                        </Tag>
                                        {topic.createdBy && (
                                            <Text
                                                type="secondary"
                                                style={{ fontSize: 12 }}
                                            >
                                                · {getUserLabel(topic.createdBy)}
                                            </Text>
                                        )}
                                    </Space>
                                ),
                                extra: isMember ? (
                                    <Space
                                        size="small"
                                        onClick={(e) => e.stopPropagation()}
                                    >
                                        <Button
                                            size="small"
                                            type="primary"
                                            ghost
                                            icon={<PlusOutlined />}
                                            onClick={() =>
                                                openCreateQuestionModal(topic.id)
                                            }
                                        >
                                            {isBg ? "Въпрос" : "Add Question"}
                                        </Button>

                                        {isOwnTopic && (
                                            <Button
                                                size="small"
                                                icon={<EditOutlined />}
                                                onClick={() =>
                                                    openRenameTopicModal(topic)
                                                }
                                            >
                                                {isBg ? "Преименувай" : "Rename"}
                                            </Button>
                                        )}

                                        {isOwnTopic ? (
                                            <Popconfirm
                                                title={
                                                    isBg
                                                        ? "Изтриване на темата?"
                                                        : "Delete this topic?"
                                                }
                                                description={
                                                    isBg
                                                        ? "Всички въпроси в темата ще бъдат премахнати."
                                                        : "All questions inside this topic will be removed."
                                                }
                                                okText={isBg ? "Изтрий" : "Delete"}
                                                cancelText={isBg ? "Отказ" : "Cancel"}
                                                okButtonProps={{ danger: true }}
                                                onConfirm={() =>
                                                    handleDirectDeleteOwnTopic(topic)
                                                }
                                            >
                                                <Button
                                                    size="small"
                                                    danger
                                                    icon={<DeleteOutlined />}
                                                />
                                            </Popconfirm>
                                        ) : (
                                            <Button
                                                size="small"
                                                danger
                                                icon={<AuditOutlined />}
                                                onClick={() => {
                                                    setProposalReason("");
                                                    setDeleteProposalTarget({
                                                        kind: "topic",
                                                        topicId: topic.id,
                                                        label: topic.title
                                                    });
                                                }}
                                            >
                                                {isBg
                                                    ? "Предложи изтриване"
                                                    : "Propose Delete"}
                                            </Button>
                                        )}
                                    </Space>
                                ) : null,
                                children:
                                    questions.length === 0 ? (
                                        <Empty
                                            image={Empty.PRESENTED_IMAGE_SIMPLE}
                                            description={
                                                isBg
                                                    ? "Няма въпроси в тази тема."
                                                    : "No questions in this topic yet."
                                            }
                                        />
                                    ) : (
                                        <List
                                            size="small"
                                            dataSource={questions}
                                            renderItem={(q, idx) => {
                                                const isOwnQuestion =
                                                    !q.createdBy ||
                                                    q.createdBy === userId;

                                                return (
                                                    <List.Item
                                                        key={q.id || idx}
                                                        actions={
                                                            isMember
                                                                ? [
                                                                    <Button
                                                                        key="edit"
                                                                        type="link"
                                                                        size="small"
                                                                        icon={
                                                                            isOwnQuestion ? (
                                                                                <EditOutlined />
                                                                            ) : (
                                                                                <AuditOutlined />
                                                                            )
                                                                        }
                                                                        onClick={() =>
                                                                            openEditOrProposeQuestionModal(
                                                                                topic.id,
                                                                                q
                                                                            )
                                                                        }
                                                                    >
                                                                        {isOwnQuestion
                                                                            ? isBg
                                                                                ? "Редактирай"
                                                                                : "Edit"
                                                                            : isBg
                                                                                ? "Предложи редакция"
                                                                                : "Propose Edit"}
                                                                    </Button>,
                                                                    isOwnQuestion ? (
                                                                        <Popconfirm
                                                                            key="del-own"
                                                                            title={
                                                                                isBg
                                                                                    ? "Изтриване на въпроса?"
                                                                                    : "Delete this question?"
                                                                            }
                                                                            okText={
                                                                                isBg
                                                                                    ? "Изтрий"
                                                                                    : "Delete"
                                                                            }
                                                                            cancelText={
                                                                                isBg
                                                                                    ? "Отказ"
                                                                                    : "Cancel"
                                                                            }
                                                                            okButtonProps={{
                                                                                danger: true
                                                                            }}
                                                                            onConfirm={() =>
                                                                                handleDirectDeleteOwnQuestion(
                                                                                    topic.id,
                                                                                    q.id
                                                                                )
                                                                            }
                                                                        >
                                                                            <Button
                                                                                type="link"
                                                                                danger
                                                                                size="small"
                                                                                icon={
                                                                                    <DeleteOutlined />
                                                                                }
                                                                            >
                                                                                {isBg
                                                                                    ? "Изтрий"
                                                                                    : "Delete"}
                                                                            </Button>
                                                                        </Popconfirm>
                                                                    ) : (
                                                                        <Button
                                                                            key="prop-del"
                                                                            type="link"
                                                                            danger
                                                                            size="small"
                                                                            icon={
                                                                                <AuditOutlined />
                                                                            }
                                                                            onClick={() => {
                                                                                setProposalReason(
                                                                                    ""
                                                                                );
                                                                                setDeleteProposalTarget(
                                                                                    {
                                                                                        kind: "question",
                                                                                        topicId:
                                                                                            topic.id,
                                                                                        questionId:
                                                                                            q.id,
                                                                                        label:
                                                                                            q.question
                                                                                    }
                                                                                );
                                                                            }}
                                                                        >
                                                                            {isBg
                                                                                ? "Предложи изтриване"
                                                                                : "Propose Delete"}
                                                                        </Button>
                                                                    )
                                                                ]
                                                                : []
                                                        }
                                                    >
                                                        <List.Item.Meta
                                                            title={
                                                                <Space wrap>
                                                                    <Text>
                                                                        {idx + 1}.{" "}
                                                                        {q.question}
                                                                    </Text>
                                                                    {q.createdBy && (
                                                                        <Tag>
                                                                            {getUserLabel(
                                                                                q.createdBy
                                                                            )}
                                                                        </Tag>
                                                                    )}
                                                                </Space>
                                                            }
                                                            description={
                                                                <Space
                                                                    direction="vertical"
                                                                    size={2}
                                                                >
                                                                    {(
                                                                        q.options ||
                                                                        []
                                                                    ).map(
                                                                        (
                                                                            opt
                                                                        ) => (
                                                                            <Space
                                                                                key={
                                                                                    opt.id
                                                                                }
                                                                                size={
                                                                                    6
                                                                                }
                                                                            >
                                                                                {opt.isCorrect ? (
                                                                                    <CheckCircleTwoTone twoToneColor="#52c41a" />
                                                                                ) : (
                                                                                    <UserAddOutlined
                                                                                        style={{
                                                                                            opacity: 0
                                                                                        }}
                                                                                    />
                                                                                )}
                                                                                <Text
                                                                                    strong={
                                                                                        opt.isCorrect
                                                                                    }
                                                                                >
                                                                                    {
                                                                                        opt.text
                                                                                    }
                                                                                </Text>
                                                                                {opt.explanation && (
                                                                                    <Text
                                                                                        type="secondary"
                                                                                        style={{
                                                                                            fontSize: 12
                                                                                        }}
                                                                                    >
                                                                                        —{" "}
                                                                                        {
                                                                                            opt.explanation
                                                                                        }
                                                                                    </Text>
                                                                                )}
                                                                            </Space>
                                                                        )
                                                                    )}
                                                                </Space>
                                                            }
                                                        />
                                                    </List.Item>
                                                );
                                            }}
                                        />
                                    )
                            };
                        })}
                    />
                )}
            </Card>

            {/* Create / Rename Topic Modal */}
            <Modal
                open={isTopicModalOpen}
                title={
                    editingTopic
                        ? isBg
                            ? "Преименуване на тема"
                            : "Rename Topic"
                        : isBg
                            ? "Нова тема"
                            : "Create New Topic"
                }
                okText={
                    editingTopic
                        ? isBg
                            ? "Запази"
                            : "Save"
                        : isBg
                            ? "Създай"
                            : "Create"
                }
                cancelText={isBg ? "Отказ" : "Cancel"}
                confirmLoading={savingTopic}
                onOk={handleSaveTopic}
                onCancel={() => {
                    setIsTopicModalOpen(false);
                    setEditingTopic(null);
                    topicForm.resetFields();
                }}
                destroyOnClose
            >
                <Form form={topicForm} layout="vertical" style={{ marginTop: 12 }}>
                    <Form.Item
                        name="title"
                        label={isBg ? "Заглавие на темата" : "Topic Title"}
                        rules={[
                            {
                                required: true,
                                message: isBg
                                    ? "Въведете заглавие на темата"
                                    : "Please enter a topic title"
                            }
                        ]}
                    >
                        <Input
                            placeholder={
                                isBg
                                    ? "напр. Променливи и типове данни"
                                    : "e.g., Variables & Data Types"
                            }
                        />
                    </Form.Item>
                </Form>
            </Modal>

            {/* Create / Edit / Propose Edit Question Modal */}
            <Modal
                open={isQuestionModalOpen}
                width={640}
                title={
                    questionModalMode === "create"
                        ? isBg
                            ? "Добавяне на въпрос"
                            : "Add Question"
                        : questionModalMode === "edit"
                            ? isBg
                                ? "Редактиране на въпрос"
                                : "Edit Question"
                            : isBg
                                ? "Предложи редакция на въпрос (Гласуване)"
                                : "Propose Question Edit (Majority Vote)"
                }
                okText={
                    questionModalMode === "propose"
                        ? isBg
                            ? "Пусни за гласуване"
                            : "Submit Proposal"
                        : isBg
                            ? "Запази"
                            : "Save"
                }
                cancelText={isBg ? "Отказ" : "Cancel"}
                confirmLoading={savingQuestion}
                onOk={handleSaveQuestion}
                onCancel={() => {
                    setIsQuestionModalOpen(false);
                    setEditingQuestion(null);
                    setQuestionTargetTopicId(null);
                    questionForm.resetFields();
                }}
                destroyOnClose
            >
                <Form
                    form={questionForm}
                    layout="vertical"
                    style={{ marginTop: 12 }}
                    initialValues={createEmptyQuestionFormValues()}
                >
                    {questionModalMode === "propose" && (
                        <Alert
                            type="info"
                            showIcon
                            style={{ marginBottom: 14 }}
                            message={
                                isBg
                                    ? "Този въпрос е създаден от друг съсобственик. Редакцията ще бъде изпратена за гласуване с мнозинство."
                                    : "This question belongs to a co-owner. Your changes will be submitted for a majority vote."
                            }
                        />
                    )}

                    <Form.Item
                        name="question"
                        label={isBg ? "Текст на въпроса" : "Question Prompt"}
                        rules={[
                            {
                                required: true,
                                message: isBg
                                    ? "Въведете текст на въпроса"
                                    : "Please enter a question prompt"
                            }
                        ]}
                    >
                        <TextArea
                            rows={2}
                            placeholder={
                                isBg
                                    ? "Въведете въпроса..."
                                    : "Enter your question..."
                            }
                        />
                    </Form.Item>

                    <Form.Item
                        name="correctIndex"
                        label={isBg ? "Верен отговор" : "Correct Option"}
                    >
                        <Radio.Group>
                            {[0, 1, 2, 3].map((idx) => (
                                <Radio key={idx} value={idx}>
                                    {isBg ? `Опция ${idx + 1}` : `Option ${idx + 1}`}
                                </Radio>
                            ))}
                        </Radio.Group>
                    </Form.Item>

                    <Form.List name="options">
                        {(fields, { add, remove }) => (
                            <>
                                {fields.map((field, index) => (
                                    <Card
                                        key={field.key}
                                        size="small"
                                        style={{ marginBottom: 10 }}
                                        title={
                                            <Space>
                                                <Text strong>
                                                    {isBg
                                                        ? `Отговор ${index + 1}`
                                                        : `Option ${index + 1}`}
                                                </Text>
                                                {fields.length > 2 && (
                                                    <Button
                                                        type="text"
                                                        danger
                                                        size="small"
                                                        icon={
                                                            <MinusCircleOutlined />
                                                        }
                                                        onClick={() => remove(field.name)}
                                                    />
                                                )}
                                            </Space>
                                        }
                                    >
                                        <Form.Item
                                            name={[field.name, "text"]}
                                            rules={[
                                                {
                                                    required: true,
                                                    message: isBg
                                                        ? "Текстът на отговора е задължителен"
                                                        : "Option text is required"
                                                }
                                            ]}
                                            style={{ marginBottom: 8 }}
                                        >
                                            <Input
                                                placeholder={
                                                    isBg
                                                        ? "Текст на отговора"
                                                        : "Option text"
                                                }
                                            />
                                        </Form.Item>
                                        <Form.Item
                                            name={[field.name, "explanation"]}
                                            style={{ marginBottom: 0 }}
                                        >
                                            <Input
                                                placeholder={
                                                    isBg
                                                        ? "Обяснение (по избор)"
                                                        : "Explanation (optional)"
                                                }
                                            />
                                        </Form.Item>
                                    </Card>
                                ))}
                                {fields.length < 6 && (
                                    <Button
                                        type="dashed"
                                        block
                                        icon={<PlusOutlined />}
                                        onClick={() =>
                                            add({ text: "", explanation: "" })
                                        }
                                    >
                                        {isBg ? "Добави опция" : "Add Option"}
                                    </Button>
                                )}
                            </>
                        )}
                    </Form.List>

                    {questionModalMode === "propose" && (
                        <Form.Item
                            name="reason"
                            label={
                                isBg
                                    ? "Причина за редакцията (по избор)"
                                    : "Reason for Edit (optional)"
                            }
                            style={{ marginTop: 14, marginBottom: 0 }}
                        >
                            <Input
                                placeholder={
                                    isBg
                                        ? "Пояснете защо предлагате промяната..."
                                        : "Briefly explain why you suggest this edit..."
                                }
                            />
                        </Form.Item>
                    )}
                </Form>
            </Modal>

            {/* Propose Deletion of Another Co-Owner's Question or Topic */}
            <Modal
                open={Boolean(deleteProposalTarget)}
                title={
                    <Space>
                        <ExclamationCircleOutlined style={{ color: "#ff4d4f" }} />
                        <span>
                            {isBg
                                ? "Предложение за изтриване (Гласуване)"
                                : "Propose Deletion (Majority Vote)"}
                        </span>
                    </Space>
                }
                okText={isBg ? "Пусни за гласуване" : "Submit Proposal"}
                okButtonProps={{ danger: true }}
                cancelText={isBg ? "Отказ" : "Cancel"}
                confirmLoading={submittingProposal}
                onOk={handleSubmitDeleteProposal}
                onCancel={() => {
                    setDeleteProposalTarget(null);
                    setProposalReason("");
                }}
                destroyOnClose
            >
                <Space direction="vertical" style={{ width: "100%", marginTop: 8 }}>
                    <Text>
                        {deleteProposalTarget?.kind === "topic"
                            ? isBg
                                ? `Изтриването на чужда тема изисква одобрение с мнозинство: „${deleteProposalTarget.label}“.`
                                : `Deleting a co-owner's topic requires a majority vote: "${deleteProposalTarget.label}".`
                            : isBg
                                ? `Изтриването на чужд въпрос изисква одобрение с мнозинство: „${deleteProposalTarget?.label}“.`
                                : `Deleting a co-owner's question requires a majority vote: "${deleteProposalTarget?.label}".`}
                    </Text>
                    <Input
                        placeholder={
                            isBg
                                ? "Причина за изтриването (по избор)..."
                                : "Reason for deletion (optional)..."
                        }
                        value={proposalReason}
                        onChange={(e) => setProposalReason(e.target.value)}
                    />
                </Space>
            </Modal>
        </div>
    );
}