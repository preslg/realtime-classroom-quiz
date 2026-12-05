const INITIAL_COURSES = [
    {
        slug: "web-dev-101",
        title: "Web Development Fundamentals",
        subject: "Computer Science",
        topics: [
            {
                title: "HTML & Semantic Markup",
                questions: [
                    {
                        question: "Which HTML element represents the dominant content of a document?",
                        options: [
                            {
                                id: "a",
                                text: "<main>",
                                isCorrect: true,
                                explanation: "<main> wraps the primary unique content of the page."
                            },
                            {
                                id: "b",
                                text: "<section>",
                                isCorrect: false,
                                explanation: "<section> groups thematic content, not necessarily the primary body."
                            },
                            {
                                id: "c",
                                text: "<article>",
                                isCorrect: false,
                                explanation: "<article> is for self-contained compositions."
                            }
                        ]
                    }
                ]
            }
        ]
    }
];



export default INITIAL_COURSES;