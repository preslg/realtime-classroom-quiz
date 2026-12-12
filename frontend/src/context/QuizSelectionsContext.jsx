import React, { createContext, useCallback, useContext, useState } from "react";

const QuizSelectionsContext = createContext({
    selections: [],
    setSelections: () => {},
    addTopicSelections: () => {},
    updateSelectionQuestionCount: () => {},
    removeSelectionAt: () => {},
    clearSelections: () => {}
});

/**
 * Hook for reading and mutating staged quiz topic selections.
 *
 * @returns {object}
 */
export function useQuizSelections() {
    return useContext(QuizSelectionsContext);
}

/**
 * Provides quiz topic selections keyed by `courseId` (serialized `Course._id`)
 * and zero-based `topicIndex`.
 *
 * @param {object} props
 * @param {React.ReactNode} props.children - Child tree.
 * @returns {JSX.Element}
 */
export function QuizSelectionsProvider({ children }) {
    const [selections, setSelections] = useState([]);

    const addTopicSelections = useCallback((courseId, topicIndices, topics = []) => {
        const normalizedCourseId = courseId != null ? String(courseId).trim() : "";
        if (!normalizedCourseId || !Array.isArray(topicIndices) || topicIndices.length === 0) {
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
                prev.map((item) => `${String(item.courseId)}:${item.topicIndex}`)
            );
            const newlyAdded = cleanIndices
                .filter((idx) => !existingKeys.has(`${normalizedCourseId}:${idx}`))
                .map((topicIndex) => ({
                    courseId: normalizedCourseId,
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