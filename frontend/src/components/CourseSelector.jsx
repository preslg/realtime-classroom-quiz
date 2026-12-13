import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    Alert,
    Badge,
    Button,
    Card,
    Divider,
    Modal,
    Popover,
    Segmented,
    Select,
    Space,
    Spin,
    Tag,
    Typography
} from "antd";
import { FilterOutlined } from "@ant-design/icons";
import { useLanguage } from "../App";
import { TRANSLATIONS } from "../i18n";
import { useQuizSelections } from "../context/QuizSelectionsContext";
import { useUserProfile } from "../context/UserProfileContext";

const { Title, Text } = Typography;

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

/**
 * Returns the question count for a topic at `topicIndex` on a course.
 *
 * @param {object|null} course - Course object with `topics`.
 * @param {number} topicIndex - Zero-based topic index.
 * @returns {number}
 */
function getTopicQuestionCount(course, topicIndex) {
    if (!course || !Array.isArray(course.topics) || course.topics.length === 0) {
        return 0;
    }
    const safeIdx = Math.max(
        0,
        Math.min(Number(topicIndex) || 0, course.topics.length - 1)
    );
    return course.topics[safeIdx]?.questionCount || 0;
}

/**
 * Course and topic selector for building a quiz, using `course._id` and `topic._id`.
 *
 * @param {object} [props]
 * @param {Function} [props.onProceedToSetup] - Optional callback after adding topic selections.
 * @returns {JSX.Element}
 */
