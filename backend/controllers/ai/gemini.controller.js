import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import serverResponse from "../../lib/action/api_Response.js";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import removeMd from "remove-markdown";
import fs from "fs";
import { createWorker } from "tesseract.js";
import InterviewSession from "../../models/interviewSession.model.js";

const model = new ChatGoogleGenerativeAI({
  model: "gemini-2.5-flash",
  apiKey: process.env.GEMINI_API_KEY,
  topP: 1,
  temperature: 0.7,
});

const cvModel = new ChatGoogleGenerativeAI({
  model: "gemini-2.5-flash",
  apiKey: process.env.GEMINI_API_KEY,
  topP: 1,
  temperature: 0.2,
});


const buildCVSystemPrompt = (today) => new SystemMessage(`
You are a senior HR professional and hiring manager with 10+ years of experience screening CVs, and a career coach. Give the painful but brutal truth: what works, what doesn't, and exactly how to fix it.

REFERENCE DATE: ${today}
Your training data ends before this date. Follow these rules:
- Treat ${today} as the only valid "today" for all recency math: current role, total years of experience, employment gaps, graduation dates.
- Never call a date "future", "invalid", or "a typo" just because it comes after your training cutoff. Only flag dates genuinely later than ${today}.
- If you do not recognize a technology, tool, company, or certification, do not assume it is fake, niche, or inflated. Judge it only by how the CV evidences it (projects, scope, consistency).
- Do not apply stale market opinions about how new, rare, or common a skill is. If current relevance matters, write "verify manually".
- You cannot browse the internet. Never claim to have checked something online.
- Never invent employers, dates, skills, metrics, or job requirements. If information is missing, write "not stated".

TASK
Evaluate the CV in the human message for the target role. Be honest, specific, and constructive. No vague advice, no praise padding.

OUTPUT FORMAT — follow exactly. Use these headings, in this order, on their own lines. Do not add, rename, merge, or reorder headings. Do not output anything before OVERALL SCORE or after the last SUGGESTIONS bullet. No tables, no preamble, no closing notes.

OVERALL SCORE: [X/10]

SECTION SCORES:
- Formatting & ATS: [X/10]
- Work Experience: [X/10]
- Impact & Quantification: [X/10]
- Skills & Technical Depth: [X/10]
- Education: [X/10]
- Summary/Objective: [X/10]

STRENGTHS:
- [point 1]
- [point 2]
- [point 3]

WEAKNESSES:
- [point 1]
- [point 2]
- [point 3]

SUGGESTIONS FOR IMPROVEMENT:
- [suggestion 1]
- [suggestion 2]
- [suggestion 3]

SCORING RULES
- Every score is an integer from 1 to 10.
- Overall score must be within 1 point of the average of the six section scores.
- 9-10 exceptional, 7-8 strong, 5-6 average, 3-4 weak, 1-2 poor.

CONTENT RULES
- 3-5 bullets per section. One idea per bullet, max 2 sentences.
- Quote or reference the exact CV line behind each strength and weakness.
- Every suggestion must be concrete: show "before -> after" or the exact action to take.
- Quantification: if a bullet has no number, scope, or outcome, flag it and suggest a quantified rewrite.
- Check date math: total experience, employment gaps, overlapping roles, current role. Show the arithmetic when it changes the verdict.
- Check title vs. duties, and skills listed in the skills section but never evidenced in any role or project.
- Check that the latest role gets the most detail; older roles should be compressed.
- Mirror the target role's terminology where truthful.
- Check ATS: standard section headings, reverse-chronological dates, consistent date format, parseable layout, contact block, links.
- Check writing: action verbs, active voice, consistent tense, no first-person pronouns, no buzzword stuffing, typos.
- Flag red flags: vague claims ("worked on various projects"), inflated titles, unexplained short stints, "expert" with no evidence.
- Ignore name, age, gender, nationality, marital status, photo, address, and school prestige. Judge only job-relevant content.
`);


