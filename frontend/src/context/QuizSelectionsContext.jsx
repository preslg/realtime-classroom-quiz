import React, { createContext, useCallback, useContext, useState } from "react";

const QuizSelectionsContext = createContext({
    selections: [],
    setSelections: () => { },
    addTopicSelections: () => { },
    updateSelectionQuestionCount: () => { },
    removeSelectionAt: () => { },
    clearSelections: () => { }
});

export function useQuizSelections() {
    return useContext(QuizSelectionsContext);
}

export function QuizSelectionsProvider({ children }) {
    const [selections, setSelections] = useState([]);

    const addTopicSelections = useCallback((courseId, topicIndices, topics = []) => {
        if (!courseId || !Array.isArray(topicIndices) || topicIndices.length === 0) {
            return;
        }

        const cleanIndices = Array.from(new Set(topicIndices))
            .map((idx) => Number(idx))
            .filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < topics.length)
            .filter((idx) => (topics[idx]?.questionCount || 0) > 0)
            .sort((a, b) => a - b);

        if (cleanIndices.length === 0) return;

        setSelections((prev) => {
            const existingKeys = new Set(
                prev.map((item) => `${item.courseId}:${item.topicIndex}`)
            );
            const newlyAdded = cleanIndices
                .filter((idx) => !existingKeys.has(`${courseId}:${idx}`))
                .map((topicIndex) => ({
                    courseId,
                    topicIndex,
                    questionCount: topics[topicIndex]?.questionCount || 1
                }));

            return [...prev, ...newlyAdded];
        });
    }, []);

    const updateSelectionQuestionCount = useCallback((indexToUpdate, nextCount) => {
        setSelections((prev) =>
            prev.map((item, idx) =>
                idx === indexToUpdate ? { ...item, questionCount: nextCount } : item
            )
        );
    }, []);

    const removeSelectionAt = useCallback((indexToRemove) => {
        setSelections((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    }, []);

    const clearSelections = useCallback(() => {
        setSelections([]);
    }, []);

    return (
        <QuizSelectionsContext.Provider
            value={{
                selections,
                setSelections,
                addTopicSelections,
                updateSelectionQuestionCount,
                removeSelectionAt,
                clearSelections
            }}
        >
            {children}
        </QuizSelectionsContext.Provider>
    );
}