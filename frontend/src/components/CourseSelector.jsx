import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    Alert,
    Button,
    Card,
    Divider,
    Segmented,
    Select,
    Slider,
    Space,
    Spin,
    Tag,
    Typography
} from "antd";
import { useLanguage } from "../App";
import { TRANSLATIONS } from "../i18n";

const { Title, Text } = Typography;

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";
const ALL_TOPICS_VALUE = "__ALL_TOPICS__";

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

function getSelectedQuestionCount(selection, maxQuestions) {
    const safeMax = Math.max(1, Number(maxQuestions) || 1);
    const raw = selection?.questionCount ?? safeMax;
    return Math.max(1, Math.min(Number(raw) || safeMax, safeMax));
}

function formatSelectionLabel(course, selection) {
    if (!course) return "Selected Topic";
    const topics = course.topics || [];
    const safeIdx = Math.max(
        0,
        Math.min(Number(selection.topicIndex) || 0, topics.length - 1)
    );
    const topic = topics[safeIdx];
    const topicLabel = topic ? topic.title : `Topic ${safeIdx + 1}`;
    return `${course.title} — ${topicLabel}`;
}

export default function CourseSelector({ onStartQuiz }) {
    const navigate = useNavigate();
    const { lang, setLang } = useLanguage();
    const t = TRANSLATIONS[lang];

    const [courses, setCourses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const [addedSelections, setAddedSelections] = useState([]);
    const [currentCourseId, setCurrentCourseId] = useState(undefined);

    useEffect(() => {
        let active = true;

        async function loadCatalog() {
            setLoading(true);
            setError(null);
            try {
                const res = await fetch(`${API_BASE}/api/courses`);
                if (!res.ok) {
                    throw new Error(`Failed to load courses (${res.status})`);
                }
                const data = await res.json();
                const list = Array.isArray(data.courses) ? data.courses : [];
                if (active) {
                    setCourses(list);
                }
            } catch (err) {
                if (active) {
                    setError(err.message || "Could not load courses from server.");
                }
            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        }

        loadCatalog();
        return () => {
            active = false;
        };
    }, []);

    const currentCourse = useMemo(
        () => courses.find((course) => course.id === currentCourseId) || null,
        [courses, currentCourseId]
    );

    const topics = currentCourse?.topics || [];

    const allTopicIndices = useMemo(
        () =>
            topics
                .map((_, idx) => idx)
                .filter((idx) => getTopicQuestionCount(currentCourse, idx) > 0),
        [currentCourse, topics]
    );

    const selectedTopicIndices = useMemo(() => {
        if (!currentCourse) return [];
        return addedSelections
            .filter((sel) => sel.courseId === currentCourse.id)
            .map((sel) => Number(sel.topicIndex))
            .filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < topics.length)
            .sort((a, b) => a - b);
    }, [addedSelections, currentCourse, topics.length]);

    const isAllSelected =
        allTopicIndices.length > 0 &&
        allTopicIndices.every((idx) => selectedTopicIndices.includes(idx));

    const dropdownValue = useMemo(() => {
        if (isAllSelected) {
            return [ALL_TOPICS_VALUE, ...selectedTopicIndices];
        }
        return selectedTopicIndices;
    }, [isAllSelected, selectedTopicIndices]);

    const totalEstimatedQuestions = useMemo(() => {
        return addedSelections.reduce((sum, sel) => {
            const course = courses.find((c) => c.id === sel.courseId);
            const maxQuestions = getTopicQuestionCount(course, sel.topicIndex);
            if (maxQuestions <= 0) return sum;
            return sum + getSelectedQuestionCount(sel, maxQuestions);
        }, 0);
    }, [addedSelections, courses]);

    const handleCourseChange = (courseId) => {
        setCurrentCourseId(courseId);
    };

    const handleTopicsChange = (values) => {
        if (!currentCourse) return;

        const hasAllNow = values.includes(ALL_TOPICS_VALUE);
        const numericIndices = values.filter((v) => typeof v === "number");

        let nextCourseIndices;
        if (hasAllNow && !isAllSelected) {
            nextCourseIndices = allTopicIndices;
        } else if (!hasAllNow && isAllSelected) {
            nextCourseIndices = [];
        } else {
            nextCourseIndices = Array.from(new Set(numericIndices))
                .filter((idx) => getTopicQuestionCount(currentCourse, idx) > 0)
                .sort((a, b) => a - b);
        }

        const nextSet = new Set(nextCourseIndices);

        setAddedSelections((prev) => {
            const keptOtherCourses = prev.filter(
                (item) => item.courseId !== currentCourse.id
            );
            const existingForCurrent = prev.filter(
                (item) => item.courseId === currentCourse.id && nextSet.has(item.topicIndex)
            );
            const existingIndices = new Set(
                existingForCurrent.map((item) => item.topicIndex)
            );

            const newlyAdded = nextCourseIndices
                .filter((idx) => !existingIndices.has(idx))
                .map((topicIndex) => ({
                    courseId: currentCourse.id,
                    topicIndex,
                    questionCount: getTopicQuestionCount(currentCourse, topicIndex),
                    mode: "single"
                }));

            return [...keptOtherCourses, ...existingForCurrent, ...newlyAdded];
        });
    };

    const handleSelectionQuestionCountChange = (indexToUpdate, nextValue) => {
        setAddedSelections((prev) =>
            prev.map((item, idx) => {
                if (idx !== indexToUpdate) return item;
                const course = courses.find((c) => c.id === item.courseId);
                const maxQuestions = getTopicQuestionCount(course, item.topicIndex);
                return {
                    ...item,
                    questionCount: getSelectedQuestionCount(
                        { ...item, questionCount: nextValue },
                        maxQuestions
                    )
                };
            })
        );
    };

    const handleRemoveSelection = (indexToRemove) => {
        setAddedSelections((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    };

    const canStartBigScreen =
        addedSelections.length > 0 && totalEstimatedQuestions > 0;

    const handleStartBigScreen = () => {
        if (!canStartBigScreen) return;

        const normalizedSelections = addedSelections.map((sel) => {
            const course = courses.find((c) => c.id === sel.courseId);
            const maxQuestions = getTopicQuestionCount(course, sel.topicIndex);
            return {
                ...sel,
                questionCount: getSelectedQuestionCount(sel, maxQuestions)
            };
        });

        if (typeof onStartQuiz === "function") {
            onStartQuiz(normalizedSelections);
        } else {
            navigate("/teacher/new", {
                state: { selections: normalizedSelections }
            });
        }
    };

    const totalCourseQuestions = useMemo(
        () =>
            topics.reduce((sum, topic) => sum + (topic.questionCount || 0), 0),
        [topics]
    );

    const topicDropdownOptions = useMemo(() => {
        if (!currentCourse) return [];
        return [
            {
                value: ALL_TOPICS_VALUE,
                searchLabel: t.allTopics(topics.length),
                label: (
                    <div
                        style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 8,
                            fontWeight: 600
                        }}
                    >
                        <span>{t.allTopics(topics.length)}</span>
                        <Tag color="geekblue" style={{ margin: 0 }}>
                            {totalCourseQuestions} Q
                        </Tag>
                    </div>
                )
            },
            ...topics.map((topic, idx) => ({
                value: idx,
                searchLabel: `${idx + 1}. ${topic.title}`,
                label: (
                    <div
                        style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 8
                        }}
                    >
                        <span>
                            {idx + 1}. {topic.title}
                        </span>
                        <Tag
                            color={(topic.questionCount || 0) > 0 ? "blue" : "default"}
                            style={{ margin: 0 }}
                        >
                            {topic.questionCount || 0} Q
                        </Tag>
                    </div>
                )
            }))
        ];
    }, [currentCourse, topics, totalCourseQuestions, t]);

    const languageSwitcher = (
        <Segmented
            size="small"
            value={lang}
            onChange={setLang}
            options={[
                { label: "EN", value: "en" },
                { label: "БГ", value: "bg" }
            ]}
        />
    );

    return (
        <div
            style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                minHeight: "100vh",
                padding: 24,
                background: "#f0f2f5"
            }}
        >
            <Card style={{ width: "100%", maxWidth: 640 }}>
                {loading ? (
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
                        <div
                            style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "flex-start",
                                gap: 12
                            }}
                        >
                            <div>
                                <Title level={3} style={{ margin: 0 }}>
                                    {t.buildQuiz}
                                </Title>
                                <Text type="secondary">{t.buildQuizSubtitle}</Text>
                            </div>
                            {languageSwitcher}
                        </div>

                        {/* Step 1: Course Selector */}
                        <div>
                            <Text strong style={{ display: "block", marginBottom: 8 }}>
                                {t.selectCourse}
                            </Text>
                            <Select
                                size="large"
                                showSearch
                                allowClear
                                optionFilterProp="label"
                                placeholder={t.chooseCoursePlaceholder}
                                value={currentCourseId}
                                onChange={handleCourseChange}
                                style={{ width: "100%" }}
                                options={courses.map((course) => ({
                                    value: course.id,
                                    label: `${course.title} (${course.subject})`
                                }))}
                            />
                        </div>

                        {/* Step 2: Multi-Topic Selector (live-syncs into Added Quiz Parts) */}
                        {currentCourse && (
                            <div>
                                <Text strong style={{ display: "block", marginBottom: 8 }}>
                                    {t.selectTopics}
                                </Text>
                                <Select
                                    mode="multiple"
                                    size="large"
                                    allowClear
                                    showSearch
                                    maxTagCount="responsive"
                                    optionFilterProp="searchLabel"
                                    placeholder={t.chooseTopicsPlaceholder(currentCourse.title)}
                                    value={dropdownValue}
                                    onChange={handleTopicsChange}
                                    style={{ width: "100%" }}
                                    options={topicDropdownOptions}
                                />
                            </div>
                        )}

                        {/* Added Quiz Parts */}
                        <div>
                            <Divider style={{ margin: "4px 0 16px" }} />
                            <div
                                style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    marginBottom: 8
                                }}
                            >
                                <Text strong>{t.addedParts(addedSelections.length)}</Text>
                                <Tag color={canStartBigScreen ? "geekblue" : "default"}>
                                    {t.totalQuestions(totalEstimatedQuestions)}
                                </Tag>
                            </div>

                            {addedSelections.length === 0 ? (
                                <Card size="small" style={{ background: "#fafafa" }}>
                                    <Text type="secondary">{t.noTopicsAddedYet}</Text>
                                </Card>
                            ) : (
                                <Space direction="vertical" style={{ width: "100%" }} size="small">
                                    {addedSelections.map((sel, idx) => {
                                        const course = courses.find((c) => c.id === sel.courseId);
                                        const maxQuestions = getTopicQuestionCount(
                                            course,
                                            sel.topicIndex
                                        );
                                        const chosenCount = getSelectedQuestionCount(
                                            sel,
                                            maxQuestions
                                        );

                                        return (
                                            <Card
                                                key={`${sel.courseId}-${sel.topicIndex}-${idx}`}
                                                size="small"
                                                style={{ background: "#fafafa" }}
                                            >
                                                <div
                                                    style={{
                                                        display: "flex",
                                                        justifyContent: "space-between",
                                                        alignItems: "center",
                                                        gap: 8
                                                    }}
                                                >
                                                    <div>
                                                        <Text strong>
                                                            {formatSelectionLabel(course, sel)}
                                                        </Text>
                                                        <div>
                                                            <Tag color="blue" style={{ marginTop: 4 }}>
                                                                {t.questionCountLabel(chosenCount)}
                                                            </Tag>
                                                        </div>
                                                    </div>
                                                    <Button
                                                        size="small"
                                                        danger
                                                        type="text"
                                                        onClick={() => handleRemoveSelection(idx)}
                                                    >
                                                        {t.remove}
                                                    </Button>
                                                </div>

                                                {maxQuestions > 1 && (
                                                    <div style={{ marginTop: 8 }}>
                                                        <Slider
                                                            min={1}
                                                            max={maxQuestions}
                                                            value={chosenCount}
                                                            onChange={(val) =>
                                                                handleSelectionQuestionCountChange(
                                                                    idx,
                                                                    val
                                                                )
                                                            }
                                                        />
                                                    </div>
                                                )}
                                            </Card>
                                        );
                                    })}
                                </Space>
                            )}
                        </div>

                        {/* Start Big Screen */}
                        <Button
                            type="primary"
                            block
                            size="large"
                            disabled={!canStartBigScreen}
                            onClick={handleStartBigScreen}
                        >
                            {t.startBigScreen}
                        </Button>
                    </Space>
                )}
            </Card>
        </div>
    );
}