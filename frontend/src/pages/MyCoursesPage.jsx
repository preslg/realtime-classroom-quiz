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
    Select,
    Space,
    Spin,
    Tag,
    Typography,
    message
} from "antd";
import {
    ArrowLeftOutlined,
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

const { Text } = Typography;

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

function getTaxonomyName(ref) {
    if (!ref) return "";
    if (typeof ref === "object") return String(ref.name || "").trim();
    return "";
}

function getTaxonomyId(ref) {
    if (!ref) return "";
    if (typeof ref === "object") return ref._id ? String(ref._id).trim() : "";
    return String(ref).trim();
}

/**
 * Displays the current user's collaborative courses (keyed by `_id`), live open
 * proposal counts, invite link copying, course creation, and invite-code joining.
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
    const [departments, setDepartments] = useState([]);
    const [loadingCourses, setLoadingCourses] = useState(true);
    const [hasFetchError, setHasFetchError] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");

    const [copiedInviteCourseId, setCopiedInviteCourseId] = useState(null);

    const [isJoinModalOpen, setIsJoinModalOpen] = useState(false);
    const [inviteInput, setInviteInput] = useState("");
    const [joiningCourse, setJoiningCourse] = useState(false);

    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [creatingCourse, setCreatingCourse] = useState(false);

    const [form] = Form.useForm();
    const watchedDepartmentId = Form.useWatch("departmentId", form);
    const watchedDisciplineId = Form.useWatch("disciplineId", form);

    const loadTaxonomies = useCallback(async (signal) => {
        try {
            const res = await fetch(`${API_BASE}/api/course-taxonomies`, { signal });
            if (!res.ok) return;
            const data = await res.json();
            if (!signal?.aborted) {
                setDisciplines(Array.isArray(data.disciplines) ? data.disciplines : []);
                setDepartments(Array.isArray(data.departments) ? data.departments : []);
            }
        } catch (err) {
            if (err?.name === "AbortError") return;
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
            setHasFetchError(false);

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
                }
            } catch (err) {
                if (err?.name === "AbortError") return;
                if (!signal?.aborted) {
                    setHasFetchError(true);
                }
            } finally {
                if (!signal?.aborted) {
                    setLoadingCourses(false);
                }
            }
        },
        [userId]
    );

    useEffect(() => {
        if (profileLoading) return;
        const controller = new AbortController();
        loadTaxonomies(controller.signal);
        loadUserCourses(controller.signal);
        return () => controller.abort();
    }, [profileLoading, loadTaxonomies, loadUserCourses]);

    const disciplineById = useMemo(() => {
        const map = new Map();
        for (const d of disciplines) {
            if (d?._id) map.set(String(d._id), d);
        }
        return map;
    }, [disciplines]);

    const departmentById = useMemo(() => {
        const map = new Map();
        for (const d of departments) {
            if (d?._id) map.set(String(d._id), d);
        }
        return map;
    }, [departments]);

    const departmentOptions = useMemo(
        () =>
            departments.map((dept) => ({
                value: String(dept._id),
                label: dept.name
            })),
        [departments]
    );

    const disciplineOptions = useMemo(() => {
        const filtered = watchedDepartmentId
            ? disciplines.filter(
                (disc) =>
                    !disc.departmentId ||
                    String(disc.departmentId) === String(watchedDepartmentId)
            )
            : disciplines;
        return filtered.map((disc) => ({
            value: String(disc._id),
            label: disc.name
        }));
    }, [disciplines, watchedDepartmentId]);

    const subscribedCourseIdsKey = useMemo(
        () =>
            courses
                .map((c) => (typeof c?._id === "string" ? c._id.trim() : ""))
                .filter(Boolean)
                .sort()
                .join(","),
        [courses]
    );

    useEffect(() => {
        if (!subscribedCourseIdsKey) return;
        const courseIds = subscribedCourseIdsKey.split(",");

        const subscribeAll = () => {
            for (const courseId of courseIds) {
                socket.emit("course:subscribe", { courseId });
            }
        };

        subscribeAll();
        socket.on("connect", subscribeAll);

        const handleCourseUpdated = (payload = {}) => {
            const incoming = payload.course;
            const updatedId = typeof incoming?._id === "string"
                ? incoming._id.trim()
                : typeof payload.courseId === "string"
                    ? payload.courseId.trim()
                    : "";

            if (!updatedId || !incoming) return;

            setCourses((prev) => {
                if (userId && !isUserMemberOfCourse(incoming, userId)) {
                    return prev.filter((c) => c._id !== updatedId);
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
            socket.off("connect", subscribeAll);
            socket.off("course:updated", handleCourseUpdated);
            for (const courseId of courseIds) {
                socket.emit("course:unsubscribe", { courseId });
            }
        };
    }, [subscribedCourseIdsKey, userId]);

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
            const discId = getTaxonomyId(c.disciplineId);
            const deptId = getTaxonomyId(c.departmentId);
            const discName =
                getTaxonomyName(c.disciplineId) ||
                disciplineById.get(discId)?.name ||
                "";
            const deptName =
                getTaxonomyName(c.departmentId) ||
                departmentById.get(deptId)?.name ||
                "";

            return (
                c.title?.toLowerCase().includes(q) ||
                discName.toLowerCase().includes(q) ||
                deptName.toLowerCase().includes(q) ||
                c._id?.toLowerCase().includes(q)
            );
        });
    }, [courses, searchQuery, disciplineById, departmentById]);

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

    const openCreateModal = () => {
        form.resetFields();
        form.setFieldsValue({
            title: "",
            disciplineId: undefined,
            departmentId: undefined
        });
        setIsCreateModalOpen(true);
    };

    const handleCreateDepartmentChange = (nextDeptId) => {
        if (nextDeptId && watchedDisciplineId) {
            const disc = disciplineById.get(String(watchedDisciplineId));
            if (disc?.departmentId && String(disc.departmentId) !== String(nextDeptId)) {
                form.setFieldValue("disciplineId", undefined);
            }
        }
    };

    const handleCreateDisciplineChange = (nextDiscId) => {
        if (!nextDiscId) return;
        const disc = disciplineById.get(String(nextDiscId));
        if (disc?.departmentId && !watchedDepartmentId) {
            form.setFieldValue("departmentId", String(disc.departmentId));
        }
    };

    const handleCreateCourse = async () => {
        try {
            const values = await form.validateFields();
            if (!userId) return;

            const payload = {
                userId,
                title: values.title.trim(),
                topics: []
            };
            if (values.disciplineId) {
                payload.disciplineId = values.disciplineId;
            }
            if (values.departmentId) {
                payload.departmentId = values.departmentId;
            }

            setCreatingCourse(true);
            const res = await fetch(`${API_BASE}/api/courses`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Failed to create course");

            const createdCourse = data?.course?._id ? data.course : data;
            const createdCourseId =
                typeof createdCourse?._id === "string" ? createdCourse._id.trim() : "";

            if (createdCourse?._id) {
                setCourses((prev) => {
                    const exists = prev.some((c) => c._id === createdCourse._id);
                    return exists
                        ? prev.map((c) =>
                            c._id === createdCourse._id ? { ...c, ...createdCourse } : c
                        )
                        : [createdCourse, ...prev];
                });
            }

            message.success(isBg ? "Курсът е създаден!" : "Course created!");
            setIsCreateModalOpen(false);
            form.resetFields();

            if (createdCourseId) {
                navigate(`/profile/courses/${encodeURIComponent(createdCourseId)}`);
            }
        } catch (err) {
            if (err?.errorFields) return;
            message.error(err.message || "Failed to create course");
        } finally {
            setCreatingCourse(false);
        }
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
            <div style={{ padding: 48, textAlign: "center" }}>
                <Spin size="large" />
            </div>
        );
    }

    return (
        <div
            style={{
                maxWidth: 980,
                width: "100%",
                margin: "0 auto",
                padding: isMobile ? "16px 12px 48px" : "24px 16px 48px",
                overflowX: "clip"
            }}
        >
            <div
                style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 10,
                    marginBottom: 16
                }}
            >
                <Button
                    type="text"
                    icon={<ArrowLeftOutlined />}
                    onClick={() => navigate("/")}
                    style={{ paddingInline: 0 }}
                >
                    {isBg ? "Обратно към тестовете" : "Back to Quiz Builder"}
                </Button>

                <Space wrap size={8}>
                    <Button
                        icon={<BookOutlined />}
                        onClick={() => navigate("/public-courses")}
                    >
                        {isBg ? "Публични курсове" : "Public Courses"}
                    </Button>
                    <Button
                        icon={<UserAddOutlined />}
                        onClick={() => setIsJoinModalOpen(true)}
                    >
                        {isBg ? "Присъедини се с код" : "Join with Code"}
                    </Button>
                </Space>
            </div>

            <Card styles={{ body: { padding: isMobile ? "14px 12px" : "20px 24px" } }}>
                <div
                    style={{
                        display: "flex",
                        flexDirection: isMobile ? "column" : "row",
                        justifyContent: "space-between",
                        alignItems: isMobile ? "stretch" : "center",
                        gap: 12,
                        marginBottom: 16
                    }}
                >
                    <Space size={8} wrap>
                        <TeamOutlined />
                        <Text strong style={{ fontSize: 16 }}>
                            {isBg
                                ? "Моите съвместни курсове"
                                : "My Collaborative Courses"}
                        </Text>
                        <Tag color="blue" style={{ margin: 0 }}>
                            {courses.length}
                        </Tag>
                        {openVotesTotal > 0 && (
                            <Badge count={openVotesTotal} size="small" />
                        )}
                    </Space>

                    <div
                        style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: 8,
                            justifyContent: isMobile ? "flex-start" : "flex-end"
                        }}
                    >
                        <Button
                            type="primary"
                            icon={<PlusOutlined />}
                            onClick={openCreateModal}
                        >
                            {isBg ? "Нов курс" : "New Course"}
                        </Button>
                    </div>
                </div>

                <Divider style={{ margin: "0 0 16px 0" }} />

                {courses.length > 0 && (
                    <div style={{ marginBottom: 16 }}>
                        <Input
                            allowClear
                            prefix={
                                <SearchOutlined style={{ color: "#bfbfbf" }} />
                            }
                            placeholder={
                                isBg
                                    ? "Търси по заглавие, департамент или дисциплина..."
                                    : "Filter by title, discipline, or department..."
                            }
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            style={{ maxWidth: isMobile ? "100%" : 360 }}
                        />
                    </div>
                )}

                {loadingCourses ? (
                    <div style={{ padding: 36, textAlign: "center" }}>
                        <Spin />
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
                    <Empty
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
                                onClick={openCreateModal}
                            >
                                {isBg ? "Създай курс" : "Create Course"}
                            </Button>
                            <Button
                                icon={<UserAddOutlined />}
                                onClick={() => setIsJoinModalOpen(true)}
                            >
                                {isBg
                                    ? "Въведи код за покана"
                                    : "Join with Code"}
                            </Button>
                            <Button
                                icon={<BookOutlined />}
                                onClick={() => navigate("/public-courses")}
                            >
                                {isBg
                                    ? "Публични курсове"
                                    : "Public Courses"}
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
                        dataSource={filteredCourses}
                        renderItem={(course) => {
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

                            const discId = getTaxonomyId(course.disciplineId);
                            const deptId = getTaxonomyId(course.departmentId);
                            const discName =
                                getTaxonomyName(course.disciplineId) ||
                                disciplineById.get(discId)?.name ||
                                "";
                            const deptName =
                                getTaxonomyName(course.departmentId) ||
                                departmentById.get(deptId)?.name ||
                                "";

                            return (
                                <List.Item
                                    key={courseId}
                                    style={{
                                        display: "block",
                                        paddingInline: 0
                                    }}
                                >
                                    <div
                                        style={{
                                            display: "flex",
                                            flexDirection: isMobile ? "column" : "row",
                                            justifyContent: "space-between",
                                            alignItems: isMobile
                                                ? "stretch"
                                                : "flex-start",
                                            gap: 12,
                                            minWidth: 0
                                        }}
                                    >
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <Space
                                                wrap
                                                size={[6, 4]}
                                                style={{ marginBottom: 4 }}
                                            >
                                                <Text
                                                    strong
                                                    style={{
                                                        fontSize: 15,
                                                        cursor: "pointer",
                                                        overflowWrap: "anywhere"
                                                    }}
                                                    onClick={() =>
                                                        navigate(
                                                            `/profile/courses/${encodeURIComponent(courseId)}`
                                                        )
                                                    }
                                                >
                                                    {course.title}
                                                </Text>
                                                {discName && (
                                                    <Tag
                                                        color="geekblue"
                                                        style={{ margin: 0 }}
                                                    >
                                                        {discName}
                                                    </Tag>
                                                )}
                                                {deptName && (
                                                    <Tag
                                                        color="cyan"
                                                        style={{ margin: 0 }}
                                                    >
                                                        {deptName}
                                                    </Tag>
                                                )}
                                            </Space>

                                            <div style={{ marginBottom: 10 }}>
                                                <Text
                                                    type="secondary"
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
                                            </div>

                                            <div
                                                style={{
                                                    display: "flex",
                                                    flexWrap: "wrap",
                                                    gap: 8
                                                }}
                                            >
                                                <Button
                                                    size="small"
                                                    icon={<PlayCircleOutlined />}
                                                    disabled={questionCount === 0}
                                                    onClick={() => handleStartCourseQuiz(course)}
                                                >
                                                    {isBg ? "Тествай" : "Quiz"}
                                                </Button>
                                            </div>
                                        </div>

                                        <div
                                            style={{
                                                display: "flex",
                                                flexDirection: isMobile
                                                    ? "row"
                                                    : "column",
                                                flexWrap: "wrap",
                                                alignItems: isMobile
                                                    ? "center"
                                                    : "flex-end",
                                                gap: 8,
                                                flexShrink: 0
                                            }}
                                        >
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
                                                        ghost={
                                                            openProposalsCount > 0
                                                        }
                                                        onClick={() =>
                                                            navigate(
                                                                `/profile/courses/${encodeURIComponent(courseId)}`
                                                            )
                                                        }
                                                    >
                                                        {isBg
                                                            ? "Гласувания"
                                                            : "Votes"}
                                                    </Button>
                                                </Badge>
                                            </Space>

                                            {course.inviteCode && (
                                                <Button
                                                    size="small"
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
                                                    onClick={() =>
                                                        handleCopyInviteLink(
                                                            course
                                                        )
                                                    }
                                                >
                                                    {copiedInviteCourseId === courseId
                                                        ? isBg
                                                            ? "Копирано!"
                                                            : "Link Copied!"
                                                        : isBg
                                                            ? `Покана (${course.inviteCode})`
                                                            : `Copy Invite (${course.inviteCode})`}
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                </List.Item>
                            );
                        }}
                    />
                )}
            </Card>

            <Modal
                open={isCreateModalOpen}
                style={{ maxWidth: "calc(100vw - 24px)" }}
                title={
                    isBg
                        ? "Създаване на нов съвместен курс"
                        : "Create New Collaborative Course"
                }
                okText={isBg ? "Създай" : "Create"}
                cancelText={isBg ? "Отказ" : "Cancel"}
                confirmLoading={creatingCourse}
                onOk={handleCreateCourse}
                onCancel={() => {
                    setIsCreateModalOpen(false);
                    form.resetFields();
                }}
                destroyOnHidden
            >
                <Form
                    form={form}
                    layout="vertical"
                    style={{ marginTop: 12 }}
                >
                    <Form.Item
                        name="title"
                        label={
                            isBg ? "Заглавие на курса" : "Course Title"
                        }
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
                        name="departmentId"
                        label={isBg ? "Департамент" : "Department"}
                    >
                        <Select
                            allowClear
                            showSearch
                            placeholder={
                                isBg
                                    ? "Изберете департамент (по избор)"
                                    : "Select a department (optional)"
                            }
                            options={departmentOptions}
                            onChange={handleCreateDepartmentChange}
                            filterOption={(input, option) =>
                                (option?.label || "")
                                    .toLowerCase()
                                    .includes(input.toLowerCase())
                            }
                        />
                    </Form.Item>

                    <Form.Item
                        name="disciplineId"
                        label={isBg ? "Дисциплина" : "Discipline"}
                    >
                        <Select
                            allowClear
                            showSearch
                            placeholder={
                                isBg
                                    ? "Изберете дисциплина (по избор)"
                                    : "Select a discipline (optional)"
                            }
                            options={disciplineOptions}
                            onChange={handleCreateDisciplineChange}
                            filterOption={(input, option) =>
                                (option?.label || "")
                                    .toLowerCase()
                                    .includes(input.toLowerCase())
                            }
                        />
                    </Form.Item>
                </Form>
            </Modal>

            <Modal
                open={isJoinModalOpen}
                style={{ maxWidth: "calc(100vw - 24px)" }}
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
                destroyOnHidden
            >
                <Space
                    direction="vertical"
                    style={{ width: "100%", marginTop: 8 }}
                >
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
        </div>
    );
}