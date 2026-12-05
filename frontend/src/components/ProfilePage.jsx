import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    Alert,
    Badge,
    Button,
    Card,
    Divider,
    Empty,
    Form,
    Input,
    List,
    Modal,
    Popconfirm,
    Space,
    Spin,
    Tag,
    Tooltip,
    Typography,
    message
} from "antd";
import {
    ArrowLeftOutlined,
    AuditOutlined,
    CheckOutlined,
    CloseOutlined,
    CopyOutlined,
    EditOutlined,
    KeyOutlined,
    LinkOutlined,
    LogoutOutlined,
    PlayCircleOutlined,
    PlusOutlined,
    SearchOutlined,
    TeamOutlined,
    UserAddOutlined,
    UserOutlined
} from "@ant-design/icons";
import { useLanguage } from "../App";
import { useUserProfile } from "../context/UserProfileContext";
import { socket } from "../socket";

const { Title, Text } = Typography;

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

function normalizeSlug(rawSlug) {
    return typeof rawSlug === "string" ? rawSlug.trim().toLowerCase() : "";
}

function getCourseSlug(course) {
    return course?.slug || course?.id;
}

function getCourseQuestionTotal(course) {
    if (!Array.isArray(course?.topics)) return 0;
    return course.topics.reduce((sum, topic) => {
        if (typeof topic?.questionCount === "number") return sum + topic.questionCount;
        if (Array.isArray(topic?.questions)) return sum + topic.questions.length;
        return sum;
    }, 0);
}

function isUserMemberOfCourse(course, userId) {
    if (!course || !userId) return false;
    if (Array.isArray(course.members) && course.members.some((m) => m?.userId === userId)) {
        return true;
    }
    return Boolean(course.createdBy && course.createdBy === userId);
}

function getCourseMemberCount(course) {
    if (!course) return 1;
    if (Array.isArray(course.members) && course.members.length > 0) {
        return course.members.length;
    }
    return typeof course.memberCount === "number" && course.memberCount > 0
        ? course.memberCount
        : 1;
}

function extractInviteCode(rawInput) {
    const trimmed = String(rawInput || "").trim();
    if (!trimmed) return "";
    const match = trimmed.match(/\/join\/([A-Za-z0-9_-]+)/i);
    if (match?.[1]) {
        return match[1].toUpperCase();
    }
    return trimmed.toUpperCase();
}

