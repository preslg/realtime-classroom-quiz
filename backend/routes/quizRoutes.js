import { Router } from "express";
import { getCoursesCatalog, generateQuizFromSelections } from "../services/quizCatalog.js";

export function createQuizRouter({ getRoom, getActiveRoomCount, getStudentCount }) {
    const router = Router();

    router.get("/health", (_req, res) => {
        res.json({
            status: "ok",
            activeRooms: typeof getActiveRoomCount === "function" ? getActiveRoomCount() : 0
        });
    });

    router.get("/api/courses", async (_req, res) => {
        try {
            const courses = await getCoursesCatalog();
            return res.json({ courses });
        } catch (err) {
            console.error("Error fetching courses:", err);
            return res.status(500).json({ error: "Failed to load courses" });
        }
    });

    router.post("/api/solo-quiz", async (req, res) => {
        try {
            const { selections, randomize = true } = req.body || {};

            if (!Array.isArray(selections) || selections.length === 0) {
                return res.status(400).json({
                    error: "Course selections are required to generate a practice quiz"
                });
            }

            const generatedQuiz = await generateQuizFromSelections(selections, {
                randomize: Boolean(randomize)
            });

            if (!generatedQuiz.questions || generatedQuiz.questions.length === 0) {
                return res.status(404).json({
                    error: "No questions generated for the selected courses"
                });
            }

            return res.json({
                title: generatedQuiz.title,
                subject: generatedQuiz.subject,
                totalQuestions: generatedQuiz.questions.length,
                questions: generatedQuiz.questions
            });
        } catch (err) {
            console.error("Error generating solo quiz:", err);
            return res.status(500).json({ error: "Failed to generate practice quiz" });
        }
    });

    // Optional HTTP room lookup (currently unused by the frontend; useful for debugging or pre-join room validation)
    router.get("/api/rooms/:roomId", (req, res) => {
        const room = typeof getRoom === "function" ? getRoom(req.params.roomId) : null;
        if (!room) {
            return res.status(404).json({ error: "Room not found" });
        }

        const studentCount =
            typeof getStudentCount === "function"
                ? getStudentCount(room)
                : Object.keys(room.students || {}).length;

        return res.json({
            roomId: room.roomId,
            title: room.title,
            subject: room.subject,
            totalQuestions: room.totalQuestions,
            currentQuestionIndex: room.currentQuestionIndex,
            isRevealed: room.isRevealed,
            studentCount
        });
    });

    return router;
}