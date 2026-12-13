export function buildStudentQuestion(question, isRevealed) {
    if (!question) return null;

    const sanitizedOptions = (question.options || []).map((opt) => {
        const _id = opt?._id != null ? String(opt._id) : "";

        if (isRevealed) {
            return {
                _id,
                text: opt.text,
                isCorrect: Boolean(opt.isCorrect),
                explanation: opt.explanation || ""
            };
        }

        return {
            _id,
            text: opt.text
        };
    });

    const _id = question?._id != null ? String(question._id) : "";

    return {
        _id,
        question: question.question,
        courseTitle: question.courseTitle || "",
        topicTitle: question.topicTitle || "",
        options: sanitizedOptions
    };
}