export default function ProfilePage() {
    const navigate = useNavigate();
    const { lang } = useLanguage();
    const isBg = lang === "bg";

    const {
        userId,
        recoveryCode,
        displayName,
        loading: profileLoading,
        recoverProfile
    } = useUserProfile();

    const [courses, setCourses] = useState([]);
    const [profileNames, setProfileNames] = useState({});
    const [loadingCourses, setLoadingCourses] = useState(true);
    const [fetchError, setFetchError] = useState(null);
    const [searchQuery, setSearchQuery] = useState("");

    // Copy feedback states
    const [copiedRecovery, setCopiedRecovery] = useState(false);
    const [copiedInviteSlug, setCopiedInviteSlug] = useState(null);

    // Recover Account Modal
    const [isRecoverModalOpen, setIsRecoverModalOpen] = useState(false);
    const [recoverInput, setRecoverInput] = useState("");
    const [recovering, setRecovering] = useState(false);

    // Join via Invite Code Modal
    const [isJoinModalOpen, setIsJoinModalOpen] = useState(false);
    const [inviteInput, setInviteInput] = useState("");
    const [joiningCourse, setJoiningCourse] = useState(false);

    // Create / Edit Course Metadata Modal
    const [isCourseModalOpen, setIsCourseModalOpen] = useState(false);
    const [editingCourse, setEditingCourse] = useState(null);
    const [savingCourse, setSavingCourse] = useState(false);

    // Open Votes Modal for a Course
    const [votesModalSlug, setVotesModalSlug] = useState(null);
    const [votingKey, setVotingKey] = useState(null);

    // Leaving course state
    const [leavingSlug, setLeavingSlug] = useState(null);

    const [form] = Form.useForm();

    const resolveProfileNames = useCallback(async (coursesList, signal) => {
        const ids = new Set();
        for (const c of coursesList || []) {
            for (const m of c?.members || []) {
                if (m?.userId) ids.add(m.userId);
            }
            for (const p of c?.proposals || []) {
                if (p?.proposedBy) ids.add(p.proposedBy);
                if (p?.targetUserId) ids.add(p.targetUserId);
            }
        }
        if (ids.size === 0) return;

        try {
            const url = new URL(`${API_BASE}/api/profiles`);
            url.searchParams.set("userIds", Array.from(ids).join(","));
            const res = await fetch(url.toString(), { signal });
            if (!res.ok) return;

            const data = await res.json();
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

    const loadUserCourses = useCallback(
        async (signal) => {
            if (!userId) {
                setCourses([]);
                setLoadingCourses(false);
                return;
            }

            setLoadingCourses(true);
            setFetchError(null);

            try {
                const url = new URL(`${API_BASE}/api/courses`);
                url.searchParams.set("userId", userId);

                const res = await fetch(url.toString(), { signal });
                if (!res.ok) {
                    throw new Error(`Failed to load courses (${res.status})`);
                }

                const data = await res.json();
                const allCourses = Array.isArray(data.courses) ? data.courses : [];
                const memberCourses = allCourses.filter((c) =>
                    isUserMemberOfCourse(c, userId)
                );

                if (!signal?.aborted) {
                    setCourses(memberCourses);
                    resolveProfileNames(memberCourses, signal);
                }
            } catch (err) {
                if (err?.name === "AbortError") return;
                if (!signal?.aborted) {
                    setFetchError(
                        err.message ||
                            (isBg
                                ? "Неуспешно зареждане на курсовете."
                                : "Could not load your courses.")
                    );
                }
            } finally {
                if (!signal?.aborted) {
                    setLoadingCourses(false);
                }
            }
        },
        [userId, isBg, resolveProfileNames]
    );

    useEffect(() => {
        if (profileLoading) return;
        const controller = new AbortController();
        loadUserCourses(controller.signal);
        return () => controller.abort();
    }, [profileLoading, loadUserCourses]);

    const subscribedSlugsKey = useMemo(
        () =>
            courses
                .map((c) => normalizeSlug(getCourseSlug(c)))
                .filter(Boolean)
                .sort()
                .join(","),
        [courses]
    );

    // Real-time Socket.io sync for open votes, members, and course updates
    useEffect(() => {
        if (!subscribedSlugsKey) return;
        const slugs = subscribedSlugsKey.split(",");

        const subscribeAll = () => {
            for (const s of slugs) {
                socket.emit("course:subscribe", { slug: s });
            }
        };

        subscribeAll();
        socket.on("connect", subscribeAll);

        const handleCourseUpdated = (payload = {}) => {
            const updatedSlug = normalizeSlug(payload.slug);
            const incoming = payload.course;
            if (!updatedSlug || !incoming) return;

            setCourses((prev) => {
                // If the current user is no longer a member (e.g. left on another tab), remove it
                if (userId && !isUserMemberOfCourse(incoming, userId)) {
                    return prev.filter(
                        (c) => normalizeSlug(getCourseSlug(c)) !== updatedSlug
                    );
                }

                return prev.map((existing) => {
                    if (normalizeSlug(getCourseSlug(existing)) !== updatedSlug) {
                        return existing;
                    }
                    return {
                        ...existing,
                        ...incoming,
                        // Preserve inviteCode since socket broadcasts omit it
                        inviteCode: incoming.inviteCode || existing.inviteCode || ""
                    };
                });
            });

            resolveProfileNames([incoming]);
        };

        socket.on("course:updated", handleCourseUpdated);

        return () => {
            socket.off("connect", subscribeAll);
            socket.off("course:updated", handleCourseUpdated);
            for (const s of slugs) {
                socket.emit("course:unsubscribe", { slug: s });
            }
        };
    }, [subscribedSlugsKey, userId, resolveProfileNames]);

    const getUserLabel = useCallback(
        (targetId) => {
            if (!targetId) return "";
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

    const activeVotesCourse = useMemo(
        () => courses.find((c) => getCourseSlug(c) === votesModalSlug) || null,
        [courses, votesModalSlug]
    );

    const openVotesTotal = useMemo(
        () =>
            courses.reduce((sum, c) => {
                const openCount = Array.isArray(c.proposals)
                    ? c.proposals.filter((p) => p?.status === "open").length
                    : typeof c.openProposalCount === "number"
                        ? c.openProposalCount
                        : 0;
                return sum + openCount;
            }, 0),
        [courses]
    );

    const filteredCourses = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return courses;
        return courses.filter(
            (c) =>
                c.title?.toLowerCase().includes(q) ||
                c.subject?.toLowerCase().includes(q) ||
                getCourseSlug(c)?.toLowerCase().includes(q)
        );
    }, [courses, searchQuery]);

    const handleCopyRecoveryCode = async () => {
        if (!recoveryCode) return;
        try {
            await navigator.clipboard.writeText(recoveryCode);
            setCopiedRecovery(true);
            message.success(
                isBg ? "Кодът за възстановяване е копиран!" : "Recovery code copied!"
            );
            setTimeout(() => setCopiedRecovery(false), 2000);
        } catch {
            message.error(isBg ? "Неуспешно копиране." : "Failed to copy code.");
        }
    };

    const handleCopyInviteLink = async (course) => {
        const slug = getCourseSlug(course);
        const code = course?.inviteCode;
        if (!code) return;

        const inviteUrl = `${window.location.origin}/join/${encodeURIComponent(code)}`;
        try {
            await navigator.clipboard.writeText(inviteUrl);
            setCopiedInviteSlug(slug);
            message.success(
                isBg
                    ? "Връзката за покана е копирана!"
                    : "Invite link copied to clipboard!"
            );
            setTimeout(() => {
                setCopiedInviteSlug((prev) => (prev === slug ? null : prev));
            }, 2000);
        } catch {
            message.error(
                isBg ? "Неуспешно копиране на връзката." : "Failed to copy invite link."
            );
        }
    };

    const handleRecoverAccount = async () => {
        const code = recoverInput.trim().toUpperCase();
        if (!code) {
            message.warning(
                isBg ? "Въведете код за възстановяване." : "Please enter a recovery code."
            );
            return;
        }

        setRecovering(true);
        try {
            if (typeof recoverProfile === "function") {
                await recoverProfile(code);
            } else {
                const res = await fetch(`${API_BASE}/api/profile/recover`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ recoveryCode: code })
                });
                const data = await res.json();
                if (!res.ok) {
                    throw new Error(data.error || "Recovery failed");
                }
            }

            message.success(isBg ? "Профилът е възстановен!" : "Account recovered!");
            setIsRecoverModalOpen(false);
            setRecoverInput("");
        } catch (err) {
            message.error(
                err.message ||
                    (isBg ? "Невалиден код за възстановяване." : "Invalid recovery code.")
            );
        } finally {
            setRecovering(false);
        }
    };

    const handleJoinByInvite = async () => {
        const code = extractInviteCode(inviteInput);
        if (!code) {
            message.warning(
                isBg
                    ? "Въведете код или връзка за покана."
                    : "Please enter an invite code or link."
            );
            return;
        }
        if (!userId) return;

        setJoiningCourse(true);
        try {
            const res = await fetch(`${API_BASE}/api/courses/join`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ userId, inviteCode: code })
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to join course");
            }

            const joinedCourse = data.course;
            if (joinedCourse) {
                const joinedSlug = getCourseSlug(joinedCourse);
                setCourses((prev) => {
                    const exists = prev.some((c) => getCourseSlug(c) === joinedSlug);
                    return exists
                        ? prev.map((c) =>
                            getCourseSlug(c) === joinedSlug ? { ...c, ...joinedCourse } : c
                        )
                        : [joinedCourse, ...prev];
                });
                resolveProfileNames([joinedCourse]);
            }

            message.success(
                data.alreadyMember
                    ? isBg
                        ? "Вече сте съсобственик в този курс."
                        : "You are already a co-owner of this course."
                    : isBg
                        ? "Присъединихте се като съсобственик!"
                        : "Joined course as co-owner!"
            );
            setIsJoinModalOpen(false);
            setInviteInput("");
        } catch (err) {
            message.error(
                err.message ||
                    (isBg ? "Невалиден код за покана." : "Invalid or expired invite code.")
            );
        } finally {
            setJoiningCourse(false);
        }
    };

    const handleVoteProposal = async (course, proposalId, choice) => {
        const slug = getCourseSlug(course);
        if (!slug || !userId || !proposalId) return;

        const key = `${slug}:${proposalId}:${choice}`;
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
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to record vote");
            }

            if (data.course) {
                setCourses((prev) =>
                    prev.map((c) =>
                        getCourseSlug(c) === slug
                            ? {
                                ...c,
                                ...data.course,
                                inviteCode: data.course.inviteCode || c.inviteCode || ""
                            }
                            : c
                    )
                );
                resolveProfileNames([data.course]);
            }

            const status = data.proposal?.status;
            if (status === "approved") {
                message.success(
                    isBg
                        ? "Мнозинството одобри предложението!"
                        : "Majority approved — change applied!"
                );
            } else if (status === "rejected") {
                message.info(
                    isBg
                        ? "Предложението беше отхвърлено."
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
            message.error(err.message || "Failed to submit vote");
        } finally {
            setVotingKey(null);
        }
    };

    const openCreateModal = () => {
        setEditingCourse(null);
        form.setFieldsValue({ title: "", subject: "" });
        setIsCourseModalOpen(true);
    };

    const openEditMetadataModal = (course) => {
        setEditingCourse(course);
        form.setFieldsValue({
            title: course.title,
            subject: course.subject
        });
        setIsCourseModalOpen(true);
    };

    const handleSaveCourseMetadata = async () => {
        try {
            const values = await form.validateFields();
            if (!userId) return;

            setSavingCourse(true);

            if (editingCourse) {
                const slug = getCourseSlug(editingCourse);
                const memberCount = getCourseMemberCount(editingCourse);

                if (memberCount <= 1) {
                    const res = await fetch(
                        `${API_BASE}/api/courses/${encodeURIComponent(slug)}`,
                        {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                userId,
                                title: values.title.trim(),
                                subject: values.subject.trim()
                            })
                        }
                    );
                    const data = await res.json();
                    if (!res.ok) throw new Error(data.error || "Failed to update course");

                    setCourses((prev) =>
                        prev.map((c) =>
                            getCourseSlug(c) === slug
                                ? {
                                    ...c,
                                    ...data,
                                    inviteCode: data.inviteCode || c.inviteCode || ""
                                }
                                : c
                        )
                    );
                    message.success(isBg ? "Курсът е обновен." : "Course updated.");
                } else {
                    const res = await fetch(
                        `${API_BASE}/api/courses/${encodeURIComponent(slug)}/proposals`,
                        {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                userId,
                                type: "edit_course",
                                title: values.title.trim(),
                                subject: values.subject.trim()
                            })
                        }
                    );
                    const data = await res.json();
                    if (!res.ok) {
                        throw new Error(data.error || "Failed to propose course update");
                    }

                    if (data.course) {
                        setCourses((prev) =>
                            prev.map((c) =>
                                getCourseSlug(c) === slug
                                    ? {
                                        ...c,
                                        ...data.course,
                                        inviteCode: data.course.inviteCode || c.inviteCode || ""
                                    }
                                    : c
                            )
                        );
                    }
                    message.success(
                        isBg
                            ? "Предложението за промяна е пуснато за гласуване!"
                            : "Course update proposed for majority vote!"
                    );
                }
            } else {
                const res = await fetch(`${API_BASE}/api/courses`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        userId,
                        title: values.title.trim(),
                        subject: values.subject.trim(),
                        topics: []
                    })
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || "Failed to create course");

                setCourses((prev) => [data, ...prev]);
                message.success(isBg ? "Курсът е създаден!" : "Course created!");
            }

            setIsCourseModalOpen(false);
            setEditingCourse(null);
            form.resetFields();
        } catch (err) {
            if (err?.errorFields) return;
            message.error(err.message || "Failed to save course");
        } finally {
            setSavingCourse(false);
        }
    };

    const handleLeaveCourse = async (course) => {
        const slug = getCourseSlug(course);
        if (!slug || !userId) return;

        setLeavingSlug(slug);
        try {
            const res = await fetch(
                `${API_BASE}/api/courses/${encodeURIComponent(slug)}`,
                {
                    method: "DELETE",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ userId })
                }
            );
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Failed to leave course");

            setCourses((prev) => prev.filter((c) => getCourseSlug(c) !== slug));
            if (votesModalSlug === slug) {
                setVotesModalSlug(null);
            }

            message.success(
                data.deleted
                    ? isBg
                        ? "Напуснахте курса (беше изтрит, тъй като няма други участници)."
                        : "Left course (deleted since no members remained)."
                    : isBg
                        ? "Напуснахте съвместния курс."
                        : "Left collaborative course."
            );
        } catch (err) {
            message.error(err.message || "Failed to leave course");
        } finally {
            setLeavingSlug(null);
        }
    };

    const renderProposalSummary = (course, proposal) => {
        const proposerName = getUserLabel(proposal.proposedBy);
        const targetTopic = Array.isArray(course?.topics)
            ? course.topics.find((t) => t.id === proposal.topicId)
            : null;

        switch (proposal.type) {
            case "join_course": {
                const applicantName = getUserLabel(proposal.targetUserId);
                return (
                    <div>
                        <Tag color="cyan">
                            {isBg ? "Заявка за присъединяване" : "Join Request"}
                        </Tag>
                        <Text strong>{applicantName}</Text>{" "}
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
                        <Text strong>{proposerName}</Text>{" "}
                        <Text type="secondary">
                            {isBg
                                ? `предлага промяна във въпрос от „${targetTopic?.title || "тема"}“:`
                                : `proposes editing a question in "${targetTopic?.title || "topic"}":`}
                        </Text>
                        {proposal.proposedQuestion?.question && (
                            <div style={{ marginTop: 6 }}>
                                <Text strong>{proposal.proposedQuestion.question}</Text>
                            </div>
                        )}
                    </div>
                );

            case "delete_question":
                return (
                    <div>
                        <Tag color="red">
                            {isBg ? "Изтриване на въпрос" : "Delete Question"}
                        </Tag>
                        <Text strong>{proposerName}</Text>{" "}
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
                        <Text strong>{proposerName}</Text>{" "}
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
                        <Text strong>{proposerName}</Text>{" "}
                        <Text type="secondary">
                            {isBg
                                ? "предлага промяна на курса:"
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

    if (profileLoading) {
        return (
            <div style={{ padding: 48, textAlign: "center" }}>
                <Spin size="large" />
            </div>
        );
    }

    const editingCourseMemberCount = editingCourse
        ? getCourseMemberCount(editingCourse)
        : 1;

    return (
        <div
            style={{
                maxWidth: 980,
                width: "100%",
                margin: "0 auto",
                padding: "24px 16px 48px"
            }}
        >
            {/* Top Back Navigation */}
            <div style={{ marginBottom: 16 }}>
                <Button
                    type="text"
                    icon={<ArrowLeftOutlined />}
                    onClick={() => navigate("/")}
                    style={{ paddingInline: 0 }}
                >
                    {isBg ? "Обратно към тестовете" : "Back to Quiz Builder"}
                </Button>
            </div>

            {/* Zone A: Account & Recovery Header */}
            <Card style={{ marginBottom: 24 }}>
                <div
                    style={{
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 16
                    }}
                >
                    <Space align="center" size="middle">
                        <div
                            style={{
                                width: 48,
                                height: 48,
                                borderRadius: "50%",
                                background: "#e6f4ff",
                                color: "#1677ff",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                fontSize: 22
                            }}
                        >
                            <UserOutlined />
                        </div>
                        <div>
                            <Title level={4} style={{ margin: 0 }}>
                                {displayName || (isBg ? "Моят профил" : "My Profile")}
                            </Title>
                            <Text type="secondary" style={{ fontSize: 12 }}>
                                ID: {userId || "—"}
                            </Text>
                        </div>
                    </Space>

                    {/* Recovery Code Controls */}
                    <Space wrap>
                        <div
                            style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 8,
                                padding: "6px 12px",
                                borderRadius: 8,
                                background: "#fafafa",
                                border: "1px solid #d9d9d9"
                            }}
                        >
                            <KeyOutlined style={{ color: "#8c8c8c" }} />
                            <Text type="secondary" style={{ fontSize: 12 }}>
                                {isBg ? "Код:" : "Recovery Code:"}
                            </Text>
                            <Text code strong style={{ margin: 0, fontSize: 14 }}>
                                {recoveryCode || "—"}
                            </Text>
                            <Tooltip
                                title={
                                    copiedRecovery
                                        ? isBg
                                            ? "Копирано"
                                            : "Copied"
                                        : isBg
                                            ? "Копирай кода"
                                            : "Copy code"
                                }
                            >
                                <Button
                                    size="small"
                                    type="text"
                                    icon={
                                        copiedRecovery ? (
                                            <CheckOutlined style={{ color: "#52c41a" }} />
                                        ) : (
                                            <CopyOutlined />
                                        )
                                    }
                                    onClick={handleCopyRecoveryCode}
                                    disabled={!recoveryCode}
                                />
                            </Tooltip>
                        </div>

                        <Button
                            icon={<KeyOutlined />}
                            onClick={() => setIsRecoverModalOpen(true)}
                        >
                            {isBg ? "Възстанови профил" : "Switch / Recover"}
                        </Button>
                    </Space>
                </div>
            </Card>

            {/* Zone B: Co-Owned Collaborative Courses */}
            <Card
                title={
                    <Space size={8}>
                        <TeamOutlined />
                        <span>
                            {isBg
                                ? "Моите съвместни курсове"
                                : "My Collaborative Courses"}
                        </span>
                        <Tag color="blue" style={{ margin: 0 }}>
                            {courses.length}
                        </Tag>
                        {openVotesTotal > 0 && (
                            <Badge count={openVotesTotal} size="small" />
                        )}
                    </Space>
                }
                extra={
                    <Space wrap>
                        <Button
                            icon={<UserAddOutlined />}
                            onClick={() => setIsJoinModalOpen(true)}
                        >
                            {isBg ? "Присъедини се с код" : "Join with Code"}
                        </Button>
                        <Button
                            type="primary"
                            icon={<PlusOutlined />}
                            onClick={openCreateModal}
                        >
                            {isBg ? "Нов курс" : "New Course"}
                        </Button>
                    </Space>
                }
            >
                {courses.length > 0 && (
                    <div style={{ marginBottom: 16 }}>
                        <Input
                            allowClear
                            prefix={<SearchOutlined style={{ color: "#bfbfbf" }} />}
                            placeholder={
                                isBg
                                    ? "Търси по заглавие или предмет..."
                                    : "Filter by title or subject..."
                            }
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            style={{ maxWidth: 360 }}
                        />
                    </div>
                )}

                {loadingCourses ? (
                    <div style={{ padding: 36, textAlign: "center" }}>
                        <Spin />
                    </div>
                ) : fetchError ? (
                    <Alert
                        type="error"
                        showIcon
                        message={isBg ? "Грешка при зареждане" : "Error loading courses"}
                        description={fetchError}
                    />
                ) : courses.length === 0 ? (
                    <Empty
                        description={
                            isBg
                                ? "Все още не участвате в нито един курс. Създайте нов или се присъединете чрез код."
                                : "You haven't joined or created any courses yet."
                        }
                    >
                        <Space wrap>
                            <Button
                                type="primary"
                                icon={<PlusOutlined />}
                                onClick={openCreateModal}
                            >
                                {isBg ? "Създай курс" : "Create Course"}
                            </Button>
                            <Button
                                icon={<UserAddOutlined />}
                                onClick={() => setIsJoinModalOpen(true)}
                            >
                                {isBg ? "Въведи код за покана" : "Join with Code"}
                            </Button>
                        </Space>
                    </Empty>
                ) : filteredCourses.length === 0 ? (
                    <Empty
                        description={
                            isBg
                                ? "Няма намерени курсове."
                                : "No matching courses found."
                        }
                    />
                ) : (
                    <List
                        itemLayout="vertical"
                        dataSource={filteredCourses}
                        renderItem={(course) => {
                            const slug = getCourseSlug(course);
                            const topicCount = Array.isArray(course.topics)
                                ? course.topics.length
                                : 0;
                            const questionCount = getCourseQuestionTotal(course);
                            const memberCount = getCourseMemberCount(course);
                            const openProposals = Array.isArray(course.proposals)
                                ? course.proposals.filter((p) => p?.status === "open")
                                : [];

                            return (
                                <List.Item
                                    key={slug}
                                    actions={[
                                        <Button
                                            key="topics"
                                            type="link"
                                            size="small"
                                            icon={<EditOutlined />}
                                            onClick={() =>
                                                navigate(
                                                    `/profile/courses/${encodeURIComponent(slug)}`
                                                )
                                            }
                                            style={{ paddingInline: 0 }}
                                        >
                                            {isBg
                                                ? "Теми и въпроси"
                                                : "Topics & Questions"}
                                        </Button>,
                                        <Button
                                            key="edit-meta"
                                            type="link"
                                            size="small"
                                            onClick={() => openEditMetadataModal(course)}
                                            style={{ paddingInline: 0 }}
                                        >
                                            {memberCount <= 1
                                                ? isBg
                                                    ? "Редактирай"
                                                    : "Edit Info"
                                                : isBg
                                                    ? "Предложи промяна"
                                                    : "Propose Edit"}
                                        </Button>,
                                        <Button
                                            key="practice"
                                            type="link"
                                            size="small"
                                            icon={<PlayCircleOutlined />}
                                            disabled={questionCount === 0}
                                            onClick={() => navigate("/")}
                                            style={{ paddingInline: 0 }}
                                        >
                                            {isBg ? "Тествай" : "Quiz"}
                                        </Button>,
                                        <Popconfirm
                                            key="leave"
                                            title={
                                                memberCount <= 1
                                                    ? isBg
                                                        ? "Напускане и изтриване на курса?"
                                                        : "Leave and delete this course?"
                                                    : isBg
                                                        ? "Напускане на съвместния курс?"
                                                        : "Leave this collaborative course?"
                                            }
                                            description={
                                                memberCount <= 1
                                                    ? isBg
                                                        ? "Тъй като сте единственият участник, курсът ще бъде изтрит."
                                                        : "Since you are the only member, the course will be deleted."
                                                    : isBg
                                                        ? "Ще загубите права за редакция и гласуване, но вашите въпроси остават в курса."
                                                        : "You will no longer edit or vote in this course, while your contributed questions remain."
                                            }
                                            okText={isBg ? "Напусни" : "Leave"}
                                            cancelText={isBg ? "Отказ" : "Cancel"}
                                            okButtonProps={{ danger: true }}
                                            onConfirm={() => handleLeaveCourse(course)}
                                        >
                                            <Button
                                                type="link"
                                                danger
                                                size="small"
                                                icon={<LogoutOutlined />}
                                                loading={leavingSlug === slug}
                                                style={{ paddingInline: 0 }}
                                            >
                                                {isBg ? "Напусни" : "Leave"}
                                            </Button>
                                        </Popconfirm>
                                    ]}
                                    extra={
                                        <Space direction="vertical" align="end" size={6}>
                                            <Space size={6} wrap>
                                                <Tag
                                                    icon={<TeamOutlined />}
                                                    color="purple"
                                                    style={{ margin: 0 }}
                                                >
                                                    {memberCount}{" "}
                                                    {isBg
                                                        ? memberCount === 1
                                                            ? "съсобственик"
                                                            : "съсобственици"
                                                        : memberCount === 1
                                                            ? "member"
                                                            : "members"}
                                                </Tag>

                                                <Badge
                                                    count={openProposals.length}
                                                    size="small"
                                                >
                                                    <Button
                                                        size="small"
                                                        icon={<AuditOutlined />}
                                                        type={
                                                            openProposals.length > 0
                                                                ? "primary"
                                                                : "default"
                                                        }
                                                        ghost={openProposals.length > 0}
                                                        onClick={() =>
                                                            setVotesModalSlug(slug)
                                                        }
                                                    >
                                                        {isBg ? "Гласувания" : "Votes"}
                                                    </Button>
                                                </Badge>
                                            </Space>

                                            {course.inviteCode && (
                                                <Button
                                                    size="small"
                                                    icon={
                                                        copiedInviteSlug === slug ? (
                                                            <CheckOutlined
                                                                style={{
                                                                    color: "#52c41a"
                                                                }}
                                                            />
                                                        ) : (
                                                            <LinkOutlined />
                                                        )
                                                    }
                                                    onClick={() =>
                                                        handleCopyInviteLink(course)
                                                    }
                                                >
                                                    {copiedInviteSlug === slug
                                                        ? isBg
                                                            ? "Копирано!"
                                                            : "Link Copied!"
                                                        : isBg
                                                            ? `Покана (${course.inviteCode})`
                                                            : `Copy Invite (${course.inviteCode})`}
                                                </Button>
                                            )}

                                            <Text type="secondary" style={{ fontSize: 12 }}>
                                                {topicCount}{" "}
                                                {isBg
                                                    ? topicCount === 1
                                                        ? "тема"
                                                        : "теми"
                                                    : topicCount === 1
                                                        ? "topic"
                                                        : "topics"}{" "}
                                                · {questionCount}{" "}
                                                {isBg
                                                    ? questionCount === 1
                                                        ? "въпрос"
                                                        : "въпроса"
                                                    : questionCount === 1
                                                        ? "question"
                                                        : "questions"}
                                            </Text>
                                        </Space>
                                    }
                                >
                                    <List.Item.Meta
                                        title={
                                            <Space wrap>
                                                <span
                                                    style={{ cursor: "pointer" }}
                                                    onClick={() =>
                                                        navigate(
                                                            `/profile/courses/${encodeURIComponent(slug)}`
                                                        )
                                                    }
                                                >
                                                    {course.title}
                                                </span>
                                                <Tag color="geekblue">{course.subject}</Tag>
                                            </Space>
                                        }
                                        description={
                                            <Text type="secondary" style={{ fontSize: 12 }}>
                                                /{slug}
                                            </Text>
                                        }
                                    />
                                </List.Item>
                            );
                        }}
                    />
                )}
            </Card>

            {/* Open Proposals & Majority Voting Modal */}
            <Modal
                open={Boolean(activeVotesCourse)}
                width={560}
                title={
                    activeVotesCourse ? (
                        <Space>
                            <AuditOutlined />
                            <span>
                                {isBg
                                    ? `Гласувания — ${activeVotesCourse.title}`
                                    : `Majority Votes — ${activeVotesCourse.title}`}
                            </span>
                        </Space>
                    ) : (
                        ""
                    )
                }
                footer={
                    <Space>
                        {activeVotesCourse && (
                            <Button
                                onClick={() => {
                                    const s = getCourseSlug(activeVotesCourse);
                                    setVotesModalSlug(null);
                                    navigate(`/profile/courses/${encodeURIComponent(s)}`);
                                }}
                            >
                                {isBg ? "Отвори редактора" : "Open Course Editor"}
                            </Button>
                        )}
                        <Button type="primary" onClick={() => setVotesModalSlug(null)}>
                            {isBg ? "Затвори" : "Done"}
                        </Button>
                    </Space>
                }
                onCancel={() => setVotesModalSlug(null)}
                destroyOnClose
            >
                {!activeVotesCourse ||
                !Array.isArray(activeVotesCourse.proposals) ||
                activeVotesCourse.proposals.filter((p) => p?.status === "open").length ===
                    0 ? (
                    <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description={
                            isBg
                                ? "Няма активни гласувания в този курс."
                                : "No open proposals in this course right now."
                        }
                    />
                ) : (
                    <Space
                        direction="vertical"
                        style={{ width: "100%", marginTop: 8 }}
                        size="middle"
                    >
                        {activeVotesCourse.proposals
                            .filter((p) => p?.status === "open")
                            .map((proposal) => {
                                const slug = getCourseSlug(activeVotesCourse);
                                const myVote = Array.isArray(proposal.votes)
                                    ? proposal.votes.find((v) => v.userId === userId)
                                        ?.choice || null
                                    : null;
                                const yesKey = `${slug}:${proposal.id}:yes`;
                                const noKey = `${slug}:${proposal.id}:no`;

                                return (
                                    <Card key={proposal.id} size="small">
                                        {renderProposalSummary(activeVotesCourse, proposal)}

                                        {proposal.reason && (
                                            <div style={{ marginTop: 6 }}>
                                                <Text
                                                    type="secondary"
                                                    style={{ fontSize: 12 }}
                                                >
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
                                                    {isBg ? "За:" : "Yes:"}{" "}
                                                    {proposal.yesCount}
                                                </Tag>
                                                <Tag color="volcano">
                                                    {isBg ? "Против:" : "No:"}{" "}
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
                                                    loading={votingKey === yesKey}
                                                    disabled={Boolean(votingKey)}
                                                    onClick={() =>
                                                        handleVoteProposal(
                                                            activeVotesCourse,
                                                            proposal.id,
                                                            "yes"
                                                        )
                                                    }
                                                >
                                                    {isBg ? "За" : "Vote Yes"}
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
                                                    loading={votingKey === noKey}
                                                    disabled={Boolean(votingKey)}
                                                    onClick={() =>
                                                        handleVoteProposal(
                                                            activeVotesCourse,
                                                            proposal.id,
                                                            "no"
                                                        )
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
            </Modal>

            {/* Create / Edit Course Metadata Modal */}
            <Modal
                open={isCourseModalOpen}
                title={
                    editingCourse
                        ? editingCourseMemberCount <= 1
                            ? isBg
                                ? "Редактиране на курс"
                                : "Edit Course Info"
                            : isBg
                                ? "Предложи промяна на курса (Гласуване)"
                                : "Propose Course Update (Majority Vote)"
                        : isBg
                            ? "Създаване на нов съвместен курс"
                            : "Create New Collaborative Course"
                }
                okText={
                    editingCourse
                        ? editingCourseMemberCount <= 1
                            ? isBg
                                ? "Запази"
                                : "Save"
                            : isBg
                                ? "Пусни за гласуване"
                                : "Propose Update"
                        : isBg
                            ? "Създай"
                            : "Create"
                }
                cancelText={isBg ? "Отказ" : "Cancel"}
                confirmLoading={savingCourse}
                onOk={handleSaveCourseMetadata}
                onCancel={() => {
                    setIsCourseModalOpen(false);
                    setEditingCourse(null);
                    form.resetFields();
                }}
                destroyOnClose
            >
                <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
                    {editingCourse && editingCourseMemberCount > 1 && (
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
                                isBg ? "напр. Информатика" : "e.g., Computer Science"
                            }
                        />
                    </Form.Item>
                </Form>
            </Modal>

            {/* Join Collaborative Course Modal */}
            <Modal
                open={isJoinModalOpen}
                title={
                    isBg
                        ? "Присъединяване с код за покана"
                        : "Join with Invite Code"
                }
                okText={isBg ? "Присъедини се" : "Join Course"}
                cancelText={isBg ? "Отказ" : "Cancel"}
                confirmLoading={joiningCourse}
                onOk={handleJoinByInvite}
                onCancel={() => {
                    setIsJoinModalOpen(false);
                    setInviteInput("");
                }}
                destroyOnClose
            >
                <Space direction="vertical" style={{ width: "100%", marginTop: 8 }}>
                    <Text type="secondary">
                        {isBg
                            ? "Поставете връзката за покана или 8-символния код, за да станете съсобственик веднага."
                            : "Paste the invite link or 8-character code to join as a co-owner right away."}
                    </Text>
                    <Input
                        size="large"
                        placeholder="e.g., A1B2C3D4 or https://.../join/A1B2C3D4"
                        value={inviteInput}
                        onChange={(e) => setInviteInput(e.target.value)}
                        onPressEnter={handleJoinByInvite}
                    />
                </Space>
            </Modal>

            {/* Recover Account Modal */}
            <Modal
                open={isRecoverModalOpen}
                title={isBg ? "Възстановяване на профил" : "Recover Account"}
                okText={isBg ? "Възстанови" : "Recover"}
                cancelText={isBg ? "Отказ" : "Cancel"}
                confirmLoading={recovering}
                onOk={handleRecoverAccount}
                onCancel={() => {
                    setIsRecoverModalOpen(false);
                    setRecoverInput("");
                }}
                destroyOnClose
            >
                <Space direction="vertical" style={{ width: "100%", marginTop: 8 }}>
                    <Text type="secondary">
                        {isBg
                            ? "Въведете 8-символния код за възстановяване от другото си устройство, за да заредите курсовете си."
                            : "Enter the 8-character recovery code from your other device to load your saved courses."}
                    </Text>
                    <Input
                        size="large"
                        placeholder="e.g., A1B2C3D4"
                        value={recoverInput}
                        onChange={(e) => setRecoverInput(e.target.value.toUpperCase())}
                        onPressEnter={handleRecoverAccount}
                        maxLength={16}
                    />
                </Space>
            </Modal>
        </div>
    );
}