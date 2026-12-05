import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
    Alert,
    Badge,
    Button,
    Card,
    Col,
    Divider,
    Drawer,
    Empty,
    Form,
    Input,
    List,
    Modal,
    Popconfirm,
    Radio,
    Row,
    Space,
    Spin,
    Tag,
    Tooltip,
    Typography,
    message
} from "antd";
import {
    ArrowDownOutlined,
    ArrowLeftOutlined,
    ArrowUpOutlined,
    CheckCircleFilled,
    CheckOutlined,
    CloseOutlined,
    DeleteOutlined,
    EditOutlined,
    ExclamationCircleOutlined,
    LinkOutlined,
    PlusOutlined,
    TeamOutlined,
    UserOutlined,
    AuditOutlined
} from "@ant-design/icons";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";

const { Title, Text } = Typography;

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

function createEmptyOption(index) {
    return {
        id: `opt-${index + 1}`,
        text: "",
        isCorrect: index === 0,
        explanation: ""
    };
}

function createEmptyQuestionFormValues() {
    return {
        question: "",
        correctIndex: 0,
        reason: "",
        options: [
            createEmptyOption(0),
            createEmptyOption(1),
            createEmptyOption(2),
            createEmptyOption(3)
        ]
    };
}

function isUserCourseMember(courseData, userId) {
    if (!courseData || !userId) return false;
    if (Array.isArray(courseData.members) && courseData.members.some((m) => m?.userId === userId)) {
        return true;
    }
    return Boolean(courseData.createdBy && courseData.createdBy === userId);
}

function getCourseMemberCount(courseData) {
    if (!courseData) return 1;
    if (Array.isArray(courseData.members) && courseData.members.length > 0) {
        return courseData.members.length;
    }
    return 1;
}

function buildContributorNameMap(courseData, profileMap = {}) {
    const map = new Map(Object.entries(profileMap || {}));

    if (courseData?.contributorNames && typeof courseData.contributorNames === "object") {
        for (const [uid, name] of Object.entries(courseData.contributorNames)) {
            if (uid && name) map.set(uid, name);
        }
    }

    if (Array.isArray(courseData?.contributors)) {
        for (const item of courseData.contributors) {
            if (item?.userId && item?.displayName) {
                map.set(item.userId, item.displayName);
            }
        }
    }

    if (Array.isArray(courseData?.members)) {
        for (const item of courseData.members) {
            if (item?.userId && item?.displayName) {
                map.set(item.userId, item.displayName);
            }
        }
    }

    if (courseData?.createdBy && courseData?.creatorName) {
        map.set(courseData.createdBy, courseData.creatorName);
    }

    return map;
}

