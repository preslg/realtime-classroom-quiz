import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    Alert,
    Badge,
    Button,
    Card,
    Checkbox,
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
import { ArrowRightOutlined, FilterOutlined } from "@ant-design/icons";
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
    const [hasAnyCoursesInCatalog, setHasAnyCoursesInCatalog] = useState(true);
    const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
    const [loadingCourses, setLoadingCourses] = useState(true);
    const [error, setError] = useState(null);

    const [onlyCollaborativeCourses, setOnlyCollaborativeCourses] = useState(false);
    const [selectedDisciplineId, setSelectedDisciplineId] = useState(undefined);
    const [isFilterOpen, setIsFilterOpen] = useState(false);

    const [currentCourseId, setCurrentCourseId] = useState(undefined);
    const [stagedTopicIndices, setStagedTopicIndices] = useState([]);
    const [isTopicModalOpen, setIsTopicModalOpen] = useState(false);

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

    const loadSelectorCourses = useCallback(
        async (signal) => {
            setLoadingCourses(true);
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

                const res = await fetch(url.toString(), { signal });
                if (!res.ok) {
                    throw new Error(`Failed to load courses (${res.status})`);
                }

                const data = await res.json();
                const list = Array.isArray(data.courses) ? data.courses : [];

                if (!signal?.aborted) {
                    setCourses(list);
                    setHasLoadedOnce(true);

                    const hasActiveFilter =
                        Boolean(selectedDisciplineId) || scope === "mine";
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
                    setLoadingCourses(false);
                }
            }
        },
        [userId, onlyCollaborativeCourses, selectedDisciplineId]
    );

    useEffect(() => {
        if (profileLoading) return;

        const controller = new AbortController();
        loadDisciplines(controller.signal);
        loadSelectorCourses(controller.signal);
        return () => {
            controller.abort();
        };
    }, [profileLoading, loadDisciplines, loadSelectorCourses]);

    const disciplineOptions = useMemo(() => {
        return disciplines.map((disc) => ({
            value: String(disc._id),
            label: disc.name
        }));
    }, [disciplines]);

    const currentCourse = useMemo(
        () => courses.find((course) => course?._id === currentCourseId) || null,
        [courses, currentCourseId]
    );

    useEffect(() => {
        if (currentCourseId && !currentCourse && !loadingCourses) {
            setCurrentCourseId(undefined);
            setStagedTopicIndices([]);
            setIsTopicModalOpen(false);
        }
    }, [currentCourseId, currentCourse, loadingCourses]);

    const handleScopeChange = (val) => {
        setCurrentCourseId(undefined);
        setOnlyCollaborativeCourses(val === "mine");
    };

    const handleDisciplineFilterChange = (val) => {
        setCurrentCourseId(undefined);
        setSelectedDisciplineId(val || undefined);
    };

    const handleResetFilters = () => {
        setCurrentCourseId(undefined);
        setOnlyCollaborativeCourses(false);
        setSelectedDisciplineId(undefined);
    };

    const handleGoToSetup = () => {
        if (typeof onProceedToSetup === "function") {
            onProceedToSetup();
        } else {
            navigate("/setup");
        }
    };

    const activeFilterCount =
        (onlyCollaborativeCourses ? 1 : 0) +
        (selectedDisciplineId ? 1 : 0);

    const isInitialLoad = profileLoading || (!hasLoadedOnce && loadingCourses);
    const isFilteringCourses = hasLoadedOnce && loadingCourses;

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
            const disciplineLabel = course.discipline?.name || "";

            return {
                value: course._id,
                label: disciplineLabel ? `${course.title} (${disciplineLabel})` : course.title,
                searchText: `${course.title} ${disciplineLabel} ${course.creatorName || ""}`,
                renderLabel: (
                    <span>
                        {course.title}{" "}
                        {disciplineLabel && (
                            <span className="collab-navy-muted">({disciplineLabel})</span>
                        )}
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

        handleGoToSetup();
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
                        style={{ display: "block", fontSize: 13, marginBottom: 6, color: "#ffffff" }}
                    >
                        {isBg ? "Курсове" : "Course scope"}
                    </Text>
                    <Segmented
                        block
                        size="small"
                        className="collab-navy-segmented"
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

                <Divider className="collab-navy-divider" style={{ margin: 0 }} />

                <div>
                    <Text
                        strong
                        style={{ display: "block", fontSize: 13, marginBottom: 6, color: "#ffffff" }}
                    >
                        {isBg ? "Дисциплина" : "Discipline"}
                    </Text>
                    <Select
                        allowClear
                        showSearch
                        size="middle"
                        className="collab-navy-select"
                        popupClassName="collab-navy-select-dropdown"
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
                            style={{ padding: 0, height: "auto", color: "#91caff" }}
                        >
                            {isBg ? "Изчисти филтрите" : "Reset filters"}
                        </Button>
                    </div>
                )}
            </Space>
        </div>
    );

    return (
        <div className="collab-selector-wrapper">
            <Card className="collab-navy-card" style={{ width: "100%", maxWidth: 640 }}>
                {isInitialLoad ? (
                    <div style={{ padding: 36, textAlign: "center" }}>
                        <Spin size="large" />
                        <div style={{ marginTop: 12 }}>
                            <Text className="collab-navy-muted">{t.loadingCourses}</Text>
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
                            <Title level={3} style={{ margin: 0, color: "#ffffff" }}>
                                {t.buildQuiz}
                            </Title>
                            <Text
                                className="collab-navy-muted"
                                style={{ display: "block", marginTop: 4 }}
                            >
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
                                <Text strong style={{ color: "#ffffff" }}>
                                    {t.selectCourse}
                                </Text>

                                <Popover
                                    overlayClassName="collab-navy-popover"
                                    content={filterPopoverContent}
                                    trigger="click"
                                    placement="bottomRight"
                                    open={isFilterOpen}
                                    onOpenChange={setIsFilterOpen}
                                >
                                    <Badge
                                        className="collab-navy-badge"
                                        count={activeFilterCount}
                                        size="small"
                                    >
                                        <Button
                                            size="small"
                                            icon={<FilterOutlined />}
                                            className={
                                                activeFilterCount > 0
                                                    ? "collab-navy-filter-btn is-active"
                                                    : "collab-navy-filter-btn"
                                            }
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
                                disabled={isFilteringCourses}
                                popupClassName="collab-navy-select-dropdown"
                                className={
                                    isFilteringCourses
                                        ? "collab-navy-select course-select-loading"
                                        : "collab-navy-select"
                                }
                                filterOption={(input, option) =>
                                    (option?.searchText || option?.label || "")
                                        .toLowerCase()
                                        .includes(input.toLowerCase())
                                }
                                placeholder={
                                    isFilteringCourses
                                        ? isBg
                                            ? "Зареждане на курсове..."
                                            : "Loading courses..."
                                        : t.chooseCoursePlaceholder
                                }
                                value={isFilteringCourses ? undefined : currentCourseId}
                                onChange={handleCourseChange}
                                style={{ width: "100%" }}
                                options={courseOptions.map((opt) => ({
                                    value: opt.value,
                                    label: opt.renderLabel,
                                    searchText: opt.searchText
                                }))}
                            />

                            {!isFilteringCourses && activeFilterCount > 0 && courses.length === 0 && (
                                <Text
                                    className="collab-navy-muted"
                                    style={{ display: "block", marginTop: 8, fontSize: 12 }}
                                >
                                    {isBg
                                        ? "Няма намерени курсове с избраните филтри."
                                        : "No courses match the selected filters."}
                                </Text>
                            )}
                        </div>

                        {addedSelections.length > 0 && (
                            <div style={{ display: "flex", justifyContent: "flex-end" }}>
                                <Button
                                    type="primary"
                                    icon={<ArrowRightOutlined />}
                                    iconPosition="end"
                                    onClick={handleGoToSetup}
                                >
                                    {isBg
                                        ? `Към настройките (${addedSelections.length})`
                                        : `Continue to Setup (${addedSelections.length})`}
                                </Button>
                            </div>
                        )}
                    </Space>
                )}
            </Card>

            <Modal
                className="collab-navy-modal"
                open={isTopicModalOpen && Boolean(currentCourse)}
                onCancel={handleCloseTopicModal}
                centered
                destroyOnHidden
                style={{ maxWidth: "calc(100vw - 24px)" }}
                title={
                    currentCourse ? (
                        <div>
                            <div style={{ fontSize: 16, fontWeight: 600, color: "#ffffff" }}>
                                {currentCourse.title}
                            </div>
                            <Text
                                className="collab-navy-muted"
                                style={{ fontSize: 13, fontWeight: 400 }}
                            >
                                {t.selectTopics}
                            </Text>
                        </div>
                    ) : null
                }
                footer={
                    <Space style={{ width: "100%", justifyContent: "flex-end" }}>
                        <Button className="collab-navy-cancel-btn" onClick={handleCloseTopicModal}>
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
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    gap: 8,
                                    marginBottom: 10
                                }}
                            >
                                <Text className="collab-navy-muted" style={{ fontSize: 12 }}>
                                    {isBg
                                        ? "Можете да изберете няколко теми"
                                        : "You can select multiple topics"}
                                </Text>
                                <Button
                                    size="small"
                                    type="link"
                                    onClick={handleToggleAllTopics}
                                    style={{ padding: 0, height: "auto", color: "#91caff" }}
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
                            <Card
                                size="small"
                                style={{
                                    background: "var(--collab-navy-surface)",
                                    borderColor: "var(--collab-navy-border)"
                                }}
                            >
                                <Text className="collab-navy-muted">{t.noTopicsAddedYet}</Text>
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
                                        const rowClassName = [
                                            "collab-navy-topic-row",
                                            isSelected ? "is-selected" : "",
                                            isDisabled ? "is-disabled" : ""
                                        ]
                                            .filter(Boolean)
                                            .join(" ");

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
                                                className={rowClassName}
                                                style={{
                                                    display: "flex",
                                                    alignItems: "center",
                                                    justifyContent: "space-between",
                                                    gap: 10
                                                }}
                                            >
                                                <div
                                                    style={{
                                                        display: "flex",
                                                        alignItems: "center",
                                                        gap: 10,
                                                        minWidth: 0
                                                    }}
                                                >
                                                    <Checkbox
                                                        checked={isSelected}
                                                        disabled={isDisabled}
                                                        tabIndex={-1}
                                                        style={{ pointerEvents: "none", flexShrink: 0 }}
                                                    />
                                                    <span style={{ fontSize: 14 }}>
                                                        {idx + 1}. {topic.title}
                                                    </span>
                                                </div>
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