export default function CourseSelector({ onProceedToSetup }) {
    const navigate = useNavigate();
    const { lang } = useLanguage();
    const isBg = lang === "bg";
    const t = TRANSLATIONS[lang];
    const { selections: addedSelections, addTopicSelections } = useQuizSelections();
    const { userId, loading: profileLoading } = useUserProfile();

    const [courses, setCourses] = useState([]);
    const [disciplines, setDisciplines] = useState([]);
    const [departments, setDepartments] = useState([]);
    const [hasAnyCoursesInCatalog, setHasAnyCoursesInCatalog] = useState(true);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const [onlyCollaborativeCourses, setOnlyCollaborativeCourses] = useState(false);
    const [selectedDisciplineId, setSelectedDisciplineId] = useState(undefined);
    const [selectedDepartmentId, setSelectedDepartmentId] = useState(undefined);
    const [isFilterOpen, setIsFilterOpen] = useState(false);

    const [currentCourseId, setCurrentCourseId] = useState(undefined);
    const [stagedTopicIndices, setStagedTopicIndices] = useState([]);
    const [isTopicModalOpen, setIsTopicModalOpen] = useState(false);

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

    const loadSelectorCourses = useCallback(
        async (signal) => {
            setLoading(true);
            setError(null);

            const scope = onlyCollaborativeCourses && userId ? "mine" : "all";

            try {
                const url = new URL(`${API_BASE}/api/courses/selector`);
                if (userId) {
                    url.searchParams.set("userId", userId);
                }
                url.searchParams.set("scope", scope);
                if (selectedDisciplineId) {
                    url.searchParams.set("disciplineId", selectedDisciplineId);
                }
                if (selectedDepartmentId) {
                    url.searchParams.set("departmentId", selectedDepartmentId);
                }

                const res = await fetch(url.toString(), { signal });
                if (!res.ok) {
                    throw new Error(`Failed to load courses (${res.status})`);
                }

                const data = await res.json();
                const list = Array.isArray(data.courses) ? data.courses : [];

                if (!signal?.aborted) {
                    setCourses(list);

                    const hasActiveFilter =
                        Boolean(selectedDisciplineId) ||
                        Boolean(selectedDepartmentId) ||
                        scope === "mine";
                    if (list.length > 0 || !hasActiveFilter) {
                        setHasAnyCoursesInCatalog(list.length > 0);
                    }
                }
            } catch (err) {
                if (err?.name === "AbortError") return;
                if (!signal?.aborted) {
                    setError(err.message || "Could not load courses from server.");
                }
            } finally {
                if (!signal?.aborted) {
                    setLoading(false);
                }
            }
        },
        [userId, onlyCollaborativeCourses, selectedDisciplineId, selectedDepartmentId]
    );

    useEffect(() => {
        if (profileLoading) return;

        const controller = new AbortController();
        loadTaxonomies(controller.signal);
        loadSelectorCourses(controller.signal);
        return () => {
            controller.abort();
        };
    }, [profileLoading, loadTaxonomies, loadSelectorCourses]);

    const disciplineOptions = useMemo(() => {
        const filtered = selectedDepartmentId
            ? disciplines.filter(
                (d) => !d.departmentId || String(d.departmentId) === String(selectedDepartmentId)
            )
            : disciplines;
        return filtered.map((disc) => ({
            value: String(disc._id),
            label: disc.name
        }));
    }, [disciplines, selectedDepartmentId]);

    const departmentOptions = useMemo(() => {
        return departments.map((dept) => ({
            value: String(dept._id),
            label: dept.name
        }));
    }, [departments]);

    const currentCourse = useMemo(
        () => courses.find((course) => course?._id === currentCourseId) || null,
        [courses, currentCourseId]
    );

    useEffect(() => {
        if (currentCourseId && !currentCourse && !loading) {
            setCurrentCourseId(undefined);
            setStagedTopicIndices([]);
            setIsTopicModalOpen(false);
        }
    }, [currentCourseId, currentCourse, loading]);

    const handleScopeChange = (val) => {
        setOnlyCollaborativeCourses(val === "mine");
    };

    const handleDisciplineFilterChange = (val) => {
        setSelectedDisciplineId(val || undefined);
    };

    const handleDepartmentFilterChange = (val) => {
        const nextDeptId = val || undefined;
        setSelectedDepartmentId(nextDeptId);

        if (nextDeptId && selectedDisciplineId) {
            const disc = disciplines.find((d) => String(d._id) === String(selectedDisciplineId));
            if (disc?.departmentId && String(disc.departmentId) !== String(nextDeptId)) {
                setSelectedDisciplineId(undefined);
            }
        }
    };

    const handleResetFilters = () => {
        setOnlyCollaborativeCourses(false);
        setSelectedDisciplineId(undefined);
        setSelectedDepartmentId(undefined);
    };

    const activeFilterCount =
        (onlyCollaborativeCourses ? 1 : 0) +
        (selectedDisciplineId ? 1 : 0) +
        (selectedDepartmentId ? 1 : 0);

    const topics = currentCourse?.topics || [];

    const allTopicIndices = useMemo(
        () =>
            topics
                .map((_, idx) => idx)
                .filter((idx) => getTopicQuestionCount(currentCourse, idx) > 0),
        [currentCourse, topics]
    );

    const stagedTopicSet = useMemo(
        () => new Set(stagedTopicIndices),
        [stagedTopicIndices]
    );

    const isAllStaged =
        allTopicIndices.length > 0 &&
        allTopicIndices.every((idx) => stagedTopicSet.has(idx));

    const courseOptions = useMemo(() => {
        return courses.map((course) => {
            const taxonomyLabel =
                course.discipline?.name || course.department?.name || "";

            return {
                value: course._id,
                label: taxonomyLabel ? `${course.title} (${taxonomyLabel})` : course.title,
                searchText: `${course.title} ${course.discipline?.name || ""} ${course.department?.name || ""} ${course.creatorName || ""}`,
                renderLabel: (
                    <span>
                        {course.title}{" "}
                        {taxonomyLabel && <Text type="secondary">({taxonomyLabel})</Text>}
                    </span>
                )
            };
        });
    }, [courses]);

    const handleCourseChange = (courseId) => {
        setCurrentCourseId(courseId);
        if (!courseId) {
            setStagedTopicIndices([]);
            setIsTopicModalOpen(false);
            return;
        }
        const preselected = addedSelections
            .filter((sel) => sel.courseId === courseId)
            .map((sel) => Number(sel.topicIndex));
        setStagedTopicIndices(preselected);
        setIsTopicModalOpen(true);
    };

    const handleCloseTopicModal = () => {
        setIsTopicModalOpen(false);
        setCurrentCourseId(undefined);
        setStagedTopicIndices([]);
    };

    const handleToggleTopic = (topicIndex) => {
        if (!currentCourse) return;
        if (getTopicQuestionCount(currentCourse, topicIndex) <= 0) return;

        setStagedTopicIndices((prev) =>
            prev.includes(topicIndex)
                ? prev.filter((idx) => idx !== topicIndex)
                : [...prev, topicIndex].sort((a, b) => a - b)
        );
    };

    const handleToggleAllTopics = () => {
        if (!currentCourse) return;
        setStagedTopicIndices(isAllStaged ? [] : allTopicIndices);
    };

    const handleAddTopicsAndRedirect = () => {
        const courseId = currentCourse?._id;
        if (!currentCourse || !courseId || stagedTopicIndices.length === 0) return;

        addTopicSelections(courseId, stagedTopicIndices, topics);
        setIsTopicModalOpen(false);
        setCurrentCourseId(undefined);
        setStagedTopicIndices([]);

        if (typeof onProceedToSetup === "function") {
            onProceedToSetup();
        } else {
            navigate("/setup");
        }
    };

    const stagedCount = stagedTopicIndices.length;
    const addTopicButtonLabel =
        stagedCount > 1
            ? t.addTopics || (isBg ? "Добави теми" : "Add Topics")
            : t.addTopic || (isBg ? "Добави тема" : "Add Topic");

    const cancelLabel = t.cancel || (isBg ? "Отказ" : "Cancel");

    const filterPopoverContent = (
        <div style={{ width: 290, maxWidth: "calc(100vw - 48px)" }}>
            <Space direction="vertical" style={{ width: "100%" }} size={12}>
                <div>
                    <Text
                        strong
                        style={{ display: "block", fontSize: 13, marginBottom: 6 }}
                    >
                        {isBg ? "Курсове" : "Course scope"}
                    </Text>
                    <Segmented
                        block
                        size="small"
                        disabled={!userId}
                        value={onlyCollaborativeCourses ? "mine" : "all"}
                        onChange={handleScopeChange}
                        options={[
                            {
                                label: isBg ? "Всички" : "All courses",
                                value: "all"
                            },
                            {
                                label: isBg ? "Моите съвместни" : "My collaborative",
                                value: "mine"
                            }
                        ]}
                    />
                </div>

                <Divider style={{ margin: 0 }} />

                <div>
                    <Text
                        strong
                        style={{ display: "block", fontSize: 13, marginBottom: 6 }}
                    >
                        {isBg ? "Департамент" : "Department"}
                    </Text>
                    <Select
                        allowClear
                        showSearch
                        size="middle"
                        style={{ width: "100%" }}
                        placeholder={isBg ? "Всички катедри" : "All departments"}
                        value={selectedDepartmentId}
                        onChange={handleDepartmentFilterChange}
                        options={departmentOptions}
                        filterOption={(input, option) =>
                            (option?.label || "").toLowerCase().includes(input.toLowerCase())
                        }
                    />
                </div>

                <div>
                    <Text
                        strong
                        style={{ display: "block", fontSize: 13, marginBottom: 6 }}
                    >
                        {isBg ? "Дисциплина" : "Discipline"}
                    </Text>
                    <Select
                        allowClear
                        showSearch
                        size="middle"
                        style={{ width: "100%" }}
                        placeholder={isBg ? "Всички направления" : "All disciplines"}
                        value={selectedDisciplineId}
                        onChange={handleDisciplineFilterChange}
                        options={disciplineOptions}
                        filterOption={(input, option) =>
                            (option?.label || "").toLowerCase().includes(input.toLowerCase())
                        }
                    />
                </div>

                {activeFilterCount > 0 && (
                    <div style={{ display: "flex", justifyContent: "flex-end" }}>
                        <Button
                            type="link"
                            size="small"
                            onClick={handleResetFilters}
                            style={{ padding: 0, height: "auto" }}
                        >
                            {isBg ? "Изчисти филтрите" : "Reset filters"}
                        </Button>
                    </div>
                )}
            </Space>
        </div>
    );

    return (
        <div
            style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                minHeight: "30vh",
                width: "100%",
                padding: 24,
                boxSizing: "border-box"
            }}
        >
            <Card style={{ width: "100%", maxWidth: 640 }}>
                {loading || profileLoading ? (
                    <div style={{ padding: 36, textAlign: "center" }}>
                        <Spin size="large" />
                        <div style={{ marginTop: 12 }}>
                            <Text type="secondary">{t.loadingCourses}</Text>
                        </div>
                    </div>
                ) : error ? (
                    <Alert
                        type="error"
                        showIcon
                        message={t.unableToLoadCourses}
                        description={error}
                    />
                ) : !hasAnyCoursesInCatalog && activeFilterCount === 0 && courses.length === 0 ? (
                    <Alert
                        type="warning"
                        showIcon
                        message={t.noCoursesAvailable}
                        description={t.noCoursesDescription}
                    />
                ) : (
                    <Space direction="vertical" style={{ width: "100%" }} size="large">
                        <div>
                            <Title level={3} style={{ margin: 0 }}>
                                {t.buildQuiz}
                            </Title>
                            <Text type="secondary" style={{ display: "block", marginTop: 4 }}>
                                {t.buildQuizSubtitle}
                            </Text>
                        </div>

                        <div>
                            <div
                                style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    flexWrap: "wrap",
                                    gap: 8,
                                    marginBottom: 8
                                }}
                            >
                                <Text strong>{t.selectCourse}</Text>

                                <Popover
                                    content={filterPopoverContent}
                                    trigger="click"
                                    placement="bottomRight"
                                    open={isFilterOpen}
                                    onOpenChange={setIsFilterOpen}
                                >
                                    <Badge count={activeFilterCount} size="small">
                                        <Button
                                            size="small"
                                            icon={<FilterOutlined />}
                                            type={
                                                activeFilterCount > 0
                                                    ? "primary"
                                                    : "default"
                                            }
                                            ghost={activeFilterCount > 0}
                                        >
                                            {isBg ? "Филтри" : "Filters"}
                                        </Button>
                                    </Badge>
                                </Popover>
                            </div>

                            <Select
                                size="large"
                                showSearch
                                allowClear
                                filterOption={(input, option) =>
                                    (option?.searchText || option?.label || "")
                                        .toLowerCase()
                                        .includes(input.toLowerCase())
                                }
                                placeholder={t.chooseCoursePlaceholder}
                                value={currentCourseId}
                                onChange={handleCourseChange}
                                style={{ width: "100%" }}
                                options={courseOptions.map((opt) => ({
                                    value: opt.value,
                                    label: opt.renderLabel,
                                    searchText: opt.searchText
                                }))}
                            />

                            {activeFilterCount > 0 && courses.length === 0 && (
                                <Text
                                    type="secondary"
                                    style={{ display: "block", marginTop: 8, fontSize: 12 }}
                                >
                                    {isBg
                                        ? "Няма намерени курсове с избраните филтри."
                                        : "No courses match the selected filters."}
                                </Text>
                            )}
                        </div>
                    </Space>
                )}
            </Card>

            <Modal
                open={isTopicModalOpen && Boolean(currentCourse)}
                onCancel={handleCloseTopicModal}
                centered
                destroyOnHidden
                style={{ maxWidth: "calc(100vw - 24px)" }}
                title={
                    currentCourse ? (
                        <div>
                            <div style={{ fontSize: 16, fontWeight: 600 }}>
                                {currentCourse.title}
                            </div>
                            <Text type="secondary" style={{ fontSize: 13, fontWeight: 400 }}>
                                {t.selectTopics}
                            </Text>
                        </div>
                    ) : null
                }
                footer={
                    <Space style={{ width: "100%", justifyContent: "flex-end" }}>
                        <Button onClick={handleCloseTopicModal}>
                            {cancelLabel}
                        </Button>
                        <Button
                            type="primary"
                            disabled={stagedCount === 0}
                            onClick={handleAddTopicsAndRedirect}
                        >
                            {stagedCount > 0
                                ? `${addTopicButtonLabel} (${stagedCount})`
                                : addTopicButtonLabel}
                        </Button>
                    </Space>
                }
            >
                {currentCourse && (
                    <div style={{ marginTop: 8 }}>
                        {allTopicIndices.length > 0 && (
                            <div
                                style={{
                                    display: "flex",
                                    justifyContent: "flex-end",
                                    marginBottom: 10
                                }}
                            >
                                <Button
                                    size="small"
                                    type="link"
                                    onClick={handleToggleAllTopics}
                                    style={{ padding: 0, height: "auto" }}
                                >
                                    {isAllStaged
                                        ? isBg
                                            ? "Изчисти всички"
                                            : "Clear all"
                                        : t.allTopics(topics.length)}
                                </Button>
                            </div>
                        )}

                        {topics.length === 0 ? (
                            <Card size="small" style={{ background: "#fafafa" }}>
                                <Text type="secondary">{t.noTopicsAddedYet}</Text>
                            </Card>
                        ) : (
                            <div
                                style={{
                                    maxHeight: "55vh",
                                    overflowY: "auto",
                                    paddingRight: 2
                                }}
                            >
                                <Space
                                    direction="vertical"
                                    style={{ width: "100%" }}
                                    size="small"
                                >
                                    {topics.map((topic, idx) => {
                                        const qCount = topic.questionCount || 0;
                                        const isDisabled = qCount <= 0;
                                        const isSelected = stagedTopicSet.has(idx);

                                        return (
                                            <div
                                                key={topic._id}
                                                role="button"
                                                tabIndex={isDisabled ? -1 : 0}
                                                aria-pressed={isSelected}
                                                aria-disabled={isDisabled}
                                                onClick={() => {
                                                    if (!isDisabled) handleToggleTopic(idx);
                                                }}
                                                onKeyDown={(e) => {
                                                    if (
                                                        !isDisabled &&
                                                        (e.key === "Enter" || e.key === " ")
                                                    ) {
                                                        e.preventDefault();
                                                        handleToggleTopic(idx);
                                                    }
                                                }}
                                                style={{
                                                    display: "flex",
                                                    justifyContent: "space-between",
                                                    alignItems: "center",
                                                    gap: 12,
                                                    padding: "10px 14px",
                                                    borderRadius: 8,
                                                    border: isSelected
                                                        ? "1.5px solid #1677ff"
                                                        : "1px solid #d9d9d9",
                                                    background: isSelected
                                                        ? "#e6f4ff"
                                                        : isDisabled
                                                            ? "#f5f5f5"
                                                            : "#ffffff",
                                                    cursor: isDisabled
                                                        ? "not-allowed"
                                                        : "pointer",
                                                    opacity: isDisabled ? 0.65 : 1,
                                                    userSelect: "none"
                                                }}
                                            >
                                                <span style={{ fontSize: 14 }}>
                                                    {idx + 1}. {topic.title}
                                                </span>
                                                <Tag
                                                    color={
                                                        isSelected
                                                            ? "blue"
                                                            : qCount > 0
                                                                ? "geekblue"
                                                                : "default"
                                                    }
                                                    style={{ margin: 0, flexShrink: 0 }}
                                                >
                                                    {qCount} Q
                                                </Tag>
                                            </div>
                                        );
                                    })}
                                </Space>
                            </div>
                        )}
                    </div>
                )}
            </Modal>
        </div>
    );
}