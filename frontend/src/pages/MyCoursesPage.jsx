import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    Alert,
    Badge,
    Button,
    Card,
    Col,
    Divider,
    Empty,
    Input,
    Modal,
    Row,
    Space,
    Spin,
    Tag,
    Typography,
    message
} from "antd";
import {
    AuditOutlined,
    BookOutlined,
    CheckOutlined,
    LinkOutlined,
    PlayCircleOutlined,
    PlusOutlined,
    SearchOutlined,
    TeamOutlined,
    UserAddOutlined
} from "@ant-design/icons";
import { useLanguage } from "../App";
import { useQuizSelections } from "../context/QuizSelectionsContext";
import { useUserProfile } from "../context/UserProfileContext";
import { socket } from "../socket";

const { Title, Text } = Typography;

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

/**
 * Tracks whether the viewport width is below the given mobile breakpoint.
 *
 * @param {number} [breakpoint=576] - Viewport width threshold in pixels.
 * @returns {boolean}
 */
function useIsMobile(breakpoint = 576) {
    const [isMobile, setIsMobile] = useState(() =>
        typeof window !== "undefined"
            ? window.matchMedia(`(max-width: ${breakpoint - 1}px)`).matches
            : false
    );

    useEffect(() => {
        if (typeof window === "undefined") return;
        const mq = window.matchMedia(`(max-width: ${breakpoint - 1}px)`);
        const onChange = () => setIsMobile(mq.matches);
        onChange();
        mq.addEventListener("change", onChange);
        return () => mq.removeEventListener("change", onChange);
    }, [breakpoint]);

    return isMobile;
}

/**
 * Computes total questions across a serialized course's topics.
 *
 * @param {object} course - Course object with `questionTotal` or `topics`.
 * @returns {number}
 */
function getCourseQuestionTotal(course) {
    if (typeof course?.questionTotal === "number") return course.questionTotal;
    if (!Array.isArray(course?.topics)) return 0;
    return course.topics.reduce((sum, topic) => {
        if (typeof topic?.questionCount === "number") return sum + topic.questionCount;
        if (Array.isArray(topic?.questions)) return sum + topic.questions.length;
        return sum;
    }, 0);
}

/**
 * Checks whether `userId` (`UserProfile._id`) is in `course.members`.
 *
 * @param {object} course - Course object.
 * @param {string} userId - User profile `_id`.
 * @returns {boolean}
 */
function isUserMemberOfCourse(course, userId) {
    if (!course || !userId || !Array.isArray(course.members)) return false;
    return course.members.some((m) => m?.userId === userId);
}

/**
 * Extracts and normalizes an invite code from a raw code or `/join/:code` URL.
 *
 * @param {string} rawInput - Raw invite input.
 * @returns {string}
 */
function extractInviteCode(rawInput) {
    const trimmed = String(rawInput || "").trim();
    if (!trimmed) return "";
    const match = trimmed.match(/\/join\/([A-Za-z0-9_-]+)/i);
    if (match?.[1]) {
        return match[1].toUpperCase();
    }
    return trimmed.toUpperCase();
}

function getDisciplineName(ref) {
    if (!ref) return "";
    if (typeof ref === "object") return String(ref.name || "").trim();
    return "";
}

function getDisciplineId(ref) {
    if (!ref) return "";
    if (typeof ref === "object") return ref._id ? String(ref._id).trim() : "";
    return String(ref).trim();
}

/**
 * Displays the current user's collaborative courses (keyed by `_id`), live open
 * proposal counts, invite link copying, course creation routing, and invite-code joining.
 *
 * Expects from `useUserProfile()`: `{ userId, loading }`.
 * Expects from `useLanguage()`: `{ lang }`.
 *
 * @returns {JSX.Element}
 */
