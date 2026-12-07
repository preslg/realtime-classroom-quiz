import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    Alert,
    Button,
    Card,
    Modal,
    Select,
    Space,
    Spin,
    Tag,
    Typography
} from "antd";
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

export default function CourseSelector({ onProceedToSetup }) {
    const navigate = useNavigate();
    const { lang } = useLanguage();
    const t = TRANSLATIONS[lang];
    const { selections: addedSelections, addTopicSelections } = useQuizSelections();
    const { userId, loading: profileLoading } = useUserProfile();

    const [courses, setCourses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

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

    const currentCourse = useMemo(
        () => courses.find((course) => getCourseSlug(course) === currentCourseSlug) || null,
        [courses, currentCourseSlug]
    );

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
            const slug = getCourseSlug(course);
            const isOwner = Boolean(userId && course.createdBy === userId);
            const isSharedPublic = Boolean(!isOwner && course.isPublic);

            let badge = null;
            if (isOwner) {
                badge = (
                    <Tag color="purple" style={{ marginInlineStart: 8, marginInlineEnd: 0 }}>
                        {lang === "bg" ? "Мой курс" : "My Course"}
                    </Tag>
                );
            } else if (isSharedPublic) {
                badge = (
                    <Tag color="cyan" style={{ marginInlineStart: 8, marginInlineEnd: 0 }}>
                        {lang === "bg" ? "Публичен" : "Public"}
                    </Tag>
                );
            }

            return {
                value: slug,
                label: `${course.title} (${course.subject})`,
                searchText: `${course.title} ${course.subject} ${course.creatorName || ""}`,
                renderLabel: (
                    <div
                        style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 8
                        }}
                    >
                        <span>
                            {course.title} <Text type="secondary">({course.subject})</Text>
                        </span>
                        {badge}
                    </div>
                )
            };
        });
    }, [courses, userId, lang]);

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
            ? t.addTopics || (lang === "bg" ? "Добави теми" : "Add Topics")
            : t.addTopic || (lang === "bg" ? "Добави тема" : "Add Topic");

    const cancelLabel = t.cancel || (lang === "bg" ? "Отказ" : "Cancel");

    return (
        <div
            style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                minHeight: "50vh",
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

                        {/* Course Selector */}
                        <div>
                            <Text strong style={{ display: "block", marginBottom: 8 }}>
                                {t.selectCourse}
                            </Text>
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
                        </div>
                    </Space>
                )}
            </Card>

            {/* Topic Selector Modal */}
            <Modal
                open={isTopicModalOpen && Boolean(currentCourse)}
                onCancel={handleCloseTopicModal}
                centered
                destroyOnClose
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
                                        ? lang === "bg"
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