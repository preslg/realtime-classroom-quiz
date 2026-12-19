import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    Alert,
    Button,
    Card,
    Divider,
    Modal,
    Slider,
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

const SETUP_BUTTON_STYLES = `
.collab-navy-primary-btn.ant-btn-primary:disabled,
.collab-navy-primary-btn.ant-btn-primary.ant-btn-disabled {
    background-color: var(--collab-navy-surface, #092b4d) !important;
    border-color: var(--collab-navy-border, rgba(255, 255, 255, 0.16)) !important;
    color: #ffffff !important;
    opacity: 0.72;
}
`;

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
 * Clamps a selection's requested question count to `[1, maxQuestions]`.
 *
 * @param {object} selection - Quiz topic selection item.
 * @param {number} maxQuestions - Available questions in the selected topic.
 * @returns {number}
 */
function getSelectedQuestionCount(selection, maxQuestions) {
    const safeMax = Math.max(1, Number(maxQuestions) || 1);
    const raw = selection?.questionCount ?? safeMax;

    return Math.max(1, Math.min(Number(raw) || safeMax, safeMax));
}

/**
 * Formats a display label (`Course Title — Topic Title`) for a selection item.
 *
 * @param {object|null} course - Matched course object (`course._id`).
 * @param {object} selection - Quiz topic selection item (`selection.courseId`, `selection.topicIndex`).
 * @returns {string}
 */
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

/**
 * Quiz configuration screen for adjusting per-topic question counts and launching
 * a live room or solo practice session, matching courses by `course._id`.
 *
 * @param {object} [props]
 * @param {Function} [props.onStartQuiz] - Callback `(normalizedSelections) => void` for live room creation.
 * @param {Function} [props.onStartPractice] - Callback `(normalizedSelections) => void` for solo practice.
 * @returns {JSX.Element}
 */