export default function CourseEditorPage() {
    const { slug } = useParams();
    const navigate = useNavigate();
    const { lang } = useLanguage();
    const isBg = lang === "bg";

    const { userId, displayName: currentUserDisplayName, loading: profileLoading } =
        useUserProfile();

    const [course, setCourse] = useState(null);
    const [fetchedNames, setFetchedNames] = useState({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [selectedTopicId, setSelectedTopicId] = useState(null);
    const [copiedInvite, setCopiedInvite] = useState(false);
    const [reorderingTopics, setReorderingTopics] = useState(false);
    const [submittingJoinProposal, setSubmittingJoinProposal] = useState(false);

    // Proposals Drawer & Voting State
    const [isProposalsDrawerOpen, setIsProposalsDrawerOpen] = useState(false);
    const [votingKey, setVotingKey] = useState(null);

    // Topic Create / Rename Modal
    const [isTopicModalOpen, setIsTopicModalOpen] = useState(false);
    const [editingTopic, setEditingTopic] = useState(null);
    const [savingTopic, setSavingTopic] = useState(false);
    const [topicForm] = Form.useForm();

    // Question Create / Edit / Propose Edit Modal
    // questionModalMode: "create" | "edit_own" | "propose_edit"
    const [isQuestionModalOpen, setIsQuestionModalOpen] = useState(false);
    const [questionModalMode, setQuestionModalMode] = useState("create");
    const [editingQuestion, setEditingQuestion] = useState(null);
    const [savingQuestion, setSavingQuestion] = useState(false);
    const [questionForm] = Form.useForm();

    // Propose Delete Question Modal
    const [deleteProposalTarget, setDeleteProposalTarget] = useState(null);
    const [deleteReason, setDeleteReason] = useState("");
    const [submittingDeleteProposal, setSubmittingDeleteProposal] = useState(false);

    const watchedOptions = Form.useWatch("options", questionForm) || [];

    const resolveContributorNames = useCallback(async (loadedCourse, signal) => {
        if (!loadedCourse) return;

        const known = buildContributorNameMap(loadedCourse);
        const ids = new Set();

        if (loadedCourse.createdBy && !known.has(loadedCourse.createdBy)) {
            ids.add(loadedCourse.createdBy);
        }

        for (const m of loadedCourse.members || []) {
            if (m?.userId && !known.has(m.userId)) {
                ids.add(m.userId);
            }
        }

        for (const prop of loadedCourse.proposals || []) {
            if (prop?.proposedBy && !known.has(prop.proposedBy)) {
                ids.add(prop.proposedBy);
            }
            if (prop?.targetUserId && !known.has(prop.targetUserId)) {
                ids.add(prop.targetUserId);
            }
        }

        for (const topic of loadedCourse.topics || []) {
            if (topic?.createdBy && !known.has(topic.createdBy)) {
                ids.add(topic.createdBy);
            }
            for (const q of topic?.questions || []) {
                if (q?.createdBy && !known.has(q.createdBy)) {
                    ids.add(q.createdBy);
                }
            }
        }

        if (ids.size === 0) return;

        try {
            const url = new URL(`${API_BASE}/api/profiles`);
            url.searchParams.set("userIds", Array.from(ids).join(","));
            const res = await fetch(url.toString(), { signal });
            if (!res.ok) return;

            const data = await res.json();
            const nextMap = {};
            if (Array.isArray(data.profiles)) {
                for (const p of data.profiles) {
                    if (p?.userId && p?.displayName) {
                        nextMap[p.userId] = p.displayName;
                    }
                }
            } else if (data?.names && typeof data.names === "object") {
                Object.assign(nextMap, data.names);
            }

            if (!signal?.aborted && Object.keys(nextMap).length > 0) {
                setFetchedNames((prev) => ({ ...prev, ...nextMap }));
            }
        } catch {
            // Optional endpoint; ignore network errors and use fallback names
        }
    }, []);

    const loadCourse = useCallback(
        async (signal) => {
            if (!slug) return;
            setLoading(true);
            setError(null);

            try {
                const url = new URL(`${API_BASE}/api/courses/${encodeURIComponent(slug)}`);
                if (userId) {
                    url.searchParams.set("userId", userId);
                }

                const res = await fetch(url.toString(), { signal });
                const data = await res.json();

                if (!res.ok) {
                    throw new Error(data.error || `Failed to load course (${res.status})`);
                }

                if (!signal?.aborted) {
                    const loadedCourse = data.course || data;
                    setCourse(loadedCourse);
                    setSelectedTopicId((prev) => {
                        const topics = loadedCourse?.topics || [];
                        if (prev && topics.some((t) => t.id === prev)) return prev;
                        return topics[0]?.id || null;
                    });
                    resolveContributorNames(loadedCourse, signal);
                }
            } catch (err) {
                if (err?.name === "AbortError") return;
                if (!signal?.aborted) {
                    setError(
                        err.message ||
                        (isBg ? "Грешка при зареждане на курса." : "Could not load course.")
                    );
                }
            } finally {
                if (!signal?.aborted) {
                    setLoading(false);
                }
            }
        },
        [slug, userId, isBg, resolveContributorNames]
    );

    useEffect(() => {
        if (profileLoading) return;
        const controller = new AbortController();
        loadCourse(controller.signal);
        return () => controller.abort();
    }, [profileLoading, loadCourse]);

    const contributorNameMap = useMemo(() => {
        const map = buildContributorNameMap(course, fetchedNames);
        if (userId && currentUserDisplayName) {
            map.set(userId, currentUserDisplayName);
        }
        return map;
    }, [course, fetchedNames, userId, currentUserDisplayName]);

    const getContributorLabel = useCallback(
        (contributorId) => {
            if (!contributorId) return null;
            if (userId && contributorId === userId) {
                const name = contributorNameMap.get(contributorId);
                return name
                    ? isBg
                        ? `${name} (Вие)`
                        : `${name} (You)`
                    : isBg
                        ? "Вие"
                        : "You";
            }
            return (
                contributorNameMap.get(contributorId) ||
                (isBg ? "Съавтор" : "Member")
            );
        },
        [userId, contributorNameMap, isBg]
    );

    const isMember = useMemo(
        () => isUserCourseMember(course, userId),
        [course, userId]
    );

    const memberCount = useMemo(
        () => getCourseMemberCount(course),
        [course]
    );

    const topics = useMemo(() => course?.topics || [], [course]);
    const activeTopic = useMemo(
        () => topics.find((t) => t.id === selectedTopicId) || null,
        [topics, selectedTopicId]
    );

    const proposals = useMemo(
        () => (Array.isArray(course?.proposals) ? course.proposals : []),
        [course]
    );

    const openProposals = useMemo(
        () => proposals.filter((p) => p?.status === "open"),
        [proposals]
    );

    const myOpenJoinProposal = useMemo(
        () =>
            userId
                ? openProposals.find(
                    (p) => p.type === "join_course" && p.targetUserId === userId
                ) || null
                : null,
        [openProposals, userId]
    );

    const handleCopyInviteLink = async () => {
        if (!course?.inviteCode) return;
        const inviteUrl = `${window.location.origin}/join/${encodeURIComponent(course.inviteCode)}`;
        try {
            await navigator.clipboard.writeText(inviteUrl);
            setCopiedInvite(true);
            message.success(isBg ? "Връзката за покана е копирана!" : "Invite link copied!");
            setTimeout(() => setCopiedInvite(false), 2000);
        } catch {
            message.error(isBg ? "Неуспешно копиране." : "Failed to copy invite link.");
        }
    };

    const handleRequestToJoin = async () => {
        if (!userId || !course) return;
        setSubmittingJoinProposal(true);
        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(course.slug)}/proposals`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        userId,
                        type: "join_course",
                        reason: isBg
                            ? "Искам да се присъединя към курса."
                            : "Requesting to join collaborative course."
                    })
                }
            );
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to send join request");
            }
            if (data.course) setCourse(data.course);
            message.success(
                isBg
                    ? "Заявката за присъединяване е изпратена за гласуване!"
                    : "Join request submitted for member vote!"
            );
        } catch (err) {
            message.error(err.message || "Failed to submit join request");
        } finally {
            setSubmittingJoinProposal(false);
        }
    };

    // --- Voting Handlers ---

    const handleVoteProposal = async (proposalId, choice) => {
        if (!userId || !course || !proposalId) return;
        const key = `${proposalId}:${choice}`;
        setVotingKey(key);

        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(course.slug)}/proposals/${encodeURIComponent(proposalId)}/vote`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ userId, choice })
                }
            );
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to submit vote");
            }

            if (data.course) {
                setCourse(data.course);
                resolveContributorNames(data.course);
            }

            const updatedStatus = data.proposal?.status;
            if (updatedStatus === "approved") {
                message.success(
                    isBg
                        ? "Мнозинството одобри предложението и промяната е приложена!"
                        : "Majority approved — change applied!"
                );
            } else if (updatedStatus === "rejected") {
                message.info(
                    isBg
                        ? "Предложението беше отхвърлено от мнозинството."
                        : "Proposal rejected by majority vote."
                );
            } else {
                message.success(
                    choice === "yes"
                        ? isBg
                            ? "Гласувахте „За“."
                            : "Voted Yes."
                        : isBg
                            ? "Гласувахте „Против“."
                            : "Voted No."
                );
            }
        } catch (err) {
            message.error(err.message || "Failed to record vote");
        } finally {
            setVotingKey(null);
        }
    };

    // --- Topic Handlers ---

    const openCreateTopicModal = () => {
        setEditingTopic(null);
        topicForm.setFieldsValue({ title: "" });
        setIsTopicModalOpen(true);
    };

    const openRenameTopicModal = (topic) => {
        setEditingTopic(topic);
        topicForm.setFieldsValue({ title: topic.title });
        setIsTopicModalOpen(true);
    };

    const handleMoveTopic = async (fromIndex, toIndex) => {
        if (!userId || !course || reorderingTopics) return;
        const list = Array.isArray(course.topics) ? [...course.topics] : [];
        if (fromIndex < 0 || fromIndex >= list.length) return;
        if (toIndex < 0 || toIndex >= list.length) return;

        const previousCourse = course;
        const [moved] = list.splice(fromIndex, 1);
        list.splice(toIndex, 0, moved);

        setCourse({ ...course, topics: list });
        setReorderingTopics(true);

        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(course.slug)}`,
                {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        userId,
                        topics: list
                    })
                }
            );
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to reorder topics");
            }

            if (data && data.slug) {
                setCourse(data);
                resolveContributorNames(data);
            }
        } catch (err) {
            setCourse(previousCourse);
            message.error(
                err.message ||
                (isBg
                    ? "Неуспешно пренареждане на темите."
                    : "Failed to reorder topics.")
            );
        } finally {
            setReorderingTopics(false);
        }
    };

    const handleSaveTopic = async () => {
        try {
            const values = await topicForm.validateFields();
            if (!userId || !course) return;

            setSavingTopic(true);

            if (editingTopic) {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(course.slug)}/topics/${encodeURIComponent(editingTopic.id)}`,
                    {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            userId,
                            title: values.title.trim()
                        })
                    }
                );
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || "Failed to rename topic");

                if (data.course) {
                    setCourse(data.course);
                    resolveContributorNames(data.course);
                }
                message.success(isBg ? "Темата е преименувана." : "Topic renamed.");
            } else {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(course.slug)}/topics`,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            userId,
                            title: values.title.trim(),
                            questions: []
                        })
                    }
                );
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || "Failed to create topic");

                if (data.course) {
                    setCourse(data.course);
                    resolveContributorNames(data.course);
                    const createdId = data.topic?.id;
                    if (createdId) setSelectedTopicId(createdId);
                }
                message.success(isBg ? "Темата е добавена." : "Topic created.");
            }

            setIsTopicModalOpen(false);
            setEditingTopic(null);
            topicForm.resetFields();
        } catch (err) {
            if (err?.errorFields) return;
            message.error(err.message || "Failed to save topic");
        } finally {
            setSavingTopic(false);
        }
    };

    const handleDeleteTopic = async (topic) => {
        if (!userId || !course) return;

        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(course.slug)}/topics/${encodeURIComponent(topic.id)}`,
                {
                    method: "DELETE",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ userId })
                }
            );
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Failed to delete topic");

            if (data.course) {
                setCourse(data.course);
                if (selectedTopicId === topic.id) {
                    setSelectedTopicId(data.course.topics?.[0]?.id || null);
                }
            }
            message.success(isBg ? "Темата е изтрита." : "Topic deleted.");
        } catch (err) {
            message.error(err.message || "Failed to delete topic");
        }
    };

    // --- Option Reorder / Delete Helpers inside Question Form ---

    const handleMoveOption = (moveFn, fromIndex, toIndex, totalLength) => {
        if (toIndex < 0 || toIndex >= totalLength) return;
        moveFn(fromIndex, toIndex);

        const currentCorrect = Number(questionForm.getFieldValue("correctIndex")) || 0;
        let nextCorrect = currentCorrect;

        if (currentCorrect === fromIndex) {
            nextCorrect = toIndex;
        } else if (fromIndex < toIndex && currentCorrect > fromIndex && currentCorrect <= toIndex) {
            nextCorrect = currentCorrect - 1;
        } else if (fromIndex > toIndex && currentCorrect >= toIndex && currentCorrect < fromIndex) {
            nextCorrect = currentCorrect + 1;
        }

        questionForm.setFieldValue("correctIndex", nextCorrect);
    };

    const handleRemoveOption = (removeFn, indexToRemove) => {
        const currentCorrect = Number(questionForm.getFieldValue("correctIndex")) || 0;
        removeFn(indexToRemove);

        if (currentCorrect === indexToRemove) {
            questionForm.setFieldValue("correctIndex", 0);
        } else if (currentCorrect > indexToRemove) {
            questionForm.setFieldValue("correctIndex", currentCorrect - 1);
        }
    };

    // --- Question & Proposal Handlers ---

    const openCreateQuestionModal = () => {
        if (!activeTopic) return;
        setQuestionModalMode("create");
        setEditingQuestion(null);
        questionForm.setFieldsValue(createEmptyQuestionFormValues());
        setIsQuestionModalOpen(true);
    };

    const openEditQuestionModal = (questionItem, questionIndex) => {
        const opts = Array.isArray(questionItem.options) ? questionItem.options : [];
        const correctIdx = Math.max(
            0,
            opts.findIndex((o) => Boolean(o.isCorrect))
        );
        const isOwn = Boolean(userId && questionItem.createdBy === userId);

        setQuestionModalMode(isOwn ? "edit_own" : "propose_edit");
        setEditingQuestion({ ...questionItem, _index: questionIndex });
        questionForm.setFieldsValue({
            question: questionItem.question,
            correctIndex: correctIdx,
            reason: "",
            options: opts.map((opt, idx) => ({
                id: opt.id || `opt-${idx + 1}`,
                text: opt.text || "",
                explanation: opt.explanation || ""
            }))
        });
        setIsQuestionModalOpen(true);
    };

    const handleSaveQuestion = async () => {
        try {
            const values = await questionForm.validateFields();
            if (!userId || !course || !activeTopic) return;

            const rawOptions = Array.isArray(values.options) ? values.options : [];
            if (rawOptions.length < 2) {
                message.warning(
                    isBg
                        ? "Добавете поне 2 отговора."
                        : "Please provide at least 2 answer options."
                );
                return;
            }

            const correctIndex = Number(values.correctIndex) || 0;
            const formattedOptions = rawOptions.map((opt, idx) => ({
                id: opt.id || `opt-${idx + 1}`,
                text: opt.text.trim(),
                isCorrect: idx === correctIndex,
                explanation: (opt.explanation || "").trim()
            }));

            setSavingQuestion(true);

            if (questionModalMode === "propose_edit" && editingQuestion) {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(course.slug)}/proposals`,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            userId,
                            type: "edit_question",
                            topicId: activeTopic.id,
                            questionId: editingQuestion.id,
                            reason: (values.reason || "").trim(),
                            proposedQuestion: {
                                id: editingQuestion.id,
                                question: values.question.trim(),
                                options: formattedOptions
                            }
                        })
                    }
                );
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || "Failed to submit edit proposal");

                if (data.course) {
                    setCourse(data.course);
                    resolveContributorNames(data.course);
                }

                if (data.proposal?.status === "approved") {
                    message.success(
                        isBg
                            ? "Редакцията е приложена веднага!"
                            : "Question edit approved and applied!"
                    );
                } else {
                    message.success(
                        isBg
                            ? "Предложението за редакция е отворено за гласуване!"
                            : "Edit proposal opened for majority vote!"
                    );
                }
            } else if (questionModalMode === "edit_own" && editingQuestion) {
                const updatedQuestions = (activeTopic.questions || []).map((q, idx) => {
                    const isMatch = editingQuestion.id
                        ? q.id === editingQuestion.id
                        : idx === editingQuestion._index;
                    if (!isMatch) return q;

                    return {
                        ...q,
                        question: values.question.trim(),
                        options: formattedOptions
                    };
                });

                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(course.slug)}/topics/${encodeURIComponent(activeTopic.id)}`,
                    {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            userId,
                            questions: updatedQuestions
                        })
                    }
                );
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || "Failed to update question");

                if (data.course) {
                    setCourse(data.course);
                    resolveContributorNames(data.course);
                }
                message.success(isBg ? "Въпросът е обновен." : "Question updated.");
            } else {
                const res = await fetch(
                    `${API_BASE}/api/courses/${encodeURIComponent(course.slug)}/topics/${encodeURIComponent(activeTopic.id)}/questions`,
                    {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            userId,
                            question: {
                                question: values.question.trim(),
                                options: formattedOptions
                            }
                        })
                    }
                );
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || "Failed to add question");

                if (data.course) {
                    setCourse(data.course);
                    resolveContributorNames(data.course);
                }
                message.success(isBg ? "Въпросът е добавен!" : "Question added!");
            }

            setIsQuestionModalOpen(false);
            setEditingQuestion(null);
            setQuestionModalMode("create");
            questionForm.resetFields();
        } catch (err) {
            if (err?.errorFields) return;
            message.error(err.message || "Failed to save question");
        } finally {
            setSavingQuestion(false);
        }
    };

    const handleDeleteOwnQuestion = async (questionItem, questionIndex) => {
        if (!userId || !course || !activeTopic) return;

        const remainingQuestions = (activeTopic.questions || []).filter((q, idx) =>
            questionItem.id ? q.id !== questionItem.id : idx !== questionIndex
        );

        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(course.slug)}/topics/${encodeURIComponent(activeTopic.id)}`,
                {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        userId,
                        questions: remainingQuestions
                    })
                }
            );
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Failed to delete question");

            if (data.course) setCourse(data.course);
            message.success(isBg ? "Въпросът е изтрит." : "Question deleted.");
        } catch (err) {
            message.error(err.message || "Failed to delete question");
        }
    };

    const handleSubmitDeleteProposal = async () => {
        if (!userId || !course || !activeTopic || !deleteProposalTarget?.id) return;

        setSubmittingDeleteProposal(true);
        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(course.slug)}/proposals`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        userId,
                        type: "delete_question",
                        topicId: activeTopic.id,
                        questionId: deleteProposalTarget.id,
                        reason: deleteReason.trim()
                    })
                }
            );
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Failed to propose deletion");

            if (data.course) {
                setCourse(data.course);
                resolveContributorNames(data.course);
            }

            if (data.proposal?.status === "approved") {
                message.success(
                    isBg
                        ? "Въпросът е изтрит с мнозинство!"
                        : "Question deleted by majority approval!"
                );
            } else {
                message.success(
                    isBg
                        ? "Предложението за изтриване е отворено за гласуване!"
                        : "Deletion proposal opened for majority vote!"
                );
            }

            setDeleteProposalTarget(null);
            setDeleteReason("");
        } catch (err) {
            message.error(err.message || "Failed to submit deletion proposal");
        } finally {
            setSubmittingDeleteProposal(false);
        }
    };

    const renderProposalSummary = (proposal) => {
        const proposerName = getContributorLabel(proposal.proposedBy) || proposal.proposedBy;
        const targetTopic = topics.find((t) => t.id === proposal.topicId);
        const targetQuestion = targetTopic?.questions?.find(
            (q) => q.id === proposal.questionId
        );

        switch (proposal.type) {
            case "join_course": {
                const applicantName =
                    getContributorLabel(proposal.targetUserId) || proposal.targetUserId;
                return (
                    <div>
                        <Tag color="cyan">
                            {isBg ? "Заявка за присъединяване" : "Join Request"}
                        </Tag>
                        <Text strong>{applicantName}</Text>{" "}
                        <Text type="secondary">
                            {isBg
                                ? "иска да стане съавтор в курса."
                                : "wants to join as a collaborator."}
                        </Text>
                    </div>
                );
            }

            case "edit_question":
                return (
                    <div>
                        <Tag color="gold">
                            {isBg ? "Предложение за редакция" : "Edit Question"}
                        </Tag>
                        <Text strong>{proposerName}</Text>{" "}
                        <Text type="secondary">
                            {isBg
                                ? `предлага промяна във въпрос от „${targetTopic?.title || "тема"}“:`
                                : `proposes editing a question in "${targetTopic?.title || "topic"}":`}
                        </Text>
                        <div style={{ marginTop: 6 }}>
                            <Text strong>
                                {proposal.proposedQuestion?.question ||
                                    targetQuestion?.question ||
                                    ""}
                            </Text>
                        </div>
                        {Array.isArray(proposal.proposedQuestion?.options) && (
                            <Space
                                direction="vertical"
                                size={2}
                                style={{ width: "100%", marginTop: 6 }}
                            >
                                {proposal.proposedQuestion.options.map((opt, i) => (
                                    <Text
                                        key={opt.id || i}
                                        type={opt.isCorrect ? undefined : "secondary"}
                                        strong={opt.isCorrect}
                                        style={{ fontSize: 12 }}
                                    >
                                        {String.fromCharCode(65 + i)}. {opt.text}
                                        {opt.isCorrect
                                            ? isBg
                                                ? " (Верен)"
                                                : " (Correct)"
                                            : ""}
                                    </Text>
                                ))}
                            </Space>
                        )}
                    </div>
                );

            case "delete_question":
                return (
                    <div>
                        <Tag color="red">
                            {isBg ? "Предложение за изтриване" : "Delete Question"}
                        </Tag>
                        <Text strong>{proposerName}</Text>{" "}
                        <Text type="secondary">
                            {isBg
                                ? `предлага да се изтрие въпрос от „${targetTopic?.title || "тема"}“:`
                                : `proposes deleting a question from "${targetTopic?.title || "topic"}":`}
                        </Text>
                        <div style={{ marginTop: 6 }}>
                            <Text strong>
                                {targetQuestion?.question ||
                                    (isBg ? "(Въпрос)" : "(Question)")}
                            </Text>
                        </div>
                    </div>
                );

            case "delete_topic":
                return (
                    <div>
                        <Tag color="red">
                            {isBg ? "Изтриване на тема" : "Delete Topic"}
                        </Tag>
                        <Text strong>{proposerName}</Text>{" "}
                        <Text type="secondary">
                            {isBg
                                ? `предлага да се изтрие тема „${targetTopic?.title || proposal.topicId}“.`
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
                        <Text strong>{proposerName}</Text>{" "}
                        <Text type="secondary">
                            {isBg
                                ? "предлага промяна на информацията за курса:"
                                : "proposes updating course metadata:"}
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

    if (loading || profileLoading) {
        return (
            <div style={{ padding: 48, textAlign: "center" }}>
                <Spin size="large" />
            </div>
        );
    }

    if (error || !course) {
        return (
            <div style={{ maxWidth: 720, margin: "32px auto", padding: "0 16px" }}>
                <Button
                    type="text"
                    icon={<ArrowLeftOutlined />}
                    onClick={() => navigate("/profile")}
                    style={{ marginBottom: 16, paddingInline: 0 }}
                >
                    {isBg ? "Обратно към профила" : "Back to Profile"}
                </Button>
                <Alert
                    type="error"
                    showIcon
                    message={isBg ? "Курсът не може да бъде зареден" : "Unable to load course"}
                    description={error || "Course not found"}
                />
            </div>
        );
    }

    const requiredYesDefault = Math.floor(Math.max(1, memberCount) / 2) + 1;

    return (
        <div
            style={{
                maxWidth: 1120,
                width: "100%",
                margin: "0 auto",
                padding: "24px 16px 48px"
            }}
        >
            {/* Top Navigation */}
            <div style={{ marginBottom: 12 }}>
                <Button
                    type="text"
                    icon={<ArrowLeftOutlined />}
                    onClick={() => navigate("/profile")}
                    style={{ paddingInline: 0 }}
                >
                    {isBg ? "Обратно към профила" : "Back to Profile"}
                </Button>
            </div>

            {/* Course Header */}
            <Card style={{ marginBottom: 20 }}>
                <div
                    style={{
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12
                    }}
                >
                    <div>
                        <Space wrap align="center">
                            <Title level={3} style={{ margin: 0 }}>
                                {course.title}
                            </Title>
                            <Tag color="geekblue">{course.subject}</Tag>
                            <Tag icon={<TeamOutlined />} color="purple">
                                {memberCount}{" "}
                                {isBg
                                    ? memberCount === 1
                                        ? "съсобственик"
                                        : "съсобственици"
                                    : memberCount === 1
                                        ? "member"
                                        : "members"}
                            </Tag>
                        </Space>
                        <div style={{ marginTop: 4 }}>
                            <Text type="secondary" style={{ fontSize: 12 }}>
                                /{course.slug} ·{" "}
                                {isBg
                                    ? `Мнозинство: ${requiredYesDefault} от ${memberCount} гласа`
                                    : `Majority needed: ${requiredYesDefault} of ${memberCount} votes`}
                            </Text>
                        </div>
                    </div>

                    <Space wrap>
                        {isMember && (
                            <Badge count={openProposals.length} size="small">
                                <Button
                                    icon={<AuditOutlined />}
                                    type={openProposals.length > 0 ? "primary" : "default"}
                                    ghost={openProposals.length > 0}
                                    onClick={() => setIsProposalsDrawerOpen(true)}
                                >
                                    {isBg ? "Гласувания" : "Votes"}
                                </Button>
                            </Badge>
                        )}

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
                                        ? "Връзката е копирана!"
                                        : "Invite Link Copied!"
                                    : isBg
                                        ? `Копирай покана (${course.inviteCode})`
                                        : `Copy Invite Link (${course.inviteCode})`}
                            </Button>
                        )}
                    </Space>
                </div>
            </Card>

            {!isMember && (
                <Alert
                    type="info"
                    showIcon
                    style={{ marginBottom: 16 }}
                    message={
                        isBg
                            ? "Публичен курс — заявете членство"
                            : "Public collaborative course"
                    }
                    description={
                        isBg
                            ? "Можете да разглеждате съдържанието и да изпратите заявка за присъединяване, която съществуващите участници ще гласуват."
                            : "You can browse topics and questions, or submit a join request for current members to vote on."
                    }
                    action={
                        userId &&
                        (myOpenJoinProposal ? (
                            <Tag color="processing">
                                {isBg
                                    ? `Заявката се гласува (${myOpenJoinProposal.yesCount}/${myOpenJoinProposal.requiredYes})`
                                    : `Join Vote Open (${myOpenJoinProposal.yesCount}/${myOpenJoinProposal.requiredYes})`}
                            </Tag>
                        ) : (
                            <Button
                                size="small"
                                type="primary"
                                loading={submittingJoinProposal}
                                onClick={handleRequestToJoin}
                            >
                                {isBg ? "Поискай достъп" : "Request to Join"}
                            </Button>
                        ))
                    }
                />
            )}

            {/* Master-Detail Editor Grid */}
            <Row gutter={[20, 20]}>
                {/* Left Column: Topics Sidebar */}
                <Col xs={24} md={8}>
                    <Card
                        title={
                            <Space>
                                <span>{isBg ? "Теми" : "Topics"}</span>
                                <Tag>{topics.length}</Tag>
                            </Space>
                        }
                        extra={
                            isMember && (
                                <Button
                                    type="primary"
                                    size="small"
                                    icon={<PlusOutlined />}
                                    onClick={openCreateTopicModal}
                                >
                                    {isBg ? "Тема" : "Add Topic"}
                                </Button>
                            )
                        }
                    >
                        {topics.length === 0 ? (
                            <Empty
                                image={Empty.PRESENTED_IMAGE_SIMPLE}
                                description={
                                    isBg ? "Няма добавени теми." : "No topics yet."
                                }
                            >
                                {isMember && (
                                    <Button
                                        type="primary"
                                        size="small"
                                        icon={<PlusOutlined />}
                                        onClick={openCreateTopicModal}
                                    >
                                        {isBg ? "Добави първа тема" : "Add First Topic"}
                                    </Button>
                                )}
                            </Empty>
                        ) : (
                            <List
                                dataSource={topics}
                                renderItem={(topic, idx) => {
                                    const isSelected = topic.id === activeTopic?.id;
                                    const qCount = Array.isArray(topic.questions)
                                        ? topic.questions.length
                                        : 0;
                                    const isOwnTopic = Boolean(
                                        userId && topic.createdBy === userId
                                    );

                                    return (
                                        <List.Item
                                            key={topic.id}
                                            onClick={() => setSelectedTopicId(topic.id)}
                                            style={{
                                                cursor: "pointer",
                                                padding: "10px 12px",
                                                borderRadius: 8,
                                                marginBottom: 6,
                                                background: isSelected ? "#e6f4ff" : "#fafafa",
                                                border: isSelected
                                                    ? "1px solid #1677ff"
                                                    : "1px solid #f0f0f0"
                                            }}
                                        >
                                            <div
                                                style={{
                                                    width: "100%",
                                                    display: "flex",
                                                    justifyContent: "space-between",
                                                    alignItems: "center",
                                                    gap: 6
                                                }}
                                            >
                                                <div style={{ minWidth: 0, flex: 1 }}>
                                                    <Text
                                                        strong={isSelected}
                                                        ellipsis
                                                        style={{ display: "block" }}
                                                    >
                                                        {idx + 1}. {topic.title}
                                                    </Text>
                                                    <Text
                                                        type="secondary"
                                                        style={{ fontSize: 12 }}
                                                    >
                                                        {qCount}{" "}
                                                        {isBg
                                                            ? qCount === 1
                                                                ? "въпрос"
                                                                : "въпроса"
                                                            : qCount === 1
                                                                ? "question"
                                                                : "questions"}
                                                    </Text>
                                                </div>

                                                {isMember && (
                                                    <Space
                                                        size={2}
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        <Tooltip
                                                            title={
                                                                isBg
                                                                    ? "Премести нагоре"
                                                                    : "Move up"
                                                            }
                                                        >
                                                            <Button
                                                                type="text"
                                                                size="small"
                                                                icon={<ArrowUpOutlined />}
                                                                disabled={
                                                                    idx === 0 || reorderingTopics
                                                                }
                                                                onClick={() =>
                                                                    handleMoveTopic(idx, idx - 1)
                                                                }
                                                            />
                                                        </Tooltip>

                                                        <Tooltip
                                                            title={
                                                                isBg
                                                                    ? "Премести надолу"
                                                                    : "Move down"
                                                            }
                                                        >
                                                            <Button
                                                                type="text"
                                                                size="small"
                                                                icon={<ArrowDownOutlined />}
                                                                disabled={
                                                                    idx === topics.length - 1 ||
                                                                    reorderingTopics
                                                                }
                                                                onClick={() =>
                                                                    handleMoveTopic(idx, idx + 1)
                                                                }
                                                            />
                                                        </Tooltip>

                                                        {isOwnTopic && (
                                                            <>
                                                                <Button
                                                                    type="text"
                                                                    size="small"
                                                                    icon={<EditOutlined />}
                                                                    onClick={() =>
                                                                        openRenameTopicModal(
                                                                            topic
                                                                        )
                                                                    }
                                                                />
                                                                <Popconfirm
                                                                    title={
                                                                        isBg
                                                                            ? "Изтриване на темата?"
                                                                            : "Delete this topic?"
                                                                    }
                                                                    description={
                                                                        isBg
                                                                            ? "Всички ваши въпроси в темата ще бъдат премахнати."
                                                                            : "All questions in this topic will be removed."
                                                                    }
                                                                    okText={
                                                                        isBg ? "Изтрий" : "Delete"
                                                                    }
                                                                    cancelText={
                                                                        isBg ? "Отказ" : "Cancel"
                                                                    }
                                                                    okButtonProps={{
                                                                        danger: true
                                                                    }}
                                                                    onConfirm={() =>
                                                                        handleDeleteTopic(topic)
                                                                    }
                                                                >
                                                                    <Button
                                                                        type="text"
                                                                        danger
                                                                        size="small"
                                                                        icon={
                                                                            <DeleteOutlined />
                                                                        }
                                                                    />
                                                                </Popconfirm>
                                                            </>
                                                        )}
                                                    </Space>
                                                )}
                                            </div>
                                        </List.Item>
                                    );
                                }}
                            />
                        )}
                    </Card>
                </Col>

                {/* Right Column: Questions for Selected Topic */}
                <Col xs={24} md={16}>
                    <Card
                        title={
                            activeTopic ? (
                                <Space>
                                    <span>{activeTopic.title}</span>
                                    <Tag color="blue">
                                        {activeTopic.questions?.length || 0}{" "}
                                        {isBg ? "въпроса" : "questions"}
                                    </Tag>
                                </Space>
                            ) : (
                                <span>{isBg ? "Въпроси" : "Questions"}</span>
                            )
                        }
                        extra={
                            activeTopic &&
                            isMember && (
                                <Button
                                    type="primary"
                                    icon={<PlusOutlined />}
                                    onClick={openCreateQuestionModal}
                                >
                                    {isBg ? "Добави въпрос" : "Add Question"}
                                </Button>
                            )
                        }
                    >
                        {!activeTopic ? (
                            <Empty
                                description={
                                    isBg
                                        ? "Изберете или създайте тема отляво, за да добавите въпроси."
                                        : "Select or create a topic on the left to manage questions."
                                }
                            />
                        ) : !activeTopic.questions || activeTopic.questions.length === 0 ? (
                            <Empty
                                description={
                                    isBg
                                        ? "Все още няма въпроси в тази тема."
                                        : "No questions in this topic yet."
                                }
                            >
                                {isMember && (
                                    <Button
                                        type="primary"
                                        icon={<PlusOutlined />}
                                        onClick={openCreateQuestionModal}
                                    >
                                        {isBg
                                            ? "Добави първия въпрос"
                                            : "Add First Question"}
                                    </Button>
                                )}
                            </Empty>
                        ) : (
                            <Space direction="vertical" style={{ width: "100%" }} size="middle">
                                {activeTopic.questions.map((q, qIdx) => {
                                    const isOwnQuestion = Boolean(
                                        userId && q.createdBy === userId
                                    );
                                    const contributorLabel = getContributorLabel(q.createdBy);

                                    const openEditVote = openProposals.find(
                                        (p) =>
                                            p.type === "edit_question" &&
                                            p.topicId === activeTopic.id &&
                                            p.questionId === q.id
                                    );
                                    const openDeleteVote = openProposals.find(
                                        (p) =>
                                            p.type === "delete_question" &&
                                            p.topicId === activeTopic.id &&
                                            p.questionId === q.id
                                    );

                                    return (
                                        <Card
                                            key={q.id || qIdx}
                                            size="small"
                                            title={
                                                <Space wrap>
                                                    <Text strong>
                                                        {qIdx + 1}. {q.question}
                                                    </Text>
                                                    {contributorLabel && (
                                                        <Tag
                                                            icon={<UserOutlined />}
                                                            color={
                                                                isOwnQuestion ? "blue" : "purple"
                                                            }
                                                        >
                                                            {contributorLabel}
                                                        </Tag>
                                                    )}
                                                    {openEditVote && (
                                                        <Tag
                                                            icon={<AuditOutlined />}
                                                            color="gold"
                                                        >
                                                            {isBg
                                                                ? `Гласува се редакция (${openEditVote.yesCount}/${openEditVote.requiredYes})`
                                                                : `Edit Vote (${openEditVote.yesCount}/${openEditVote.requiredYes})`}
                                                        </Tag>
                                                    )}
                                                    {openDeleteVote && (
                                                        <Tag
                                                            icon={<AuditOutlined />}
                                                            color="red"
                                                        >
                                                            {isBg
                                                                ? `Гласува се изтриване (${openDeleteVote.yesCount}/${openDeleteVote.requiredYes})`
                                                                : `Delete Vote (${openDeleteVote.yesCount}/${openDeleteVote.requiredYes})`}
                                                        </Tag>
                                                    )}
                                                </Space>
                                            }
                                            extra={
                                                isMember &&
                                                (isOwnQuestion ? (
                                                    <Space size="small">
                                                        <Button
                                                            type="text"
                                                            size="small"
                                                            icon={<EditOutlined />}
                                                            onClick={() =>
                                                                openEditQuestionModal(q, qIdx)
                                                            }
                                                        >
                                                            {isBg ? "Редактирай" : "Edit"}
                                                        </Button>
                                                        <Popconfirm
                                                            title={
                                                                isBg
                                                                    ? "Изтриване на вашия въпрос?"
                                                                    : "Delete your question?"
                                                            }
                                                            okText={isBg ? "Изтрий" : "Delete"}
                                                            cancelText={isBg ? "Отказ" : "Cancel"}
                                                            okButtonProps={{ danger: true }}
                                                            onConfirm={() =>
                                                                handleDeleteOwnQuestion(q, qIdx)
                                                            }
                                                        >
                                                            <Button
                                                                type="text"
                                                                danger
                                                                size="small"
                                                                icon={<DeleteOutlined />}
                                                            />
                                                        </Popconfirm>
                                                    </Space>
                                                ) : (
                                                    <Space size="small">
                                                        <Button
                                                            type="link"
                                                            size="small"
                                                            icon={<AuditOutlined />}
                                                            onClick={() =>
                                                                openEditQuestionModal(q, qIdx)
                                                            }
                                                        >
                                                            {isBg
                                                                ? "Предложи редакция"
                                                                : "Propose Edit"}
                                                        </Button>
                                                        <Button
                                                            type="link"
                                                            danger
                                                            size="small"
                                                            icon={<DeleteOutlined />}
                                                            onClick={() => {
                                                                setDeleteProposalTarget(q);
                                                                setDeleteReason("");
                                                            }}
                                                        >
                                                            {isBg
                                                                ? "Предложи изтриване"
                                                                : "Propose Delete"}
                                                        </Button>
                                                    </Space>
                                                ))
                                            }
                                        >
                                            <Space
                                                direction="vertical"
                                                style={{ width: "100%" }}
                                                size={6}
                                            >
                                                {(q.options || []).map((opt, oIdx) => (
                                                    <div
                                                        key={opt.id || oIdx}
                                                        style={{
                                                            padding: "6px 10px",
                                                            borderRadius: 6,
                                                            background: opt.isCorrect
                                                                ? "#f6ffed"
                                                                : "#fafafa",
                                                            border: opt.isCorrect
                                                                ? "1px solid #b7eb8f"
                                                                : "1px solid #f0f0f0"
                                                        }}
                                                    >
                                                        <Space align="start">
                                                            {opt.isCorrect ? (
                                                                <CheckCircleFilled
                                                                    style={{
                                                                        color: "#52c41a",
                                                                        marginTop: 4
                                                                    }}
                                                                />
                                                            ) : (
                                                                <Text
                                                                    type="secondary"
                                                                    style={{ fontWeight: 600 }}
                                                                >
                                                                    {String.fromCharCode(
                                                                        65 + oIdx
                                                                    )}
                                                                    .
                                                                </Text>
                                                            )}
                                                            <div>
                                                                <Text strong={opt.isCorrect}>
                                                                    {opt.text}
                                                                </Text>
                                                                {opt.explanation && (
                                                                    <div>
                                                                        <Text
                                                                            type="secondary"
                                                                            style={{
                                                                                fontSize: 12
                                                                            }}
                                                                        >
                                                                            {opt.explanation}
                                                                        </Text>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </Space>
                                                    </div>
                                                ))}
                                            </Space>
                                        </Card>
                                    );
                                })}
                            </Space>
                        )}
                    </Card>
                </Col>
            </Row>

            {/* Open Proposals & Majority Voting Drawer */}
            <Drawer
                open={isProposalsDrawerOpen}
                width={520}
                title={
                    <Space>
                        <AuditOutlined />
                        <span>
                            {isBg
                                ? "Активни гласувания в курса"
                                : "Course Majority Votes"}
                        </span>
                        <Tag color="blue">{openProposals.length}</Tag>
                    </Space>
                }
                onClose={() => setIsProposalsDrawerOpen(false)}
            >
                {openProposals.length === 0 ? (
                    <Empty
                        description={
                            isBg
                                ? "Няма отворени предложения за гласуване."
                                : "No open proposals right now."
                        }
                    />
                ) : (
                    <Space direction="vertical" style={{ width: "100%" }} size="middle">
                        {openProposals.map((proposal) => {
                            const myVote = Array.isArray(proposal.votes)
                                ? proposal.votes.find((v) => v.userId === userId)?.choice ||
                                null
                                : null;
                            const yesKey = `${proposal.id}:yes`;
                            const noKey = `${proposal.id}:no`;

                            return (
                                <Card key={proposal.id} size="small">
                                    {renderProposalSummary(proposal)}

                                    {proposal.reason && (
                                        <div style={{ marginTop: 8 }}>
                                            <Text type="secondary" style={{ fontSize: 12 }}>
                                                {isBg ? "Причина:" : "Reason:"}{" "}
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
                                        <Space size={6}>
                                            <Tag color="green">
                                                {isBg ? "За:" : "Yes:"} {proposal.yesCount}
                                            </Tag>
                                            <Tag color="volcano">
                                                {isBg ? "Против:" : "No:"} {proposal.noCount}
                                            </Tag>
                                            <Text type="secondary" style={{ fontSize: 12 }}>
                                                {isBg
                                                    ? `Нужни са ${proposal.requiredYes} „За“`
                                                    : `Needs ${proposal.requiredYes} Yes`}
                                            </Text>
                                        </Space>

                                        <Space size="small">
                                            <Button
                                                size="small"
                                                type={myVote === "yes" ? "primary" : "default"}
                                                icon={<CheckOutlined />}
                                                loading={votingKey === yesKey}
                                                disabled={Boolean(votingKey)}
                                                onClick={() =>
                                                    handleVoteProposal(proposal.id, "yes")
                                                }
                                            >
                                                {isBg ? "За" : "Vote Yes"}
                                            </Button>
                                            <Button
                                                size="small"
                                                danger={myVote === "no"}
                                                type={myVote === "no" ? "primary" : "default"}
                                                icon={<CloseOutlined />}
                                                loading={votingKey === noKey}
                                                disabled={Boolean(votingKey)}
                                                onClick={() =>
                                                    handleVoteProposal(proposal.id, "no")
                                                }
                                            >
                                                {isBg ? "Против" : "Vote No"}
                                            </Button>
                                        </Space>
                                    </div>
                                </Card>
                            );
                        })}
                    </Space>
                )}
            </Drawer>

            {/* Propose Delete Question Modal */}
            <Modal
                open={Boolean(deleteProposalTarget)}
                title={
                    isBg
                        ? "Предложение за изтриване на въпрос"
                        : "Propose Question Deletion"
                }
                okText={
                    isBg
                        ? "Пусни за гласуване"
                        : "Start Majority Vote"
                }
                cancelText={isBg ? "Отказ" : "Cancel"}
                okButtonProps={{ danger: true }}
                confirmLoading={submittingDeleteProposal}
                onOk={handleSubmitDeleteProposal}
                onCancel={() => {
                    setDeleteProposalTarget(null);
                    setDeleteReason("");
                }}
                destroyOnClose
            >
                <Space direction="vertical" style={{ width: "100%", marginTop: 8 }} size="middle">
                    <Alert
                        type="warning"
                        showIcon
                        icon={<ExclamationCircleOutlined />}
                        message={
                            isBg
                                ? "Тъй като въпросът е създаден от друг участник, изтриването изисква гласуване с мнозинство."
                                : "Because another member created this question, deleting it requires a majority vote."
                        }
                    />
                    {deleteProposalTarget && (
                        <Card size="small" style={{ background: "#fafafa" }}>
                            <Text strong>{deleteProposalTarget.question}</Text>
                        </Card>
                    )}
                    <div>
                        <Text strong style={{ display: "block", marginBottom: 4 }}>
                            {isBg ? "Причина (по избор)" : "Reason (optional)"}
                        </Text>
                        <Input.TextArea
                            rows={2}
                            placeholder={
                                isBg
                                    ? "напр. Дублира се с друг въпрос или съдържа остаряла информация"
                                    : "e.g., Duplicate question or outdated information"
                            }
                            value={deleteReason}
                            onChange={(e) => setDeleteReason(e.target.value)}
                        />
                    </div>
                </Space>
            </Modal>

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
                            : "Add Topic"
                }
                okText={isBg ? "Запази" : "Save"}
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
                                    ? "напр. Семантичен HTML"
                                    : "e.g., HTML & Semantic Markup"
                            }
                            onPressEnter={handleSaveTopic}
                        />
                    </Form.Item>
                </Form>
            </Modal>

            {/* Create / Edit Own / Propose Edit Question Modal */}
            <Modal
                open={isQuestionModalOpen}
                width={720}
                title={
                    questionModalMode === "propose_edit"
                        ? isBg
                            ? "Предложи редакция на въпрос (Гласуване)"
                            : "Propose Question Edit (Majority Vote)"
                        : questionModalMode === "edit_own"
                            ? isBg
                                ? "Редактиране на въпрос"
                                : "Edit Question"
                            : isBg
                                ? "Добавяне на въпрос"
                                : "Add Question"
                }
                okText={
                    questionModalMode === "propose_edit"
                        ? isBg
                            ? "Пусни редакцията за гласуване"
                            : "Propose Edit"
                        : isBg
                            ? "Запази въпроса"
                            : "Save Question"
                }
                cancelText={isBg ? "Отказ" : "Cancel"}
                confirmLoading={savingQuestion}
                onOk={handleSaveQuestion}
                onCancel={() => {
                    setIsQuestionModalOpen(false);
                    setEditingQuestion(null);
                    setQuestionModalMode("create");
                    questionForm.resetFields();
                }}
                destroyOnClose
            >
                <Form form={questionForm} layout="vertical" style={{ marginTop: 12 }}>
                    {questionModalMode === "propose_edit" && (
                        <Alert
                            type="info"
                            showIcon
                            style={{ marginBottom: 14 }}
                            message={
                                isBg
                                    ? "Редакцията на чужд въпрос стартира гласуване сред участниците в курса."
                                    : "Editing another member's question opens a majority vote among course members."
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
                                    : "Please enter the question text"
                            }
                        ]}
                    >
                        <Input.TextArea
                            rows={2}
                            placeholder={
                                isBg
                                    ? "Въведете въпроса тук..."
                                    : "Enter your question here..."
                            }
                        />
                    </Form.Item>

                    <Form.Item
                        name="correctIndex"
                        label={
                            isBg
                                ? "Отговори (маркирайте верния отговор, пренаредете или изтрийте опции)"
                                : "Answer Options (mark correct answer, reorder, or delete options)"
                        }
                    >
                        <Radio.Group style={{ width: "100%" }}>
                            <Form.List name="options">
                                {(fields, { add, remove, move }) => {
                                    const totalOptions = fields.length;

                                    return (
                                        <Space
                                            direction="vertical"
                                            style={{ width: "100%" }}
                                            size="small"
                                        >
                                            {fields.map((field, index) => {
                                                const optionLabelText =
                                                    watchedOptions?.[index]?.text?.trim() ||
                                                    (isBg
                                                        ? `Опция ${index + 1}`
                                                        : `Option ${index + 1}`);

                                                return (
                                                    <Card
                                                        key={field.key}
                                                        size="small"
                                                        style={{ background: "#fafafa" }}
                                                    >
                                                        <div
                                                            style={{
                                                                display: "flex",
                                                                alignItems: "center",
                                                                gap: 8,
                                                                marginBottom: 8
                                                            }}
                                                        >
                                                            <Tag
                                                                style={{
                                                                    margin: 0,
                                                                    fontWeight: 600
                                                                }}
                                                            >
                                                                {String.fromCharCode(65 + index)}
                                                            </Tag>

                                                            <Radio value={index}>
                                                                {isBg ? "Верен" : "Correct"}
                                                            </Radio>

                                                            <Form.Item
                                                                {...field}
                                                                name={[field.name, "text"]}
                                                                rules={[
                                                                    {
                                                                        required: true,
                                                                        message: isBg
                                                                            ? "Въведете отговор"
                                                                            : "Option text required"
                                                                    }
                                                                ]}
                                                                style={{ flex: 1, marginBottom: 0 }}
                                                            >
                                                                <Input
                                                                    placeholder={
                                                                        isBg
                                                                            ? `Отговор ${index + 1}`
                                                                            : `Option ${index + 1}`
                                                                    }
                                                                />
                                                            </Form.Item>

                                                            <Space size={2}>
                                                                <Tooltip
                                                                    title={
                                                                        isBg
                                                                            ? "Премести нагоре"
                                                                            : "Move up"
                                                                    }
                                                                >
                                                                    <Button
                                                                        type="text"
                                                                        size="small"
                                                                        icon={<ArrowUpOutlined />}
                                                                        disabled={index === 0}
                                                                        onClick={() =>
                                                                            handleMoveOption(
                                                                                move,
                                                                                index,
                                                                                index - 1,
                                                                                totalOptions
                                                                            )
                                                                        }
                                                                    />
                                                                </Tooltip>

                                                                <Tooltip
                                                                    title={
                                                                        isBg
                                                                            ? "Премести надолу"
                                                                            : "Move down"
                                                                    }
                                                                >
                                                                    <Button
                                                                        type="text"
                                                                        size="small"
                                                                        icon={<ArrowDownOutlined />}
                                                                        disabled={
                                                                            index ===
                                                                            totalOptions - 1
                                                                        }
                                                                        onClick={() =>
                                                                            handleMoveOption(
                                                                                move,
                                                                                index,
                                                                                index + 1,
                                                                                totalOptions
                                                                            )
                                                                        }
                                                                    />
                                                                </Tooltip>

                                                                {totalOptions > 2 && (
                                                                    <Popconfirm
                                                                        title={
                                                                            isBg
                                                                                ? "Изтриване на опцията?"
                                                                                : "Delete this option?"
                                                                        }
                                                                        description={optionLabelText}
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
                                                                            handleRemoveOption(
                                                                                remove,
                                                                                index
                                                                            )
                                                                        }
                                                                    >
                                                                        <Tooltip
                                                                            title={
                                                                                isBg
                                                                                    ? "Изтрий опцията"
                                                                                    : "Delete option"
                                                                            }
                                                                        >
                                                                            <Button
                                                                                type="text"
                                                                                danger
                                                                                size="small"
                                                                                icon={
                                                                                    <DeleteOutlined />
                                                                                }
                                                                            />
                                                                        </Tooltip>
                                                                    </Popconfirm>
                                                                )}
                                                            </Space>
                                                        </div>

                                                        <Form.Item
                                                            {...field}
                                                            name={[field.name, "explanation"]}
                                                            style={{ marginBottom: 0 }}
                                                        >
                                                            <Input
                                                                size="small"
                                                                placeholder={
                                                                    isBg
                                                                        ? "Обяснение защо този отговор е верен или грешен (по избор)"
                                                                        : "Explanation for why this option is right or wrong (optional)"
                                                                }
                                                            />
                                                        </Form.Item>
                                                    </Card>
                                                );
                                            })}

                                            {fields.length < 6 && (
                                                <Button
                                                    type="dashed"
                                                    block
                                                    icon={<PlusOutlined />}
                                                    onClick={() =>
                                                        add({
                                                            id: `opt-${fields.length + 1}`,
                                                            text: "",
                                                            explanation: ""
                                                        })
                                                    }
                                                >
                                                    {isBg
                                                        ? "Добави опция"
                                                        : "Add Answer Option"}
                                                </Button>
                                            )}
                                        </Space>
                                    );
                                }}
                            </Form.List>
                        </Radio.Group>
                    </Form.Item>

                    {questionModalMode === "propose_edit" && (
                        <Form.Item
                            name="reason"
                            label={
                                isBg
                                    ? "Причина за редакцията (по избор)"
                                    : "Reason for edit (optional)"
                            }
                        >
                            <Input
                                placeholder={
                                    isBg
                                        ? "напр. По-ясно обяснение на опция Б"
                                        : "e.g., Clarified explanation on option B"
                                }
                            />
                        </Form.Item>
                    )}
                </Form>
            </Modal>
        </div>
    );
}