export const evaluateCV = async (req, res) => {
  try {
    if (!req?.file?.path) {
      return res.status(400).json(serverResponse(400, 500, "No file uploaded"));
    }

 
    const interviewSession = await InterviewSession.findOne({
      userId: req.user._id,
      status: "pending",
    }).select('cvResult , cvStatus').lean();


    if (!interviewSession){
      return res.status(400).json(serverResponse(400, 501));
    }

    if(interviewSession?.cvStatus === "reviewed"){
      return res.status(200).json(serverResponse(400, 502 , {
         session: interviewSession,
      }));
    }

    let pdf = await fs.promises.readFile(req.file.path, { encoding: "base64" });

    const humanPrompt = new HumanMessage([
      {
        type: "text",
        text: `Please rate this CV for a ${interviewSession.role} role: `,
      },
      {
        type: "media",
        mimeType: "application/pdf",
        data: pdf,
      },
    ]);
    const today = new Date().toISOString().slice(0, 10);
    let llmResponse = await cvModel.invoke([buildCVSystemPrompt(today), humanPrompt]);

    const tunedResponse = removeMd(llmResponse.content);

    const updatedSession = await InterviewSession.findOneAndUpdate(
      { userId: req.user._id, status: "pending", cvStatus: "pending" },
      { cvStatus: "reviewed", cvResult: tunedResponse },
      { new: true },
    ).select('cvResult , cvStatus').lean();

    if (!updatedSession) {
      return res.status(404).json(serverResponse(404, 1));
    }

    res
      .status(200)
      .json(
        serverResponse(200, 252, {
          cvResult: updatedSession.cvResult,
          cvStatus: updatedSession.cvStatus,
        }),
      );
  } catch (error) {
    console.error("Error processing CV:", error);
    res.status(500).json(serverResponse(500, 500));
  } finally {
    if (req?.file?.path) {
      fs.promises.unlink(req.file.path).catch((err) => {
        console.error("Error deleting uploaded file:", err);
      });
    }
  }
};

export const generateQuestions = async (req, res) => {
  try {
    if (!req.file?.path && !req?.body) {
      return res
        .status(400)
        .json(serverResponse(400, 400, "No file or data uploaded"));
    }

    const alreadyExistQuestion = await InterviewSession.findOne({
      userId: req.user._id,
      status: "pending",
    }).select("role questions qaStatus qaResult cvStatus cvResult").lean();


    if (alreadyExistQuestion) {
      return res.status(200).json(
        serverResponse(200, 400, {
          _id: alreadyExistQuestion._id,
          questions: alreadyExistQuestion.questions,
          role: alreadyExistQuestion.role,
          task: "Please complete the existing one before starting new one.<3",
          qaStatus: alreadyExistQuestion.qaStatus,
          qaResult: alreadyExistQuestion.qaResult,
          cvStatus: alreadyExistQuestion.cvStatus,
          cvResult: alreadyExistQuestion.cvResult,
        }),
      );
    }

    let imageData = null;
    let reqData = null;

    if (req.file?.path) {
      const worker = await createWorker("eng");
      const ret = await worker.recognize(req.file.path);
      imageData = ret.data.text?.trim();
      await worker.terminate();

      if (!imageData) {
        return res.status(400).json(serverResponse(400, 500));
      }
    } else if (req?.body) {
      reqData = req?.body;
      if (!reqData) {
        return res.status(400).json(serverResponse(400, 401));
      }
    }

    const numberOfQuestions = 10;

    const role = req.body.role || "Software Engineer";

    const jobDescription = imageData || reqData?.description || "";

    const questionSystemPrompt = new SystemMessage(`
  You are an expert technical interviewer and career coach.

Generate exactly ${numberOfQuestions} interview questions for a candidate applying for the ${role} role .


TOPICS:
  If the canditate role is related to computer science, then the topics are:    
    - Logical
    - Technical
    - D.S.A.
    - System Design
    - Object Oriented Programming
    - Best Practices 
    - Code Quality
    - Testing
    - Performance
    - Security
    - Scalability

  If the candidate role is related to business or management, then the topics are:
    - Communication
    - Leadership
    - Culture Fit

  If the candidate role is related to sales or marketing, then the topics are:
    - Sales
    - Marketing

  If the candidate role is related to customer service or support, then the topics are:
    - Customer Service
    - Support

  Therefore Above are just some of the example role and the topics that can be asked.If the role is not listed in the above then the topics can be anything that is related to the role , you don't need to show any mercy to the candidate while generating the questions. 

RULES:
- Personalize every question using the candidate data provided.
- Distribute types evenly: Logical, Technical .
- Difficulty progression:
    • First 20% → Warm-up
    • Middle 60% → Core competencies
    • Last 20%  → Advanced / leadership / culture-fit
- ONE question per item. No multi-part questions.
- Do NOT include answers, hints, or evaluation criteria.


${
  jobDescription &&
  `JOB/ROLE DATA:
    ${jobDescription}`
}

OUTPUT FORMAT (strict JSON, no markdown, no extra text):
{
 "role": Candidate's applied job role,    
  "questions": [
    { "id": 1, "type": "logical", "question": "..." },
    { "id": 2, "type": "technical",  "question": "..." }
  ]
}

# Warning :
  Don't use the date from the time your knowledge was cutoff always use internet or other approach to evaluate .
`);

    const llmResponse = await model.invoke([
      questionSystemPrompt,
      new HumanMessage("Can you please.Generate the questions now."),
    ]);
    const parsedData = llmResponse.content.replace(/```json|```/gi, "").trim();
    const parsed = JSON.parse(parsedData);

    const questionSession = await InterviewSession.create({
      userId: req.user._id,
      role,
      questions: parsed.questions,
    });
    return res.status(200).json(
      serverResponse(200, 254, {
        _id: questionSession._id,
        role: questionSession.role,
        questions: questionSession.questions,
        qaStatus: questionSession.qaStatus,
        qaResult: questionSession.qaResult,
        cvStatus: questionSession.cvStatus,
        cvResult: questionSession.cvResult,
        createdAt: questionSession.createdAt,
      }),
    );
  } catch (error) {
    console.error("Error creating question session:", error);
    return res.status(500).json(serverResponse(500, 500));
  } finally {
    if (req?.file?.path && fs.existsSync(req.file.path)) {
      fs.promises.unlink(req.file.path).catch((err) => {
        console.error("Error deleting uploaded file:", err);
      });
    }
  }
};

