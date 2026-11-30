import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button, Card, NoticeBar, ProgressBar, Result, Space, Tag } from "antd-mobile";
import {
    CheckCircleOutline,
    CloseCircleOutline,
    ExclamationCircleOutline
} from "antd-mobile-icons";
import { useLanguage } from "../App";
import { TRANSLATIONS } from "../i18n";
import { useQuizSelections } from "../context/QuizSelectionsContext";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

export default function PracticeScreen({ selections: propSelections }) {
    const location = useLocation();
    const navigate = useNavigate();
    const { lang } = useLanguage();
    const t = TRANSLATIONS[lang];
    const { selections: contextSelections } = useQuizSelections();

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

    // Map of questionIndex -> { selectedOptionId, isCorrect }
    const [resultsByIndex, setResultsByIndex] = useState({});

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

    const correctCount = useMemo(
        () =>
            Object.values(resultsByIndex).filter((entry) => entry?.isCorrect).length,
        [resultsByIndex]
    );

    if (loading) {
        return (
            <div style={{ padding: 40, textAlign: "center" }}>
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
            <div style={{ padding: 24, maxWidth: 500, margin: "0 auto" }}>
                <Result
                    status="error"
                    title={t.unableToStartPractice}
                    description={error}
                />
                <Button block color="primary" onClick={() => navigate("/")}>
                    {t.backToCourses}
                </Button>
            </div>
        );
    }

    const totalQuestions = quizData.questions.length;
    const currentQuestion = quizData.questions[currentIndex];
    const isLastQuestion = currentIndex === totalQuestions - 1;
    const courseLabel = currentQuestion.courseTitle || quizData.title;

    const handleSelectAndRevealOption = (optionId) => {
        if (isRevealed) return;

        const chosenOption = currentQuestion.options.find(
            (opt) => opt.id === optionId
        );
        const isCorrect = Boolean(chosenOption?.isCorrect);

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

        setCurrentIndex((prev) => prev + 1);
        setSelectedOptionId(null);
        setIsRevealed(false);
    };

    if (isFinished) {
        const percentage = Math.round((correctCount / totalQuestions) * 100);

        return (
            <div
                style={{
                    padding: 16,
                    maxWidth: 500,
                    margin: "0 auto",
                    paddingBottom: 40,
                    boxSizing: "border-box"
                }}
            >
                <Card>
                    <Result
                        status={percentage >= 50 ? "success" : "warning"}
                        title={t.practiceCompleteTitle}
                        description={`${t.scoreSummary(correctCount, totalQuestions)} (${percentage}%)`}
                    />

                    <div style={{ margin: "12px 0 20px" }}>
                        <ProgressBar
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
                        <Button block fill="outline" size="large" onClick={() => navigate("/")}>
                            {t.backToCourses}
                        </Button>
                    </Space>
                </Card>
            </div>
        );
    }

    return (
        <div
            style={{
                padding: 16,
                maxWidth: 500,
                margin: "0 auto",
                paddingBottom: 40,
                boxSizing: "border-box"
            }}
        >
            <NoticeBar
                icon={null}
                content={t.questionOf(currentIndex + 1, totalQuestions)}
                color="info"
                style={{ "--height": "auto", padding: "10px 12px" }}
            />

            <div style={{ marginTop: 10 }}>
                <ProgressBar
                    percent={Math.round(((currentIndex + 1) / totalQuestions) * 100)}
                />
            </div>

            <Card style={{ marginTop: 16 }}>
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
                                    color: "#0958d9",
                                    background: "#e6f4ff",
                                    border: "1px solid #91caff",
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
                                    color: "#531dab",
                                    background: "#f9f0ff",
                                    border: "1px solid #d3adf7",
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
                <h2 style={{ margin: 0, overflowWrap: "anywhere" }}>
                    {currentQuestion.question}
                </h2>
            </Card>

            <div style={{ marginTop: 16 }}>
                <Space direction="vertical" block style={{ "--gap": "12px" }}>
                    {currentQuestion.options.map((opt) => {
                        const isSelected = selectedOptionId === opt.id;
                        const isCorrectOption = Boolean(opt.isCorrect);

                        const cardStyle = {
                            padding: "16px",
                            borderRadius: "8px",
                            border: "1px solid #e5e5e5",
                            background: "#fff",
                            cursor: isRevealed ? "default" : "pointer",
                            boxSizing: "border-box"
                        };

                        if (isRevealed) {
                            if (isCorrectOption && isSelected) {
                                cardStyle.border = "2px solid #389e0d";
                                cardStyle.background = "#f6ffed";
                            } else if (isCorrectOption) {
                                cardStyle.border = "2px dashed #52c41a";
                                cardStyle.background = "#fcffe6";
                            } else if (isSelected) {
                                cardStyle.border = "2px solid #ff4d4f";
                                cardStyle.background = "#fff2f0";
                            }
                        }

                        return (
                            <div
                                key={opt.id}
                                style={cardStyle}
                                onClick={() => handleSelectAndRevealOption(opt.id)}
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
                                            overflowWrap: "anywhere"
                                        }}
                                    >
                                        {opt.text}
                                    </span>

                                    {isRevealed && (
                                        <Space
                                            direction="vertical"
                                            align="end"
                                            style={{ "--gap": "4px", flexShrink: 0 }}
                                        >
                                            {isCorrectOption && (
                                                <Tag color="success">{t.correct}</Tag>
                                            )}

                                            {isSelected && (
                                                <Tag
                                                    color={isCorrectOption ? "primary" : "danger"}
                                                    fill={isCorrectOption ? "solid" : "outline"}
                                                >
                                                    {!isCorrectOption && <CloseCircleOutline />}{" "}
                                                    {t.yourPick}
                                                </Tag>
                                            )}
                                        </Space>
                                    )}
                                </div>

                                {isRevealed && opt.explanation && (
                                    <div
                                        style={{
                                            marginTop: 10,
                                            padding: "8px 12px",
                                            background: isCorrectOption ? "#f6ffed" : "#fffbe6",
                                            border: `1px solid ${
                                                isCorrectOption ? "#b7eb8f" : "#ffe58f"
                                            }`,
                                            borderRadius: 6,
                                            fontSize: 13,
                                            color: isCorrectOption ? "#237804" : "#d48806",
                                            overflowWrap: "anywhere",
                                            display: "flex",
                                            alignItems: "flex-start",
                                            gap: 8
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
                                )}
                            </div>
                        );
                    })}
                </Space>
            </div>

            {isRevealed && (
                <div style={{ marginTop: 24 }}>
                    <Button
                        block
                        color="success"
                        size="large"
                        onClick={handleNext}
                    >
                        {isLastQuestion ? t.finishPractice : t.nextQuestion}
                    </Button>
                </div>
            )}
        </div>
    );
}