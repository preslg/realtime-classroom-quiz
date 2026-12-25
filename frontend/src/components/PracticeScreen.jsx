import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, Card, NoticeBar, ProgressBar, Result, Space, Tag } from "antd-mobile";
import {
    CheckCircleOutline,
    CloseCircleOutline,
    ExclamationCircleOutline,
    MessageOutline
} from "antd-mobile-icons";
import { useLanguage } from "../App";
import { TRANSLATIONS } from "../i18n";
import { useQuizSelections } from "../context/QuizSelectionsContext";
import QuestionDiscussion from "../components/QuestionDiscussion";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

const REVEAL_STYLES = `
@keyframes practiceBadgeFadeIn {
    from {
        opacity: 0;
        transform: translateY(4px) scale(0.96);
    }
    to {
        opacity: 1;
        transform: translateY(0) scale(1);
    }
}

@keyframes practiceNextFadeIn {
    from {
        opacity: 0;
        transform: translateY(6px);
    }
    to {
        opacity: 1;
        transform: translateY(0);
    }
}

.practice-navy-shell {
    min-height: 100vh;
    width: 100%;
    background: var(--collab-page-bg, #0c294a);
    color: #ffffff;
    box-sizing: border-box;
}

.practice-navy-card.adm-card {
    background: var(--collab-navy-bg, #001529) !important;
    border: 1px solid var(--collab-navy-border, rgba(255, 255, 255, 0.16)) !important;
    border-top: 3px solid var(--collab-navy-accent, #1677ff) !important;
    box-shadow: 0 12px 32px rgba(0, 8, 20, 0.45);
    color: #ffffff !important;
}

.practice-navy-card.adm-card .adm-card-body,
.practice-navy-card.adm-card .adm-card-header {
    background: transparent !important;
    color: #ffffff !important;
}

.practice-navy-card.adm-card .adm-result,
.practice-navy-card.adm-card .adm-result .adm-result-title,
.practice-navy-card.adm-card .adm-result .adm-result-description {
    background: transparent !important;
    color: #ffffff !important;
}

.practice-navy-shell .adm-button-outline {
    background: var(--collab-navy-surface, #092b4d) !important;
    border-color: var(--collab-navy-border, rgba(255, 255, 255, 0.16)) !important;
    color: #ffffff !important;
}

.practice-navy-notice.adm-notice-bar {
    background: var(--collab-navy-bg, #001529) !important;
    border: 1px solid var(--collab-navy-border, rgba(255, 255, 255, 0.16)) !important;
    color: #ffffff !important;
    border-radius: 8px;
}

.practice-navy-progress.adm-progress-bar .adm-progress-bar-track {
    background: var(--collab-navy-bg, #001529) !important;
}

.practice-option-card {
    transition:
        background-color 320ms ease,
        border-color 320ms ease,
        box-shadow 320ms ease,
        transform 200ms ease,
        opacity 320ms ease;
    will-change: transform, background-color, border-color;
}

.practice-option-card--picked {
    transition-delay: 0ms;
}

.practice-option-card--correct-reveal {
    transition-delay: 160ms;
}

.practice-option-card--dimmed {
    transition-delay: 120ms;
}

.practice-option-card--interactive:active {
    transform: scale(0.988);
}

.practice-badge--picked {
    animation: practiceBadgeFadeIn 240ms cubic-bezier(0.22, 1, 0.36, 1) 40ms both;
}

.practice-badge--correct {
    animation: practiceBadgeFadeIn 260ms cubic-bezier(0.22, 1, 0.36, 1) 200ms both;
}

/* Gradual height + text reveal for explanations */
.practice-explanation-collapse {
    display: grid;
    grid-template-rows: 0fr;
    opacity: 0;
    margin-top: 0;
    transition:
        grid-template-rows 380ms cubic-bezier(0.22, 1, 0.36, 1),
        opacity 340ms ease,
        margin-top 380ms cubic-bezier(0.22, 1, 0.36, 1);
}

.practice-explanation-collapse--open {
    grid-template-rows: 1fr;
    opacity: 1;
    margin-top: 10px;
}

.practice-explanation-collapse--instant,
.practice-explanation-collapse--instant .practice-explanation-inner {
    transition: none !important;
    transition-delay: 0ms !important;
    animation: none !important;
}

.practice-explanation-inner {
    overflow: hidden;
    min-height: 0;
}

.practice-explanation-box {
    padding: 8px 12px;
    border-radius: 6px;
    font-size: 13px;
    overflow-wrap: anywhere;
    display: flex;
    align-items: flex-start;
    gap: 8px;
}

.practice-next-wrap {
    animation: practiceNextFadeIn 280ms cubic-bezier(0.22, 1, 0.36, 1) 480ms both;
}

@media (prefers-reduced-motion: reduce) {
    .practice-option-card,
    .practice-option-card--picked,
    .practice-option-card--correct-reveal,
    .practice-option-card--dimmed,
    .practice-option-card--interactive:active,
    .practice-badge--picked,
    .practice-badge--correct,
    .practice-explanation-collapse,
    .practice-next-wrap {
        animation: none !important;
        transition: none !important;
        transition-delay: 0ms !important;
        transform: none !important;
    }

    .practice-explanation-collapse--open {
        grid-template-rows: 1fr;
        opacity: 1;
        margin-top: 10px;
    }
}
`;

