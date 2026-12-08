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

function getCourseSlug(course) {
    return course?.slug || course?.id;
}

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

function isCollaborativeMemberCourse(course, userId) {
    if (!course || !userId) return false;
    if (Array.isArray(course.members) && course.members.some((m) => m?.userId === userId)) {
        return true;
    }
    return Boolean(course.createdBy && course.createdBy === userId);
}

export default function CourseSelector({ onProceedToSetup }) {
    const navigate = useNavigate();
    const { lang } = useLanguage();
    const isBg = lang === "bg";
    const t = TRANSLATIONS[lang];
    const { selections: addedSelections, addTopicSelections } = useQuizSelections();
    const { userId, loading: profileLoading } = useUserProfile();

    const [courses, setCourses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const [onlyCollaborativeCourses, setOnlyCollaborativeCourses] = useState(false);
    const [selectedSubject, setSelectedSubject] = useState(undefined);
    const [isFilterOpen, setIsFilterOpen] = useState(false);

    const [currentCourseSlug, setCurrentCourseSlug] = useState(undefined);
    const [stagedTopicIndices, setStagedTopicIndices] = useState([]);
    const [isTopicModalOpen, setIsTopicModalOpen] = useState(false);

    const loadCatalog = useCallback(async (signal) => {
        setLoading(true);
        setError(null);
        try {
            const url = new URL(`${API_BASE}/api/courses`);
            if (userId) {
                url.searchParams.set("userId", userId);
            }

            const res = await fetch(url.toString(), { signal });
            if (!res.ok) {
                throw new Error(`Failed to load courses (${res.status})`);
            }
            const data = await res.json();
            const list = Array.isArray(data.courses) ? data.courses : [];
            if (!signal?.aborted) {
                setCourses(list);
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
    }, [userId]);

    useEffect(() => {
        if (profileLoading) return;

        const controller = new AbortController();
        loadCatalog(controller.signal);
        return () => {
            controller.abort();
        };
    }, [profileLoading, loadCatalog]);

    const subjectOptions = useMemo(() => {
        const baseList = onlyCollaborativeCourses
            ? courses.filter((c) => isCollaborativeMemberCourse(c, userId))
            : courses;

        const uniqueSubjects = Array.from(
            new Set(
                baseList
                    .map((c) => (typeof c.subject === "string" ? c.subject.trim() : ""))
                    .filter(Boolean)
            )
        ).sort((a, b) => a.localeCompare(b));

        return uniqueSubjects.map((subj) => ({
            value: subj,
            label: subj
        }));
    }, [courses, onlyCollaborativeCourses, userId]);

    const visibleCourses = useMemo(() => {
        return courses.filter((course) => {
            if (
                onlyCollaborativeCourses &&
                !isCollaborativeMemberCourse(course, userId)
            ) {
                return false;
            }
            if (
                selectedSubject &&
                (course.subject || "").trim().toLowerCase() !==
                    selectedSubject.trim().toLowerCase()
            ) {
                return false;
            }
            return true;
        });
    }, [courses, onlyCollaborativeCourses, selectedSubject, userId]);

    const currentCourse = useMemo(
        () =>
            visibleCourses.find(
                (course) => getCourseSlug(course) === currentCourseSlug
            ) || null,
        [visibleCourses, currentCourseSlug]
    );

    const clearIncompatibleSelection = (nextOnlyCollab, nextSubject) => {
        if (!currentCourseSlug) return;
        const stillMatches = courses.some((course) => {
            if (getCourseSlug(course) !== currentCourseSlug) return false;
            if (nextOnlyCollab && !isCollaborativeMemberCourse(course, userId)) {
                return false;
            }
            if (
                nextSubject &&
                (course.subject || "").trim().toLowerCase() !==
                    nextSubject.trim().toLowerCase()
            ) {
                return false;
            }
            return true;
        });

        if (!stillMatches) {
            setCurrentCourseSlug(undefined);
            setStagedTopicIndices([]);
            setIsTopicModalOpen(false);
        }
    };

    const handleScopeChange = (val) => {
        const nextOnlyCollab = val === "mine";
        setOnlyCollaborativeCourses(nextOnlyCollab);
        clearIncompatibleSelection(nextOnlyCollab, selectedSubject);
    };

    const handleSubjectFilterChange = (val) => {
        setSelectedSubject(val || undefined);
        clearIncompatibleSelection(onlyCollaborativeCourses, val || undefined);
    };

    const handleResetFilters = () => {
        setOnlyCollaborativeCourses(false);
        setSelectedSubject(undefined);
    };

    const activeFilterCount =
        (onlyCollaborativeCourses ? 1 : 0) + (selectedSubject ? 1 : 0);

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
        return visibleCourses.map((course) => {
            const slug = getCourseSlug(course);
            return {
                value: slug,
                label: `${course.title} (${course.subject})`,
                searchText: `${course.title} ${course.subject} ${course.creatorName || ""}`,
                renderLabel: (
                    <span>
                        {course.title}{" "}
                        <Text type="secondary">({course.subject})</Text>
                    </span>
                )
            };
        });
    }, [visibleCourses]);

    const handleCourseChange = (courseSlug) => {
        setCurrentCourseSlug(courseSlug);
        if (!courseSlug) {
            setStagedTopicIndices([]);
            setIsTopicModalOpen(false);
            return;
        }
        const preselected = addedSelections
            .filter((sel) => sel.courseId === courseSlug)
            .map((sel) => Number(sel.topicIndex));
        setStagedTopicIndices(preselected);
        setIsTopicModalOpen(true);
    };

    const handleCloseTopicModal = () => {
        setIsTopicModalOpen(false);
        setCurrentCourseSlug(undefined);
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
        const slug = getCourseSlug(currentCourse);
        if (!currentCourse || !slug || stagedTopicIndices.length === 0) return;

        addTopicSelections(slug, stagedTopicIndices, topics);
        setIsTopicModalOpen(false);
        setCurrentCourseSlug(undefined);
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
                        {isBg ? "Предмет" : "Subject"}
                    </Text>
                    <Select
                        allowClear
                        showSearch
                        size="middle"
                        style={{ width: "100%" }}
                        placeholder={isBg ? "Всички предмети" : "All subjects"}
                        value={selectedSubject}
                        onChange={handleSubjectFilterChange}
                        options={subjectOptions}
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
                ) : courses.length === 0 ? (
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

                        {/* Course Selector + Filter Popover */}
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
                                value={currentCourseSlug}
                                onChange={handleCourseChange}
                                style={{ width: "100%" }}
                                options={courseOptions.map((opt) => ({
                                    value: opt.value,
                                    label: opt.renderLabel,
                                    searchText: opt.searchText
                                }))}
                            />

                            {activeFilterCount > 0 && visibleCourses.length === 0 && (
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

            {/* Topic Selector Modal */}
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
                                                key={topic.id ?? idx}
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