export default function MyCoursesPage() {
    const navigate = useNavigate();
    const { lang } = useLanguage();
    const isBg = lang === "bg";
    const isMobile = useIsMobile(576);

    const { userId, loading: profileLoading } = useUserProfile();
    const { setSelections } = useQuizSelections();

    const [courses, setCourses] = useState([]);
    const [disciplines, setDisciplines] = useState([]);
    const [loadingCourses, setLoadingCourses] = useState(true);
    const [hasFetchError, setHasFetchError] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");

    const [copiedInviteCourseId, setCopiedInviteCourseId] = useState(null);

    const [isJoinModalOpen, setIsJoinModalOpen] = useState(false);
    const [inviteInput, setInviteInput] = useState("");
    const [joiningCourse, setJoiningCourse] = useState(false);

    const loadDisciplines = useCallback(async (signal) => {
        try {
            const res = await fetch(`${API_BASE}/api/disciplines`, { signal });
            if (!res.ok) return;
            const data = await res.json();
            if (!signal?.aborted) {
                setDisciplines(Array.isArray(data.disciplines) ? data.disciplines : []);
            }
        } catch (err) {
            if (err?.name === "AbortError") return;
        }
    }, []);

    const loadUserCourses = useCallback(
        async (signal, { silent = false } = {}) => {
            if (!userId) {
                setCourses([]);
                setLoadingCourses(false);
                return;
            }

            if (!silent) {
                setLoadingCourses(true);
                setHasFetchError(false);
            }

            try {
                const url = new URL(`${API_BASE}/api/my-courses`);
                url.searchParams.set("userId", userId);

                const res = await fetch(url.toString(), { signal });
                if (!res.ok) {
                    throw new Error(`Failed to load courses (${res.status})`);
                }

                const data = await res.json();
                const memberCourses = Array.isArray(data.courses) ? data.courses : [];

                if (!signal?.aborted) {
                    setCourses(memberCourses);
                    setHasFetchError(false);
                }
            } catch (err) {
                if (err?.name === "AbortError") return;
                if (!signal?.aborted && !silent) {
                    setHasFetchError(true);
                }
            } finally {
                if (!signal?.aborted && !silent) {
                    setLoadingCourses(false);
                }
            }
        },
        [userId]
    );

    useEffect(() => {
        if (profileLoading) return;
        const controller = new AbortController();
        loadDisciplines(controller.signal);
        loadUserCourses(controller.signal);
        return () => controller.abort();
    }, [profileLoading, loadDisciplines, loadUserCourses]);

    useEffect(() => {
        if (profileLoading || !userId) return;

        const handleUserSynced = () => {
            loadUserCourses(undefined, { silent: true });
        };

        const handleCourseUpdated = (payload = {}) => {
            const incoming = payload.course;
            const updatedId = typeof incoming?._id === "string"
                ? incoming._id.trim()
                : typeof payload.courseId === "string"
                    ? payload.courseId.trim()
                    : "";

            if (!updatedId || !incoming) return;

            setCourses((prev) => {
                if (!isUserMemberOfCourse(incoming, userId)) {
                    return prev.filter((c) => c._id !== updatedId);
                }

                const exists = prev.some((c) => c._id === updatedId);
                if (!exists) {
                    return [incoming, ...prev];
                }

                return prev.map((existing) => {
                    if (existing._id !== updatedId) return existing;
                    return {
                        ...existing,
                        ...incoming,
                        inviteCode: incoming.inviteCode || existing.inviteCode || ""
                    };
                });
            });
        };

        socket.on("course:updated", handleCourseUpdated);

        return () => {
            socket.off("course:updated", handleCourseUpdated);
        };
    }, [profileLoading, userId, loadUserCourses]);

    const disciplineById = useMemo(() => {
        const map = new Map();
        for (const d of disciplines) {
            if (d?._id) map.set(String(d._id), d);
        }
        return map;
    }, [disciplines]);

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
        return courses.filter((c) => {
            const discId = getDisciplineId(c.disciplineId);
            const discName =
                getDisciplineName(c.disciplineId) ||
                disciplineById.get(discId)?.name ||
                "";

            return (
                c.title?.toLowerCase().includes(q) ||
                discName.toLowerCase().includes(q) ||
                c._id?.toLowerCase().includes(q)
            );
        });
    }, [courses, searchQuery, disciplineById]);

    const handleCopyInviteLink = async (course) => {
        const courseId = course?._id;
        const code = course?.inviteCode;
        if (!courseId || !code) return;

        const inviteUrl = `${window.location.origin}/join/${encodeURIComponent(code)}`;
        try {
            await navigator.clipboard.writeText(inviteUrl);
            setCopiedInviteCourseId(courseId);
            message.success(
                isBg
                    ? "Връзката за покана е копирана!"
                    : "Invite link copied to clipboard!"
            );
            setTimeout(() => {
                setCopiedInviteCourseId((prev) => (prev === courseId ? null : prev));
            }, 2000);
        } catch {
            message.error(
                isBg
                    ? "Неуспешно копиране на връзката."
                    : "Failed to copy invite link."
            );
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
            if (joinedCourse?._id) {
                setCourses((prev) => {
                    const exists = prev.some((c) => c._id === joinedCourse._id);
                    return exists
                        ? prev.map((c) =>
                            c._id === joinedCourse._id ? { ...c, ...joinedCourse } : c
                        )
                        : [joinedCourse, ...prev];
                });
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
                (isBg
                    ? "Невалиден код за покана."
                    : "Invalid or expired invite code.")
            );
        } finally {
            setJoiningCourse(false);
        }
    };

    const handleNavigateToCreateCourse = () => {
        navigate("/profile/courses/new");
    };

    const handleStartCourseQuiz = (course) => {
        const courseId = course?._id ? String(course._id).trim() : "";
        const rawTopics = Array.isArray(course?.topics) ? course.topics : [];
        if (!courseId || rawTopics.length === 0) return;

        const nextSelections = rawTopics
            .map((topic, topicIndex) => {
                const count =
                    typeof topic?.questionCount === "number"
                        ? topic.questionCount
                        : Array.isArray(topic?.questions)
                            ? topic.questions.length
                            : 0;

                if (count <= 0) return null;

                return {
                    courseId,
                    topicIndex,
                    questionCount: count
                };
            })
            .filter(Boolean);

        if (nextSelections.length === 0) return;

        setSelections(nextSelections);
        navigate("/setup");
    };

    if (profileLoading) {
        return (
            <div className="collab-page-shell" style={{ padding: 48, textAlign: "center" }}>
                <Spin size="large" />
            </div>
        );
    }

    return (
        <div
            className="collab-page-shell"
            style={{
                padding: isMobile ? "16px 12px 56px" : "24px 16px 56px",
                overflowX: "clip"
            }}
        >
            <div style={{ maxWidth: 1060, width: "100%", margin: "0 auto" }}>
                <Card
                    className="collab-navy-card"
                    style={{ marginBottom: 24 }}
                    styles={{ body: { padding: isMobile ? "14px 12px" : "20px 24px" } }}
                >
                    <div
                        style={{
                            display: "flex",
                            flexDirection: isMobile ? "column" : "row",
                            justifyContent: "space-between",
                            alignItems: isMobile ? "stretch" : "center",
                            gap: 12
                        }}
                    >
                        <Space size={8} wrap>
                            <Badge
                                className="collab-navy-badge"
                                count={openVotesTotal}
                                size="small"
                                overflowCount={99}
                            >
                                <TeamOutlined
                                    style={{
                                        fontSize: 20,
                                        color: "var(--collab-navy-text-light)"
                                    }}
                                />
                            </Badge>
                            <Title level={3} style={{ margin: 0, color: "#ffffff" }}>
                                {isBg
                                    ? "Моите съвместни курсове"
                                    : "My Collaborative Courses"}
                            </Title>
                            <Tag className="collab-navy-tag" style={{ margin: 0 }}>
                                {courses.length}
                            </Tag>
                        </Space>

                        <Space
                            wrap
                            size={8}
                            style={{
                                justifyContent: isMobile ? "flex-start" : "flex-end"
                            }}
                        >
                            <Button
                                className="collab-navy-action-btn"
                                icon={<UserAddOutlined />}
                                onClick={() => setIsJoinModalOpen(true)}
                            >
                                {isBg ? "Присъедини се с код" : "Join with Code"}
                            </Button>
                            <Button
                                type="primary"
                                icon={<PlusOutlined />}
                                onClick={handleNavigateToCreateCourse}
                            >
                                {isBg ? "Нов курс" : "New Course"}
                            </Button>
                        </Space>
                    </div>

                    {courses.length > 0 && (
                        <>
                            <Divider className="collab-navy-divider" style={{ margin: "16px 0" }} />
                            <Input
                                allowClear
                                className="collab-navy-input"
                                prefix={
                                    <SearchOutlined style={{ color: "var(--collab-navy-text-light)" }} />
                                }
                                placeholder={
                                    isBg
                                        ? "Търси по заглавие или дисциплина..."
                                        : "Filter by title or discipline..."
                                }
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                style={{ maxWidth: isMobile ? "100%" : 360 }}
                            />
                        </>
                    )}
                </Card>

                {loadingCourses ? (
                    <div style={{ padding: 48, textAlign: "center" }}>
                        <Spin size="large" />
                    </div>
                ) : hasFetchError ? (
                    <Alert
                        type="error"
                        showIcon
                        message={
                            isBg
                                ? "Грешка при зареждане"
                                : "Error loading courses"
                        }
                        description={
                            isBg
                                ? "Неуспешно зареждане на курсовете."
                                : "Could not load your courses."
                        }
                    />
                ) : courses.length === 0 ? (
                    <Card className="collab-navy-card">
                        <Empty
                            className="collab-navy-empty"
                            description={
                                isBg
                                    ? "Все още не участвате в нито един курс. Създайте нов, присъединете се чрез код или разгледайте публичните курсове."
                                    : "You haven't joined or created any courses yet."
                            }
                        >
                            <Space wrap style={{ justifyContent: "center" }}>
                                <Button
                                    type="primary"
                                    icon={<PlusOutlined />}
                                    onClick={handleNavigateToCreateCourse}
                                >
                                    {isBg ? "Създай курс" : "Create Course"}
                                </Button>
                                <Button
                                    className="collab-navy-action-btn"
                                    icon={<UserAddOutlined />}
                                    onClick={() => setIsJoinModalOpen(true)}
                                >
                                    {isBg
                                        ? "Въведи код за покана"
                                        : "Join with Code"}
                                </Button>
                                <Button
                                    className="collab-navy-action-btn"
                                    icon={<BookOutlined />}
                                    onClick={() => navigate("/public-courses")}
                                >
                                    {isBg
                                        ? "Публични курсове"
                                        : "Public Courses"}
                                </Button>
                            </Space>
                        </Empty>
                    </Card>
                ) : filteredCourses.length === 0 ? (
                    <Card className="collab-navy-card">
                        <Empty
                            className="collab-navy-empty"
                            description={
                                isBg
                                    ? "Няма намерени курсове."
                                    : "No matching courses found."
                            }
                        />
                    </Card>
                ) : (
                    <Row gutter={[16, 16]}>
                        {filteredCourses.map((course) => {
                            const courseId = course._id;
                            const topicCount = Array.isArray(course.topics)
                                ? course.topics.length
                                : 0;
                            const questionCount = getCourseQuestionTotal(course);
                            const memberCount = Array.isArray(course.members)
                                ? course.members.length
                                : 1;
                            const openProposalsCount = Array.isArray(course.proposals)
                                ? course.proposals.filter(
                                    (p) => p?.status === "open"
                                ).length
                                : typeof course.openProposalCount === "number"
                                    ? course.openProposalCount
                                    : 0;

                            const discId = getDisciplineId(course.disciplineId);
                            const discName =
                                getDisciplineName(course.disciplineId) ||
                                disciplineById.get(discId)?.name ||
                                "";

                            const handleCardOpen = () => {
                                if (!courseId) return;
                                navigate(`/profile/courses/${encodeURIComponent(courseId)}`);
                            };

                            return (
                                <Col xs={24} md={12} key={courseId}>
                                    <Card
                                        hoverable
                                        className="collab-navy-card"
                                        onClick={handleCardOpen}
                                        style={{
                                            height: "100%",
                                            display: "flex",
                                            flexDirection: "column",
                                            cursor: "pointer"
                                        }}
                                        styles={{
                                            body: {
                                                flex: 1,
                                                display: "flex",
                                                flexDirection: "column",
                                                justifyContent: "space-between"
                                            }
                                        }}
                                    >
                                        <div>
                                            <div
                                                style={{
                                                    display: "flex",
                                                    justifyContent: "space-between",
                                                    alignItems: "flex-start",
                                                    gap: 8,
                                                    marginBottom: 8
                                                }}
                                            >
                                                <Title
                                                    level={4}
                                                    style={{
                                                        margin: 0,
                                                        fontSize: 17,
                                                        color: "#ffffff",
                                                        overflowWrap: "anywhere"
                                                    }}
                                                >
                                                    {course.title}
                                                </Title>
                                            </div>

                                            {discName && (
                                                <Space
                                                    size={[6, 6]}
                                                    wrap
                                                    style={{ marginBottom: 10 }}
                                                >
                                                    <Tag
                                                        className="collab-navy-tag"
                                                        style={{ margin: 0 }}
                                                    >
                                                        {discName}
                                                    </Tag>
                                                </Space>
                                            )}

                                            <div
                                                style={{
                                                    display: "flex",
                                                    justifyContent: "space-between",
                                                    alignItems: "center",
                                                    gap: 8,
                                                    flexWrap: "wrap",
                                                    marginBottom: 14
                                                }}
                                            >
                                                <Text
                                                    className="collab-navy-muted"
                                                    style={{ fontSize: 12 }}
                                                >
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

                                                <Tag
                                                    className="collab-navy-tag"
                                                    icon={<TeamOutlined />}
                                                    style={{ margin: 0 }}
                                                >
                                                    {memberCount}{" "}
                                                    {isBg
                                                        ? memberCount === 1
                                                            ? "съсобственик"
                                                            : "съсобственици"
                                                        : memberCount === 1
                                                            ? "co-owner"
                                                            : "co-owners"}
                                                </Tag>
                                            </div>
                                        </div>

                                        <div
                                            style={{
                                                display: "flex",
                                                justifyContent: "space-between",
                                                alignItems: "center",
                                                flexWrap: "wrap",
                                                gap: 8,
                                                paddingTop: 12,
                                                borderTop: "1px solid var(--collab-navy-border)"
                                            }}
                                        >
                                            <Button
                                                size="small"
                                                className="collab-navy-action-btn"
                                                icon={<PlayCircleOutlined />}
                                                disabled={questionCount === 0}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleStartCourseQuiz(course);
                                                }}
                                            >
                                                {isBg ? "Тествай" : "Practice Quiz"}
                                            </Button>

                                            <Space size={8} wrap>
                                                <Badge
                                                    className="collab-navy-badge"
                                                    count={openProposalsCount}
                                                    size="small"
                                                >
                                                    <Button
                                                        size="small"
                                                        icon={<AuditOutlined />}
                                                        type={
                                                            openProposalsCount > 0
                                                                ? "primary"
                                                                : "default"
                                                        }
                                                        className={
                                                            openProposalsCount > 0
                                                                ? undefined
                                                                : "collab-navy-action-btn"
                                                        }
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleCardOpen();
                                                        }}
                                                    >
                                                        {isBg
                                                            ? "Гласувания"
                                                            : "Votes"}
                                                    </Button>
                                                </Badge>

                                                {course.inviteCode && (
                                                    <Button
                                                        size="small"
                                                        className="collab-navy-action-btn"
                                                        icon={
                                                            copiedInviteCourseId ===
                                                                courseId ? (
                                                                <CheckOutlined
                                                                    style={{
                                                                        color: "#52c41a"
                                                                    }}
                                                                />
                                                            ) : (
                                                                <LinkOutlined />
                                                            )
                                                        }
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleCopyInviteLink(
                                                                course
                                                            );
                                                        }}
                                                    >
                                                        {copiedInviteCourseId ===
                                                            courseId
                                                            ? isBg
                                                                ? "Копирано!"
                                                                : "Copied!"
                                                            : isBg
                                                                ? `Покана (${course.inviteCode})`
                                                                : `Invite (${course.inviteCode})`}
                                                    </Button>
                                                )}
                                            </Space>
                                        </div>
                                    </Card>
                                </Col>
                            );
                        })}
                    </Row>
                )}

                <Modal
                    className="collab-navy-modal"
                    open={isJoinModalOpen}
                    style={{ maxWidth: "calc(100vw - 24px)" }}
                    title={
                        isBg
                            ? "Присъединяване с код за покана"
                            : "Join with Invite Code"
                    }
                    okText={isBg ? "Присъедини се" : "Join Course"}
                    cancelText={isBg ? "Отказ" : "Cancel"}
                    cancelButtonProps={{ className: "collab-navy-cancel-btn" }}
                    confirmLoading={joiningCourse}
                    onOk={handleJoinByInvite}
                    onCancel={() => {
                        setIsJoinModalOpen(false);
                        setInviteInput("");
                    }}
                    destroyOnHidden
                >
                    <Space
                        direction="vertical"
                        style={{ width: "100%", marginTop: 8 }}
                    >
                        <Text className="collab-navy-muted">
                            {isBg
                                ? "Поставете връзката за покана или 8-символния код, за да станете съсобственик веднага."
                                : "Paste the invite link or 8-character code to join as a co-owner right away."}
                        </Text>
                        <Input
                            size="large"
                            className="collab-navy-input"
                            placeholder="e.g., A1B2C3D4 or https://.../join/A1B2C3D4"
                            value={inviteInput}
                            onChange={(e) => setInviteInput(e.target.value)}
                            onPressEnter={handleJoinByInvite}
                        />
                    </Space>
                </Modal>
            </div>
        </div>
    );
}