/**
 * Solo practice quiz screen where options are identified by `_id` (`opt._id`).
 *
 * @param {object} [props]
 * @param {Array<object>} [props.selections] - Topic selections overriding route/context selections.
 * @returns {JSX.Element}
 */
export default function PracticeScreen({ selections: propSelections }) {
    const location = useLocation();
    const navigate = useNavigate();
    const { lang } = useLanguage();
    const isBg = lang === "bg";
    const t = TRANSLATIONS[lang];
    const { selections: contextSelections, clearSelections } = useQuizSelections();

    const selections = useMemo(() => {
        if (Array.isArray(propSelections) && propSelections.length > 0) {
            return propSelections;
        }
        if (Array.isArray(location.state?.selections) && location.state.selections.length > 0) {
            return location.state.selections;
        }
        return contextSelections;
    }, [propSelections, location.state, contextSelections]);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [quizData, setQuizData] = useState(null);

    const [currentIndex, setCurrentIndex] = useState(0);
    const [selectedOptionId, setSelectedOptionId] = useState(null);
    const [isRevealed, setIsRevealed] = useState(false);
    const [isFinished, setIsFinished] = useState(false);
    const [instantReset, setInstantReset] = useState(false);
    const [showDiscussion, setShowDiscussion] = useState(false);

    // Map of questionIndex -> { selectedOptionId, isCorrect }
    const [resultsByIndex, setResultsByIndex] = useState({});

    const nextButtonRef = useRef(null);

    const handleBackToCourses = useCallback(() => {
        clearSelections();
        navigate("/");
    }, [clearSelections, navigate]);

    const loadPracticeQuiz = useCallback(async () => {
        if (!Array.isArray(selections) || selections.length === 0) {
            navigate("/", { replace: true });
            return;
        }

        setLoading(true);
        setError(null);
        setCurrentIndex(0);
        setSelectedOptionId(null);
        setIsRevealed(false);
        setIsFinished(false);
        setInstantReset(false);
        setShowDiscussion(false);
        setResultsByIndex({});

        try {
            const res = await fetch(`${API_BASE}/api/solo-quiz`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ selections, randomize: true })
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data?.error || t.unableToStartPractice);
            }

            setQuizData(data);
        } catch (err) {
            setError(err.message || t.unableToStartPractice);
        } finally {
            setLoading(false);
        }
    }, [selections, navigate, t.unableToStartPractice]);

    useEffect(() => {
        loadPracticeQuiz();
    }, [loadPracticeQuiz]);

    useEffect(() => {
        if (!instantReset) return;
        const raf = requestAnimationFrame(() => {
            setInstantReset(false);
        });
        return () => cancelAnimationFrame(raf);
    }, [instantReset]);

    useEffect(() => {
        if (!isRevealed) return;

        const prefersReducedMotion =
            typeof window !== "undefined" &&
            window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

        const timer = window.setTimeout(() => {
            const el = nextButtonRef.current;
            if (!el) return;
            const rect = el.getBoundingClientRect();
            const isBelowViewport = rect.bottom > window.innerHeight - 16;

            if (isBelowViewport) {
                el.scrollIntoView({
                    behavior: prefersReducedMotion ? "auto" : "smooth",
                    block: "nearest"
                });
            }
        }, 520);

        return () => window.clearTimeout(timer);
    }, [isRevealed]);

    const correctCount = useMemo(
        () =>
            Object.values(resultsByIndex).filter((entry) => entry?.isCorrect).length,
        [resultsByIndex]
    );

    if (loading) {
        return (
            <div className="practice-navy-shell" style={{ padding: 40, textAlign: "center" }}>
                <style>{REVEAL_STYLES}</style>
                {t.loadingPracticeQuiz}
            </div>
        );
    }

    if (
        error ||
        !quizData ||
        !Array.isArray(quizData.questions) ||
        quizData.questions.length === 0
    ) {
        return (
            <div className="practice-navy-shell" style={{ padding: 24 }}>
                <style>{REVEAL_STYLES}</style>
                <div style={{ maxWidth: 500, margin: "0 auto" }}>
                    <Card className="practice-navy-card" style={{ marginBottom: 16 }}>
                        <Result
                            status="error"
                            title={t.unableToStartPractice}
                            description={error}
                        />
                    </Card>
                    <Button block color="primary" onClick={handleBackToCourses}>
                        {t.backToCourses}
                    </Button>
                </div>
            </div>
        );
    }

    const totalQuestions = quizData.questions.length;
    const currentQuestion = quizData.questions[currentIndex];
    const isLastQuestion = currentIndex === totalQuestions - 1;
    const courseLabel = currentQuestion.courseTitle || quizData.title;
    const canShowDiscussion = Boolean(currentQuestion?.courseId && currentQuestion?._id);
    const discussionLabel = isBg ? "дискусия" : "Discussions";

    const handleSelectAndRevealOption = (optionId) => {
        if (isRevealed) return;

        const chosenOption = currentQuestion.options.find(
            (opt) => opt._id === optionId
        );
        const isCorrect = Boolean(chosenOption?.isCorrect);

        setInstantReset(false);
        setSelectedOptionId(optionId);
        setResultsByIndex((prev) => ({
            ...prev,
            [currentIndex]: {
                selectedOptionId: optionId,
                isCorrect
            }
        }));
        setIsRevealed(true);
    };

    const handleNext = () => {
        if (!isRevealed) return;

        if (isLastQuestion) {
            setIsFinished(true);
            return;
        }

        setInstantReset(true);
        setIsRevealed(false);
        setSelectedOptionId(null);
        setShowDiscussion(false);
        setCurrentIndex((prev) => prev + 1);

        window.scrollTo({ top: 0, behavior: "smooth" });
    };

    if (isFinished) {
        const percentage = Math.round((correctCount / totalQuestions) * 100);

        return (
            <div className="practice-navy-shell" style={{ padding: 16, paddingBottom: 40 }}>
                <style>{REVEAL_STYLES}</style>
                <div
                    style={{
                        maxWidth: 500,
                        margin: "0 auto",
                        boxSizing: "border-box"
                    }}
                >
                    <Card className="practice-navy-card">
                        <Result
                            status={percentage >= 50 ? "success" : "warning"}
                            title={t.practiceCompleteTitle}
                            description={`${t.scoreSummary(correctCount, totalQuestions)} (${percentage}%)`}
                        />

                        <div style={{ margin: "12px 0 20px" }}>
                            <ProgressBar
                                className="practice-navy-progress"
                                percent={percentage}
                                style={{
                                    "--fill-color": percentage >= 50 ? "#52c41a" : "#faad14"
                                }}
                            />
                        </div>

                        <Space direction="vertical" block style={{ "--gap": "10px" }}>
                            <Button block color="primary" size="large" onClick={loadPracticeQuiz}>
                                {t.restartPractice}
                            </Button>
                            <Button
                                block
                                fill="outline"
                                size="large"
                                onClick={handleBackToCourses}
                                style={{
                                    "--background-color": "var(--collab-navy-surface, #092b4d)",
                                    "--border-color": "var(--collab-navy-border, rgba(255, 255, 255, 0.16))",
                                    "--text-color": "#ffffff"
                                }}
                            >
                                {t.backToCourses}
                            </Button>
                        </Space>
                    </Card>
                </div>
            </div>
        );
    }

    return (
        <div className="practice-navy-shell" style={{ padding: 16, paddingBottom: 40 }}>
            <style>{REVEAL_STYLES}</style>

            <div
                style={{
                    maxWidth: 500,
                    margin: "0 auto",
                    boxSizing: "border-box"
                }}
            >
                <NoticeBar
                    className="practice-navy-notice"
                    icon={null}
                    content={t.questionOf(currentIndex + 1, totalQuestions)}
                    color="info"
                    style={{ "--height": "auto", padding: "10px 12px" }}
                />

                <div style={{ marginTop: 10 }}>
                    <ProgressBar
                        className="practice-navy-progress"
                        percent={Math.round(((currentIndex + 1) / totalQuestions) * 100)}
                        style={{ "--fill-color": "#1677ff" }}
                    />
                </div>

                <div key={currentIndex}>
                    <Card className="practice-navy-card" style={{ marginTop: 16 }}>
                        {(courseLabel || currentQuestion.topicTitle) && (
                            <div
                                style={{
                                    display: "flex",
                                    flexWrap: "wrap",
                                    gap: 6,
                                    marginBottom: 8
                                }}
                            >
                                {courseLabel && (
                                    <span
                                        style={{
                                            display: "inline-block",
                                            fontSize: 12,
                                            fontWeight: 500,
                                            color: "var(--collab-navy-text-light, #91caff)",
                                            background: "var(--collab-navy-surface, #092b4d)",
                                            border: "1px solid rgba(22, 119, 255, 0.55)",
                                            borderRadius: 6,
                                            padding: "2px 8px",
                                            overflowWrap: "anywhere"
                                        }}
                                    >
                                        {courseLabel}
                                    </span>
                                )}
                                {currentQuestion.topicTitle && (
                                    <span
                                        style={{
                                            display: "inline-block",
                                            fontSize: 12,
                                            fontWeight: 500,
                                            color: "#d3adf7",
                                            background: "rgba(114, 46, 209, 0.22)",
                                            border: "1px solid rgba(179, 127, 235, 0.5)",
                                            borderRadius: 6,
                                            padding: "2px 8px",
                                            overflowWrap: "anywhere"
                                        }}
                                    >
                                        {currentQuestion.topicTitle}
                                    </span>
                                )}
                            </div>
                        )}
                        <h2 style={{ margin: 0, color: "#ffffff", overflowWrap: "anywhere" }}>
                            {currentQuestion.question}
                        </h2>
                    </Card>

                    <div style={{ marginTop: 16 }}>
                        <Space direction="vertical" block style={{ "--gap": "12px" }}>
                            {currentQuestion.options.map((opt, idx) => {
                                const optionId = opt._id;
                                const isSelected = selectedOptionId === optionId;
                                const isCorrectOption = Boolean(opt.isCorrect);
                                const shouldShowExplanation = isRevealed && Boolean(opt.explanation);
                                const explanationDelayMs = 280 + idx * 70;

                                const cardStyle = {
                                    padding: "16px",
                                    borderRadius: "8px",
                                    border: "1px solid var(--collab-navy-border, rgba(255, 255, 255, 0.16))",
                                    background: "var(--collab-navy-bg, #001529)",
                                    color: "#ffffff",
                                    cursor: isRevealed ? "default" : "pointer",
                                    boxSizing: "border-box"
                                };

                                let phaseClass = "";
                                if (isRevealed) {
                                    if (isCorrectOption && isSelected) {
                                        cardStyle.border = "2px solid #52c41a";
                                        cardStyle.background = "rgba(82, 196, 26, 0.16)";
                                        phaseClass = "practice-option-card--picked";
                                    } else if (isSelected) {
                                        cardStyle.border = "2px solid #ff4d4f";
                                        cardStyle.background = "rgba(255, 77, 79, 0.16)";
                                        phaseClass = "practice-option-card--picked";
                                    } else if (isCorrectOption) {
                                        cardStyle.border = "2px dashed #52c41a";
                                        cardStyle.background = "rgba(82, 196, 26, 0.1)";
                                        phaseClass = "practice-option-card--correct-reveal";
                                    } else {
                                        cardStyle.opacity = 0.65;
                                        phaseClass = "practice-option-card--dimmed";
                                    }
                                }

                                const cardClassName = [
                                    "practice-option-card",
                                    !instantReset ? phaseClass : "",
                                    !isRevealed ? "practice-option-card--interactive" : ""
                                ]
                                    .filter(Boolean)
                                    .join(" ");

                                return (
                                    <div
                                        key={optionId}
                                        className={cardClassName}
                                        style={cardStyle}
                                        onClick={() => handleSelectAndRevealOption(optionId)}
                                    >
                                        <div
                                            style={{
                                                display: "flex",
                                                justifyContent: "space-between",
                                                alignItems: "flex-start",
                                                gap: 8
                                            }}
                                        >
                                            <span
                                                style={{
                                                    fontSize: 16,
                                                    fontWeight: "normal",
                                                    color: "#ffffff",
                                                    overflowWrap: "anywhere"
                                                }}
                                            >
                                                {opt.text}
                                            </span>

                                            {isRevealed && !instantReset && (isCorrectOption || isSelected) && (
                                                <Space
                                                    direction="vertical"
                                                    align="end"
                                                    style={{ "--gap": "4px", flexShrink: 0 }}
                                                >
                                                    {isSelected && (
                                                        <span className="practice-badge--picked">
                                                            <Tag
                                                                color={isCorrectOption ? "primary" : "danger"}
                                                                fill={isCorrectOption ? "solid" : "outline"}
                                                            >
                                                                {!isCorrectOption && <CloseCircleOutline />}{" "}
                                                                {t.yourPick}
                                                            </Tag>
                                                        </span>
                                                    )}

                                                    {isCorrectOption && (
                                                        <span className="practice-badge--correct">
                                                            <Tag color="success">{t.correct}</Tag>
                                                        </span>
                                                    )}
                                                </Space>
                                            )}
                                        </div>

                                        {opt.explanation && (
                                            <div
                                                className={[
                                                    "practice-explanation-collapse",
                                                    shouldShowExplanation
                                                        ? "practice-explanation-collapse--open"
                                                        : "",
                                                    instantReset ? "practice-explanation-collapse--instant" : ""
                                                ]
                                                    .filter(Boolean)
                                                    .join(" ")}
                                                style={
                                                    !instantReset && shouldShowExplanation
                                                        ? { transitionDelay: `${explanationDelayMs}ms` }
                                                        : undefined
                                                }
                                            >
                                                <div className="practice-explanation-inner">
                                                    <div
                                                        className="practice-explanation-box"
                                                        style={{
                                                            background: isCorrectOption
                                                                ? "rgba(82, 196, 26, 0.14)"
                                                                : "rgba(255, 77, 79, 0.14)",
                                                            border: `1px solid ${
                                                                isCorrectOption
                                                                    ? "rgba(82, 196, 26, 0.45)"
                                                                    : "rgba(255, 77, 79, 0.45)"
                                                            }`,
                                                            color: isCorrectOption ? "#95de64" : "#ffa39e"
                                                        }}
                                                    >
                                                        {isCorrectOption ? (
                                                            <CheckCircleOutline
                                                                aria-label={t.explanationLabel}
                                                                style={{
                                                                    fontSize: 16,
                                                                    marginTop: 1,
                                                                    flexShrink: 0
                                                                }}
                                                            />
                                                        ) : (
                                                            <ExclamationCircleOutline
                                                                aria-label={t.explanationLabel}
                                                                style={{
                                                                    fontSize: 16,
                                                                    marginTop: 1,
                                                                    flexShrink: 0
                                                                }}
                                                            />
                                                        )}
                                                        <span>{opt.explanation}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </Space>
                    </div>
                </div>

                {isRevealed && !instantReset && (
                    <div ref={nextButtonRef} className="practice-next-wrap" style={{ marginTop: 24 }}>
                        <Space direction="vertical" block style={{ "--gap": "10px" }}>
                            <Button
                                block
                                color="success"
                                size="large"
                                onClick={handleNext}
                            >
                                {isLastQuestion ? t.finishPractice : t.nextQuestion}
                            </Button>

                            {canShowDiscussion && (
                                <Button
                                    block
                                    fill="outline"
                                    size="large"
                                    onClick={() => setShowDiscussion((prev) => !prev)}
                                    style={{
                                        "--background-color": "var(--collab-navy-surface, #092b4d)",
                                        "--border-color": "var(--collab-navy-border, rgba(255, 255, 255, 0.16))",
                                        "--text-color": "#ffffff"
                                    }}
                                >
                                    <Space align="center" style={{ "--gap": "6px" }}>
                                        <MessageOutline />
                                        <span>{discussionLabel}</span>
                                    </Space>
                                </Button>
                            )}
                        </Space>

                        {showDiscussion && canShowDiscussion && (
                            <QuestionDiscussion
                                courseId={currentQuestion.courseId}
                                questionId={currentQuestion._id}
                                onClose={() => setShowDiscussion(false)}
                            />
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}