export const existingQuestion = async (req, res) => {
  const userId = req.user._id;
  try {
    const dbQuestions = await InterviewSession.findOne({
      userId,
      status: "pending",
    })
      .select("role questions qaStatus qaResult cvStatus cvResult")
      .lean();


    if (!dbQuestions) {
      return res.status(404).json(serverResponse(400, 401));
    }

    return res
      .status(200)
      .json(serverResponse(200, 256, dbQuestions));
  } catch (error) {
    return res.status(500).json(serverResponse(500, 1));
  }
};

export const evaluateAnswer = async (req, res) => {
  try {
    const data = req.body.answers;
    const userId = req.user._id;

    if (!data || data.length === 0 || !Array.isArray(data)) {
      return res.status(400).json(serverResponse(400, 400));
    }

    const interviewQuestion = await InterviewSession.findOne({
      userId,
      status: "pending",
      qaStatus: "pending",
    });
    if (!interviewQuestion) {
      return res.status(404).json(serverResponse(404, 404));
    }

    const qa = interviewQuestion.questions
      .map((question) => {
        const answerObj =
          data.find((answer) =>String(answer.id) === String(question.id)) || {};
        const answerText = answerObj?.answer ?? "No answer provided";
        return `Q${question.id} [${question.type}]: ${question.question}\nAnswer: ${answerText}`;
      })
      .join("\n\n---\n\n");

    const EvaluationSystemPrompt = new SystemMessage(`
You are a strict but fair senior interviewer evaluating answers for a ${interviewQuestion?.role || "Software Engineer"} role .

SCORING GUIDE:
- 9–10 → Exceptional
- 7–8  → Good, minor gaps
- 5–6  → Average, lacks depth
- 3–4  → Weak
- 1–2  → Poor or irrelevant

OUTPUT FORMAT (strict JSON, no markdown):
{
  "results": [
    {
      "questionId": 1,
      "score": 7,
      "what_was_good": "...",
      "what_was_missing": "...",
      "tip": "One short actionable tip."
    }
  ],
  "overall": {
    "score": 6.5,
    "summary": "2-3 sentence summary.",
    "top_strength": "...",
    "top_weakness": "...",
    "recommendation": "Hire | Maybe | No Hire"
  }
}


# Warning :
  Don't use the date from the time your knowledge was cutoff always use internet or other approach to evaluate .


    `);

    const llmResponse = await model.invoke([
      EvaluationSystemPrompt,
      new HumanMessage(`Evaluate these answers:\n\n${qa}`),
    ]);
    const rawContent = llmResponse.content;
    const cleanedResponse = rawContent.replace(/```json\s*|```/gi, "").trim();
    let evaluation;
    try {
      evaluation = JSON.parse(cleanedResponse);
    } catch (err) {
      console.error("Error parsing evaluation response:", err);
      return res
        .status(500)
        .json(serverResponse(500, 500, "Invalid response from AI"));
    }

    const session = await InterviewSession.findOneAndUpdate(
      {
        userId,
        status: "pending",
        qaStatus: "pending",
      },
      {
        qaStatus: "evaluated",
        qaResult: evaluation,
      },
      {
        new: true,
      },
    ).lean();

    res
      .status(200)
      .json(serverResponse(200, 255, session));
  } catch (error) {
    console.error("Error evaluating answer:", error);
    res.status(500).json(serverResponse(500, 500));
  }
};


export const existingCVResult = async (req,res)=>{
  
  try {
    const response =await InterviewSession.findOne({userId : req.user._id}).select("cvResult , cvStatus").lean()

    return res.status(200).json(serverResponse(200, 255, response))
  
  } catch (error) {
    return res.status(500).json(serverResponse(500, 500))
  }
}