export default function QuizSetupScreen({ onStartQuiz, onStartPractice }) {
    const navigate = useNavigate();
    const { lang } = useLanguage();
    const t = TRANSLATIONS[lang];
    const { userId, loading: profileLoading } = useUserProfile();

    const {
        selections,
        updateSelectionQuestionCount,
        removeSelectionAt
    } = useQuizSelections();

    const [courses, setCourses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [startModalOpen, setStartModalOpen] = useState(false);

    useEffect(() => {
        if (profileLoading) return;

        let active = true;

        async function loadCatalog() {
            setLoading(true);
            setError(null);

            try {
                const url = new URL(`${API_BASE}/api/courses/selector`);
                url.searchParams.set("scope", "all");
                if (userId) {
                    url.searchParams.set("userId", userId);
                }

                const res = await fetch(url.toString());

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
                    setError(
                        err.message || "Could not load courses from server."
                    );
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
    }, [userId, profileLoading]);

    const totalEstimatedQuestions = useMemo(() => {
        return selections.reduce((sum, sel) => {
            const course = courses.find((c) => c?._id === sel.courseId);

            const maxQuestions = getTopicQuestionCount(
                course,
                sel.topicIndex
            );

            if (maxQuestions <= 0) return sum;

            return sum + getSelectedQuestionCount(sel, maxQuestions);
        }, 0);
    }, [selections, courses]);

    const handleSelectionQuestionCountChange = (indexToUpdate, nextValue) => {
        const item = selections[indexToUpdate];

        if (!item) return;

        const course = courses.find((c) => c?._id === item.courseId);

        const maxQuestions = getTopicQuestionCount(
            course,
            item.topicIndex
        );

        const clamped = getSelectedQuestionCount(
            { ...item, questionCount: nextValue },
            maxQuestions
        );

        updateSelectionQuestionCount(indexToUpdate, clamped);
    };

    const handleRemoveSelection = (indexToRemove) => {
        removeSelectionAt(indexToRemove);
    };

    const canStartQuiz =
        selections.length > 0 && totalEstimatedQuestions > 0;

    const getNormalizedSelections = () =>
        selections.map((sel) => {
            const course = courses.find((c) => c?._id === sel.courseId);

            const maxQuestions = getTopicQuestionCount(
                course,
                sel.topicIndex
            );

            return {
                ...sel,
                questionCount: getSelectedQuestionCount(
                    sel,
                    maxQuestions
                )
            };
        });

    const handleAddMoreCourses = () => {
        navigate("/");
    };

    const handleStartBigScreen = () => {
        if (!canStartQuiz) return;

        const normalizedSelections = getNormalizedSelections();

        if (typeof onStartQuiz === "function") {
            onStartQuiz(normalizedSelections);
        } else {
            navigate("/teacher/new", {
                state: { selections: normalizedSelections }
            });
        }
    };

    const handleStartSoloPractice = () => {
        if (!canStartQuiz) return;

        const normalizedSelections = getNormalizedSelections();

        if (typeof onStartPractice === "function") {
            onStartPractice(normalizedSelections);
        } else {
            navigate("/practice", {
                state: { selections: normalizedSelections }
            });
        }
    };

    return (
        <div
            className="collab-page-shell"
            style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center"
            }}
        >
            <style>{SETUP_BUTTON_STYLES}</style>

            <Card className="collab-navy-card" style={{ width: "100%", maxWidth: 640 }}>
                {loading || profileLoading ? (
                    <div style={{ padding: 36, textAlign: "center" }}>
                        <Spin size="large" />

                        <div style={{ marginTop: 12 }}>
                            <Text className="collab-navy-muted">
                                {t.loadingCourses}
                            </Text>
                        </div>
                    </div>
                ) : error ? (
                    <Alert
                        type="error"
                        showIcon
                        message={t.unableToLoadCourses}
                        description={
                            <span style={{ color: "rgba(255, 255, 255, 0.85)" }}>
                                {error}
                            </span>
                        }
                    />
                ) : (
                    <Space
                        direction="vertical"
                        style={{ width: "100%" }}
                        size="large"
                    >
                        <div>
                            <Title level={3} style={{ margin: 0, color: "#ffffff" }}>
                                {t.configurePartsTitle}
                            </Title>

                            <Text
                                className="collab-navy-muted"
                                style={{
                                    display: "block",
                                    marginTop: 4
                                }}
                            >
                                {t.configurePartsSubtitle}
                            </Text>
                        </div>

                        <div
                            style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 8,
                                flexWrap: "wrap"
                            }}
                        >
                            <Button
                                type="primary"
                                onClick={handleAddMoreCourses}
                            >
                                {t.addMoreCourses}
                            </Button>

                            <Tag
                                className={canStartQuiz ? "collab-navy-tag-blue" : "collab-navy-tag"}
                                style={{ margin: 0 }}
                            >
                                {t.totalQuestions(totalEstimatedQuestions)}
                            </Tag>
                        </div>

                        {selections.length === 0 ? (
                            <Card
                                size="small"
                                className="collab-navy-subcard"
                            >
                                <Text className="collab-navy-muted">
                                    {t.noTopicsAddedYet}
                                </Text>
                            </Card>
                        ) : (
                            <Space
                                direction="vertical"
                                style={{ width: "100%" }}
                                size="small"
                            >
                                {selections.map((sel, idx) => {
                                    const course = courses.find(
                                        (c) => c?._id === sel.courseId
                                    );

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
                                            className="collab-navy-subcard"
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
                                                    <Text strong style={{ color: "#ffffff" }}>
                                                        {formatSelectionLabel(
                                                            course,
                                                            sel
                                                        )}
                                                    </Text>

                                                    <div>
                                                        <Tag
                                                            className="collab-navy-tag"
                                                            style={{ marginTop: 4 }}
                                                        >
                                                            {t.questionCountLabel(
                                                                chosenCount
                                                            )}
                                                        </Tag>
                                                    </div>
                                                </div>

                                                <Button
                                                    size="small"
                                                    type="text"
                                                    className="collab-navy-danger-btn"
                                                    onClick={() =>
                                                        handleRemoveSelection(idx)
                                                    }
                                                >
                                                    {t.remove}
                                                </Button>
                                            </div>

                                            {maxQuestions > 1 && (
                                                <div style={{ marginTop: 10 }}>
                                                    <Slider
                                                        min={1}
                                                        max={maxQuestions}
                                                        value={chosenCount}
                                                        styles={{
                                                            track: { background: "var(--collab-navy-accent, #1677ff)" },
                                                            rail: { background: "var(--collab-navy-bg, #001529)" },
                                                            handle: { borderColor: "var(--collab-navy-text-light, #91caff)" }
                                                        }}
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

                        <Divider className="collab-navy-divider" style={{ margin: "4px 0" }} />

                        <Button
                            type="primary"
                            block
                            size="large"
                            className="collab-navy-primary-btn"
                            disabled={!canStartQuiz}
                            onClick={() => setStartModalOpen(true)}
                        >
                            {t.startTest}
                        </Button>
                    </Space>
                )}
            </Card>

            <Modal
                className="collab-navy-modal"
                title={
                    <Title level={4} style={{ margin: 0, color: "#ffffff" }}>
                        {t.startTestModalTitle}
                    </Title>
                }
                open={startModalOpen}
                onCancel={() => setStartModalOpen(false)}
                footer={null}
                centered
            >
                <Text
                    className="collab-navy-muted"
                    style={{
                        display: "block",
                        marginBottom: 16
                    }}
                >
                    {t.startTestModalDescription}
                </Text>

                <Space direction="vertical" style={{ width: "100%" }} size="middle">
                    <div
                        style={{
                            padding: 12,
                            borderRadius: 8,
                            border: "1px solid var(--collab-navy-border, rgba(255, 255, 255, 0.16))",
                            background: "var(--collab-navy-surface, #092b4d)"
                        }}
                    >
                        <Text
                            className="collab-navy-muted"
                            style={{
                                display: "block",
                                marginBottom: 8,
                                fontSize: 13
                            }}
                        >
                            {t.startBigScreenHint}
                        </Text>
                        <Button
                            type="primary"
                            block
                            size="large"
                            onClick={() => {
                                setStartModalOpen(false);
                                handleStartBigScreen();
                            }}
                        >
                            {t.createRoom}
                        </Button>
                    </div>

                    <div
                        style={{
                            padding: 12,
                            borderRadius: 8,
                            border: "1px solid var(--collab-navy-border, rgba(255, 255, 255, 0.16))",
                            background: "var(--collab-navy-surface, #092b4d)"
                        }}
                    >
                        <Text
                            className="collab-navy-muted"
                            style={{
                                display: "block",
                                marginBottom: 8,
                                fontSize: 13
                            }}
                        >
                            {t.startSoloPracticeHint}
                        </Text>
                        <Button
                            type="primary"
                            block
                            size="large"
                            onClick={() => {
                                setStartModalOpen(false);
                                handleStartSoloPractice();
                            }}
                        >
                            {t.takeItAlone}
                        </Button>
                    </div>
                </Space>
            </Modal>
        </div>
    );
}